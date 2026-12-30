// host.ts — runs on the TV. The host is the single source of truth: it
// publishes each question, auto-checks answers, writes scores, and drives
// every phase change. The person hosting just clicks Next and reads aloud.

import { setDecor } from "./snow";
import { db, ref, get, update, onValue, serverTimestamp, ensureSignedIn } from "./firebase";
import { SCORING, scoreAnswer, generatePin, rankPlayers, escapeHtml, shuffle, fmt } from "./common";
import type { Quiz, FlatQuestion, Player, AnswerRecord, RankedPlayer } from "./types";
import qrcode from "qrcode-generator";

const SHAPES = ["▲", "◆", "●", "■"] as const;

function el<T extends HTMLElement = HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Missing #${id}`);
  return e as T;
}

// Show an optional question image (e.g. a logo to guess), or hide the element.
function setImage(id: string, image?: string | null): void {
  const img = el<HTMLImageElement>(id);
  if (image) {
    img.src = import.meta.env.BASE_URL + image;
    img.classList.remove("hidden");
  } else {
    img.removeAttribute("src");
    img.classList.add("hidden");
  }
}

// Available quizzes. Each is a separate question file + visual theme, so two
// quizzes never share a question bank (and a live game embeds its own question
// into game state anyway). Add a quiz = add a file here + a {theme} in the CSS.
interface QuizDef {
  id: string;
  label: string;
  file: string;
  theme: string;
}
const QUIZZES: QuizDef[] = [
  { id: "christmas", label: "🎄 The Big Christmas Quiz", file: "questions.json", theme: "christmas" },
  { id: "nye", label: "🎆 New Year's Eve Quiz 2026", file: "nye-questions.json", theme: "nye" },
];

function applyTheme(theme: string): void {
  document.body.classList.remove("theme-christmas", "theme-nye");
  document.body.classList.add("theme-" + theme);
  setDecor(theme);
}

let pin = "";
let uid = "";
let flat: FlatQuestion[] = [];
let title = "Quiz";
let serverOffset = 0; // Date.now() + this ≈ server time
let lastPlayers: RankedPlayer[] = [];
let currentIndex = 0;
let revealedFor = -1; // guard: reveal each question only once
let answersUnsub: (() => void) | null = null;
let countdownTimer: number | null = null;
let currentTheme = "christmas"; // visual theme of the quiz being hosted

const serverNow = () => Date.now() + serverOffset;

function show(name: string): void {
  document.querySelectorAll<HTMLElement>(".screen").forEach((s) => s.classList.add("hidden"));
  el(`screen-${name}`).classList.remove("hidden");
}
function clearCountdown(): void {
  if (countdownTimer !== null) {
    clearInterval(countdownTimer);
    countdownTimer = null;
  }
}

void init();

async function init(): Promise<void> {
  // One button per quiz; picking one loads that quiz's file and creates a game.
  const picker = el("quizPicker");
  picker.innerHTML = QUIZZES.map(
    (qz) => `<button class="btn big" data-quiz="${qz.id}">${escapeHtml(qz.label)}</button>`
  ).join("");
  picker.querySelectorAll<HTMLButtonElement>("button").forEach((b) =>
    b.addEventListener("click", () => {
      const qz = QUIZZES.find((x) => x.id === b.dataset.quiz);
      if (qz) void createGame(qz);
    })
  );
  el("startBtn").addEventListener("click", () => startQuestion(startIndexForRound()));
  el("skipBtn").addEventListener("click", () => revealQuestion(currentIndex));
  el("r-next").addEventListener("click", advanceFromReveal);
  el("lb-next").addEventListener("click", advanceFromLeaderboard);
}

// Testing shortcut: add ?round=N to the host URL (1-based) to start the game at
// that round, skipping the earlier ones — handy for checking a single round.
// No param (or an invalid one) starts at the first question as normal. This only
// changes where the host begins; players are unaffected.
function startIndexForRound(): number {
  const raw = new URLSearchParams(location.search).get("round");
  if (!raw) return 0;
  const r = parseInt(raw, 10) - 1;
  if (!Number.isFinite(r) || r <= 0) return 0;
  const idx = flat.findIndex((q) => q.round === r);
  return idx < 0 ? 0 : idx;
}

// Load questions.json and flatten rounds → one list with a global index.
// Randomization (once per game, here on the host): questions shuffled within
// each round, and each question's options shuffled too. Round order is kept
// as authored — wrap data.rounds in shuffle() to randomize the rounds too.
async function loadQuestions(file: string): Promise<void> {
  const res = await fetch(`${import.meta.env.BASE_URL}${file}`);
  const data = (await res.json()) as Quiz;
  title = data.title || "Quiz";
  const brand = document.querySelector<HTMLElement>(".brand");
  if (brand) brand.textContent = title;

  flat = [];
  data.rounds.forEach((r, ri) => {
    shuffle(r.questions).forEach((q, qi) => {
      const order = shuffle(q.options.map((_, i) => i));
      const options = order.map((i) => q.options[i]);
      const answer = order.indexOf(q.answer);
      flat.push({
        round: ri,
        roundName: r.name,
        q: q.q,
        options,
        answer,
        image: q.image,
        revealImage: q.revealImage,
        qInRound: qi,
        totalInRound: r.questions.length,
        totalRounds: data.rounds.length,
      });
    });
  });
}

const isLastInRound = (i: number): boolean =>
  i >= flat.length - 1 || flat[i].round !== flat[i + 1].round;
const isLastQuestion = (i: number): boolean => i >= flat.length - 1;

async function createGame(quiz: QuizDef): Promise<void> {
  el("quizPicker")
    .querySelectorAll<HTMLButtonElement>("button")
    .forEach((b) => (b.disabled = true));
  await loadQuestions(quiz.file);
  currentTheme = quiz.theme;
  applyTheme(quiz.theme);
  uid = (await ensureSignedIn()).uid;
  do {
    pin = generatePin();
  } while ((await get(ref(db, "games/" + pin))).exists());

  // Atomic create: stamp host, metadata and initial state in one write.
  await update(ref(db, "games/" + pin), {
    hostUid: uid,
    meta: { title, totalRounds: flat[0]?.totalRounds || 1, createdAt: serverTimestamp() },
    state: { phase: "lobby", round: 0, qIndex: 0, title, theme: currentTheme },
  });

  onValue(ref(db, ".info/serverTimeOffset"), (s) => (serverOffset = (s.val() as number) || 0));
  el("pin").textContent = pin;
  el("pinBig").textContent = pin;
  el("joinUrl").textContent = location.host; // the address guests type on their phones

  // QR shortcut to the join page with this game's PIN pre-filled, so players
  // just add their name. The PIN stays dynamic (a fresh QR per game); play.ts
  // guards against a stale QR pointing at a finished game.
  const qr = qrcode(0, "M");
  qr.addData(`${location.origin}/play.html?pin=${pin}`);
  qr.make();
  el<HTMLImageElement>("qr").src = qr.createDataURL(8, 2);
  el("pinBadge").classList.remove("hidden");
  watchLobby();
  show("lobby");
}

function watchLobby(): void {
  onValue(ref(db, `games/${pin}/players`), (snap) => {
    lastPlayers = rankPlayers(snap.val() as Record<string, Player> | null);
    el("players").innerHTML = lastPlayers
      .map((p) => `<span class="chip">${escapeHtml(p.name)}</span>`)
      .join("");
    const n = lastPlayers.length;
    const btn = el<HTMLButtonElement>("startBtn");
    btn.disabled = n === 0;
    btn.textContent = n ? `Start game (${n})` : "Waiting for players…";
  });
}

async function startQuestion(i: number): Promise<void> {
  revealedFor = -1;
  currentIndex = i;
  clearCountdown();
  if (answersUnsub) {
    answersUnsub();
    answersUnsub = null;
  }

  const q = flat[i];
  // Publish the question for phones. correctIndex is withheld until reveal.
  await update(ref(db, `games/${pin}/state`), {
    phase: "question",
    qIndex: i,
    round: q.round,
    roundName: q.roundName,
    qInRound: q.qInRound,
    totalInRound: q.totalInRound,
    question: q.q,
    options: q.options,
    image: q.image ?? null,
    revealImage: null,
    questionMs: SCORING.questionMs,
    startedAt: serverTimestamp(),
    correctIndex: null,
  });
  const startedAt =
    ((await get(ref(db, `games/${pin}/state/startedAt`))).val() as number) || serverNow();

  el("q-round").textContent = q.roundName;
  el("q-progress").textContent = `Q${q.qInRound + 1} / ${q.totalInRound}`;
  el("q-text").textContent = q.q;
  setImage("q-image", q.image);
  el("q-options").innerHTML = q.options
    .map(
      (o, idx) =>
        `<div class="opt opt-${idx}"><span class="shape">${SHAPES[idx]}</span>${escapeHtml(o)}</div>`
    )
    .join("");
  show("question");

  // Reveal early once everyone has answered.
  answersUnsub = onValue(ref(db, `games/${pin}/answers/${i}`), (snap) => {
    const val = snap.val() as Record<string, AnswerRecord> | null;
    const n = val ? Object.keys(val).length : 0;
    const total = lastPlayers.length;
    el("q-answered").textContent = `${n} / ${total} answered`;
    if (total > 0 && n >= total) void revealQuestion(i);
  });

  // Countdown; reveal when it hits zero.
  const endAt = startedAt + SCORING.questionMs;
  countdownTimer = window.setInterval(() => {
    const remain = Math.max(0, endAt - serverNow());
    el("q-timer").textContent = String(Math.ceil(remain / 1000));
    if (remain <= 0) void revealQuestion(i);
  }, 100);
}

// Auto-check: score every player's answer, publish results + new scores.
async function revealQuestion(i: number): Promise<void> {
  if (revealedFor === i) return;
  revealedFor = i;
  clearCountdown();
  if (answersUnsub) {
    answersUnsub();
    answersUnsub = null;
  }

  const q = flat[i];
  const [ansSnap, plSnap, startedAt] = await Promise.all([
    get(ref(db, `games/${pin}/answers/${i}`)),
    get(ref(db, `games/${pin}/players`)),
    get(ref(db, `games/${pin}/state/startedAt`)).then((s) => (s.val() as number) || 0),
  ]);
  const answers = (ansSnap.val() as Record<string, AnswerRecord> | null) || {};
  const players = (plSnap.val() as Record<string, Player> | null) || {};
  const dist = [0, 0, 0, 0];
  const updates: Record<string, unknown> = {};

  for (const [puid, p] of Object.entries(players)) {
    const a = answers[puid];
    let correct = false;
    let gained = 0;
    if (a) {
      correct = a.choice === q.answer;
      gained = scoreAnswer(correct, (a.time || 0) - startedAt);
      if (a.choice >= 0 && a.choice < 4) dist[a.choice]++;
    }
    updates[`players/${puid}/score`] = (p.score || 0) + gained;
    updates[`results/${i}/${puid}`] = { correct, gained };
  }
  updates["state/phase"] = "reveal";
  updates["state/correctIndex"] = q.answer;
  updates["state/revealImage"] = q.revealImage ?? q.image ?? null;
  await update(ref(db, "games/" + pin), updates);

  el("r-round").textContent = q.roundName;
  el("r-text").textContent = q.q;
  setImage("r-image", q.revealImage ?? q.image);
  const totalAns = Object.keys(answers).length || 1;
  el("r-options").innerHTML = q.options
    .map((o, idx) => {
      const pct = Math.round((dist[idx] / totalAns) * 100);
      const cls = idx === q.answer ? " correct" : " dim";
      return `<div class="opt opt-${idx}${cls}"><span class="shape">${SHAPES[idx]}</span>${escapeHtml(
        o
      )}<span class="count">${dist[idx]} · ${pct}%</span></div>`;
    })
    .join("");
  el("r-next").textContent = isLastInRound(i) ? "Round leaderboard →" : "Next question →";
  show("reveal");
}

function advanceFromReveal(): void {
  if (isLastInRound(currentIndex)) void showLeaderboard();
  else void startQuestion(currentIndex + 1);
}

async function showLeaderboard(): Promise<void> {
  await update(ref(db, `games/${pin}/state`), { phase: "leaderboard" });
  const players = rankPlayers(
    (await get(ref(db, `games/${pin}/players`))).val() as Record<string, Player> | null
  );
  const last = isLastQuestion(currentIndex);
  el("lb-title").textContent = last ? "Final standings" : flat[currentIndex].roundName;
  const medals: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };
  el("lb-list").innerHTML = players
    .map((p, i) => {
      const place = i + 1;
      const medal = medals[place];
      const rank = medal
        ? `<span class="rank medal">${medal}</span>`
        : `<span class="rank">${place}</span>`;
      return `<li${medal ? ` class="top-${place}"` : ""}>${rank}<span class="who">${escapeHtml(
        p.name
      )}</span><span class="pts">${fmt(p.score)}</span></li>`;
    })
    .join("");
  el("lb-next").textContent = last ? "Show podium 🏆" : "Next round →";
  show("leaderboard");
}

function advanceFromLeaderboard(): void {
  if (isLastQuestion(currentIndex)) void showPodium();
  else void startQuestion(currentIndex + 1);
}

async function showPodium(): Promise<void> {
  await update(ref(db, `games/${pin}/state`), { phase: "podium" });
  const players = rankPlayers(
    (await get(ref(db, `games/${pin}/players`))).val() as Record<string, Player> | null
  );

  // Competition ranking so ties share a place (1, 2, 2, 4…).
  let place = 0;
  let lastScore: number | null = null;
  players.forEach((p, idx) => {
    if (p.score !== lastScore) {
      place = idx + 1;
      lastScore = p.score;
    }
    p.place = place;
  });
  const medals: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };
  const top = players.filter((p) => (p.place ?? 99) <= 3);
  const rest = players.filter((p) => (p.place ?? 99) > 3);

  el("podium").innerHTML = top
    .map(
      (p) =>
        `<div class="podium-card place-${p.place}"><div class="medal">${
          medals[p.place ?? 0] || ""
        }</div><div class="who">${escapeHtml(p.name)}</div><div class="pts">${fmt(p.score)} pts</div></div>`
    )
    .join("");
  el("podium-rest").innerHTML = rest
    .map(
      (p) =>
        `<li><span class="rank">${p.place}</span><span class="who">${escapeHtml(
          p.name
        )}</span><span class="pts">${fmt(p.score)}</span></li>`
    )
    .join("");
  show("podium");
}

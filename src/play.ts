// play.ts — runs on each phone. Players read the state the host publishes and
// react: join, answer once, then see their own ✅/❌ result after each question.

import { setDecor } from "./snow";
import { db, ref, set, get, update, onValue, serverTimestamp, ensureSignedIn } from "./firebase";
import { escapeHtml, rankPlayers, fmt } from "./common";
import type { GameState, Player, AnswerRecord, ResultRecord } from "./types";

const SHAPES = ["▲", "◆", "●", "■"] as const;

function el<T extends HTMLElement = HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Missing #${id}`);
  return e as T;
}
function show(name: string): void {
  document.querySelectorAll<HTMLElement>(".screen").forEach((s) => s.classList.add("hidden"));
  el(`screen-${name}`).classList.remove("hidden");
}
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

// The host publishes the quiz's title + theme in game state, so the phone
// matches whichever quiz it joined (e.g. NYE, not Christmas).
function applyTheme(theme: string): void {
  document.body.classList.remove("theme-christmas", "theme-nye");
  document.body.classList.add("theme-" + theme);
  setDecor(theme);
}
function setBrand(text: string): void {
  const b = document.querySelector<HTMLElement>(".brand");
  if (b) b.textContent = text;
}

let uid = "";
let pin = "";
let myName = "";
let curQIndex = -1; // which question the UI is set up for
let myAnswer: number | null = null; // the choice submitted for curQIndex
let answerUnsub: (() => void) | null = null;
let curPhase = "lobby"; // the phase the UI is currently showing

init();

function init(): void {
  el("joinBtn").addEventListener("click", () => void join());
  el<HTMLInputElement>("nameInput").value = localStorage.getItem("quizName") || "";
  // A QR scan lands here with ?pin=NNNNNN — pre-fill it so players only add a
  // name. Otherwise restore the last PIN (refresh keeps uid → keeps score).
  const scanned = new URLSearchParams(location.search).get("pin");
  if (scanned && /^\d{6}$/.test(scanned)) {
    el<HTMLInputElement>("pinInput").value = scanned;
    el<HTMLInputElement>("nameInput").focus();
    void previewScannedGame(scanned);
  } else {
    el<HTMLInputElement>("pinInput").value = localStorage.getItem("quizPin") || "";
  }
}

// Early, best-effort check for a scanned PIN: if the QR is stale (no game, or a
// finished one), say so now instead of letting them join a dead game.
async function previewScannedGame(p: string): Promise<void> {
  try {
    await ensureSignedIn();
    const state = (await get(ref(db, `games/${p}/state`))).val() as GameState | null;
    if (!state) {
      el("joinErr").textContent = "That QR isn't for a live game — check the PIN on screen.";
    } else if (state.phase === "podium") {
      el("joinErr").textContent = "That game has finished — check the PIN on screen.";
    }
  } catch {
    /* ignore — join() validates again before committing */
  }
}

async function join(): Promise<void> {
  const p = el<HTMLInputElement>("pinInput").value.trim();
  const n = el<HTMLInputElement>("nameInput").value.trim();
  el("joinErr").textContent = "";
  if (!/^\d{6}$/.test(p)) {
    el("joinErr").textContent = "Enter the 6-digit PIN.";
    return;
  }
  if (!n) {
    el("joinErr").textContent = "Enter a name.";
    return;
  }

  uid = (await ensureSignedIn()).uid;
  const state = (await get(ref(db, `games/${p}/state`))).val() as GameState | null;
  if (!state) {
    el("joinErr").textContent = "No game with that PIN.";
    return;
  }
  if (state.phase === "podium") {
    el("joinErr").textContent = "That game has already finished.";
    return;
  }
  pin = p;
  myName = n.slice(0, 20);
  localStorage.setItem("quizPin", pin);
  localStorage.setItem("quizName", myName);

  await update(ref(db, `games/${pin}/players/${uid}`), { name: myName });
  el("meBadge").textContent = myName;
  el("meBadge").classList.remove("hidden");
  watchGame();
}

// A single listener on state drives every screen change.
function watchGame(): void {
  onValue(ref(db, `games/${pin}/state`), (snap) =>
    render((snap.val() as GameState | null) ?? ({} as GameState))
  );
}

function render(state: GameState): void {
  const phase = state.phase || "lobby";
  curPhase = phase;
  if (state.title) setBrand(state.title);
  if (state.theme) applyTheme(state.theme);
  if (phase === "question") {
    if (state.qIndex !== curQIndex) {
      curQIndex = state.qIndex;
      myAnswer = null;
      watchMyAnswer(curQIndex);
    }
    renderQuestion(state);
  } else if (phase === "reveal") {
    void renderResult(state);
  } else if (phase === "leaderboard") {
    void renderStanding("Round complete!", false);
  } else if (phase === "podium") {
    void renderStanding("🏆 Final results", true);
  } else {
    el("waitMsg").textContent = "You're in!";
    el("waitSub").textContent = "Waiting for the host to start…";
    show("wait");
  }
}

// Know if we've already answered this question (e.g. after a refresh).
function watchMyAnswer(i: number): void {
  if (answerUnsub) answerUnsub();
  answerUnsub = onValue(ref(db, `games/${pin}/answers/${i}/${uid}`), (snap) => {
    const v = snap.val() as AnswerRecord | null;
    if (v) {
      myAnswer = v.choice;
      if (!el("screen-answer").classList.contains("hidden")) show("locked");
    }
  });
}

function renderQuestion(state: GameState): void {
  if (myAnswer != null) {
    show("locked");
    return;
  }
  el("a-progress").textContent = `${state.roundName || ""} · Q${(state.qInRound ?? 0) + 1}/${
    state.totalInRound ?? ""
  }`;
  el("a-question").textContent = state.question || "";
  setImage("a-image", state.image);
  const opts = state.options || [];
  el("a-options").innerHTML = opts
    .map(
      (o, idx) =>
        `<button class="opt opt-${idx}" data-i="${idx}"><span class="shape">${SHAPES[idx]}</span>${escapeHtml(
          o
        )}</button>`
    )
    .join("");
  el("a-options")
    .querySelectorAll<HTMLButtonElement>("button")
    .forEach((b) => b.addEventListener("click", () => void submitAnswer(Number(b.dataset.i))));
  show("answer");
}

async function submitAnswer(choice: number): Promise<void> {
  // Ignore a late tap once time's up and the host has moved on (reveal/etc.),
  // so a stray tap can't flip the phone back to "locked in" off the result.
  if (myAnswer != null || curPhase !== "question") return;
  myAnswer = choice; // optimistic: lock the UI immediately
  show("locked");
  try {
    // serverTimestamp() is the server's clock, used by the host for the speed
    // bonus. If the database rules reject this write, we surface it below
    // instead of leaving the player silently scored as "no answer".
    await set(ref(db, `games/${pin}/answers/${curQIndex}/${uid}`), {
      choice,
      time: serverTimestamp(),
    });
  } catch (e) {
    console.error("Answer write failed:", e);
    myAnswer = null; // allow a retry
    el("a-err").textContent = "Couldn't save your answer — tap it again.";
    show("answer");
  }
}

async function renderResult(state: GameState): Promise<void> {
  const i = state.qIndex;
  const [res, me] = await Promise.all([
    get(ref(db, `games/${pin}/results/${i}/${uid}`)).then((s) => s.val() as ResultRecord | null),
    get(ref(db, `games/${pin}/players/${uid}`)).then(
      (s) => (s.val() as Player | null) ?? ({ name: "" } as Player)
    ),
  ]);
  const card = el("res-card");
  if (!res) {
    card.className = "result-card wrong";
    el("res-head").textContent = "⏰ Too slow!";
    el("res-points").textContent = "No answer this time";
  } else if (res.correct) {
    card.className = "result-card right";
    el("res-head").textContent = "✅ Correct!";
    el("res-points").textContent = `+${fmt(res.gained)} points`;
  } else {
    card.className = "result-card wrong";
    el("res-head").textContent = "❌ Wrong";
    el("res-points").textContent = "+0 points";
  }
  // Always show what the correct answer actually was.
  const opts = state.options || [];
  const correctText =
    typeof state.correctIndex === "number" ? opts[state.correctIndex] : "";
  el("res-answer").textContent = correctText ? `Answer: ${correctText}` : "";
  setImage("res-image", state.revealImage);
  el("res-total").textContent = `Total: ${fmt(me.score || 0)}`;
  show("result");
}

async function renderStanding(head: string, isFinal: boolean): Promise<void> {
  const players = rankPlayers(
    (await get(ref(db, `games/${pin}/players`))).val() as Record<string, Player> | null
  );
  let place = 0;
  let last: number | null = null;
  players.forEach((p, idx) => {
    if (p.score !== last) {
      place = idx + 1;
      last = p.score;
    }
    p.place = place;
  });
  const me = players.find((p) => p.uid === uid) ?? { uid, name: "", score: 0, place: 0 };
  const suffix = ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[me.place ?? 0] || "th";
  // Top-3 players get their medal on their own phone.
  const medals: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };
  el("st-medal").textContent = medals[me.place ?? 0] || "";
  el("st-head").textContent = head;
  el("st-sub").textContent = isFinal
    ? `You finished ${me.place}${suffix} with ${fmt(me.score)} points 🎉`
    : `You're ${me.place}${suffix} with ${fmt(me.score)} points — watch the big screen!`;
  show("standing");
}

// Pure helpers shared by host and player. No Firebase here.

import type { Player, RankedPlayer } from "./types";

// ---- Scoring -------------------------------------------------------------

export const SCORING = {
  maxPoints: 1000, // max for an (almost) instant correct answer
  minPoints: 500,  // floor for a correct-but-slow answer (0 = pure speed)
  questionMs: 20000, // time limit per question, ms
} as const;

// Points for one answer. elapsedMs is (answer server time − question start
// server time), so timing is decided by Firebase's clock, not the player's.
export function scoreAnswer(
  isCorrect: boolean,
  elapsedMs: number,
  questionMs: number = SCORING.questionMs
): number {
  if (!isCorrect) return 0;
  const frac = Math.min(Math.max(elapsedMs / questionMs, 0), 1);
  const points = SCORING.maxPoints - frac * (SCORING.maxPoints - SCORING.minPoints);
  return Math.round(points);
}

// ---- Misc ----------------------------------------------------------------

// A 6-digit game PIN, like Kahoot. Strings keep any leading zeros.
export function generatePin(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

// Fisher–Yates shuffle. Returns a NEW array; never mutates the input.
export function shuffle<T>(arr: readonly T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Players map → ranked array, highest first; ties ordered by name so the
// UI stays stable between renders.
export function rankPlayers(
  playersMap: Record<string, Player> | null | undefined
): RankedPlayer[] {
  return Object.entries(playersMap ?? {})
    .map(([uid, p]) => ({ uid, name: p.name || "Player", score: p.score || 0 }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

// Escape user text before putting it in innerHTML.
export function escapeHtml(s: string): string {
  const map: Record<string, string> = {
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  };
  return String(s).replace(/[&<>"']/g, (c) => map[c]);
}

// Format a score with thousands separators: 1000 → "1,000".
export function fmt(n: number): string {
  return Math.round(n || 0).toLocaleString("en-US");
}

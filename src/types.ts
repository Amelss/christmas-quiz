// Shared types for the whole game.

// ---- Question bank (questions.json) ----
export interface Question {
  q: string;
  options: string[];
  answer: number; // 0-based index into options
  image?: string; // optional asset shown during the question, e.g. "logos/nike-hidden.png"
  revealImage?: string; // optional asset shown at the reveal, e.g. "logos/nike-full.png"
}
export interface Round {
  name: string;
  questions: Question[];
}
export interface Quiz {
  title: string;
  rounds: Round[];
}

// A question flattened to a single global index, as the host plays it.
export interface FlatQuestion {
  round: number;
  roundName: string;
  q: string;
  options: string[];
  answer: number;
  image?: string;
  revealImage?: string;
  qInRound: number;
  totalInRound: number;
  totalRounds: number;
}

// ---- Live game (Realtime Database) ----
export type Phase = "lobby" | "question" | "reveal" | "leaderboard" | "podium";

export interface GameState {
  phase: Phase;
  round: number;
  qIndex: number;
  startedAt?: number;
  roundName?: string;
  qInRound?: number;
  totalInRound?: number;
  question?: string;
  options?: string[];
  image?: string | null;
  revealImage?: string | null;
  questionMs?: number;
  correctIndex?: number | null;
  title?: string;
  theme?: string;
}

export interface Player {
  name: string;
  score?: number;
}
export interface AnswerRecord {
  choice: number;
  time: number;
}
export interface ResultRecord {
  correct: boolean;
  gained: number;
}

export interface RankedPlayer {
  uid: string;
  name: string;
  score: number;
  place?: number;
}

/**
 * Progress contract. Everything the learner does is saved through a `ProgressStore`, so the screens never
 * touch browser storage directly. `LocalStore` (this step) keeps it in the browser. A Supabase store
 * (Phase 3, with accounts) will implement the same interface. Progress and mastery are computed from `attempts`, never stored.
 */

import type { LessonProgress } from "../lessons/types";

export const STORAGE_KEY = "siliconia.progress.v1";
export const MAX_EXPERIMENTS = 20;
export const MAX_EXPERIMENT_NAME = 60;
export const MAX_CONFIG_CHARS = 20_000;
export const MAX_SUBMISSION_CHARS = 4096;
export const MAX_ATTEMPTS = 2000;
export const MAX_EVENTS = 500;
export const MAX_DRAFT_CHARS = 200;
export const MAX_PREDICTIONS = 50;

/** One submit that the checker understood. Never edited after it is saved. Mirrors the future `attempts` table. */
export interface Attempt {
  challengeId: string;
  /** Milliseconds since 1970, stamped by the store. */
  at: number;
  passed: boolean;
  publicPassed: number;
  publicTotal: number;
  hiddenPassed: number;
  hiddenTotal: number;
  hintsUsed: number;
  /** The raw answer. `null` when it was too large to keep. */
  submission: unknown;
}
export type AttemptInput = Omit<Attempt, "at">;

/** A lab configuration plus a name. The config is the lab's own config object, so loading it reproduces the run. */
export interface Experiment {
  id: string;
  lab: string;
  name: string;
  config: unknown;
  createdAt: number;
  updatedAt: number;
}
export type ExperimentInput = Pick<Experiment, "id" | "lab" | "name" | "config">;

export type EventProps = Record<string, string | number | boolean>;
/**
 * Privacy-safe instrumentation. Names in use: session_start, challenge_opened, hint_used, challenge_passed,
 * experiment_saved, lesson_opened, recall_answered and daily_step (the daily loop), mission_step (the weekly mission),
 * session_end (active length of a visit), daily_complete and mission_complete. See `docs/INSTRUMENTATION.md`.
 */
export interface AppEvent { name: string; at: number; props?: EventProps }

export interface ProgressData {
  version: 1;
  attempts: Attempt[];
  /** Hints revealed so far, per challenge id. */
  hints: Record<string, number>;
  /** Unsent answers typed into a challenge form, per challenge id. */
  drafts: Record<string, Record<string, string>>;
  /** The challenge the learner opened last, for "continue where you stopped". */
  lastChallengeId: string | null;
  /** Per-lesson state: opened, and which predictions were revealed. Passing is computed from attempts, not stored here. */
  lessons: Record<string, LessonProgress>;
  experiments: Experiment[];
  events: AppEvent[];
}

export const emptyData = (): ProgressData => ({ version: 1, attempts: [], hints: {}, drafts: {}, lastChallengeId: null, lessons: {}, experiments: [], events: [] });

export interface ProgressStore {
  /** False when the browser refused to save (for example private mode). Progress then lasts until the page closes. */
  readonly persistent?: boolean;
  load(): Promise<ProgressData>;
  saveAttempt(a: AttemptInput): Promise<void>;
  saveHints(challengeId: string, revealed: number): Promise<void>;
  saveDraft(challengeId: string, values: Record<string, string>): Promise<void>;
  setLastChallenge(challengeId: string | null): Promise<void>;
  /** Merge lesson state. Opening and revealing only ever add: a saved prediction never becomes hidden again. */
  saveLesson(lessonId: string, p: LessonProgress): Promise<void>;
  /** Insert or update by id. Rejects with a readable Error when the name is empty, the config is too large or the limit is reached. */
  saveExperiment(e: ExperimentInput): Promise<void>;
  deleteExperiment(id: string): Promise<void>;
  listExperiments(): Promise<Experiment[]>;
  recordEvent(name: string, props?: EventProps): Promise<void>;
  /** Remove everything this store holds. */
  clear(): Promise<void>;
  /** Replace everything this store holds with `d` (an import). `d` is checked and cleaned like data read from storage. */
  replaceAll(d: ProgressData): Promise<void>;
}
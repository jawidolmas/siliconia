import type { LessonProgress } from "../lessons/types";
import {
  emptyData, MAX_ATTEMPTS, MAX_CONFIG_CHARS, MAX_DRAFT_CHARS, MAX_EVENTS, MAX_EXPERIMENT_NAME, MAX_EXPERIMENTS, MAX_PREDICTIONS, MAX_SUBMISSION_CHARS, STORAGE_KEY,
  type Attempt, type AttemptInput, type EventProps, type Experiment, type ExperimentInput, type ProgressData, type ProgressStore,
} from "./types";

/** The part of `Storage` this store needs. Tests pass a `MemoryStorage`. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(k: string) { return this.map.get(k) ?? null; }
  setItem(k: string, v: string) { this.map.set(k, v); }
  removeItem(k: string) { this.map.delete(k); }
}

/** The browser's localStorage, or null where it is missing or blocked (some private modes, some file:// pages). */
export function browserStorage(): StorageLike | null {
  try {
    const s = globalThis.localStorage;
    if (!s) return null;
    const probe = `${STORAGE_KEY}.probe`;
    s.setItem(probe, "1");
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, fallback = 0) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const count = (v: unknown) => Math.max(0, Math.floor(num(v)));

function parseAttempt(r: unknown): Attempt | null {
  if (!isRecord(r) || typeof r.challengeId !== "string" || !r.challengeId) return null;
  return {
    challengeId: r.challengeId, at: num(r.at), passed: r.passed === true,
    publicPassed: count(r.publicPassed), publicTotal: count(r.publicTotal), hiddenPassed: count(r.hiddenPassed), hiddenTotal: count(r.hiddenTotal),
    hintsUsed: count(r.hintsUsed), submission: r.submission === undefined ? null : r.submission,
  };
}

function parseExperiment(r: unknown): Experiment | null {
  if (!isRecord(r) || typeof r.id !== "string" || typeof r.lab !== "string" || typeof r.name !== "string" || !r.id || !r.lab) return null;
  return { id: r.id, lab: r.lab, name: r.name.slice(0, MAX_EXPERIMENT_NAME), config: r.config ?? null, createdAt: num(r.createdAt), updatedAt: num(r.updatedAt) };
}

function parseLesson(r: unknown): LessonProgress | null {
  if (!isRecord(r)) return null;
  const list = Array.isArray(r.predictionsRevealed) ? r.predictionsRevealed : [];
  const revealed = [...new Set(list.filter((n): n is number => Number.isInteger(n) && n >= 0))].sort((a, b) => a - b).slice(0, MAX_PREDICTIONS);
  return { opened: r.opened === true || revealed.length > 0, predictionsRevealed: revealed };
}

function parseEvent(r: unknown) {
  if (!isRecord(r) || typeof r.name !== "string" || !r.name) return null;
  const props: EventProps = {};
  if (isRecord(r.props)) for (const [k, v] of Object.entries(r.props)) if (["string", "number", "boolean"].includes(typeof v)) props[k] = v as string | number | boolean;
  return { name: r.name, at: num(r.at), ...(Object.keys(props).length ? { props } : {}) };
}

/** Read whatever is in storage and keep only what is valid. Unknown shapes become empty data, never an exception. */
export function parseData(raw: unknown): ProgressData {
  if (!isRecord(raw) || raw.version !== 1) return emptyData();
  const list = <T,>(v: unknown, f: (x: unknown) => T | null): T[] => (Array.isArray(v) ? v.map(f).filter((x): x is T => x !== null) : []);
  const hints: Record<string, number> = {};
  if (isRecord(raw.hints)) for (const [k, v] of Object.entries(raw.hints)) hints[k] = count(v);
  const drafts: Record<string, Record<string, string>> = {};
  if (isRecord(raw.drafts)) for (const [id, vals] of Object.entries(raw.drafts)) {
    if (!isRecord(vals)) continue;
    drafts[id] = Object.fromEntries(Object.entries(vals).filter(([, v]) => typeof v === "string").map(([k, v]) => [k, (v as string).slice(0, MAX_DRAFT_CHARS)]));
  }
  const lessons: Record<string, LessonProgress> = {};
  if (isRecord(raw.lessons)) for (const [id, v] of Object.entries(raw.lessons)) { const p = parseLesson(v); if (p) lessons[id] = p; }
  return {
    version: 1,
    attempts: list(raw.attempts, parseAttempt).slice(-MAX_ATTEMPTS),
    hints, drafts,
    lastChallengeId: typeof raw.lastChallengeId === "string" ? raw.lastChallengeId : null,
    lessons,
    experiments: list(raw.experiments, parseExperiment).slice(0, MAX_EXPERIMENTS),
    events: list(raw.events, parseEvent).slice(-MAX_EVENTS),
  };
}

const jsonSize = (v: unknown) => JSON.stringify(v)?.length ?? 0;

/**
 * Keeps progress in the browser. Every operation reads storage fresh and writes it back, so two tabs do not overwrite
 * each other with stale copies. If the browser refuses to save, the data lives in memory and `persistent` turns false.
 */
export class LocalStore implements ProgressStore {
  persistent: boolean;
  private memory: ProgressData | null = null;

  constructor(private storage: StorageLike | null = browserStorage(), private now: () => number = Date.now) {
    this.persistent = storage !== null;
  }

  private read(): ProgressData {
    if (this.storage) {
      try {
        const text = this.storage.getItem(STORAGE_KEY);
        if (text === null) return this.memory ?? emptyData();
        return parseData(JSON.parse(text));
      } catch {
        return this.memory ?? emptyData();
      }
    }
    return this.memory ?? emptyData();
  }

  private write(d: ProgressData): void {
    this.memory = d;
    if (!this.storage) return;
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(d));
    } catch {
      this.persistent = false;
    }
  }

  private update(f: (d: ProgressData) => void): Promise<void> {
    const d = this.read();
    f(d);
    this.write(d);
    return Promise.resolve();
  }

  load() { return Promise.resolve(this.read()); }

  saveAttempt(a: AttemptInput) {
    return this.update((d) => {
      const submission = jsonSize(a.submission) > MAX_SUBMISSION_CHARS ? null : (a.submission ?? null);
      d.attempts = [...d.attempts, { ...a, submission, at: this.now() }].slice(-MAX_ATTEMPTS);
    });
  }

  saveHints(challengeId: string, revealed: number) {
    return this.update((d) => { d.hints[challengeId] = Math.max(d.hints[challengeId] ?? 0, count(revealed)); });
  }

  saveDraft(challengeId: string, values: Record<string, string>) {
    return this.update((d) => {
      const clean = Object.fromEntries(Object.entries(values).filter(([, v]) => typeof v === "string").map(([k, v]) => [k, v.slice(0, MAX_DRAFT_CHARS)]));
      if (Object.values(clean).every((v) => v === "")) delete d.drafts[challengeId];
      else d.drafts[challengeId] = clean;
    });
  }

  setLastChallenge(challengeId: string | null) {
    return this.update((d) => { d.lastChallengeId = challengeId; });
  }

  saveLesson(lessonId: string, p: LessonProgress) {
    return this.update((d) => {
      const before = d.lessons[lessonId] ?? { opened: false, predictionsRevealed: [] };
      const merged = new Set([...before.predictionsRevealed, ...p.predictionsRevealed.filter((n) => Number.isInteger(n) && n >= 0)]);
      d.lessons[lessonId] = { opened: before.opened || p.opened || merged.size > 0, predictionsRevealed: [...merged].sort((a, b) => a - b).slice(0, MAX_PREDICTIONS) };
    });
  }

  saveExperiment(e: ExperimentInput) {
    const name = e.name.trim().slice(0, MAX_EXPERIMENT_NAME);
    if (!name) return Promise.reject(new Error("Give the experiment a name."));
    const size = jsonSize(e.config);
    if (size === 0 || size > MAX_CONFIG_CHARS) return Promise.reject(new Error("This experiment is too large to save."));
    const d = this.read();
    const i = d.experiments.findIndex((x) => x.id === e.id);
    if (i < 0 && d.experiments.length >= MAX_EXPERIMENTS) return Promise.reject(new Error(`You can keep at most ${MAX_EXPERIMENTS} saved experiments. Delete one first.`));
    const now = this.now();
    const config = JSON.parse(JSON.stringify(e.config)) as unknown;
    if (i < 0) d.experiments.push({ id: e.id, lab: e.lab, name, config, createdAt: now, updatedAt: now });
    else d.experiments[i] = { ...d.experiments[i], lab: e.lab, name, config, updatedAt: now };
    this.write(d);
    return Promise.resolve();
  }

  deleteExperiment(id: string) {
    return this.update((d) => { d.experiments = d.experiments.filter((x) => x.id !== id); });
  }

  listExperiments() {
    return Promise.resolve([...this.read().experiments].sort((a, b) => b.updatedAt - a.updatedAt));
  }

  recordEvent(name: string, props?: EventProps) {
    return this.update((d) => { d.events = [...d.events, { name, at: this.now(), ...(props ? { props } : {}) }].slice(-MAX_EVENTS); });
  }

  replaceAll(d: ProgressData) {
    this.write(parseData(d));
    return Promise.resolve();
  }

  clear() {
    this.memory = null;
    try { this.storage?.removeItem(STORAGE_KEY); } catch { /* nothing to remove */ }
    return Promise.resolve();
  }
} 
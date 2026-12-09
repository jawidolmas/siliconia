import { parseData } from "./localStore";
import { summarize } from "./metrics";
import type { ProgressData } from "./types";

/**
 * Export and import of progress as one JSON file. The file is the learner's own copy: it can be kept as a backup, moved
 * to another browser, or sent to the person running the tests. The `summary` block is for people reading the file and is
 * ignored on import, because everything in it is computed again from `data`.
 */
export const EXPORT_APP = "siliconia";
export const EXPORT_FORMAT = 1;
/** Largest file the import will read. A full store (2000 attempts, 500 events) is well under this. */
export const MAX_IMPORT_CHARS = 10_000_000;

export interface ExportSummary {
  visits: number;
  activeDays: number;
  avgVisitMs: number | null;
  challengesStarted: number;
  challengesPassed: number;
  msToFirstPass: number | null;
  dailyLoopsCompleted: number;
  missionsCompleted: number;
}

export interface ExportFile {
  app: typeof EXPORT_APP;
  format: number;
  exportedAt: string;
  summary: ExportSummary;
  data: ProgressData;
}

export function exportSummary(d: ProgressData): ExportSummary {
  const m = summarize(d);
  return {
    visits: m.sessions, activeDays: m.activeDays, avgVisitMs: m.avgSessionMs,
    challengesStarted: m.challengesStarted, challengesPassed: m.challengesPassed, msToFirstPass: m.msToFirstPass,
    dailyLoopsCompleted: m.dailyLoopsCompleted, missionsCompleted: m.missionsCompleted,
  };
}

export function exportJson(d: ProgressData, now: number): string {
  const file: ExportFile = { app: EXPORT_APP, format: EXPORT_FORMAT, exportedAt: new Date(now).toISOString(), summary: exportSummary(d), data: d };
  return JSON.stringify(file, null, 1);
}

/** The local date in the name, like siliconia-progress-2026-12-09.json. */
export function exportFileName(now: number): string {
  const t = new Date(now);
  const p = (n: number) => String(n).padStart(2, "0");
  return `siliconia-progress-${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}.json`;
}

export interface ImportCounts { attempts: number; lessons: number; experiments: number; events: number }
export type ImportResult = { ok: true; data: ProgressData; counts: ImportCounts } | { ok: false; error: string };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Read an export file. Accepts the file this app writes, and also the raw saved data (what sits in browser storage).
 * Whatever the file contains is cleaned like any saved data: damaged entries are dropped and limits are applied.
 * Never throws. A readable reason comes back instead.
 */
export function parseImport(text: string): ImportResult {
  if (text.length > MAX_IMPORT_CHARS) return { ok: false, error: "This file is too large to be a Siliconia progress file." };
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, error: "This is not a JSON file." }; }
  if (!isRecord(raw)) return { ok: false, error: "This file does not hold Siliconia progress." };

  let body: unknown = raw;
  if ("app" in raw || "data" in raw) {
    if (raw.app !== EXPORT_APP) return { ok: false, error: "This file was not made by Siliconia." };
    if (typeof raw.format === "number" && raw.format > EXPORT_FORMAT) return { ok: false, error: "This file was made by a newer version of Siliconia. Update the app and try again." };
    body = raw.data;
  }
  if (!isRecord(body) || body.version !== 1) return { ok: false, error: "This file has no progress data in it, or its version is not supported." };

  const data = parseData(body);
  return { ok: true, data, counts: { attempts: data.attempts.length, lessons: Object.keys(data.lessons).length, experiments: data.experiments.length, events: data.events.length } };
}

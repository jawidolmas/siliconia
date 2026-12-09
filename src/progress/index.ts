export * from "./types";
export { LocalStore, MemoryStorage, browserStorage, parseData, type StorageLike } from "./localStore";
export { progressFor, attemptFrom, sanitizeConfig, newId } from "./derive";
export { summarize, type Metrics, type ChallengeMetrics } from "./metrics";

import { LocalStore } from "./localStore";
import type { ProgressStore } from "./types";

/** The store the app uses. Accounts (Phase 3) swap this for an account-backed store without touching the screens. */
export const defaultStore: ProgressStore = new LocalStore();
export {
  EXPORT_APP, EXPORT_FORMAT, MAX_IMPORT_CHARS, exportFileName, exportJson, exportSummary, parseImport,
  type ExportFile, type ExportSummary, type ImportCounts, type ImportResult,
} from "./transfer";

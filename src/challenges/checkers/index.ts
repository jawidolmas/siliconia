import type { CheckerRegistry } from "../types";
import { configureCache } from "./cache";
import { findBugCpu, predictCpu } from "./cpu";

export const CHECKERS: CheckerRegistry = {
  [predictCpu.type]: predictCpu,
  [findBugCpu.type]: findBugCpu,
  [configureCache.type]: configureCache,
};

export { predictCpu, findBugCpu, observeFault, simulateCpu, FAULT_IDS } from "./cpu";
export { configureCache } from "./cache";
export type { PredictInput, PredictSubmission, FindBugInput, FindBugSubmission } from "./cpu";
export type { ConfigureCacheInput, ConfigureCacheSubmission } from "./cache";

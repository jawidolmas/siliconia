import type { CheckerRegistry } from "../types";
import { configureCache } from "./cache";
import { predictCache } from "./cachePredict";
import { findBugCpu, predictCpu } from "./cpu";

export const CHECKERS: CheckerRegistry = {
  [predictCpu.type]: predictCpu,
  [findBugCpu.type]: findBugCpu,
  [configureCache.type]: configureCache,
  [predictCache.type]: predictCache,
};

export { predictCpu, findBugCpu, observeFault, simulateCpu, FAULT_IDS } from "./cpu";
export { configureCache } from "./cache";
export { predictCache, COUNT_KEYS } from "./cachePredict";
export type { PredictInput, PredictSubmission, FindBugInput, FindBugSubmission } from "./cpu";
export type { PredictCacheInput, PredictCacheSubmission, CountKey } from "./cachePredict";
export type { ConfigureCacheInput, ConfigureCacheSubmission } from "./cache";

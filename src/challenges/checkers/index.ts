import type { CheckerRegistry } from "../types";
import { configureCache } from "./cache";
import { predictCache } from "./cachePredict";
import { findBugCpu, predictCpu } from "./cpu";
import { findMemoryBug, predictMemory } from "./memory";
import { configurePipeline, findBugPipeline, predictPipeline } from "./pipeline";

export const CHECKERS: CheckerRegistry = {
  [predictCpu.type]: predictCpu,
  [findBugCpu.type]: findBugCpu,
  [configureCache.type]: configureCache,
  [predictCache.type]: predictCache,
  [predictPipeline.type]: predictPipeline,
  [findBugPipeline.type]: findBugPipeline,
  [configurePipeline.type]: configurePipeline,
  [predictMemory.type]: predictMemory,
  [findMemoryBug.type]: findMemoryBug,
};

export { predictCpu, findBugCpu, observeFault, simulateCpu, FAULT_IDS } from "./cpu";
export { configureCache } from "./cache";
export { predictCache, COUNT_KEYS } from "./cachePredict";
export type { PredictInput, PredictSubmission, FindBugInput, FindBugSubmission } from "./cpu";
export type { PredictCacheInput, PredictCacheSubmission, CountKey } from "./cachePredict";
export type { ConfigureCacheInput, ConfigureCacheSubmission } from "./cache";

export { predictPipeline, findBugPipeline, configurePipeline, observePipelineFault, simulatePipeline, PIPELINE_FAULT_IDS, PIPE_COUNT_KEYS } from "./pipeline";
export type { PredictPipelineInput, PredictPipelineSubmission, FindBugPipelineInput, FindBugPipelineSubmission, ConfigurePipelineInput, ConfigurePipelineSubmission, PipeCountKey } from "./pipeline";

export { predictMemory, findMemoryBug, memoryAt, findBug, BUG_KINDS } from "./memory";
export type { PredictMemoryInput, PredictMemorySubmission, MemoryBugInput, MemoryBugSubmission, MemoryAsk, BugKind } from "./memory";

import { useSyncExternalStore } from "react";
import type { Runner } from "./runner";
import type { BaseState } from "./types";

export function useRunner<S extends BaseState, C>(runner: Runner<S, C>) {
  return useSyncExternalStore(runner.subscribe, runner.getSnapshot, runner.getSnapshot);
}

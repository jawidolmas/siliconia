import { useEffect, useRef } from "react";
import type { DailyPlan } from "../daily/plan";
import type { MissionPlan } from "../mission/plan";
import type { AppEvent, ProgressStore } from "../progress/types";
import { pendingCompletions } from "./completions";

/** Saves a completion event once, as soon as a screen sees the daily loop or the weekly mission complete. */
export function useRecordCompletions(store: ProgressStore, daily: DailyPlan | null, mission: MissionPlan | null, events: readonly AppEvent[], refresh: () => Promise<void>): void {
  const sent = useRef(new Set<string>());
  useEffect(() => {
    const todo = pendingCompletions({ daily, mission, events }).filter((e) => !sent.current.has(JSON.stringify([e.name, e.props])));
    if (todo.length === 0) return;
    for (const e of todo) sent.current.add(JSON.stringify([e.name, e.props]));
    void Promise.all(todo.map((e) => store.recordEvent(e.name, e.props))).then(refresh);
  }, [store, daily, mission, events, refresh]);
}

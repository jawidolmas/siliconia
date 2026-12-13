import { CATALOG } from "../challenges/catalog";
import { CONCEPTS } from "../concepts";
import { buildDailyPlan, dayKey, dayStart, type DailyPlan } from "../daily";
import { LESSONS } from "../lessons";
import { buildMissionPlan, MISSIONS, type MissionPlan } from "../mission";
import type { ProgressData } from "../progress/types";
import { buildHomeActions, type HomeActions } from "./actions";

/** Everything the home screen shows, worked out from saved progress and the date. Pure, so it can be tested without a browser. */
export interface HomeModel { actions: HomeActions; mission: MissionPlan; daily: DailyPlan }

export function buildHomeView(data: ProgressData, now: Date): HomeModel {
  return {
    actions: buildHomeActions({ concepts: CONCEPTS, catalog: CATALOG, lessons: LESSONS, data }),
    mission: buildMissionPlan({ now, missions: MISSIONS, catalog: CATALOG, data }),
    daily: buildDailyPlan({ day: dayKey(now), dayStartMs: dayStart(now), now: now.getTime(), concepts: CONCEPTS, catalog: CATALOG, lessons: LESSONS, data }),
  };
}

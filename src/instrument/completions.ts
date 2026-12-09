import type { DailyPlan } from "../daily/plan";
import { isComplete, stepsDone } from "../daily/plan";
import type { MissionPlan } from "../mission/plan";
import type { AppEvent, EventProps } from "../progress/types";

export interface PendingEvent { name: "daily_complete" | "mission_complete"; props: EventProps }

/**
 * The completion events that should be saved now. A screen that has just built the plans asks this, saves what comes
 * back, and asks again after the save: the answer is then empty, so each completion is saved once.
 * - `daily_complete` (day): the day's loop is complete and the learner did at least one step. A day on which there was
 *   nothing to do is not a completion.
 * - `mission_complete` (mission, week): every step of the week's mission is done.
 * A completion is saved when the learner next opens Home or the daily loop on that day. A loop finished elsewhere and
 * never seen again that day is not saved.
 */
export function pendingCompletions(input: { daily: DailyPlan | null; mission: MissionPlan | null; events: readonly AppEvent[] }): PendingEvent[] {
  const { daily, mission, events } = input;
  const out: PendingEvent[] = [];
  if (daily && isComplete(daily) && stepsDone(daily) > 0 && !events.some((e) => e.name === "daily_complete" && e.props?.day === daily.day)) {
    out.push({ name: "daily_complete", props: { day: daily.day } });
  }
  if (mission && mission.complete && !events.some((e) => e.name === "mission_complete" && e.props?.mission === mission.mission.id && e.props?.week === mission.week)) {
    out.push({ name: "mission_complete", props: { mission: mission.mission.id, week: mission.week } });
  }
  return out;
}

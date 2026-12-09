import type { Challenge, LabId } from "../challenges/types";
import type { ProgressData } from "../progress/types";
import type { Mission } from "./missions";
import { daysLeftInWeek, weekIndex, weekKey, weekStart } from "./week";

/**
 * The weekly mission. Like the daily plan, it is a pure function of saved progress and the date, so it can be tested
 * without a browser. It is advice. Nothing is locked, and the steps can be done in any order.
 * Done means done this week: a challenge counts when it was passed since Monday, and the lab step counts when the
 * learner opened the lab from the mission this week (a `mission_step` event).
 */
export interface MissionStepState {
  id: string;
  kind: "lab" | "challenge";
  title: string;
  task: string;
  lab: LabId | null;
  challengeId: string | null;
  /** The catalog title of the challenge, so the learner sees what they will open. */
  challengeTitle: string | null;
  done: boolean;
  /** A challenge passed in an earlier week but not yet this week. It has to be passed again to count. */
  passedBefore: boolean;
  /** The first step not done yet. At most one step is current. */
  current: boolean;
}

export interface MissionPlan {
  /** The Monday that starts this week, like 2026-12-07. */
  week: string;
  daysLeft: number;
  mission: { id: string; title: string; story: string; lab: LabId };
  steps: MissionStepState[];
  doneCount: number;
  total: number;
  complete: boolean;
}

export interface MissionInput {
  now: Date;
  missions: Mission[];
  catalog: Challenge[];
  data: ProgressData;
}

/** The mission of the week. It changes on Monday, and every day of one week gives the same mission. */
export function pickMission(missions: Mission[], now: Date): Mission {
  if (missions.length === 0) throw new Error("There are no missions.");
  const i = ((weekIndex(now) % missions.length) + missions.length) % missions.length;
  return missions[i];
}

export function buildMissionPlan(input: MissionInput): MissionPlan {
  const { now, missions, catalog, data } = input;
  const mission = pickMission(missions, now);
  const week = weekKey(now);
  const startMs = weekStart(now).getTime();

  const visited = (stepId: string) => data.events.some((e) => e.name === "mission_step" && e.props?.mission === mission.id && e.props?.week === week && e.props?.step === stepId);
  const passedSince = (challengeId: string, ms: number) => data.attempts.some((a) => a.challengeId === challengeId && a.passed && a.at >= ms);

  const steps: MissionStepState[] = mission.steps.map((s) => {
    if (s.kind === "lab") {
      return { id: s.id, kind: "lab", title: s.title, task: s.task, lab: s.lab, challengeId: null, challengeTitle: null, done: visited(s.id), passedBefore: false, current: false };
    }
    const done = passedSince(s.challengeId, startMs);
    return {
      id: s.id, kind: "challenge", title: s.title, task: s.task, lab: null,
      challengeId: s.challengeId, challengeTitle: catalog.find((c) => c.id === s.challengeId)?.title ?? s.challengeId,
      done, passedBefore: !done && passedSince(s.challengeId, 0), current: false,
    };
  });
  const firstOpen = steps.findIndex((s) => !s.done);
  if (firstOpen >= 0) steps[firstOpen].current = true;

  const doneCount = steps.filter((s) => s.done).length;
  return {
    week, daysLeft: daysLeftInWeek(now),
    mission: { id: mission.id, title: mission.title, story: mission.story, lab: mission.lab },
    steps, doneCount, total: steps.length, complete: doneCount === steps.length,
  };
}

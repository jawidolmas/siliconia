import type { Challenge } from "../challenges/types";
import { isPredict, taggedChallenges, type Concept } from "../concepts/graph";
import { computeMastery, type ConceptMastery } from "../concepts/mastery";
import { recommend, reviewList } from "../concepts/path";
import type { Lesson } from "../lessons/types";
import type { ProgressData } from "../progress/types";
import { hasExample, makeExample, type FreshExample } from "./examples";
import { hashSeed } from "./rng";
import { dueConcepts } from "./schedule";

/**
 * The daily loop: recall (2), discover (5), experiment (5), challenge (5), explain (2) minutes.
 * The plan is a pure function of saved progress and the day, so it is the same all day and can be tested without a browser.
 * It is advice. Nothing is locked, and every step can be skipped.
 */
export type StepId = "recall" | "discover" | "experiment" | "challenge" | "explain";
export const STEP_IDS: readonly StepId[] = ["recall", "discover", "experiment", "challenge", "explain"];
export const STEP_MINUTES: Record<StepId, number> = { recall: 2, discover: 5, experiment: 5, challenge: 5, explain: 2 };
export const TOTAL_MINUTES = 19;

export interface RecallStep { conceptId: string; title: string; example: FreshExample; /** False when nothing is due and this is extra practice. */ due: boolean }
export interface DiscoverStep { lessonId: string; title: string; summary: string; minutes: number; revisit: boolean }
export interface ExperimentStep { lab: string; task: string }
export interface ChallengeStep { challengeId: string; title: string; again: boolean }
export interface ExplainStep { conceptId: string; title: string; prompt: string; /** The reference solution of a challenge for this concept, shown after the learner has written their own. */ model: string }

export interface DailyPlan {
  day: string;
  /** The concept the day is built around, or null when there is nothing to learn or revise. */
  focus: string | null;
  recall: RecallStep | null;
  discover: DiscoverStep | null;
  experiment: ExperimentStep | null;
  challenge: ChallengeStep | null;
  explain: ExplainStep | null;
  done: Record<StepId, boolean>;
}

/** The local calendar day, like 2026-12-09. */
export const dayKey = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Midnight at the start of the local day, in milliseconds. */
export const dayStart = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export interface PlanInput {
  day: string;
  dayStartMs: number;
  now: number;
  concepts: Concept[];
  catalog: Challenge[];
  lessons: Lesson[];
  data: ProgressData;
}

/** Which steps are finished today. Everything is read from saved attempts and events. */
export function doneToday(data: ProgressData, day: string, dayStartMs: number): Record<StepId, boolean> {
  const marked = (step: StepId) => data.events.some((e) => e.name === "daily_step" && e.props?.step === step && e.props?.day === day);
  return {
    recall: data.events.some((e) => e.name === "recall_answered" && e.props?.day === day),
    discover: marked("discover") || data.events.some((e) => e.name === "lesson_opened" && e.at >= dayStartMs),
    experiment: marked("experiment"),
    challenge: marked("challenge") || data.attempts.some((a) => a.passed && a.at >= dayStartMs),
    explain: marked("explain"),
  };
}

const lessonDone = (l: Lesson, passed: ReadonlySet<string>) => l.challenges.every((id) => passed.has(id));

export function buildDailyPlan(input: PlanInput): DailyPlan {
  const { day, dayStartMs, now, concepts, catalog, lessons, data } = input;
  const mastery = computeMastery(concepts, catalog, data);
  const title = (id: string) => concepts.find((c) => c.id === id)?.title ?? id;
  const passed = new Set(data.attempts.filter((a) => a.passed).map((a) => a.challengeId));
  const opened = (id: string) => data.lessons[id]?.opened === true;
  const done = doneToday(data, day, dayStartMs);

  // Focus: the suggested next concept, else something worth revising, else nothing.
  const focus = recommend(concepts, mastery)[0] ?? reviewList(concepts, mastery)[0] ?? null;

  // Recall. If the learner already answered today, keep that concept so the screen does not change under them.
  const answeredToday = data.events.find((e) => e.name === "recall_answered" && e.props?.day === day);
  const due = dueConcepts(concepts, mastery, catalog, data, now).filter((m) => hasExample(m.conceptId));
  const learned = concepts.filter((c) => mastery[c.id].passes > 0 && hasExample(c.id));
  let recallId: string | null = null;
  let isDue = false;
  if (typeof answeredToday?.props?.conceptId === "string") {
    recallId = answeredToday.props.conceptId;
    isDue = due.some((m) => m.conceptId === recallId) || answeredToday.props.due === true;
  } else if (due.length) {
    recallId = due[0].conceptId; isDue = true;
  } else if (learned.length) {
    recallId = learned[hashSeed(`${day}:recall`) % learned.length].id;
  }
  const example = recallId ? makeExample(recallId, `${day}:${recallId}`) : null;
  const recall: RecallStep | null = recallId && example ? { conceptId: recallId, title: title(recallId), example, due: isDue } : null;

  // Discover: a lesson that teaches the focus concept and is not opened yet, else the first lesson not yet done.
  const teaching = focus ? lessons.filter((l) => l.concepts.includes(focus)) : [];
  const fresh = teaching.find((l) => !opened(l.id)) ?? lessons.find((l) => !opened(l.id) && !lessonDone(l, passed));
  const revisit = !fresh ? (teaching.find((l) => !lessonDone(l, passed)) ?? teaching[0]) : undefined;
  const lesson = fresh ?? revisit;
  const discover: DiscoverStep | null = lesson ? { lessonId: lesson.id, title: lesson.title, summary: lesson.summary, minutes: lesson.minutes, revisit: !fresh } : null;

  // Experiment: the lab task of that lesson. Without a lesson, the lab of the focus concept's challenge.
  const labBlock = (l: Lesson | undefined) => l?.blocks.find((b) => b.kind === "lab");
  const block = labBlock(lesson) ?? labBlock(teaching[0]);
  const focusChallenges = focus ? taggedChallenges(catalog, focus) : [];
  const experiment: ExperimentStep | null = block && block.kind === "lab"
    ? { lab: block.lab, task: block.task }
    : focusChallenges[0] ? { lab: focusChallenges[0].lab, task: "Open the lab and try the idea on a small program before you start the challenge." } : null;

  // Challenge: the next one for the focus concept (a predict challenge first while mastery still needs one), else a weak one to retry, else any not yet passed.
  const m: ConceptMastery | undefined = focus ? mastery[focus] : undefined;
  const todo = focusChallenges.filter((c) => !passed.has(c.id));
  const pick = (m?.needsPredict ? todo.find(isPredict) : undefined) ?? todo[0];
  const weakId = reviewList(concepts, mastery).flatMap((id) => mastery[id].weakChallenges)[0];
  const weak = weakId ? catalog.find((c) => c.id === weakId) : undefined;
  const anyTodo = catalog.find((c) => !passed.has(c.id));
  const chosen = pick ?? weak ?? anyTodo;
  const challenge: ChallengeStep | null = chosen ? { challengeId: chosen.id, title: chosen.title, again: passed.has(chosen.id) } : null;

  // Explain: write the idea in your own words, then compare with a reference solution.
  const explainId = focus ?? recallId;
  const modelSource = explainId ? taggedChallenges(catalog, explainId)[0] : undefined;
  const explain: ExplainStep | null = explainId && modelSource
    ? { conceptId: explainId, title: title(explainId), prompt: `In two or three sentences, explain "${title(explainId)}" to a friend who has not met it. Say what happens and why.`, model: modelSource.solution }
    : null;

  return { day, focus, recall, discover, experiment, challenge, explain, done };
}

export const stepsDone = (plan: DailyPlan): number => STEP_IDS.filter((s) => plan.done[s]).length;
export const isComplete = (plan: DailyPlan): boolean => STEP_IDS.every((s) => plan.done[s] || plan[s] === null);

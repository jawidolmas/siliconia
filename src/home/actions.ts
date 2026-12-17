import type { Challenge, LabId } from "../challenges/types";
import { isPredict, taggedChallenges, type Concept } from "../concepts/graph";
import { computeMastery } from "../concepts/mastery";
import { recommend, reviewList } from "../concepts/path";
import type { Lesson } from "../lessons/types";
import type { ProgressData } from "../progress/types";

/**
 * The three actions on the home screen: Continue learning, Enter the lab, Solve a challenge.
 * Each one is a single, concrete next thing, picked from saved progress. Like the daily plan, it is a pure function,
 * it is advice, and nothing is locked.
 */
export type HomeAction =
  | { kind: "lesson"; targetId: string; title: string; detail: string; label: string }
  | { kind: "lab"; targetId: LabId; title: string; detail: string; label: string }
  | { kind: "challenge"; targetId: string; title: string; detail: string; label: string };

export interface HomeActions {
  /** `null` when every lesson has been opened and finished. */
  learn: Extract<HomeAction, { kind: "lesson" }> | null;
  /** Always present. A lab can be entered at any time. */
  lab: Extract<HomeAction, { kind: "lab" }>;
  /** `null` when every challenge in the catalog has been passed. */
  challenge: Extract<HomeAction, { kind: "challenge" }> | null;
}

export interface HomeInput {
  concepts: Concept[];
  catalog: Challenge[];
  lessons: Lesson[];
  data: ProgressData;
}

const LAB_NAME: Record<LabId, string> = { cpu: "CPU", cache: "Cache", ram: "RAM", pipeline: "Pipeline", debugger: "Debugger" };
const FIRST_LAB: LabId = "cpu";

export function buildHomeActions({ concepts, catalog, lessons, data }: HomeInput): HomeActions {
  const mastery = computeMastery(concepts, catalog, data);
  const passed = new Set(data.attempts.filter((a) => a.passed).map((a) => a.challengeId));
  const finished = (l: Lesson) => l.challenges.every((id) => passed.has(id));
  const opened = (l: Lesson) => data.lessons[l.id]?.opened === true;
  const focus = recommend(concepts, mastery)[0] ?? null;

  // Continue learning: the lesson opened most recently and not finished. Otherwise the next lesson to open.
  const recent = data.events
    .filter((e) => e.name === "lesson_opened" && typeof e.props?.lessonId === "string")
    .sort((a, b) => b.at - a.at)
    .map((e) => lessons.find((l) => l.id === e.props!.lessonId))
    .find((l): l is Lesson => l !== undefined && !finished(l));
  const underway = recent ?? lessons.find((l) => opened(l) && !finished(l));
  const teaching = focus ? lessons.filter((l) => l.concepts.includes(focus)) : [];
  const fresh = teaching.find((l) => !opened(l)) ?? lessons.find((l) => !opened(l) && !finished(l));
  const lesson = underway ?? fresh;
  const learn: HomeActions["learn"] = lesson
    ? underway
      ? { kind: "lesson", targetId: lesson.id, title: lesson.title, label: "Continue the lesson", detail: `${lesson.challenges.filter((id) => passed.has(id)).length} of ${lesson.challenges.length} of its challenges passed.` }
      : { kind: "lesson", targetId: lesson.id, title: lesson.title, label: "Start the lesson", detail: lesson.summary }
    : null;

  // Enter the lab: the lab of that lesson (its own task is written for the lesson page, so it is not repeated here), else the lab of the challenge opened last, else the CPU lab.
  const block = lesson?.blocks.find((b) => b.kind === "lab");
  const lastChallenge = catalog.find((c) => c.id === data.lastChallengeId);
  const lab: HomeActions["lab"] = block && block.kind === "lab"
    ? { kind: "lab", targetId: block.lab, title: `${LAB_NAME[block.lab]} lab`, label: `Open the ${LAB_NAME[block.lab]} lab`, detail: `Try the ideas from "${lesson!.title}" on a small program of your own.` }
    : lastChallenge
      ? { kind: "lab", targetId: lastChallenge.lab, title: `${LAB_NAME[lastChallenge.lab]} lab`, label: `Open the ${LAB_NAME[lastChallenge.lab]} lab`, detail: `The lab of the challenge you opened last: ${lastChallenge.title}.` }
      : { kind: "lab", targetId: FIRST_LAB, title: `${LAB_NAME[FIRST_LAB]} lab`, label: `Open the ${LAB_NAME[FIRST_LAB]} lab`, detail: "Write a small program and step through it, one instruction at a time." };

  // Solve a challenge: the one left half done, else the next one for the suggested concept, else a weak one, else any not yet passed.
  const resume = lastChallenge && !passed.has(lastChallenge.id) ? lastChallenge : undefined;
  const todo = (focus ? taggedChallenges(catalog, focus) : []).filter((c) => !passed.has(c.id));
  const next = (focus && mastery[focus].needsPredict ? todo.find(isPredict) : undefined) ?? todo[0];
  const weakId = reviewList(concepts, mastery).flatMap((id) => mastery[id].weakChallenges)[0];
  const weak = weakId ? catalog.find((c) => c.id === weakId) : undefined;
  const any = catalog.find((c) => !passed.has(c.id));
  const chosen = resume ?? next ?? weak ?? any;
  const challenge: HomeActions["challenge"] = chosen
    ? {
        kind: "challenge", targetId: chosen.id, title: chosen.title,
        label: resume ? "Continue the challenge" : passed.has(chosen.id) ? "Practise again" : "Open the challenge",
        detail: resume ? "You opened this one last and have not passed it yet."
          : passed.has(chosen.id) ? "Your first pass took three or more attempts. Doing it again makes it stick."
          : "The simulator checks your answer.",
      }
    : null;

  return { learn, lab, challenge };
}

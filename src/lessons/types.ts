/**
 * Lesson contract. A lesson teaches one idea and always ends in a challenge,
 * so mastery is earned through the simulator, never through reading.
 * Content is plain data. Rendering and validation are generic.
 */

import type { LabId } from "../challenges/types";

/** A paragraph of plain text. Separate paragraphs with a blank line. */
export interface TextBlock {
  kind: "text";
  body: string;
}

/** A short monospace snippet (assembly, trace, bit pattern). Not executed. */
export interface CodeBlock {
  kind: "code";
  body: string;
  caption?: string;
}

/** Asks the learner to commit to an answer before the lab is opened. The answer is revealed on request. */
export interface PredictBlock {
  kind: "predict";
  question: string;
  answer: string;
}

/** Sends the learner into a lab to try something. Reading the lab is not checked; the challenge is. */
export interface LabBlock {
  kind: "lab";
  lab: LabId;
  /** What to try, one or two sentences. */
  task: string;
}

export type Block = TextBlock | CodeBlock | PredictBlock | LabBlock;

export interface Lesson {
  id: string; // kebab-case, unique
  title: string;
  summary: string; // one sentence, shown in the Academy list
  concepts: string[]; // same vocabulary as Challenge.concepts; feeds the prerequisite graph later
  /** Lesson ids that should come first. Must not form a cycle. */
  requires: string[];
  minutes: number; // honest estimate, 5 to 20
  blocks: Block[];
  /** Challenge ids that close the lesson. At least one. Each must exist in the challenge catalog. */
  challenges: string[];
}

/** Per-learner state for one lesson. JSON-serialisable so it can be saved later. */
export interface LessonProgress {
  opened: boolean;
  /** Indexes of predict blocks the learner has revealed. */
  predictionsRevealed: number[];
}

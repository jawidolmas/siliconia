/**
 * Challenge contract. A challenge is checked by running a simulator, never by multiple choice.
 * The runner is generic. Each challenge type supplies a `Checker` that talks to an engine.
 */

export type Visibility = "public" | "hidden";
export type LabId = "cpu" | "cache" | "ram" | "pipeline" | "debugger";

export interface Case<I = unknown> {
  id: string;
  visibility: Visibility;
  /** Shown to the learner for every case. For hidden cases use a neutral label, e.g. "Hidden case 1". */
  label: string;
  input: I;
}

export interface Challenge<I = unknown, S = unknown> {
  id: string; // kebab-case, unique
  title: string;
  type: string; // must match a registered Checker
  lab: LabId;
  concepts: string[]; // feeds the prerequisite graph later
  prompt: string;
  cases: Case<I>[];
  hints: string[]; // progressive: most general first, most specific last
  solution: string; // editorial text, shown only when unlocked
  reference: S; // an author-supplied correct submission; the test suite proves it passes
}

/** What a checker reports for one case. The checker decides what to reveal. */
export interface Outcome {
  passed: boolean;
  expected?: string;
  actual?: string;
  /** Engine event lines. The runner shows them only for a failed public case. */
  trace?: string[];
  note?: string;
}

export interface Checker<I = unknown, S = unknown> {
  type: string;
  /** False for types where a hidden case makes no sense (for example, pure prediction). */
  allowsHidden: boolean;
  /** Most cases a challenge of this type may have. Use 1 when one submission cannot fit several cases. */
  maxCases?: number;
  /** Turn raw learner input into a typed submission. Throw an Error with a learner-readable message. */
  parseSubmission(raw: unknown): S;
  /** Authoring errors in one case input (for example, a program that does not assemble). */
  validateCase(input: I): string[];
  /** Run the simulator and compare. May throw; the runner turns that into a failed case. */
  check(input: I, submission: S): Outcome;
}

// The registry stores checkers of different input types side by side, so it must erase them.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyChecker = Checker<any, any>;
export type CheckerRegistry = Record<string, AnyChecker>;

export interface CaseDetail {
  expected?: string;
  actual?: string;
  trace?: string[];
  note?: string;
}
export interface CaseResult {
  id: string;
  label: string;
  visibility: Visibility;
  passed: boolean;
  /** Present for public cases only. Hidden cases report pass or fail and nothing else. */
  detail?: CaseDetail;
}
export interface Verdict {
  challengeId: string;
  passed: boolean;
  /** Set when the submission could not be understood. No case was run. */
  error?: string;
  cases: CaseResult[];
  publicPassed: number;
  publicTotal: number;
  hiddenPassed: number;
  hiddenTotal: number;
}

/** Per-learner state for one challenge. JSON-serialisable so it can be saved later. */
export interface Progress {
  attempts: number;
  hintsRevealed: number;
  passed: boolean;
}

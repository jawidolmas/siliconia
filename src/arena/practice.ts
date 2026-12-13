import type { Challenge, Progress } from "../challenges";
import { LAB_LABEL, statusOf, STATUS_LABEL, TYPE_LABEL, type Status } from "./forms";

/** Pure view logic for the Practice table. No React here, so it can be tested without a browser. */

export const ANY = "all";
export interface PracticeFilters { lab: string; type: string; status: string }
export const NO_FILTERS: PracticeFilters = { lab: ANY, type: ANY, status: ANY };
export const isFiltered = (f: PracticeFilters): boolean => f.lab !== ANY || f.type !== ANY || f.status !== ANY;

/** The challenge pinned to the top: what the learner opened last and has not passed, else the next one for the concept in focus. */
export interface Suggestion { challengeId: string; tag: "Continue" | "Suggested" | "Review" }
/** Names the pin from the label the home screen gives the same advice, so both screens say the same thing. */
export const suggestionTag = (label: string): Suggestion["tag"] => (label.startsWith("Continue") ? "Continue" : label.startsWith("Practise") ? "Review" : "Suggested");

export interface PracticeRow { challenge: Challenge; status: Status; tag: Suggestion["tag"] | null }

/** Rows that match the filters, the suggested one first and the rest in catalog order. A suggestion the filters hide is not pinned. */
export function practiceRows(catalog: readonly Challenge[], progressOf: (c: Challenge) => Progress, suggestion: Suggestion | null, f: PracticeFilters): PracticeRow[] {
  const rows = catalog
    .map((challenge): PracticeRow => {
      const p = progressOf(challenge);
      return { challenge, status: statusOf(p.attempts, p.passed), tag: suggestion?.challengeId === challenge.id ? suggestion.tag : null };
    })
    .filter((r) => (f.lab === ANY || r.challenge.lab === f.lab) && (f.type === ANY || r.challenge.type === f.type) && (f.status === ANY || r.status === f.status));
  return [...rows.filter((r) => r.tag), ...rows.filter((r) => !r.tag)];
}

export interface Choice { value: string; label: string }
/** What each filter offers: only values the catalog has, in the order they first appear, with "all" first. */
export function filterChoices(catalog: readonly Challenge[]): { lab: Choice[]; type: Choice[]; status: Choice[] } {
  const seen = (pick: (c: Challenge) => string, label: Record<string, string>): Choice[] =>
    [...new Set(catalog.map(pick))].map((v) => ({ value: v, label: label[v] ?? v }));
  return {
    lab: [{ value: ANY, label: "All labs" }, ...seen((c) => c.lab, LAB_LABEL)],
    type: [{ value: ANY, label: "All types" }, ...seen((c) => c.type, TYPE_LABEL)],
    status: [{ value: ANY, label: "Any status" }, ...(Object.keys(STATUS_LABEL) as Status[]).map((s) => ({ value: s, label: STATUS_LABEL[s] }))],
  };
}

import { evaluate } from "./runner";
import type { Challenge, CheckerRegistry } from "./types";

export const MAX_HINTS = 4;

/** Authoring checks. A challenge catalog must return no errors before it ships. */
export function validateChallenge(c: Challenge, checkers: CheckerRegistry): string[] {
  const errs: string[] = [];
  const at = (m: string) => errs.push(`${c.id || "(no id)"}: ${m}`);

  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(c.id)) at("id must be kebab-case.");
  if (!c.title.trim()) at("title is empty.");
  if (!c.prompt.trim()) at("prompt is empty.");
  if (!c.solution.trim()) at("solution is empty.");
  if (c.concepts.length === 0) at("needs at least one concept.");
  if (c.hints.length < 1 || c.hints.length > MAX_HINTS) at(`needs 1 to ${MAX_HINTS} hints.`);
  if (c.hints.some((h) => !h.trim())) at("a hint is empty.");

  const checker = checkers[c.type];
  if (!checker) {
    at(`no checker registered for type "${c.type}".`);
    return errs;
  }

  const ids = new Set<string>();
  for (const k of c.cases) {
    if (ids.has(k.id)) at(`duplicate case id "${k.id}".`);
    ids.add(k.id);
    if (!k.label.trim()) at(`case "${k.id}" has no label.`);
    if (k.visibility === "hidden" && !checker.allowsHidden) at(`type "${c.type}" does not allow hidden cases ("${k.id}").`);
    for (const e of checker.validateCase(k.input)) at(`case "${k.id}": ${e}`);
  }
  if (checker.maxCases !== undefined && c.cases.length > checker.maxCases) at(`type "${c.type}" allows at most ${checker.maxCases} case(s).`);
  if (!c.cases.some((k) => k.visibility === "public")) at("needs at least one public case.");
  if (checker.allowsHidden && !c.cases.some((k) => k.visibility === "hidden")) at("needs at least one hidden case.");

  // The reference solution must pass. This is the content-correctness gate.
  if (errs.length === 0) {
    const v = evaluate(c, c.reference, checkers);
    if (!v.passed) at(`reference solution does not pass${v.error ? ": " + v.error : ""}.`);
  }
  return errs;
}

/** Validate a whole catalog, including duplicate challenge ids across it. */
export function validateCatalog(list: Challenge[], checkers: CheckerRegistry): string[] {
  const errs: string[] = [];
  const seen = new Set<string>();
  for (const c of list) {
    if (seen.has(c.id)) errs.push(`${c.id}: duplicate challenge id.`);
    seen.add(c.id);
    errs.push(...validateChallenge(c, checkers));
  }
  return errs;
}

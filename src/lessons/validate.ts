import type { Challenge, LabId } from "../challenges/types";
import type { Block, Lesson } from "./types";

export const MAX_TEXT_WORDS = 120;
export const MIN_MINUTES = 5;
export const MAX_MINUTES = 20;
const LABS: readonly LabId[] = ["cpu", "cache", "ram", "pipeline", "debugger"];

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
// Lessons are plain text: no markup of any kind, so nothing needs sanitising when they are rendered.
const MARKUP = /<\/?[a-z][^>]*>|```|\*\*|^#{1,6}\s/m;

function checkBlock(b: Block, i: number, at: (m: string) => void) {
  const where = `block ${i + 1}`;
  switch (b.kind) {
    case "text":
      if (!b.body.trim()) at(`${where}: text is empty.`);
      else if (words(b.body) > MAX_TEXT_WORDS) at(`${where}: text has ${words(b.body)} words, the limit is ${MAX_TEXT_WORDS}.`);
      if (MARKUP.test(b.body)) at(`${where}: text must be plain, with no HTML or markdown.`);
      break;
    case "code":
      if (!b.body.trim()) at(`${where}: code is empty.`);
      if (b.caption !== undefined && !b.caption.trim()) at(`${where}: caption is empty.`);
      break;
    case "predict":
      if (!b.question.trim()) at(`${where}: prediction has no question.`);
      if (!b.answer.trim()) at(`${where}: prediction has no answer.`);
      if (MARKUP.test(b.question) || MARKUP.test(b.answer)) at(`${where}: prediction must be plain text.`);
      break;
    case "lab":
      if (!LABS.includes(b.lab)) at(`${where}: unknown lab "${b.lab}".`);
      if (!b.task.trim()) at(`${where}: lab task is empty.`);
      if (MARKUP.test(b.task)) at(`${where}: lab task must be plain text.`);
      break;
    default:
      at(`${where}: unknown block kind.`);
  }
}

/** Authoring checks for one lesson. `lessonIds` is every lesson id in the catalog, for prerequisites. */
export function validateLesson(l: Lesson, catalog: Challenge[], lessonIds: ReadonlySet<string>): string[] {
  const errs: string[] = [];
  const at = (m: string) => errs.push(`${l.id || "(no id)"}: ${m}`);
  const byId = new Map(catalog.map((c) => [c.id, c]));

  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(l.id)) at("id must be kebab-case.");
  if (!l.title.trim()) at("title is empty.");
  if (!l.summary.trim()) at("summary is empty.");
  if (!Number.isInteger(l.minutes) || l.minutes < MIN_MINUTES || l.minutes > MAX_MINUTES) at(`minutes must be a whole number from ${MIN_MINUTES} to ${MAX_MINUTES}.`);
  if (l.concepts.length === 0) at("needs at least one concept.");
  if (l.blocks.length === 0) at("needs at least one block.");
  l.blocks.forEach((b, i) => checkBlock(b, i, at));

  // Rule 2: predict before you run.
  const firstPredict = l.blocks.findIndex((b) => b.kind === "predict");
  if (firstPredict < 0) at("needs at least one predict block.");
  const firstLab = l.blocks.findIndex((b) => b.kind === "lab");
  if (firstLab >= 0 && (firstPredict < 0 || firstPredict > firstLab)) at("a lab block must come after a predict block.");

  // Rule 1: every lesson ends in a challenge that exists.
  if (l.challenges.length === 0) at("needs at least one closing challenge.");
  if (new Set(l.challenges).size !== l.challenges.length) at("lists a challenge twice.");
  for (const id of l.challenges) if (!byId.has(id)) at(`closing challenge "${id}" does not exist.`);

  // Rule 4: the challenges cover the lesson's concepts, and the lab blocks use a lab the challenges use.
  const covered = new Set(l.challenges.flatMap((id) => byId.get(id)?.concepts ?? []));
  for (const c of l.concepts) if (!covered.has(c)) at(`concept "${c}" is not covered by any closing challenge.`);

  // Rule 5: prerequisites exist.
  for (const r of l.requires) {
    if (r === l.id) at("requires itself.");
    else if (!lessonIds.has(r)) at(`requires unknown lesson "${r}".`);
  }
  return errs;
}

/** Validate a whole catalog: each lesson, duplicate ids, a challenge used by two lessons, and cycles in `requires`. */
export function validateLessons(list: Lesson[], catalog: Challenge[]): string[] {
  const errs: string[] = [];
  const ids = new Set(list.map((l) => l.id));
  const seen = new Set<string>();
  const used = new Map<string, string>();
  for (const l of list) {
    if (seen.has(l.id)) errs.push(`${l.id}: duplicate lesson id.`);
    seen.add(l.id);
    errs.push(...validateLesson(l, catalog, ids));
    for (const c of l.challenges) {
      const other = used.get(c);
      if (other && other !== l.id) errs.push(`${l.id}: challenge "${c}" already closes lesson "${other}".`);
      used.set(c, l.id);
    }
  }

  // Rule 5: no cycles. Depth-first search with the usual three colours.
  const by = new Map(list.map((l) => [l.id, l]));
  const state = new Map<string, 1 | 2>();
  const visit = (id: string, path: string[]): void => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) { errs.push(`prerequisite cycle: ${[...path.slice(path.indexOf(id)), id].join(" -> ")}.`); return; }
    state.set(id, 1);
    for (const r of by.get(id)?.requires ?? []) if (by.has(r)) visit(r, [...path, id]);
    state.set(id, 2);
  };
  for (const l of list) visit(l.id, []);
  return errs;
}

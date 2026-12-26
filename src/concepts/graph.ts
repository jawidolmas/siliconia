import type { Challenge } from "../challenges/types";
import type { Lesson } from "../lessons/types";

/** A skill the learner can master. Arrows in the graph point from `needs` to the concept that needs them. */
export interface Concept {
  id: string;
  title: string;
  needs: string[];
}

/**
 * The concept graph from docs/CURRICULUM_AND_PROGRESS.md. The order here is the order the dashboard suggests things in,
 * so a concept always comes after everything it needs.
 */
export const CONCEPTS: Concept[] = [
  { id: "binary-representation", title: "Binary representation", needs: [] },
  { id: "twos-complement", title: "Two's complement", needs: ["binary-representation"] },
  { id: "registers", title: "Registers", needs: ["binary-representation"] },
  { id: "alu", title: "The ALU", needs: ["twos-complement", "registers"] },
  { id: "memory-access", title: "Loads and stores", needs: ["alu", "registers"] },
  { id: "branches", title: "Branches and jumps", needs: ["alu", "registers"] },
  { id: "control-signals", title: "Control signals", needs: ["memory-access", "branches"] },
  { id: "debugging", title: "Debugging the datapath", needs: ["control-signals"] },
  { id: "locality", title: "Locality", needs: ["memory-access"] },
  { id: "cache-mapping", title: "Cache mapping", needs: ["locality", "binary-representation"] },
  { id: "associativity", title: "Associativity", needs: ["cache-mapping"] },
  { id: "replacement", title: "Replacement policies", needs: ["associativity"] },
  { id: "miss-types", title: "Miss types", needs: ["associativity"] },
  { id: "write-policy", title: "Write policies", needs: ["cache-mapping"] },
  { id: "amat", title: "Average memory access time", needs: ["miss-types", "locality"] },
  { id: "pipelining", title: "Pipelining", needs: ["control-signals"] },
  { id: "data-hazards", title: "Data hazards", needs: ["pipelining", "registers"] },
  { id: "forwarding", title: "Forwarding", needs: ["data-hazards"] },
  { id: "control-hazards", title: "Control hazards", needs: ["pipelining", "branches"] },
  { id: "branch-prediction", title: "Branch prediction", needs: ["control-hazards"] },
  { id: "pointers", title: "Pointers", needs: ["memory-access"] },
  { id: "heap", title: "Stack and heap", needs: ["pointers"] },
  { id: "arrays-bounds", title: "Arrays and bounds", needs: ["pointers"] },
  { id: "linked-lists", title: "Linked lists", needs: ["heap"] },
];

export const conceptById = (id: string, graph: Concept[] = CONCEPTS): Concept | undefined => graph.find((c) => c.id === id);

/** A predict challenge asks for a prediction. Everything else (find the bug, configure) is another type. */
export const isPredict = (c: Pick<Challenge, "type">): boolean => c.type.startsWith("predict-");

/** The challenges tagged with a concept, in catalog order. */
export const taggedChallenges = (catalog: Challenge[], conceptId: string): Challenge[] => catalog.filter((c) => c.concepts.includes(conceptId));

/** Concepts with fewer than two challenges. Until a second one is written, one pass masters them. */
export const thinConcepts = (graph: Concept[], catalog: Challenge[]): string[] => graph.filter((c) => taggedChallenges(catalog, c.id).length === 1).map((c) => c.id);

/** Authoring checks. The graph, the challenge tags and the lesson concepts must all agree. */
export function validateGraph(graph: Concept[], catalog: Challenge[], lessons: Lesson[]): string[] {
  const errs: string[] = [];
  const ids = new Set<string>();
  for (const c of graph) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(c.id)) errs.push(`${c.id}: id must be kebab-case.`);
    if (ids.has(c.id)) errs.push(`${c.id}: duplicate concept id.`);
    ids.add(c.id);
    if (!c.title.trim()) errs.push(`${c.id}: title is empty.`);
  }
  for (const c of graph) {
    if (new Set(c.needs).size !== c.needs.length) errs.push(`${c.id}: lists a prerequisite twice.`);
    for (const n of c.needs) {
      if (n === c.id) errs.push(`${c.id}: needs itself.`);
      else if (!ids.has(n)) errs.push(`${c.id}: needs unknown concept "${n}".`);
    }
  }

  // No cycles: depth-first search with three colours.
  const by = new Map(graph.map((c) => [c.id, c]));
  const state = new Map<string, 1 | 2>();
  const visit = (id: string, path: string[]): void => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) { errs.push(`prerequisite cycle: ${[...path.slice(path.indexOf(id)), id].join(" -> ")}.`); return; }
    state.set(id, 1);
    for (const n of by.get(id)?.needs ?? []) if (by.has(n)) visit(n, [...path, id]);
    state.set(id, 2);
  };
  for (const c of graph) visit(c.id, []);

  // Every tag a challenge or lesson uses must exist, and every concept needs at least one challenge to be masterable.
  for (const ch of catalog) for (const t of ch.concepts) if (!ids.has(t)) errs.push(`${ch.id}: concept tag "${t}" is not in the concept graph.`);
  for (const l of lessons) for (const t of l.concepts) if (!ids.has(t)) errs.push(`${l.id}: concept "${t}" is not in the concept graph.`);
  for (const c of graph) if (taggedChallenges(catalog, c.id).length === 0) errs.push(`${c.id}: no challenge is tagged with it, so it can never be mastered.`);
  return errs;
}

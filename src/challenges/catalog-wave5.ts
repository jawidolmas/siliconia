import { findBug, memoryAt, type MemoryAsk, type MemoryBugInput, type MemoryBugSubmission, type PredictMemoryInput, type PredictMemorySubmission } from "./checkers/memory";
import type { Challenge } from "./types";

/** Debugger challenges. Reference answers come from running the program, never typed by hand. */

const src = (...lines: string[]) => lines.join("\n");

function predict(id: string, title: string, concept: string, source: string, line: number, ask: MemoryAsk[], hints: string[], solution: string): Challenge<PredictMemoryInput, PredictMemorySubmission> {
  const input = { source, line, ask };
  return {
    id, title, type: "predict-memory", lab: "debugger", concepts: [concept],
    prompt: `Predict the values when the program reaches line ${line}, before that line runs.`,
    cases: [{ id: "main", visibility: "public", label: "Program", input }],
    hints, solution, reference: { values: memoryAt(input) },
  };
}

function bug(id: string, title: string, concept: string, make: (n: number) => string, n: number, other: number, hints: string[], solution: string): Challenge<MemoryBugInput, MemoryBugSubmission> {
  return {
    id, title, type: "find-bug-memory", lab: "debugger", concepts: [concept],
    prompt: "This program has one memory bug. Name the line and the kind of bug. For a leak, name the line that allocated the lost block.",
    cases: [
      { id: "seen", visibility: "public", label: "Program", input: { source: make(n) } },
      { id: "hidden-1", visibility: "hidden", label: "Hidden case 1", input: { source: make(other) } },
    ],
    hints, solution, reference: findBug({ source: make(n) }),
  };
}

const variable = (name: string): MemoryAsk => ({ key: name, label: name, kind: "var", name });
const blocks: MemoryAsk = { key: "blocks", label: "Live heap blocks", kind: "blocks" };
const bytes: MemoryAsk = { key: "bytes", label: "Live heap bytes", kind: "bytes" };

export const WAVE5_DEBUGGER = [
  predict("predict-pointer-write", "Write through a pointer", "pointers",
    src("int main(void) {", "  int a = 3;", "  int b = 8;", "  int *p = &a;", "  *p = b + 1;", "  p = &b;", "  *p = a * 2;", "  return 0;", "}"),
    8, [variable("a"), variable("b")],
    ["Follow where p points after each line.", "Line 5 changes a, not p.", "Line 7 uses the new value of a."],
    "Line 5 stores 9 in a. p then points at b, so line 7 stores 18 in b."),
  predict("predict-heap-count", "What is still on the heap?", "heap",
    src("int main(void) {", "  int *a = malloc(4 * sizeof(int));", "  int *b = malloc(10 * sizeof(int));", "  free(a);", "  int *c = malloc(2 * sizeof(int));", "  return 0;", "}"),
    6, [blocks, bytes],
    ["Count only blocks not yet freed.", "An int is 4 bytes.", "a is gone. b and c remain."],
    "b holds 40 bytes and c holds 8: two live blocks, 48 bytes."),
  predict("predict-list-sum", "Walk the list", "linked-lists",
    src("struct node { int value; struct node *next; };", "int main(void) {", "  struct node *head = NULL;", "  for (int i = 1; i <= 3; i++) {", "    struct node *n = malloc(sizeof(struct node));", "    n->value = i * i;", "    n->next = head;", "    head = n;", "  }", "  int first = head->value;", "  int second = head->next->value;", "  return 0;", "}"),
    12, [variable("first"), variable("second"), blocks],
    ["Each new node goes in front.", "The last node made is at the head.", "The values are 1, 4 and 9."],
    "Nodes are added at the front, so the list is 9, 4, 1, in three blocks."),
  bug("bug-use-after-free", "Read after free", "heap",
    (n) => src("int main(void) {", "  int *p = malloc(sizeof(int));", `  *p = ${n};`, "  free(p);", "  int x = *p;", "  return x;", "}"),
    5, 12,
    ["Look at what happens to p after free.", "The pointer still holds the old address.", "Which line reads through it?"],
    "Line 5 reads a block that line 4 freed: use after free."),
  bug("bug-off-by-one", "One too many", "arrays-bounds",
    (n) => src("int main(void) {", `  int *a = malloc(${n} * sizeof(int));`, `  for (int i = 0; i <= ${n}; i++)`, "    a[i] = i;", "  free(a);", "  return 0;", "}"),
    5, 7,
    ["How many times does the loop run?", "Compare the last index with the size.", "<= allows one extra index."],
    "The loop writes a[n], one past the block, on line 4: heap overflow."),
  bug("bug-lost-block", "The lost block", "heap",
    (n) => src("int main(void) {", "  int *p = malloc(sizeof(int));", `  *p = ${n};`, "  p = malloc(sizeof(int));", "  *p = 2;", "  free(p);", "  return 0;", "}"),
    1, 9,
    ["Count the calls to malloc and to free.", "One address is overwritten.", "Which allocation can no longer be freed?"],
    "Line 4 overwrites the only pointer to the block from line 2, so that block leaks."),
] as unknown as Challenge[];

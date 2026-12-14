import type { Sample } from "../../ui-kit/SamplePicker";

export const PIPELINE_SAMPLE = `# One run with a data dependency, a load-use, and a loop branch
addi x1, x0, 4
sw   x1, 0(x0)
lw   x2, 0(x0)
add  x3, x2, x1
loop:
addi x1, x1, -1
bne  x1, x0, loop
sw   x3, 4(x0)
`;

/** Programs for the pipeline lab. Each one is short, so the whole diagram fits on screen. */
export const PIPELINE_SAMPLES: Sample[] = [
  { id: "mixed", title: "Dependency, load-use and a loop", note: "Everything at once: a forwarded value, a load-use stall and a loop branch.", source: PIPELINE_SAMPLE },
  {
    id: "chain", title: "A chain of dependent adds",
    note: "Each add needs the one before it. Turn forwarding off and count the stalls.",
    source: `# Every instruction needs the result of the one before it
addi x1, x0, 1
add  x2, x1, x1
add  x3, x2, x2
add  x4, x3, x3
add  x5, x4, x4
`,
  },
  {
    id: "loaduse", title: "Load-use hazard",
    note: "The add needs a value that is still being loaded. One stall is left even with forwarding on.",
    source: `# A load followed at once by the instruction that uses it
addi x1, x0, 7
sw   x1, 0(x0)
lw   x2, 0(x0)
add  x3, x2, x2
addi x4, x0, 1
`,
  },
  {
    id: "loop", title: "A loop to predict",
    note: "One branch taken seven times, then not taken. Compare the four branch settings.",
    source: `# A loop that runs 8 times, so one branch is taken 7 times
addi x1, x0, 8
addi x2, x0, 0
loop:
add  x2, x2, x1
addi x1, x1, -1
bne  x1, x0, loop
`,
  },
  {
    id: "free", title: "No hazards at all",
    note: "Five independent instructions. One finishes every cycle after the pipeline fills.",
    source: `# Nothing depends on anything else
addi x1, x0, 1
addi x2, x0, 2
addi x3, x0, 3
addi x4, x0, 4
addi x5, x0, 5
`,
  },
];

import type { Sample } from "../../ui-kit/SamplePicker";
import { SAMPLE } from "./engine";

/** Programs for the single-cycle CPU lab. Each one runs to the end, and each shows one idea. */
export const CPU_SAMPLES: Sample[] = [
  { id: "sum", title: "Sum 1 to 5", note: "A loop and a branch, then a store and a load. x2 ends at 15.", source: SAMPLE },
  {
    id: "wrap", title: "Wrap-around and signs",
    note: "The same 32 bits read two ways. x3 wraps to the most negative number; slt and sltu disagree about it.",
    source: `# 32 bits wrap around: the biggest positive number plus one is the most negative
lui  x1, 0x80000     # x1 = 0x80000000, the most negative number
addi x2, x1, -1      # x2 = 0x7fffffff, the biggest positive number
addi x3, x2, 1       # x3 = 0x80000000 again: it wrapped
slt  x4, x3, x0      # x4 = 1: read as signed, it is below zero
sltu x5, x3, x0      # x5 = 0: read as unsigned, it is not
`,
  },
  {
    id: "array", title: "Fill an array and add it up",
    note: "Two loops over data memory: store 1 to 4, read them back. x4 ends at 10.",
    source: `# Store 1, 2, 3, 4 in memory, then add them up
addi x1, x0, 1       # the next value
addi x2, x0, 0       # the byte address
addi x3, x0, 16      # stop at address 16
fill:
sw   x1, 0(x2)
addi x1, x1, 1
addi x2, x2, 4
bne  x2, x3, fill
addi x2, x0, 0
addi x4, x0, 0
sum:
lw   x5, 0(x2)
add  x4, x4, x5
addi x2, x2, 4
bne  x2, x3, sum
`,
  },
  {
    id: "divide", title: "Divide by subtracting",
    note: "A branch that exits the loop. 20 divided by 3 gives x3 = 6 and leaves x1 = 2.",
    source: `# Count how many times 3 fits in 20 by repeated subtraction
addi x1, x0, 20
addi x2, x0, 3
addi x3, x0, 0
again:
blt  x1, x2, done
sub  x1, x1, x2
addi x3, x3, 1
j    again
done:
nop
`,
  },
  {
    id: "logic", title: "Logic and shifts",
    note: "and, or, xor and the three shifts. srai keeps the sign, srli does not.",
    source: `# Bit operations on 12 (1100) and 10 (1010)
addi x1, x0, 12
addi x2, x0, 10
and  x3, x1, x2      # 8
or   x4, x1, x2      # 14
xor  x5, x1, x2      # 6
slli x6, x1, 2       # 48
srli x7, x6, 3       # 6
addi x8, x0, -16
srai x9, x8, 2       # -4: the sign bit is copied in
srli x10, x8, 28     # 15: zeros are shifted in
`,
  },
];

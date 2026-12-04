import { observeFault, type FindBugInput, type FindBugSubmission } from "./checkers";
import type { Challenge } from "./types";

/**
 * Wave 2: find the bug (catalog 12 to 16).
 * Every observed run is recorded from the real simulator with `observeFault`, never typed by hand.
 * Where two faults look alike on the public run, a hidden case must tell them apart. The test suite proves it:
 * each challenge accepts exactly one fault.
 */

type Fault = FindBugSubmission["fault"];
type Spec = { program: string; regs: number[]; mem?: number[] };

const run = (fault: Fault, s: Spec, id: string, label: string, visibility: "public" | "hidden") => ({
  id, visibility, label,
  input: { program: s.program, observed: observeFault(s.program, fault, s.regs, s.mem ?? []) } satisfies FindBugInput,
});

const bug = (
  id: string, title: string, concepts: string[], prompt: string, fault: Fault,
  pub: Spec, hidden: Spec[], hints: string[], solution: string,
): Challenge<FindBugInput, FindBugSubmission> => ({
  id, title, type: "find-bug-cpu", lab: "cpu", concepts, prompt, hints, solution,
  reference: { fault },
  cases: [
    run(fault, pub, "seen", "Observed run", "public"),
    ...hidden.map((h, i) => run(fault, h, `hidden-${i + 1}`, `Hidden case ${i + 1}`, "hidden")),
  ],
});

const regWrite = bug(
  "find-bug-regwrite", "Nothing sticks", ["control-signals", "debugging"],
  "The program loads numbers into registers and adds them, but every register ends at zero. Name the fault that explains it. More than one fault can leave this picture on the shown run, so your answer is also tried on a program you cannot see.",
  "regwrite-stuck-low",
  { program: "li x1, 5\nli x2, 7\nadd x3, x1, x2", regs: [1, 2, 3] },
  [{ program: "jal x4, 8\nli x5, 1\nli x6, 2", regs: [4, 5, 6] }],
  [
    "Run the program on a healthy CPU in the lab, then again with each fault injected, and compare the registers.",
    "Two different faults leave every register at 0 for this program. Find both of them.",
    "Write a small program with jal. One of the two faults still lets jal write its return address. The other does not.",
  ],
  "Both regWrite stuck at 0 and aluSrc stuck at 0 leave every register at 0 here: the first blocks every register write, the second makes li add zero instead of its immediate. They differ on jal, which does not use the immediate input of the ALU. With aluSrc broken, jal still writes its return address, but with regWrite broken it writes nothing. In the unseen program the jal destination stays 0, so the fault is regWrite.",
);

const memWrite = bug(
  "find-bug-memwrite", "The store that never lands", ["control-signals", "memory-access"],
  "A program stores a number in data memory and loads it back. The CPU ends with the values shown, and a healthy CPU would end differently. Name the fault that explains it. More than one fault can look like this on the shown run, so your answer is also tried on runs you cannot see.",
  "memwrite-stuck-low",
  { program: "li x1, 42\nsw x1, 0(x0)\nlw x2, 0(x0)", regs: [1, 2] },
  [{ program: "li x1, 42\nsw x1, 8(x0)\nlw x2, 8(x0)", regs: [2], mem: [2] }],
  [
    "Run the program on a healthy CPU and compare. Which registers differ?",
    "The register loaded with the immediate is right, so register writes and the immediate path work. The problem is in the store or in the load.",
    "A store that never happens and a load that returns the wrong thing can look the same when the address is 0. Try the same program with a store at a non-zero address.",
  ],
  "With memWrite stuck at 0, sw never changes data memory, so lw reads back the old value 0. A load that returns its address (memToReg stuck at 0) also gives 0 here, because the address is 0. At address 8 that fault would return 8 and memory would still hold 42, while a store that never happens leaves both at 0. The unseen run stores at address 8 and shows 0 in both places, so only memWrite stuck at 0 fits.",
);

const memToReg = bug(
  "find-bug-memtoreg", "The load returns the wrong thing", ["control-signals", "memory-access"],
  "A program stores a number, loads it back and uses it in an addition. Registers and one data memory word are shown. A healthy CPU would end differently. Name the fault that explains it. Your answer is also tried on a run you cannot see.",
  "memtoreg-stuck-low",
  { program: "li x1, 100\nsw x1, 4(x0)\nli x2, 7\nlw x3, 4(x0)\nadd x4, x3, x2", regs: [3, 4], mem: [1] },
  [{ program: "li x1, 9\nsw x1, 12(x0)\nlw x2, 12(x0)\nadd x3, x2, x2", regs: [2, 3], mem: [3] }],
  [
    "Compare the data memory word with the register that was loaded from it.",
    "Memory holds what was stored, so the store worked. The register received a different number than memory holds.",
    "Look for the number in the loaded register somewhere else in the datapath. The ALU also computes something during a load.",
  ],
  "The word at address 4 is 100, so the store worked, but x3 holds 4. That is the address, which is the ALU result for lw. The register file receives the memory output only when memToReg is 1. With memToReg stuck at 0 it receives the ALU result instead, so every load returns its own address, and x4 = 4 + 7 follows from that.",
);

const branchInverted = bug(
  "find-bug-branch-inverted", "The branch goes the wrong way", ["branches", "debugging"],
  "The program has a loop that should count down to zero. The CPU ends with the registers shown, and a healthy CPU would end differently. Name the fault that explains it. Your answer is also tried on programs you cannot see.",
  "branch-inverted",
  { program: "li x1, 0\nli x2, 3\nloop: add x1, x1, x2\naddi x2, x2, -1\nbne x2, x0, loop", regs: [1, 2] },
  [
    { program: "li x1, 3\nli x2, 3\nbeq x1, x2, skip\nli x3, 1\nskip: li x4, 2", regs: [3, 4] },
    { program: "li x1, 1\nli x2, 2\nblt x1, x2, yes\nli x3, 9\nyes: li x4, 5", regs: [3, 4] },
  ],
  [
    "Run the loop on a healthy CPU and count how many times the body runs. Then count it on the faulty CPU.",
    "The registers show that the body ran only once. The first time bne tested x2, a healthy CPU would have branched back.",
    "On the shown run the branch fell through when a healthy CPU would have taken it. Pick the fault that explains this and that would also take branches a healthy CPU skips.",
  ],
  "bne x2, x0 should jump back while x2 is not zero, but the body ran once, so the branch was not taken when it should have been. An inverted branch condition does exactly that, and it also takes branches that a healthy CPU skips, which the unseen beq and blt programs test. No signal stuck at 0 can cause this, because those faults change what is written, not whether the branch is taken.",
);

const aluOp = bug(
  "find-bug-alu-op", "Subtract that adds", ["alu", "debugging"],
  "The program does arithmetic on two numbers. The CPU ends with the registers shown, and a healthy CPU would end differently. Name the fault that explains it. Your answer is also tried on programs you cannot see.",
  "alu-sub-as-add",
  { program: "li x1, 9\nli x2, 4\nsub x3, x1, x2\nadd x4, x1, x2", regs: [3, 4] },
  [
    { program: "li x1, 6\nli x2, 6\nsub x3, x1, x2", regs: [3] },
    { program: "li x1, 2\nli x2, 5\nsub x3, x1, x2\nsub x4, x3, x2", regs: [3, 4] },
  ],
  [
    "Work out by hand what x3 and x4 should be, then compare with the shown values.",
    "The immediates loaded correctly, so register writes work. Look at what the two arithmetic instructions did.",
    "Two different instructions gave the same answer. They use different ALU operations.",
  ],
  "x3 comes from sub and x4 from add on the same two inputs, yet both are 13, which is 9 + 4. A healthy CPU gives 5 for x3. The control unit asks for the subtract operation, but the fault turns it into an add. Everything else is fine: the li instructions and the add itself are correct.",
);

export const WAVE2 = [regWrite, memWrite, memToReg, branchInverted, aluOp];
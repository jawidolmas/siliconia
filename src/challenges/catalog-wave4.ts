import { observePipelineFault, type ConfigurePipelineInput, type ConfigurePipelineSubmission, type FindBugPipelineInput, type FindBugPipelineSubmission, type PredictPipelineInput, type PredictPipelineSubmission } from "./checkers";
import type { Challenge } from "./types";

/**
 * Pipeline challenges, wave 4. Every number below comes from the pipeline engine and is pinned by `wave4.test.ts`.
 * Not yet part of `CATALOG`: they join it together with their lessons and concepts, so the lesson and concept tests stay green.
 */

const CHAIN = `addi x1, x0, 5
add  x2, x1, x1
add  x3, x2, x1
sub  x4, x3, x2`;
const predictDependencyChain: Challenge<PredictPipelineInput, PredictPipelineSubmission> = {
  id: "predict-pipeline-dependency-chain",
  title: "Predict the stalls without forwarding",
  type: "predict-pipeline",
  lab: "pipeline",
  concepts: ["pipelining", "data-hazards"],
  prompt: "Each instruction here uses a result produced by the instruction right before it. The pipeline has no forwarding, so an instruction waits in ID until its producer has left MEM. Branches are predicted not taken. Predict the stall cycles and the total cycles before you run anything.",
  cases: [{ id: "main", visibility: "public", label: "Dependency chain, no forwarding", input: { program: CHAIN, setup: { forwarding: false, branch: "not-taken" }, ask: { counts: ["stalls", "cycles"] } } }],
  hints: [
    "Four instructions need 4 + 4 = 8 cycles when nothing waits. Count only the extra cycles.",
    "Without forwarding, a result written in WB is read in ID in the same cycle. How many cycles must the next instruction wait?",
    "Every instruction depends on the one just before it, and the first has no producer. Count how many pairs there are.",
  ],
  solution: "Each of the 3 dependent instructions is one step behind its producer, so each waits 2 cycles: 6 stalls. Cycles = 8 (4 instructions, 5 stages) + 6 = 14. Open the lab with forwarding off and read the diagram to see the three waits.",
  reference: { counts: { stalls: 6, cycles: 14 } },
};

const LOAD_USE = `addi x1, x0, 3
sw   x1, 0(x0)
lw   x2, 0(x0)
add  x3, x2, x2
add  x4, x3, x1`;
const predictLoadUse: Challenge<PredictPipelineInput, PredictPipelineSubmission> = {
  id: "predict-pipeline-load-use",
  title: "Predict the load-use stall",
  type: "predict-pipeline",
  lab: "pipeline",
  concepts: ["forwarding", "data-hazards"],
  prompt: "This pipeline forwards results from EX/MEM and MEM/WB into EX. Most dependencies here cost nothing. One does not. Predict the stall cycles and the total cycles.",
  cases: [{ id: "main", visibility: "public", label: "One load, forwarding on", input: { program: LOAD_USE, setup: { forwarding: true, branch: "not-taken" }, ask: { counts: ["stalls", "cycles"] } } }],
  hints: [
    "Forwarding can only pass on a value that already exists. When is a loaded value available?",
    "A load has its data at the end of MEM. The next instruction is already in EX at that time.",
    "Only one dependency is a load followed straight by its user. Check each pair.",
  ],
  solution: "The ALU results are forwarded, so those pairs cost nothing. The lw is followed by an add that needs its data, and that data only exists after MEM. The add waits 1 cycle: 1 stall. Cycles = 5 + 4 + 1 = 10.",
  reference: { counts: { stalls: 1, cycles: 10 } },
};

const COUNT_LOOP = `li   x1, 0
li   x2, 3
loop: addi x1, x1, 1
bne  x1, x2, loop
addi x3, x0, 7
nop
nop`;
const predictBranchFlush: Challenge<PredictPipelineInput, PredictPipelineSubmission> = {
  id: "predict-pipeline-branch-flush",
  title: "Predict the flushes in a loop",
  type: "predict-pipeline",
  lab: "pipeline",
  concepts: ["control-hazards"],
  prompt: "A loop runs three times. The pipeline predicts every branch not taken and resolves branches in EX. Predict how many branches are mispredicted, how many fetched instructions are squashed, and the total cycles. The program ends with two nops so wrong-path fetches are always real instructions.",
  cases: [{ id: "main", visibility: "public", label: "Three-pass loop, predict not taken", input: { program: COUNT_LOOP, setup: { forwarding: true, branch: "not-taken" }, ask: { counts: ["mispredicts", "squashed", "cycles"] } } }],
  hints: [
    "The bne is executed three times. For which of those is the guess 'not taken' wrong?",
    "Each wrong guess throws away the two instructions fetched behind the branch.",
    "Instructions retired: 2 setup, 3 passes of 2 instructions, then 3 after the loop. Cycles = retired + 4 + wasted cycles.",
  ],
  solution: "bne is taken on passes 1 and 2 and not taken on pass 3. Predicting not taken is wrong twice: 2 mispredicts. Each flushes 2 instructions: 4 squashed. 11 instructions retire, so cycles = 11 + 4 + 4 = 19.",
  reference: { counts: { mispredicts: 2, squashed: 4, cycles: 19 } },
};

const policyCase = (id: string, visibility: "public" | "hidden", label: string, program: string, maxCycles: number) => ({
  id, visibility, label, input: { program, free: ["branch"], fixed: { forwarding: true }, goal: { maxCycles } } as ConfigurePipelineInput,
});
const SEARCH_LOOP = `li   x1, 0
li   x2, 6
loop: addi x1, x1, 1
beq  x1, x0, skip
addi x3, x3, 2
skip: bne  x1, x2, loop
nop
nop
nop`;
const NESTED_LOOP = `li   x1, 0
li   x5, 3
outer: li   x2, 0
li   x6, 4
inner: addi x2, x2, 1
bne  x2, x6, inner
addi x1, x1, 1
bne  x1, x5, outer
nop
nop
nop`;
const pickPolicy: Challenge<ConfigurePipelineInput, ConfigurePipelineSubmission> = {
  id: "pipeline-pick-branch-policy",
  title: "Pick the branch policy",
  type: "configure-pipeline",
  lab: "pipeline",
  concepts: ["control-hazards", "branch-prediction"],
  prompt: "Forwarding is fixed on. Choose how the pipeline handles branches so that each program finishes within its cycle budget. The four choices are: stall until the branch resolves, predict not taken, a 1-bit predictor, or a 2-bit predictor. Your answer is also tried on a program you cannot see.",
  cases: [
    policyCase("seen", "public", "Loop with a branch that is never taken", SEARCH_LOOP, 40),
    policyCase("hidden-1", "hidden", "Hidden case 1", NESTED_LOOP, 58),
  ],
  hints: [
    "Run the visible program under each policy in the lab and compare the cycle counts.",
    "A policy that remembers helps loops. Look at what happens on the last pass of a loop and the first pass of the next one.",
    "Both predictors handle a single loop. Think about a loop that is entered again and again.",
  ],
  solution: "Stalling costs 2 cycles on every branch, and predicting not taken is wrong on every taken loop branch. A predictor remembers the loop branch. On a single loop, 1-bit and 2-bit mispredict only the first and last pass. On nested loops the inner branch is re-entered, and a 1-bit predictor is wrong on both the exit and the re-entry, while a 2-bit counter survives the single exit. Only the 2-bit predictor meets both budgets.",
  reference: { branch: "2-bit" },
};

const bugCase = (id: string, visibility: "public" | "hidden", label: string, program: string, regs: number[]) => ({
  id, visibility, label, input: { program, observed: observePipelineFault(program, "no-forward-memwb", regs) } as FindBugPipelineInput,
});
const SEEN = `addi x1, x0, 5
addi x2, x0, 7
add  x3, x1, x2
sub  x4, x3, x1`;
const UNSEEN = `addi x5, x0, 9
addi x6, x0, 4
add  x7, x5, x6
sub  x8, x7, x5`;
const findBugForwarding: Challenge<FindBugPipelineInput, FindBugPipelineSubmission> = {
  id: "find-bug-pipeline-forwarding",
  title: "Which forwarding path is missing?",
  type: "find-bug-pipeline",
  lab: "pipeline",
  concepts: ["forwarding", "data-hazards", "debugging"],
  prompt: "A pipeline with forwarding and a load-use interlock runs this program, but one part of its hazard hardware is broken. The registers shown are what it really ended with. Name the fault. Your answer is checked by running the program with the fault you choose.",
  cases: [
    bugCase("seen", "public", "Observed run", SEEN, [3, 4]),
    bugCase("hidden-1", "hidden", "Hidden case 1", UNSEEN, [7, 8]),
  ],
  hints: [
    "Work out what a healthy pipeline gives, then see which register disagrees first.",
    "Look at which operand of the add is wrong: the one produced just before it, or the one produced two instructions before.",
    "A value produced two instructions earlier is still in WB when the consumer is in EX, and it must be forwarded from MEM/WB.",
  ],
  solution: "A healthy pipeline gives x3 = 12 and x4 = 7. Here x3 = 7, so the add used x1 = 0: the value written two instructions earlier was not forwarded from MEM/WB. x2, produced one instruction earlier, was forwarded correctly. The missing path is MEM/WB to EX.",
  reference: { fault: "no-forward-memwb" },
};

export const WAVE4_PIPELINE = [predictDependencyChain, predictLoadUse, predictBranchFlush, pickPolicy, findBugForwarding] as unknown as Challenge[];

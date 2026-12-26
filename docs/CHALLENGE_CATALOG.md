# Challenge catalog: the 25 for Phase 2

Types: P = predict CPU (`predict-cpu`), B = find the bug (`find-bug-cpu`), C = configure cache (`configure-cache`), PC = predict cache (`predict-cache`, new).

Rules for every challenge: one reference solution, checked by the simulator. Numbers in the prompt come from the simulator, never typed by hand. Hidden cases exist for B and C. Difficulty 1 is easy, 3 is hard.

Engine status: ready = works today. check = confirm the engine supports it before writing. new = engine or checker work needed.

## Wave 1: CPU predictions (step 4)

| # | id | Type | Idea | Concepts | Lvl | Status |
|---|---|---|---|---|---|---|
| 1 | predict-sum-loop | P | Loop that sums a countdown | registers, alu, branches | 1 | done |
| 2 | predict-twos-complement | P | `li` of -1 and -8, then add and wrap-around | binary-representation, twos-complement | 1 | done |
| 3 | predict-signed-vs-unsigned | P | `slt` and `sltu` on a negative and a positive | twos-complement, alu | 2 | done |
| 4 | predict-shifts | P | `slli` and right shifts on a value | alu | 2 | done |
| 5 | predict-x0 | P | Writes to x0 are ignored | registers | 1 | done |
| 6 | predict-memory-roundtrip | P | `sw` then `lw`, ask memory words | memory-access | 2 | done |
| 7 | predict-array-fill | P | Loop storing to base+offset, ask words | memory-access, branches | 3 | done |
| 8 | predict-branch-count | P | How many times does the loop body run | branches | 2 | done |
| 9 | predict-jal-link | P | Values of the link register after `jal` | branches, control-signals | 2 | done |
| 10 | predict-faulty-cpu | P | Predict registers with `regWrite stuck low` | control-signals, debugging | 2 | done |

## Wave 2: find the bug (step 5, done)

Each needs a fault whose symptom differs from the others. A hidden case must separate any two faults that look the same on the public case. `wave2.test.ts` proves that exactly one fault passes every case of each challenge.

| # | id | Type | Idea | Concepts | Lvl | Status |
|---|---|---|---|---|---|---|
| 11 | find-bug-which-signal | B | `aluSrc` stuck low, shown by `jal` | control-signals, debugging | 2 | done |
| 12 | find-bug-regwrite | B | Everything stays 0. Hidden case separates it from `aluSrc` | control-signals, debugging | 2 | done |
| 13 | find-bug-memwrite | B | `sw` stores nothing. New fault `memwrite-stuck-low` | control-signals, memory-access | 2 | done |
| 14 | find-bug-memtoreg | B | `lw` returns the address. New fault `memtoreg-stuck-low` | control-signals, memory-access | 3 | done |
| 15 | find-bug-branch-inverted | B | Branch goes the wrong way. New fault `branch-inverted` | branches, debugging | 3 | done |
| 16 | find-bug-alu-op | B | `sub` behaves as `add`. New fault `alu-sub-as-add` | alu, debugging | 3 | done |

## Wave 3: cache (steps 4 and 6, done)

| # | id | Type | Idea | Concepts | Lvl | Status |
|---|---|---|---|---|---|---|
| 17 | cache-fit-two-blocks | C | Pick ways under a size budget | cache-mapping, associativity | 2 | done |
| 18 | cache-stride-array | C | Pick block size for a stride trace | locality, cache-mapping | 2 | done |
| 19 | cache-minimize-amat | C | Meet an AMAT goal under a budget | amat, associativity | 3 | done |
| 20 | cache-kill-conflicts | C | Fixed size, remove all conflict misses. New goal `maxMisses` | miss-types, associativity | 2 | done |
| 21 | cache-policy-lru-vs-fifo | C | Choose the policy that wins on a trace | replacement | 3 | done |
| 22 | cache-write-policy | C | Minimize memory writes by choosing write policy and write-miss handling. Goal `maxMemWrites`; settings `write` and `allocate` made choosable in step 6 | write-policy | 3 | done |
| 23 | cache-predict-hits | PC | Predict hits and misses, direct-mapped | cache-mapping | 1 | done |
| 24 | cache-address-split | PC | Predict tag, index and offset of addresses | cache-mapping, binary-representation | 1 | done |
| 25 | cache-classify-misses | PC | Predict compulsory, conflict and capacity counts | miss-types | 3 | done |

Totals: 10 P, 6 B, 6 C, 3 PC. All 25 are now in the catalog. Cache challenges 17, 23 and 24 are the easy entry for the exit test.

## What the `predict-cache` checker does (built in step 4)

Same pattern as `predict-cpu`: one case, the learner types values, the simulator computes them. It withholds expected values and trace on a failed answer and names the wrong item, for example "Wrong: hits." Asked items: `hits`, `misses`, `compulsory`, `conflict`, `capacity`, and `tag/index/offset` for a listed address.

## Definition of done for each challenge

1. Reference solution passes `validateCatalog`.
2. At least one wrong answer is tested to fail.
3. For B and C, a test shows a plausible wrong answer fails on a hidden case only.
4. The solution text explains why, in four sentences or fewer.
5. Hints go from general to specific. The last hint does not give the answer.
6. A person other than the author has read the prompt.
## Wave 4: pipeline (Phase 3 step 5)

Three new types, all checked by the pipeline engine: PP = predict the pipeline (`predict-pipeline`), BP = find the pipeline bug (`find-bug-pipeline`), CP = configure the pipeline (`configure-pipeline`). Lab id `pipeline`. These five live in `catalog-wave4.ts` and are part of `CATALOG`. Two lessons close them (`pipelining-and-data-hazards`, `control-hazards-and-branch-prediction`). The Arena shows them with forms in `arena/forms.ts`. `wave4.test.ts` pins every number to the engine and proves that exactly one answer passes the configure and find-the-bug challenges.

Injected faults for BP: `no-forward-exmem`, `no-forward-memwb`, `no-load-use-stall`, `no-flush`.

| # | id | Type | Idea | Concepts | Lvl | Status |
|---|---|---|---|---|---|---|
| 26 | predict-pipeline-dependency-chain | PP | Stalls and cycles of a dependency chain with no forwarding | pipelining, data-hazards | 1 | done |
| 27 | predict-pipeline-load-use | PP | One load-use stall among forwarded pairs | forwarding, data-hazards | 2 | done |
| 28 | predict-pipeline-branch-flush | PP | Mispredicts, squashed instructions and cycles of a loop, predict not taken | control-hazards | 2 | done |
| 29 | pipeline-pick-branch-policy | CP | Pick the policy. A hidden nested loop separates 1-bit from 2-bit | control-hazards, branch-prediction | 3 | done |
| 30 | find-bug-pipeline-forwarding | BP | Which forwarding path is missing. Hidden case repeats the fault on other registers | forwarding, data-hazards, debugging | 2 | done |

Still to write for the pipeline: a find-the-bug for the load-use interlock and one for the missing flush, a configure challenge on forwarding, and a predict challenge with a taken jump. Each needs a program whose symptom separates its fault from the others.

## Wave 5: debugger (Phase 4, roadmap item 9)

Two types, both checked by the debugger's own machine: PM = predict the memory (`predict-memory`, values when a line is first reached) and MB = find the memory bug (`find-bug-memory`, the line and the kind). Lab id `debugger`. These ten live in `catalog-wave5.ts`. Every MB challenge has a hidden case with other numbers. For a leak, the line is the one that allocated the lost block. `wave5.test.ts` checks every answer against hand-worked values.

Bug kinds: `use-after-free`, `double-free`, `heap-overflow`, `array-overflow`, `null-deref`, `leak`.

| # | id | Type | Concepts | Status |
|---|---|---|---|---|
| 31 | predict-pointer-write | PM | pointers | done |
| 32 | predict-heap-count | PM | heap | done |
| 33 | predict-list-sum | PM | linked-lists | done |
| 34 | bug-use-after-free | MB | heap | done |
| 35 | bug-off-by-one | MB | arrays-bounds | done |
| 36 | bug-lost-block | MB | heap | done |
| 37 | predict-swap | PM | pointers | done |
| 38 | bug-double-free | MB | heap | done |
| 39 | bug-stack-array | MB | arrays-bounds | done |
| 40 | bug-list-null | MB | linked-lists | done |

# Logic lab

First lab of the foundations track. It runs on the shared engine like every other lab.

## Model

- Fidelity: functional. Zero-delay gate-level logic. The moving wave on the canvas shows signal order by logic depth only. No gate delays are modelled and none are claimed.
- One source of truth: a `Netlist` in `src/labs/logic/circuits.ts`. The engine evaluates it, the canvas draws it, and the tests check it. Nothing is placed by hand: `layout.ts` derives columns from logic depth.
- One step = one input row. The sweep visits all 2^n rows once, in Gray code (one input flips per step, so the wave is easy to follow) or in binary order. The run halts after the last row.

## Circuits

| Group | Circuit |
|---|---|
| Selectors | 2:1 mux, 4:1 mux, 2-to-4 decoder with enable, 4-to-2 priority encoder |
| Arithmetic | half adder, full adder, full subtractor, 2-bit ripple-carry adder |

Every circuit has a `reference` function written independently of its gates. `logic.test.ts` proves the gates match it on every input row.

## Faults

A stuck-at fault forces one input or gate output to 0 or 1. The truth table then shows actual outputs beside the reference outputs, so a learner can work out which wire is stuck. A test checks that every possible fault is either invisible or shows up in the table.

## Add a circuit

1. Add a `Circuit` to `CIRCUITS` in `circuits.ts`: netlist (gates in dependency order), `reference`, `describe`.
2. Run the tests. Validation, the full truth-table check, the sweep checks and the layout checks cover it automatically.

## Next in this track

Sequential lab (clock, SR latch, D latch, flip-flops, waveforms), technology mapping (the same function from NAND-only, NOR-only and lookup tables, with gate counts), and a free-form circuit builder.

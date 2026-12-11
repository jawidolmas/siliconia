# Sequential lab

Second lab of the foundations track. Memory built from gates.

## Elements

| Group | Element |
|---|---|
| Latches | SR latch (NOR), SR latch (NAND, active low), gated SR latch, D latch |
| Flip-flops | D flip-flop (master-slave, rising edge, all ten gates drawn), T flip-flop, JK flip-flop |

T and JK are drawn with the D flip-flop as one block. The gates inside the block are still simulated one by one.

## Model

- Fidelity: functional. Unit-delay gate model: in every round each gate reads the values from the previous round, so feedback loops are simulated the way they run, not by an evaluation order.
- One step = one tick. The engine applies that tick's input values, then settles the circuit and records how many gate delays it needed. The wave on the schematic follows that order.
- A loop that never settles (an SR latch released from S = R = 1 at the same moment) is reported as a race. Its outputs are drawn as `?` and the timing diagram shows a hatched band. The engine does not pick a winner, because real hardware does not.
- Not modelled: real gate delays, setup and hold times, metastability. Change data away from clock edges. The screen says so.
- Power-on state is fixed per element (Q = 0, or Q = 1 for the NAND latch) so a run is reproducible.

## Inputs

Each data input is a wave of 16 ticks, drawn by clicking cells. CLK is generated from the half-period setting. Every element has example scenarios, including the forbidden SR case and a D change while CLK is high.

## Checks

`sequential.test.ts` compares every element with a plain textbook model on 40 random waves per clock setting, proves each race is flagged and each safe release is not, checks step-back replay, and checks that no wire crosses a gate or block.

## Layout

`layoutGrid` takes a hand-chosen grid position for every node, then routes all wires itself: forward wires through the gap, feedback wires around the top or bottom, with junction dots where a net branches. Positions are the only hand-made part.

## Next

Technology mapping (the same function from NAND-only, NOR-only and lookup tables with gate counts), then a free-form circuit builder.

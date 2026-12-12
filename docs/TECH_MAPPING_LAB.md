# Technology mapping lab

Third lab of the foundations track. It reuses the logic lab's engine, schematic and truth table. The only new idea is that the circuit can be rebuilt for a different set of building blocks.

## Technologies

| Id | Cells | How the mapper works |
|---|---|---|
| std | AND, OR, NOT, XOR as designed | Identity |
| nand | NAND only (2 to 4 inputs) | NOT is NAND with tied inputs. AND is NAND then NOT. OR is NAND of inverted inputs. XOR is four NANDs. Double inversions are cancelled, identical gates are built once, unused gates are dropped, and a signal that is already an inverter is looked through when building XOR |
| nor | NOR only | The dual. XNOR is the four-gate form |
| lut2, lut3, lut4 | Lookup tables | Gates with more than two inputs are split into two-input trees. Every way to cover each gate with a cone of at most k inputs is enumerated, and the cheapest by area flow (then depth) is chosen. Each cone becomes one LUT with its truth table computed by evaluating the cone |

## What is shown

- Cells, cell inputs, levels and LUT configuration bits are counted from each mapped netlist. They are not silicon area, power or speed, and the screen says so.
- A LUT cell always counts at its full size: a 3-input function in a LUT4 cell still uses 16 bits.
- Every mapping is checked against the original function on every input row, by the engine. The result is shown at the top of the dock and in the comparison table.
- The LUT label shows the cell size and its truth table in hex. Input 0 is the most significant bit of the row number.

## Pinned results

Tests pin the numbers so a mapper change is a visible decision: the full adder is the classic 9 NAND gates and 2 LUT3 (sum is `0x96`, carry is `0xE8`), the 2:1 mux is 4 NAND gates or one LUT3.

## Ids

A mapped circuit has the id `<circuit>@<tech>`, for example `full-adder@nand`. `getCircuit` understands it everywhere, so stuck-at faults, the truth table and saved experiments work on mapped circuits with no extra code.

## Add a technology

Add an entry to `TECHS`, a branch in `mapNetlist`, and the tests cover validity, equivalence and drawing for every circuit automatically.

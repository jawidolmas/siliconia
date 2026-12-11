# Circuit builder lab

Drag-and-drop board. Fidelity: functional (no gate delays).

## Parts
Switch (max 6), lamp, NOT, AND, OR, NAND, NOR, XOR, XNOR, 2:1 MUX, 4:1 MUX, 2→4 and 3→8 decoder. 40 parts max.

## Use
- Drag from palette to board. Keyboard: focus a palette button, press Enter.
- Wire: drag pin to pin, or click both pins. One wire per input pin.
- Select a gate to replace it. Only parts with the same pins are offered; wires stay.
- Click switch to flip. Drag part to move. Delete key removes part or wire. Escape cancels.
- Trace gate by gate: each Step moves signals one gate. Off: Step sweeps all input rows.
- Hollow circle means inversion. Square marks an open pin. Solid dot marks a wire branch.
- Truth table highlights current row.
- Goals: XOR from NAND, half adder, full adder, 2:1 MUX. Switches are A, B, C; lamps Y1, Y2.

## Rules
- Open pins and feedback loops read `?`. Latches belong to the sequential lab.
- `engine.ts` is the only source of signal values. The board renders its state.

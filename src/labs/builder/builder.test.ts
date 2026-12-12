import { describe, expect, it } from "vitest";
import { builderEngine, solve } from "./engine";
import { addPart, connect, EMPTY, normalise, removePart, replacements, replacePart, type Board, type Kind } from "./model";

/** Parts get ids 1..n in order. Wires are [from, to, pin, out]. */
function make(kinds: Kind[], wires: [number, number, number, number?][], goal = "free"): Board {
  let b: Board = { ...EMPTY, goal };
  for (const k of kinds) b = addPart(b, k, 0, 0);
  for (const [a, to, pin, out = 0] of wires) b = connect(b, { a, out, b: to, pin });
  return b;
}

describe("board builder", () => {
  it("builds a correct half adder", () => {
    const b = make(["IN", "IN", "XOR", "AND", "OUT", "OUT"], [[1, 3, 0], [2, 3, 1], [1, 4, 0], [2, 4, 1], [3, 5, 0], [4, 6, 0]], "half");
    const s = builderEngine.init(b);
    expect(s.table).toEqual([[0, 0], [1, 0], [1, 0], [0, 1]]);
    expect(s.verdict).toBe("Correct on every row");
  });
  it("selects MUX data and raises one decoder line", () => {
    const mux = make(["IN", "IN", "IN", "MUX2", "OUT"], [[1, 4, 0], [2, 4, 1], [3, 4, 2], [4, 5, 0]]);
    expect(solve(mux, [1, 0, 0]).lamps).toEqual([1]);
    expect(solve(mux, [1, 0, 1]).lamps).toEqual([0]);
    const dec = make(["IN", "IN", "DEC24", "OUT", "OUT"], [[1, 3, 0], [2, 3, 1], [3, 4, 0, 2], [3, 5, 0, 1]]);
    expect(solve(dec, [1, 0]).lamps).toEqual([1, 0]);
  });
  it("keeps open pins and feedback unknown", () => {
    expect(solve(make(["NOT", "OUT"], [[1, 1, 0], [1, 2, 0]]), []).lamps).toEqual([null]);
    expect(solve(make(["IN", "AND", "OUT"], [[1, 2, 0], [2, 3, 0]]), [0]).lamps).toEqual([0]);
  });
  it("replaces wires, cleans up removed parts and survives bad saves", () => {
    const b = make(["IN", "IN", "NOT"], [[1, 3, 0], [2, 3, 0]]);
    expect(b.wires).toEqual([{ a: 2, out: 0, b: 3, pin: 0 }]);
    expect(removePart(b, 2).wires).toEqual([]);
    expect(normalise(b)).toEqual(b);
    expect(normalise({ parts: [{ id: 1, kind: "nope" }], wires: [null] })).toEqual(EMPTY);
  });
  it("inverts through three NOTs and traces one gate per step", () => {
    const b = make(["IN", "NOT", "NOT", "NOT", "OUT"], [[1, 2, 0], [2, 3, 0], [3, 4, 0], [4, 5, 0]]);
    expect(solve(b, [1]).lamps).toEqual([0]);
    let s = builderEngine.init({ ...b, trace: true, parts: b.parts.map((p) => (p.id === 1 ? { ...p, on: true } : p)) });
    const seen: number[][] = [];
    for (let r = builderEngine.step(s); r.state !== s; r = builderEngine.step(s)) { s = r.state; seen.push(s.fresh); }
    expect(seen).toEqual([[2], [3], [4]]);
    expect(s.lamps).toEqual([0]);
  });
  it("replaces a gate only with parts that have the same pins", () => {
    expect(replacements("AND")).toEqual(["OR", "NAND", "NOR", "XOR", "XNOR"]);
    for (const k of ["NOT", "MUX2", "MUX4", "DEC24", "DEC38", "IN", "OUT"] as Kind[]) expect(replacements(k)).toEqual([]);
    const b = make(["IN", "IN", "AND", "OUT"], [[1, 3, 0], [2, 3, 1], [3, 4, 0]]);
    const swapped = replacePart(b, 3, "NAND");
    expect(swapped.wires).toEqual(b.wires);
    expect(solve(swapped, [1, 1]).lamps).toEqual([0]);
    expect(replacePart(b, 3, "NOT")).toEqual(b);
  });
  it("steps through every input row", () => {
    const s = builderEngine.init(make(["IN", "IN"], []));
    const a = builderEngine.step(s);
    expect(a.state.inputs).toEqual([0, 1]);
    expect(builderEngine.step(builderEngine.step(a.state).state).halted).toBe(true);
  });
  it("reports which pins changed and the gate level of each part, so the board can play the flow", () => {
    const b = make(["IN", "NOT", "NOT", "NOT", "OUT"], [[1, 2, 0], [2, 3, 0], [3, 4, 0], [4, 5, 0]]);
    expect(solve(b, [1]).levels).toEqual({ 2: 1, 3: 2, 4: 3 });
    // Sweep mode: stepping to the next input row reports every pin that flipped.
    const s = builderEngine.init(b);
    expect(s.changed).toEqual([]);
    const next = builderEngine.step(s).state;
    expect(next.changed.sort()).toEqual(["1:0", "2:0", "3:0", "4:0"]);
    expect(next.levels).toEqual({ 2: 1, 3: 2, 4: 3 });
    // Trace mode: the first step also sends the switch value down its wire, then each step reports one gate level.
    let t = builderEngine.init({ ...b, trace: true, parts: b.parts.map((p) => (p.id === 1 ? { ...p, on: true } : p)) });
    t = builderEngine.step(t).state;
    expect(t.changed).toEqual(["1:0", "2:0"]);
    t = builderEngine.step(t).state;
    expect(t.changed).toEqual(["3:0"]);
    expect(t.levels).toEqual({ 3: 0 });
  });
});

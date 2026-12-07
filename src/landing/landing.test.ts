import { describe, expect, it } from "vitest";
import { cacheFrames, cpuFrames, ramFrames } from "./frames";
import { bootLength, scramble, TYPE_HOLD, typedLines, typedText } from "./fxmath";

/** The landing page states facts next to its animations. These tests make sure the animations really show them. */
describe("live CPU panel", () => {
  const f = cpuFrames();
  it("replays every instruction of the program, then ends with the sum stored and loaded", () => {
    expect(f).toHaveLength(14); // reset, 2 setup, the 3-instruction loop three times, sw, lw
    expect(f[0].text).toBe("reset");
    expect(f.at(-1)!.regs).toEqual([0, 6, 6]); // 3 + 2 + 1, in x2 and then loaded into x3
    expect(f.at(-1)!.text).toMatch(/^lw/);
  });
  it("lights the stages the instruction really uses", () => {
    const sw = f.find((x) => x.text.startsWith("sw"))!;
    expect(sw.stages).toMatchObject({ mem: true, wb: false });
    const add = f.find((x) => x.text.startsWith("add "))!;
    expect(add.stages).toMatchObject({ regs: true, mem: false, wb: true });
  });
  it("marks the register that changed", () => {
    expect(f[1].changed).toBe(0); // addi x1, x0, 3
    expect(f.find((x) => x.text.startsWith("sw"))!.changed).toBeNull();
  });
});

describe("live RAM panel", () => {
  const f = ramFrames();
  it("starts blank and ends by reading a row that already leaked away", () => {
    expect(f[0].op).toBe("idle");
    expect(f[0].written.some(Boolean)).toBe(false);
    const last = f.at(-1)!;
    expect(last.op).toBe("R 0x4");
    expect(last.lost[4]).toBe(true);
    expect(last.note).toMatch(/decayed/);
  });
  it("shows a refresh recharging the rows, and a row being lost afterwards", () => {
    const refresh = f.findIndex((x) => x.op === "REFRESH");
    expect(refresh).toBeGreaterThan(0);
    expect(Math.max(...f[refresh].age)).toBe(0);
    expect(f.some((x) => /row 4 leaked/.test(x.note))).toBe(true);
  });
});

describe("live cache panel", () => {
  const f = cacheFrames();
  const lastOf = (name: string) => f.filter((x) => x.design === name).at(-1)!;
  it("runs the same six reads on two designs", () => {
    expect(new Set(f.map((x) => x.design))).toEqual(new Set(["Direct-mapped", "2-way set associative"]));
    expect(f.filter((x) => x.design === "Direct-mapped" && x.access !== "idle")).toHaveLength(6);
    expect(f.filter((x) => x.design !== "Direct-mapped" && x.access !== "idle")).toHaveLength(6);
  });
  it("gives 0 hits and 6 misses direct-mapped, 4 hits and 2 misses with two ways", () => {
    expect([lastOf("Direct-mapped").hits, lastOf("Direct-mapped").misses]).toEqual([0, 6]);
    expect([lastOf("2-way set associative").hits, lastOf("2-way set associative").misses]).toEqual([4, 2]);
  });
  it("the direct-mapped misses after the first two are conflict misses", () => {
    const dm = f.filter((x) => x.design === "Direct-mapped" && x.access !== "idle");
    expect(dm.map((x) => x.missKind)).toEqual(["compulsory", "compulsory", "conflict", "conflict", "conflict", "conflict"]);
  });
});

describe("text effects", () => {
  it("scramble is deterministic, keeps length and punctuation, and ends as the real text", () => {
    const t = "Learn it. Try it.";
    expect(scramble(t, 1, 7)).toBe(t);
    const s = scramble(t, 0, 7);
    expect(s).toHaveLength(t.length);
    expect(s).toBe(scramble(t, 0, 7));
    [...t].forEach((c, i) => { if (!/[A-Za-z0-9]/.test(c)) expect(s[i]).toBe(c); });
    expect(s).not.toBe(t);
  });
  it("scramble resolves from the left", () => {
    const t = "HARDWARE";
    expect(scramble(t, 0.5, 3).startsWith("HARD")).toBe(true);
  });
  it("typedText types, holds, erases, then moves to the next phrase", () => {
    const p = ["abc", "xy"];
    expect(typedText(p, 0)).toBe("");
    expect(typedText(p, 2)).toBe("ab");
    expect(typedText(p, 3)).toBe("abc");
    expect(typedText(p, 3 + TYPE_HOLD)).toBe("abc");
    expect(typedText(p, 3 + TYPE_HOLD + 1)).toBe("a");
    const firstLen = 3 + TYPE_HOLD + 2 + 6; // phrase length + hold + erase + gap
    expect(typedText(p, firstLen + 1)).toBe("x");
    expect(typedText([], 5)).toBe("");
  });
  it("typedLines reveals lines in order", () => {
    const l = ["one", "two"];
    expect(typedLines(l, 0)).toEqual([]);
    expect(typedLines(l, 2)).toEqual(["on"]);
    expect(typedLines(l, bootLength(l))).toEqual(l);
  });
});
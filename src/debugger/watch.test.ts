import { describe, expect, it } from "vitest";
import { compile } from "./cc";
import { select } from "./select";
import { Trace } from "./trace";
import { changeIndices, changesValue, exactChange, inScope, lifetimeEnd, makeWatch, nextChange, prevChange, reverseToChange, runUntilChange, track, watchKey, type Watch } from "./watch";

const SRC = `int total;
void add(int *p, int v) {
  *p = *p + v;
}
int main(void) {
  int x = 0;
  for (int i = 1; i <= 3; i++) {
    add(&x, i);
    total = total + i;
  }
  int *h = malloc(8);
  h[0] = 5;
  h[0] = 5;
  h[1] = 6;
  free(h);
  return x;
}`;
const lineOf = (t: string) => SRC.split("\n").findIndex((l) => l.includes(t)) + 1;

/** The recorded run, and a way to stand at the first state after a line has run. */
const run = () => {
  const program = compile(SRC).program, t = new Trace(program);
  t.runToEnd();
  const records = t.records();
  const after = (line: number) => records.findIndex((r) => r.line === line) + 1;
  const at = (n: number) => { t.seek(n); return t.machine; };
  return { t, program, records, after, at };
};

describe("which writes count as a change", () => {
  it("counts a different value, and ignores writing the value that was already there", () => {
    const { program, records } = run();
    const g = program.debug!.globals.find((v) => v.name === "total")!;
    const w: Watch = { name: "total", addr: g.at, size: 4, kind: "static", born: 0, until: records.length + 1 };
    expect(changeIndices(records, w)).toHaveLength(3);
    const stores = records.filter((r) => r.mem && r.mem.addr === g.at);
    expect(stores.length).toBeGreaterThanOrEqual(3);
  });

  it("looks at single bytes, so a partial overlap counts and a neighbour does not", () => {
    const r = { mem: { addr: 100, size: 4 as const, before: 0x01000000, after: 0x02000000 }, bulk: null };
    expect(changesValue(r, 103, 1)).toBe(true);
    expect(changesValue(r, 100, 3)).toBe(false);
    expect(changesValue(r, 96, 4)).toBe(false);
    expect(changesValue(r, 104, 4)).toBe(false);
    const same = { mem: { addr: 100, size: 4 as const, before: 7, after: 7 }, bulk: null };
    expect(changesValue(same, 100, 4)).toBe(false);
    const bulk = { mem: null, bulk: { addr: 200, before: [0, 0, 0], after: [0, 9, 0] } };
    expect(changesValue(bulk, 201, 1)).toBe(true);
    expect(changesValue(bulk, 200, 1)).toBe(false);
    expect(changesValue(bulk, 202, 4)).toBe(false);
  });

  it("reports old and new value only for a write of exactly the watched object", () => {
    const r = { mem: { addr: 100, size: 4 as const, before: 1, after: 3 } };
    expect(exactChange(r, { addr: 100, size: 4 })).toEqual({ before: 1, after: 3, size: 4 });
    expect(exactChange(r, { addr: 100, size: 8 })).toBeNull();
    expect(exactChange(r, { addr: 104, size: 4 })).toBeNull();
    expect(exactChange({ mem: null }, { addr: 100, size: 4 })).toBeNull();
  });
});

describe("a watch on a global", () => {
  it("lives for the whole run and changes once per turn of the loop", () => {
    const { t, program, records, after, at } = run();
    const g = program.debug!.globals[0];
    const m = at(after(lineOf("total = total")));
    const w = makeWatch(m, records, t.position, select(m, records, t.position, "total", g.at, g.type))!;
    expect(w.kind).toBe("static");
    expect(w.until).toBe(records.length + 1);
    const tr = track(records, w);
    expect(tr.changes).toHaveLength(3);
    expect(tr.changes.map((i) => records[i].line)).toEqual([lineOf("total = total"), lineOf("total = total"), lineOf("total = total")]);
    expect(tr.changes.map((i) => exactChange(records[i], w)!.after)).toEqual([1, 3, 6]);
    expect(inScope(w, t.position)).toBe(true);
    expect(inScope(w, records.length)).toBe(true);
    expect(inScope(w, records.length + 1)).toBe(false);
  });
});

describe("a watch on a local", () => {
  const setup = () => {
    const x = run();
    const v = x.program.debug!.funcs.find((f) => f.name === "main")!.vars.find((q) => q.name === "x")!;
    const m = x.at(x.after(lineOf("int x = 0")) + 1);
    const addr = m.variables(0).find((q) => q.info.name === "x")!.addr;
    const w = makeWatch(m, x.records, x.t.position, select(m, x.records, x.t.position, "x", addr, v.type))!;
    return { ...x, w, tr: track(x.records, w) };
  };

  it("does not count the first write of zero over zero, but counts each change made through a pointer in another function", () => {
    const { w, tr, records } = setup();
    expect(w.kind).toBe("stack");
    expect(tr.changes).toHaveLength(3);
    for (const i of tr.changes) expect(records[i].line).toBe(lineOf("*p = *p + v"));
    expect(tr.changes.map((i) => exactChange(records[i], w)!.after)).toEqual([1, 3, 6]);
  });

  it("ends when its function returns, at the state after the return", () => {
    const { w, records } = setup();
    const pop = records.findIndex((r, i) => i > w.born && r.frame?.kind === "pop" && r.frame.frame.func === "main");
    expect(w.until).toBe(pop + 1);
    expect(lifetimeEnd(records, "stack", w.born)).toBe(pop + 1);
    expect(inScope(w, pop)).toBe(true);
    expect(inScope(w, pop + 1)).toBe(false);
    expect(inScope(w, w.born)).toBe(false);
    expect(inScope(w, w.born + 1)).toBe(true);
  });

  it("a variable of a called function ends at its own return, not at the end of main", () => {
    const { records } = run();
    const push = records.findIndex((r) => r.frame?.kind === "push" && r.frame.frame.func === "add");
    const end = lifetimeEnd(records, "stack", push);
    expect(records[end - 1].frame?.kind).toBe("pop");
    expect(records[end - 1].frame?.frame.func).toBe("add");
  });
});

describe("a watch on a heap block", () => {
  const setup = (addrOffset = 0, size = 8) => {
    const x = run();
    const m = x.at(x.after(lineOf("h[0] = 5")));
    const b = m.allocations()[0];
    const w = makeWatch(m, x.records, x.t.position, select(m, x.records, x.t.position, "heap #1", b.addr + addrOffset, undefined, size))!;
    return { ...x, w, tr: track(x.records, w), b };
  };

  it("sees the whole block change twice, because the second h[0] = 5 changes nothing", () => {
    const { w, tr, records } = setup();
    expect(w.kind).toBe("heap");
    expect(tr.changes.map((i) => records[i].line)).toEqual([lineOf("h[0] = 5"), lineOf("h[1] = 6")]);
  });

  it("sees one change when only the first word is watched", () => {
    const { tr, records } = setup(0, 4);
    expect(tr.changes.map((i) => records[i].line)).toEqual([lineOf("h[0] = 5")]);
  });

  it("ends at the free", () => {
    const { w, records } = setup();
    const free = records.findIndex((r) => r.heap?.after.state === "freed");
    expect(w.until).toBe(free + 1);
    expect(inScope(w, free)).toBe(true);
    expect(inScope(w, free + 1)).toBe(false);
  });
});

describe("next and previous change", () => {
  const list = [10, 20, 30];
  it("the next change is the first one that has not run at the position", () => {
    expect(nextChange(list, 0)).toBe(10);
    expect(nextChange(list, 10)).toBe(10);
    expect(nextChange(list, 11)).toBe(20);
    expect(nextChange(list, 31)).toBeNull();
  });
  it("the previous change skips the one we stand just after, so back goes to the one before", () => {
    expect(prevChange(list, 5)).toBeNull();
    expect(prevChange(list, 11)).toBeNull();
    expect(prevChange(list, 12)).toBe(10);
    expect(prevChange(list, 21)).toBe(10);
    expect(prevChange(list, 22)).toBe(20);
    expect(prevChange(list, 999)).toBe(30);
    expect(prevChange([], 5)).toBeNull();
  });
});

describe("run until it changes, and go back to the last change", () => {
  const setup = () => {
    const x = run();
    const g = x.program.debug!.globals[0];
    const m = x.at(x.after(lineOf("int x = 0")));
    const w: Watch = makeWatch(m, x.records, x.t.position, select(m, x.records, x.t.position, "total", g.at, g.type))!;
    return { ...x, w, tr: [track(x.records, w)] };
  };

  it("walks forward through every change, then to the end of the run", () => {
    const { t, tr, records } = setup();
    const seen: number[] = [];
    let pos = t.position, move = runUntilChange(tr, pos);
    while (move && move.reason === "changed") { seen.push(move.index!); pos = move.to; move = runUntilChange(tr, pos); }
    expect(seen).toEqual(tr[0].changes);
    expect(move?.reason).toBe("end");
    expect(move?.to).toBe(records.length);
    expect(runUntilChange(tr, records.length)).toBeNull();
  });

  it("walks back through every change in reverse, then to where the watch was created", () => {
    const { tr, records, t, w } = setup();
    const seen: number[] = [];
    let pos = records.length, move = reverseToChange(tr, pos, t.position);
    while (move && move.reason === "changed") { seen.push(move.index!); pos = move.to; move = reverseToChange(tr, pos, 0); }
    expect(seen).toEqual([...tr[0].changes].reverse());
    expect(move?.reason).toBe("created");
    expect(move?.to).toBe(Math.max(w.born + 1, 0));
    expect(reverseToChange(tr, move!.to, 0)).toBeNull();
  });

  it("with several watches, stops at the nearest change of any of them and names which", () => {
    const x = run();
    const g = x.program.debug!.globals[0];
    const v = x.program.debug!.funcs.find((f) => f.name === "main")!.vars.find((q) => q.name === "x")!;
    const m = x.at(x.after(lineOf("int x = 0")) + 1);
    const addr = m.variables(0).find((q) => q.info.name === "x")!.addr;
    const wx = makeWatch(m, x.records, x.t.position, select(m, x.records, x.t.position, "x", addr, v.type))!;
    const wt = makeWatch(m, x.records, x.t.position, select(m, x.records, x.t.position, "total", g.at, g.type))!;
    const both = [track(x.records, wx), track(x.records, wt)];
    const first = runUntilChange(both, x.t.position)!;
    expect(first.watch.name).toBe("x");
    expect(x.records[first.index!].line).toBe(lineOf("*p = *p + v"));
    const second = runUntilChange(both, first.to)!;
    expect(second.watch.name).toBe("total");
    expect(second.to).toBeGreaterThan(first.to);
    expect(watchKey(wx)).not.toBe(watchKey(wt));
  });

  it("with no change ahead for a local, stops just before its function returns", () => {
    const x = run();
    const v = x.program.debug!.funcs.find((f) => f.name === "main")!.vars.find((q) => q.name === "x")!;
    const m = x.at(x.after(lineOf("int x = 0")) + 1);
    const addr = m.variables(0).find((q) => q.info.name === "x")!.addr;
    const w = makeWatch(m, x.records, x.t.position, select(m, x.records, x.t.position, "x", addr, v.type))!;
    const tr = [track(x.records, w)];
    const last = tr[0].changes[tr[0].changes.length - 1];
    const move = runUntilChange(tr, last + 1)!;
    expect(move.reason).toBe("scope");
    expect(move.to).toBe(w.until - 1);
    expect(inScope(w, move.to)).toBe(true);
  });
});

describe("a watch cannot be made on storage that does not exist", () => {
  it("returns null for a stack slot below the stack pointer", () => {
    const { t, records, at } = run();
    const m = at(10);
    expect(makeWatch(m, records, t.position, select(m, records, t.position, "nowhere", (m.regs[2] >>> 0) - 64, undefined, 4))).toBeNull();
  });
});

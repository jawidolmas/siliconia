import { describe, expect, it } from "vitest";
import { Runner } from "../../engine/runner";
import { layoutGrid } from "../logic/gridLayout";
import type { Bit, Netlist } from "../logic/netlist";
import { clockWave, decodeStim, defaultConfig, encodeStim, seqEngine, SEQ_TICKS, type SeqConfig, type SeqState } from "./engine";
import { ELEMENTS, getElement } from "./elements";
import { settle } from "./settle";

function run(cfg: SeqConfig): SeqState[] {
  const out: SeqState[] = [];
  let s = seqEngine.init(cfg);
  out.push(s);
  while (s.cycle < s.ticks - 1) {
    s = seqEngine.step(s).state;
    out.push(s);
  }
  return out;
}
const cfgOf = (element: string, waves: Record<string, string>, clockHalf = 2): SeqConfig => ({ element, clockHalf, stim: encodeStim(waves) });

/** Small deterministic generator so failures are reproducible. */
function lcg(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

/** Random waves where data never changes on the tick the clock changes, so setup and hold never matter. */
function safeWaves(data: string[], clockHalf: number, rnd: () => number, noBoth = false): Record<string, string> {
  const clk = clockWave(clockHalf);
  const waves: Record<string, string> = {};
  for (const d of data) {
    let w = "";
    for (let t = 0; t < SEQ_TICKS; t++) w += t > 0 && clk[t] !== clk[t - 1] ? w[t - 1] : rnd() < 0.5 ? "0" : "1";
    waves[d] = w;
  }
  if (noBoth && data.length === 2) {
    const [a, b] = data as [string, string];
    waves[b] = [...(waves[b] as string)].map((c, t) => (c === "1" && waves[a]?.[t] === "1" ? "0" : c)).join("");
  }
  return waves;
}

describe("settle", () => {
  it("reaches a fixed point for a stable latch and reports gate delays", () => {
    const e = getElement("sr-nor");
    const r = settle(e.netlist, { Q: 0, Qn: 1 }, { S: 1, R: 0 });
    expect(r.unknown).toEqual([]);
    expect(r.nets.Q).toBe(1);
    expect(r.nets.Qn).toBe(0);
    expect(r.used).toBeGreaterThanOrEqual(2);
  });

  it("flags an oscillating loop instead of picking an arbitrary answer", () => {
    const e = getElement("sr-nor");
    const forbidden = settle(e.netlist, { Q: 0, Qn: 1 }, { S: 1, R: 1 });
    expect(forbidden.unknown).toEqual([]);
    expect(forbidden.nets).toMatchObject({ Q: 0, Qn: 0 });
    const released = settle(e.netlist, forbidden.nets, { S: 0, R: 0 });
    expect(released.unknown.sort()).toEqual(["Q", "Qn"]);
  });
});

describe("power-on", () => {
  for (const e of ELEMENTS) {
    for (const sc of e.scenarios) {
      it(`${e.id} / ${sc.name}: starts stable with Q = 0 or the documented reset state`, () => {
        const s = seqEngine.init(cfgOf(e.id, sc.stim));
        expect(s.unknown).toEqual([]);
        expect(s.settleRounds).toBeLessThan(12);
      });
    }
  }
});

describe("behaviour against textbook models", () => {
  const trials = 40;

  it("SR latch (NOR): set, reset, hold", () => {
    const rnd = lcg(1);
    for (let k = 0; k < trials; k++) {
      const waves = safeWaves(["S", "R"], 2, rnd, true);
      const st = run(cfgOf("sr-nor", waves));
      let q = 0;
      st.forEach((s, t) => {
        if (waves.S?.[t] === "1") q = 1;
        else if (waves.R?.[t] === "1") q = 0;
        expect(s.nets.Q, `trial ${k} tick ${t}`).toBe(q);
        expect(s.nets.Qn).toBe(q ? 0 : 1);
        expect(s.unknown).toEqual([]);
      });
    }
  });

  it("SR latch (NAND): active-low set and reset", () => {
    const rnd = lcg(2);
    for (let k = 0; k < trials; k++) {
      const waves = safeWaves(["nS", "nR"], 2, rnd);
      // never pull both low
      waves.nR = [...(waves.nR as string)].map((c, t) => (c === "0" && waves.nS?.[t] === "0" ? "1" : c)).join("");
      const st = run(cfgOf("sr-nand", waves));
      let q = 1;
      st.forEach((s, t) => {
        if (waves.nS?.[t] === "0") q = 1;
        else if (waves.nR?.[t] === "0") q = 0;
        expect(s.nets.Q, `trial ${k} tick ${t}`).toBe(q);
      });
    }
  });

  it("gated SR latch only listens while CLK is high", () => {
    const rnd = lcg(3);
    for (let k = 0; k < trials; k++) {
      const waves = safeWaves(["S", "R"], 2, rnd, true);
      const clk = clockWave(2);
      const st = run(cfgOf("gated-sr", waves));
      let q = 0;
      st.forEach((s, t) => {
        if (clk[t] === "1") q = waves.S?.[t] === "1" ? 1 : waves.R?.[t] === "1" ? 0 : q;
        expect(s.nets.Q, `trial ${k} tick ${t}`).toBe(q);
      });
    }
  });

  it("D latch is transparent while CLK is high and holds while low", () => {
    const rnd = lcg(4);
    for (const half of [1, 2, 3]) {
      for (let k = 0; k < trials; k++) {
        const waves = { D: Array.from({ length: SEQ_TICKS }, () => (rnd() < 0.5 ? "0" : "1")).join("") };
        const clk = clockWave(half);
        const st = run(cfgOf("d-latch", waves, half));
        let q = 0;
        st.forEach((s, t) => {
          if (clk[t] === "1") q = waves.D[t] === "1" ? 1 : 0;
          expect(s.nets.Q, `half ${half} trial ${k} tick ${t}`).toBe(q);
          expect(s.nets.Qn).toBe(q ? 0 : 1);
        });
      }
    }
  });

  const edgeModel = (id: string, next: (q: Bit, w: Record<string, string>, t: number) => Bit) => {
    const rnd = lcg(id.length * 7);
    const data = getElement(id).data;
    for (const half of [1, 2, 3]) {
      for (let k = 0; k < trials; k++) {
        const waves = safeWaves(data, half, rnd);
        const clk = clockWave(half);
        const st = run(cfgOf(id, waves, half));
        let q: Bit = 0;
        st.forEach((s, t) => {
          if (t > 0 && clk[t] === "1" && clk[t - 1] === "0") q = next(q, waves, t);
          expect(s.nets.Q, `${id} half ${half} trial ${k} tick ${t}`).toBe(q);
          expect(s.nets.Qn).toBe(q ? 0 : 1);
          expect(s.unknown).toEqual([]);
        });
      }
    }
  };

  it("D flip-flop copies D at each rising edge only", () => edgeModel("d-ff", (_q, w, t) => (w.D?.[t] === "1" ? 1 : 0)));
  it("T flip-flop toggles on a rising edge when T = 1", () => edgeModel("t-ff", (q, w, t) => (w.T?.[t] === "1" ? ((q ^ 1) as Bit) : q)));
  it("JK flip-flop follows the JK table", () =>
    edgeModel("jk-ff", (q, w, t) => {
      const j = w.J?.[t] === "1";
      const k = w.K?.[t] === "1";
      return j && k ? ((q ^ 1) as Bit) : j ? 1 : k ? 0 : q;
    }));

  it("the master-slave flip-flop ignores D changes while CLK is high", () => {
    // CLK is 0011 0011 ... so rising edges are at ticks 2, 6, 10, 14. D rises at tick 3, while CLK is high.
    const st = run(cfgOf("d-ff", { D: "0001111100000000" }, 2));
    expect(st.slice(2, 6).map((s) => s.nets.Q)).toEqual([0, 0, 0, 0]);
    expect(st[6]?.nets.Q).toBe(1);
    expect(st[7]?.nets.Q).toBe(1);
  });
});

describe("races", () => {
  it("releasing S and R together flags both outputs as undefined, and releasing one first does not", () => {
    const race = run(cfgOf("sr-nor", { S: "0011000000000000", R: "0011000000000000" }));
    expect(race[4]?.unknown.sort()).toEqual(["Q", "Qn"]);
    expect(race[3]?.unknown).toEqual([]);
    const safe = run(cfgOf("sr-nor", { S: "0011100000000000", R: "0011110000000000" }));
    expect(safe.every((s) => s.unknown.length === 0)).toBe(true);
  });
});

describe("runner integration", () => {
  it("steps back to the exact earlier state and replays identically", () => {
    const r = new Runner(seqEngine, defaultConfig("jk-ff"));
    const s0 = r.getSnapshot().frame.state;
    for (let i = 0; i < 6; i++) r.step();
    const after = r.getSnapshot().frame;
    for (let i = 0; i < 6; i++) r.back();
    expect(r.getSnapshot().frame.state).toEqual(s0);
    for (let i = 0; i < 6; i++) r.step();
    expect(r.getSnapshot().frame).toEqual(after);
  });

  it("halts after the last tick and is JSON safe", () => {
    const r = new Runner(seqEngine, defaultConfig("d-ff"));
    let g = 0;
    while (!r.getSnapshot().frame.halted && g++ < 100) r.step();
    expect(r.getSnapshot().frame.state.cycle).toBe(SEQ_TICKS - 1);
    const s = r.getSnapshot().frame.state;
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });

  it("recovers from a bad saved config", () => {
    const s = seqEngine.init({ element: "nope", clockHalf: 99, stim: "garbage" });
    expect(ELEMENTS.map((e) => e.id)).toContain(s.element);
    expect(s.stimulus.CLK?.length).toBe(SEQ_TICKS);
  });

  it("encodes and decodes stimulus", () => {
    const w = { S: "0101010101010101", R: "1" };
    const d = decodeStim(["S", "R", "X"], encodeStim(w));
    expect(d.S).toBe(w.S);
    expect(d.R).toBe("1000000000000000");
    expect(d.X).toBe("0".repeat(SEQ_TICKS));
  });
});

describe("netlists and layout", () => {
  const driven = (nl: Netlist) => {
    const seen = new Set(nl.inputs);
    for (const g of nl.gates) {
      expect(seen.has(g.out), `${g.out} driven twice`).toBe(false);
      seen.add(g.out);
    }
    for (const g of nl.gates) for (const n of g.in) expect(seen.has(n), `${g.out} reads undriven ${n}`).toBe(true);
    for (const o of nl.outputs) expect(seen.has(o)).toBe(true);
  };

  for (const e of ELEMENTS) {
    it(`${e.id}: every net is driven once and read from somewhere`, () => driven(e.netlist));

    it(`${e.id}: no wire crosses a gate, block or lamp`, () => {
      const lay = layoutGrid(e.netlist, e.grid);
      for (const w of lay.wires) {
        for (let k = 1; k < w.points.length; k++) {
          const [x1, y1] = w.points[k - 1] as [number, number];
          const [x2, y2] = w.points[k] as [number, number];
          for (const n of lay.nodes) {
            const pad = 2;
            const hit = Math.max(x1, x2) > n.x + pad && Math.min(x1, x2) < n.x + n.w - pad && Math.max(y1, y2) > n.y + pad && Math.min(y1, y2) < n.y + n.h - pad;
            expect(hit, `${e.id}: wire ${w.id} crosses ${n.id}`).toBe(false);
          }
        }
      }
    });

    it(`${e.id}: every wire is axis-aligned and finite`, () => {
      const lay = layoutGrid(e.netlist, e.grid);
      for (const w of lay.wires) {
        for (let k = 1; k < w.points.length; k++) {
          const a = w.points[k - 1] as [number, number];
          const b = w.points[k] as [number, number];
          expect(a[0] === b[0] || a[1] === b[1]).toBe(true);
          expect(Number.isFinite(a[0] + a[1] + b[0] + b[1])).toBe(true);
        }
      }
    });
  }
});

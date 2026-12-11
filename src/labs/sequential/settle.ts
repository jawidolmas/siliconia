import { gateEval, type Bit, type Netlist } from "../logic/netlist";

export const MAX_ROUNDS = 24;

export interface Settled {
  nets: Record<string, Bit>;
  /** Round in which each net last changed, for nets that changed at all. Inputs are round 0. */
  rounds: Record<string, number>;
  /** Rounds used. MAX_ROUNDS means the circuit never settled. */
  used: number;
  /** Nets still flipping when we stopped. Their value is undefined. */
  unknown: string[];
}

/**
 * Unit-delay simulation of a netlist that may contain feedback. Every gate reads the values from the
 * previous round, so a loop that cannot settle (for example an SR latch released from S = R = 1) is
 * detected instead of being resolved by an arbitrary evaluation order.
 */
export function settle(nl: Netlist, start: Record<string, Bit>, inputs: Record<string, Bit>): Settled {
  let nets: Record<string, Bit> = { ...start };
  const rounds: Record<string, number> = {};
  for (const i of nl.inputs) {
    const v = inputs[i] ?? 0;
    if (nets[i] !== v) rounds[i] = 0;
    nets[i] = v;
  }
  const lastFlip: Record<string, number> = {};
  let used = 0;
  let stable = false;
  for (let r = 1; r <= MAX_ROUNDS; r++) {
    const next: Record<string, Bit> = { ...nets };
    let any = false;
    for (const g of nl.gates) {
      const v = gateEval(g.type, g.in.map((n) => nets[n] ?? 0), g.lut);
      if (v !== nets[g.out]) {
        next[g.out] = v;
        rounds[g.out] = r;
        lastFlip[g.out] = r;
        any = true;
      }
    }
    nets = next;
    if (!any) {
      stable = true;
      break;
    }
    used = r;
  }
  const unknown = stable ? [] : Object.keys(lastFlip).filter((n) => (lastFlip[n] ?? 0) >= MAX_ROUNDS - 1);
  return { nets, rounds, used: stable ? used : MAX_ROUNDS, unknown };
}

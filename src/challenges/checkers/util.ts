import type { SimEvent } from "../../engine/types";

/** Accepts 12, "12", "-3" or "0xff". Anything else is an error the learner can read. */
export function parseValue(v: unknown, what: string): number {
  if (typeof v === "number" && Number.isInteger(v)) return v;
  if (typeof v === "string") {
    const t = v.trim();
    if (/^-?\d+$/.test(t)) return Number(t);
    if (/^0x[0-9a-f]+$/i.test(t)) return parseInt(t, 16);
  }
  throw new Error(`${what} must be a whole number (decimal or 0x hex).`);
}

export const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** Compare 32-bit values regardless of signed or unsigned form. */
export const same32 = (a: number, b: number) => (a | 0) === (b | 0);

export const traceLines = (events: SimEvent[]) => events.map((e) => `c${e.cycle} [${e.component}] ${e.detail}`);

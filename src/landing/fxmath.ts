/** Pure text effects for the landing page. No React and no timers here, so they can be tested. */

const HEX = "0123456789ABCDEF";

/** Cheap deterministic hash, so the same (seed, index) always gives the same glyph. */
const mix = (a: number, b: number) => {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return (h ^ (h >>> 16)) >>> 0;
};

/**
 * Text while it is being "decoded": letters left of `progress` are final, the rest show hex digits.
 * Spaces and punctuation never change, so the shape of the line stays readable. progress 0 to 1.
 */
export function scramble(text: string, progress: number, seed: number): string {
  const p = Math.max(0, Math.min(1, progress));
  const letters = [...text].filter((c) => /[A-Za-z0-9]/.test(c)).length;
  const done = Math.floor(p * letters);
  let seen = 0;
  return [...text].map((c, i) => {
    if (!/[A-Za-z0-9]/.test(c)) return c;
    const keep = seen < done;
    seen++;
    return keep ? c : HEX[mix(seed, i) % 16];
  }).join("");
}

export const TYPE_HOLD = 34;  // ticks a finished phrase stays on screen
export const TYPE_GAP = 6;    // ticks of empty prompt between phrases

/** What a terminal prompt shows at a given tick: types one character per tick, holds, then erases two per tick. */
export function typedText(phrases: string[], tick: number): string {
  if (phrases.length === 0) return "";
  const lens = phrases.map((p) => p.length + TYPE_HOLD + Math.ceil(p.length / 2) + TYPE_GAP);
  let t = tick % lens.reduce((a, b) => a + b, 0);
  for (let i = 0; i < phrases.length; i++) {
    if (t >= lens[i]) { t -= lens[i]; continue; }
    const p = phrases[i];
    if (t <= p.length) return p.slice(0, t);
    if (t <= p.length + TYPE_HOLD) return p;
    const erased = (t - p.length - TYPE_HOLD) * 2;
    return p.slice(0, Math.max(0, p.length - erased));
  }
  return "";
}

/** A boot log typed line by line: finished lines in full, the line being typed partly, the rest not shown. */
export function typedLines(lines: string[], tick: number): string[] {
  const out: string[] = [];
  let t = tick;
  for (const line of lines) {
    if (t <= 0) break;
    out.push(line.slice(0, t));
    t -= line.length + 6; // a short pause between lines
  }
  return out;
}

export const bootLength = (lines: string[]) => lines.reduce((n, l) => n + l.length + 6, 0);

import { describe, expect, it } from "vitest";

/** Rules from docs/UI_DESIGN.md section 11 that can be checked in the stylesheets themselves. Run on every change, so a page cannot drift back. */
const raw = import.meta.glob<string>("./**/*.css", { query: "?raw", import: "default", eager: true });
const sheets = Object.entries(raw).map(([p, s]) => [p.replace("./", "src/"), s] as const);
const tokens = raw["./tokens.css"];
const others = sheets.filter(([p]) => p !== "src/tokens.css");

/** Declarations that must use the type, space and radius tokens: a raw pixel value in them is a violation. */
const TOKENISED = /(?:^|[;{\s])(font-size|font|padding(?:-[a-z]+)?|margin(?:-[a-z]+)?|gap|row-gap|column-gap|border-radius)\s*:\s*([^;}]*)/g;
const rawPixels = (css: string): number => [...css.matchAll(TOKENISED)].filter((m) => /\d+(\.\d+)?px/.test(m[2].replace(/var\([^)]*\)/g, ""))).length;

/** Older stylesheets that still hold raw pixel sizes. The number may only go down: lower it when you clean a file, never raise it.
 *  A file that is not listed here must have none. */
const BASELINE: Record<string, number> = {
  "src/arena/arena.css": 29, "src/home/data.css": 7, "src/labs/builder/builder.css": 8, "src/labs/logic/logic.css": 26, "src/labs/pipeline/pipeline.css": 25,
  "src/labs/sequential/sequential.css": 8, "src/labs/techmap/techmap.css": 8, "src/landing/landing.css": 135, "src/styles.css": 51, "src/ui-kit/experiments.css": 13,
};

describe("type, space and radius tokens", () => {
  it("scans the stylesheets it is meant to", () => {
    expect(others.length).toBeGreaterThan(15);
    expect(tokens).toContain("--space-3:");
  });
  it("no stylesheet uses more raw pixel sizes than its baseline, and files that are not on the list use none", () => {
    const over = others.flatMap(([p, s]) => (rawPixels(s) > (BASELINE[p] ?? 0) ? [`${p}: ${rawPixels(s)} raw pixel declarations, allowed ${BASELINE[p] ?? 0}`] : []));
    expect(over).toEqual([]);
  });
  it("the baseline is current, so a cleaned file is taken off it", () => {
    const stale = Object.entries(BASELINE).flatMap(([p, n]) => (raw[p.replace("src/", "./")] === undefined ? [`${p}: file is gone`] : rawPixels(raw[p.replace("src/", "./")]) < n ? [`${p}: now ${rawPixels(raw[p.replace("src/", "./")])}, lower the baseline`] : []));
    expect(stale).toEqual([]);
  });
  it("the pages rebuilt in stage 6 use tokens only", () => {
    for (const p of ["home/home.css", "arena/practice.css", "arena/challenge.css", "academy/learn.css", "academy/lesson.css", "daily/daily.css", "ui-kit/kit.css", "ui-kit/workspace/workspace.css", "app/topbar.css"]) {
      expect(rawPixels(raw[`./${p}`]), p).toBe(0);
    }
  });
});

describe("focus, motion and size", () => {
  it("never removes the focus outline without giving another", () => {
    const bad = others.filter(([, s]) => /outline\s*:\s*(none|0)\b/.test(s)).map(([p]) => p);
    expect(bad).toEqual([]);
  });
  it("has one visible focus ring for every control", () => {
    expect(raw["./styles.css"]).toMatch(/:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--brand\)/);
  });
  it("every stylesheet that animates also answers prefers-reduced-motion", () => {
    const bad = others.filter(([, s]) => /\banimation\s*:|\banimation-name\s*:/.test(s) && !/prefers-reduced-motion/.test(s)).map(([p]) => p);
    expect(bad).toEqual([]);
  });
  it("buttons are at least 24 px wide and 32 px tall, above the WCAG 2.2 minimum", () => {
    expect(tokens).toMatch(/--target-min:\s*24px/);
    expect(tokens).toMatch(/--control-height:\s*32px/);
    expect(raw["./ui-kit/kit.css"]).toMatch(/\.k-btn \{[^}]*min-height: var\(--control-height\)[^}]*min-width: var\(--target-min\)/);
  });
  it("no page has a fixed width wider than a phone outside a media query, which would scroll sideways at 390 px", () => {
    const wide = others.flatMap(([p, s]) => {
      const top = s.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
      return [...top.matchAll(/(?:^|[;{\s])((?:min-)?width)\s*:\s*(\d+)px/g)].filter((m) => Number(m[2]) > 390).map((m) => `${p}: ${m[1]} ${m[2]}px`);
    });
    expect(wide).toEqual([]);
  });
  it("page containers stay within 1200 px", () => {
    for (const p of ["home/home.css", "arena/practice.css", "arena/challenge.css", "academy/learn.css", "academy/lesson.css", "daily/daily.css"]) {
      const widths = [...raw[`./${p}`].matchAll(/max-width:\s*(\d+)px/g)].map((m) => Number(m[1]));
      expect(widths.length, p).toBeGreaterThan(0);
      expect(Math.max(...widths), p).toBeLessThanOrEqual(1200);
    }
  });
});

describe("contrast of text on the page colours", () => {
  /** Resolves a token to #rrggbb: a hex value, or color-mix(in srgb, var(--a) N%, var(--b)) of two tokens. */
  const resolve = (n: string): string => {
    const v = tokens.match(new RegExp(`--${n}:\\s*([^;]+);`))?.[1].trim() ?? "";
    if (/^#[0-9a-fA-F]{6}$/.test(v)) return v;
    const m = v.match(/^color-mix\(in srgb,\s*var\(--([\w-]+)\)\s*(\d+)%,\s*var\(--([\w-]+)\)\)/);
    if (!m) throw new Error(`cannot resolve --${n}: ${v}`);
    const [a, b, p] = [resolve(m[1]), resolve(m[3]), Number(m[2]) / 100];
    const ch = (h: string, i: number) => parseInt(h.slice(i, i + 2), 16);
    return "#" + [1, 3, 5].map((i) => Math.round(ch(a, i) * p + ch(b, i) * (1 - p)).toString(16).padStart(2, "0")).join("");
  };
  const lum = (h: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: string, b: string) => { const [x, y] = [lum(resolve(a)), lum(resolve(b))].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  // WCAG 2.2 AA: 4.5 to 1 for normal text.
  for (const [fg, bg] of [["ink", "surface"], ["muted", "surface"], ["muted", "wash"], ["danger", "surface"], ["danger", "wash"], ["danger", "danger-tint"], ["warning", "surface"], ["warning", "warning-tint"], ["surface", "brand-strong"], ["ink", "mint-tint"], ["ink", "wash"], ["muted", "mint-tint"]] as const) {
    it(`${fg} on ${bg} is at least 4.5 to 1`, () => { expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5); });
  }
  it("the Brand Color itself is never the fill behind text, because white on it is 4.25 to 1", () => {
    expect(ratio("surface", "brand")).toBeLessThan(4.5);
    const bad = others.flatMap(([p, s]) => [...s.matchAll(/\{[^{}]*\}/g)].filter((m) => /background(?:-color)?:\s*var\(--brand\)/.test(m[0]) && /[^-]color:\s*var\(--surface\)/.test(m[0])).map(() => p));
    expect(bad).toEqual([]);
  });
  it("keeps the Brand Color as the identity colour", () => {
    expect(resolve("brand").toLowerCase()).toBe("#118d4f");
  });
});

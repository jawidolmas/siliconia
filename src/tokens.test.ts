import { describe, expect, it } from "vitest";

// Raw text of every stylesheet and source file (tests excluded), read by Vite at test time.
const raw = import.meta.glob<string>(["./**/*.{css,ts,tsx}", "!./**/*.test.*"], { query: "?raw", import: "default", eager: true });
const entries = Object.entries(raw);
const tokensCss = raw["./tokens.css"];
const outside = entries.filter(([p]) => p !== "./tokens.css");
const stylesheets = entries.filter(([p]) => p.endsWith(".css"));

describe("design tokens", () => {
  it("finds the files it is meant to scan", () => {
    expect(tokensCss).toBeTruthy();
    expect(outside.length).toBeGreaterThan(20);
  });

  it("has no raw colour values outside tokens.css", () => {
    const bad = outside.flatMap(([p, s]) => {
      const hits = s.match(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/g);
      return hits ? [`${p}: ${hits.join(", ")}`] : [];
    });
    expect(bad).toEqual([]);
  });

  it("every CSS variable that is used is defined", () => {
    // Defined in a stylesheet (`--x: ...`) or set from code as a style property (`"--x"`).
    const defined = new Set(entries.flatMap(([, s]) => [...s.matchAll(/(--[\w-]+)\s*:|["'](--[\w-]+)["']/g)].map((m) => m[1] ?? m[2])));
    const missing = new Set<string>();
    for (const [, s] of stylesheets) for (const m of s.matchAll(/var\((--[\w-]+)/g)) if (!defined.has(m[1])) missing.add(m[1]);
    expect([...missing]).toEqual([]);
  });

  it("defines the ground and brand palette", () => {
    for (const n of ["surface", "ink", "brand", "mint", "muted", "border-strong", "border", "danger", "warning", "mint-tint", "wash"]) {
      expect(tokensCss).toContain(`--${n}:`);
    }
  });

  it("uses #118D4F as the Brand Color, on a pure white page", () => {
    expect(tokensCss).toMatch(/--brand:\s*#118D4F\s*;/i);
    expect(tokensCss).toMatch(/--surface:\s*#FFFFFF\s*;/i);
  });

  it("no longer uses the old green scale", () => {
    const old = outside.filter(([, s]) => /--green-(50|100|300|500|700|900)\b/.test(s)).map(([p]) => p);
    expect(old).toEqual([]);
    expect(tokensCss).not.toMatch(/--green-/);
  });

  it("defines the flow colours", () => {
    for (const n of ["hot", "hot-glow", "flow-1", "flow-2", "flow-3", "flow-4", "flow-5", "energy", "energy-glow", "heat-1", "heat-2", "heat-3", "heat-4", "heat-5"]) {
      expect(tokensCss).toContain(`--${n}:`);
    }
  });

  it("flow colours that draw lines and outlines have at least 3:1 contrast on white", () => {
    const hex = (n: string) => tokensCss.match(new RegExp(`--${n}:\\s*(#[0-9a-fA-F]{6})`))?.[1];
    const lum = (h: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    for (const n of ["hot", "flow-1", "flow-2", "energy", "heat-1", "heat-2", "heat-4", "heat-5"]) {
      const h = hex(n);
      expect(h, n).toBeTruthy();
      expect(1.05 / (lum(h!) + 0.05), n).toBeGreaterThanOrEqual(3);
    }
  });
});

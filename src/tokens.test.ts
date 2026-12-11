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

  it("defines the whole Pistachio palette", () => {
    for (const n of ["green-900", "green-700", "green-500", "green-300", "green-100", "green-50", "surface", "muted", "border-strong", "border", "danger", "warning"]) {
      expect(tokensCss).toContain(`--${n}:`);
    }
  });
});

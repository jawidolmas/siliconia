import { describe, expect, it } from "vitest";

// Windows and macOS ignore letter case in file names. An import such as "./Dock" may then pick "dock.ts" instead of "Dock.tsx",
// and the app shows a blank page there while everything works on Linux. Keep every source file's name unique ignoring case.
const files = Object.keys(import.meta.glob("./**/*.{ts,tsx}"));

describe("source file names", () => {
  it("are unique when letter case is ignored", () => {
    const stems = new Map<string, string[]>();
    for (const f of files) {
      const stem = f.replace(/\.tsx?$/, "").toLowerCase();
      stems.set(stem, [...(stems.get(stem) ?? []), f]);
    }
    expect([...stems.values()].filter((v) => v.length > 1)).toEqual([]);
  });
});

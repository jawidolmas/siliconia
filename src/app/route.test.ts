import { describe, expect, it } from "vitest";
import { activeMenu, menu } from "./nav";
import { hashFor, parseHash, type Route } from "./route";

describe("routes", () => {
  it("no hash is the landing page", () => {
    for (const h of ["", "#", "#/"]) expect(parseHash(h)).toEqual({ page: "landing" });
    expect(hashFor({ page: "landing" })).toBe("");
  });

  it("round-trips every page", () => {
    const routes: Route[] = [
      { page: "home" }, { page: "daily" }, { page: "settings" }, { page: "debugger" },
      { page: "lab", labId: null }, { page: "lab", labId: "cpu" },
      { page: "learn", lessonId: null }, { page: "learn", lessonId: "loads-and-stores" },
      { page: "practice", challengeId: null }, { page: "practice", challengeId: "predict-sum-loop" },
    ];
    for (const r of routes) expect(parseHash(hashFor(r))).toEqual(r);
  });

  it("uses the addresses in the design doc", () => {
    expect(hashFor({ page: "lab", labId: "cpu" })).toBe("#/lab/cpu");
    expect(hashFor({ page: "practice", challengeId: "12" })).toBe("#/practice/12");
  });

  it("sends the old debugger address to its own page", () => expect(parseHash("#/lab/debugger")).toEqual({ page: "debugger" }));
  it("keeps the old #app address working", () => expect(parseHash("#app")).toEqual({ page: "home" }));
  it("sends unknown addresses to Home", () => expect(parseHash("#/nowhere/at/all")).toEqual({ page: "home" }));
  it("ignores extra path parts and survives bad encoding", () => {
    expect(parseHash("#/lab/cpu/extra")).toEqual({ page: "lab", labId: "cpu" });
    expect(parseHash("#/lab/%E0%A4%A")).toEqual({ page: "lab", labId: "%E0%A4%A" });
  });
  it("escapes ids", () => expect(parseHash(hashFor({ page: "lab", labId: "a/b c" }))).toEqual({ page: "lab", labId: "a/b c" }));
});

describe("menu", () => {
  it("has exactly Home, Lab, Learn, Practice, Debugger", () => expect(menu.map((m) => m.title)).toEqual(["Home", "Lab", "Learn", "Practice", "Debugger"]));
  it("lights Home for the daily loop and nothing for settings", () => {
    expect(activeMenu({ page: "daily" })).toBe("home");
    expect(activeMenu({ page: "settings" })).toBeNull();
    expect(activeMenu({ page: "practice", challengeId: "x" })).toBe("practice");
  });
});

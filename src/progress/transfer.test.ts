import { describe, expect, it } from "vitest";
import {
  emptyData, EXPORT_APP, EXPORT_FORMAT, exportFileName, exportJson, exportSummary, LocalStore, MAX_IMPORT_CHARS, MemoryStorage, parseData, parseImport,
  summarize, type AttemptInput, type ProgressData,
} from "./index";

const att = (id: string, passed: boolean): AttemptInput => ({ challengeId: id, passed, publicPassed: passed ? 1 : 0, publicTotal: 1, hiddenPassed: 0, hiddenTotal: 0, hintsUsed: 0, submission: { x: "1" } });
const NOW = new Date(2026, 11, 9, 10, 0, 0).getTime();

/** A store with a little of everything in it. */
async function filled() {
  const t = { now: NOW };
  const store = new LocalStore(new MemoryStorage(), () => t.now);
  await store.recordEvent("session_start");
  t.now += 30_000; await store.saveAttempt(att("a", false));
  t.now += 30_000; await store.saveAttempt(att("a", true));
  await store.saveHints("b", 2);
  await store.saveLesson("l1", { opened: true, predictionsRevealed: [0, 1] });
  await store.saveDraft("c", { y: "2" });
  await store.setLastChallenge("a");
  await store.saveExperiment({ id: "e1", name: "Stride 8", lab: "cache", config: { stride: 8 } });
  await store.recordEvent("session_end", { ms: 61_000 });
  await store.recordEvent("daily_complete", { day: "2026-12-09" });
  return store.load();
}

describe("export", () => {
  it("writes the app, the format, the date, a summary and the data", async () => {
    const d = await filled();
    const file = JSON.parse(exportJson(d, NOW));
    expect(file.app).toBe(EXPORT_APP);
    expect(file.format).toBe(EXPORT_FORMAT);
    expect(file.exportedAt).toBe(new Date(NOW).toISOString());
    expect(file.data).toEqual(d);
    expect(file.summary).toEqual({
      visits: 1, activeDays: 1, avgVisitMs: 61_000, challengesStarted: 2, challengesPassed: 1, msToFirstPass: 30_000, dailyLoopsCompleted: 1, missionsCompleted: 0,
    });
  });
  it("the summary is computed from the data and has no challenge detail in it", async () => {
    const d = await filled();
    const s = exportSummary(d);
    expect(Object.keys(s).sort()).toEqual(["activeDays", "avgVisitMs", "challengesPassed", "challengesStarted", "dailyLoopsCompleted", "missionsCompleted", "msToFirstPass", "visits"]);
    expect(s.visits).toBe(summarize(d).sessions);
  });
  it("does not change the data", async () => {
    const d = await filled();
    const copy = JSON.parse(JSON.stringify(d));
    exportJson(d, NOW);
    expect(d).toEqual(copy);
  });
  it("names the file by the local date", () => {
    expect(exportFileName(NOW)).toBe("siliconia-progress-2026-12-09.json");
    expect(exportFileName(new Date(2026, 0, 5, 23, 59).getTime())).toBe("siliconia-progress-2026-01-05.json");
  });
});

describe("import", () => {
  it("round-trips: what is exported is what comes back", async () => {
    const d = await filled();
    const r = parseImport(exportJson(d, NOW));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data).toEqual(d);
      expect(r.counts).toEqual({ attempts: 2, lessons: 1, experiments: 1, events: d.events.length });
    }
  });
  it("accepts the raw saved data too", async () => {
    const d = await filled();
    const r = parseImport(JSON.stringify(d));
    expect(r.ok && r.data).toEqual(d);
  });
  it("ignores the summary: it is computed again from the data", async () => {
    const d = await filled();
    const file = JSON.parse(exportJson(d, NOW));
    file.summary = { visits: 9999 };
    const r = parseImport(JSON.stringify(file));
    expect(r.ok && r.data).toEqual(d);
  });
  it("accepts an empty export, and says it holds nothing", () => {
    const r = parseImport(exportJson(emptyData(), NOW));
    expect(r).toMatchObject({ ok: true, counts: { attempts: 0, lessons: 0, experiments: 0, events: 0 } });
  });
  it("gives a readable reason and never throws, for text that is not progress", () => {
    const bad: [string, RegExp][] = [
      ["", /not a JSON/], ["not json {", /not a JSON/], ["null", /does not hold/], ["[1,2]", /does not hold/], ["42", /does not hold/], ["\"text\"", /does not hold/],
      ["{}", /no progress data/], ["{\"version\":2}", /no progress data/], ["{\"version\":\"1\"}", /no progress data/],
      [JSON.stringify({ app: "other", format: 1, data: emptyData() }), /not made by Siliconia/],
      [JSON.stringify({ app: EXPORT_APP, format: EXPORT_FORMAT + 1, data: emptyData() }), /newer version/],
      [JSON.stringify({ app: EXPORT_APP, format: 1 }), /no progress data/],
      [JSON.stringify({ app: EXPORT_APP, format: 1, data: [] }), /no progress data/],
      [JSON.stringify({ app: EXPORT_APP, format: 1, data: { version: 3 } }), /no progress data/],
    ];
    for (const [text, why] of bad) {
      const r = parseImport(text);
      expect(r.ok, text).toBe(false);
      if (!r.ok) expect(r.error, text).toMatch(why);
    }
  });
  it("refuses a file that is far too large without reading it", () => {
    const r = parseImport(" ".repeat(MAX_IMPORT_CHARS + 1));
    expect(r).toMatchObject({ ok: false });
    if (!r.ok) expect(r.error).toMatch(/too large/);
  });
  it("cleans damaged entries like any saved data, and keeps the good ones", async () => {
    const d = await filled();
    const damaged = JSON.parse(JSON.stringify(d));
    damaged.attempts.push({ challengeId: 5, passed: "yes" }, null, "x");
    damaged.events.push({ name: 3 }, 7);
    damaged.experiments.push({ id: "bad" });
    damaged.hints.c = "lots";
    const r = parseImport(JSON.stringify({ app: EXPORT_APP, format: 1, exportedAt: "x", summary: {}, data: damaged }));
    expect(r.ok && r.data).toEqual(parseData(damaged));
    if (r.ok) {
      expect(r.data.attempts).toHaveLength(2);
      expect(r.data.experiments).toHaveLength(1);
    }
  });
});

describe("LocalStore.replaceAll", () => {
  it("replaces everything, and a second store on the same storage sees it", async () => {
    const storage = new MemoryStorage();
    const a = new LocalStore(storage, () => NOW);
    await a.saveAttempt(att("old", true));
    await a.recordEvent("session_start");
    const incoming = await filled();
    await a.replaceAll(incoming);
    const seen = await new LocalStore(storage, () => NOW).load();
    expect(seen).toEqual(incoming);
    expect(seen.attempts.some((x) => x.challengeId === "old")).toBe(false);
  });
  it("cleans what it is given, so a bad object cannot be saved", async () => {
    const store = new LocalStore(new MemoryStorage(), () => NOW);
    const bad = { ...emptyData(), attempts: [{ nope: true }], hints: { a: -3 } } as unknown as ProgressData;
    await store.replaceAll(bad);
    const d = await store.load();
    expect(d.attempts).toEqual([]);
    expect(d.hints.a).toBe(0);
    expect(d).toEqual({ ...emptyData(), hints: { a: 0 } });
  });
  it("works when the browser will not save, and says so", async () => {
    const refuses = { getItem: () => null, setItem: () => { throw new Error("quota"); }, removeItem: () => {} };
    const store = new LocalStore(refuses, () => NOW);
    await store.replaceAll(await filled());
    expect(store.persistent).toBe(false);
    expect((await store.load()).attempts).toHaveLength(2);
  });
  it("an exported file imported into an empty store gives the same numbers", async () => {
    const d = await filled();
    const r = parseImport(exportJson(d, NOW));
    const fresh = new LocalStore(new MemoryStorage(), () => NOW);
    if (r.ok) await fresh.replaceAll(r.data);
    const m = summarize(await fresh.load());
    expect(m).toMatchObject({ sessions: 1, challengesPassed: 1, dailyLoopsCompleted: 1, avgSessionMs: 61_000 });
  });
});

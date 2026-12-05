import { describe, expect, it } from "vitest";
import { CATALOG } from "../challenges/catalog";
import { CHECKERS } from "../challenges/checkers";
import { evaluate } from "../challenges";
import {
  attemptFrom, emptyData, LocalStore, MAX_ATTEMPTS, MAX_EVENTS, MAX_EXPERIMENTS, MemoryStorage, newId, parseData, progressFor, sanitizeConfig, STORAGE_KEY,
  summarize, type AttemptInput, type StorageLike,
} from "./index";

const att = (id: string, passed: boolean, extra: Partial<AttemptInput> = {}): AttemptInput => ({
  challengeId: id, passed, publicPassed: passed ? 1 : 0, publicTotal: 1, hiddenPassed: passed ? 1 : 0, hiddenTotal: 1, hintsUsed: 0, submission: { x: "1" }, ...extra,
});
const make = (storage: StorageLike | null = new MemoryStorage(), t = { now: 1000 }) => ({ store: new LocalStore(storage, () => t.now), t, storage });

describe("LocalStore: attempts, hints, drafts, resume", () => {
  it("starts empty", async () => {
    expect(await make().store.load()).toEqual(emptyData());
  });
  it("saves an attempt with a timestamp and a second store on the same storage sees it", async () => {
    const { store, storage, t } = make();
    t.now = 5000;
    await store.saveAttempt(att("a", true));
    const again = new LocalStore(storage);
    const d = await again.load();
    expect(d.attempts).toHaveLength(1);
    expect(d.attempts[0]).toMatchObject({ challengeId: "a", passed: true, at: 5000, submission: { x: "1" } });
  });
  it("drops a submission that is too large but keeps the attempt", async () => {
    const { store } = make();
    await store.saveAttempt(att("a", false, { submission: { text: "x".repeat(5000) } }));
    expect((await store.load()).attempts[0].submission).toBeNull();
  });
  it("keeps only the newest attempts when the cap is passed", async () => {
    const storage = new MemoryStorage();
    const full = { ...emptyData(), attempts: Array.from({ length: MAX_ATTEMPTS }, (_, i) => ({ ...att(`c${i}`, false), at: i })) };
    storage.setItem(STORAGE_KEY, JSON.stringify(full));
    const { store } = make(storage);
    await store.saveAttempt(att("newest", false));
    const d = await store.load();
    expect(d.attempts).toHaveLength(MAX_ATTEMPTS);
    expect(d.attempts[0].challengeId).toBe("c1");
    expect(d.attempts[d.attempts.length - 1].challengeId).toBe("newest");
  });
  it("hints only go up", async () => {
    const { store } = make();
    await store.saveHints("a", 2);
    await store.saveHints("a", 1);
    expect((await store.load()).hints.a).toBe(2);
  });
  it("saves drafts, trims them, and removes an emptied draft", async () => {
    const { store } = make();
    await store.saveDraft("a", { fault: "none", note: "y".repeat(500) });
    expect((await store.load()).drafts.a.note).toHaveLength(200);
    await store.saveDraft("a", { fault: "", note: "" });
    expect((await store.load()).drafts.a).toBeUndefined();
  });
  it("remembers the last challenge opened", async () => {
    const { store } = make();
    await store.setLastChallenge("b");
    expect((await store.load()).lastChallengeId).toBe("b");
    await store.setLastChallenge(null);
    expect((await store.load()).lastChallengeId).toBeNull();
  });
  it("clear removes everything", async () => {
    const storage = new MemoryStorage();
    const { store } = make(storage);
    await store.saveAttempt(att("a", true));
    await store.clear();
    expect(storage.getItem(STORAGE_KEY)).toBeNull();
    expect(await store.load()).toEqual(emptyData());
  });
});

describe("LocalStore: lessons", () => {
  it("saves opened and revealed predictions, and merging only adds", async () => {
    const { store } = make();
    await store.saveLesson("l1", { opened: true, predictionsRevealed: [2] });
    await store.saveLesson("l1", { opened: false, predictionsRevealed: [0, 2] });
    expect((await store.load()).lessons.l1).toEqual({ opened: true, predictionsRevealed: [0, 2] });
  });
  it("a revealed prediction implies the lesson was opened, and bad indexes are dropped", async () => {
    const { store } = make();
    await store.saveLesson("l2", { opened: false, predictionsRevealed: [1, -3, 1.5, 1] });
    expect((await store.load()).lessons.l2).toEqual({ opened: true, predictionsRevealed: [1] });
  });
  it("reads data saved before lessons existed, and cleans damaged lesson entries", () => {
    expect(parseData({ version: 1 }).lessons).toEqual({});
    const d = parseData({ version: 1, lessons: { a: { opened: true, predictionsRevealed: [3, "x", 0] }, b: 5, c: { predictionsRevealed: "no" } } });
    expect(d.lessons).toEqual({ a: { opened: true, predictionsRevealed: [0, 3] }, c: { opened: false, predictionsRevealed: [] } });
  });
});

describe("LocalStore: experiments", () => {
  const exp = (id: string, name = "Run", lab = "cpu") => ({ id, lab, name, config: { source: "li x1, 1", fault: "none" } });
  it("saves, updates by id (keeping createdAt) and lists newest first", async () => {
    const { store, t } = make();
    t.now = 100; await store.saveExperiment(exp("1", "First"));
    t.now = 200; await store.saveExperiment(exp("2", "Second"));
    t.now = 300; await store.saveExperiment(exp("1", "First renamed"));
    const list = await store.listExperiments();
    expect(list.map((e) => e.name)).toEqual(["First renamed", "Second"]);
    expect(list[0]).toMatchObject({ createdAt: 100, updatedAt: 300 });
  });
  it("stores a copy of the config", async () => {
    const { store } = make();
    const config = { n: 1 };
    await store.saveExperiment({ id: "1", lab: "cpu", name: "x", config });
    config.n = 99;
    expect(((await store.listExperiments())[0].config as { n: number }).n).toBe(1);
  });
  it("rejects an empty name, a huge config and a 21st experiment, with readable messages", async () => {
    const { store } = make();
    await expect(store.saveExperiment({ ...exp("1"), name: "   " })).rejects.toThrow(/name/);
    await expect(store.saveExperiment({ ...exp("1"), config: { s: "x".repeat(30_000) } })).rejects.toThrow(/too large/);
    for (let i = 0; i < MAX_EXPERIMENTS; i++) await store.saveExperiment(exp(`e${i}`));
    await expect(store.saveExperiment(exp("one-more"))).rejects.toThrow(/at most 20/);
    await store.saveExperiment(exp("e0", "renamed"));
    expect(await store.listExperiments()).toHaveLength(MAX_EXPERIMENTS);
  });
  it("deletes one experiment", async () => {
    const { store } = make();
    await store.saveExperiment(exp("1"));
    await store.saveExperiment(exp("2"));
    await store.deleteExperiment("1");
    expect((await store.listExperiments()).map((e) => e.id)).toEqual(["2"]);
  });
});

describe("LocalStore: events", () => {
  it("stamps events and keeps only the newest", async () => {
    const { store, t } = make();
    t.now = 7; await store.recordEvent("session_start");
    await store.recordEvent("hint_used", { challengeId: "a", n: 1 });
    expect((await store.load()).events[1]).toEqual({ name: "hint_used", at: 7, props: { challengeId: "a", n: 1 } });
    for (let i = 0; i < 3; i++) await store.recordEvent("tick", { i });
    const full = { ...emptyData(), events: Array.from({ length: MAX_EVENTS }, (_, i) => ({ name: "tick", at: i, props: { i } })) };
    const storage = new MemoryStorage();
    storage.setItem(STORAGE_KEY, JSON.stringify(full));
    const capped = new LocalStore(storage, () => 9);
    await capped.recordEvent("last");
    const ev = (await capped.load()).events;
    expect(ev).toHaveLength(MAX_EVENTS);
    expect(ev[0].props).toEqual({ i: 1 });
    expect(ev[ev.length - 1].name).toBe("last");
  });
});

describe("LocalStore: damaged or blocked storage", () => {
  it("treats corrupt JSON, an old version and junk as empty, without throwing", async () => {
    for (const text of ["{not json", JSON.stringify({ version: 2, attempts: [1] }), "42", "null"]) {
      const storage = new MemoryStorage();
      storage.setItem(STORAGE_KEY, text);
      expect(await new LocalStore(storage).load()).toEqual(emptyData());
    }
  });
  it("drops invalid entries and keeps valid ones", () => {
    const d = parseData({
      version: 1,
      attempts: [{ challengeId: "a", at: 1, passed: true }, { nope: 1 }, "x"],
      hints: { a: 2, b: "many", c: -3 },
      drafts: { a: { f: "ok", g: 5 }, b: "bad" },
      experiments: [{ id: "1", lab: "cpu", name: "n", config: {} }, { id: 2 }],
      events: [{ name: "x", at: 3, props: { ok: 1, bad: { z: 1 } } }, { at: 1 }],
    });
    expect(d.attempts).toHaveLength(1);
    expect(d.hints).toEqual({ a: 2, b: 0, c: 0 });
    expect(d.drafts).toEqual({ a: { f: "ok" } });
    expect(d.experiments).toHaveLength(1);
    expect(d.events).toEqual([{ name: "x", at: 3, props: { ok: 1 } }]);
  });
  it("works in memory and reports persistent=false when the browser refuses to save", async () => {
    const blocked: StorageLike = { getItem: () => null, setItem: () => { throw new Error("quota"); }, removeItem: () => {} };
    const { store } = make(blocked);
    expect(store.persistent).toBe(true);
    await store.saveAttempt(att("a", true));
    expect(store.persistent).toBe(false);
    expect((await store.load()).attempts).toHaveLength(1);
  });
  it("works with no storage at all", async () => {
    const { store } = make(null);
    expect(store.persistent).toBe(false);
    await store.saveHints("a", 1);
    expect((await store.load()).hints.a).toBe(1);
  });
});

describe("derive", () => {
  const c = CATALOG[0];
  it("progress is computed from attempts, and hints are clamped to the challenge", async () => {
    const { store } = make();
    await store.saveAttempt(att(c.id, false));
    await store.saveAttempt(att(c.id, true));
    await store.saveAttempt(att("other", true));
    await store.saveHints(c.id, 99);
    const p = progressFor(await store.load(), c);
    expect(p).toEqual({ attempts: 2, passed: true, hintsRevealed: c.hints.length });
  });
  it("attemptFrom copies the counts of a real verdict", () => {
    const verdict = evaluate(c, c.reference, CHECKERS);
    const a = attemptFrom(c.id, verdict, c.reference, 1);
    expect(a).toMatchObject({ challengeId: c.id, passed: true, hintsUsed: 1, publicTotal: verdict.publicTotal, hiddenTotal: verdict.hiddenTotal });
  });
  it("every catalog reference round-trips through the store as a pass", async () => {
    const { store } = make();
    for (const ch of CATALOG) await store.saveAttempt(attemptFrom(ch.id, evaluate(ch, ch.reference, CHECKERS), ch.reference, 0));
    const d = await store.load();
    expect(CATALOG.every((ch) => progressFor(d, ch).passed)).toBe(true);
  });
  it("sanitizeConfig keeps matching keys and types and falls back to defaults", () => {
    const defaults = { source: "a", size: 64, fault: "none" };
    expect(sanitizeConfig(defaults, { source: "b", size: 128, fault: "x", extra: 1 })).toEqual({ source: "b", size: 128, fault: "x" });
    expect(sanitizeConfig(defaults, { source: 5, size: "big", fault: null })).toEqual(defaults);
    expect(sanitizeConfig(defaults, { size: Number.NaN })).toEqual(defaults);
    expect(sanitizeConfig(defaults, { source: "s".repeat(6000) })).toEqual(defaults);
    expect(sanitizeConfig(defaults, null)).toBe(defaults);
    expect(sanitizeConfig(defaults, "text")).toBe(defaults);
  });
  it("newId gives different ids", () => {
    expect(newId()).not.toBe(newId());
    expect(newId("x")).toMatch(/^x-/);
  });
});

describe("summarize", () => {
  it("is all zeros and nulls for a new learner", () => {
    expect(summarize(emptyData())).toMatchObject({ sessions: 0, challengesStarted: 0, challengesPassed: 0, msToFirstPass: null, lastSessionMs: null });
  });
  it("computes activation numbers from saved data", async () => {
    const { store, t } = make();
    t.now = 1_000; await store.recordEvent("session_start");
    t.now = 2_000; await store.recordEvent("challenge_opened", { challengeId: "a", first: true });
    t.now = 62_000; await store.saveAttempt(att("a", false));
    t.now = 122_000; await store.saveAttempt(att("a", true));
    t.now = 130_000; await store.saveHints("b", 2);
    t.now = 140_000; await store.recordEvent("challenge_opened", { challengeId: "b", first: true });
    const m = summarize(await store.load());
    expect(m).toMatchObject({ sessions: 1, challengesStarted: 2, challengesPassed: 1, firstStartedAt: 2_000, firstPassedAt: 122_000, msToFirstPass: 120_000, lastSessionMs: 139_000 });
    expect(m.perChallenge.a).toEqual({ attempts: 2, hints: 0, passed: true, attemptsToFirstPass: 2 });
    expect(m.perChallenge.b).toEqual({ attempts: 0, hints: 2, passed: false, attemptsToFirstPass: null });
  });
  it("measures only the latest visit for session length", async () => {
    const { store, t } = make();
    t.now = 0; await store.recordEvent("session_start");
    t.now = 600_000; await store.saveAttempt(att("a", false));
    t.now = 5_000_000; await store.recordEvent("session_start");
    t.now = 5_030_000; await store.saveAttempt(att("a", true));
    const m = summarize(await store.load());
    expect(m.sessions).toBe(2);
    expect(m.lastSessionMs).toBe(30_000);
  });
});
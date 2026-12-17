import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TopBar } from "./app/TopBar";
import { menu } from "./app/nav";
import { ChallengePage } from "./arena/ChallengePage";
import { PracticeList } from "./arena/PracticeList";
import { Dashboard } from "./academy/Dashboard";
import { LearnView } from "./academy/LearnView";
import { LessonPage } from "./academy/LessonPage";
import { groupByTopic, lessonRows } from "./academy/learn";
import { CATALOG } from "./challenges/catalog";
import { evaluate, type Verdict } from "./challenges";
import { CHECKERS } from "./challenges/checkers";
import { CONCEPTS, computeMastery, nextAction } from "./concepts";
import { buildDailyPlan, dayKey, dayStart, STEP_IDS } from "./daily";
import { DailyView } from "./daily/DailyView";
import { DEFAULT_GEOMETRY, runCache } from "./debugger/cache";
import { compile } from "./debugger/cc";
import { countOps } from "./debugger/counters";
import { runSize, sweepInputs, SWEEP_EXAMPLES } from "./debugger/sweep";
import { DebugSession } from "./debugger/session";
import { CpuPanel } from "./debugger/ui/CpuPanel";
import { CachePanel } from "./debugger/ui/CachePanel";
import { CountersPanel } from "./debugger/ui/CountersPanel";
import { SweepPanel, SweepResults } from "./debugger/ui/SweepPanel";
import { DebuggerPage } from "./debugger/ui/DebuggerPage";
import { DataPanel } from "./home/DataPanel";
import { HomeView } from "./home/HomeView";
import { buildHomeView } from "./home/view";
import { labs } from "./labs/registry";
import { LESSONS, lessonStatus, newLessonProgress } from "./lessons";
import { defaultStore } from "./progress";
import { emptyData, type ProgressData } from "./progress/types";
import { audit } from "./test-utils/audit";
import { Workspace } from "./ui-kit/workspace/Workspace";

/** Every page, rendered the way a first-time learner and a returning learner see it, run through the same static audit.
 *  A failure here names the page and the mistake. */
const NOW = new Date(2026, 11, 9, 10, 0, 0);
const noop = () => undefined;
const fresh = emptyData();
const returning: ProgressData = {
  ...emptyData(),
  attempts: CATALOG.slice(0, 6).map((c) => ({ challengeId: c.id, at: NOW.getTime() - 3 * 86_400_000, passed: true, publicPassed: 1, publicTotal: 1, hiddenPassed: 0, hiddenTotal: 0, hintsUsed: 0, submission: null })),
  lessons: { [LESSONS[0].id]: { opened: true, predictionsRevealed: [0] } },
};

const pages: Record<string, string> = {};
const add = (name: string, node: React.ReactElement) => { pages[name] = renderToStaticMarkup(node); };

for (const [label, d] of [["new learner", fresh], ["returning learner", returning]] as const) {
  add(`Home, ${label}`, <HomeView model={buildHomeView(d, NOW)} onRun={noop} onMissionStep={noop} onOpenDaily={noop} />);
  add(`Practice, ${label}`, <PracticeList data={d} persistent onOpen={noop} />);
  const p = new Set(d.attempts.filter((a) => a.passed).map((a) => a.challengeId));
  const rows = lessonRows(LESSONS, (l) => lessonStatus(l, d.lessons[l.id] ?? newLessonProgress(), p), p);
  const mastery = computeMastery(CONCEPTS, CATALOG, d);
  const concepts = <Dashboard concepts={CONCEPTS} mastery={mastery} actionFor={(m) => nextAction(m, CATALOG, LESSONS, { passed: p, lessonOpened: () => false })} onAction={noop} onPractise={noop} />;
  add(`Learn, ${label}`, <LearnView groups={groupByTopic(rows)} done={0} total={LESSONS.length} suggested={rows[0]} onOpenLesson={noop} concepts={null} />);
  add(`Concepts, ${label}`, concepts);
  const plan = buildDailyPlan({ day: dayKey(NOW), dayStartMs: dayStart(NOW), now: NOW.getTime(), concepts: CONCEPTS, catalog: CATALOG, lessons: LESSONS, data: d });
  for (const s of STEP_IDS) add(`Daily loop ${s}, ${label}`, <DailyView plan={plan} active={s} onActive={noop} typed={{}} onTyped={noop} result={null} onCheckRecall={noop} text="" onText={noop} compared={false} onCompare={noop} onOpenLesson={noop} onOpenLab={noop} onOpenChallenge={noop} />);
}
for (const c of CATALOG) {
  const failing: Verdict = { challengeId: c.id, passed: false, publicPassed: 0, publicTotal: 1, hiddenPassed: 0, hiddenTotal: 0, cases: [{ id: "a", label: "Case A", visibility: "public", passed: false, detail: { expected: "1", actual: "2" } }] };
  add(`Challenge ${c.id}`, <ChallengePage challenge={c} progress={{ attempts: 1, hintsRevealed: 1, passed: false }} verdict={failing} values={{}} onValues={noop} onSubmit={noop} onHint={noop} onBack={noop} onOpenLab={noop} />);
  add(`Challenge ${c.id}, passed`, <ChallengePage challenge={c} progress={{ attempts: 1, hintsRevealed: 0, passed: true }} verdict={evaluate(c, c.reference, CHECKERS)} values={{}} onValues={noop} onSubmit={noop} onHint={noop} onBack={noop} onOpenLab={noop} />);
}
for (const l of LESSONS) add(`Lesson ${l.id}`, <LessonPage lesson={l} progress={{ opened: true, predictionsRevealed: [] }} passed={new Set()} onReveal={noop} onOpenLab={noop} onOpenChallenge={noop} onBack={noop} />);
for (const lab of labs) add(`Lab ${lab.id}`, <Workspace lab={lab} picker={null} />);
add("Lab debugger", <DebuggerPage picker={null} />);
add("Lab debugger cache", <CachePanel run={runCache([], 0, DEFAULT_GEOMETRY)} geometry={DEFAULT_GEOMETRY} onGeometry={noop} source={[]} />);
add("Lab debugger counters", <CountersPanel run={countOps([], 0)} source={[]} />);
{
  const s = new DebugSession(compile("int main(void) { int x = 1; return x; }").program);
  s.trace.runToEnd();
  add("Lab debugger counters, after a run", <CountersPanel run={countOps(s.trace.records(), s.trace.length)} source={["int main(void) { int x = 1; return x; }"]} />);
}
add("Lab debugger sweep", <SweepPanel program={compile("int N = 100;\nint main(void) { return N; }").program} onExample={noop} />);
add("Lab debugger sweep, no input", <SweepPanel program={compile("int main(void) { return 0; }").program} onExample={noop} />);
{
  const p = compile(SWEEP_EXAMPLES[0].source).program, input = sweepInputs(p)[0];
  const ok = [100, 200, 400].map((n) => runSize(p, input, n));
  add("Lab debugger sweep results", <SweepResults input="N" points={ok} />);
  add("Lab debugger sweep results, one run stopped", <SweepResults input="N" points={[...ok, runSize(p, input, 800, 500)]} />);
}
add("Lab debugger CPU", <CpuPanel session={new DebugSession(compile("int main(void) { return 0; }").program)} />);
add("Settings data panel", <DataPanel data={returning} store={defaultStore} onChanged={async () => undefined} />);
for (const m of menu) add(`Top bar, ${m.id}`, <TopBar route={m.route} />);

describe("accessibility audit of every page", () => {
  it("renders every page it is meant to audit", () => {
    expect(Object.keys(pages).length).toBeGreaterThan(CATALOG.length * 2 + LESSONS.length + labs.length);
    for (const [name, m] of Object.entries(pages)) expect(m.length, name).toBeGreaterThan(50);
  });
  for (const [name, m] of Object.entries(pages)) {
    it(name, () => { expect(audit(m).map((f) => `${f.rule}: ${f.detail}`)).toEqual([]); });
  }
});

describe("the audit itself", () => {
  it("catches the mistakes it is meant to catch", () => {
    const bad = '<button class="k-btn-primary"><svg aria-hidden="true"></svg></button><button class="k-btn-primary">Go</button><input id="a" type="text"><label for="x">x</label><span id="d"></span><span id="d"></span><div tabindex="2"></div><img src="x"><table><tr><td>1</td></tr></table>';
    const rules = audit(bad).map((f) => f.rule);
    for (const r of ["name", "label", "id", "ref", "tabindex", "alt", "table", "primary"]) expect(rules).toContain(r);
  });
  it("accepts good markup", () => {
    const good = '<button aria-label="Close"><svg aria-hidden="true"></svg></button><label>Name <input type="text"></label><label for="n">N</label><input id="n"><select aria-label="Lab"></select><button class="k-btn-primary">Go</button>';
    expect(audit(good)).toEqual([]);
  });
});

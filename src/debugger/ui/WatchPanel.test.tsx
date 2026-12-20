import { renderToStaticMarkup as html } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { compile } from "../cc";
import { select } from "../select";
import { DebugSession } from "../session";
import { makeWatch, runUntilChange, track } from "../watch";
import { WatchPanel, describeMove } from "./WatchPanel";

const SRC = `int total;
void add(int *p, int v) {
  *p = *p + v;
}
int main(void) {
  int x = 0;
  for (int i = 1; i <= 3; i++) {
    add(&x, i);
    total = total + i;
  }
  return x;
}`;
const lineOf = (t: string) => SRC.split("\n").findIndex((l) => l.includes(t)) + 1;

const session = () => { const s = new DebugSession(compile(SRC).program); s.recordAll(); return s; };
const watchTotal = (s: DebugSession) => {
  const g = s.program.debug!.globals[0], m = s.trace.machine, rs = s.trace.records();
  return makeWatch(m, rs, s.trace.position, select(m, rs, s.trace.position, "total", g.at, g.type))!;
};
const panel = (s: DebugSession, watches = [watchTotal(s)]) => html(<WatchPanel session={s} watches={watches} onRemove={() => {}} onHover={() => {}} />);
const count = (m: string, re: RegExp) => (m.match(re) ?? []).length;

describe("WatchPanel", () => {
  it("explains what to do when nothing is watched", () => {
    const s = session();
    const m = html(<WatchPanel session={s} watches={[]} onRemove={() => {}} onHover={() => {}} />);
    expect(m).toContain("press Watch");
    expect(m).toContain("Derived");
    expect(m).not.toContain("Run until it changes");
  });

  it("shows the watched object with its value, its scope, and every change it will make", () => {
    const s = session(), m = panel(s);
    expect(m).toContain("int total");
    expect(m).toContain("in scope");
    expect(m).toContain("Changed 3 times in its life");
    expect(count(m, /class="dbg-change"/g)).toBe(3);
    expect(m).toContain("0 → 1");
    expect(m).toContain("1 → 3");
    expect(m).toContain("3 → 6");
    expect(m).toContain(`line ${lineOf("total = total")}`);
  });

  it("at the start, going back is not offered and running forward is", () => {
    const s = session(), m = panel(s);
    expect(m).toMatch(/<button[^>]*disabled=""[^>]*>◀ Back to last change/);
    expect(m).not.toMatch(/<button[^>]*disabled=""[^>]*>Run until it changes/);
  });

  it("at the end of the run, running forward is not offered, and the last change is marked", () => {
    const s = session();
    const w = watchTotal(s);
    s.seek(s.length);
    const m = panel(s, [w]);
    expect(m).toMatch(/<button[^>]*disabled=""[^>]*>Run until it changes/);
    expect(m).not.toMatch(/<button[^>]*disabled=""[^>]*>◀ Back to last change/);
    expect(m).toContain("3 so far");
  });

  it("stands on a change and says so, in the words of the record", () => {
    const s = session();
    const w = watchTotal(s), tr = [track(s.trace.records(), w)];
    const move = runUntilChange(tr, s.trace.position)!;
    s.seek(move.to);
    const m = panel(s, [w]);
    expect(m).toContain(`total changed at line ${lineOf("total = total")}: 0 → 1.`);
    expect(m).toContain('aria-current="step"');
  });

  it("offers reverse-continue and continue for several watches together", () => {
    const s = session();
    const g = s.program.debug!;
    const one = watchTotal(s);
    const m = s.trace.machine, rs = s.trace.records();
    const sel = select(m, rs, s.trace.position, "total again", g.globals[0].at + 0, g.globals[0].type, 2);
    const two = makeWatch(m, rs, s.trace.position, sel)!;
    const markup = panel(s, [one, two]);
    expect(markup).toContain("Reverse-continue");
    expect(markup).toContain("Continue ▶");
    expect(count(markup, /class="dbg-watch"/g)).toBe(2);
  });

  it("describeMove names where it stopped and why", () => {
    const s = session();
    const w = watchTotal(s), tr = track(s.trace.records(), w);
    expect(describeMove(s, { to: 1, reason: "created", watch: w })).toContain("No earlier change of total");
    expect(describeMove(s, { to: 1, reason: "end", watch: w })).toContain("did not change again");
    expect(describeMove(s, { to: 1, reason: "scope", watch: { ...w, kind: "heap", name: "heap #1" } })).toContain("about to be freed");
    expect(describeMove(s, { to: tr.changes[0] + 1, reason: "changed", watch: w, index: tr.changes[0] })).toContain("0 → 1");
  });
});

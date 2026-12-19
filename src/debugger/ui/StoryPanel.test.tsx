import { renderToStaticMarkup as html } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CacheOutcomes, DEFAULT_GEOMETRY } from "../cache";
import { compile } from "../cc";
import { DebugSession } from "../session";
import { StoryPanel } from "./StoryPanel";

const LIST = `struct Node { int value; struct Node *next; };
struct Node *push(struct Node *head, int v) {
  struct Node *n = malloc(sizeof(struct Node));
  n->value = v;
  n->next = head;
  return n;
}
int main(void) {
  struct Node *list = NULL;
  for (int i = 1; i <= 3; i++) {
    list = push(list, i * 10);
  }
  struct Node *first = list;
  free(first);
  print_int(list->value);
  return 0;
}`;
const SOURCE = LIST.split("\n");

const session = () => { const s = new DebugSession(compile(LIST).program); s.recordAll(); return s; };
const panel = (s: DebugSession, chosen: number | null = null, outcomes = new CacheOutcomes(DEFAULT_GEOMETRY)) =>
  html(<StoryPanel session={s} chosen={chosen} onChoose={() => {}} outcomes={outcomes} geometry={DEFAULT_GEOMETRY} source={SOURCE} onHover={() => {}} />);
const count = (m: string, re: RegExp) => (m.match(re) ?? []).length;

describe("StoryPanel", () => {
  it("before anything runs, shows the line that runs next with its instructions not run yet and no effects", () => {
    const s = session(), m = panel(s);
    expect(m).toContain("The line that runs next.");
    expect(m).toContain(`Line ${s.line}`);
    expect(m).toContain("not run yet");
    expect(m).not.toContain("dbg-chip");
    expect(m).toContain("Derived");
  });

  it("after a line has run, shows that line with register changes, memory changes and the cache result of its store", () => {
    const s = session();
    s.nextLine();
    const m = panel(s);
    expect(m).toContain("The line that ran last.");
    expect(m).toContain("finished");
    expect(m).toContain("list: 0 → 0");
    expect(m).toContain("cache: hit");
    expect(m).toContain("dbg-chip-hit");
    expect(m).toContain('aria-current="step"');
    expect(m).toMatch(/Visit 1 of 1/);
  });

  it("shows each hit or miss from the cache the page chose, and says which cache that is", () => {
    const s = session();
    for (let i = 0; i < 6; i++) s.nextLine();
    const m = panel(s, 4);
    expect(m).toContain("Cache result uses 128 bytes, 16-byte blocks, direct-mapped.");
    expect(count(m, /cache: (hit|miss)/g)).toBeGreaterThan(0);
    const end = session();
    end.seek(end.length);
    const first = panel(end, 4);
    expect(first).toContain("cache: miss (compulsory)");
    expect(first).toContain("dbg-chip-miss");
    expect(first).toContain("heap #3: 0 → 30");
  });

  it("folds a call into one row, and offers the earlier and later visits of a loop line", () => {
    const s = session();
    s.seek(s.length);
    const m = panel(s, 11);
    expect(count(m, /calls <code>push\(\)<\/code>/g)).toBe(1);
    expect(m).toContain("Visit 3 of 3");
    expect(m).toContain("◀ Earlier visit");
    expect(m).toContain("You picked this line.");
    expect(m).toContain("Follow the run");
  });

  it("says so when a line holds no code", () => {
    const s = session();
    expect(panel(s, 1)).toContain("has no instructions in this run");
  });

  it("rows are buttons that go to the state after the instruction, and hovering marks it elsewhere", () => {
    const s = session();
    s.nextLine();
    const m = panel(s);
    expect(count(m, /class="dbg-story-row"/g)).toBeGreaterThan(1);
    expect(m).toContain("Show the state just after this instruction");
  });

  it("shows the fault of a run that ends in one, inside the line that caused it", () => {
    const s = session();
    s.seek(s.length);
    const m = panel(s);
    expect(m).toContain("Use after free");
    expect(m).toContain("dbg-chip-fault");
  });
});

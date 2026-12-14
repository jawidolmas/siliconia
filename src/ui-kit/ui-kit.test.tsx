import { renderToStaticMarkup as html } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import css from "./kit.css?raw";
import { placePopover } from "./popoverMath";
import { SamplePicker } from "./SamplePicker";
import { Badge, Button, EmptyState, Help, Panel, Picker, Table, Tabs, nextTabIndex, type Column } from "./index";

const noop = () => {};

describe("Button", () => {
  it("is type=button and has a variant class", () => {
    const m = html(<Button variant="primary">Check answer</Button>);
    expect(m).toContain('type="button"');
    expect(m).toContain("k-btn-primary");
    expect(html(<Button>Reset</Button>)).toContain("k-btn-secondary");
  });
});

describe("Tabs", () => {
  const tabs = [{ id: "a", label: "State" }, { id: "b", label: "Events" }];
  it("marks only the active tab selected and focusable", () => {
    const m = html(<Tabs label="Inspector" tabs={tabs} value="b" onChange={noop}>body</Tabs>);
    expect(m).toContain('role="tablist"');
    expect(m.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(m.match(/tabindex="0"/g)).toHaveLength(1);
    expect(m).toContain('role="tabpanel"');
  });
  it("allows at most four tabs", () => {
    const five = ["1", "2", "3", "4", "5"].map((id) => ({ id, label: id }));
    expect(() => html(<Tabs label="x" tabs={five} value="1" onChange={noop} />)).toThrow(RangeError);
  });
  it("moves with arrow keys, wrapping, and Home/End", () => {
    expect(nextTabIndex(0, "ArrowRight", 3)).toBe(1);
    expect(nextTabIndex(2, "ArrowRight", 3)).toBe(0);
    expect(nextTabIndex(0, "ArrowLeft", 3)).toBe(2);
    expect(nextTabIndex(1, "Home", 3)).toBe(0);
    expect(nextTabIndex(1, "End", 3)).toBe(2);
    expect(nextTabIndex(1, "a", 3)).toBeNull();
  });
});

describe("Picker", () => {
  it("renders groups as optgroups and selects the value", () => {
    const m = html(<Picker label="Lab" value="cpu" onChange={noop} groups={[
      { label: "Memory", options: [{ value: "ram", label: "RAM" }] },
      { label: "Processor", options: [{ value: "cpu", label: "CPU" }] },
    ]} />);
    expect(m).toContain('aria-label="Lab"');
    expect(m).toContain('<optgroup label="Processor">');
    expect(m).toMatch(/<option value="cpu" selected/);
  });
});

describe("Panel", () => {
  it("shows its title and body", () => {
    const m = html(<Panel title="State">body</Panel>);
    expect(m).toContain("State");
    expect(m).toContain("body");
    expect(m).not.toContain("aria-expanded");
  });
  it("collapsible panels expose expanded state and can start closed", () => {
    expect(html(<Panel title="Dock" collapsible>body</Panel>)).toContain('aria-expanded="true"');
    const closed = html(<Panel title="Dock" collapsible defaultOpen={false}>secret</Panel>);
    expect(closed).toContain('aria-expanded="false"');
    expect(closed).not.toContain("secret");
  });
  it("never nests: an inner panel renders as plain content and logs an error", () => {
    const err = vi.spyOn(console, "error").mockImplementation(noop);
    const m = html(<Panel title="Outer"><Panel title="Inner">x</Panel></Panel>);
    expect(m.match(/k-panel"/g)).toHaveLength(1);
    expect(m).not.toContain("Inner");
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });
});

describe("Table", () => {
  type Row = { id: string; name: string };
  const rows: Row[] = [{ id: "1", name: "Loads" }, { id: "2", name: "Stores" }];
  const columns: Column<Row>[] = [{ key: "n", header: "Lesson", render: (r) => r.name }];
  it("has a caption, column headers and one row per item", () => {
    const m = html(<Table caption="Lessons" columns={columns} rows={rows} rowKey={(r) => r.id} />);
    expect(m).toContain("<caption");
    expect(m).toContain('scope="col"');
    expect(m).toContain("Loads");
    expect(m.match(/<tr/g)).toHaveLength(3);
  });
  it("marks the selected row", () => {
    const m = html(<Table caption="Lessons" columns={columns} rows={rows} rowKey={(r) => r.id} selectedKey="2" />);
    expect(m.match(/aria-current="true"/g)).toHaveLength(1);
    expect(m).toContain("k-selected");
  });
});

describe("Badge", () => {
  it("always shows text and a shape", () => {
    for (const [status, shape] of [["neutral", "○"], ["success", "✓"], ["warning", "!"], ["danger", "✕"]] as const) {
      const m = html(<Badge status={status}>Label</Badge>);
      expect(m).toContain("Label");
      expect(m).toContain(shape);
    }
  });
  it("accepts a custom glyph", () => expect(html(<Badge glyph="◑">Cycle-accurate</Badge>)).toContain("◑"));
});

describe("EmptyState and Help", () => {
  it("empty state is one sentence and one action", () => {
    const m = html(<EmptyState message="No saved experiments." action={{ label: "Save one", onClick: noop }} />);
    expect(m).toContain("No saved experiments.");
    expect(m.match(/<button/g)).toHaveLength(1);
    expect(html(<EmptyState message="Nothing here." />)).not.toContain("<button");
  });
  it("help is closed by default and named by its topic", () => {
    const m = html(<Help topic="CPU lab">Long text</Help>);
    expect(m).toContain('aria-label="Help: CPU lab"');
    expect(m).toContain('aria-expanded="false"');
    expect(m).not.toContain("Long text");
  });
});

describe("popover placement", () => {
  const view = { w: 1200, h: 800 };
  const at = (left: number, top: number, w = 20, h = 20) => ({ left, top, right: left + w, bottom: top + h });
  it("opens below the button, lined up with its left edge", () => {
    expect(placePopover(at(100, 100), { w: 300, h: 100 }, view)).toEqual({ left: 100, top: 124 });
  });
  it("lines up with the right edge when asked", () => {
    expect(placePopover(at(900, 20, 80, 30), { w: 340, h: 200 }, view, "right")).toEqual({ left: 640, top: 54 });
  });
  it("stays on screen at the right and at the left", () => {
    expect(placePopover(at(1150, 100), { w: 300, h: 100 }, view).left).toBe(1200 - 300 - 8);
    expect(placePopover(at(-30, 100), { w: 300, h: 100 }, view, "right").left).toBe(8);
  });
  it("flips above the button when there is no room below, and never leaves the screen", () => {
    expect(placePopover(at(100, 700), { w: 300, h: 200 }, view).top).toBe(700 - 4 - 200);
    expect(placePopover(at(100, 50), { w: 300, h: 900 }, view).top).toBe(8);
  });
  it("is not clipped by a scrolling column: the popover is fixed to the screen, not to its parent", () => {
    const rule = css.split("\n").find((l) => l.startsWith(".k-popover {")) ?? "";
    expect(rule).toContain("position: fixed");
    expect(rule).not.toContain("position: absolute");
  });
  it("opens closed, with no popover in the markup", () => {
    expect(html(<Help topic="Program">Text</Help>)).not.toContain("k-popover");
  });
});

describe("SamplePicker", () => {
  const samples = [{ id: "a", title: "First", note: "Does the first thing.", source: "one\n" }, { id: "b", title: "Second", note: "Does the second thing.", source: "two" }];
  it("shows which sample is loaded, with its note", () => {
    const m = html(<SamplePicker samples={samples} current={"two\n"} onPick={() => undefined} />);
    expect(m).toContain('<option value="b" selected="">Second</option>');
    expect(m).toContain("Does the second thing.");
  });
  it("asks for a choice when the box holds something else", () => {
    const m = html(<SamplePicker samples={samples} current="my own program" onPick={() => undefined} />);
    expect(m).toContain("Choose a sample…");
    expect(m).not.toContain("Does the first thing.");
    expect(m).toContain("restarts the lab");
  });
  it("is a labelled select, so a keyboard and a screen reader can use it", () => {
    const m = html(<SamplePicker samples={samples} current="" onPick={() => undefined} />);
    expect(m).toMatch(/<label>Sample programs<select/);
  });
});

describe("Table columns that give way on a phone", () => {
  const cols = [{ key: "a", header: "A", render: (r: number) => r }, { key: "b", header: "B", hideNarrow: true, render: (r: number) => r * 2 }];
  it("marks the header and every cell of a hideNarrow column, and nothing else", () => {
    const m = html(<Table caption="t" columns={cols} rows={[1, 2]} rowKey={String} />);
    expect(m.match(/k-hide-narrow/g)).toHaveLength(3);
    expect(m).toContain('<th scope="col" class="k-left">A</th>');
  });
  it("hides them below 641 px only", () => {
    expect(css).toMatch(/@media \(max-width: 640px\) \{ \.k-hide-narrow \{ display: none; \} \}/);
  });
});


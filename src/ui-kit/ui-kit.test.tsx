import { renderToStaticMarkup as html } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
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

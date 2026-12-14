import { renderToStaticMarkup as html } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { addPart, connect, EMPTY, type Board, type Kind } from "../../labs/builder/model";
import { boardPoint, getSelection, onBoard, removeSelected, setSelection } from "../../labs/builder/selection";
import { labs, usesWorkspace } from "../../labs/registry";
import css from "./workspace.css?raw";
import { clampDock, DOCK_MIN } from "./dockMath";
import { drawersFor, toggleDrawer } from "./drawerMath";
import { shortcutFor } from "./shortcuts";
import { clampView, FIT, MAX_SCALE, MIN_SCALE, panBy, zoomAbout } from "./viewMath";
import { Workspace } from "./Workspace";

const cpu = labs.find((l) => l.id === "cpu")!;
const pipeline = labs.find((l) => l.id === "pipeline")!;
const ram = labs.find((l) => l.id === "ram")!;
const cache = labs.find((l) => l.id === "cache")!;
const logic = labs.find((l) => l.id === "logic")!;
const seq = labs.find((l) => l.id === "sequential")!;
const tech = labs.find((l) => l.id === "techmap")!;
const builder = labs.find((l) => l.id === "builder")!;

/** Parts get ids 1..n in order. Wires are [from, to, pin, out]. */
function board(kinds: Kind[], wires: [number, number, number, number?][], goal = "free"): Board {
  let b: Board = { ...EMPTY, goal };
  for (const k of kinds) b = addPart(b, k, 0, 0);
  for (const [a, to, pin, out = 0] of wires) b = connect(b, { a, out, b: to, pin });
  return b;
}
const el = (tagName: string, role?: string) => ({ tagName, getAttribute: (n: string) => (n === "role" ? role ?? null : null) });

describe("shortcuts", () => {
  it("maps the four keys", () => {
    expect(shortcutFor({ key: " ", target: el("BODY") })).toBe("toggle");
    expect(shortcutFor({ key: "ArrowRight", target: el("DIV") })).toBe("step");
    expect(shortcutFor({ key: "ArrowLeft", target: el("DIV") })).toBe("back");
    expect(shortcutFor({ key: "r", target: el("DIV") })).toBe("reset");
    expect(shortcutFor({ key: "R" })).toBe("reset");
  });
  it("leaves keys alone while typing", () => {
    for (const tag of ["INPUT", "TEXTAREA", "SELECT"]) for (const key of [" ", "ArrowLeft", "r"]) expect(shortcutFor({ key, target: el(tag) })).toBeNull();
    expect(shortcutFor({ key: "r", target: { tagName: "DIV", isContentEditable: true } })).toBeNull();
  });
  it("lets buttons keep Space and tab lists and the dock keep the arrows", () => {
    expect(shortcutFor({ key: " ", target: el("BUTTON") })).toBeNull();
    expect(shortcutFor({ key: " ", target: el("A") })).toBeNull();
    expect(shortcutFor({ key: "ArrowRight", target: el("BUTTON", "tab") })).toBeNull();
    expect(shortcutFor({ key: "ArrowUp", target: el("DIV", "separator") })).toBeNull();
    expect(shortcutFor({ key: "ArrowLeft", target: el("DIV", "separator") })).toBeNull();
    expect(shortcutFor({ key: "ArrowRight", target: el("BUTTON") })).toBe("step");
  });
  it("ignores browser shortcuts and other keys", () => {
    expect(shortcutFor({ key: "r", ctrlKey: true })).toBeNull();
    expect(shortcutFor({ key: "r", metaKey: true })).toBeNull();
    expect(shortcutFor({ key: "a" })).toBeNull();
  });
});

describe("zoom and pan", () => {
  const W = 800, H = 400;
  it("keeps the point under the cursor fixed", () => {
    const v = zoomAbout(FIT, 2, 200, 100, W, H);
    expect(v.scale).toBe(2);
    // the content point that was under (200,100) is still under it
    expect((200 - v.x) / v.scale).toBeCloseTo(200);
    expect((100 - v.y) / v.scale).toBeCloseTo(100);
  });
  it("limits zoom", () => {
    expect(zoomAbout(FIT, 100, 0, 0, W, H).scale).toBe(MAX_SCALE);
    expect(zoomAbout(FIT, 0.001, 0, 0, W, H).scale).toBe(MIN_SCALE);
  });
  it("cannot drag the content out of sight", () => {
    const zoomed = { scale: 2, x: 0, y: 0 };
    expect(panBy(zoomed, 500, 500, W, H)).toEqual({ scale: 2, x: 0, y: 0 });
    expect(panBy(zoomed, -5000, -5000, W, H)).toEqual({ scale: 2, x: -W, y: -H });
    expect(clampView({ scale: 1, x: 90, y: -90 }, W, H)).toEqual(FIT);
  });
});

describe("dock height", () => {
  it("stays between the minimum and 60% of the room", () => {
    expect(clampDock(10, 700)).toBe(DOCK_MIN);
    expect(clampDock(900, 700)).toBe(420);
    expect(clampDock(200, 700)).toBe(200);
    expect(clampDock(200, 50)).toBe(DOCK_MIN);
  });
});

describe("workspace", () => {
  it("is used by the CPU lab, which supplies setup, canvas and dock", () => {
    expect(usesWorkspace(cpu)).toBe(true);
    expect(cpu.Controls).toBeUndefined();
    expect(cpu.Dock?.title).toBe("Program listing");
  });
  it("is used by the pipeline lab: program and options in setup, diagram and comparison in the dock", () => {
    expect(usesWorkspace(pipeline)).toBe(true);
    expect(pipeline.Controls).toBeUndefined();
    const m = html(<Workspace lab={pipeline} picker={null} />);
    for (const w of ["Program", "Forwarding", "Hazard detection", "Branches", "Cycle diagram", "Compare", "Predict not taken"]) expect(m).toContain(w);
    expect(m).not.toContain("Compare two configurations");
  });
  it("puts the pipeline assembly error beside the program field, not on the canvas", () => {
    const m = html(<Workspace lab={{ ...pipeline, defaultConfig: { ...pipeline.defaultConfig, source: "frobnicate x1" } }} picker={null} />);
    expect(m).toContain("ws-field-error");
    expect(m).not.toContain('class="error"');
  });
  it("is used by the RAM lab: type and operations in setup, operation log in the dock", () => {
    expect(usesWorkspace(ram)).toBe(true);
    expect(ram.Controls).toBeUndefined();
    const m = html(<Workspace lab={ram} picker={null} />);
    for (const w of ["Memory type", "Operations", "Operation log", "4-to-16", "Sense amps", "Data bus"]) expect(m).toContain(w);
  });
  it("puts the RAM parse error beside the operations field", () => {
    const m = html(<Workspace lab={{ ...ram, defaultConfig: { ...ram.defaultConfig, source: "JUMP" } }} picker={null} />);
    expect(m).toContain("ws-field-error");
    expect(m).not.toContain('class="error"');
  });
  it("is used by the cache lab: geometry and trace in setup, hit statistics in the dock", () => {
    expect(usesWorkspace(cache)).toBe(true);
    expect(cache.Controls).toBeUndefined();
    const m = html(<Workspace lab={cache} picker={null} />);
    for (const w of ["Capacity", "Associativity", "Memory accesses", "Hit statistics", "AMAT", "set 7"]) expect(m).toContain(w);
  });
  it("draws every line of the largest cache in all shapes", () => {
    for (const ways of [1, 2, 8, 0]) {
      const m = html(<Workspace lab={{ ...cache, defaultConfig: { ...cache.defaultConfig, size: 512, block: 8, ways } }} picker={null} />);
      expect(m.match(/data-way=/g)).toHaveLength(64);
    }
  });
  it("puts the cache trace error beside the accesses field", () => {
    const m = html(<Workspace lab={{ ...cache, defaultConfig: { ...cache.defaultConfig, source: "hello" } }} picker={null} />);
    expect(m).toContain("ws-field-error");
    expect(m).not.toContain('class="error"');
  });
  it("is used by the logic lab: circuit, sweep and fault in setup, truth table in the dock", () => {
    expect(usesWorkspace(logic)).toBe(true);
    expect(logic.Controls).toBeUndefined();
    const m = html(<Workspace lab={logic} picker={null} />);
    for (const w of ["Circuit", "Sweep order", "Inject fault on", "Truth table", "HIGH"]) expect(m).toContain(w);
  });
  it("is used by the latches lab: element and examples in setup, clickable waveforms in the dock", () => {
    expect(usesWorkspace(seq)).toBe(true);
    expect(seq.Controls).toBeUndefined();
    const m = html(<Workspace lab={seq} picker={null} />);
    for (const w of ["Element", "Examples", "Waveforms", 'role="switch"']) expect(m).toContain(w);
  });
  it("is used by the technology mapping lab: function and target in setup, verdict and cost comparison in the dock", () => {
    expect(usesWorkspace(tech)).toBe(true);
    expect(tech.Controls).toBeUndefined();
    const m = html(<Workspace lab={tech} picker={null} />);
    for (const w of ["Function", "Target technology", "NAND only", "Sweep order", "Inject fault on", "Cost comparison", "Truth table", "Matches original", "Checked against the original function"]) expect(m).toContain(w);
    expect(m).not.toContain("tm-bad");
  });
  it("is used by the circuit builder: goal, parts and options in setup, the board as canvas, truth table in the dock", () => {
    expect(usesWorkspace(builder)).toBe(true);
    expect(builder.Controls).toBeUndefined();
    const m = html(<Workspace lab={builder} picker={null} />);
    for (const w of ["Goal", "Free build", "Parts", "Switch", "Lamp", "4:1 MUX", "Delete selected", "Clear board", "Trace gate by gate", 'aria-label="Circuit board"', "Truth table", "Add at least one switch and one lamp"]) expect(m).toContain(w);
    expect(m).not.toContain("bd-bar");
    expect(builder.Dock).toBeUndefined();
    expect(builder.Side?.title).toBe("Truth table");
    expect(m).not.toContain('aria-label="Resize dock"');
    // The truth table is the first and the open inspector tab, so the board keeps the whole middle.
    expect(m.indexOf('role="tab"')).toBeLessThan(m.indexOf("State</button>"));
    expect(m).toContain('aria-selected="true"');
  });
  it("keeps the other labs' inspector tabs when a lab has no side tab", () => {
    const m = html(<Workspace lab={cpu} picker={null} />);
    expect(m).not.toContain("Truth table");
    expect(m.match(/role="tab"/g)).toHaveLength(3);
  });
  it("checks a builder goal in the setup column and lists every row in the dock", () => {
    const half = board(["IN", "IN", "XOR", "AND", "OUT", "OUT"], [[1, 3, 0], [2, 3, 1], [1, 4, 0], [2, 4, 1], [3, 5, 0], [4, 6, 0]], "half");
    const m = html(<Workspace lab={{ ...builder, defaultConfig: half }} picker={null} />);
    for (const w of ["Y1 = sum, Y2 = carry of A + B.", "✓ Correct on every row", "Y2", "▶", "4 rows"]) expect(m).toContain(w);
    expect(m.match(/<tr/g)).toHaveLength(5);
    expect(m).not.toContain("bd-badrow");
    const wrong = html(<Workspace lab={{ ...builder, defaultConfig: { ...half, goal: "xor" } }} picker={null} />);
    expect(wrong).toContain("✕ Uses a part this goal forbids");
    // A half adder judged as a full adder has the wrong shape, so no row is marked. A wired-wrong board marks its rows.
    const miswired = board(["IN", "IN", "OR", "AND", "OUT", "OUT"], [[1, 3, 0], [2, 3, 1], [1, 4, 0], [2, 4, 1], [3, 5, 0], [4, 6, 0]], "half");
    expect(html(<Workspace lab={{ ...builder, defaultConfig: miswired }} picker={null} />)).toContain("bd-badrow");
  });
  it("draws no flow pulse on a board that has not run, and a pulse and flash on the wires and gate that changed", async () => {
    const { builderEngine } = await import("../../labs/builder/engine");
    const { BuilderCanvas } = await import("../../labs/builder/BuilderCanvas");
    const b = board(["IN", "NOT", "OUT"], [[1, 2, 0], [2, 3, 0]]);
    const s0 = builderEngine.init(b);
    expect(html(<BuilderCanvas state={s0} config={b} />)).not.toContain("lg-pulse");
    const s1 = builderEngine.step(s0).state;
    const m = html(<BuilderCanvas state={s1} config={b} />);
    expect(m.match(/lg-pulse lg-pulse-/g)).toHaveLength(2);
    expect(m).toContain("lg-changed");
    expect(m).toContain("animation-delay:0.2s");
  });
  it("keeps the builder selection outside the saved board", () => {
    const b = board(["IN", "NOT", "OUT"], [[1, 2, 0], [2, 3, 0]]);
    setSelection({ part: 2 });
    expect(getSelection()).toEqual({ part: 2 });
    expect(removeSelected(b, getSelection()).parts.map((p) => p.id)).toEqual([1, 3]);
    expect(removeSelected(b, getSelection()).wires).toEqual([]);
    setSelection({ wire: { id: 3, i: 0, out: false } });
    expect(removeSelected(b, getSelection()).wires).toEqual([b.wires[0]]);
    expect(removeSelected(b, null)).toBe(b);
    setSelection(null);
    expect(getSelection()).toBeNull();
  });
  it("accepts drops only on the board", () => {
    expect(onBoard({ x: 0, y: 0 })).toBe(true);
    expect(onBoard({ x: 760, y: 500 }, 760, 500)).toBe(true);
    expect(onBoard({ x: 761, y: 500 }, 760, 500)).toBe(false);
    expect(onBoard({ x: -1, y: 10 })).toBe(false);
    expect(onBoard({ x: 10, y: 1201 })).toBe(false);
    expect(typeof boardPoint).toBe("function");
  });
  it("keeps the canvas in its own grid column when Setup or the Inspector is closed", () => {
    const wide = css.slice(css.indexOf("@media (min-width: 1200px)"));
    expect(wide).toMatch(/\.ws-setup \{ grid-column: 1/);
    expect(wide).toMatch(/\.ws-center \{ grid-column: 2/);
    expect(wide).toMatch(/\.ws-inspector \{ grid-column: 3/);
    // Three columns, so a missing Setup would otherwise push the canvas into the 0 px first column.
    expect(css).toMatch(/\.ws-body \{[^}]*grid-template-columns: var\(--ws-setup\) minmax\(0, 1fr\) var\(--ws-inspector\)/);
  });
  it("renders toolbar, setup, canvas, event line, dock and inspector tabs", () => {
    const m = html(<Workspace lab={cpu} picker={<span>picker</span>} />);
    expect(m).toContain('aria-label="Lab controls"');
    expect(m).toContain('aria-label="Setup"');
    expect(m).toContain('aria-label="Visual canvas"');
    expect(m).toContain("Program listing");
    expect(m).toContain('aria-label="Inspector"');
    for (const t of ["State", "Events", "Explain"]) expect(m).toContain(t);
    expect(m).toContain("Nothing has run yet");
    for (const b of ["Restart (R)", "Step back (Left arrow)", "Play (Space)", "Step (Right arrow)"]) expect(m).toContain(`aria-label="${b}"`);
    expect(m).toContain("Cycle-accurate model");
  });
  it("has exactly one primary button in the toolbar", () => {
    const bar = html(<Workspace lab={cpu} picker={null} />).split('class="ws-body"')[0];
    expect(bar.match(/k-btn-primary/g)).toHaveLength(1);
  });
  it("puts the assembly error beside the program field, not on the canvas", () => {
    const lab = { ...cpu, defaultConfig: { source: "frobnicate x1", fault: "none" } };
    const m = html(<Workspace lab={lab} picker={null} />);
    expect(m).toContain("ws-field-error");
    expect(m).toContain('role="alert"');
  });
});

describe("side panels on a phone", () => {
  it("start open on a wide screen and closed on a narrow one", () => {
    expect(drawersFor(true)).toEqual({ setup: true, inspector: true });
    expect(drawersFor(false)).toEqual({ setup: false, inspector: false });
  });
  it("on a phone opening one panel closes the other, so two panels never cover each other", () => {
    const closed = drawersFor(false);
    const a = toggleDrawer(closed, "setup", false);
    expect(a).toEqual({ setup: true, inspector: false });
    expect(toggleDrawer(a, "inspector", false)).toEqual({ setup: false, inspector: true });
    expect(toggleDrawer(a, "setup", false)).toEqual(closed);
  });
  it("on a wide screen each panel opens and closes by itself", () => {
    expect(toggleDrawer(drawersFor(true), "setup", true)).toEqual({ setup: false, inspector: true });
    expect(toggleDrawer({ setup: false, inspector: true }, "setup", true)).toEqual({ setup: true, inspector: true });
  });
  it("the toolbar becomes rows that fit a phone, and the panels are drawers with a shadow", () => {
    const phone = css.slice(css.indexOf("@media (max-width: 640px)"));
    expect(phone).toMatch(/\.ws-bar-group \{ flex: 1 1 100%; flex-wrap: wrap/);
    expect(phone).toMatch(/\.ws-speed input \{ width: 72px/);
    expect(css.slice(css.indexOf("@media (max-width: 1199px)"))).toMatch(/box-shadow/);
  });
  it("the dock starts open on a wide screen", () => {
    expect(html(<Workspace lab={cpu} picker={null} />)).toContain('aria-label="Resize dock"');
  });
});

describe("sample programs in the labs", () => {
  for (const [lab, first] of [[cpu, "Sum 1 to 5"], [pipeline, "Dependency, load-use and a loop"], [ram, "Write, read, refresh, forget"], [cache, "Two addresses, one set"]] as const) {
    it(`${lab.id}: a picker with several samples, the loaded one shown, and no button that does nothing`, () => {
      const m = html(<Workspace lab={lab} picker={null} />);
      expect(m).toContain("Sample programs");
      expect(m).toContain(`>${first}</option>`);
      expect(m).toMatch(/<option value="[^"]+" selected="">/);
      expect(m.match(/<option value="(?!")[^"]+"[^>]*>[^<]+<\/option>/g)!.length).toBeGreaterThan(4);
      expect(m).not.toContain("Load sample");
    });
  }
});


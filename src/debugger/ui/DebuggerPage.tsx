import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { Badge, Button, Panel, Table, Tabs } from "../../ui-kit";
import { FidelityBadge } from "../../ui-kit/FidelityBadge";
import { shortcutFor } from "../../ui-kit/workspace/shortcuts";
import { CacheOutcomes, DEFAULT_GEOMETRY, runCache } from "../cache";
import { compile, type Language } from "../cc";
import { sizeOf } from "../cc/types";
import { countOps } from "../counters";
import { regName } from "../isa";
import { DEFAULT_PANES, PANE_VIEWS, place, type PaneView } from "../panes";
import { REF_C_PROGRAMS, REF_CPP_PROGRAMS } from "../programs";
import { ExperimentsPanel } from "../../ui-kit/ExperimentsPanel";
import { DATA_BASE, HEAP_BASE, RODATA_BASE, STACK_TOP } from "../memmap";
import { alive, lastWrite, regionAt, select, type Selection } from "../select";
import { DebugSession } from "../session";
import { hotBytes, hotReg, type Hover } from "../story";
import { makeWatch, watchKey, type Watch } from "../watch";
import { declare, type VarInfo } from "../vars";
import { changes, format, hex, target } from "../view";
import { CachePanel } from "./CachePanel";
import { CodeEditor } from "./CodeEditor";
import { CountersPanel } from "./CountersPanel";
import { CpuPanel } from "./CpuPanel";
import { Inspect } from "./Inspect";
import { PointerPanel } from "./PointerPanel";
import { StoryPanel } from "./StoryPanel";
import { SweepPanel } from "./SweepPanel";
import { MAX_WATCHES, WatchPanel } from "./WatchPanel";
import { TimelineStrip } from "./TimelineStrip";
import "../../ui-kit/workspace/workspace.css";
import "./debugger.css";

export const SAMPLE = `struct Node { int value; struct Node *next; };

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
}
`;

/** The same list program written in C++, shown when the language is changed before the C sample has been edited. */
export const CPP_SAMPLE = `struct Node {
  int value;
  Node *next;
};

Node *push(Node *head, int v) {
  Node *n = new Node;
  n->value = v;
  n->next = head;
  return n;
}

int main() {
  Node *list = nullptr;
  for (int i = 1; i <= 3; i++) {
    list = push(list, i * 10);
  }
  Node *first = list;
  delete first;
  print_int(list->value);
  return 0;
}
`;

const BLANK = `int main(void) {
  return 0;
}
`;

/** Compiles, then runs the whole program once so the timeline knows how long the run is, and comes back to the start. */
const load = (source: string, language: Language = "c") => { const s = new DebugSession(compile(source, language).program); s.recordAll(); return s; };
const MEM_TABS = [{ id: "stack", label: "Stack" }, { id: "heap", label: "Heap" }, { id: "data", label: "Globals" }, { id: "rodata", label: "Strings" }];
const MAX_ROWS = 64;
const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ") || undefined;

/** The cross-layer debugger's first panels. Everything shown is read from the trace and its simulated machine. */
export function DebuggerPage({ picker }: { picker?: ReactNode }) {
  const [source, setSource] = useState(SAMPLE);
  const [language, setLanguage] = useState<Language>("c");
  const [session, setSession] = useState(() => load(SAMPLE));
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [region, setRegion] = useState("stack");
  const [panes, setPanes] = useState(DEFAULT_PANES);
  const [geometry, setGeometry] = useState(DEFAULT_GEOMETRY);
  const [picked, setPicked] = useState<Selection | null>(null);
  const [storyLine, setStoryLine] = useState<number | null>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const [watches, setWatches] = useState<Watch[]>([]);
  useSyncExternalStore(session.subscribe, session.getVersion, session.getVersion);
  useEffect(() => () => session.pause(), [session]);
  const at = session.trace.position;
  // A row that is replaced under the pointer never says it was left, so the mark is cleared whenever the state moves.
  useEffect(() => setHover(null), [session, at]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = editing ? null : shortcutFor(e);
      if (!k) return;
      e.preventDefault();
      if (k === "toggle") { if (session.running) session.pause(); else session.play(); }
      else if (k === "step") session.nextLine();
      else if (k === "back") session.prevLine();
      else session.reset();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [session, editing]);

  /** Put a new program in the editor and start it, as when Compile and run is pressed. */
  const loadExample = (text: string, lang: Language = "c") => {
    try { setSource(text); setLanguage(lang); setSession(load(text, lang)); setPicked(null); setStoryLine(null); setWatches([]); setEditing(false); setError(""); }
    catch (e) { setEditing(true); setError(e instanceof Error ? e.message : String(e)); }
  };
  /** An untouched sample is swapped for the other language's. Anything else stays, to be compiled again. */
  const changeLanguage = (next: Language) => {
    session.pause();
    if (next === "cpp" && source === SAMPLE) loadExample(CPP_SAMPLE, "cpp");
    else if (next === "c" && source === CPP_SAMPLE) loadExample(SAMPLE);
    else { setLanguage(next); setError(""); setEditing(true); }
  };
  /** Start an empty program in the editor. */
  const blank = () => { session.pause(); setSource(BLANK); setPicked(null); setStoryLine(null); setWatches([]); setError(""); setEditing(true); };
  const run = () => {
    try { setSession(load(source, language)); setPicked(null); setStoryLine(null); setWatches([]); setEditing(false); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };

  const m = session.trace.machine, records = session.trace.records();
  const changed = changes(records, session.span);
  const frames = m.frames();
  const shows = (v: PaneView) => panes.main === v || panes.side === v;
  const cache = shows("cache") ? runCache(records, session.trace.position, geometry) : null;
  const misses = new Map(cache?.lines.map((l) => [l.line, l.misses]));
  const outcomes = useMemo(() => new CacheOutcomes(geometry), [session, geometry]);
  const ops = shows("counters") ? countOps(records, session.trace.position) : null;
  const done = new Map(ops?.lines.map((l) => [l.line, l.instructions]));
  const lines = source.replace(/\n$/, "").split("\n");

  const position = session.trace.position;
  const choose = (s: Selection | null) => {
    setPicked(s);
    if (!s) return;
    const r = regionAt(m, s.addr);
    if (MEM_TABS.some((t) => t.id === r)) setRegion(r);
  };
  const pick = (name: string, addr: number, type?: VarInfo["type"], size?: number) => choose(select(m, records, position, name, addr, type, size));
  const watch = (sel: Selection) => {
    const w = makeWatch(m, records, position, sel);
    if (w) setWatches((all) => (all.length >= MAX_WATCHES || all.some((x) => watchKey(x) === watchKey(w)) ? all : [...all, w]));
  };
  const write = picked && alive(m, records, position, picked) ? lastWrite(records, position, picked.addr, picked.size, picked.born) : null;
  const wrote = write === null ? null : records[write].line;

  const vars = (list: { info: VarInfo; addr: number }[]) => (
    <Table caption="Variables" rows={list} rowKey={(v) => `${v.addr}-${v.info.name}`} columns={[
      { key: "n", header: "Variable", render: (v) => <button type="button" className="dbg-link" onClick={() => pick(v.info.name, v.addr, v.info.type)}><code className={cx(hotBytes(hover, v.addr, sizeOf(v.info.type)) && "dbg-hot")}>{declare(v.info)}</code></button> },
      { key: "v", header: "Value", render: (v) => <code className={cx(changed.touched(v.addr, 4) && "dbg-new", hotBytes(hover, v.addr, sizeOf(v.info.type)) && "dbg-hot")}>{format(m, v.addr, v.info.type)}</code> },
      { key: "a", header: "Address", render: (v) => <code>{hex(v.addr)}</code>, hideNarrow: true },
    ]} />
  );

  const inspect = picked && <Inspect session={session} selection={picked} onSelect={choose} onWatch={watch} watched={watches.some((x) => x.addr === picked.addr && x.size === picked.size && x.born === picked.born)} />;

  const [from, to] = region === "stack" ? [m.regs[2] >>> 0, STACK_TOP]
    : region === "heap" ? [HEAP_BASE, m.heapEnd()]
    : region === "data" ? [DATA_BASE, DATA_BASE + (session.program.data?.length ?? 0)]
    : [RODATA_BASE, m.rodataEnd];
  // Keep the followed object in view, even when it is far down the region or below the stack pointer.
  const mark = picked && regionAt(m, picked.addr) === region ? picked.addr - (picked.addr % 4) : null;
  const start = mark === null || (mark >= from && mark < from + MAX_ROWS * 4) ? from : mark < from ? mark : mark - 16;
  const total = Math.ceil(Math.max(0, to - start) / 4);
  const words = Array.from({ length: Math.min(MAX_ROWS, total) }, (_, i) => start + i * 4);
  const hidden = total - words.length + (start - from) / 4;

  const toggle = (v: PaneView) => setPanes((p) => place(p, "main", p.main === v ? (p.side === "memory" ? "run" : "memory") : v));
  // The selected-object card is drawn once: with the main pane if it lists objects, else with the side pane.
  const lists = (v: PaneView) => v === "memory" || v === "pointers";
  const card = (at: "main" | "side") => (at === "main" || !lists(panes.main) ? inspect : null);

  const pane = (at: "main" | "side") => {
    switch (panes[at]) {
      case "pointers": return <>{card(at)}<PointerPanel session={session} picked={picked} touched={changed.touched} hover={hover} onPick={pick} /></>;
      case "cpu": return <CpuPanel session={session} hover={hover} />;
      case "sweep": return <SweepPanel program={session.program} onExample={loadExample} />;
      case "counters": return ops && <CountersPanel run={ops} source={lines} />;
      case "cache": return cache && <CachePanel run={cache} geometry={geometry} onGeometry={setGeometry} source={lines} />;
      case "run": return <>
          <StoryPanel session={session} chosen={storyLine} onChoose={setStoryLine} outcomes={outcomes} geometry={geometry} source={lines} onHover={setHover} />
          <WatchPanel session={session} watches={watches} onRemove={(w) => setWatches((all) => all.filter((x) => x !== w))} onHover={setHover} />
          <Panel title="Registers">
            <Table caption="Registers" rows={[...m.regs.keys()]} rowKey={String} columns={[
              { key: "r", header: "Register", render: (i) => <code className={cx(hotReg(hover, i) && "dbg-hot")}>{regName(i)}</code> },
              { key: "v", header: "Value", align: "right", render: (i) => <code className={cx(changed.regs.has(i) && "dbg-new", hotReg(hover, i) && "dbg-hot")}>{m.regs[i]}</code> },
              { key: "h", header: "Hex", render: (i) => <code>{hex(m.regs[i])}</code>, hideNarrow: true },
            ]} />
            <p>pc <code>{hex(m.pc)}</code>. Last instruction: <code>{records[session.trace.position - 1]?.text ?? "none"}</code></p>
          </Panel>
      </>;
      case "memory": return <>
          {card(at)}
          <Panel title="Call stack">
            {[...frames.keys()].reverse().map((i) => (
              <section key={i} className="dbg-frame">
                <h4>{frames[i].func}() <small>line {i === frames.length - 1 ? session.line : session.lineAt(frames[i + 1].callPc)}</small></h4>
                {vars(m.variables(i))}
              </section>
            ))}
            {!frames.length && <p>No function is running.</p>}
            {!!session.program.debug?.globals.length && (
              <section className="dbg-frame"><h4>Globals</h4>{vars(session.program.debug.globals.map((g) => ({ info: g, addr: g.at })))}</section>
            )}
          </Panel>
          <Panel title="Heap table">
            <Table caption="Heap allocations" rows={m.allocations().map((b, i) => ({ ...b, id: i + 1 }))} rowKey={(b) => String(b.id)} columns={[
              { key: "id", header: "Block", render: (b) => <button type="button" className={cx("dbg-link", hotBytes(hover, b.addr, Math.max(1, b.cap)) && "dbg-hot")} onClick={() => pick(`heap #${b.id}`, b.addr, undefined, b.size)}>#{b.id}</button> },
              { key: "a", header: "Address", render: (b) => <code>{hex(b.addr)}</code> },
              { key: "s", header: "Bytes", render: (b) => b.size, align: "right" },
              { key: "st", header: "State", render: (b) => <Badge status={b.state === "live" ? "success" : "warning"}>{b.state}</Badge> },
              { key: "al", header: "Allocated", render: (b) => `line ${b.allocLine} (${b.by ?? "malloc"})` },
              { key: "fr", header: "Freed", render: (b) => (b.freeLine === null ? "-" : `line ${b.freeLine}`) },
            ]} />
          </Panel>
          <Panel title="Memory">
            <Tabs label="Memory region" tabs={MEM_TABS} value={region} onChange={setRegion}>
              <Table caption="Memory words" rows={words} rowKey={String} selectedKey={mark === null ? undefined : String(mark)} columns={[
                { key: "a", header: "Address", render: (a) => <button type="button" className="dbg-link" onClick={() => pick(m.describe(a)?.label ?? `word at ${hex(a)}`, a)}><code className={cx(hotBytes(hover, a, 4) && "dbg-hot")}>{hex(a)}</code></button> },
                { key: "b", header: "Bytes", render: (a) => <code className={cx(changed.touched(a, 4) && "dbg-new", hotBytes(hover, a, 4) && "dbg-hot")}>{Array.from(m.mem.subarray(a, a + 4), (x) => x.toString(16).padStart(2, "0")).join(" ")}</code> },
                { key: "w", header: "Holds", render: (a) => region === "heap" ? target(m, a).replace("→ ", "") : m.describe(a)?.label ?? "" },
              ]} />
              {!words.length && <p>Nothing here yet.</p>}
              {hidden > 0 && <p>{hidden} more words not shown.</p>}
            </Tabs>
          </Panel>
      </>;
    }
  };

  return (
    <div className="dbg">
      <div className="ws-bar" role="toolbar" aria-label="Debugger controls">
        <div className="ws-bar-group">
          {picker}
          <FidelityBadge fidelity="functional" />
          <Badge title="Addresses and execution belong to Siliconia's model, not your computer">Simulated</Badge>
          <Button variant="quiet" aria-pressed={panes.main === "pointers"} onClick={() => toggle("pointers")}>Pointers</Button>
          <Button variant="quiet" aria-pressed={panes.main === "cache"} onClick={() => toggle("cache")}>Cache view</Button>
          <Button variant="quiet" aria-pressed={panes.main === "cpu"} onClick={() => toggle("cpu")}>CPU view</Button>
          <Button variant="quiet" aria-pressed={panes.main === "counters"} onClick={() => toggle("counters")}>Counters</Button>
          <Button variant="quiet" aria-pressed={panes.main === "sweep"} onClick={() => toggle("sweep")}>Sweep</Button>
          <label className="dbg-beside">Beside
            <select className="k-picker" value={panes.side} onChange={(e) => setPanes((p) => place(p, "side", e.target.value as PaneView))}>
              {PANE_VIEWS.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
            </select>
          </label>
        </div>
        {!editing && (
          <div className="ws-bar-group" role="group" aria-label="Execution controls">
            <Button onClick={session.reset} aria-label="Restart (R)">⟲</Button>
            <Button onClick={session.prevLine} disabled={!session.canBack || session.running}>Back</Button>
            {session.running
              ? <Button onClick={session.pause}>Pause</Button>
              : <Button variant="primary" onClick={() => session.play()} disabled={!session.canStep}>Play</Button>}
            <Button onClick={session.nextLine} disabled={!session.canStep || session.running}>Next line</Button>
            <Button onClick={session.prevInstr} disabled={!session.canBack || session.running}>Back instruction</Button>
            <Button onClick={session.nextInstr} disabled={!session.canStep || session.running}>Next instruction</Button>
          </div>
        )}
      </div>

      {!editing && <TimelineStrip session={session} />}

      <div className={cx("dbg-grid", panes.side !== "run" && "dbg-split")}>
        <div className="dbg-col">
          <Panel title="Source" actions={<>
            <select className="k-picker dbg-lang" aria-label="Language" value={language} onChange={(e) => changeLanguage(e.target.value as Language)}>
              <option value="c">C</option>
              <option value="cpp">C++</option>
            </select>
            <select className="k-picker" aria-label="Open an example program" value="" onChange={(e) => {
              const cpp = REF_CPP_PROGRAMS.find((r) => r.id === e.target.value), x = cpp ?? REF_C_PROGRAMS.find((r) => r.id === e.target.value);
              if (x) { session.pause(); loadExample(x.source, cpp ? "cpp" : "c"); }
            }}>
              <option value="">Examples…</option>
              <optgroup label="C">{REF_C_PROGRAMS.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</optgroup>
              <optgroup label="C++">{REF_CPP_PROGRAMS.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</optgroup>
            </select>
            <Button onClick={blank}>New</Button>
            {editing
              ? <Button variant="primary" onClick={run}>Compile and run</Button>
              : <Button onClick={() => { session.pause(); setEditing(true); }}>Edit code</Button>}
          </>}>
            {error && <p className="dbg-fault" role="alert">✕ {error}</p>}
            {editing
              ? <CodeEditor value={source} onChange={setSource} />
              : (
                <ol className="dbg-src">
                  {lines.map((text, i) => (
                    <li key={i} className={[i + 1 === session.line && "dbg-now", i + 1 === wrote && "dbg-wrote"].filter(Boolean).join(" ") || undefined} aria-current={i + 1 === session.line ? "step" : undefined}>
                      <span aria-hidden="true">{i + 1 === session.line ? "▶" : i + 1 === wrote ? "✎" : ""}</span><span><button type="button" className="dbg-lineno" aria-pressed={storyLine === i + 1} aria-label={`Line story for line ${i + 1}`} title="Show what this line did" onClick={() => setStoryLine(storyLine === i + 1 ? null : i + 1)}>{i + 1}</button></span><code>{text}{!!misses.get(i + 1) && <span className="dbg-miss">✕ {misses.get(i + 1)} miss</span>}{!!done.get(i + 1) && <span className="dbg-count">{done.get(i + 1)} instr.</span>}</code>
                    </li>
                  ))}
                </ol>
              )}
          </Panel>
          <ExperimentsPanel labId="debugger" labTitle="Program" title="My programs" saveLabel="Save this program" defaults={{ lines: SAMPLE.split("\n"), language: "c" }} config={{ lines: source.split("\n"), language }} onLoad={(c) => { session.pause(); loadExample(c.lines.join("\n"), c.language === "cpp" ? "cpp" : "c"); }} />
          <Panel title="Output">
            <pre className="dbg-out">{m.out || "No output yet."}</pre>
            {m.fault && <p className="dbg-fault" role="alert">✕ {m.fault.message}</p>}
            {m.exitCode !== null && <p>Exited with code {m.exitCode}. Leaked blocks: {m.leaks().length}.</p>}
          </Panel>
        </div>

        <div className="dbg-col">{pane("main")}</div>
        <div className="dbg-col">{pane("side")}</div>
      </div>
    </div>
  );
}

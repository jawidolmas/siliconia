import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { Runner } from "../../engine/runner";
import { useRunner } from "../../engine/useRunner";
import type { LabDefinition } from "../../labs/registry";
import { Button } from "../Button";
import { ExperimentsPanel } from "../ExperimentsPanel";
import { FidelityBadge } from "../FidelityBadge";
import { Help } from "../Help";
import { MenuButton } from "../MenuButton";
import { Tabs } from "../Tabs";
import { Dock } from "./Dock";
import { drawersFor, toggleDrawer, type Drawers } from "./drawerMath";
import { shortcutFor } from "./shortcuts";
import { useWide } from "./useWide";
import { eventLine, EventsView, ExplainView, StateView } from "./Views";
import { Viewport } from "./Viewport";
import "./workspace.css";

const INSPECTOR_TABS = [{ id: "state", label: "State" }, { id: "events", label: "Events" }, { id: "explain", label: "Explain" }] as const;

/** The lab screen (docs/UI_DESIGN.md section 6): a toolbar, setup on the left, the canvas and dock in the middle, the inspector on the right.
 *  A lab only supplies content. This component owns the layout, the controls and the keys, so every lab behaves the same. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function Workspace({ lab, picker }: { lab: LabDefinition<any, any>; picker: ReactNode }) {
  const { Setup, Canvas, Dock: DockSlot, Side } = lab;
  const [config, setConfig] = useState(lab.defaultConfig);
  // Bumped when a saved experiment is loaded, so the setup remounts and shows the loaded values.
  const [loads, setLoads] = useState(0);
  const runner = useMemo(() => new Runner(lab.engine, lab.defaultConfig), [lab]);
  useEffect(() => { setConfig(lab.defaultConfig); }, [lab]);
  useEffect(() => { runner.setConfig(config); }, [runner, config]);
  useEffect(() => () => runner.dispose(), [runner]);
  const s = useRunner(runner);

  // Wide: both panels beside the canvas. Narrow: both closed, and opening one closes the other, because each covers the canvas.
  const wide = useWide();
  const [drawers, setDrawers] = useState<Drawers>(() => drawersFor(wide));
  useEffect(() => { setDrawers(drawersFor(wide)); }, [wide]);
  const setupOpen = drawers.setup, inspectorOpen = drawers.inspector;
  const tabs = useMemo(() => (Side ? [{ id: "side", label: Side.title }, ...INSPECTOR_TABS] : INSPECTOR_TABS), [Side]);
  const [tab, setTab] = useState(Side ? "side" : "state");
  const shownTab = tabs.some((t) => t.id === tab) ? tab : tabs[0].id;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = shortcutFor(e);
      if (!k) return;
      const snap = runner.getSnapshot();
      if (k === "toggle") { if (snap.running) runner.pause(); else if (snap.canStep) runner.play(); }
      else if (k === "step") { if (snap.canStep && !snap.running) runner.step(); }
      else if (k === "back") { if (snap.canBack) runner.back(); }
      else runner.reset();
      e.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [runner]);

  const states = useMemo(() => s.history.slice(0, s.index + 1).map((f) => f.state), [s.history, s.index, s.length]);
  const events = s.frame.events;
  const line = eventLine(events);
  const cols = { "--ws-setup": setupOpen ? "280px" : "0px", "--ws-inspector": inspectorOpen ? "280px" : "0px" } as CSSProperties;

  return (
    <div className="workspace">
      <div className="ws-bar" role="toolbar" aria-label="Lab controls">
        <div className="ws-bar-group">
          {picker}
          <FidelityBadge fidelity={lab.engine.fidelity} />
          <Help topic={lab.title}>{lab.summary}</Help>
        </div>
        <div className="ws-bar-group" role="group" aria-label="Simulation controls">
          <Button onClick={() => runner.reset()} aria-label="Restart (R)" title="Restart (R)">⟲</Button>
          <Button onClick={() => runner.back()} disabled={!s.canBack} aria-label="Step back (Left arrow)" title="Step back (←)">◀</Button>
          {s.running
            ? <Button onClick={() => runner.pause()} aria-label="Pause (Space)" title="Pause (Space)">❚❚</Button>
            : <Button variant="primary" onClick={() => runner.play()} disabled={!s.canStep} aria-label="Play (Space)" title="Play (Space)">▶</Button>}
          <Button onClick={() => runner.step()} disabled={!s.canStep || s.running} aria-label="Step (Right arrow)" title="Step (→)">▶|</Button>
          <label className="ws-speed">
            Speed
            <input type="range" min={50} max={1000} step={50} value={1050 - s.speedMs} onChange={(e) => runner.setSpeed(1050 - Number(e.target.value))} aria-label="Simulation speed" />
          </label>
          <span className="ws-cycle">cycle {s.frame.state.cycle}</span>
        </div>
        <div className="ws-bar-group">
          <MenuButton label="Saved experiments" align="right">
            <ExperimentsPanel variant="menu" labId={lab.id} labTitle={lab.title} defaults={lab.defaultConfig} config={config} onLoad={(c) => { setConfig(c); setLoads((n) => n + 1); }} />
          </MenuButton>
          <Button variant="quiet" aria-pressed={setupOpen} onClick={() => setDrawers(toggleDrawer(drawers, "setup", wide))}>Setup</Button>
          <Button variant="quiet" aria-pressed={inspectorOpen} onClick={() => setDrawers(toggleDrawer(drawers, "inspector", wide))}>Inspector</Button>
        </div>
      </div>

      <div className="ws-body" style={cols}>
        {setupOpen && Setup && (
          <aside className="ws-setup" aria-label="Setup">
            <h3 className="ws-side-title">Setup</h3>
            <Setup key={loads} config={config} setConfig={setConfig} state={s.frame.state} />
          </aside>
        )}
        <div className="ws-center">
          <section className="ws-canvas" aria-label="Visual canvas">
            <Viewport>
              <Canvas state={s.frame.state} events={events} states={states} config={config} setConfig={setConfig} />
            </Viewport>
          </section>
          <p className="ws-event" aria-live="polite" title={line}>{line}</p>
          {DockSlot && <Dock title={DockSlot.title} height={DockSlot.height} defaultOpen={wide}><DockSlot.View state={s.frame.state} events={events} states={states} config={config} setConfig={setConfig} /></Dock>}
        </div>
        {inspectorOpen && (
          <aside className="ws-inspector" aria-label="Inspector">
            <Tabs label="Inspector views" tabs={tabs} value={shownTab} onChange={setTab}>
              {shownTab === "side" && Side ? <Side.View state={s.frame.state} events={events} states={states} config={config} setConfig={setConfig} />
                : shownTab === "state" ? <StateView rows={lab.engine.inspect(s.frame.state)} />
                : shownTab === "events" ? <EventsView runner={runner} /> : <ExplainView events={events} />}
            </Tabs>
          </aside>
        )}
      </div>
    </div>
  );
}

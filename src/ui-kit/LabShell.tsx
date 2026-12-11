import { useEffect, useMemo, useState } from "react";
import { Runner } from "../engine/runner";
import { useRunner } from "../engine/useRunner";
import type { LabDefinition } from "../labs/registry";
import { ControlBar } from "./ControlBar";
import { FidelityBadge } from "./FidelityBadge";
import { ExperimentsPanel } from "./ExperimentsPanel";
import { Inspector } from "./Inspector";
import { Timeline } from "./Timeline";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function LabShell({ lab }: { lab: LabDefinition<any, any> }) {
  const [config, setConfig] = useState(lab.defaultConfig);
  // Bumped when a saved experiment is loaded, so the controls remount and show the loaded values.
  const [loads, setLoads] = useState(0);
  const runner = useMemo(() => new Runner(lab.engine, lab.defaultConfig), [lab]);
  useEffect(() => { setConfig(lab.defaultConfig); }, [lab]);
  useEffect(() => { runner.setConfig(config); }, [runner, config]);
  useEffect(() => () => runner.dispose(), [runner]);
  const s = useRunner(runner);
  const { Canvas, Controls } = lab;
  const states = useMemo(() => s.history.slice(0, s.index + 1).map((f) => f.state), [s.history, s.index, s.length]);

  return (
    <div className="lab">
      <header className="lab-head">
        <div>
          <h2>{lab.title}</h2>
          <p>{lab.summary}</p>
        </div>
        <FidelityBadge fidelity={lab.engine.fidelity} />
      </header>
      {Controls && <Controls key={loads} config={config} setConfig={setConfig} />}
      <ExperimentsPanel labId={lab.id} labTitle={lab.title} defaults={lab.defaultConfig} config={config} onLoad={(c) => { setConfig(c); setLoads((n) => n + 1); }} />
      <ControlBar runner={runner} />
      <div className="lab-grid">
        <section className="canvas" aria-label="Visual canvas">
          <Canvas state={s.frame.state} events={s.frame.events} states={states} config={config} setConfig={setConfig} />
        </section>
        <Inspector rows={lab.engine.inspect(s.frame.state)} />
        <Timeline runner={runner} />
        <section className="panel" aria-label="Explanation">
          <h3>What happened</h3>
          <p>{s.frame.events.length ? s.frame.events.map((e) => e.detail).join(". ") : "Nothing has run yet. Step once to see the first cycle explained."}</p>
        </section>
      </div>
    </div>
  );
}
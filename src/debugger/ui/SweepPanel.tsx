import { useState } from "react";
import { Badge, Button, Panel, Table } from "../../ui-kit";
import type { Program } from "../asm";
import { estimateSweep, runSize, sweepInputs, SWEEP_EXAMPLES, SWEEP_MAX_STEPS, SWEEP_SIZES, type MetricEstimate, type SweepPoint } from "../sweep";

interface Done { program: Program; input: string; points: SweepPoint[]; total: number }

const num = (n: number) => n.toLocaleString("en-US");
const pct = (e: number) => `${(e * 100).toFixed(1)}%`;

const verdict = (m: MetricEstimate) => {
  const e = m.estimate;
  if (e.best === null) return m.values.filter((v) => v !== null).length < 3 ? "needs 3 runs" : "no clear fit";
  return e.also.length ? `${e.best} (also ${e.also.join(", ")})` : e.best;
};

/**
 * Runs the program again at several sizes of one global `int` and compares the counts. The numbers are the program's own;
 * the growth shape is an estimate fitted to them, and the panel says so.
 */
export function SweepPanel({ program, onExample }: { program: Program; onExample(source: string): void }) {
  const inputs = sweepInputs(program);
  const [name, setName] = useState("N");
  const [sizeSet, setSizeSet] = useState(1);
  const [run, setRun] = useState<Done | null>(null);
  const [running, setRunning] = useState(false);
  const chosen = inputs.find((i) => i.name === name) ?? inputs[0];
  const shown = run && run.program === program ? run : null;

  const go = async () => {
    if (!chosen) return;
    const sizes = SWEEP_SIZES[sizeSet], points: SweepPoint[] = [];
    setRunning(true);
    setRun({ program, input: chosen.name, points: [], total: sizes.length });
    for (const size of sizes) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0)); // let the page draw between runs
      points.push(runSize(program, chosen, size));
      setRun({ program, input: chosen.name, points: [...points], total: sizes.length });
    }
    setRunning(false);
  };

  return (
    <>
      <Panel title="Input-size sweep" actions={<Badge title="Fitted to these runs. Not a measurement, and not a proof about other sizes.">Estimate</Badge>}>
        <p>Runs the program again at several sizes of one global <code>int</code> and compares the counts. The numbers are what the simulated machine did. The growth shape is only an estimate fitted to them.</p>
        <div className="dbg-row">
          <label>Example{" "}
            <select className="k-picker" value="" disabled={running} onChange={(e) => {
              const ex = SWEEP_EXAMPLES.find((x) => x.id === e.target.value);
              if (ex) { setName("N"); setSizeSet(ex.sizes); onExample(ex.source); }
            }}>
              <option value="">Load an example…</option>
              {SWEEP_EXAMPLES.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
            </select>
          </label>
        </div>
        {chosen ? (
          <div className="dbg-row">
            <label>Input size{" "}
              <select className="k-picker" value={chosen.name} disabled={running} onChange={(e) => setName(e.target.value)}>
                {inputs.map((i) => <option key={i.name} value={i.name}>{i.name} (starts at {i.initial})</option>)}
              </select>
            </label>
            <label>Sizes{" "}
              <select className="k-picker" value={sizeSet} disabled={running} onChange={(e) => setSizeSet(Number(e.target.value))}>
                {SWEEP_SIZES.map((s, i) => <option key={i} value={i}>{s.join(", ")}</option>)}
              </select>
            </label>
            <Button onClick={go} disabled={running}>{running ? "Running…" : "Run sweep"}</Button>
          </div>
        ) : <p>This program has no global <code>int</code> to vary. Declare the input size as a global, such as <code>int N = 100;</code>, and use it in the program, or load an example.</p>}
        <p role="status">{shown ? (running ? `Running size ${shown.points.length + 1} of ${shown.total}.` : `Done: ${shown.points.length} runs.`) : ""}</p>
        <p>Each run is cut at {num(SWEEP_MAX_STEPS)} instructions. Counts are simulated instructions, not real CPU cycles.</p>
      </Panel>

      {shown && <SweepResults input={shown.input} points={shown.points} />}
    </>
  );
}

/** The table of counts and how the shapes were fitted, for the runs made so far. */
export function SweepResults({ input, points }: { input: string; points: SweepPoint[] }) {
  if (!points.length) return null;
  const rows = estimateSweep(points);
  const stopped = points.filter((p) => p.fault);
  const grew = rows.filter((m) => m.estimate.fits.length > 0 && m.estimate.best !== "constant");
  return (
    <>
      <Panel title="Results">
        <Table caption={`Counts at each size of ${input}`} rows={rows} rowKey={(m) => m.metric.id} columns={[
          { key: "m", header: "Count", render: (m) => m.metric.label },
          ...points.map((p, i) => ({ key: `s${p.size}`, header: `${input} = ${num(p.size)}`, align: "right" as const, render: (m: MetricEstimate) => (m.values[i] === null ? "stopped" : <code>{num(m.values[i]!)}</code>) })),
          { key: "e", header: "Looks like", render: (m: MetricEstimate) => <strong>{verdict(m)}</strong> },
        ]} />
        {stopped.map((p) => <p key={p.size} className="dbg-fault" role="alert">✕ Size {num(p.size)} stopped: {p.fault!.message} It is left out of the estimates.</p>)}
        <p>An estimate from the finished runs. It says nothing about sizes that were not run, and small sizes can hide terms that matter later.</p>
      </Panel>
      {grew.length > 0 && (
        <Panel title="How the estimates were made">
          <ul>
            {grew.map((m) => {
              const e = m.estimate;
              return (
                <li key={m.metric.id}>
                  <strong>{m.metric.label}</strong>: {m.values.map((v) => (v === null ? "stopped" : num(v))).join(" → ")}.{" "}
                  {e.ratios.length > 0 && <>Each step up in size multiplies it by {e.ratios.map((r) => (r === null ? "?" : `×${r.toFixed(2)}`)).join(", ")}. </>}
                  {e.note} Average error by shape: {e.fits.filter((f) => Number.isFinite(f.error)).map((f) => `${f.shape} ${pct(f.error)}`).join(", ")}.
                </li>
              );
            })}
          </ul>
          <p>Each shape is fitted as <code>a × shape(size) + b</code>. The closest one is named. Another that fits almost as well is listed as also consistent, because a few runs cannot rule it out.</p>
        </Panel>
      )}
    </>
  );
}

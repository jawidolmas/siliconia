import { CIRCUITS, getCircuit } from "./circuits";
import type { LogicConfig, SweepOrder } from "./engine";
import { faultableNets } from "./netlist";
import "./logic.css";

const GROUPS = [...new Set(CIRCUITS.map((c) => c.group))];

export function LogicControls({ config, setConfig, hidePicker = false }: { config: LogicConfig; setConfig: (c: LogicConfig) => void; hidePicker?: boolean }) {
  const circuit = getCircuit(config.circuit);
  const names = circuit.netlist.inputs;
  const n = names.length;
  const total = 1 << n;
  const vec = config.start & (total - 1);
  const nets = faultableNets(circuit.netlist);

  return (
    <div className="lg-controls">
      <div className="config-row">
        {!hidePicker && (
        <label>
          Circuit
          <select value={circuit.id} onChange={(e) => setConfig({ ...config, circuit: e.target.value, start: 0, stuckNet: "none" })}>
            {GROUPS.map((g) => (
              <optgroup key={g} label={g}>
                {CIRCUITS.filter((c) => c.group === g).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        )}
        <label>
          Sweep order
          <select value={config.order} onChange={(e) => setConfig({ ...config, order: e.target.value as SweepOrder })}>
            <option value="gray">Gray code (one input flips per step)</option>
            <option value="binary">Binary count</option>
          </select>
        </label>
      </div>
      {!hidePicker && <p className="lg-about">{circuit.summary}</p>}
      <div className="config-row">
        <span className="lg-ctl-label">Starting inputs</span>
        {names.map((name, k) => {
          const v = (vec >> (n - 1 - k)) & 1;
          return (
            <button key={name} type="button" className={`lg-toggle lg-v${v}`} aria-pressed={v === 1} aria-label={`${name}, currently ${v}. Toggle`} onClick={() => setConfig({ ...config, start: vec ^ (1 << (n - 1 - k)) })}>
              {name} <b>{v}</b>
            </button>
          );
        })}
        <span className="lg-hint">Press Step to sweep all {total} input rows.</span>
      </div>
      <div className="config-row">
        <label>
          Inject fault on
          <select value={config.stuckNet} onChange={(e) => setConfig({ ...config, stuckNet: e.target.value })}>
            <option value="none">No fault</option>
            {nets.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
        <label>
          Stuck at
          <select value={config.stuckValue ? 1 : 0} onChange={(e) => setConfig({ ...config, stuckValue: Number(e.target.value) })} disabled={config.stuckNet === "none"}>
            <option value={0}>0</option>
            <option value={1}>1</option>
          </select>
        </label>
        <span className="lg-hint">A stuck-at fault holds one wire at a fixed value. Compare the outputs with the expected column to find it.</span>
      </div>
    </div>
  );
}

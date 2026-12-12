import { Help } from "../../ui-kit/Help";
import { CIRCUITS, getCircuit } from "./circuits";
import type { LogicConfig, SweepOrder } from "./engine";
import { Legend } from "./Legend";
import { faultableNets } from "./netlist";
import "./logic.css";

const GROUPS = [...new Set(CIRCUITS.map((c) => c.group))];

/** The left column of the logic lab: circuit, sweep and fault. */
export function LogicSetup({ config, setConfig, hideCircuit = false }: { config: LogicConfig; setConfig: (c: LogicConfig) => void; /** Labs that pick the circuit themselves (technology mapping) show the rest of this column. */ hideCircuit?: boolean }) {
  const circuit = getCircuit(config.circuit);
  const names = circuit.netlist.inputs;
  const n = names.length;
  const vec = config.start & ((1 << n) - 1);
  return (
    <div>
      {!hideCircuit && (
        <label>
          <span>Circuit <Help topic={circuit.title}>{circuit.summary}</Help></span>
          <select className="k-picker" value={circuit.id} onChange={(e) => setConfig({ ...config, circuit: e.target.value, start: 0, stuckNet: "none" })}>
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
        <select className="k-picker" value={config.order} onChange={(e) => setConfig({ ...config, order: e.target.value as SweepOrder })}>
          <option value="gray">Gray code (one input flips per step)</option>
          <option value="binary">Binary count</option>
        </select>
      </label>
      <p className="lg-ctl-label" id="lg-start">Starting inputs</p>
      <div className="ws-actions" role="group" aria-labelledby="lg-start">
        {names.map((name, k) => {
          const v = (vec >> (n - 1 - k)) & 1;
          return (
            <button key={name} type="button" className={`lg-toggle lg-v${v}`} aria-pressed={v === 1} aria-label={`${name}, currently ${v}. Toggle`} onClick={() => setConfig({ ...config, start: vec ^ (1 << (n - 1 - k)) })}>
              {name} <b>{v}</b>
            </button>
          );
        })}
      </div>
      <label>
        <span>Inject fault on <Help topic="stuck-at faults">A stuck-at fault holds one wire at a fixed value. Compare the outputs with the expected column in the truth table to find it.</Help></span>
        <select className="k-picker" value={config.stuckNet} onChange={(e) => setConfig({ ...config, stuckNet: e.target.value })}>
          <option value="none">No fault</option>
          {faultableNets(circuit.netlist).map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </label>
      <label>
        Stuck at
        <select className="k-picker" value={config.stuckValue ? 1 : 0} onChange={(e) => setConfig({ ...config, stuckValue: Number(e.target.value) })} disabled={config.stuckNet === "none"}>
          <option value={0}>0</option>
          <option value={1}>1</option>
        </select>
      </label>
      <Legend />
    </div>
  );
}

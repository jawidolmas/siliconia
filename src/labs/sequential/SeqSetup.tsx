import { Help } from "../../ui-kit/Help";
import { ELEMENTS, getElement } from "./elements";
import { CLOCK_HALVES, defaultConfig, encodeStim, type SeqConfig } from "./engine";
import "../logic/logic.css";
import "./sequential.css";

const GROUPS = [...new Set(ELEMENTS.map((e) => e.group))];

/** The left column of the latches lab: element, clock and example waves. The waves themselves are drawn in the dock. */
export function SeqSetup({ config, setConfig }: { config: SeqConfig; setConfig: (c: SeqConfig) => void }) {
  const el = getElement(config.element);
  return (
    <div>
      <label>
        <span>Element <Help topic={el.title}>{el.summary}</Help></span>
        <select className="k-picker" value={el.id} onChange={(e) => setConfig(defaultConfig(e.target.value))}>
          {GROUPS.map((g) => (
            <optgroup key={g} label={g}>
              {ELEMENTS.filter((x) => x.group === g).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      {el.clocked && (
        <label>
          Clock half-period
          <select className="k-picker" value={config.clockHalf} onChange={(e) => setConfig({ ...config, clockHalf: Number(e.target.value) })}>
            {CLOCK_HALVES.map((h) => <option key={h} value={h}>{h} {h === 1 ? "tick" : "ticks"} high, {h} low</option>)}
          </select>
        </label>
      )}
      <p className="lg-ctl-label" id="sq-try">Examples</p>
      <div className="ws-actions" role="group" aria-labelledby="sq-try">
        {el.scenarios.map((s) => (
          <button key={s.name} type="button" className="sq-chip" onClick={() => setConfig({ ...config, stim: encodeStim(s.stim) })}>{s.name}</button>
        ))}
      </div>
      <p className="lg-legend">
        <span className="lg-key lg-key1">1 (HIGH) = thick orange wire</span>
        <span className="lg-key lg-key0">0 (OFF) = thin black wire</span>
        <span className="lg-key lg-keyx">? = dashed grey wire, the loop is racing</span>
        <span className="lg-note">Unit-delay gate model: every gate takes one step to react, and the wave follows that order. Real gate delays differ, and setup and hold times are not modelled, so change inputs away from clock edges.</span>
      </p>
    </div>
  );
}

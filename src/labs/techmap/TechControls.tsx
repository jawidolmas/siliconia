import { CIRCUITS } from "../logic/circuits";
import type { LogicConfig } from "../logic/engine";
import { LogicControls } from "../logic/LogicControls";
import { TECHS } from "../logic/techmap";
import "./techmap.css";
import { splitId } from "./engine";

export function TechControls({ config, setConfig }: { config: LogicConfig; setConfig: (c: LogicConfig) => void }) {
  const { base, tech } = splitId(config.circuit);
  const baseCircuit = CIRCUITS.find((c) => c.id === base);
  const t = TECHS.find((x) => x.id === tech);
  const pick = (b: string, te: string) => setConfig({ ...config, circuit: `${b}@${te}`, stuckNet: "none" });

  return (
    <div className="lg-controls">
      <div className="config-row">
        <label>
          Function
          <select value={base} onChange={(e) => pick(e.target.value, tech)}>
            {CIRCUITS.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
        </label>
        <div className="tm-techs" role="radiogroup" aria-label="Technology">
          {TECHS.map((x) => (
            <button key={x.id} type="button" role="radio" aria-checked={x.id === tech} className={`sq-chip${x.id === tech ? " tm-on" : ""}`} onClick={() => pick(base, x.id)}>
              {x.short}
            </button>
          ))}
        </div>
      </div>
      {baseCircuit && <p className="lg-about">{baseCircuit.summary}</p>}
      {t && <p className="lg-about tm-how"><strong>{t.title}.</strong> {t.blurb}</p>}
      <LogicControls config={config} setConfig={setConfig} hidePicker />
    </div>
  );
}

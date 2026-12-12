import { Help } from "../../ui-kit/Help";
import { CIRCUITS } from "../logic/circuits";
import type { LogicConfig } from "../logic/engine";
import { LogicSetup } from "../logic/LogicSetup";
import { TECHS } from "../logic/techmap";
import { splitId } from "./engine";
import "../logic/logic.css";
import "./techmap.css";

const GROUPS = [...new Set(CIRCUITS.map((c) => c.group))];

/** The left column of the technology mapping lab: function and target, then the logic lab's sweep and fault. */
export function TechSetup({ config, setConfig }: { config: LogicConfig; setConfig: (c: LogicConfig) => void }) {
  const { base, tech } = splitId(config.circuit);
  const fn = CIRCUITS.find((c) => c.id === base) ?? CIRCUITS[0];
  const t = TECHS.find((x) => x.id === tech) ?? TECHS[0];
  const pick = (b: string, te: string) => setConfig({ ...config, circuit: `${b}@${te}`, stuckNet: "none" });
  return (
    <div>
      <label>
        <span>Function <Help topic={fn.title}>{fn.summary}</Help></span>
        <select className="k-picker" value={fn.id} onChange={(e) => pick(e.target.value, tech)}>
          {GROUPS.map((g) => (
            <optgroup key={g} label={g}>
              {CIRCUITS.filter((c) => c.group === g).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      <p className="lg-ctl-label" id="tm-target">Target technology <Help topic={t.title}>{t.blurb}</Help></p>
      <div className="tm-techs" role="radiogroup" aria-labelledby="tm-target">
        {TECHS.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={x.id === tech} className={`sq-chip${x.id === tech ? " tm-on" : ""}`} onClick={() => pick(fn.id, x.id)}>
            {x.short}
          </button>
        ))}
      </div>
      <LogicSetup config={config} setConfig={setConfig} hideCircuit />
    </div>
  );
}

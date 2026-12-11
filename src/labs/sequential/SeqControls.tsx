import { ELEMENTS, getElement } from "./elements";
import { CLOCK_HALVES, decodeStim, defaultConfig, encodeStim, SEQ_TICKS, type SeqConfig } from "./engine";
import "../logic/logic.css";
import "./sequential.css";

const GROUPS = [...new Set(ELEMENTS.map((e) => e.group))];

export function SeqControls({ config, setConfig }: { config: SeqConfig; setConfig: (c: SeqConfig) => void }) {
  const el = getElement(config.element);
  const waves = decodeStim(el.data, config.stim);
  const toggle = (name: string, t: number) => {
    const w = waves[name] ?? "".padEnd(SEQ_TICKS, "0");
    const next = w.slice(0, t) + (w[t] === "1" ? "0" : "1") + w.slice(t + 1);
    setConfig({ ...config, stim: encodeStim({ ...waves, [name]: next }) });
  };

  return (
    <div className="sq-controls">
      <div className="config-row">
        <label>
          Element
          <select value={el.id} onChange={(e) => setConfig(defaultConfig(e.target.value))}>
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
            <select value={config.clockHalf} onChange={(e) => setConfig({ ...config, clockHalf: Number(e.target.value) })}>
              {CLOCK_HALVES.map((h) => <option key={h} value={h}>{h} {h === 1 ? "tick" : "ticks"} high, {h} low</option>)}
            </select>
          </label>
        )}
      </div>
      <p className="lg-about">{el.summary}</p>
      <div className="sq-chips" role="group" aria-label="Example scenarios">
        <span className="lg-ctl-label">Try:</span>
        {el.scenarios.map((s) => (
          <button key={s.name} type="button" className="sq-chip" onClick={() => setConfig({ ...config, stim: encodeStim(s.stim) })}>{s.name}</button>
        ))}
      </div>
      {el.data.map((name) => (
        <div className="sq-wave" key={name} role="group" aria-label={`${name} wave, one cell per tick`}>
          <span className="sq-wave-name">{name}</span>
          <div className="sq-cells">
            {Array.from({ length: SEQ_TICKS }, (_, t) => {
              const v = waves[name]?.[t] === "1" ? 1 : 0;
              return (
                <button key={t} type="button" className={`sq-cell lg-v${v}`} aria-pressed={v === 1} aria-label={`${name} at tick ${t}: ${v}. Toggle`} onClick={() => toggle(name, t)}>{v}</button>
              );
            })}
          </div>
        </div>
      ))}
      <p className="lg-hint">Click cells to draw each input wave, then press Play or Step. Change data away from clock edges: setup and hold times are not modelled.</p>
    </div>
  );
}

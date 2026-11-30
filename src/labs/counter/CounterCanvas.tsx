import type { CounterState } from "./engine";

/** Renders ONLY from engine state. No local simulation logic here. */
export function CounterCanvas({ state }: { state: CounterState }) {
  const bits = [3, 2, 1, 0];
  return (
    <svg viewBox="0 0 480 200" role="img" aria-label={`4-bit counter, value ${state.count}`} className="canvas-svg">
      <line x1="20" y1="30" x2="460" y2="30" className={state.enabled ? "wire wire-on" : "wire"} />
      <text x="20" y="20" className="svg-label">enable = {state.enabled ? 1 : 0}</text>
      {bits.map((b, i) => {
        const on = ((state.count >> b) & 1) === 1;
        const x = 30 + i * 108;
        return (
          <g key={b}>
            <rect x={x} y="70" width="88" height="88" rx="4" className={on ? "ff ff-on" : "ff"} />
            <text x={x + 44} y="123" textAnchor="middle" className="ff-value">{on ? 1 : 0}</text>
            <text x={x + 44} y="178" textAnchor="middle" className="svg-label">Q{b}</text>
          </g>
        );
      })}
    </svg>
  );
}

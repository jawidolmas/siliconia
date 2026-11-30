import type { Runner } from "../engine/runner";
import type { BaseState } from "../engine/types";
import { useRunner } from "../engine/useRunner";

export function ControlBar<S extends BaseState, C>({ runner }: { runner: Runner<S, C> }) {
  const s = useRunner(runner);
  return (
    <div className="controls" role="toolbar" aria-label="Simulation controls">
      <button onClick={() => runner.reset()}>Restart</button>
      <button onClick={() => runner.back()} disabled={!s.canBack}>Step back</button>
      {s.running ? (
        <button onClick={() => runner.pause()}>Pause</button>
      ) : (
        <button className="primary" onClick={() => runner.play()} disabled={!s.canStep}>Play</button>
      )}
      <button onClick={() => runner.step()} disabled={!s.canStep || s.running}>Step</button>
      <label className="speed">
        Speed
        <input
          type="range" min={50} max={1000} step={50} value={1050 - s.speedMs}
          onChange={(e) => runner.setSpeed(1050 - Number(e.target.value))}
          aria-label="Simulation speed"
        />
      </label>
      <span className="cycle">Cycle {s.frame.state.cycle}</span>
    </div>
  );
}

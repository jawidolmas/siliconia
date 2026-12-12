import { useEffect, useState } from "react";
import { Button } from "../../ui-kit/Button";
import { Help } from "../../ui-kit/Help";
import { GOALS, type BuilderState } from "./engine";
import { addPart, EMPTY, KINDS, normalise, partName, replacements, replacePart, SHAPES, type Board, type Kind } from "./model";
import { PartSymbol } from "./shapes";
import { boardPoint, removeSelected, setSelection, useSelection } from "./selection";
import "../logic/logic.css";
import "./builder.css";

/** The left column of the circuit builder: goal, parts palette, the selected part, and board options. The board itself is the canvas. */
export function BuilderSetup({ config, setConfig, state }: { config: Board; setConfig: (c: Board) => void; state: BuilderState }) {
  const board = normalise(config);
  const sel = useSelection();
  const [placing, setPlacing] = useState<{ kind: Kind; x: number; y: number } | null>(null);
  const goal = GOALS.find((g) => g.id === board.goal);
  const picked = sel && "part" in sel ? board.parts.find((p) => p.id === sel.part) : undefined;
  const options = picked ? replacements(picked.kind) : [];

  const drop = (kind: Kind, cx: number, cy: number) => {
    const at = boardPoint(cx, cy);
    if (!at) return;
    const { w, h } = SHAPES[kind];
    // Keep the whole part on the drawn board, so dropping near an edge never changes the view.
    setConfig(addPart(board, kind, Math.max(0, Math.min(at.x - w / 2, at.w - w)), Math.max(0, Math.min(at.y - h / 2, at.h - h - 16))));
  };

  // Dragging from the palette: follow the pointer anywhere on the page, drop on the board.
  useEffect(() => {
    if (!placing) return;
    const move = (e: PointerEvent) => setPlacing({ kind: placing.kind, x: e.clientX, y: e.clientY });
    const up = (e: PointerEvent) => { drop(placing.kind, e.clientX, e.clientY); setPlacing(null); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  });

  return (
    <div>
      <label>
        <span>Goal <Help topic="Goals">Pick a goal and the simulator checks your board on every input row. Switches are named A, B, C and lamps Y1, Y2 in the order you place them. Free build has no check.</Help></span>
        <select className="k-picker" value={board.goal} onChange={(e) => setConfig({ ...board, goal: e.target.value })}>
          <option value="free">Free build</option>
          {GOALS.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
        </select>
      </label>
      {goal && <p className="lg-hint">{goal.text}</p>}
      {goal && <p className="bd-verdict" role="status">{state.verdict === "Correct on every row" ? "✓ " : "✕ "}{state.verdict}</p>}

      <p className="lg-ctl-label" id="bd-parts">Parts <Help topic="Circuit builder">Drag a part onto the board, or focus it and press Enter. Drag from pin to pin to wire, or click both pins. One wire per input pin. Click a switch to flip it. Drag a part to move it. The Delete key removes the selection and Escape cancels. A hollow circle means inversion, a square marks an open pin and a solid dot marks a wire branch.</Help></p>
      <div className="bd-palette" role="group" aria-labelledby="bd-parts">
        {KINDS.map((k) => {
          const s = SHAPES[k];
          return (
            <button key={k} type="button" onPointerDown={(e) => { e.preventDefault(); (e.target as Element).releasePointerCapture(e.pointerId); setPlacing({ kind: k, x: e.clientX, y: e.clientY }); }}
              onClick={(e) => { if (e.detail === 0) setConfig(addPart(board, k, 80 + (board.parts.length % 6) * 120, 60 + (board.parts.length % 4) * 100)); }}>
              <svg viewBox={`-4 -4 ${s.w + 8} ${s.h + 8}`} aria-hidden="true"><PartSymbol kind={k} value={null} /></svg>
              <span>{s.name}</span>
            </button>
          );
        })}
      </div>

      <p className="lg-ctl-label" id="bd-selection">Selection</p>
      <div className="bd-replace" role="group" aria-labelledby="bd-selection" aria-live="polite">
        {!sel ? "Select a part or a wire on the board." : !picked ? "A wire is selected." : options.length === 0 ? `${partName(board, picked)} cannot be replaced: no other part has the same pins.` : (
          <>
            Replace {partName(board, picked)} with
            {options.map((k) => <button key={k} type="button" className="sq-chip" onClick={() => setConfig(replacePart(board, picked.id, k))}>{SHAPES[k].name}</button>)}
          </>
        )}
      </div>
      <div className="ws-actions">
        <Button onClick={() => { setConfig(removeSelected(board, sel)); setSelection(null); }} disabled={!sel}>Delete selected</Button>
        <Button onClick={() => { setConfig({ ...EMPTY, goal: board.goal }); setSelection(null); }} disabled={!board.parts.length}>Clear board</Button>
      </div>
      <label className="ws-check">
        <input type="checkbox" checked={!!board.trace} onChange={(e) => setConfig({ ...board, trace: e.target.checked })} /> Trace gate by gate
      </label>
      <p className="lg-legend">
        <span className="lg-key lg-key1">1 (HIGH) = thick orange wire</span>
        <span className="lg-key lg-key0">0 (OFF) = thin black wire</span>
        <span className="lg-key bd-keyx">? = dashed grey wire, open pin or loop</span>
        <span className="lg-note">Functional, zero-delay model. With tracing on, each step moves signals one gate. With it off, each step shows the next input row.</span>
      </p>
      {placing && <div className="bd-ghost" style={{ left: placing.x, top: placing.y }}>{SHAPES[placing.kind].name}</div>}
    </div>
  );
}

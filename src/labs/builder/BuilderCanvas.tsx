import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import type { SimEvent } from "../../engine/types";
import { key, GOALS, type BuilderState } from "./engine";
import { addPart, BOARD_H, BOARD_W, connect, disconnect, EMPTY, KINDS, movePart, normalise, partName, removePart, replacePart, replacements, SHAPES, toggle, type Board, type Kind, type Part, type Pin } from "./model";
import { PartSymbol } from "./shapes";
import "../logic/logic.css";
import "./builder.css";

interface End { id: number; i: number; out: boolean }
type Sel = { part: number } | { wire: End } | null;
interface Point { x: number; y: number }

interface Box { x: number; y: number; w: number; h: number }

/** True when any straight run of the route passes through a part. */
const blocked = (d: string, boxes: Box[]) => corners(d).slice(1).some((q, i, rest) => {
  const p = i ? rest[i - 1]! : corners(d)[0]!;
  return boxes.some((r) => Math.max(p.x, q.x) > r.x + 1 && Math.min(p.x, q.x) < r.x + r.w - 1 && Math.max(p.y, q.y) > r.y + 1 && Math.min(p.y, q.y) < r.y + r.h - 1);
});

/** Right-angle route, as on a schematic. Select pins are entered from below. */
function route(a: Point, b: Pin, boxes: Box[]): string {
  if (b.bottom) return `M${a.x},${a.y} H${a.x + 14} V${b.y + 22} H${b.x} V${b.y}`;
  if (b.x >= a.x + 20) {
    // Prefer a turn halfway; move it next to either end if that would cross a part.
    const paths = [Math.round((a.x + b.x) / 2), a.x + 14, b.x - 14].map((x) => `M${a.x},${a.y} H${x} V${b.y} H${b.x}`);
    return paths.find((d) => !blocked(d, boxes)) ?? paths[0]!;
  }
  return `M${a.x},${a.y} H${a.x + 14} V${Math.round((a.y + b.y) / 2)} H${b.x - 14} V${b.y} H${b.x}`;
}

/** The corner points of a route made only of H and V moves. */
function corners(d: string): Point[] {
  const out: Point[] = [];
  for (const [, op, a, b] of d.matchAll(/([MHV])([-\d.]+)(?:,([-\d.]+))?/g)) {
    const last = out[out.length - 1];
    out.push(op === "M" ? { x: +a!, y: +b! } : op === "H" ? { x: +a!, y: last!.y } : { x: last!.x, y: +a! });
  }
  return out;
}

/** Where two wires from one source split. A solid dot there shows they are joined, as on a schematic. */
function branch(p: Point[], q: Point[]): Point | null {
  let at = p[0]!;
  for (let i = 1, j = 1; i < p.length && j < q.length; ) {
    const a = { x: p[i]!.x - at.x, y: p[i]!.y - at.y };
    const b = { x: q[j]!.x - at.x, y: q[j]!.y - at.y };
    const la = Math.abs(a.x + a.y), lb = Math.abs(b.x + b.y);
    if (!la) { i++; continue; }
    if (!lb) { j++; continue; }
    if (Math.sign(a.x) !== Math.sign(b.x) || Math.sign(a.y) !== Math.sign(b.y)) break;
    const n = Math.min(la, lb);
    at = { x: at.x + Math.sign(a.x) * n, y: at.y + Math.sign(a.y) * n };
    if (la === n) i++;
    if (lb === n) j++;
  }
  return at === p[0] ? null : at;
}

export function BuilderCanvas({ state, events, config, setConfig }: { state: BuilderState; events: SimEvent[]; config?: Board; setConfig?: (c: Board) => void }) {
  const board = normalise(config ?? state.board);
  const save = (b: Board) => setConfig?.(b);
  const svg = useRef<SVGSVGElement>(null);
  const [placing, setPlacing] = useState<{ kind: Kind; x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<{ id: number; dx: number; dy: number; x: number; y: number; moved: boolean } | null>(null);
  const [wiring, setWiring] = useState<{ from: End; at: Point } | null>(null);
  const [sel, setSel] = useState<Sel>(null);

  const toBoard = (cx: number, cy: number): Point => {
    const m = svg.current!.getScreenCTM()!.inverse();
    return new DOMPoint(cx, cy).matrixTransform(m);
  };
  const shown = drag?.moved ? movePart(board, drag.id, drag.x, drag.y) : board;
  const pinAt = (end: End): Pin => {
    const p = shown.parts.find((q) => q.id === end.id)!;
    const pin = (end.out ? SHAPES[p.kind].outputs : SHAPES[p.kind].inputs)[end.i]!;
    return { ...pin, x: p.x + pin.x, y: p.y + pin.y };
  };
  const boxes = shown.parts.map((p) => ({ x: p.x, y: p.y, w: SHAPES[p.kind].w, h: SHAPES[p.kind].h }));
  const ends = (p: Part): End[] => [...SHAPES[p.kind].inputs.map((_, i) => ({ id: p.id, i, out: false })), ...SHAPES[p.kind].outputs.map((_, i) => ({ id: p.id, i, out: true }))];
  const nearest = (at: Point) => board.parts.flatMap(ends).find((e) => Math.hypot(pinAt(e).x - at.x, pinAt(e).y - at.y) <= 9);

  const drop = (kind: Kind, cx: number, cy: number) => {
    const r = svg.current!.getBoundingClientRect();
    if (cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) return;
    const at = toBoard(cx, cy);
    save(addPart(board, kind, at.x - SHAPES[kind].w / 2, at.y - SHAPES[kind].h / 2));
  };

  // Dragging from the palette: follow the pointer anywhere on the page.
  useEffect(() => {
    if (!placing) return;
    const move = (e: PointerEvent) => setPlacing({ kind: placing.kind, x: e.clientX, y: e.clientY });
    const up = (e: PointerEvent) => { drop(placing.kind, e.clientX, e.clientY); setPlacing(null); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  });

  const remove = () => {
    if (!sel) return;
    save("part" in sel ? removePart(board, sel.part) : disconnect(board, sel.wire.id, sel.wire.i));
    setSel(null);
  };

  const picked = sel && "part" in sel ? board.parts.find((p) => p.id === sel.part) : undefined;
  const options = picked ? replacements(picked.kind) : [];

  const finishWire = (from: End, to: End) => {
    if (from.out === to.out) return;
    const [a, b] = from.out ? [from, to] : [to, from];
    save(connect(board, { a: a.id, out: a.i, b: b.id, pin: b.i }));
  };

  const down = (e: RPointerEvent) => {
    const at = toBoard(e.clientX, e.clientY);
    const end = nearest(at);
    svg.current!.focus();
    if (end) {
      if (wiring) { finishWire(wiring.from, end); setWiring(null); } else setWiring({ from: end, at });
      return;
    }
    setWiring(null);
    const id = Number((e.target as Element).closest("[data-part]")?.getAttribute("data-part"));
    const p = board.parts.find((q) => q.id === id);
    if (p) {
      setSel({ part: id });
      setDrag({ id, dx: at.x - p.x, dy: at.y - p.y, x: p.x, y: p.y, moved: false });
      svg.current!.setPointerCapture(e.pointerId);
    } else if (!(e.target as Element).closest(".bd-hit")) setSel(null);
  };
  const move = (e: RPointerEvent) => {
    const at = toBoard(e.clientX, e.clientY);
    if (wiring) setWiring({ ...wiring, at });
    if (drag) {
      const x = at.x - drag.dx, y = at.y - drag.dy;
      const p = board.parts.find((q) => q.id === drag.id)!;
      setDrag({ ...drag, x, y, moved: drag.moved || Math.hypot(x - p.x, y - p.y) > 4 });
    }
  };
  const up = (e: RPointerEvent) => {
    if (drag) {
      save(drag.moved ? movePart(board, drag.id, drag.x, drag.y) : toggle(board, drag.id));
      setDrag(null);
      return;
    }
    // Drag-to-wire. Releasing on the starting pin keeps the wire open for a second click.
    const end = wiring && nearest(toBoard(e.clientX, e.clientY));
    if (wiring && end && (end.id !== wiring.from.id || end.out !== wiring.from.out || end.i !== wiring.from.i)) { finishWire(wiring.from, end); setWiring(null); }
  };

  const goal = GOALS.find((g) => g.id === board.goal);
  const value = (id: number, out = 0) => state.nets[key(id, out)] ?? null;
  const live = (v: number | null) => (v === null ? "x" : v ? "hi" : "lo");
  const lamps = shown.parts.filter((p) => p.kind === "OUT");

  return (
    <div className="bd">
      <div className="bd-bar">
        <label>Goal <select value={board.goal} onChange={(e) => save({ ...board, goal: e.target.value })}>
          <option value="free">Free build</option>
          {GOALS.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
        </select></label>
        <button onClick={remove} disabled={!sel}>Delete selected</button>
        <button onClick={() => { save({ ...EMPTY, goal: board.goal }); setSel(null); }} disabled={!board.parts.length}>Clear board</button>
        <label><input type="checkbox" checked={!!board.trace} onChange={(e) => save({ ...board, trace: e.target.checked })} /> Trace gate by gate</label>
        <strong>{state.verdict}</strong>
      </div>
      <p className="bd-help">{goal ? `${goal.text} ` : ""}Drag parts onto the board. Drag pin to pin to wire. Click a switch to flip it. Delete key removes the selection.</p>
      <div className="bd-replace" aria-live="polite">
        {!picked ? "Select a gate to replace it." : options.length === 0 ? `${partName(board, picked)} cannot be replaced: no other part has the same pins.` : (
          <>
            Replace {partName(board, picked)} with
            {options.map((k) => <button key={k} onClick={() => save(replacePart(board, picked.id, k))}>{SHAPES[k].name}</button>)}
          </>
        )}
      </div>
      {board.trace && <p className="bd-trace" aria-live="polite"><strong>Step {state.cycle}.</strong> {events.length ? events.map((e) => e.detail).join("; ") : "Switches drive their wires. Press Step to move the signal one gate."}</p>}
      <div className="bd-main">
        <div className="bd-palette" aria-label="Parts">
          {KINDS.map((k) => {
            const s = SHAPES[k];
            return (
              <button key={k} onPointerDown={(e) => { e.preventDefault(); (e.target as Element).releasePointerCapture(e.pointerId); setPlacing({ kind: k, x: e.clientX, y: e.clientY }); }}
                onClick={(e) => { if (e.detail === 0) save(addPart(board, k, 80 + (board.parts.length % 6) * 120, 60 + (board.parts.length % 4) * 100)); }}>
                <svg viewBox={`-4 -4 ${s.w + 8} ${s.h + 8}`} aria-hidden="true"><PartSymbol kind={k} value={null} /></svg>
                <span>{s.name}</span>
              </button>
            );
          })}
        </div>
        <svg ref={svg} className={wiring ? "bd-board wiring" : "bd-board"} viewBox={`0 0 ${BOARD_W} ${BOARD_H}`} tabIndex={0} role="application" aria-label="Circuit board"
          onPointerDown={down} onPointerMove={move} onPointerUp={up}
          onKeyDown={(e) => { if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); remove(); } if (e.key === "Escape") { setWiring(null); setSel(null); } }}>
          <defs><pattern id="bd-grid" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" className="bd-dot" /></pattern></defs>
          <rect width={BOARD_W} height={BOARD_H} fill="url(#bd-grid)" />
          {shown.wires.map((w) => {
            const d = route(pinAt({ id: w.a, i: w.out, out: true }), pinAt({ id: w.b, i: w.pin, out: false }), boxes);
            const on = sel && "wire" in sel && sel.wire.id === w.b && sel.wire.i === w.pin;
            return (
              <g key={`${w.b}.${w.pin}`} onPointerDown={() => setSel({ wire: { id: w.b, i: w.pin, out: false } })}>
                <path d={d} className={`bd-wire ${live(value(w.a, w.out))}${on ? " sel" : ""}`} />
                <path d={d} className="bd-hit" />
              </g>
            );
          })}
          {shown.wires.flatMap((w, i) => shown.wires.slice(i + 1).filter((q) => q.a === w.a && q.out === w.out).map((q) => {
            const pts = (x: typeof w) => corners(route(pinAt({ id: x.a, i: x.out, out: true }), pinAt({ id: x.b, i: x.pin, out: false }), boxes));
            const at = branch(pts(w), pts(q));
            return at && <circle key={`${w.b}.${w.pin}-${q.b}.${q.pin}`} cx={at.x} cy={at.y} r={4} className={`bd-joint ${live(value(w.a, w.out))}`} />;
          }))}
          {wiring && <path d={`M${pinAt(wiring.from).x},${pinAt(wiring.from).y} L${wiring.at.x},${wiring.at.y}`} className="bd-wire pending" />}
          {shown.parts.map((p) => {
            const s = SHAPES[p.kind];
            const v = p.kind === "OUT" ? (state.lamps[lamps.indexOf(p)] ?? null) : p.kind === "IN" ? value(p.id) : value(p.id, 0);
            const named = p.kind === "IN" || p.kind === "OUT";
            return (
              <g key={p.id} data-part={p.id} transform={`translate(${p.x},${p.y})`} className={`bd-part${sel && "part" in sel && sel.part === p.id ? " sel" : ""}${state.fresh.includes(p.id) ? " fresh" : ""}`}>
                <rect x={-4} y={-4} width={s.w + 8} height={s.h + 8} className="bd-frame" />
                <PartSymbol kind={p.kind} value={v} />
                <text x={s.w / 2} y={named ? -8 : s.h + 14} textAnchor="middle" className="bd-name">{partName(shown, p)}</text>
                {!named && s.outputs.length === 1 && <text x={s.w - 2} y={s.outputs[0]!.y - 6} textAnchor="end" className="bd-bit">{value(p.id) ?? "?"}</text>}
              </g>
            );
          })}
          {/* Pins are square and only drawn while open, so they never look like an inversion bubble. */}
          {shown.parts.flatMap(ends).map((e) => {
            const pin = pinAt(e);
            const used = shown.wires.some((w) => (e.out ? w.a === e.id && w.out === e.i : w.b === e.id && w.pin === e.i));
            return <rect key={`${e.id}.${e.out}.${e.i}`} x={pin.x - 4} y={pin.y - 4} width={8} height={8} className={used ? "bd-pin used" : "bd-pin"} />;
          })}
        </svg>
      </div>
      {state.names.in.length > 0 && state.names.out.length > 0 && (
        <table className="bd-table">
          <thead><tr>{[...state.names.in, ...state.names.out].map((n) => <th key={n}>{n}</th>)}</tr></thead>
          <tbody>
            {state.table.map((row, r) => {
              const bits = r.toString(2).padStart(state.names.in.length, "0");
              return (
                <tr key={r} className={bits === state.inputs.join("") ? "now" : undefined}>
                  {[...bits].map((b, i) => <td key={`i${i}`}>{b}</td>)}
                  {row.map((v, i) => <td key={`o${i}`} className="out">{v ?? "?"}</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {placing && <div className="bd-ghost" style={{ left: placing.x, top: placing.y }}>{SHAPES[placing.kind].name}</div>}
    </div>
  );
}

import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { key, type BuilderState } from "./engine";
import { connect, movePart, normalise, partName, SHAPES, toggle, type Board, type Part, type Pin } from "./model";
import { removeSelected, setSelection, useSelection, type End } from "./selection";
import { PartSymbol } from "./shapes";
import "../logic/logic.css";
import "./builder.css";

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

/** Screen pixels per board unit when the board has room. Parts stay this big however large the canvas is. */
const SCALE = 1.5;
/** Seconds of delay per gate level before a pulse starts, so the signal is seen to cross the gates in order. Illustrative: no gate delays are modelled. */
const WAVE_STEP = 0.2;
/** Room kept past the last part, for its name and a pin to wire to. */
const MARGIN = { x: 24, y: 30 };

/** The board only: parts, wires and pins. Goal, parts palette and options are in the setup column, the truth table in the dock. */
export function BuilderCanvas({ state, config, setConfig }: { state: BuilderState; config?: Board; setConfig?: (c: Board) => void }) {
  const board = normalise(config ?? state.board);
  const save = (b: Board) => setConfig?.(b);
  const svg = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<{ id: number; dx: number; dy: number; x: number; y: number; moved: boolean } | null>(null);
  const [wiring, setWiring] = useState<{ from: End; at: Point } | null>(null);
  const sel = useSelection();
  useEffect(() => () => setSelection(null), []);

  // The board fills the whole canvas. Its size follows the canvas, and grows only when the parts need more room (then everything scales down to fit).
  const [room, setRoom] = useState({ w: 760, h: 500 });
  useEffect(() => {
    const el = svg.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(([e]) => { if (e && e.contentRect.width > 0 && e.contentRect.height > 0) setRoom({ w: e.contentRect.width / SCALE, h: e.contentRect.height / SCALE }); });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const view = board.parts.reduce((v, p) => ({ w: Math.max(v.w, p.x + SHAPES[p.kind].w + MARGIN.x), h: Math.max(v.h, p.y + SHAPES[p.kind].h + MARGIN.y) }), room);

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

  const remove = () => {
    if (!sel) return;
    save(removeSelected(board, sel));
    setSelection(null);
  };

  const finishWire = (from: End, to: End) => {
    if (from.out === to.out) return;
    const [a, b] = from.out ? [from, to] : [to, from];
    save(connect(board, { a: a.id, out: a.i, b: b.id, pin: b.i }));
  };

  const down = (e: RPointerEvent) => {
    const at = toBoard(e.clientX, e.clientY);
    const end = nearest(at);
    svg.current!.focus();
    // A press on a pin, part or wire belongs to the board. Only the empty background pans the canvas.
    const part = (e.target as Element).closest("[data-part]");
    if (end || part || (e.target as Element).closest(".bd-hit")) e.stopPropagation();
    if (end) {
      if (wiring) { finishWire(wiring.from, end); setWiring(null); } else setWiring({ from: end, at });
      return;
    }
    setWiring(null);
    const id = Number(part?.getAttribute("data-part"));
    const p = board.parts.find((q) => q.id === id);
    if (p) {
      setSelection({ part: id });
      setDrag({ id, dx: at.x - p.x, dy: at.y - p.y, x: p.x, y: p.y, moved: false });
      svg.current!.setPointerCapture(e.pointerId);
    } else if (!(e.target as Element).closest(".bd-hit")) setSelection(null);
  };
  const move = (e: RPointerEvent) => {
    const at = toBoard(e.clientX, e.clientY);
    if (wiring) setWiring({ ...wiring, at });
    if (drag) {
      const p = board.parts.find((q) => q.id === drag.id)!;
      // A dragged part stays on the drawn board. The board resizes only once it is dropped.
      const x = Math.max(0, Math.min(at.x - drag.dx, view.w - SHAPES[p.kind].w)), y = Math.max(0, Math.min(at.y - drag.dy, view.h - SHAPES[p.kind].h - 16));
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

  // Flow: a pulse runs along every wire whose net just changed, and the part that drives it flashes. Both come from the engine.
  const changed = new Set(state.changed);
  const moved = new Set(state.changed.map((k) => Number(k.split(":")[0])));
  const delay = (id: number) => `${(state.levels[id] ?? 0) * WAVE_STEP}s`;
  const value = (id: number, out = 0) => state.nets[key(id, out)] ?? null;
  const live = (v: number | null) => (v === null ? "x" : v ? "hi" : "lo");
  const lamps = shown.parts.filter((p) => p.kind === "OUT");

  return (
    <svg ref={svg} className={wiring ? "bd-board wiring" : "bd-board"} data-board="" viewBox={`0 0 ${view.w} ${view.h}`} preserveAspectRatio="xMinYMin meet" tabIndex={0} role="application" aria-label="Circuit board"
      onPointerDown={down} onPointerMove={move} onPointerUp={up}
      onKeyDown={(e) => { if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); remove(); } if (e.key === "Escape") { setWiring(null); setSelection(null); } }}>
      <defs><pattern id="bd-grid" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" className="bd-dot" /></pattern></defs>
      <rect width={view.w} height={view.h} className="bd-sheet" />
      <rect width={view.w} height={view.h} fill="url(#bd-grid)" />
      {shown.wires.map((w) => {
        const d = route(pinAt({ id: w.a, i: w.out, out: true }), pinAt({ id: w.b, i: w.pin, out: false }), boxes);
        const on = sel && "wire" in sel && sel.wire.id === w.b && sel.wire.i === w.pin;
        return (
          <g key={`${w.b}.${w.pin}`} onPointerDown={() => setSelection({ wire: { id: w.b, i: w.pin, out: false } })}>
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
      <g key={`wave-${state.cycle}`} aria-hidden="true" className="bd-wave">
        {shown.wires.filter((w) => changed.has(key(w.a, w.out)) && value(w.a, w.out) !== null).map((w) => (
          <path key={`${w.b}.${w.pin}`} d={route(pinAt({ id: w.a, i: w.out, out: true }), pinAt({ id: w.b, i: w.pin, out: false }), boxes)} pathLength={100} className={`lg-pulse lg-pulse-${value(w.a, w.out)}`} style={{ animationDelay: delay(w.a) }} />
        ))}
      </g>
      {wiring && <path d={`M${pinAt(wiring.from).x},${pinAt(wiring.from).y} L${wiring.at.x},${wiring.at.y}`} className="bd-wire pending" />}
      {shown.parts.map((p) => {
        const s = SHAPES[p.kind];
        const v = p.kind === "OUT" ? (state.lamps[lamps.indexOf(p)] ?? null) : p.kind === "IN" ? value(p.id) : value(p.id, 0);
        const named = p.kind === "IN" || p.kind === "OUT";
        return (
          <g key={moved.has(p.id) ? `${p.id}-${state.cycle}` : p.id} data-part={p.id} transform={`translate(${p.x},${p.y})`} style={moved.has(p.id) ? { animationDelay: delay(p.id) } : undefined}
             className={`bd-part${sel && "part" in sel && sel.part === p.id ? " sel" : ""}${state.fresh.includes(p.id) ? " fresh" : ""}${moved.has(p.id) ? " lg-changed" : ""}`}>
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
  );
}

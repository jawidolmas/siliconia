import { useMemo, type KeyboardEvent, type PointerEvent } from "react";
import { Badge, Button } from "../../ui-kit";
import type { DebugSession } from "../session";
import { NOTABLE, bucketMarks, depthAt, depthSteps, marks, neighbour, positionAt, sliderMove, type DepthPoint, type MarkKind } from "../timeline";

const SLOTS = 48;
const HEIGHT = 20;
const GLYPH: Record<MarkKind, string> = { fault: "✕", free: "▼", alloc: "▲", exit: "■", call: "•", return: "•" };

/** The outline of the stack depth over the run, as the points of a filled polygon in a 100 by HEIGHT box. */
export function depthShape(points: readonly DepthPoint[], from: number, to: number): string {
  const span = Math.max(1, to - from);
  const peak = Math.max(1, ...points.filter((p) => p.at <= to).map((p) => p.depth));
  const y = (d: number) => (HEIGHT - 1 - (d / peak) * (HEIGHT - 3)).toFixed(2);
  const x = (at: number) => (((at - from) / span) * 100).toFixed(2);
  let depth = depthAt(points, from);
  const out = [`0,${HEIGHT}`, `0,${y(depth)}`];
  for (const p of points) {
    if (p.at <= from || p.at >= to) continue;
    out.push(`${x(p.at)},${y(depth)}`, `${x(p.at)},${y(p.depth)}`);
    depth = p.depth;
  }
  out.push(`100,${y(depth)}`, `100,${HEIGHT}`);
  return out.join(" ");
}

/**
 * The whole run on one strip. Click or drag to any moment, or use the keys: the strip is a slider.
 * Markers and the stack shape are read from the recorded trace (derived); nothing here runs the program.
 */
export function TimelineStrip({ session }: { session: DebugSession }) {
  const { start, length } = session;
  const position = session.trace.position;
  const records = session.trace.records();
  const all = useMemo(() => marks(records, (pc) => session.lineAt(pc)), [session, records, length]);
  const depth = useMemo(() => depthSteps(records), [records, length]);
  const buckets = useMemo(() => bucketMarks(all.filter((m) => NOTABLE.has(m.kind)), start, length, SLOTS), [all, start, length]);
  if (length <= start) return null;

  const span = length - start;
  const pct = (at: number) => `${(((at - start) / span) * 100).toFixed(3)}%`;
  const prev = neighbour(all, position, -1), next = neighbour(all, position, 1);
  const go = (n: number) => { session.pause(); session.seek(n); };
  const at = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return positionAt(r.width > 0 ? (e.clientX - r.left) / r.width : 0, start, length);
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const move = sliderMove(e.key, e.shiftKey);
    if (!move) return;
    e.preventDefault();
    e.stopPropagation();
    session.pause();
    if (move === "instruction+") session.nextInstr();
    else if (move === "instruction-") session.prevInstr();
    else if (move === "line+") session.nextLine();
    else if (move === "line-") session.prevLine();
    else if (move === "start") session.seek(start);
    else if (move === "end") session.seek(length);
    else if (move === "event+") { if (next) session.seek(next.at); }
    else if (prev) session.seek(prev.at);
  };

  const n = position - start;
  return (
    <section className="dbg-time" aria-label="Timeline of the run">
      <div className="dbg-time-bar">
        <Button onClick={() => prev && go(prev.at)} disabled={!prev} title={prev ? prev.label : undefined}>◀ Previous event</Button>
        <Button onClick={() => next && go(next.at)} disabled={!next} title={next ? next.label : undefined}>Next event ▶</Button>
        <span className="dbg-time-read">Instruction {n} of {span}{session.line !== null ? `, line ${session.line}` : ""}, {depthAt(depth, position)} frame{depthAt(depth, position) === 1 ? "" : "s"}</span>
        <Badge title="The markers and the stack shape are read from the recorded trace. Nothing is measured.">Derived</Badge>
      </div>
      <div className="dbg-plot">
        <div
          className="dbg-track" role="slider" tabIndex={0} aria-label="Position in the run"
          aria-valuemin={start} aria-valuemax={length} aria-valuenow={position} aria-valuetext={`Instruction ${n} of ${span}`}
          onKeyDown={onKey}
          onPointerDown={(e) => { if (e.button !== 0) return; e.currentTarget.focus(); e.currentTarget.setPointerCapture?.(e.pointerId); go(at(e)); }}
          onPointerMove={(e) => { if (e.buttons & 1) { const to = at(e); if (to !== session.trace.position) go(to); } }}
        >
          <svg viewBox={`0 0 100 ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true"><polygon className="dbg-depth" points={depthShape(depth, start, length)} /></svg>
          <span className="dbg-head" style={{ left: pct(position) }} aria-hidden="true" />
        </div>
        <div className="dbg-marks">
          {buckets.map((b) => (
            <button
              key={b.lead.at + b.lead.kind} type="button" tabIndex={-1} className={`dbg-mk dbg-mk-${b.lead.kind}${b.row ? " dbg-mk-low" : ""}`} style={{ left: pct(b.lead.at) }}
              aria-label={`${b.lead.label}${b.lead.line !== null ? `, line ${b.lead.line}` : ""}${b.count > 1 ? `, and ${b.count - 1} more event${b.count === 2 ? "" : "s"} close by` : ""}`}
              title={b.lead.label}
              onClick={() => go(b.lead.at)}
            ><span aria-hidden="true">{GLYPH[b.lead.kind]}</span></button>
          ))}
        </div>
      </div>
      <p className="dbg-time-legend">▲ allocate ▼ free ✕ fault ■ exit. The grey-green shape is the number of stack frames: a tall peak is deep recursion. Keys on the strip: Left and Right one instruction, Shift one line, Page Up and Down the previous and next event, Home and End.</p>
    </section>
  );
}

import { useMemo, type KeyboardEvent } from "react";
import { Badge, Panel } from "../../ui-kit";
import type { Type } from "../cc/types";
import { BOX_W, HEAD, ROW, buildDiagram, describeTarget, fit, isBad, layoutDiagram, shortTarget, type PlacedRow } from "../diagram";
import type { Selection } from "../select";
import type { DebugSession } from "../session";
import { hotBytes, type Hover } from "../story";

export interface PointerPanelProps {
  session: DebugSession;
  picked: Selection | null;
  /** True for bytes the last move changed. */
  touched(addr: number, size: number): boolean;
  hover: Hover | null;
  onPick(name: string, addr: number, type?: Type, size?: number): void;
}

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ") || undefined;
const press = (go: () => void) => (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); go(); } };

/**
 * Stack frames on the left, heap blocks on the right, and an arrow for every pointer. NULL, dangling and invalid pointers are
 * red and say so in words. Read from the simulated memory at the current step; a click follows an object into the other panels.
 */
export function PointerPanel({ session, picked, touched, hover, onPick }: PointerPanelProps) {
  const m = session.trace.machine;
  const { d, lay } = useMemo(() => {
    const d = buildDiagram(m, session.program.debug, (pc) => session.lineAt(pc));
    return { d, lay: layoutDiagram(d, m.allocations()) };
  }, [session, session.version]);
  const blocks = m.allocations();
  const sel = (r: PlacedRow) => !!picked && r.size > 0 && picked.addr < r.addr + r.size && picked.addr + picked.size > r.addr;

  return (
    <Panel title="Pointers" actions={<Badge title="Read from the simulated memory at this step. Addresses are Siliconia's, not your computer's.">Simulated</Badge>}>
      {lay.boxes.length === 0 ? <p>Nothing to draw yet: no function is running and the program has no globals.</p> : (
        <>
          <svg className="canvas-svg wide dbg-pd" viewBox={`0 0 ${lay.width} ${lay.height}`} role="group" aria-label="Pointer diagram: stack frames on the left, heap blocks on the right">
            <defs>
              <marker id="pd-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L8 4 L0 8 z" className="dbg-pd-head" /></marker>
              <marker id="pd-arrow-bad" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L8 4 L0 8 z" className="dbg-pd-head-bad" /></marker>
            </defs>
            {lay.boxes.map((b) => (
              <g key={b.id} className={cx("dbg-pd-box", b.freed && "dbg-pd-freed", b.current && "dbg-pd-current")}>
                <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={6} className="dbg-pd-frame" />
                {b.kind === "heap" ? (
                  <g className="dbg-pd-row" role="button" tabIndex={0} aria-label={`${b.title}, ${b.size} bytes, ${b.note}${b.alone ? ", nothing points to it" : ""}`} onClick={() => onPick(b.title, b.addr, undefined, b.size)} onKeyDown={press(() => onPick(b.title, b.addr, undefined, b.size))}>
                    <rect x={b.x} y={b.y} width={b.w} height={HEAD} rx={6} className="dbg-pd-rowbg" />
                    <text x={b.x + 8} y={b.y + 18} className="dbg-pd-title">{b.title}</text>
                    <text x={b.x + b.w - 8} y={b.y + 18} className="dbg-pd-note" textAnchor="end">{fit(b.note, 20)}</text>
                  </g>
                ) : (
                  <>
                    <text x={b.x + 8} y={b.y + 18} className="dbg-pd-title">{fit(b.title, 14)}</text>
                    <text x={b.x + b.w - 8} y={b.y + 18} className="dbg-pd-note" textAnchor="end">{fit(b.note, 24)}</text>
                  </>
                )}
                {b.rows.length === 0 && <text x={b.x + 8} y={b.y + HEAD + 15} className="dbg-pd-note">no variables in scope</text>}
                {b.rows.map((r) => {
                  const bad = !!r.ptr && isBad(r.ptr.target);
                  const value = r.ptr ? shortTarget(r.ptr.target) : r.text;
                  const go = () => { if (r.size > 0) onPick(r.name, r.addr, r.type, r.size); };
                  return (
                    <g
                      key={r.id} className={cx("dbg-pd-row", bad && "dbg-pd-bad", touched(r.addr, r.size) && r.size > 0 && "dbg-pd-new", hotBytes(hover, r.addr, r.size) && r.size > 0 && "dbg-pd-hot", sel(r) && "dbg-pd-sel")}
                      role="button" tabIndex={r.size > 0 ? 0 : -1} aria-disabled={r.size === 0 || undefined}
                      aria-label={r.ptr ? `${r.name}, points to ${describeTarget(r.ptr.target, blocks)}` : `${r.name}${value ? `: ${value}` : ""}`}
                      onClick={go} onKeyDown={press(go)}
                    >
                      <rect x={b.x + 1} y={r.y} width={BOX_W - 2} height={ROW} className="dbg-pd-rowbg" />
                      <text x={b.x + 8 + (r.depth > 0 ? Math.min(r.depth, 2) * 8 : 0)} y={r.y + 15} className={cx("dbg-pd-label", r.header && "dbg-pd-header")}>{fit(r.label, 16 - Math.min(r.depth, 2))}</text>
                      <text x={b.x + b.w - (r.ptr ? 14 : 8)} y={r.y + 15} className="dbg-pd-val" textAnchor="end">{fit(value, 14)}</text>
                      {r.ptr && <circle cx={b.x + b.w} cy={r.y + ROW / 2} r={3.5} className={bad ? "dbg-pd-dot-bad" : "dbg-pd-dot"} />}
                    </g>
                  );
                })}
              </g>
            ))}
            <g aria-hidden="true">
              {lay.paths.map((p) => (
                <g key={p.id}>
                  <path d={p.d} className={cx("dbg-pd-path", p.bad && "dbg-pd-path-bad", p.faded && "dbg-pd-path-faded")} markerEnd={p.stop ? undefined : `url(#${p.bad ? "pd-arrow-bad" : "pd-arrow"})`}><title>{p.sentence}</title></path>
                  {p.label && <text x={p.label.x} y={p.label.y} textAnchor={p.label.anchor} className={p.bad ? "dbg-pd-label-bad" : "dbg-pd-note"}>{p.label.text}</text>}
                </g>
              ))}
            </g>
          </svg>
          <p className="dbg-story-note">
            Red arrows and labels: NULL, dangling or invalid pointers. Dashed and faded: freed memory. A block's type is the type of the first pointer to its start.
            Click a row to follow it in the other panels.
          </p>
          {(d.hiddenFreed > 0 || d.hiddenBlocks > 0) && (
            <p className="dbg-story-note">
              {d.hiddenFreed > 0 && `${d.hiddenFreed} freed block${d.hiddenFreed === 1 ? "" : "s"} that nothing points to ${d.hiddenFreed === 1 ? "is" : "are"} not drawn. `}
              {d.hiddenBlocks > 0 && `${d.hiddenBlocks} more block${d.hiddenBlocks === 1 ? "" : "s"} not drawn: too many to draw.`}
            </p>
          )}
        </>
      )}
    </Panel>
  );
}

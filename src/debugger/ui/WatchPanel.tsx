import { useMemo } from "react";
import { Badge, Button, Panel } from "../../ui-kit";
import { typeName } from "../cc/types";
import type { DebugSession } from "../session";
import { showValue, type Hover } from "../story";
import { format, hex } from "../view";
import { exactChange, inScope, reverseToChange, runUntilChange, track, type Move, type Tracked, type Watch, watchKey } from "../watch";

/** More changes than this per watch are not listed one by one. */
export const MAX_CHANGES_SHOWN = 24;
/** The most watches at once. */
export const MAX_WATCHES = 8;

export interface WatchPanelProps {
  session: DebugSession;
  watches: readonly Watch[];
  onRemove(w: Watch): void;
  onHover(h: Hover | null): void;
}

const ENDS = { scope: "its function is about to return", end: "the run is at its end", created: "this is where it was created" } as const;

/** What a move says, in words. It is read from the record that caused it. */
export function describeMove(session: DebugSession, move: Move): string {
  const name = move.watch.name;
  if (move.reason === "changed") {
    const r = session.trace.records()[move.index!];
    const e = exactChange(r, move.watch);
    const at = r.line === null ? "startup code" : `line ${r.line}`;
    return `${name} changed at ${at}${e ? `: ${showValue(e.before, e.size)} → ${showValue(e.after, e.size)}` : ""}.`;
  }
  if (move.reason === "created") return `No earlier change of ${name}: ${ENDS.created}.`;
  if (move.reason === "end") return `${name} did not change again: ${ENDS.end}.`;
  return `${name} did not change again: ${move.watch.kind === "heap" ? "the block is about to be freed" : ENDS.scope}.`;
}

/**
 * Pinned objects and the two moves a debugger has been missing: run until one changes, and go back to the last change.
 * Both only move through the recorded run (derived), so going back is as exact as going forward.
 */
export function WatchPanel({ session, watches, onRemove, onHover }: WatchPanelProps) {
  const records = session.trace.records(), position = session.trace.position, length = records.length;
  const m = session.trace.machine;
  const tracked = useMemo<Tracked[]>(() => watches.map((w) => track(records, w)), [watches, records, length]);
  const go = (move: Move | null) => { if (move) { session.pause(); session.seek(move.to); } };
  const fwd = (list: readonly Tracked[]) => runUntilChange(list, position);
  const back = (list: readonly Tracked[]) => reverseToChange(list, position, session.start);

  const row = (t: Tracked) => {
    const { w, changes } = t;
    const here = inScope(w, position);
    const next = fwd([t]), prev = back([t]);
    const last = changes.filter((i) => i < position).length;
    const shown = changes.slice(0, MAX_CHANGES_SHOWN);
    return (
      <li key={watchKey(w)} className="dbg-watch" onMouseEnter={() => onHover({ addr: w.addr, size: w.size })} onMouseLeave={() => onHover(null)}>
        <div className="dbg-row">
          <strong><code>{w.type ? `${typeName(w.type)} ` : ""}{w.name}</code></strong>
          <code>{hex(w.addr)}</code>
          <Badge status={here ? "success" : "warning"}>{here ? "in scope" : position <= w.born ? "not created yet" : w.kind === "heap" ? "freed" : "out of scope"}</Badge>
          <Button variant="quiet" onClick={() => onRemove(w)} aria-label={`Stop watching ${w.name}`}>Remove</Button>
        </div>
        {here && <code>{w.type ? format(m, w.addr, w.type) : Array.from(m.mem.subarray(w.addr, w.addr + Math.min(w.size, 16)), (x) => x.toString(16).padStart(2, "0")).join(" ") + (w.size > 16 ? " …" : "")}</code>}
        <div className="dbg-row">
          <Button onClick={() => go(prev)} disabled={!prev}>◀ Back to last change</Button>
          <Button onClick={() => go(next)} disabled={!next}>Run until it changes ▶</Button>
        </div>
        <p className="dbg-story-note">
          Changed {changes.length} time{changes.length === 1 ? "" : "s"} in its life{changes.length ? `, ${last} so far` : ""}.
        </p>
        {shown.length > 0 && (
          <ol className="dbg-changes" aria-label={`Changes of ${w.name}`}>
            {shown.map((i) => {
              const r = records[i], e = exactChange(r, w), now = i === position - 1;
              return (
                <li key={i} className={i >= position ? "dbg-story-later" : undefined}>
                  <button type="button" className="dbg-change" aria-current={now ? "step" : undefined} onClick={() => { session.pause(); session.seek(i + 1); }} title="Show the state just after this change">
                    <span aria-hidden="true">{now ? "▶" : ""}</span>
                    <span>{r.line === null ? "startup" : `line ${r.line}`}{e ? `: ${showValue(e.before, e.size)} → ${showValue(e.after, e.size)}` : ""}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
        {changes.length > shown.length && <p className="dbg-story-note">{changes.length - shown.length} more changes not listed. The buttons still find them.</p>}
      </li>
    );
  };

  const allNext = fwd(tracked), allPrev = back(tracked);
  return (
    <Panel title="Watch" actions={<Badge title="Read from the recorded trace. Nothing is measured.">Derived</Badge>}>
      {tracked.length === 0 ? <p>Pick a variable, a heap block or a memory word, then press Watch. Then run until it changes, or go back to its last change.</p> : (
        <>
          {tracked.length > 1 && (
            <div className="dbg-row" role="group" aria-label="All watches">
              <Button onClick={() => go(allPrev)} disabled={!allPrev}>◀ Reverse-continue</Button>
              <Button onClick={() => go(allNext)} disabled={!allNext}>Continue ▶</Button>
            </div>
          )}
          <ul className="dbg-watches">{tracked.map(row)}</ul>
          <p className="dbg-story-note" aria-live="polite">{describeLast(session, tracked, position, allNext, allPrev)}</p>
        </>
      )}
    </Panel>
  );
}

/** Where the state we are in sits among the watched changes: the one we stand just after, if any. */
function describeLast(session: DebugSession, tracked: readonly Tracked[], position: number, next: Move | null, prev: Move | null): string {
  const at = tracked.flatMap((t) => (t.changes.includes(position - 1) ? [{ w: t.w, index: position - 1 }] : []))[0];
  if (at) return describeMove(session, { to: position, reason: "changed", watch: at.w, index: at.index });
  if (!next && !prev) return "Nothing is left to find in either direction.";
  return `Ahead: ${next ? describeMove(session, next) : "nothing."} Behind: ${prev ? describeMove(session, prev) : "nothing."}`;
}

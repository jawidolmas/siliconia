import { useMemo } from "react";
import { Badge, Button, Panel } from "../../ui-kit";
import { MAX_ACCESSES, type CacheOutcomes, type Geometry } from "../cache";
import { regName } from "../isa";
import { STACK_LIMIT } from "../memmap";
import type { DebugSession } from "../session";
import { addressLabels, callDepths, currentVisit, hoverOf, showValue, storyRows, tally, visitState, visitsOf, type Hover } from "../story";
import type { StepRecord } from "../machine";
import { hex } from "../view";

/** More rows than this in one visit are cut, and the panel says how many. */
export const MAX_STORY_ROWS = 200;

const STATUS = { done: "finished", running: "running now", later: "not run yet" } as const;

export interface StoryPanelProps {
  session: DebugSession;
  /** The line picked by clicking a line number in the source, or null to follow the run. */
  chosen: number | null;
  onChoose(line: number | null): void;
  /** Hit or miss for each load and store. Asked for as far as the run has gone. */
  outcomes: CacheOutcomes;
  geometry: Geometry;
  source: readonly string[];
  onHover(h: Hover | null): void;
}

const cacheText = (g: Geometry) => `${g.size} bytes, ${g.block}-byte blocks, ${g.ways ? (g.ways === 1 ? "direct-mapped" : `${g.ways}-way`) : "fully associative"}${g.stack ? "" : ", stack left out"}`;

/**
 * What one source line did, in one column: each instruction with the register and memory it changed and the cache result of
 * its load or store. Hovering a row marks the same register, bytes and instruction in the other panels. Everything is read
 * from the recorded trace (derived); nothing runs again.
 */
export function StoryPanel({ session, chosen, onChoose, outcomes: cacheRun, geometry, source, onHover }: StoryPanelProps) {
  const records = session.trace.records(), position = session.trace.position, length = records.length;
  const outcomes = cacheRun.upTo(records, position);
  const m = session.trace.machine;
  const depth = useMemo(() => callDepths(records), [session, records, length]);
  const ran = position > session.start ? records[position - 1]?.line ?? null : null;
  const line = chosen ?? ran ?? session.line;
  const list = useMemo(() => (line === null ? [] : visitsOf(records, depth, line)), [records, depth, line]);
  const idx = currentVisit(list, position), visit = idx >= 0 ? list[idx] : null;
  const rows = useMemo(() => (visit ? storyRows(records, depth, visit) : []), [records, depth, visit]);
  const shown = rows.slice(0, MAX_STORY_ROWS);
  const state = visit ? visitState(visit, position) : null;
  const totals = tally(records, rows, position);

  const names = addressLabels(records, shown.flatMap((r) => (r.kind === "step" && r.index < position ? [r.index] : [])), m, session.program.debug);
  const go = (n: number) => { session.pause(); session.seek(n); };
  const earlier = idx > 0 ? list[idx - 1].to : null;
  const later = visit && state !== null ? (state === "done" ? (idx + 1 < list.length ? list[idx + 1].to : null) : visit.to) : null;
  const misses = shown.reduce((n, r) => n + (r.kind === "step" && r.index < position && outcomes.get(r.index)?.hit === false ? 1 : 0), 0);

  const cache = (r: StepRecord, i: number) => {
    const o = outcomes.get(i);
    if (o) return o.hit ? "hit" : `miss (${o.kind})`;
    return r.access && !geometry.stack && r.access.addr >= STACK_LIMIT ? "stack, not in the cache view" : `past the first ${MAX_ACCESSES} accesses`;
  };

  return (
    <Panel title="Line story" actions={<Badge title="Read from the recorded trace. Nothing is measured.">Derived</Badge>}>
      {line === null ? <p>No source line yet.</p> : (
        <>
          <div className="dbg-row">
            <strong>Line {line}</strong>
            <code>{source[line - 1]?.trim()}</code>
            {state && <Badge status={state === "done" ? "success" : "warning"}>{STATUS[state]}</Badge>}
          </div>
          <p className="dbg-story-note">
            {chosen !== null ? "You picked this line." : ran !== null ? "The line that ran last." : "The line that runs next."}
            {" "}{chosen !== null && <Button variant="quiet" onClick={() => onChoose(null)}>Follow the run</Button>}
          </p>
          {!visit ? <p>Line {line} has no instructions in this run: it is a declaration, a brace, or code that never ran.</p> : (
            <>
              <div className="dbg-row">
                <Button onClick={() => earlier !== null && go(earlier)} disabled={earlier === null}>◀ Earlier visit</Button>
                <span>Visit {idx + 1} of {list.length}</span>
                <Button onClick={() => later !== null && go(later)} disabled={later === null}>{state === "done" ? "Later visit ▶" : "Finish this visit ▶"}</Button>
              </div>
              <p className="dbg-story-sum">
                {totals.own} of {rows.filter((r) => r.kind === "step").length} instructions run
                {totals.inCalls > 0 && `, ${totals.inCalls} more inside calls`}
                {`, ${totals.loads} load${totals.loads === 1 ? "" : "s"}, ${totals.stores} store${totals.stores === 1 ? "" : "s"}`}
                {totals.loads + totals.stores > 0 && `, ${misses} cache miss${misses === 1 ? "" : "es"}`}.
              </p>
              <ol className="dbg-story" aria-label={`Instructions of line ${line}, visit ${idx + 1}`}>
                {shown.map((row) => {
                  if (row.kind === "call") {
                    const n = row.to - row.from, past = position >= row.to, now = position > row.from && position < row.to;
                    return (
                      <li key={`c${row.from}`} className={now ? "dbg-story-now" : past ? undefined : "dbg-story-later"}>
                        <button type="button" className="dbg-story-row" onClick={() => go(row.from)} title="Show the moment just after the call">
                          <span aria-hidden="true">▸</span>
                          <span>calls <code>{row.func}()</code>: {n} instruction{n === 1 ? "" : "s"}{row.lines ? `, ${row.lines[0] === row.lines[1] ? `line ${row.lines[0]}` : `lines ${row.lines[0]} to ${row.lines[1]}`}` : ""}</span>
                        </button>
                      </li>
                    );
                  }
                  const r = records[row.index], done = row.index < position, last = row.index === position - 1;
                  const where = names.get(row.index);
                  const effects: { key: string; text: string; tone?: "miss" | "hit" | "fault" }[] = [];
                  if (done) {
                    if (r.reg) effects.push({ key: "reg", text: `${regName(r.reg.reg)}: ${showValue(r.reg.before)} → ${showValue(r.reg.after)}` });
                    if (r.mem) effects.push({ key: "mem", text: `${where ?? hex(r.mem.addr)}: ${showValue(r.mem.before, r.mem.size)} → ${showValue(r.mem.after, r.mem.size)}` });
                    else if (r.access) effects.push({ key: "mem", text: `${r.access.kind === "R" ? "read" : "write"} ${where ?? hex(r.access.addr)} = ${showValue(r.access.value, r.access.size)}` });
                    if (r.access) { const c = cache(r, row.index); effects.push({ key: "cache", text: `cache: ${c}`, tone: c === "hit" ? "hit" : c.startsWith("miss") ? "miss" : undefined }); }
                    if (r.heap) effects.push({ key: "heap", text: r.heap.after.state === "live" ? `allocated ${r.heap.after.size} bytes as block #${r.heap.index + 1} at ${hex(r.heap.after.addr)}` : `freed block #${r.heap.index + 1}` });
                    if (r.released) effects.push({ key: "rel", text: `gave back block #${r.released.index + 1}` });
                    if (r.out) effects.push({ key: "out", text: `printed ${JSON.stringify(r.out)}` });
                    if (r.end === "exit") effects.push({ key: "end", text: `exit with code ${r.exitCode}` });
                    if (r.fault) effects.push({ key: "fault", text: r.fault.message, tone: "fault" });
                  }
                  return (
                    <li key={row.index} className={last ? "dbg-story-now" : done ? undefined : "dbg-story-later"}>
                      <button
                        type="button" className="dbg-story-row" aria-current={last ? "step" : undefined}
                        onClick={() => go(row.index + 1)} title="Show the state just after this instruction"
                        onMouseEnter={() => onHover(hoverOf(r))} onMouseLeave={() => onHover(null)} onFocus={() => onHover(hoverOf(r))} onBlur={() => onHover(null)}
                      >
                        <span aria-hidden="true">{last ? "▶" : ""}</span>
                        <span><code>{hex(r.pc)}</code> <code>{r.text}</code>{!done && <span className="dbg-story-tag"> not run yet</span>}</span>
                        {effects.length > 0 && (
                          <span className="dbg-story-fx">
                            {effects.map((e) => <code key={e.key} className={e.tone ? `dbg-chip dbg-chip-${e.tone}` : "dbg-chip"}>{e.text}</code>)}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ol>
              {rows.length > shown.length && <p>{rows.length - shown.length} more rows not shown.</p>}
              <p className="dbg-story-note">Cache result uses {cacheText(geometry)}. Change it in Cache view. Click a row to go to the state just after it.</p>
            </>
          )}
        </>
      )}
    </Panel>
  );
}

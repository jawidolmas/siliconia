import { Badge, Button } from "../../ui-kit";
import { typeName } from "../cc/types";
import { alive, lastWrite, links, regionAt, select, type Selection } from "../select";
import type { DebugSession } from "../session";
import { format, hex, target } from "../view";

/** The followed object: what it holds, which line wrote it last, and where its pointers lead. */
export function Inspect({ session, selection: s, onSelect }: { session: DebugSession; selection: Selection; onSelect(s: Selection | null): void }) {
  const m = session.trace.machine, records = session.trace.records(), at = session.trace.position;
  const live = alive(m, records, at, s);
  const freed = regionAt(m, s.addr) === "heap" && target(m, s.addr).includes("freed");
  const write = live ? lastWrite(records, at, s.addr, s.size, s.born) : null;
  return (
    <section className="dbg-inspect" aria-label="Selected object">
      <div className="dbg-row">
        <strong><code>{s.type ? `${typeName(s.type)} ` : ""}{s.name}</code></strong>
        <code>{hex(s.addr)}</code>
        {!live && <Badge status="danger">gone</Badge>}
        {live && freed && <Badge status="warning">freed</Badge>}
        <Button variant="quiet" onClick={() => onSelect(null)}>Close</Button>
      </div>
      {live ? <code>{s.type ? format(m, s.addr, s.type) : `${s.size} bytes`}</code> : <p>This storage no longer exists or was reused.</p>}
      {live && (
        <div className="dbg-row">
          {write === null ? <span>Not written since it was created.</span> : (
            <>
              <span>Last written {records[write].line === null ? "by startup code" : `at line ${records[write].line}`} (step {write + 1}).</span>
              {at !== write + 1 && <Button onClick={() => { session.pause(); session.seek(write + 1); }}>Show that moment</Button>}
            </>
          )}
          {links(m, s).map((l) => (
            <Button key={l.from} onClick={() => onSelect(select(m, records, at, l.name, l.addr, l.type))}>Follow {l.from}</Button>
          ))}
        </div>
      )}
    </section>
  );
}

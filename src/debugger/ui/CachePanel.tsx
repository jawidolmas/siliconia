import { CacheCanvas } from "../../labs/cache/CacheCanvas";
import { Panel, Table } from "../../ui-kit";
import { DEBUG_ADDR_BITS, MAX_ACCESSES, type CacheRun, type Geometry } from "../cache";

const CHOICES = [
  { key: "size", label: "Capacity", options: [64, 128, 256, 512], text: (v: number) => `${v} bytes` },
  { key: "block", label: "Block", options: [4, 8, 16, 32], text: (v: number) => `${v} bytes` },
  { key: "ways", label: "Ways", options: [1, 2, 4, 0], text: (v: number) => (v ? String(v) : "fully associative") },
] as const;

/** The data cache this program's loads and stores would see, using the cache lab's engine. */
export function CachePanel({ run, geometry, onGeometry, source }: { run: CacheRun; geometry: Geometry; onGeometry(g: Geometry): void; source: string[] }) {
  const s = run.state, total = s.hits + s.misses;
  return (
    <>
      <Panel title="Data cache">
        <div className="dbg-row">
          {CHOICES.map((c) => (
            <label key={c.key}>{c.label}{" "}
              <select className="k-picker" value={geometry[c.key]} onChange={(e) => onGeometry({ ...geometry, [c.key]: Number(e.target.value) })}>
                {c.options.map((v) => <option key={v} value={v}>{c.text(v)}</option>)}
              </select>
            </label>
          ))}
          <label><input type="checkbox" checked={geometry.stack} onChange={(e) => onGeometry({ ...geometry, stack: e.target.checked })} /> Include stack</label>
        </div>
        <p>
          {total} accesses, {s.hits} hits, {s.misses} misses{total ? ` (${((s.hits / total) * 100).toFixed(1)}% hit rate)` : ""}.
          Misses: {s.compulsory} compulsory, {s.conflict} conflict, {s.capacity} capacity.
        </p>
        {run.cut > 0 && <p className="dbg-fault">Only the first {MAX_ACCESSES} accesses are shown; {run.cut} are left out.</p>}
        <CacheCanvas state={s} addrBits={DEBUG_ADDR_BITS} />
        <p>{run.events.length ? run.events.map((e) => e.detail).join(". ") : "No load or store has run yet."}</p>
      </Panel>
      <Panel title="Misses by line">
        <Table caption="Cache misses by source line" rows={run.lines} rowKey={(l) => String(l.line)} columns={[
          { key: "l", header: "Line", render: (l) => l.line },
          { key: "c", header: "Code", render: (l) => <code>{source[l.line - 1]?.trim()}</code>, hideNarrow: true },
          { key: "a", header: "Accesses", align: "right", render: (l) => l.accesses },
          { key: "m", header: "Misses", align: "right", render: (l) => l.misses },
          { key: "k", header: "Kinds", render: (l) => (["compulsory", "conflict", "capacity"] as const).filter((k) => l[k]).map((k) => `${l[k]} ${k}`).join(", ") },
        ]} />
      </Panel>
    </>
  );
}

import { Badge, Panel, Table } from "../../ui-kit";
import type { OpRun } from "../counters";

const MAX_LINES = 12;

/** How many operations the program has done so far, and which source lines did them. Added up from the trace, never measured. */
export function CountersPanel({ run, source }: { run: OpRun; source: string[] }) {
  const t = run.totals;
  const rows: { id: string; name: string; value: string; note: string }[] = [
    { id: "instructions", name: "Instructions", value: String(t.instructions), note: "Simulated RV32IM instructions, one per step. Not real CPU cycles." },
    { id: "loads", name: "Loads", value: String(t.loads), note: `${t.bytesLoaded} bytes read from memory` },
    { id: "stores", name: "Stores", value: String(t.stores), note: `${t.bytesStored} bytes written to memory` },
    { id: "branches", name: "Branches", value: String(t.branches), note: `${t.branchesTaken} taken` },
    { id: "calls", name: "Function calls", value: String(t.calls), note: "main included" },
    { id: "depth", name: "Deepest call stack", value: String(t.callDepth), note: "Most functions running at once" },
    { id: "recursion", name: "Deepest recursion", value: String(t.recursionDepth), note: t.recursionDepth > 1 ? "Most calls of one function running at once" : "No function has called itself yet" },
    { id: "alloc", name: "Allocations", value: String(t.allocations), note: `${t.frees} freed` },
    { id: "stack", name: "Peak stack", value: `${t.peakStack} bytes`, note: `${t.stackNow} in use now` },
    { id: "heap", name: "Peak heap", value: `${t.peakHeap} bytes`, note: `${t.heapNow} live now. Bytes the program asked for` },
    { id: "total", name: "Peak stack and heap", value: `${t.peakTotal} bytes`, note: "The most at the same moment" },
  ];
  const shown = run.lines.slice(0, MAX_LINES);
  return (
    <>
      <Panel title="Operation counts" actions={<Badge title="Added up from the trace of this run. Siliconia's model, not your computer.">Derived</Badge>}>
        <Table caption="Operation counts so far" rows={rows} rowKey={(r) => r.id} columns={[
          { key: "n", header: "Count", render: (r) => r.name },
          { key: "v", header: "So far", align: "right", render: (r) => <code>{r.value}</code> },
          { key: "d", header: "Detail", render: (r) => r.note, hideNarrow: true },
        ]} />
        <p>Counts stop at the step you are on, so they fall when you step back.</p>
      </Panel>
      <Panel title="Operations by line">
        {shown.length ? (
          <Table caption="Operations by source line" rows={shown} rowKey={(l) => String(l.line)} columns={[
            { key: "l", header: "Line", render: (l) => l.line },
            { key: "c", header: "Code", render: (l) => <code>{source[l.line - 1]?.trim()}</code>, hideNarrow: true },
            { key: "i", header: "Instructions", align: "right", render: (l) => l.instructions },
            { key: "r", header: "Loads", align: "right", render: (l) => l.loads },
            { key: "w", header: "Stores", align: "right", render: (l) => l.stores },
          ]} />
        ) : <p>No instruction has run yet.</p>}
        {run.lines.length > shown.length && <p>{run.lines.length - shown.length} more lines not shown.</p>}
        <p>The few startup instructions before main belong to no source line, so the lines add up to a little less than the total.</p>
      </Panel>
    </>
  );
}

import { STAGES, type PipelineState, type StageName } from "./engine";

/** One box in the cycle-by-cycle pipeline diagram. `stalled` means the instruction stays in this stage next cycle. */
export interface DiagramCell { stage: StageName; stalled: boolean }
export interface DiagramRow {
  seq: number; pc: number; text: string;
  /** One entry per column, null where the instruction is not in the pipeline. */
  cells: (DiagramCell | null)[];
  /** Fetched, never retired, and gone from the pipeline: flushed after a branch. */
  squashed: boolean;
}
export interface Diagram { firstCycle: number; lastCycle: number; rows: DiagramRow[] }

/**
 * Builds the diagram from recorded states only (states[0] is cycle 0). No simulation logic lives here:
 * every cell is a stage occupancy the engine already reported.
 */
export function buildDiagram(states: PipelineState[], maxCycles = 24, maxRows = 20): Diagram {
  const ran = states.filter((s) => s.stages);
  if (ran.length === 0) return { firstCycle: 1, lastCycle: 0, rows: [] };
  const lastCycle = ran[ran.length - 1].cycle;
  const firstCycle = Math.max(1, lastCycle - maxCycles + 1);

  const seqAt = new Map<number, (number | null)[]>();
  const info = new Map<number, { pc: number; text: string; at: Map<number, StageName> }>();
  for (const st of ran) {
    const here: (number | null)[] = [];
    st.stages!.forEach((v, k) => {
      if (v.kind !== "inst") { here.push(null); return; }
      here.push(v.inst.seq);
      let r = info.get(v.inst.seq);
      if (!r) { r = { pc: v.inst.pc, text: v.inst.text, at: new Map() }; info.set(v.inst.seq, r); }
      r.at.set(st.cycle, STAGES[k]);
    });
    seqAt.set(st.cycle, here);
  }

  const lastHere = seqAt.get(lastCycle)!;
  const rows: DiagramRow[] = [];
  for (const [seq, r] of [...info.entries()].sort((a, b) => a[0] - b[0])) {
    const cells: (DiagramCell | null)[] = [];
    for (let c = firstCycle; c <= lastCycle; c++) {
      const stage = r.at.get(c);
      if (!stage) { cells.push(null); continue; }
      const k = STAGES.indexOf(stage);
      cells.push({ stage, stalled: seqAt.get(c + 1)?.[k] === seq });
    }
    if (cells.every((c) => c === null)) continue;
    const lastStage = [...r.at.entries()].sort((a, b) => b[0] - a[0])[0][1];
    const inPipe = lastHere.includes(seq);
    rows.push({ seq, pc: r.pc, text: r.text, cells, squashed: !inPipe && lastStage !== "WB" });
  }
  return { firstCycle, lastCycle, rows: rows.slice(-maxRows) };
}

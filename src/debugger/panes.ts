/** The debugger shows two panes beside the source. Each holds one view, and the two never hold the same one. */
export const PANE_VIEWS = [
  { id: "run", label: "Line story, watch, registers" },
  { id: "memory", label: "Stack, heap, memory" },
  { id: "pointers", label: "Pointers" },
  { id: "cache", label: "Cache" },
  { id: "cpu", label: "CPU" },
  { id: "counters", label: "Counters" },
  { id: "sweep", label: "Sweep" },
] as const;

export type PaneView = (typeof PANE_VIEWS)[number]["id"];

export interface Panes { main: PaneView; side: PaneView }

export const DEFAULT_PANES: Panes = { main: "memory", side: "run" };

/** Puts a view in one pane. If the other pane already holds it, the two swap. */
export function place(panes: Panes, at: keyof Panes, view: PaneView): Panes {
  const other = at === "main" ? "side" : "main";
  const next = { ...panes, [at]: view };
  if (panes[other] === view) next[other] = panes[at];
  return next;
}

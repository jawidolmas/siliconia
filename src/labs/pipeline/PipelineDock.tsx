import { useState } from "react";
import type { SimEvent } from "../../engine/types";
import { Tabs } from "../../ui-kit/Tabs";
import { buildDiagram } from "./diagram";
import { DiagramTable } from "./DiagramTable";
import type { PipelineConfig, PipelineState } from "./engine";
import { PipelineCompare } from "./PipelineCompare";

const TABS = [{ id: "diagram", label: "Cycle diagram" }, { id: "compare", label: "Compare" }] as const;

/** The dock under the pipeline: the cycle-by-cycle diagram, and a side-by-side comparison of two setups. */
export function PipelineDock({ state, states, config }: { state: PipelineState; events: SimEvent[]; states?: PipelineState[]; config?: PipelineConfig }) {
  const [tab, setTab] = useState("diagram");
  return (
    <Tabs label="Pipeline views" tabs={TABS} value={tab} onChange={setTab}>
      {tab === "diagram" || !config ? (
        <>
          <DiagramTable diagram={buildDiagram(states ?? [state])} nowCycle={state.cycle} />
          <p className="pipe-legend">* means the instruction waits in that stage for another cycle. A squashed instruction was fetched on the wrong path and thrown away.</p>
        </>
      ) : <PipelineCompare config={config} />}
    </Tabs>
  );
}

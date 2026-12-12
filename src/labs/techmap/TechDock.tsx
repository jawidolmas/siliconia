import { useState } from "react";
import type { SimEvent } from "../../engine/types";
import { Tabs } from "../../ui-kit/Tabs";
import { TECHS } from "../logic/techmap";
import { TruthTable } from "../logic/TruthTable";
import "../logic/logic.css";
import "./techmap.css";
import type { TechState } from "./engine";

const TABS = [{ id: "cost", label: "Cost comparison" }, { id: "truth", label: "Truth table" }] as const;

/** The dock under the technology mapping lab: the check against the original function, then every technology side by side. */
export function TechDock({ state, states }: { state: TechState; events?: SimEvent[]; states?: TechState[] }) {
  const [view, setView] = useState<string>("cost");
  const tech = TECHS.find((t) => t.id === state.tech);
  const row = state.compare.find((r) => r.tech === state.tech);
  const rows = 1 << Object.keys(state.inputs).length;
  return (
    <>
      <p className={`tm-verdict ${row?.equivalent ? "tm-ok" : "tm-bad"}`} role="status">
        {row?.equivalent
          ? `✓ ${tech?.short ?? state.tech}: ${row.gates} ${row.gates === 1 ? "cell" : "cells"}, ${row.depth} ${row.depth === 1 ? "level" : "levels"} deep. Checked against the original function on all ${rows} input rows.`
          : "✗ This mapping does not match the original function."}
      </p>
      <Tabs label="Dock view" tabs={TABS} value={view} onChange={setView}>
        {view === "truth" ? (
          <TruthTable state={state} states={states} />
        ) : (
          <div className="lg-table-wrap">
            <table className="lg-table tm-table">
              <caption>Same function, every technology. Counted from each mapped netlist. These are cell counts, not silicon area, power or speed.</caption>
              <thead>
                <tr>
                  <th scope="col" className="tm-left">Technology</th>
                  <th scope="col">Cells</th>
                  <th scope="col">Cell inputs</th>
                  <th scope="col">Levels</th>
                  <th scope="col">LUT bits</th>
                  <th scope="col">Matches original</th>
                </tr>
              </thead>
              <tbody>
                {state.compare.map((r) => (
                  <tr key={r.tech} className={r.tech === state.tech ? "lg-cur" : undefined} aria-current={r.tech === state.tech ? "true" : undefined}>
                    <td className="tm-left">{r.tech === state.tech ? "▶ " : ""}{r.title}</td>
                    <td>{r.gates}</td>
                    <td>{r.pins}</td>
                    <td>{r.depth}</td>
                    <td>{r.lutBits || "–"}</td>
                    <td>{r.equivalent ? "✓" : "✗"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Tabs>
    </>
  );
}

import type { Fidelity } from "../engine/types";

const text: Record<Fidelity, string> = {
  conceptual: "Conceptual model",
  functional: "Functional model",
  "cycle-accurate": "Cycle-accurate model",
  rtl: "RTL / implementation",
};
const glyph: Record<Fidelity, string> = { conceptual: "○", functional: "◔", "cycle-accurate": "◑", rtl: "●" };

export function FidelityBadge({ fidelity }: { fidelity: Fidelity }) {
  return (
    <span className="badge" title="How faithfully this model represents real hardware">
      <span aria-hidden="true">{glyph[fidelity]}</span> {text[fidelity]}
    </span>
  );
}

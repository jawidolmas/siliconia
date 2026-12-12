import type { Fidelity } from "../engine/types";
import { Badge } from "./Badge";

const text: Record<Fidelity, string> = {
  conceptual: "Conceptual model",
  functional: "Functional model",
  "cycle-accurate": "Cycle-accurate model",
  rtl: "RTL / implementation",
};
const glyph: Record<Fidelity, string> = { conceptual: "○", functional: "◔", "cycle-accurate": "◑", rtl: "●" };

export function FidelityBadge({ fidelity }: { fidelity: Fidelity }) {
  return <Badge glyph={glyph[fidelity]} title="How faithfully this model represents real hardware">{text[fidelity]}</Badge>;
}

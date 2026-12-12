import type { SimEvent } from "../../engine/types";
import { LogicCanvas } from "../logic/LogicCanvas";
import type { TechState } from "./engine";

/** The logic lab's schematic of the mapped netlist. The verdict and the numbers are in the dock. */
export function TechCanvas({ state }: { state: TechState; events?: SimEvent[]; states?: TechState[] }) {
  return <LogicCanvas state={state} />;
}

import { DebuggerPage } from "../debugger/ui/DebuggerPage";
import { LabShell } from "../ui-kit/LabShell";
import { Picker } from "../ui-kit";
import { Workspace } from "../ui-kit/workspace/Workspace";
import { labs, labPickerGroups, usesWorkspace } from "../labs/registry";

/** The C debugger is picked like a lab but reads a trace, not a lab engine. */
export const DEBUGGER_ID = "debugger";

/** One lab at a time, chosen from a grouped dropdown. An unknown or missing id opens the first lab.
 *  Labs with a Setup slot use the shared workspace. The others keep the old layout until they are moved (build order, step 5). */
export function LabPage({ labId, onSelect }: { labId: string | null; onSelect: (id: string) => void }) {
  const lab = labs.find((l) => l.id === labId) ?? labs[0];
  const groups = [...labPickerGroups(), { label: "Programs", options: [{ value: DEBUGGER_ID, label: "C debugger" }] }];
  const picker = <Picker label="Lab" value={labId === DEBUGGER_ID ? DEBUGGER_ID : lab.id} onChange={onSelect} groups={groups} />;
  if (labId === DEBUGGER_ID) return <DebuggerPage picker={picker} />;
  if (usesWorkspace(lab)) return <Workspace key={lab.id} lab={lab} picker={picker} />;
  return (
    <div className="lab-page">
      <div className="lab-picker-bar">{picker}</div>
      <LabShell key={lab.id} lab={lab} />
    </div>
  );
}

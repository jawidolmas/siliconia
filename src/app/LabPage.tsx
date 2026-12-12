import { LabShell } from "../ui-kit/LabShell";
import { Picker } from "../ui-kit";
import { Workspace } from "../ui-kit/workspace/Workspace";
import { labs, labPickerGroups, usesWorkspace } from "../labs/registry";

/** One lab at a time, chosen from a grouped dropdown. An unknown or missing id opens the first lab.
 *  Labs with a Setup slot use the shared workspace. The others keep the old layout until they are moved (build order, step 5). */
export function LabPage({ labId, onSelect }: { labId: string | null; onSelect: (id: string) => void }) {
  const lab = labs.find((l) => l.id === labId) ?? labs[0];
  const picker = <Picker label="Lab" value={lab.id} onChange={onSelect} groups={labPickerGroups()} />;
  if (usesWorkspace(lab)) return <Workspace key={lab.id} lab={lab} picker={picker} />;
  return (
    <div className="lab-page">
      <div className="lab-picker-bar">{picker}</div>
      <LabShell key={lab.id} lab={lab} />
    </div>
  );
}

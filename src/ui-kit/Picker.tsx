export interface PickerOption { value: string; label: string }
export interface PickerGroup { label: string; options: readonly PickerOption[] }

export interface PickerProps {
  /** Accessible name, for example "Lab". */
  label: string;
  groups: readonly PickerGroup[];
  value: string;
  onChange(value: string): void;
}

/** Grouped dropdown for choosing one thing from many, such as a lab. Native select: keyboard and screen readers work. */
export function Picker({ label, groups, value, onChange }: PickerProps) {
  return (
    <select className="k-picker" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {groups.map((g) => (
        <optgroup key={g.label} label={g.label}>
          {g.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

/** One ready-made input for a lab, such as a program or a list of memory accesses. */
export interface Sample<P = object> {
  id: string;
  title: string;
  /** One line on what it shows, displayed under the picker once chosen. */
  note: string;
  /** The text that goes into the lab's input box. */
  source: string;
  /** Other settings to apply with it, for example the cache size the sample is made for. */
  patch?: P;
}

const same = (a: string, b: string) => a.replace(/\r\n/g, "\n").trim() === b.replace(/\r\n/g, "\n").trim();

/** A choice of ready-made inputs. It shows which one is loaded, and goes back to "Choose a sample…" as soon as the box is edited. */
export function SamplePicker<P>({ samples, current, onPick }: { samples: readonly Sample<P>[]; current: string; onPick(s: Sample<P>): void }) {
  const picked = samples.find((s) => same(s.source, current));
  return (
    <label>
      Sample programs
      <select className="k-picker" value={picked?.id ?? ""} onChange={(e) => { const s = samples.find((x) => x.id === e.target.value); if (s) onPick(s); }}>
        <option value="" disabled>Choose a sample…</option>
        {samples.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
      </select>
      <small>{picked ? picked.note : "Loads into the box and restarts the lab."}</small>
    </label>
  );
}

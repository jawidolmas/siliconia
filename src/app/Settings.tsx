import { DataPanel } from "../home/DataPanel";
import { defaultStore, type ProgressStore } from "../progress";
import { useProgressData } from "../progress/useProgressData";

/** Export, import and metrics. Opened from the gear in the top bar. */
export function Settings({ store = defaultStore }: { store?: ProgressStore }) {
  const { data, refresh } = useProgressData(store);
  return (
    <div className="arena-page">
      <h2 className="page-title">Settings</h2>
      {data ? <DataPanel data={data} store={store} onChanged={refresh} /> : <p className="lede">Loading your progress…</p>}
    </div>
  );
}

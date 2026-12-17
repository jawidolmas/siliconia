import { useCallback, useEffect, useState } from "react";
import { defaultStore, MAX_EXPERIMENT_NAME, MAX_EXPERIMENTS, newId, sanitizeConfig, type Experiment, type ProgressStore } from "../progress";
import "./experiments.css";

interface Props<C> {
  labId: string;
  labTitle: string;
  defaults: C;
  config: C;
  /** Called with a checked config. The lab should apply it and reset its controls. */
  onLoad: (c: C) => void;
  store?: ProgressStore;
  /** Wording for places that save something other than a lab setup. */
  title?: string;
  saveLabel?: string;
  /** `menu` shows the contents without the collapsible box, for use inside a popover. */
  variant?: "box" | "menu";
}

/** Save the lab's current configuration under a name and load it again later. Stored in this browser only. */
export function ExperimentsPanel<C>({ labId, labTitle, defaults, config, onLoad, store = defaultStore, variant = "box", title = "Saved experiments", saveLabel = "Save current setup" }: Props<C>) {
  const [all, setAll] = useState<Experiment[]>([]);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const refresh = useCallback(() => store.listExperiments().then(setAll), [store]);
  useEffect(() => { void refresh(); }, [refresh]);

  const mine = all.filter((e) => e.lab === labId);
  const save = async () => {
    try {
      await store.saveExperiment({ id: newId(), lab: labId, name: name.trim() || `${labTitle} ${mine.length + 1}`, config });
      await store.recordEvent("experiment_saved", { lab: labId });
      setName(""); setMessage("");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    }
    await refresh();
  };
  const remove = async (id: string) => { await store.deleteExperiment(id); await refresh(); };

  const body = (
    <>
      <div className="save-row">
        <input type="text" value={name} maxLength={MAX_EXPERIMENT_NAME} placeholder="Name it" aria-label="Name" onChange={(e) => setName(e.target.value)} />
        <button onClick={save}>{saveLabel}</button>
      </div>
      <p className="hint">Saved in all labs: ({all.length} of {MAX_EXPERIMENTS} used). Kept in this browser only.</p>
      {message && <p className="message" role="alert">{message}</p>}
      {mine.length > 0 && (
        <ul>
          {mine.map((e) => (
            <li key={e.id}>
              <span className="name">{e.name} <small>{new Date(e.updatedAt).toLocaleString()}</small></span>
              <button onClick={() => onLoad(sanitizeConfig(defaults, e.config))}>Load</button>
              <button onClick={() => remove(e.id)} aria-label={`Delete ${e.name}`}>Delete</button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
  return variant === "menu"
    ? <div className="experiments experiments-menu">{body}</div>
    : <details className="panel experiments"><summary>{title} ({mine.length})</summary>{body}</details>;
}

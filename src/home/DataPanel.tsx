import { useRef, useState, type ChangeEvent } from "react";
import "./data.css";
import { exportFileName, exportJson, MAX_IMPORT_CHARS, parseImport, summarize, type ImportCounts, type ProgressData, type ProgressStore } from "../progress";

interface Props {
  data: ProgressData;
  store: ProgressStore;
  /** Called after the saved data has changed, so the screen can load it again. */
  onChanged: () => Promise<void>;
}

const minutes = (ms: number | null) => (ms === null ? "not yet" : ms < 60_000 ? "under a minute" : `${Math.round(ms / 60_000)} min`);

interface Pending { data: ProgressData; counts: ImportCounts; fileName: string }
type Notice = { kind: "ok" | "error"; text: string } | null;

/** The learner's own numbers, and the way to save a copy of their progress or load one. Nothing leaves the browser. */
export function DataPanel({ data, store, onChanged }: Props) {
  const m = summarize(data);
  const picker = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [resetting, setResetting] = useState(false);

  const download = async () => {
    const now = Date.now();
    const name = exportFileName(now);
    // Read the store again: the data this screen holds was loaded when it opened and misses what was saved since.
    const url = URL.createObjectURL(new Blob([exportJson(await store.load(), now)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice({ kind: "ok", text: `Saved as ${name}. Keep it somewhere safe: it is a full copy of your progress.` });
  };

  const choose = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPending(null);
    if (file.size > MAX_IMPORT_CHARS) { setNotice({ kind: "error", text: "This file is too large to be a Siliconia progress file." }); return; }
    let text: string;
    try { text = await file.text(); } catch { setNotice({ kind: "error", text: "This file could not be read." }); return; }
    const r = parseImport(text);
    if (!r.ok) { setNotice({ kind: "error", text: r.error }); return; }
    setNotice(null);
    setPending({ data: r.data, counts: r.counts, fileName: file.name });
  };

  const confirm = async () => {
    if (!pending) return;
    await store.replaceAll(pending.data);
    setPending(null);
    await onChanged();
    setNotice(store.persistent === false
      ? { kind: "error", text: "Imported, but this browser would not save it. It will be gone when you close the page." }
      : { kind: "ok", text: "Progress imported." });
  };

  const reset = async () => {
    await store.clear();
    setResetting(false);
    setPending(null);
    await onChanged();
    setNotice({ kind: "ok", text: "All saved progress, answers and experiments were removed from this browser." });
  };

  return (
    <section className="panel data-panel" aria-label="Your progress data">
      <div className="data-head">
        <div>
          <p className="eyebrow">Your progress data</p>
          <strong>Saved only in this browser</strong>
        </div>
        <div className="data-buttons">
          <button onClick={() => void download()}>Export progress</button>
          <button onClick={() => picker.current?.click()}>Import progress…</button>
          <button onClick={() => { setResetting(true); setPending(null); }}>Reset progress…</button>
          <input ref={picker} type="file" accept="application/json,.json" onChange={choose} hidden aria-label="Choose a progress file to import" />
        </div>
      </div>

      <dl className="kv data-kv">
        <span>Challenges opened</span><code>{m.challengesStarted}</code>
        <span>Challenges passed</span><code>{m.challengesPassed}</code>
        <span>Time to first pass</span><code>{minutes(m.msToFirstPass)}</code>
        <span>Visits</span><code>{m.sessions}</code>
        <span>Days you came back</span><code>{m.activeDays}</code>
        <span>Average visit</span><code>{minutes(m.avgSessionMs)}</code>
        <span>Daily loops done</span><code>{m.dailyLoopsCompleted}</code>
        <span>Missions done</span><code>{m.missionsCompleted}</code>
      </dl>

      {pending && (
        <div className="data-confirm" role="alertdialog" aria-label="Replace your progress">
          <p><strong>{pending.fileName}</strong> holds {pending.counts.attempts} {pending.counts.attempts === 1 ? "attempt" : "attempts"}, {pending.counts.lessons} {pending.counts.lessons === 1 ? "lesson" : "lessons"}, {pending.counts.experiments} saved {pending.counts.experiments === 1 ? "experiment" : "experiments"}.</p>
          <p>Importing <strong>replaces</strong> the progress saved in this browser. Export first if you are not sure.</p>
          <div className="data-buttons">
            <button className="primary" onClick={() => void confirm()}>Replace my progress</button>
            <button onClick={() => setPending(null)}>Cancel</button>
          </div>
        </div>
      )}
      {resetting && (
        <div className="data-confirm" role="alertdialog" aria-label="Reset your progress">
          <p>Remove all saved progress, answers and experiments from this browser? This <strong>cannot be undone</strong>. Export first if you are not sure.</p>
          <div className="data-buttons">
            <button className="primary" onClick={() => void reset()}>Remove everything</button>
            <button onClick={() => setResetting(false)}>Cancel</button>
          </div>
        </div>
      )}
      {notice && <p className={`data-notice ${notice.kind}`} role={notice.kind === "error" ? "alert" : "status"}>{notice.text}</p>}
    </section>
  );
}

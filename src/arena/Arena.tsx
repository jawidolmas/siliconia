import { useEffect, useRef, useState } from "react";
import { CATALOG } from "../challenges/catalog";
import { CHECKERS } from "../challenges/checkers";
import { evaluate, revealHint, type Challenge, type Verdict } from "../challenges";
import { attemptFrom, defaultStore, progressFor, summarize, type ProgressData, type ProgressStore } from "../progress";
import { useProgressData } from "../progress/useProgressData";
import { LAB_LABEL, statusOf, STATUS_LABEL, toSubmission, TYPE_LABEL } from "./forms";
import { CheckIcon } from "./icons";
import { ChallengePage } from "./ChallengePage";
import "./arena.css";

const minutes = (ms: number | null) => (ms === null ? "not yet" : ms < 60_000 ? "under a minute" : `${Math.round(ms / 60_000)} min`);

/** What to save when a challenge is opened: remember it for "continue", and note whether it is the first visit. */
function openOps(store: ProgressStore, data: ProgressData, c: Challenge): Promise<void>[] {
  const p = progressFor(data, c);
  const first = p.attempts === 0 && p.hintsRevealed === 0 && !data.events.some((e) => e.name === "challenge_opened" && e.props?.challengeId === c.id);
  return [store.setLastChallenge(c.id), store.recordEvent("challenge_opened", { challengeId: c.id, first })];
}

/** Progress, hints and half-typed answers are saved through the store, so a reload picks up where the learner stopped. */
export function Arena({ onOpenLab, openId, onOpen, store = defaultStore }: { onOpenLab: (lab: string) => void; /** The challenge shown, or null for the list. It comes from the address, so refresh and back work. */ openId: string | null; onOpen: (id: string | null) => void; store?: ProgressStore }) {
  const { data, refresh } = useProgressData(store);
  const announced = useRef<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>({});
  const [verdicts, setVerdicts] = useState<Record<string, Verdict>>({});
  const [draftsLoaded, setDraftsLoaded] = useState(false);

  // Seed the form drafts once, from what was saved.
  useEffect(() => {
    if (data && !draftsLoaded) { setDrafts(data.drafts); setDraftsLoaded(true); }
  }, [data, draftsLoaded]);

  // Whenever a challenge is shown, from the list, a lesson or a reloaded address, it is saved as "last opened" once the saved progress has loaded.
  useEffect(() => {
    if (!openId) { announced.current = null; return; }
    if (!data || announced.current === openId) return;
    const c = CATALOG.find((x) => x.id === openId);
    if (!c) return;
    announced.current = openId;
    void Promise.all(openOps(store, data, c)).then(refresh);
  }, [data, openId, store, refresh]);

  if (!data) return <div className="arena-page"><p className="lede">Loading your progress…</p></div>;

  const progressOf = (c: Challenge) => progressFor(data, c);
  const saved = async (...ops: Promise<void>[]) => { await Promise.all(ops); await refresh(); };

  const openChallenge = (c: Challenge) => onOpen(c.id);

  const open = CATALOG.find((c) => c.id === openId);
  if (open) {
    const progress = progressOf(open);
    const values = drafts[open.id] ?? {};
    const submit = () => {
      let verdict: Verdict;
      let submission: unknown = null;
      try {
        submission = toSubmission(open, values);
        verdict = evaluate(open, submission, CHECKERS);
      } catch (err) {
        verdict = { challengeId: open.id, passed: false, error: err instanceof Error ? err.message : String(err), cases: [], publicPassed: 0, publicTotal: 0, hiddenPassed: 0, hiddenTotal: 0 };
      }
      setVerdicts((v) => ({ ...v, [open.id]: verdict }));
      // A submission the checker could not read is not an attempt at the problem, so it is not saved.
      if (verdict.error) return;
      const ops = [store.saveAttempt(attemptFrom(open.id, verdict, submission, progress.hintsRevealed))];
      if (verdict.passed && !progress.passed) ops.push(store.recordEvent("challenge_passed", { challengeId: open.id, attempts: progress.attempts + 1 }));
      void saved(...ops);
    };
    const hint = () => {
      const next = revealHint(progress, open).progress.hintsRevealed;
      void saved(store.saveHints(open.id, next), store.recordEvent("hint_used", { challengeId: open.id, n: next }));
    };
    return (
      <ChallengePage
        challenge={open} progress={progress} verdict={verdicts[open.id] ?? null} values={values}
        onValues={(v) => { setDrafts((all) => ({ ...all, [open.id]: v })); void store.saveDraft(open.id, v); }}
        onSubmit={submit}
        onHint={hint}
        onBack={() => onOpen(null)}
        onOpenLab={() => onOpenLab(open.lab)}
      />
    );
  }

  const solved = CATALOG.filter((c) => progressOf(c).passed).length;
  const resume = CATALOG.find((c) => c.id === data.lastChallengeId && !progressOf(c).passed);
  const m = summarize(data);
  const reset = () => {
    if (!window.confirm("Remove all saved progress, answers and experiments from this browser? This cannot be undone.")) return;
    setDrafts({}); setVerdicts({});
    void saved(store.clear());
  };

  return (
    <div className="arena-page">
      <header className="arena-head">
        <div>
          <h2>Challenge Arena</h2>
          <p className="lede">Each answer is checked by running the simulator. Some cases are hidden, so a lucky guess is not enough.</p>
        </div>
        <span className="badge">{solved} of {CATALOG.length} solved</span>
      </header>
      {store.persistent === false && (
        <p className="notice" role="status">This browser is not letting the page save anything, so your progress will be lost when you close it.</p>
      )}
      {resume && (
        <button className="resume" onClick={() => openChallenge(resume)}>
          <span className="eyebrow">Continue where you stopped</span>
          <strong>{resume.title}</strong>
        </button>
      )}
      <ul className="arena-list">
        {CATALOG.map((c: Challenge) => {
          const p = progressOf(c);
          const st = statusOf(p.attempts, p.passed);
          return (
            <li key={c.id}>
              <button className={`arena-card ${st}`} onClick={() => openChallenge(c)}>
                <span className="eyebrow">{TYPE_LABEL[c.type] ?? c.type} · {LAB_LABEL[c.lab]}</span>
                <strong>{c.title}</strong>
                <span className="tags">{c.concepts.map((t) => <span key={t} className="tag">{t}</span>)}</span>
                <span className="state">{st === "passed" && <CheckIcon />} {STATUS_LABEL[st]}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <footer className="arena-foot">
        <details>
          <summary>Session summary</summary>
          <dl className="kv">
            <span>Challenges opened</span><code>{m.challengesStarted}</code>
            <span>Challenges passed</span><code>{m.challengesPassed}</code>
            <span>Time to first pass</span><code>{minutes(m.msToFirstPass)}</code>
            <span>Visits</span><code>{m.sessions}</code>
            <span>Latest visit so far</span><code>{minutes(m.lastSessionMs)}</code>
          </dl>
          <p className="fact">Saved only in this browser. Nothing is sent anywhere.</p>
        </details>
        <button onClick={reset}>Reset my progress</button>
      </footer>
    </div>
  );
}
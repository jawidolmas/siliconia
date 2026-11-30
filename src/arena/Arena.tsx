import { useState } from "react";
import { CATALOG } from "../challenges/catalog";
import { CHECKERS } from "../challenges/checkers";
import { evaluate, newProgress, recordAttempt, revealHint, type Challenge, type Progress, type Verdict } from "../challenges";
import { LAB_LABEL, statusOf, STATUS_LABEL, toSubmission, TYPE_LABEL } from "./forms";
import { CheckIcon } from "./icons";
import { ChallengePage } from "./ChallengePage";
import "./arena.css";

interface Entry { progress: Progress; verdict: Verdict | null; values: Record<string, string> }
const fresh = (): Entry => ({ progress: newProgress(), verdict: null, values: {} });

/** Progress lives in memory for now. Saving it comes with accounts in a later step. */
export function Arena({ onOpenLab }: { onOpenLab: (lab: string) => void }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const entry = (id: string) => entries[id] ?? fresh();
  const patch = (id: string, p: Partial<Entry>) => setEntries((all) => ({ ...all, [id]: { ...(all[id] ?? fresh()), ...p } }));

  const open = CATALOG.find((c) => c.id === openId);
  if (open) {
    const e = entry(open.id);
    const submit = () => {
      let verdict: Verdict;
      try {
        verdict = evaluate(open, toSubmission(open, e.values), CHECKERS);
      } catch (err) {
        verdict = { challengeId: open.id, passed: false, error: err instanceof Error ? err.message : String(err), cases: [], publicPassed: 0, publicTotal: 0, hiddenPassed: 0, hiddenTotal: 0 };
      }
      patch(open.id, { verdict, progress: recordAttempt(e.progress, verdict) });
    };
    return (
      <ChallengePage
        challenge={open} progress={e.progress} verdict={e.verdict} values={e.values}
        onValues={(values) => patch(open.id, { values })}
        onSubmit={submit}
        onHint={() => patch(open.id, { progress: revealHint(e.progress, open).progress })}
        onBack={() => setOpenId(null)}
        onOpenLab={() => onOpenLab(open.lab)}
      />
    );
  }

  const solved = CATALOG.filter((c) => entry(c.id).progress.passed).length;
  return (
    <div className="arena-page">
      <header className="arena-head">
        <div>
          <h2>Challenge Arena</h2>
          <p className="lede">Each answer is checked by running the simulator. Some cases are hidden, so a lucky guess is not enough.</p>
        </div>
        <span className="badge">{solved} of {CATALOG.length} solved</span>
      </header>
      <ul className="arena-list">
        {CATALOG.map((c: Challenge) => {
          const p = entry(c.id).progress;
          const st = statusOf(p.attempts, p.passed);
          return (
            <li key={c.id}>
              <button className={`arena-card ${st}`} onClick={() => setOpenId(c.id)}>
                <span className="eyebrow">{TYPE_LABEL[c.type] ?? c.type} · {LAB_LABEL[c.lab]}</span>
                <strong>{c.title}</strong>
                <span className="tags">{c.concepts.map((t) => <span key={t} className="tag">{t}</span>)}</span>
                <span className="state">{st === "passed" && <CheckIcon />} {STATUS_LABEL[st]}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

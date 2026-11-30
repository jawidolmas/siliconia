import type { FormEvent } from "react";
import { solutionUnlocked, MIN_ATTEMPTS_FOR_SOLUTION, visibleHints, type Challenge, type Progress, type Verdict } from "../challenges";
import { caseView, fieldsFor, LAB_LABEL, TYPE_LABEL } from "./forms";
import { ArrowIcon, BackIcon, BulbIcon, LockIcon } from "./icons";
import { VerdictView } from "./VerdictView";

interface Props {
  challenge: Challenge;
  progress: Progress;
  verdict: Verdict | null;
  values: Record<string, string>;
  onValues: (v: Record<string, string>) => void;
  onSubmit: () => void;
  onHint: () => void;
  onBack: () => void;
  onOpenLab: () => void;
}

export function ChallengePage({ challenge: c, progress, verdict, values, onValues, onSubmit, onHint, onBack, onOpenLab }: Props) {
  const fields = fieldsFor(c);
  const hints = visibleHints(progress, c);
  const unlocked = solutionUnlocked(progress, c);
  const submit = (e: FormEvent) => { e.preventDefault(); onSubmit(); };
  const hintsLeft = c.hints.length - progress.hintsRevealed;

  return (
    <div className="arena-page">
      <button className="back" onClick={onBack}><BackIcon /> All challenges</button>
      <header className="arena-head">
        <div>
          <p className="eyebrow">{TYPE_LABEL[c.type] ?? c.type}</p>
          <h2>{c.title}</h2>
        </div>
        <span className="badge">{LAB_LABEL[c.lab]} lab</span>
      </header>
      <p className="prompt">{c.prompt}</p>

      {c.cases.map((k) => {
        const view = caseView(c, k);
        return (
          <section key={k.id} className="panel case-view" aria-label={k.label}>
            <h3>{k.label}</h3>
            {view === null ? (
              <p className="empty">Not shown. Your answer is also tried on this case.</p>
            ) : (
              <>
                {view.code && (<><p className="code-label">{view.codeLabel}</p><pre className="code">{view.code}</pre></>)}
                {view.facts.map((f) => <p key={f} className="fact">{f}</p>)}
              </>
            )}
          </section>
        );
      })}

      <form className="panel answer" onSubmit={submit} aria-label="Your answer">
        <h3>Your answer</h3>
        <div className="fields">
          {fields.map((f) => (
            <label key={f.key} className="field" htmlFor={`f-${f.key}`}>
              <span>{f.label}</span>
              {f.kind === "select" ? (
                <select id={`f-${f.key}`} value={values[f.key] ?? ""} onChange={(e) => onValues({ ...values, [f.key]: e.target.value })}>
                  {f.options!.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              ) : (
                <input id={`f-${f.key}`} type="text" inputMode="text" autoComplete="off" value={values[f.key] ?? ""} onChange={(e) => onValues({ ...values, [f.key]: e.target.value })} />
              )}
              {f.hint && <small>{f.hint}</small>}
            </label>
          ))}
        </div>
        <div className="actions">
          <button type="submit" className="primary">Check answer <ArrowIcon /></button>
          <button type="button" onClick={onOpenLab}>Open the {LAB_LABEL[c.lab]} lab</button>
          <span className="attempts">Attempts: {progress.attempts}</span>
        </div>
      </form>

      {verdict && <VerdictView verdict={verdict} />}

      <section className="panel hints" aria-label="Hints">
        <h3>Hints</h3>
        {hints.length > 0 && (
          <ol>
            {hints.map((h, i) => <li key={i}>{h}</li>)}
          </ol>
        )}
        <button onClick={onHint} disabled={hintsLeft === 0}><BulbIcon /> {hintsLeft === 0 ? "No more hints" : `Show a hint (${hintsLeft} left)`}</button>
      </section>

      <section className="panel solution" aria-label="Editorial solution">
        <h3>Solution</h3>
        {unlocked ? (
          <p>{c.solution}</p>
        ) : (
          <p className="empty"><LockIcon /> Unlocks after you pass, or after you use every hint and make at least {MIN_ATTEMPTS_FOR_SOLUTION} attempts.</p>
        )}
      </section>
    </div>
  );
}

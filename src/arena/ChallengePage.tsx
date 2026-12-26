import { useEffect, useRef, type FormEvent } from "react";
import { solutionUnlocked, MIN_ATTEMPTS_FOR_SOLUTION, visibleHints, type Challenge, type Progress, type Verdict } from "../challenges";
import { Badge } from "../ui-kit/Badge";
import { Button } from "../ui-kit/Button";
import { Panel } from "../ui-kit/Panel";
import { caseView, fieldsFor, LAB_LABEL, TYPE_LABEL } from "./forms";
import { ArrowIcon, BackIcon, BulbIcon, LockIcon } from "./icons";
import { VerdictView } from "./VerdictView";
import "./challenge.css";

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

/** The Challenge page (docs/UI_DESIGN.md section 7): the question and the cases on the left; the answer, the result, hints and solution on the right.
 *  The result sits right under the Check button and is scrolled into view when it arrives. */
export function ChallengePage({ challenge: c, progress, verdict, values, onValues, onSubmit, onHint, onBack, onOpenLab }: Props) {
  const fields = fieldsFor(c);
  const hints = visibleHints(progress, c);
  const unlocked = solutionUnlocked(progress, c);
  const submit = (e: FormEvent) => { e.preventDefault(); onSubmit(); };
  const hintsLeft = c.hints.length - progress.hintsRevealed;
  const shown = c.cases.map((k) => ({ k, view: caseView(c, k) }));
  const hidden = shown.filter((s) => s.view === null).length;

  const result = useRef<HTMLDivElement>(null);
  useEffect(() => { if (verdict) result.current?.scrollIntoView?.({ block: "nearest" }); }, [verdict]);

  return (
    <div className="challenge">
      <header className="challenge-head">
        <Button variant="quiet" onClick={onBack}><BackIcon /> Practice</Button>
        <h2 className="page-title">{c.title}</h2>
        <span className="challenge-meta">{TYPE_LABEL[c.type] ?? c.type}</span>
        <Badge>{`${LAB_LABEL[c.lab]} lab`}</Badge>
      </header>

      <div className="challenge-grid">
        <div className="challenge-col">
          <p className="challenge-prompt">{c.prompt}</p>
          {shown.filter((s) => s.view !== null).map(({ k, view }) => (
            <Panel key={k.id} title={k.label}>
              {view!.code && (<><p className="code-label">{view!.codeLabel}</p>{view!.numbered
                ? <pre className="code numbered">{view!.code.split("\n").map((line, i) => <span key={i}>{line + "\n"}</span>)}</pre>
                : <pre className="code">{view!.code}</pre>}</>)}
              {view!.facts.map((f) => <p key={f} className="fact">{f}</p>)}
            </Panel>
          ))}
          {hidden > 0 && <p className="challenge-note">{hidden} hidden {hidden === 1 ? "case" : "cases"}. Your answer is also tried on {hidden === 1 ? "it" : "them"}.</p>}
        </div>

        <div className="challenge-col">
          <Panel title="Your answer" actions={<span className="challenge-attempts">Attempts: {progress.attempts}</span>}>
            <form onSubmit={submit} aria-label="Your answer">
              <div className="challenge-fields">
                {fields.map((f) => (
                  <label key={f.key} className="challenge-field" htmlFor={`f-${f.key}`}>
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
              <div className="challenge-actions">
                <Button type="submit" variant="primary">Check answer <ArrowIcon /></Button>
                <Button onClick={onOpenLab}>Open the {LAB_LABEL[c.lab]} lab</Button>
              </div>
            </form>
          </Panel>

          {verdict && <div ref={result}><VerdictView verdict={verdict} /></div>}

          <Panel title="Hints" actions={<span className="challenge-attempts">{hintsLeft === 0 ? "None left" : `${hintsLeft} left`}</span>}>
            {hints.length > 0 && <ol className="challenge-hints">{hints.map((h, i) => <li key={i}>{h}</li>)}</ol>}
            <Button onClick={onHint} disabled={hintsLeft === 0}><BulbIcon /> {hintsLeft === 0 ? "No more hints" : "Show a hint"}</Button>
          </Panel>

          <Panel key={unlocked ? "open" : "locked"} title="Solution" collapsible defaultOpen={unlocked} actions={unlocked ? undefined : <span className="challenge-attempts"><LockIcon /> Locked</span>}>
            {unlocked ? <p>{c.solution}</p> : <p className="challenge-locked">Unlocks after you pass, or after you use every hint and make at least {MIN_ATTEMPTS_FOR_SOLUTION} attempts.</p>}
          </Panel>
        </div>
      </div>
    </div>
  );
}

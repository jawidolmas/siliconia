import type { ReactNode } from "react";
import { LAB_LABEL } from "../arena/forms";
import { ArrowIcon, CheckIcon, CrossIcon } from "../arena/icons";
import { Badge } from "../ui-kit/Badge";
import { Button } from "../ui-kit/Button";
import { Help } from "../ui-kit/Help";
import { Panel } from "../ui-kit/Panel";
import { isComplete, stepsDone, STEP_IDS, STEP_MINUTES, TOTAL_MINUTES, type DailyPlan, type ExampleResult, type StepId } from "./index";
import "./daily.css";

export const STEP_NAME: Record<StepId, string> = { recall: "Recall", discover: "Discover", experiment: "Experiment", challenge: "Challenge", explain: "Explain" };
export const MIN_EXPLAIN_CHARS = 10;

export interface DailyViewProps {
  plan: DailyPlan;
  active: StepId;
  onActive(s: StepId): void;
  typed: Record<string, string>;
  onTyped(v: Record<string, string>): void;
  result: ExampleResult | null;
  onCheckRecall(): void;
  text: string;
  onText(s: string): void;
  compared: boolean;
  onCompare(): void;
  onOpenLesson(id: string): void;
  onOpenLab(lab: string): void;
  onOpenChallenge(id: string): void;
}

/** The first step that is not done and has something to do, or the first step. Used once, when the page opens. */
export const firstOpenStep = (plan: DailyPlan): StepId => STEP_IDS.find((s) => !plan.done[s] && plan[s] !== null) ?? STEP_IDS[0];

/** The daily loop (docs/UI_DESIGN.md section 7): one step at a time, a five-dot progress, one task, one button.
 *  Advice only. Any step can be skipped, and the dots go to any step. */
export function DailyView(p: DailyViewProps) {
  const { plan, active } = p;
  const at = STEP_IDS.indexOf(active);
  const answer = plan.recall ? plan.recall.example.asks.map((a) => `${a.label} = ${plan.recall!.example.answer[a.key]}`).join(", ") : "";
  const doneNow = plan.done[active] || (active === "explain" && p.compared);

  // What the step offers as its one task. `acts` says it has a button of its own, so the Next button stays quiet while it does.
  let acts = false;
  let lead: string;
  let body: ReactNode;
  const act = (label: string, onClick: () => void, disabled = false) => (
    <Button variant={doneNow ? "secondary" : "primary"} onClick={onClick} disabled={disabled}>{label} <ArrowIcon /></Button>
  );

  switch (active) {
    case "recall": {
      const r = plan.recall;
      lead = r ? `Bring back ${r.title}` : "Nothing to recall yet";
      if (!r) { body = <p className="daily-note">Pass a challenge and the concept comes back here after a day or more, with a new example each time.</p>; break; }
      const answered = plan.done.recall && !p.result;
      acts = !answered;
      body = (
        <>
          <p>{r.example.prompt}</p>
          <p className="daily-label">{r.example.codeLabel}</p>
          <pre className="daily-code">{r.example.code}</pre>
          <p className="daily-note">{r.example.setup}</p>
          {answered ? (
            <p className="daily-answer">Answered today. The answer was {answer}.</p>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); p.onCheckRecall(); }} aria-label="Recall answer">
              <div className="daily-fields">
                {r.example.asks.map((a) => (
                  <label key={a.key} className="daily-field" htmlFor={`recall-${a.key}`}>
                    <span>{a.label}</span>
                    <input id={`recall-${a.key}`} type="text" autoComplete="off" value={p.typed[a.key] ?? ""} onChange={(e) => p.onTyped({ ...p.typed, [a.key]: e.target.value })} />
                  </label>
                ))}
              </div>
              <Button type="submit" variant={doneNow ? "secondary" : "primary"}>Check <ArrowIcon /></Button>
            </form>
          )}
          {p.result?.error && <p className="daily-note" role="alert">{p.result.error}</p>}
          {p.result && !p.result.error && (
            <p className={`daily-result ${p.result.correct ? "ok" : "bad"}`} role="status">
              {p.result.correct ? <><CheckIcon /> Correct. It will come back later than last time.</> : <><CrossIcon /> Not quite. The answer is {answer}. It will come back tomorrow.</>}
            </p>
          )}
        </>
      );
      break;
    }
    case "discover": {
      const d = plan.discover;
      lead = d ? d.title : "No lesson left";
      if (!d) { body = <p className="daily-note">You have opened or finished every lesson.</p>; break; }
      acts = true;
      body = (<><p>{d.summary}</p>{act(d.revisit ? "Review the lesson" : "Open the lesson", () => p.onOpenLesson(d.lessonId))}<p className="daily-note">{d.minutes} min lesson. Read the first predictions, then come back.</p></>);
      break;
    }
    case "experiment": {
      const x = plan.experiment;
      lead = x ? `Try it in the ${LAB_LABEL[x.lab]} lab` : "No experiment yet";
      if (!x) { body = <p className="daily-note">Open a lesson first. Its lab task shows up here.</p>; break; }
      acts = true;
      body = (<><p>{x.task}</p>{act(`Open the ${LAB_LABEL[x.lab]} lab`, () => p.onOpenLab(x.lab))}</>);
      break;
    }
    case "challenge": {
      const c = plan.challenge;
      lead = c ? c.title : "Every challenge passed";
      if (!c) { body = <p className="daily-note">You have passed everything in the catalog.</p>; break; }
      acts = true;
      body = (<><p>{c.again ? "You have passed this one before. Doing it again keeps it fresh." : "The simulator checks your answer. The step is done when you pass."}</p>{act("Open the challenge", () => p.onOpenChallenge(c.challengeId))}</>);
      break;
    }
    case "explain": {
      const e = plan.explain;
      lead = e ? `Explain ${e.title}` : "Nothing to explain yet";
      if (!e) { body = <p className="daily-note">Once there is a concept to work on, you explain it here.</p>; break; }
      const shown = p.compared || plan.done.explain;
      acts = !shown;
      body = (
        <>
          <p>{e.prompt}</p>
          {!(plan.done.explain && !p.compared) && (
            <textarea className="daily-text" rows={4} aria-label="Your explanation" value={p.text} onChange={(ev) => p.onText(ev.target.value)} disabled={p.compared} placeholder="Write it in your own words. It stays on this screen and is not saved." />
          )}
          {!shown && <Button variant="primary" disabled={p.text.trim().length < MIN_EXPLAIN_CHARS} onClick={p.onCompare}>Compare with a reference explanation <ArrowIcon /></Button>}
          {shown && <div className="daily-answer" role="note"><p className="daily-label">Reference explanation, from a challenge for this concept</p><p>{e.model}</p></div>}
        </>
      );
      break;
    }
  }

  const last = at === STEP_IDS.length - 1;
  const nextQuiet = acts && !doneNow;

  return (
    <div className="daily">
      <div className="daily-head">
        <h2 className="page-title">Daily loop</h2>
        <Help topic="Daily loop">{TOTAL_MINUTES} minutes: recall, discover, experiment, challenge, explain. Do them in order, or only the ones you have time for. Nothing is locked.</Help>
        <Badge status={isComplete(plan) ? "success" : "neutral"}>{`${stepsDone(plan)} of ${STEP_IDS.length} steps today`}</Badge>
      </div>

      {isComplete(plan) && <p className="daily-complete" role="status"><CheckIcon /> You have done today's loop. Come back tomorrow for a fresh set.</p>}

      <ol className="daily-dots" aria-label="Steps">
        {STEP_IDS.map((s, i) => (
          <li key={s}>
            <button type="button" className={`daily-dot${plan.done[s] ? " done" : ""}${s === active ? " on" : ""}`} aria-current={s === active ? "step" : undefined} onClick={() => p.onActive(s)}>
              <span className="daily-circle" aria-hidden="true">{plan.done[s] ? <CheckIcon /> : i + 1}</span>
              <span className="daily-step-name">{STEP_NAME[s]}{plan.done[s] ? <span className="k-sr"> (done)</span> : null}</span>
            </button>
          </li>
        ))}
      </ol>

      <Panel title={`Step ${at + 1} of ${STEP_IDS.length}: ${STEP_NAME[active]}`} actions={doneNow ? <Badge status="success">Done today</Badge> : <span className="daily-time">{STEP_MINUTES[active]} min</span>}>
        <h3 className="daily-lead">{lead}</h3>
        <div className="daily-body">{body}</div>
      </Panel>

      <div className="daily-nav">
        <Button variant="quiet" onClick={() => p.onActive(STEP_IDS[at - 1])} disabled={at === 0}>Back</Button>
        {!last && <Button variant={nextQuiet ? "quiet" : "primary"} onClick={() => p.onActive(STEP_IDS[at + 1])}>{doneNow ? "Next step" : "Skip this step"} <ArrowIcon /></Button>}
      </div>
    </div>
  );
}

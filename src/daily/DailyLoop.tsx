import { useMemo, useState } from "react";
import { LAB_LABEL } from "../arena/forms";
import { ArrowIcon, CheckIcon, CrossIcon } from "../arena/icons";
import { CATALOG } from "../challenges/catalog";
import { CONCEPTS } from "../concepts";
import { useRecordCompletions } from "../instrument/useCompletions";
import { LESSONS } from "../lessons";
import { defaultStore, type ProgressStore } from "../progress";
import { useProgressData } from "../progress/useProgressData";
import { buildDailyPlan, checkExample, dayKey, dayStart, isComplete, stepsDone, STEP_IDS, STEP_MINUTES, TOTAL_MINUTES, type ExampleResult, type StepId } from "./index";
import "../arena/arena.css";
import "./daily.css";

interface Props {
  onOpenLab: (lab: string) => void;
  onOpenChallenge: (id: string) => void;
  onOpenLesson: (id: string) => void;
  store?: ProgressStore;
}

const NAME: Record<StepId, string> = { recall: "Recall", discover: "Discover", experiment: "Experiment", challenge: "Challenge", explain: "Explain" };
const MIN_EXPLAIN_CHARS = 10;

/** The daily loop: five short steps, 19 minutes. Advice only. Every step can be skipped and nothing is locked. */
export function DailyLoop({ onOpenLab, onOpenChallenge, onOpenLesson, store = defaultStore }: Props) {
  const { data, refresh } = useProgressData(store);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [result, setResult] = useState<ExampleResult | null>(null);
  const [text, setText] = useState("");
  const [compared, setCompared] = useState(false);

  const plan = useMemo(() => {
    if (!data) return null;
    const now = new Date();
    return buildDailyPlan({ day: dayKey(now), dayStartMs: dayStart(now), now: now.getTime(), concepts: CONCEPTS, catalog: CATALOG, lessons: LESSONS, data });
  }, [data]);

  useRecordCompletions(store, plan, null, data?.events ?? [], refresh);

  if (!data || !plan) return <div className="arena-page"><p className="lede">Loading your progress…</p></div>;

  const saved = async (...ops: Promise<void>[]) => { await Promise.all(ops); await refresh(); };

  const checkRecall = async () => {
    const r = plan.recall;
    if (!r) return;
    const res = checkExample(r.example, typed);
    setResult(res);
    if (res.error) return;
    await saved(store.recordEvent("recall_answered", { conceptId: r.conceptId, correct: res.correct, day: plan.day, due: r.due }));
  };
  const openLesson = async (id: string) => {
    const first = !data.lessons[id];
    await Promise.all([store.saveLesson(id, { opened: true, predictionsRevealed: [] }), store.recordEvent("lesson_opened", { lessonId: id, first })]);
    onOpenLesson(id);
  };
  const openLab = async (lab: string) => {
    await store.recordEvent("daily_step", { step: "experiment", day: plan.day });
    onOpenLab(lab);
  };
  const compare = async () => {
    setCompared(true);
    await saved(store.recordEvent("daily_step", { step: "explain", day: plan.day, chars: text.trim().length }));
  };

  const n = stepsDone(plan);
  const Status = ({ id }: { id: StepId }) => (plan.done[id] ? <span className="step-state done"><CheckIcon /> Done today</span> : <span className="step-state">{STEP_MINUTES[id]} min</span>);
  const empty = (why: string) => <p className="note">{why}</p>;

  return (
    <div className="arena-page daily">
      <header className="arena-head">
        <div>
          <h2>Daily loop</h2>
          <p className="lede">{TOTAL_MINUTES} minutes: recall, discover, experiment, challenge, explain. Do them in order, or only the ones you have time for.</p>
        </div>
        <span className="badge">{n} of {STEP_IDS.length} steps today</span>
      </header>

      {isComplete(plan) && <p className="panel daily-complete" role="status"><CheckIcon /> You have done today's loop. Come back tomorrow for a fresh set.</p>}

      <ol className="daily-steps">
        <li className={`panel step ${plan.done.recall ? "done" : ""}`}>
          <div className="step-head"><div><p className="eyebrow">1 · {NAME.recall}</p><strong>{plan.recall ? `Bring back ${plan.recall.title}` : "Nothing to recall yet"}</strong></div><Status id="recall" /></div>
          {plan.recall ? (
            <>
              <p className="note">{plan.recall.due ? "This concept is due for revision. The example below is new, and the answer comes from the simulator." : "Nothing is due today, so this is extra practice. The example is new, and the answer comes from the simulator."}</p>
              <p>{plan.recall.example.prompt}</p>
              <p className="code-label">{plan.recall.example.codeLabel}</p>
              <pre className="code">{plan.recall.example.code}</pre>
              <p className="fact">{plan.recall.example.setup}</p>
              {plan.done.recall && !result ? (
                <p className="answer-line">Answered today. The answer was {plan.recall.example.asks.map((a) => `${a.label} = ${plan.recall!.example.answer[a.key]}`).join(", ")}.</p>
              ) : (
                <form onSubmit={(e) => { e.preventDefault(); void checkRecall(); }} aria-label="Recall answer">
                  <div className="fields">
                    {plan.recall.example.asks.map((a) => (
                      <label key={a.key} className="field" htmlFor={`recall-${a.key}`}>
                        {a.label}
                        <input id={`recall-${a.key}`} type="text" autoComplete="off" value={typed[a.key] ?? ""} onChange={(e) => setTyped({ ...typed, [a.key]: e.target.value })} />
                      </label>
                    ))}
                  </div>
                  <button type="submit" className="primary">Check <ArrowIcon /></button>
                </form>
              )}
              {result?.error && <p className="note" role="alert">{result.error}</p>}
              {result && !result.error && (
                <p className={`recall-result ${result.correct ? "ok" : "bad"}`} role="status">
                  {result.correct ? <><CheckIcon /> Correct. It will come back later than last time.</> : <><CrossIcon /> Not quite. The answer is {plan.recall.example.asks.map((a) => `${a.label} = ${plan.recall!.example.answer[a.key]}`).join(", ")}. It will come back tomorrow.</>}
                </p>
              )}
            </>
          ) : empty("Pass a challenge and the concept comes back here after a day or more, with a new example each time.")}
        </li>

        <li className={`panel step ${plan.done.discover ? "done" : ""}`}>
          <div className="step-head"><div><p className="eyebrow">2 · {NAME.discover}</p><strong>{plan.discover ? plan.discover.title : "No lesson left"}</strong></div><Status id="discover" /></div>
          {plan.discover ? (
            <>
              <p>{plan.discover.summary}</p>
              <button className="primary" onClick={() => void openLesson(plan.discover!.lessonId)}>{plan.discover.revisit ? "Review the lesson" : "Open the lesson"} <ArrowIcon /></button>
              <span className="note"> {plan.discover.minutes} min lesson. Read the first predictions, then come back.</span>
            </>
          ) : empty("You have opened or finished every lesson.")}
        </li>

        <li className={`panel step ${plan.done.experiment ? "done" : ""}`}>
          <div className="step-head"><div><p className="eyebrow">3 · {NAME.experiment}</p><strong>{plan.experiment ? `Try it in the ${LAB_LABEL[plan.experiment.lab]} lab` : "No experiment yet"}</strong></div><Status id="experiment" /></div>
          {plan.experiment ? (
            <>
              <p>{plan.experiment.task}</p>
              <button className="primary" onClick={() => void openLab(plan.experiment!.lab)}>Open the {LAB_LABEL[plan.experiment.lab]} lab <ArrowIcon /></button>
            </>
          ) : empty("Open a lesson first. Its lab task shows up here.")}
        </li>

        <li className={`panel step ${plan.done.challenge ? "done" : ""}`}>
          <div className="step-head"><div><p className="eyebrow">4 · {NAME.challenge}</p><strong>{plan.challenge ? plan.challenge.title : "Every challenge passed"}</strong></div><Status id="challenge" /></div>
          {plan.challenge ? (
            <>
              <p>{plan.challenge.again ? "You have passed this one before. Doing it again keeps it fresh." : "The simulator checks your answer. The step is done when you pass."}</p>
              <button className="primary" onClick={() => onOpenChallenge(plan.challenge!.challengeId)}>Open the challenge <ArrowIcon /></button>
            </>
          ) : empty("You have passed everything in the catalog.")}
        </li>

        <li className={`panel step ${plan.done.explain ? "done" : ""}`}>
          <div className="step-head"><div><p className="eyebrow">5 · {NAME.explain}</p><strong>{plan.explain ? `Explain ${plan.explain.title}` : "Nothing to explain yet"}</strong></div><Status id="explain" /></div>
          {plan.explain ? (
            <>
              <p>{plan.explain.prompt}</p>
              {!(plan.done.explain && !compared) && (
                <textarea rows={4} aria-label="Your explanation" value={text} onChange={(e) => setText(e.target.value)} disabled={compared} placeholder="Write it in your own words. It stays on this screen and is not saved." />
              )}
              {!compared && !plan.done.explain && <button className="primary" disabled={text.trim().length < MIN_EXPLAIN_CHARS} onClick={() => void compare()}>Compare with a reference explanation <ArrowIcon /></button>}
              {(compared || plan.done.explain) && (
                <div className="answer-line" role="note"><p className="eyebrow">Reference explanation, from a challenge for this concept</p><p>{plan.explain.model}</p></div>
              )}
            </>
          ) : empty("Once there is a concept to work on, you explain it here.")}
        </li>
      </ol>
    </div>
  );
}

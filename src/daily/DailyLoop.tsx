import { useMemo, useRef, useState } from "react";
import { CATALOG } from "../challenges/catalog";
import { CONCEPTS } from "../concepts";
import { useRecordCompletions } from "../instrument/useCompletions";
import { LESSONS } from "../lessons";
import { defaultStore, type ProgressStore } from "../progress";
import { useProgressData } from "../progress/useProgressData";
import { DailyView, firstOpenStep } from "./DailyView";
import { buildDailyPlan, checkExample, dayKey, dayStart, type ExampleResult, type StepId } from "./index";
import "./daily.css";

interface Props {
  onOpenLab: (lab: string) => void;
  onOpenChallenge: (id: string) => void;
  onOpenLesson: (id: string) => void;
  store?: ProgressStore;
}

/** Loads saved progress and turns clicks into saved events and navigation. What is drawn is `DailyView`. */
export function DailyLoop({ onOpenLab, onOpenChallenge, onOpenLesson, store = defaultStore }: Props) {
  const { data, refresh } = useProgressData(store);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [result, setResult] = useState<ExampleResult | null>(null);
  const [text, setText] = useState("");
  const [compared, setCompared] = useState(false);
  const [picked, setPicked] = useState<StepId | null>(null);
  // The page opens on the first step still to do, and stays on the step the learner chose, so the screen never changes under them.
  const opened = useRef<StepId | null>(null);

  const plan = useMemo(() => {
    if (!data) return null;
    const now = new Date();
    return buildDailyPlan({ day: dayKey(now), dayStartMs: dayStart(now), now: now.getTime(), concepts: CONCEPTS, catalog: CATALOG, lessons: LESSONS, data });
  }, [data]);

  useRecordCompletions(store, plan, null, data?.events ?? [], refresh);

  if (!data || !plan) return <div className="daily"><p className="daily-note">Loading your progress…</p></div>;
  opened.current ??= firstOpenStep(plan);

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

  return (
    <DailyView
      plan={plan} active={picked ?? opened.current} onActive={setPicked}
      typed={typed} onTyped={setTyped} result={result} onCheckRecall={() => void checkRecall()}
      text={text} onText={setText} compared={compared} onCompare={() => void compare()}
      onOpenLesson={(id) => void openLesson(id)} onOpenLab={(l) => void openLab(l)} onOpenChallenge={onOpenChallenge}
    />
  );
}

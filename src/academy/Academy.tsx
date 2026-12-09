import { useState } from "react";
import { CATALOG } from "../challenges/catalog";
import { LAB_LABEL } from "../arena/forms";
import { CheckIcon } from "../arena/icons";
import { CONCEPTS, computeMastery, nextAction, type PathAction } from "../concepts";
import { challengesPassed, lessonStatus, LESSONS, newLessonProgress, nextLessons, revealPrediction, type Lesson, type LessonStatus } from "../lessons";
import { defaultStore, progressFor, type ProgressStore } from "../progress";
import { useProgressData } from "../progress/useProgressData";
import { Dashboard } from "./Dashboard";
import { LessonPage } from "./LessonPage";
import "../arena/arena.css";
import "./academy.css";

const LESSON_STATE: Record<LessonStatus, string> = { new: "Not started", started: "In progress", done: "Done" };

interface Props {
  onOpenLab: (lab: string) => void;
  onOpenChallenge: (id: string) => void;
  /** Open this lesson at once, for example when the daily loop sends the learner to it. */
  initialOpenId?: string | null;
  store?: ProgressStore;
}

/** The lesson list and the lesson player. Progress is saved through the store, like the Arena. */
export function Academy({ onOpenLab, onOpenChallenge, initialOpenId = null, store = defaultStore }: Props) {
  const { data, refresh } = useProgressData(store);
  const [openId, setOpenId] = useState<string | null>(initialOpenId);
  if (!data) return <div className="arena-page"><p className="lede">Loading your progress…</p></div>;

  const passed = new Set(CATALOG.filter((c) => progressFor(data, c).passed).map((c) => c.id));
  const progressOf = (l: Lesson) => data.lessons[l.id] ?? newLessonProgress();
  const statusOf = (l: Lesson) => lessonStatus(l, progressOf(l), passed);
  const saved = async (...ops: Promise<void>[]) => { await Promise.all(ops); await refresh(); };

  const open = LESSONS.find((l) => l.id === openId);
  if (open) {
    return (
      <LessonPage
        lesson={open} progress={progressOf(open)} passed={passed}
        onReveal={(i) => void saved(store.saveLesson(open.id, revealPrediction(progressOf(open), i)))}
        onOpenLab={onOpenLab} onOpenChallenge={onOpenChallenge}
        onBack={() => setOpenId(null)}
      />
    );
  }

  const openLessonPage = (l: Lesson) => {
    const first = !data.lessons[l.id];
    setOpenId(l.id);
    void saved(store.saveLesson(l.id, { opened: true, predictionsRevealed: [] }), store.recordEvent("lesson_opened", { lessonId: l.id, first }));
  };
  const mastery = computeMastery(CONCEPTS, CATALOG, data);
  const ctx = { passed, lessonOpened: (id: string) => data.lessons[id]?.opened === true };
  const follow = (a: PathAction) => {
    if (a.kind === "challenge") return onOpenChallenge(a.challengeId);
    const l = LESSONS.find((x) => x.id === a.lessonId);
    if (l) openLessonPage(l);
  };
  const suggested = nextLessons(LESSONS, statusOf)[0]?.id;
  const done = LESSONS.filter((l) => statusOf(l) === "done").length;

  return (
    <div className="arena-page">
      <header className="arena-head">
        <div>
          <h2>Academy</h2>
          <p className="lede">Short lessons that end in challenges. A lesson is done when you pass its challenges, not when you have read it.</p>
        </div>
        <span className="badge">{done} of {LESSONS.length} lessons done</span>
      </header>
      <Dashboard concepts={CONCEPTS} mastery={mastery} actionFor={(m) => nextAction(m, CATALOG, LESSONS, ctx)} onAction={follow} onPractise={onOpenChallenge} />
      <ul className="arena-list">
        {LESSONS.map((l) => {
          const st = statusOf(l);
          const labs = [...new Set(l.blocks.flatMap((b) => (b.kind === "lab" ? [LAB_LABEL[b.lab]] : [])))].join(", ");
          const isNext = l.id === suggested && st !== "done";
          return (
            <li key={l.id}>
              <button className={`arena-card ${st === "done" ? "passed" : ""} ${isNext ? "suggested" : ""}`} onClick={() => openLessonPage(l)}>
                <span className="eyebrow">{l.minutes} min{labs ? ` · ${labs} lab` : ""}</span>
                <strong>{l.title}</strong>
                <span className="summary">{l.summary}</span>
                <span className="tags">{l.concepts.map((t) => <span key={t} className="tag">{t}</span>)}</span>
                <span className="state">
                  {st === "done" && <CheckIcon />} {isNext && st === "new" ? "Suggested next" : LESSON_STATE[st]} · {challengesPassed(l, passed)} of {l.challenges.length} challenges passed
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
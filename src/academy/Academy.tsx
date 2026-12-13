import { CATALOG } from "../challenges/catalog";
import { CONCEPTS, computeMastery, nextAction, type PathAction } from "../concepts";
import { lessonStatus, LESSONS, newLessonProgress, nextLessons, revealPrediction, type Lesson } from "../lessons";
import { defaultStore, progressFor, type ProgressStore } from "../progress";
import { useProgressData } from "../progress/useProgressData";
import { Dashboard } from "./Dashboard";
import { LearnView } from "./LearnView";
import { LessonPage } from "./LessonPage";
import { groupByTopic, lessonRows } from "./learn";

interface Props {
  onOpenLab: (lab: string) => void;
  onOpenChallenge: (id: string) => void;
  /** The lesson shown, or null for the list. It comes from the address, so refresh and back work. */
  openId: string | null;
  onOpen: (id: string | null) => void;
  store?: ProgressStore;
}

/** The Learn page and the lesson player. Progress is saved through the store, like Practice. */
export function Academy({ onOpenLab, onOpenChallenge, openId, onOpen, store = defaultStore }: Props) {
  const { data, refresh } = useProgressData(store);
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
        onBack={() => onOpen(null)}
      />
    );
  }

  const openLessonPage = (l: Lesson) => {
    const first = !data.lessons[l.id];
    onOpen(l.id);
    void saved(store.saveLesson(l.id, { opened: true, predictionsRevealed: [] }), store.recordEvent("lesson_opened", { lessonId: l.id, first }));
  };
  const mastery = computeMastery(CONCEPTS, CATALOG, data);
  const ctx = { passed, lessonOpened: (id: string) => data.lessons[id]?.opened === true };
  const follow = (a: PathAction) => {
    if (a.kind === "challenge") return onOpenChallenge(a.challengeId);
    const l = LESSONS.find((x) => x.id === a.lessonId);
    if (l) openLessonPage(l);
  };
  const rows = lessonRows(LESSONS, statusOf, passed);
  const suggestedId = nextLessons(LESSONS, statusOf)[0]?.id;
  const suggested = rows.find((r) => r.lesson.id === suggestedId && r.status !== "done") ?? null;

  return (
    <LearnView
      groups={groupByTopic(rows)} done={rows.filter((r) => r.status === "done").length} total={LESSONS.length} suggested={suggested}
      onOpenLesson={openLessonPage}
      concepts={<Dashboard concepts={CONCEPTS} mastery={mastery} actionFor={(m) => nextAction(m, CATALOG, LESSONS, ctx)} onAction={follow} onPractise={onOpenChallenge} />}
    />
  );
}

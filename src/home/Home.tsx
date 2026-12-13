import { useMemo } from "react";
import { useRecordCompletions } from "../instrument/useCompletions";
import type { MissionStepState } from "../mission";
import { defaultStore, type ProgressStore } from "../progress";
import { useProgressData } from "../progress/useProgressData";
import type { HomeAction } from "./actions";
import { HomeView } from "./HomeView";
import { buildHomeView } from "./view";
import "./home.css";

interface Props {
  onOpenLab: (lab: string) => void;
  onOpenChallenge: (id: string) => void;
  onOpenLesson: (id: string) => void;
  onOpenDaily: () => void;
  store?: ProgressStore;
}

/** Loads saved progress and turns clicks into saved events and navigation. What is drawn is `HomeView`. */
export function Home({ onOpenLab, onOpenChallenge, onOpenLesson, onOpenDaily, store = defaultStore }: Props) {
  const { data, refresh } = useProgressData(store);
  const model = useMemo(() => (data ? buildHomeView(data, new Date()) : null), [data]);

  useRecordCompletions(store, model?.daily ?? null, model?.mission ?? null, data?.events ?? [], refresh);

  if (!data || !model) return <div className="home"><p className="home-muted">Loading your progress…</p></div>;

  const openLesson = async (id: string) => {
    const first = !data.lessons[id];
    await Promise.all([store.saveLesson(id, { opened: true, predictionsRevealed: [] }), store.recordEvent("lesson_opened", { lessonId: id, first })]);
    onOpenLesson(id);
  };
  const run = (a: HomeAction) => {
    if (a.kind === "lesson") void openLesson(a.targetId);
    else if (a.kind === "lab") onOpenLab(a.targetId);
    else onOpenChallenge(a.targetId);
  };
  const openMissionStep = async (s: MissionStepState) => {
    if (s.kind === "lab" && s.lab) {
      await store.recordEvent("mission_step", { mission: model.mission.mission.id, week: model.mission.week, step: s.id });
      await refresh();
      onOpenLab(s.lab);
    } else if (s.challengeId) onOpenChallenge(s.challengeId);
  };

  return <HomeView model={model} onRun={run} onMissionStep={(s) => void openMissionStep(s)} onOpenDaily={onOpenDaily} />;
}

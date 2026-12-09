import { useMemo } from "react";
import { LAB_LABEL } from "../arena/forms";
import { ArrowIcon, CheckIcon } from "../arena/icons";
import { CATALOG } from "../challenges/catalog";
import { CONCEPTS } from "../concepts";
import { buildDailyPlan, dayKey, dayStart, isComplete, STEP_IDS, stepsDone } from "../daily";
import { useRecordCompletions } from "../instrument/useCompletions";
import { LESSONS } from "../lessons";
import { buildMissionPlan, MISSIONS, type MissionStepState } from "../mission";
import { defaultStore, type ProgressStore } from "../progress";
import { useProgressData } from "../progress/useProgressData";
import { buildHomeActions, type HomeAction } from "./actions";
import { DataPanel } from "./DataPanel";
import "../arena/arena.css";
import "./home.css";

interface Props {
  onOpenLab: (lab: string) => void;
  onOpenChallenge: (id: string) => void;
  onOpenLesson: (id: string) => void;
  onOpenDaily: () => void;
  store?: ProgressStore;
}

const EYEBROW = { lesson: "Continue learning", lab: "Enter the lab", challenge: "Solve a challenge" } as const;

/** The first screen. Three actions, this week's mission, and today's loop. Advice only: everything else is one click away in the menu. */
export function Home({ onOpenLab, onOpenChallenge, onOpenLesson, onOpenDaily, store = defaultStore }: Props) {
  const { data, refresh } = useProgressData(store);

  const view = useMemo(() => {
    if (!data) return null;
    const now = new Date();
    return {
      actions: buildHomeActions({ concepts: CONCEPTS, catalog: CATALOG, lessons: LESSONS, data }),
      mission: buildMissionPlan({ now, missions: MISSIONS, catalog: CATALOG, data }),
      daily: buildDailyPlan({ day: dayKey(now), dayStartMs: dayStart(now), now: now.getTime(), concepts: CONCEPTS, catalog: CATALOG, lessons: LESSONS, data }),
    };
  }, [data]);

  useRecordCompletions(store, view?.daily ?? null, view?.mission ?? null, data?.events ?? [], refresh);

  if (!data || !view) return <div className="arena-page"><p className="lede">Loading your progress…</p></div>;
  const { actions, mission, daily } = view;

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
      await store.recordEvent("mission_step", { mission: mission.mission.id, week: mission.week, step: s.id });
      await refresh();
      onOpenLab(s.lab);
    } else if (s.challengeId) onOpenChallenge(s.challengeId);
  };

  const cards: (HomeAction | null)[] = [actions.learn, actions.lab, actions.challenge];
  const empty: Record<string, string> = {
    lesson: "You have opened and finished every lesson. Open one from the Academy to review it.",
    challenge: "You have passed every challenge. Open one from the Challenge Arena to try it again.",
  };
  const slots = ["lesson", "lab", "challenge"] as const;

  return (
    <div className="arena-page home">
      <header className="arena-head">
        <div>
          <h2>Home</h2>
          <p className="lede">Three ways in. Pick the one that fits the time you have. Nothing is locked.</p>
        </div>
      </header>

      <section className="home-actions" aria-label="Next steps">
        {cards.map((a, i) => (
          <article key={slots[i]} className="panel home-action">
            <p className="eyebrow">{EYEBROW[slots[i]]}</p>
            {a ? (
              <>
                <strong>{a.title}</strong>
                <p className="note">{a.detail}</p>
                <button className="primary" onClick={() => run(a)}>{a.label} <ArrowIcon /></button>
              </>
            ) : <p className="note">{empty[slots[i]]}</p>}
          </article>
        ))}
      </section>

      <section className="panel mission" aria-label="Weekly mission">
        <div className="mission-head">
          <div>
            <p className="eyebrow">Weekly mission · {mission.daysLeft} {mission.daysLeft === 1 ? "day" : "days"} left this week</p>
            <h3>{mission.mission.title}</h3>
          </div>
          <span className="badge">{mission.doneCount} of {mission.total} steps this week</span>
        </div>
        <p className="mission-story">{mission.mission.story}</p>
        {mission.complete && <p className="mission-complete" role="status"><CheckIcon /> Mission complete. A new mission starts on Monday.</p>}
        <ol className="mission-steps">
          {mission.steps.map((s, i) => (
            <li key={s.id} className={`mission-step ${s.done ? "done" : ""} ${s.current ? "current" : ""}`}>
              <span className="step-no" aria-hidden="true">{s.done ? <CheckIcon /> : i + 1}</span>
              <div className="step-body">
                <strong>{s.title}</strong>
                <p>{s.task}</p>
                {s.challengeTitle && <p className="note">Challenge: {s.challengeTitle}{s.passedBefore && " · passed in an earlier week, pass it again this week to count it"}</p>}
              </div>
              <div className="step-act">
                {s.done && <span className="step-state done"><CheckIcon /> Done this week</span>}
                <button className={s.current ? "primary" : undefined} onClick={() => void openMissionStep(s)}>
                  {s.kind === "lab" ? `Open the ${LAB_LABEL[s.lab ?? mission.mission.lab]} lab` : s.done || s.passedBefore ? "Open again" : "Open the challenge"}
                </button>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="panel home-daily" aria-label="Daily loop">
        <div>
          <p className="eyebrow">Daily loop</p>
          <strong>{isComplete(daily) ? "Today's loop is done" : `${stepsDone(daily)} of ${STEP_IDS.length} steps done today`}</strong>
          <p className="note">Nineteen minutes: recall, discover, experiment, challenge, explain.</p>
        </div>
        <button onClick={onOpenDaily}>Open the daily loop <ArrowIcon /></button>
      </section>

      <DataPanel data={data} store={store} onChanged={refresh} />
    </div>
  );
}

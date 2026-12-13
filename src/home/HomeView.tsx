import { LAB_LABEL } from "../arena/forms";
import { CheckIcon } from "../arena/icons";
import { isComplete, STEP_IDS, stepsDone, TOTAL_MINUTES } from "../daily";
import type { MissionStepState } from "../mission";
import { Badge } from "../ui-kit/Badge";
import { Button } from "../ui-kit/Button";
import { Help } from "../ui-kit/Help";
import { Panel } from "../ui-kit/Panel";
import type { HomeAction } from "./actions";
import type { HomeModel } from "./view";
import "./home.css";

const KICKER = { lesson: "Continue learning", lab: "Enter the lab", challenge: "Solve a challenge" } as const;

export interface HomeViewProps {
  model: HomeModel;
  onRun(a: HomeAction): void;
  onMissionStep(s: MissionStepState): void;
  onOpenDaily(): void;
}

/** The first screen (docs/UI_DESIGN.md section 7): what to do now on the left, today's loop and this week's mission on the right.
 *  It fits a 1366 by 768 screen without scrolling. Text beyond a title is behind a `?`. */
export function HomeView({ model, onRun, onMissionStep, onOpenDaily }: HomeViewProps) {
  const { actions, mission, daily } = model;
  // The lead is the learner's one primary button. A lesson first; when every lesson is finished, a challenge; the lab is always there.
  const lead: HomeAction = actions.learn ?? actions.challenge ?? actions.lab;
  const more: HomeAction[] = [actions.lab, ...(actions.challenge ? [actions.challenge] : [])].filter((a) => a !== lead);
  const done = stepsDone(daily);
  const finished = isComplete(daily);

  return (
    <div className="home">
      <h2 className="page-title">Home</h2>
      <div className="home-grid">
        <Panel title="Next">
          <p className="home-kicker">{KICKER[lead.kind]}</p>
          <h3 className="home-lead">{lead.title}</h3>
          <p className="home-detail">{lead.detail}</p>
          <Button variant="primary" onClick={() => onRun(lead)}>{lead.label}</Button>
          {more.length > 0 && (
            <ul className="home-more" aria-label="Also">
              {more.map((a) => (
                <li key={a.kind}>
                  <span className="home-kicker">{KICKER[a.kind]}</span>
                  <strong className="home-more-title">{a.title}</strong>
                  <Help topic={a.title}>{a.detail}</Help>
                  <Button onClick={() => onRun(a)}>{a.label}</Button>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <div className="home-side">
          <Panel title="Today" actions={<Help topic="Daily loop">{TOTAL_MINUTES} minutes: recall, discover, experiment, challenge, explain. Every step can be skipped.</Help>}>
            <div className="home-today">
              <span className="home-dots" role="img" aria-label={`${done} of ${STEP_IDS.length} steps done today`}>
                {STEP_IDS.map((id) => <span key={id} className={daily.done[id] ? "home-dot on" : "home-dot"}>{daily.done[id] ? <CheckIcon /> : null}</span>)}
              </span>
              <strong className="home-count">{done}/{STEP_IDS.length}</strong>
              <span className="home-grow">{finished ? "Done today" : "steps"}</span>
              <Button onClick={onOpenDaily}>{finished ? "Open again" : done > 0 ? "Continue" : "Start"}</Button>
            </div>
          </Panel>

          <Panel title="Weekly mission" actions={<Badge status={mission.complete ? "success" : "neutral"}>{`${mission.doneCount}/${mission.total}`}</Badge>}>
            <p className="home-mission-title">
              <strong>{mission.mission.title}</strong>
              <Help topic="Mission story">{mission.mission.story}</Help>
              <span className="home-muted">{mission.daysLeft} {mission.daysLeft === 1 ? "day" : "days"} left</span>
            </p>
            {mission.complete && <p className="home-complete" role="status"><CheckIcon /> Mission complete. A new one starts on Monday.</p>}
            <ol className="home-steps">
              {mission.steps.map((s, i) => (
                <li key={s.id} className={s.current ? "home-step current" : "home-step"} aria-current={s.current ? "step" : undefined}>
                  <span className={s.done ? "home-mark done" : "home-mark"} aria-hidden="true">{s.done ? <CheckIcon /> : i + 1}</span>
                  <span className="home-step-title">{s.title}{s.done && <span className="home-tag"> Done</span>}{s.current && <span className="home-tag"> Next</span>}</span>
                  <Help topic={s.title}>
                    {s.task}
                    {s.challengeTitle && <> Challenge: {s.challengeTitle}.{s.passedBefore && " Passed in an earlier week. Pass it again this week to count it."}</>}
                  </Help>
                  <Button variant="quiet" onClick={() => onMissionStep(s)} aria-label={s.kind === "lab" ? `Open the ${LAB_LABEL[s.lab ?? mission.mission.lab]} lab` : `Open the challenge ${s.challengeTitle ?? s.title}`}>Open</Button>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
      </div>
    </div>
  );
}

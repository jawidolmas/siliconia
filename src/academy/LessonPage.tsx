import { CATALOG } from "../challenges/catalog";
import { LAB_LABEL, TYPE_LABEL } from "../arena/forms";
import { ArrowIcon, BackIcon, CheckIcon } from "../arena/icons";
import { challengesPassed, isRevealed, type Block, type Lesson, type LessonProgress } from "../lessons";
import "../arena/arena.css";
import "./academy.css";

interface Props {
  lesson: Lesson;
  progress: LessonProgress;
  /** Ids of the challenges the simulator has passed for this learner. */
  passed: ReadonlySet<string>;
  onReveal: (blockIndex: number) => void;
  onOpenLab: (lab: string) => void;
  onOpenChallenge: (id: string) => void;
  onBack: () => void;
}

function BlockView({ block, index, progress, onReveal, onOpenLab }: { block: Block; index: number; progress: LessonProgress; onReveal: (i: number) => void; onOpenLab: (lab: string) => void }) {
  switch (block.kind) {
    case "text":
      return <div className="lesson-block text">{block.body.split(/\n\s*\n/).map((p, i) => <p key={i}>{p}</p>)}</div>;
    case "code":
      return (
        <div className="lesson-block">
          {block.caption && <p className="code-label">{block.caption}</p>}
          <pre className="code">{block.body}</pre>
        </div>
      );
    case "predict": {
      const shown = isRevealed(progress, index);
      return (
        <section className="panel predict-block" aria-label="Predict first">
          <p className="eyebrow">Predict first</p>
          <p>{block.question}</p>
          {shown ? (
            <p className="answer" role="note">{block.answer}</p>
          ) : (
            <button onClick={() => onReveal(index)}>Show the answer</button>
          )}
        </section>
      );
    }
    case "lab":
      return (
        <section className="panel lab-block" aria-label="Try it in the lab">
          <p className="eyebrow">Try it in the {LAB_LABEL[block.lab]} lab</p>
          <p>{block.task}</p>
          <button onClick={() => onOpenLab(block.lab)}>Open the {LAB_LABEL[block.lab]} lab <ArrowIcon /></button>
        </section>
      );
  }
}

/** Renders a lesson from plain data. Nothing here is graded: the challenges at the end are. */
export function LessonPage({ lesson, progress, passed, onReveal, onOpenLab, onOpenChallenge, onBack }: Props) {
  const done = challengesPassed(lesson, passed);
  return (
    <div className="arena-page">
      <button className="back" onClick={onBack}><BackIcon /> All lessons</button>
      <header className="arena-head">
        <div>
          <h2>{lesson.title}</h2>
          <p className="lede">{lesson.summary}</p>
        </div>
        <span className="badge">{lesson.minutes} min</span>
      </header>
      <div className="lesson-body">
        {lesson.blocks.map((b, i) => <BlockView key={i} block={b} index={i} progress={progress} onReveal={onReveal} onOpenLab={onOpenLab} />)}
      </div>
      <section className="panel practice" aria-label="Challenges that close this lesson">
        <h3>Now prove it</h3>
        <ul>
          {lesson.challenges.map((id) => {
            const c = CATALOG.find((x) => x.id === id);
            if (!c) return null;
            const ok = passed.has(id);
            return (
              <li key={id} className={ok ? "passed" : ""}>
                <span className="status-icon">{ok && <CheckIcon />}</span>
                <span className="name">{c.title}<small>{TYPE_LABEL[c.type] ?? c.type}</small></span>
                <button className={ok ? "" : "primary"} onClick={() => onOpenChallenge(id)}>{ok ? "Open again" : "Open challenge"}</button>
              </li>
            );
          })}
        </ul>
        <p className="note">{done === lesson.challenges.length ? "You passed every challenge, so this lesson is done." : `${done} of ${lesson.challenges.length} passed. The lesson counts as done when you pass them all.`}</p>
      </section>
    </div>
  );
}

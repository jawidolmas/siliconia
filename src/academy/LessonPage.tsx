import { CATALOG } from "../challenges/catalog";
import { LAB_LABEL, TYPE_LABEL } from "../arena/forms";
import { ArrowIcon, BackIcon, CheckIcon } from "../arena/icons";
import { challengesPassed, isRevealed, type Block, type Lesson, type LessonProgress } from "../lessons";
import { Badge } from "../ui-kit/Badge";
import { Button } from "../ui-kit/Button";
import { Panel } from "../ui-kit/Panel";
import "./lesson.css";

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

const anchor = (i: number) => `lesson-block-${i}`;
/** Scrolls inside the page. Not a link: the address bar holds the route, so a `#name` link would leave the lesson. */
const jump = (id: string) => document.getElementById(id)?.scrollIntoView?.({ block: "start" });

export interface OutlineItem { id: string; label: string; done: boolean | null }

/** The parts of a lesson in reading order, for the right column: where to read, what to predict, where to experiment, what proves it. */
export function outlineOf(lesson: Lesson, progress: LessonProgress, passedCount: number): OutlineItem[] {
  const predicts = lesson.blocks.filter((b) => b.kind === "predict").length;
  let n = 0;
  const items: OutlineItem[] = [{ id: "lesson-top", label: "Read", done: null }];
  lesson.blocks.forEach((b, i) => {
    if (b.kind === "predict") items.push({ id: anchor(i), label: predicts > 1 ? `Predict first ${++n}` : "Predict first", done: isRevealed(progress, i) });
    if (b.kind === "lab") items.push({ id: "lesson-lab", label: `Try it in the ${LAB_LABEL[b.lab]} lab`, done: null });
  });
  items.push({ id: "lesson-challenges", label: `Challenges ${passedCount} of ${lesson.challenges.length}`, done: passedCount === lesson.challenges.length });
  return items.filter((it, i, all) => all.findIndex((o) => o.id === it.id) === i);
}

function BlockView({ block, index, progress, onReveal }: { block: Block; index: number; progress: LessonProgress; onReveal: (i: number) => void }) {
  switch (block.kind) {
    case "text":
      return <div className="lesson-text">{block.body.split(/\n\s*\n/).map((p, i) => <p key={i}>{p}</p>)}</div>;
    case "code":
      return (
        <div className="lesson-code">
          {block.caption && <p className="lesson-caption">{block.caption}</p>}
          <pre>{block.body}</pre>
        </div>
      );
    case "predict": {
      const shown = isRevealed(progress, index);
      return (
        <div id={anchor(index)} className="lesson-predict">
          <Panel title="Predict first">
            <p>{block.question}</p>
            {shown ? <p className="lesson-answer" role="note">{block.answer}</p> : <Button onClick={() => onReveal(index)}>Show the answer</Button>}
          </Panel>
        </div>
      );
    }
    case "lab":
      return null; // Shown in the right column, with the other things to do beside the reading.
  }
}

/** The Lesson page (docs/UI_DESIGN.md section 7): a reading column 68 characters wide, and a right column with the outline,
 *  the labs to try and the challenges that close the lesson. "Predict first" stays inline. Nothing here is graded: the challenges are. */
export function LessonPage({ lesson, progress, passed, onReveal, onOpenLab, onOpenChallenge, onBack }: Props) {
  const done = challengesPassed(lesson, passed);
  const labs = lesson.blocks.filter((b): b is Extract<Block, { kind: "lab" }> => b.kind === "lab");
  const outline = outlineOf(lesson, progress, done);
  const nextId = lesson.challenges.find((id) => !passed.has(id) && CATALOG.some((c) => c.id === id));

  return (
    <div className="lesson">
      <header className="lesson-head" id="lesson-top">
        <Button variant="quiet" onClick={onBack}><BackIcon /> Learn</Button>
        <h2 className="page-title">{lesson.title}</h2>
        <span className="lesson-time">{lesson.minutes} min</span>
      </header>

      <div className="lesson-grid">
        <article className="lesson-read" aria-label={lesson.title}>
          <p className="lesson-summary">{lesson.summary}</p>
          {lesson.blocks.map((b, i) => <BlockView key={i} block={b} index={i} progress={progress} onReveal={onReveal} />)}
        </article>

        <aside className="lesson-aside" aria-label="This lesson">
          <Panel title="Outline">
            <ol className="lesson-outline">
              {outline.map((it) => (
                <li key={it.id}>
                  <button type="button" onClick={() => jump(it.id)}>
                    <span className={it.done ? "lesson-mark done" : "lesson-mark"} aria-hidden="true">{it.done ? <CheckIcon /> : null}</span>
                    {it.label}{it.done ? <span className="k-sr"> (done)</span> : null}
                  </button>
                </li>
              ))}
            </ol>
          </Panel>

          {labs.length > 0 && (
            <div id="lesson-lab">
              <Panel title="Try it in the lab">
                <ul className="lesson-list">
                  {labs.map((b, i) => (
                    <li key={i}>
                      <p>{b.task}</p>
                      <Button onClick={() => onOpenLab(b.lab)}>Open the {LAB_LABEL[b.lab]} lab <ArrowIcon /></Button>
                    </li>
                  ))}
                </ul>
              </Panel>
            </div>
          )}

          <div id="lesson-challenges">
            <Panel title="Challenges" actions={<Badge status={done === lesson.challenges.length ? "success" : "neutral"}>{`${done} of ${lesson.challenges.length} passed`}</Badge>}>
              <ul className="lesson-list">
                {lesson.challenges.map((id) => {
                  const c = CATALOG.find((x) => x.id === id);
                  if (!c) return null;
                  const ok = passed.has(id);
                  return (
                    <li key={id} className="lesson-challenge">
                      <span className={ok ? "lesson-mark done" : "lesson-mark"} aria-hidden="true">{ok ? <CheckIcon /> : null}</span>
                      <span className="lesson-challenge-name">{c.title}<small>{TYPE_LABEL[c.type] ?? c.type}{ok ? ", passed" : ""}</small></span>
                      <Button variant={id === nextId ? "primary" : "secondary"} onClick={() => onOpenChallenge(id)} aria-label={`${ok ? "Open again" : "Open"}: ${c.title}`}>{ok ? "Again" : "Open"}</Button>
                    </li>
                  );
                })}
              </ul>
              <p className="lesson-note">{done === lesson.challenges.length ? "Every challenge passed, so this lesson is done." : "The lesson is done when you pass them all."}</p>
            </Panel>
          </div>
        </aside>
      </div>
    </div>
  );
}

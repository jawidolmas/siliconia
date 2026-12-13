import { useState, type ReactNode } from "react";
import type { Lesson } from "../lessons";
import { Badge } from "../ui-kit/Badge";
import { Button } from "../ui-kit/Button";
import { Help } from "../ui-kit/Help";
import { Panel } from "../ui-kit/Panel";
import { Table, type Column } from "../ui-kit/Table";
import { Tabs } from "../ui-kit/Tabs";
import { LESSON_GLYPH, LESSON_STATE, type LessonRow, type TopicGroup } from "./learn";
import "./learn.css";

const TABS = [{ id: "lessons", label: "Lessons" }, { id: "concepts", label: "Concepts" }] as const;

export interface LearnViewProps {
  groups: TopicGroup[];
  done: number;
  total: number;
  /** The lesson to do next, or null when every lesson is done. */
  suggested: LessonRow | null;
  onOpenLesson(l: Lesson): void;
  /** The concepts tab. */
  concepts: ReactNode;
}

/** The Learn page (docs/UI_DESIGN.md section 7): lessons grouped by topic with the suggested lesson beside them, and the concepts as a second tab. */
export function LearnView({ groups, done, total, suggested, onOpenLesson, concepts }: LearnViewProps) {
  const [tab, setTab] = useState<string>("lessons");
  const columns: Column<LessonRow>[] = [
    { key: "title", header: "Lesson", render: (r) => <button type="button" className="learn-open" onClick={(e) => { e.stopPropagation(); onOpenLesson(r.lesson); }}>{r.lesson.title}</button> },
    { key: "min", header: "Time", render: (r) => `${r.lesson.minutes} min` },
    { key: "ch", header: "Challenges", render: (r) => `${r.passed} of ${r.lesson.challenges.length}` },
    { key: "status", header: "Status", render: (r) => <Badge status={r.status === "done" ? "success" : "neutral"} glyph={LESSON_GLYPH[r.status]}>{LESSON_STATE[r.status]}</Badge> },
  ];

  return (
    <div className="learn">
      <div className="learn-head">
        <h2 className="page-title">Learn</h2>
        <Help topic="How lessons work">Short lessons that end in challenges. A lesson is done when you pass its challenges, not when you have read it. Nothing is locked.</Help>
        <Badge status={done === total ? "success" : "neutral"}>{`${done} of ${total} lessons done`}</Badge>
      </div>

      <Tabs label="Learn views" tabs={TABS} value={tab} onChange={setTab}>
        {tab === "lessons" ? (
          <div className="learn-grid">
            <div className="learn-main">
              {groups.map((g) => (
                <section key={g.topic} className="learn-group" aria-label={g.topic}>
                  <h3 className="learn-topic">{g.topic}</h3>
                  <Table caption={`${g.topic} lessons`} columns={columns} rows={g.rows} rowKey={(r) => r.lesson.id} onRowClick={(r) => onOpenLesson(r.lesson)} />
                </section>
              ))}
            </div>
            <aside className="learn-aside" aria-label="Suggested next lesson">
              <Panel title="Suggested next">
                {suggested ? (
                  <>
                    <p className="learn-kicker">{suggested.topic}</p>
                    <h3 className="learn-next">{suggested.lesson.title}</h3>
                    <p className="learn-summary">{suggested.lesson.summary}</p>
                    <p className="learn-meta">{suggested.lesson.minutes} min · {suggested.passed} of {suggested.lesson.challenges.length} challenges passed</p>
                    <Button variant="primary" onClick={() => onOpenLesson(suggested.lesson)}>{suggested.status === "started" ? "Continue the lesson" : "Start the lesson"}</Button>
                  </>
                ) : <p className="learn-summary">Every lesson is done. Open any lesson in the list to review it.</p>}
              </Panel>
            </aside>
          </div>
        ) : concepts}
      </Tabs>
    </div>
  );
}

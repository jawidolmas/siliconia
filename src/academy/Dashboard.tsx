import { CheckIcon } from "../arena/icons";
import { conceptById, recommend, reviewList, type Concept, type ConceptMastery, type PathAction } from "../concepts";
import { Badge } from "../ui-kit/Badge";
import { Button } from "../ui-kit/Button";
import { Panel } from "../ui-kit/Panel";
import { Table, type Column } from "../ui-kit/Table";
import "./learn.css";

const STATE: Record<ConceptMastery["status"], string> = { new: "Not started", learning: "In progress", mastered: "Mastered" };
const GLYPH: Record<ConceptMastery["status"], string> = { new: "○", learning: "◐", mastered: "✓" };

interface Props {
  concepts: Concept[];
  mastery: Record<string, ConceptMastery>;
  actionFor: (c: ConceptMastery) => PathAction | null;
  onAction: (a: PathAction) => void;
  /** Open a challenge to practise again. */
  onPractise: (challengeId: string) => void;
}

const titles = (concepts: Concept[], ids: string[]) => ids.map((id) => conceptById(id, concepts)?.title ?? id).join(", ");

/** The concepts tab of the Learn page: every concept with its state, the suggested next one, and what is worth another look.
 *  It is advice only, and nothing is locked. */
export function Dashboard({ concepts, mastery, actionFor, onAction, onPractise }: Props) {
  const mastered = concepts.filter((c) => mastery[c.id].status === "mastered").length;
  const next = recommend(concepts, mastery)[0];
  const nextM = next ? mastery[next] : null;
  const nextAct = nextM ? actionFor(nextM) : null;
  const review = reviewList(concepts, mastery);

  const columns: Column<Concept>[] = [
    {
      key: "concept", header: "Concept",
      render: (c) => {
        const m = mastery[c.id];
        return (
          <>
            <strong>{c.title}</strong>
            {m.status !== "mastered" && !m.ready && <small className="learn-sub">Best after: {titles(concepts, m.blockedBy)}</small>}
            {m.review && <small className="learn-sub">Worth another look</small>}
          </>
        );
      },
    },
    { key: "status", header: "Status", render: (c) => <Badge status={mastery[c.id].status === "mastered" ? "success" : "neutral"} glyph={GLYPH[mastery[c.id].status]}>{STATE[mastery[c.id].status]}</Badge> },
    { key: "passed", header: "Challenges", render: (c) => `${mastery[c.id].passes} of ${mastery[c.id].required}` },
    {
      key: "act", header: "Next step", align: "right",
      render: (c) => {
        const act = actionFor(mastery[c.id]);
        return act ? <Button variant="quiet" onClick={() => onAction(act)} aria-label={`${act.label}: ${c.title}`}>{act.kind === "lesson" ? "Open lesson" : "Open challenge"}</Button> : null;
      },
    },
  ];

  return (
    <div className="learn-grid">
      <div className="learn-main">
        <div className="learn-count"><Badge status={mastered === concepts.length ? "success" : "neutral"}>{`${mastered} of ${concepts.length} concepts mastered`}</Badge></div>
        <Table caption="Concepts" columns={columns} rows={concepts} rowKey={(c) => c.id} />
      </div>
      <aside className="learn-aside" aria-label="Your path">
        <Panel title="Next concept">
          {nextM ? (
            <>
              <h3 className="learn-next">{nextM.title}</h3>
              <p className="learn-summary">
                {conceptById(next, concepts)!.needs.length === 0 ? "It needs nothing else, so it is a good place to start." : `You have mastered what it needs: ${titles(concepts, conceptById(next, concepts)!.needs)}.`}
                {nextM.status === "learning" && ` You have passed ${nextM.passes} of ${nextM.required} challenges for it.`}
              </p>
              {nextAct && <Button variant="primary" onClick={() => onAction(nextAct)}>{nextAct.label}</Button>}
            </>
          ) : <p className="learn-summary"><CheckIcon /> You have mastered every concept. Revisit any challenge whenever you like.</p>}
        </Panel>
        {review.length > 0 && (
          <Panel title="Worth another look">
            <p className="learn-summary">These passes took three or more attempts. Practise one again to make it stick.</p>
            <ul className="learn-review">
              {review.map((id) => (
                <li key={id}>
                  <span>{mastery[id].title}</span>
                  {mastery[id].weakChallenges.slice(0, 1).map((cid) => <Button key={cid} onClick={() => onPractise(cid)}>Practise again</Button>)}
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </aside>
    </div>
  );
}

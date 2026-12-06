import { CheckIcon } from "../arena/icons";
import { conceptById, recommend, reviewList, type Concept, type ConceptMastery, type PathAction } from "../concepts";
import "../arena/arena.css";
import "./academy.css";

const STATE: Record<ConceptMastery["status"], string> = { new: "Not started", learning: "In progress", mastered: "Mastered" };

interface Props {
  concepts: Concept[];
  mastery: Record<string, ConceptMastery>;
  actionFor: (c: ConceptMastery) => PathAction | null;
  onAction: (a: PathAction) => void;
  /** Open a challenge to practise again. */
  onPractise: (challengeId: string) => void;
}

const titles = (concepts: Concept[], ids: string[]) => ids.map((id) => conceptById(id, concepts)?.title ?? id).join(", ");

/** Where the learner stands: what to do next, what to revise, and every concept with its state. Advice only, nothing is locked. */
export function Dashboard({ concepts, mastery, actionFor, onAction, onPractise }: Props) {
  const mastered = concepts.filter((c) => mastery[c.id].status === "mastered").length;
  const next = recommend(concepts, mastery)[0];
  const nextM = next ? mastery[next] : null;
  const nextAction = nextM ? actionFor(nextM) : null;
  const review = reviewList(concepts, mastery);

  return (
    <section className="panel path" aria-label="Your path">
      <div className="path-head">
        <h3>Your path</h3>
        <span className="badge">{mastered} of {concepts.length} concepts mastered</span>
      </div>

      {nextM ? (
        <div className="next-concept">
          <p className="eyebrow">Suggested next concept</p>
          <strong>{nextM.title}</strong>
          <p>
            {conceptById(next, concepts)!.needs.length === 0 ? "It needs nothing else, so it is a good place to start." : `You have mastered what it needs: ${titles(concepts, conceptById(next, concepts)!.needs)}.`}
            {nextM.status === "learning" && ` You have passed ${nextM.passes} of ${nextM.required} challenges for it.`}
          </p>
          {nextAction && <button className="primary" onClick={() => onAction(nextAction)}>{nextAction.label}</button>}
        </div>
      ) : (
        <p className="next-concept">You have mastered every concept. Revisit any challenge whenever you like.</p>
      )}

      {review.length > 0 && (
        <div className="review-list">
          <p className="eyebrow">Worth another look</p>
          <p className="note">These passes took three or more attempts. Practise one again to make it stick.</p>
          <ul>
            {review.map((id) => (
              <li key={id}>
                <span className="name">{mastery[id].title}</span>
                {mastery[id].weakChallenges.slice(0, 1).map((cid) => <button key={cid} onClick={() => onPractise(cid)}>Practise again</button>)}
              </li>
            ))}
          </ul>
        </div>
      )}

      <details className="concept-map">
        <summary>All concepts</summary>
        <ul className="concept-list">
          {concepts.map((c) => {
            const m = mastery[c.id];
            const act = actionFor(m);
            return (
              <li key={c.id} className={m.status}>
                <span className="status-icon">{m.status === "mastered" && <CheckIcon />}</span>
                <span className="name">
                  {c.title}
                  <small>
                    {STATE[m.status]} · {m.passes} of {m.required} challenges passed
                    {m.review && " · worth another look"}
                    {m.status !== "mastered" && !m.ready && ` · best after: ${titles(concepts, m.blockedBy)}`}
                  </small>
                </span>
                {act && <button title={act.label} onClick={() => onAction(act)}>{act.kind === "lesson" ? "Open lesson" : "Open challenge"}</button>}
              </li>
            );
          })}
        </ul>
      </details>
    </section>
  );
}

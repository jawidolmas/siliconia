import type { Verdict } from "../challenges";
import { verdictSummary } from "./forms";
import { CheckIcon, CrossIcon } from "./icons";

/** The result of Check answer. A word and an icon say pass or fail, never colour alone. */
export function VerdictView({ verdict }: { verdict: Verdict }) {
  return (
    <section className={`verdict ${verdict.passed ? "verdict-pass" : "verdict-fail"}`} role="status" aria-live="polite" aria-label="Result">
      <h3>
        <span className="status-icon">{verdict.passed ? <CheckIcon /> : <CrossIcon />}</span>
        {verdictSummary(verdict)}
      </h3>
      {!verdict.error && (
        <ul className="case-list">
          {verdict.cases.map((c) => (
            <li key={c.id} className={c.passed ? "case ok" : "case bad"}>
              <div className="case-head">
                <span className="status-icon">{c.passed ? <CheckIcon /> : <CrossIcon />}</span>
                <strong>{c.label}</strong>
                <span className="case-state">{c.passed ? "Passed" : "Failed"}{c.visibility === "hidden" ? " (hidden)" : ""}</span>
              </div>
              {c.detail?.expected && <p className="kv"><span>Expected</span><code>{c.detail.expected}</code></p>}
              {c.detail?.actual && <p className="kv"><span>Your answer gave</span><code>{c.detail.actual}</code></p>}
              {c.detail?.note && <p className="kv"><span>Note</span><code>{c.detail.note}</code></p>}
              {c.detail?.trace && (
                <details>
                  <summary>Execution trace ({c.detail.trace.length} lines)</summary>
                  <pre className="trace">{c.detail.trace.join("\n")}</pre>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

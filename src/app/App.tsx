import { useEffect, useState } from "react";
import { LabShell } from "../ui-kit/LabShell";
import { labs, plannedLabs } from "../labs/registry";
import { Arena } from "../arena/Arena";
import { defaultStore } from "../progress";
import { destinations } from "./nav";

export function App() {
  useEffect(() => { void defaultStore.recordEvent("session_start"); }, []);
  const [dest, setDest] = useState("lab");
  const [labId, setLabId] = useState(labs[0].id);
  const current = destinations.find((d) => d.id === dest)!;
  const lab = labs.find((l) => l.id === labId)!;

  return (
    <div className="app">
      <nav className="rail" aria-label="Main">
        <div className="brand">Siliconia Lab</div>
        {destinations.map((d) => (
          <button key={d.id} className={d.id === dest ? "nav active" : "nav"} onClick={() => setDest(d.id)} aria-current={d.id === dest ? "page" : undefined}>
            <span>{d.title}</span>
            {!d.live && <small>{d.phase}</small>}
          </button>
        ))}
      </nav>
      <main>
        {current.id === "lab" ? (
          <div className="lab-layout">
            <aside className="lab-list" aria-label="Labs">
              <h3>Labs</h3>
              {labs.map((l) => (
                <button key={l.id} className={l.id === labId ? "nav active" : "nav"} onClick={() => setLabId(l.id)}>{l.title}</button>
              ))}
              {plannedLabs.map((p) => (
                <button key={p.id} className="nav planned" disabled>
                  <span>{p.title}</span><small>{p.phase}</small>
                </button>
              ))}
            </aside>
            <LabShell key={lab.id} lab={lab} />
          </div>
        ) : current.id === "challenges" ? (
          <Arena onOpenLab={(id) => { if (labs.some((l) => l.id === id)) setLabId(id); setDest("lab"); }} />
        ) : (
          <div className="placeholder">
            <h2>{current.title}</h2>
            <p>{current.blurb}.</p>
            <p>Planned for {current.phase} of the roadmap.</p>
          </div>
        )}
      </main>
    </div>
  );
}
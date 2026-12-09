import { useEffect, useState } from "react";
import { LabShell } from "../ui-kit/LabShell";
import { labs, plannedLabs } from "../labs/registry";
import { Academy } from "../academy/Academy";
import { Arena } from "../arena/Arena";
import { DailyLoop } from "../daily/DailyLoop";
import { Home } from "../home/Home";
import { trackSession } from "../instrument";
import { defaultStore } from "../progress";
import { Landing } from "../landing/Landing";
import { destinations } from "./nav";

/** The landing page is the address without a hash. The app is `#app`, so refresh and the back button both work. */
const inApp = () => window.location.hash === "#app";

export function App() {
  const [entered, setEntered] = useState(inApp);
  useEffect(() => {
    const sync = () => setEntered(inApp());
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  useEffect(() => { void defaultStore.recordEvent("session_start"); }, []);
  useEffect(() => trackSession(defaultStore), []);
  const [dest, setDest] = useState("home");
  const [labId, setLabId] = useState(labs[0].id);
  // Set when a lesson sends the learner to a challenge. Clicking any menu item clears it.
  const [challengeTarget, setChallengeTarget] = useState<string | null>(null);
  // Set when the daily loop sends the learner to a lesson. Clicking any menu item clears it.
  const [lessonTarget, setLessonTarget] = useState<string | null>(null);
  const goLab = (id: string) => { if (labs.some((l) => l.id === id)) setLabId(id); setDest("lab"); };
  const current = destinations.find((d) => d.id === dest)!;
  const lab = labs.find((l) => l.id === labId)!;

  if (!entered) return <Landing onEnter={() => { window.location.hash = "app"; }} />;

  return (
    <div className="app">
      <nav className="rail" aria-label="Main">
        <button className="brand brand-link" onClick={() => { window.location.hash = ""; }} aria-label="Siliconia home page">Siliconia Lab</button>
        {destinations.map((d) => (
          <button key={d.id} className={d.id === dest ? "nav active" : "nav"} onClick={() => { setDest(d.id); setChallengeTarget(null); setLessonTarget(null); }} aria-current={d.id === dest ? "page" : undefined}>
            <span>{d.title}</span>
            {!d.live && <small>{d.phase}</small>}
          </button>
        ))}
      </nav>
      <main>
        {current.id === "home" ? (
          <Home
            onOpenLab={goLab}
            onOpenChallenge={(id) => { setChallengeTarget(id); setDest("challenges"); }}
            onOpenLesson={(id) => { setLessonTarget(id); setDest("academy"); }}
            onOpenDaily={() => { setChallengeTarget(null); setLessonTarget(null); setDest("daily"); }}
          />
        ) : current.id === "lab" ? (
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
          <Arena key={challengeTarget ?? "list"} initialOpenId={challengeTarget} onOpenLab={goLab} />
        ) : current.id === "daily" ? (
          <DailyLoop
            onOpenLab={goLab}
            onOpenChallenge={(id) => { setChallengeTarget(id); setDest("challenges"); }}
            onOpenLesson={(id) => { setLessonTarget(id); setDest("academy"); }}
          />
        ) : current.id === "academy" ? (
          <Academy key={lessonTarget ?? "list"} initialOpenId={lessonTarget} onOpenLab={goLab} onOpenChallenge={(id) => { setChallengeTarget(id); setDest("challenges"); }} />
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
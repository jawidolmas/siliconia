import { useEffect, useRef, useState } from "react";
import { labs } from "../labs/registry";
import { CATALOG } from "../challenges/catalog";
import { LESSONS } from "../lessons";
import { Academy } from "../academy/Academy";
import { Arena } from "../arena/Arena";
import { DailyLoop } from "../daily/DailyLoop";
import { Home } from "../home/Home";
import { trackSession } from "../instrument";
import { defaultStore } from "../progress";
import { Landing } from "../landing/Landing";
import { LabPage } from "./LabPage";
import { DebuggerPage } from "../debugger/ui/DebuggerPage";
import { Settings } from "./Settings";
import { TopBar } from "./TopBar";
import { pageTitle } from "./nav";
import { navigate, parseHash, type Route } from "./route";

const known = (list: readonly { id: string }[], id: string | null) => (id !== null && list.some((x) => x.id === id) ? id : null);

export function App() {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const sync = () => setRoute(parseHash(window.location.hash));
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  useEffect(() => { void defaultStore.recordEvent("session_start"); }, []);
  useEffect(() => trackSession(defaultStore), []);
  useEffect(() => { document.title = pageTitle(route); }, [route]);

  // A new page starts at the top. Opening another lesson or challenge counts as a new page too.
  const main = useRef<HTMLElement>(null);
  const place = route.page === "learn" ? `learn/${route.lessonId}` : route.page === "practice" ? `practice/${route.challengeId}` : route.page;
  useEffect(() => { main.current?.scrollTo(0, 0); }, [place]);

  // Challenges and lessons name the debugger as their lab, but it has its own page.
  const goLab = (id: string) => navigate(id === "debugger" ? { page: "debugger" } : { page: "lab", labId: known(labs, id) });
  const goChallenge = (id: string) => navigate({ page: "practice", challengeId: id });
  const goLesson = (id: string) => navigate({ page: "learn", lessonId: id });

  if (route.page === "landing") return <Landing onEnter={() => navigate({ page: "home" })} />;

  return (
    <div className="app">
      <TopBar route={route} />
      <main ref={main}>
        {route.page === "home" ? (
          <Home onOpenLab={goLab} onOpenChallenge={goChallenge} onOpenLesson={goLesson} onOpenDaily={() => navigate({ page: "daily" })} />
        ) : route.page === "daily" ? (
          <DailyLoop onOpenLab={goLab} onOpenChallenge={goChallenge} onOpenLesson={goLesson} />
        ) : route.page === "lab" ? (
          <LabPage labId={route.labId} onSelect={goLab} />
        ) : route.page === "debugger" ? (
          <DebuggerPage />
        ) : route.page === "learn" ? (
          <Academy openId={known(LESSONS, route.lessonId)} onOpen={(id) => navigate({ page: "learn", lessonId: id })} onOpenLab={goLab} onOpenChallenge={goChallenge} />
        ) : route.page === "practice" ? (
          <Arena openId={known(CATALOG, route.challengeId)} onOpen={(id) => navigate({ page: "practice", challengeId: id })} onOpenLab={goLab} />
        ) : (
          <Settings />
        )}
      </main>
    </div>
  );
}

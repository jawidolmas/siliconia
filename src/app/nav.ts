export interface Destination {
  id: string;
  title: string;
  blurb: string;
  phase: string; // roadmap phase it ships in
  live: boolean;
}

export const destinations: Destination[] = [
  { id: "home", title: "Home", blurb: "Your next steps and this week's mission", phase: "Phase 3", live: true },
  { id: "lab", title: "Interactive Lab", blurb: "Explore and simulate hardware", phase: "Phase 1", live: true },
  { id: "daily", title: "Daily loop", blurb: "A 19-minute routine of recall, lesson, lab, challenge and explanation", phase: "Phase 3", live: true },
  { id: "academy", title: "Academy", blurb: "Structured learning paths", phase: "Phase 2", live: true },
  { id: "challenges", title: "Challenge Arena", blurb: "Solve engineering problems", phase: "Phase 2", live: true },
  { id: "projects", title: "Projects", blurb: "Build real hardware systems", phase: "Phase 5", live: false },
  { id: "interview", title: "Interview Studio", blurb: "Architecture and RTL interviews", phase: "Phase 4", live: false },
  { id: "mastery", title: "Mastery", blurb: "Progress, revision and skills", phase: "Phase 3", live: false },
];
import type { ProgressData } from "./types";

export interface ChallengeMetrics { attempts: number; hints: number; passed: boolean; attemptsToFirstPass: number | null }
export interface Metrics {
  sessions: number;
  challengesStarted: number;
  challengesPassed: number;
  firstStartedAt: number | null;
  firstPassedAt: number | null;
  /** From the first time any challenge was opened to the first pass. */
  msToFirstPass: number | null;
  /** From the latest session_start to the last thing the learner did after it. */
  lastSessionMs: number | null;
  /** Active length of each visit that reported one (a `session_end` event), oldest first. Time in a hidden tab is not counted. */
  sessionMs: number[];
  avgSessionMs: number | null;
  /** Local calendar days on which a visit started. */
  activeDays: number;
  /** Days on which the daily loop was completed, each counted once. */
  dailyLoopsCompleted: number;
  /** Weekly missions completed, each mission and week counted once. */
  missionsCompleted: number;
  perChallenge: Record<string, ChallengeMetrics>;
}

/** The roadmap's activation numbers, computed from saved data only. Raw time on site is not tracked. */
export function summarize(d: ProgressData): Metrics {
  const per: Record<string, ChallengeMetrics> = {};
  const row = (id: string) => (per[id] ??= { attempts: 0, hints: 0, passed: false, attemptsToFirstPass: null });
  const started: number[] = [];
  for (const a of d.attempts) {
    const m = row(a.challengeId);
    m.attempts++;
    if (a.passed && m.attemptsToFirstPass === null) { m.passed = true; m.attemptsToFirstPass = m.attempts; }
    started.push(a.at);
  }
  for (const [id, n] of Object.entries(d.hints)) if (n > 0) row(id).hints = n;
  for (const e of d.events) {
    if (e.name !== "challenge_opened" || typeof e.props?.challengeId !== "string") continue;
    row(e.props.challengeId);
    started.push(e.at);
  }
  const passTimes = d.attempts.filter((a) => a.passed).map((a) => a.at);
  const firstStartedAt = started.length ? Math.min(...started) : null;
  const firstPassedAt = passTimes.length ? Math.min(...passTimes) : null;

  const starts = d.events.filter((e) => e.name === "session_start").map((e) => e.at);
  let lastSessionMs: number | null = null;
  if (starts.length) {
    const s = Math.max(...starts);
    const after = [...d.events.map((e) => e.at), ...d.attempts.map((a) => a.at)].filter((t) => t >= s);
    lastSessionMs = Math.max(...after) - s;
  }

  // A visit's length is the largest `session_end` it reported. Each report is the total so far, so the last one wins.
  const ordered = [...starts].sort((a, b) => a - b);
  const ends = d.events.filter((e) => e.name === "session_end" && typeof e.props?.ms === "number" && Number.isFinite(e.props.ms) && e.props.ms >= 0);
  const sessionMs: number[] = [];
  ordered.forEach((s, i) => {
    const next = ordered[i + 1] ?? Infinity;
    const inside = ends.filter((e) => e.at >= s && e.at < next).map((e) => e.props!.ms as number);
    if (inside.length) sessionMs.push(Math.max(...inside));
  });
  const localDay = (ms: number) => { const t = new Date(ms); return `${t.getFullYear()}-${t.getMonth() + 1}-${t.getDate()}`; };
  const named = (name: string, key: (e: ProgressData["events"][number]) => string | null) =>
    new Set(d.events.filter((e) => e.name === name).map(key).filter((k): k is string => k !== null)).size;

  return {
    sessions: starts.length,
    challengesStarted: Object.keys(per).length,
    challengesPassed: Object.values(per).filter((m) => m.passed).length,
    firstStartedAt, firstPassedAt,
    msToFirstPass: firstStartedAt !== null && firstPassedAt !== null ? Math.max(0, firstPassedAt - firstStartedAt) : null,
    lastSessionMs,
    sessionMs,
    avgSessionMs: sessionMs.length ? Math.round(sessionMs.reduce((a, b) => a + b, 0) / sessionMs.length) : null,
    activeDays: new Set(starts.map(localDay)).size,
    dailyLoopsCompleted: named("daily_complete", (e) => (typeof e.props?.day === "string" ? e.props.day : null)),
    missionsCompleted: named("mission_complete", (e) => (typeof e.props?.mission === "string" && typeof e.props?.week === "string" ? `${e.props.mission}:${e.props.week}` : null)),
    perChallenge: per,
  };
}

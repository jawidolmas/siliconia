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
  return {
    sessions: starts.length,
    challengesStarted: Object.keys(per).length,
    challengesPassed: Object.values(per).filter((m) => m.passed).length,
    firstStartedAt, firstPassedAt,
    msToFirstPass: firstStartedAt !== null && firstPassedAt !== null ? Math.max(0, firstPassedAt - firstStartedAt) : null,
    lastSessionMs,
    perChallenge: per,
  };
}

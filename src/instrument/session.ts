import type { ProgressStore } from "../progress/types";

/** The longest single stretch of visible time that counts. A tab left open on screen all night must not look like a long visit. */
export const MAX_STRETCH_MS = 30 * 60_000;
/** A report is saved only when the visit has grown by this much since the last one, so switching tabs does not flood the event log. */
export const MIN_REPORT_STEP_MS = 5_000;
/** Visits shorter than this are not reported at all. */
export const MIN_REPORT_MS = 1_000;

/** Counts the time a visit was actually on screen. Pure, so it can be tested without a browser. */
export class SessionClock {
  private active = 0;
  private since: number | null;
  constructor(now: number, visible = true) { this.since = visible ? now : null; }

  /** The page was hidden. The stretch that just ended is added, capped at `MAX_STRETCH_MS`. */
  pause(now: number): void {
    if (this.since === null) return;
    this.active += Math.min(Math.max(0, now - this.since), MAX_STRETCH_MS);
    this.since = null;
  }
  /** The page became visible again. */
  resume(now: number): void { if (this.since === null) this.since = now; }
  /** Active milliseconds so far, counting a stretch that is still open. */
  elapsed(now: number): number {
    return Math.round(this.active + (this.since === null ? 0 : Math.min(Math.max(0, now - this.since), MAX_STRETCH_MS)));
  }
}

/** The small part of a page this needs, so tests can pass a stand-in. `document` and `window` fit. */
export interface Listenable {
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}
export interface PageLike extends Listenable { visibilityState: string }

/**
 * Saves a `session_end` event with the active length of this visit whenever the page is hidden or closed.
 * Each report is the total so far, so the last one of a visit is its length. Returns a function that stops tracking.
 */
export function trackSession(store: ProgressStore, doc: PageLike = document, win: Listenable = window, now: () => number = Date.now): () => void {
  const clock = new SessionClock(now(), doc.visibilityState !== "hidden");
  let reported = 0;
  const report = () => {
    const ms = clock.elapsed(now());
    if (ms < MIN_REPORT_MS || (reported > 0 && ms - reported < MIN_REPORT_STEP_MS)) return;
    reported = ms;
    void store.recordEvent("session_end", { ms });
  };
  const onVisibility = () => {
    if (doc.visibilityState === "hidden") { clock.pause(now()); report(); } else clock.resume(now());
  };
  const onHide = () => { clock.pause(now()); report(); };
  doc.addEventListener("visibilitychange", onVisibility);
  win.addEventListener("pagehide", onHide);
  return () => {
    doc.removeEventListener("visibilitychange", onVisibility);
    win.removeEventListener("pagehide", onHide);
  };
}

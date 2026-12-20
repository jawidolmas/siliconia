/** Pure state helpers for the CPU lab's optional 3D architectural intro (issue #5).
 *  Kept free of CPU simulation state: the intro is a structural illustration only. */

export const INTRO_DURATION_MS = 3800;
export const INTRO_STORAGE_KEY = "siliconia:cpu-intro-seen";

export interface IntroStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function readIntroSeen(storage?: IntroStorage | null): boolean {
  const s = storage === undefined ? defaultStorage() : storage;
  if (!s) return false;
  try {
    return s.getItem(INTRO_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function markIntroSeen(storage?: IntroStorage | null): void {
  const s = storage === undefined ? defaultStorage() : storage;
  if (!s) return;
  try {
    s.setItem(INTRO_STORAGE_KEY, "1");
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

function defaultStorage(): IntroStorage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** Auto-play the intro once per browser session, never when reduced motion is requested,
 *  and never during server-side / static rendering. */
export function shouldAutoPlayIntro(opts: { reducedMotion: boolean; seen: boolean; isBrowser: boolean }): boolean {
  return opts.isBrowser && !opts.reducedMotion && !opts.seen;
}

/** Returns true for any single key press that should skip the intro.
 *  Pure modifier keys and Tab are ignored so assistive navigation and shortcuts stay intact. */
export function isSkipKey(key: string): boolean {
  if (!key) return false;
  return key !== "Shift" && key !== "Control" && key !== "Alt" && key !== "Meta" && key !== "Tab";
}

export interface KeyTargetLike {
  closest?(selector: string): unknown;
}

export interface KeyEventLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  target?: KeyTargetLike | EventTarget | null;
}

/** True when a keydown event should skip the open intro.
 *  Only skips when focus is on the page itself (body/root) or inside `.cpu-intro`,
 *  so typing in the assembly editor or operating other controls is never swallowed. */
export function shouldSkipKeyEvent(
  e: KeyEventLike,
  body?: KeyTargetLike | EventTarget | null,
  root?: KeyTargetLike | EventTarget | null,
): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey || !isSkipKey(e.key)) return false;
  const t = e.target;
  if (!t) return true;
  if ((body && t === body) || (root && t === root)) return true;
  const closest = (t as KeyTargetLike).closest;
  return typeof closest === "function" ? Boolean(closest.call(t, ".cpu-intro")) : false;
}

/** True only when reduced motion transitions from off to on while the intro is open.
 *  Ensures manual replay under reduced motion stays open on the first click. */
export function shouldCutOnMotionChange(opts: { wasReduced: boolean; reducedMotion: boolean; showIntro: boolean }): boolean {
  return opts.reducedMotion && !opts.wasReduced && opts.showIntro;
}

/** Keys that work the same in every lab: Space play or pause, Right step, Left back, R restart. */
export type Shortcut = "toggle" | "step" | "back" | "reset";

export interface KeyLike {
  key: string;
  ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean;
  /** The element that had focus. Read-only; anything with a tag name and attributes works. */
  target?: unknown;
}

interface Focused { tagName?: string; isContentEditable?: boolean; getAttribute?(name: string): string | null }

const TYPING = new Set(["INPUT", "TEXTAREA", "SELECT"]);
const ACTIVATES_ON_SPACE = new Set(["BUTTON", "A", "SUMMARY"]);
const OWN_ARROWS = new Set(["tab", "separator", "slider"]);

/** Which shortcut a key press means, or null when the key belongs to whatever has focus (typing, a button, a tab list). */
export function shortcutFor(e: KeyLike): Shortcut | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  const t = (e.target ?? null) as Focused | null;
  const tag = (t?.tagName ?? "").toUpperCase();
  const role = t?.getAttribute?.("role") ?? "";
  if (TYPING.has(tag) || t?.isContentEditable) return null;
  switch (e.key) {
    case " ": return ACTIVATES_ON_SPACE.has(tag) || role === "tab" ? null : "toggle";
    case "ArrowRight": return OWN_ARROWS.has(role) ? null : "step";
    case "ArrowLeft": return OWN_ARROWS.has(role) ? null : "back";
    case "r": case "R": return "reset";
    default: return null;
  }
}

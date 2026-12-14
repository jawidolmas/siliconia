/** Where a popover goes, in screen coordinates. Pure, so it can be tested without a browser. */
export interface Box { left: number; top: number; right: number; bottom: number }
export type Align = "left" | "right";

/** Below the button and lined up with its left (or right) edge. It moves left or right to stay on screen, and flips above the button when there is no room below. */
export function placePopover(anchor: Box, size: { w: number; h: number }, view: { w: number; h: number }, align: Align = "left", gap = 4, margin = 8): { left: number; top: number } {
  const wanted = align === "right" ? anchor.right - size.w : anchor.left;
  const left = Math.max(margin, Math.min(wanted, view.w - size.w - margin));
  const below = anchor.bottom + gap;
  if (below + size.h <= view.h - margin) return { left, top: below };
  const above = anchor.top - gap - size.h;
  if (above >= margin) return { left, top: above };
  return { left, top: Math.max(margin, view.h - size.h - margin) };
}

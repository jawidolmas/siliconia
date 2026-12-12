import { useSyncExternalStore } from "react";
import { BOARD_H, BOARD_W, disconnect, removePart, type Board } from "./model";

/** One end of a wire: output pin `i` when `out`, otherwise input pin `i`. */
export interface End { id: number; i: number; out: boolean }
export type Sel = { part: number } | { wire: End } | null;

/** What is selected on the board. The canvas sets it and the setup column reads it, so the two stay in step.
 *  It is view state only: it is never saved with the board. */
let current: Sel = null;
const listeners = new Set<() => void>();

export const getSelection = (): Sel => current;
export function setSelection(next: Sel): void {
  if (next === current) return;
  current = next;
  listeners.forEach((f) => f());
}
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const useSelection = (): Sel => useSyncExternalStore(subscribe, getSelection, getSelection);

/** The board without the selected part, or without the selected wire. */
export const removeSelected = (b: Board, sel: Sel): Board => (!sel ? b : "part" in sel ? removePart(b, sel.part) : disconnect(b, sel.wire.id, sel.wire.i));

/** True when a board point lies inside a board of the given size. */
export const onBoard = (p: { x: number; y: number }, w: number = BOARD_W, h: number = BOARD_H): boolean => p.x >= 0 && p.y >= 0 && p.x <= w && p.y <= h;

/** Where a pointer position lands on the drawn board, in board units, with the size of the drawn board.
 *  Null when the pointer is off the visible canvas or off the board. Reads the drawn board, so zoom and pan are accounted for. */
export function boardPoint(clientX: number, clientY: number): { x: number; y: number; w: number; h: number } | null {
  const svg = document.querySelector<SVGSVGElement>("svg[data-board]");
  const ctm = svg?.getScreenCTM();
  if (!svg || !ctm) return null;
  const view = (svg.closest(".ws-canvas") ?? svg).getBoundingClientRect();
  if (clientX < view.left || clientX > view.right || clientY < view.top || clientY > view.bottom) return null;
  const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
  const { width: w, height: h } = svg.viewBox.baseVal;
  return onBoard(p, w, h) ? { x: p.x, y: p.y, w, h } : null;
}

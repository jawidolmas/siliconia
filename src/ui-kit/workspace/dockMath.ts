export const DOCK_MIN = 96;
export const DOCK_DEFAULT = 168;
export const DOCK_STEP = 16;

/** The dock keeps at least DOCK_MIN px and never takes more than 60% of the room it sits in. */
export function clampDock(height: number, available: number): number {
  const max = Math.max(DOCK_MIN, Math.floor(available * 0.6));
  return Math.min(max, Math.max(DOCK_MIN, Math.round(height)));
}

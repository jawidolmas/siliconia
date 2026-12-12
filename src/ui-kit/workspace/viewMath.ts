/** Zoom and pan for the canvas. `x` and `y` move the content, `scale` 1 is "fit". */
export interface View { scale: number; x: number; y: number }

export const FIT: View = { scale: 1, x: 0, y: 0 };
export const MIN_SCALE = 0.5;
export const MAX_SCALE = 4;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Keep the content from being dragged out of sight. `w` and `h` are the size of the canvas area. */
export function clampView(v: View, w: number, h: number): View {
  const scale = clamp(v.scale, MIN_SCALE, MAX_SCALE);
  const dx = w - w * scale, dy = h - h * scale;
  return { scale, x: clamp(v.x, Math.min(0, dx), Math.max(0, dx)), y: clamp(v.y, Math.min(0, dy), Math.max(0, dy)) };
}

/** Multiply the zoom by `factor` while the point (px, py), in canvas-area pixels, stays where it is. */
export function zoomAbout(v: View, factor: number, px: number, py: number, w: number, h: number): View {
  const scale = clamp(v.scale * factor, MIN_SCALE, MAX_SCALE);
  const r = scale / v.scale;
  return clampView({ scale, x: px - (px - v.x) * r, y: py - (py - v.y) * r }, w, h);
}

export const panBy = (v: View, dx: number, dy: number, w: number, h: number): View => clampView({ ...v, x: v.x + dx, y: v.y + dy }, w, h);

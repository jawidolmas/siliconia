/** Which side panels are open. Pure, so the rules can be tested without a browser. */
export interface Drawers { setup: boolean; inspector: boolean }

/** Wide screens show both panels beside the canvas. A narrow screen starts with both closed, so the canvas is what you see first. */
export const drawersFor = (wide: boolean): Drawers => ({ setup: wide, inspector: wide });

/** Opens or closes one panel. On a narrow screen a panel covers the canvas, so opening one closes the other. */
export function toggleDrawer(d: Drawers, which: keyof Drawers, wide: boolean): Drawers {
  const open = !d[which];
  const other: keyof Drawers = which === "setup" ? "inspector" : "setup";
  return { ...d, [which]: open, ...(open && !wide ? { [other]: false } : {}) };
}

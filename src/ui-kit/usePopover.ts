import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { placePopover, type Align } from "./popoverMath";

const useLayout = typeof window !== "undefined" ? useLayoutEffect : useEffect;

/** Open and close state for a button that shows a popover. Escape or a click elsewhere closes it, and Escape returns focus to the button.
 *  The popover is `position: fixed` and placed from the button's position, so a scrolling column around the button never clips it. */
export function usePopover(align: Align = "left") {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const root = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    const onDown = (e: MouseEvent) => { if (root.current && !root.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onDown); };
  }, [open]);

  // Measure before the browser paints, and again when the page or any column inside it scrolls or the window is resized.
  useLayout(() => {
    if (!open) { setAt(null); return; }
    const place = () => {
      const b = button.current?.getBoundingClientRect(), p = pop.current;
      if (b && p) setAt(placePopover(b, { w: p.offsetWidth, h: p.offsetHeight }, { w: window.innerWidth, h: window.innerHeight }, align));
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => { window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [open, align]);

  const style: CSSProperties = at ? { top: at.top, left: at.left } : { top: 0, left: 0, visibility: "hidden" };
  return { open, setOpen, root, button, pop, style };
}

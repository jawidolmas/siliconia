import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Button } from "../Button";
import { FIT, panBy, zoomAbout, type View } from "./viewMath";

/** Fits its content to the canvas area. Zoom with + and -, Ctrl and wheel, or a pinch. Drag to pan. 0 or Fit goes back. */
export function Viewport({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>(FIT);
  const drag = useRef<{ x: number; y: number } | null>(null);

  const size = () => { const r = box.current?.getBoundingClientRect(); return { w: r?.width ?? 0, h: r?.height ?? 0 }; };
  const zoom = (factor: number, px?: number, py?: number) => {
    const { w, h } = size();
    setView((v) => zoomAbout(v, factor, px ?? w / 2, py ?? h / 2, w, h));
  };

  // A wheel listener that is allowed to stop the page from zooming. Only Ctrl or Cmd with the wheel zooms, so plain scrolling is never trapped.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const { width: w, height: h } = r;
      setView((v) => zoomAbout(v, Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top, w, h));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "+" || e.key === "=") { e.preventDefault(); zoom(1.25); }
    else if (e.key === "-" || e.key === "_") { e.preventDefault(); zoom(0.8); }
    else if (e.key === "0") { e.preventDefault(); setView(FIT); }
  };
  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest(".ws-zoom")) return;
    drag.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x, dy = e.clientY - drag.current.y;
    drag.current = { x: e.clientX, y: e.clientY };
    const { w, h } = size();
    setView((v) => panBy(v, dx, dy, w, h));
  };
  const endDrag = () => { drag.current = null; };

  return (
    <div className="ws-viewport" ref={box} tabIndex={0} aria-label="Canvas. Plus and minus zoom, 0 fits." onKeyDown={onKeyDown}
         onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag}>
      <div className="ws-content" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>{children}</div>
      <div className="ws-zoom" role="group" aria-label="Zoom">
        <Button variant="quiet" onClick={() => zoom(0.8)} aria-label="Zoom out" title="Zoom out (-)">−</Button>
        <Button variant="quiet" onClick={() => setView(FIT)} title="Fit to canvas (0)">Fit</Button>
        <Button variant="quiet" onClick={() => zoom(1.25)} aria-label="Zoom in" title="Zoom in (+)">+</Button>
      </div>
    </div>
  );
}

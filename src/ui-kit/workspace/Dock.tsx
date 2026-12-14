import { useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { clampDock, DOCK_DEFAULT, DOCK_STEP } from "./dockMath";

/** The strip under the canvas for a lab's table, diagram or listing. Collapses, and drags taller or shorter. */
export function Dock({ title, height: startHeight, defaultOpen = true, children }: { title: string; height?: number; /** Phones start with the dock closed, so the canvas gets the room. */ defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  const [height, setHeight] = useState(startHeight ?? DOCK_DEFAULT);
  const root = useRef<HTMLElement>(null);
  const start = useRef<{ y: number; h: number } | null>(null);
  const bodyId = useId();

  const room = () => root.current?.parentElement?.clientHeight ?? 600;
  const set = (h: number) => setHeight(clampDock(h, room()));
  const onDown = (e: PointerEvent) => { start.current = { y: e.clientY, h: height }; e.currentTarget.setPointerCapture(e.pointerId); };
  const onMove = (e: PointerEvent) => { if (start.current) set(start.current.h + (start.current.y - e.clientY)); };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowUp") { e.preventDefault(); set(height + DOCK_STEP); }
    else if (e.key === "ArrowDown") { e.preventDefault(); set(height - DOCK_STEP); }
  };

  return (
    <section className="ws-dock" ref={root} aria-label={title}>
      {open && (
        <div className="ws-dock-grip" role="separator" aria-orientation="horizontal" aria-label="Resize dock" aria-valuenow={height} tabIndex={0}
             onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => { start.current = null; }} onKeyDown={onKey} />
      )}
      <header className="ws-dock-head">
        <h3 className="ws-dock-title">{title}</h3>
        <button type="button" className="k-panel-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)}>
          {open ? "Collapse" : "Expand"}<span className="k-sr"> {title}</span>
        </button>
      </header>
      {open && <div className="ws-dock-body" id={bodyId} style={{ height }}>{children}</div>}
    </section>
  );
}

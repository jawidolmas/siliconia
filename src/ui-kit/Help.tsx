import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export interface HelpProps {
  /** What the help is about, for example "CPU lab". Becomes the button's accessible name. */
  topic: string;
  children: ReactNode;
}

/** `?` button that opens a popover. Escape or a click elsewhere closes it. */
export function Help({ topic, children }: HelpProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const popId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    const onDown = (e: MouseEvent) => { if (root.current && !root.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onDown); };
  }, [open]);

  return (
    <span className="k-help" ref={root}>
      <button ref={button} type="button" className="k-help-btn" aria-label={`Help: ${topic}`} aria-expanded={open} aria-controls={popId} onClick={() => setOpen(!open)}>
        ?
      </button>
      {open && <div className="k-popover" id={popId} role="dialog" aria-label={`Help: ${topic}`}>{children}</div>}
    </span>
  );
}

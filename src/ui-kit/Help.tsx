import { useId, type ReactNode } from "react";
import { usePopover } from "./usePopover";

export interface HelpProps {
  /** What the help is about, for example "CPU lab". Becomes the button's accessible name. */
  topic: string;
  children: ReactNode;
}

/** `?` button that opens a popover. Escape or a click elsewhere closes it. */
export function Help({ topic, children }: HelpProps) {
  const { open, setOpen, root, button, pop, style } = usePopover();
  const popId = useId();
  return (
    <span className="k-help" ref={root}>
      <button ref={button} type="button" className="k-help-btn" aria-label={`Help: ${topic}`} aria-expanded={open} aria-controls={popId} onClick={() => setOpen(!open)}>
        ?
      </button>
      {open && <div ref={pop} style={style} className="k-popover" id={popId} role="dialog" aria-label={`Help: ${topic}`}>{children}</div>}
    </span>
  );
}

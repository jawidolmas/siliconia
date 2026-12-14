import { useId, type ReactNode } from "react";
import { usePopover } from "./usePopover";

export interface MenuButtonProps {
  /** Text on the button, for example "Saved experiments". */
  label: string;
  /** Which edge of the button the popover lines up with. */
  align?: "left" | "right";
  children: ReactNode;
}

/** A quiet button that opens a popover menu with any content. Escape or a click elsewhere closes it. */
export function MenuButton({ label, align = "left", children }: MenuButtonProps) {
  const { open, setOpen, root, button, pop, style } = usePopover(align);
  const popId = useId();
  return (
    <span className="k-help" ref={root}>
      <button ref={button} type="button" className="k-btn k-btn-quiet" aria-expanded={open} aria-controls={popId} onClick={() => setOpen(!open)}>
        {label} <span aria-hidden="true">▾</span>
      </button>
      {open && <div ref={pop} style={style} className="k-popover" id={popId} role="dialog" aria-label={label}>{children}</div>}
    </span>
  );
}

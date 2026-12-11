import { createContext, useContext, useId, useState, type ReactNode } from "react";

const InsidePanel = createContext(false);

export interface PanelProps {
  title: string;
  /** Small controls on the right of the title row. */
  actions?: ReactNode;
  /** Adds a button that hides the body. */
  collapsible?: boolean;
  defaultOpen?: boolean;
  children: ReactNode;
}

/** Title row, body, optional collapse. A panel never sits inside a panel: a nested one renders as plain content. */
export function Panel({ title, actions, collapsible = false, defaultOpen = true, children }: PanelProps) {
  const nested = useContext(InsidePanel);
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();

  if (nested) {
    if (import.meta.env.DEV) console.error(`Panel "${title}" is inside another Panel. Panels do not nest.`);
    return <>{children}</>;
  }
  const shown = !collapsible || open;
  return (
    <section className="k-panel" aria-label={title}>
      <header className="k-panel-head">
        <h3 className="k-panel-title">{title}</h3>
        {actions && <div className="k-panel-actions">{actions}</div>}
        {collapsible && (
          <button type="button" className="k-panel-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(!open)}>
            {open ? "Collapse" : "Expand"}
            <span className="k-sr"> {title}</span>
          </button>
        )}
      </header>
      {shown && (
        <div className="k-panel-body" id={bodyId}>
          <InsidePanel.Provider value={true}>{children}</InsidePanel.Provider>
        </div>
      )}
    </section>
  );
}

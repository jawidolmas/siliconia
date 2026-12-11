import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";

export interface TabItem { id: string; label: string }

export const MAX_TABS = 4;

/** Arrow keys wrap around; Home and End jump to the ends. Returns null for any other key. */
export function nextTabIndex(index: number, key: string, count: number): number | null {
  if (key === "ArrowRight") return (index + 1) % count;
  if (key === "ArrowLeft") return (index - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

export interface TabsProps {
  /** Accessible name of the tab list. */
  label: string;
  tabs: readonly TabItem[];
  value: string;
  onChange(id: string): void;
  /** Content of the active view. Rendered inside the tab panel. */
  children?: ReactNode;
}

/** Views of the same thing. Never for app navigation, never nested, at most four. */
export function Tabs({ label, tabs, value, onChange, children }: TabsProps) {
  if (tabs.length > MAX_TABS) throw new RangeError(`Tabs: at most ${MAX_TABS} tabs, got ${tabs.length}`);
  const uid = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const active = Math.max(0, tabs.findIndex((t) => t.id === value));
  const tabId = (id: string) => `${uid}-tab-${id}`;
  const panelId = (id: string) => `${uid}-panel-${id}`;

  const onKeyDown = (e: KeyboardEvent, i: number) => {
    const n = nextTabIndex(i, e.key, tabs.length);
    if (n === null) return;
    e.preventDefault();
    onChange(tabs[n].id);
    refs.current[n]?.focus();
  };

  return (
    <div className="k-tabs">
      <div role="tablist" aria-label={label} className="k-tablist">
        {tabs.map((t, i) => (
          <button
            key={t.id} ref={(el) => { refs.current[i] = el; }} type="button" role="tab" id={tabId(t.id)}
            aria-selected={i === active} aria-controls={panelId(t.id)} tabIndex={i === active ? 0 : -1}
            className="k-tab" onClick={() => onChange(t.id)} onKeyDown={(e) => onKeyDown(e, i)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {children !== undefined && tabs[active] && (
        <div role="tabpanel" id={panelId(tabs[active].id)} aria-labelledby={tabId(tabs[active].id)} className="k-tabpanel">
          {children}
        </div>
      )}
    </div>
  );
}

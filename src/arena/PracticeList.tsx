import { useMemo, useState } from "react";
import { CATALOG } from "../challenges/catalog";
import { progressFor, type ProgressData } from "../progress";
import { CONCEPTS } from "../concepts";
import { LESSONS } from "../lessons";
import { buildHomeActions } from "../home/actions";
import { Badge } from "../ui-kit/Badge";
import { EmptyState } from "../ui-kit/EmptyState";
import { Table, type Column } from "../ui-kit/Table";
import type { Challenge } from "../challenges";
import { LAB_LABEL, STATUS_LABEL, TYPE_LABEL, type Status } from "./forms";
import { filterChoices, isFiltered, NO_FILTERS, practiceRows, suggestionTag, type PracticeFilters, type PracticeRow, type Suggestion } from "./practice";
import "./practice.css";

const CHOICES = filterChoices(CATALOG);
const STATUS_BADGE: Record<Status, { status: "neutral" | "success"; glyph: string }> = {
  new: { status: "neutral", glyph: "○" },
  tried: { status: "neutral", glyph: "◐" },
  passed: { status: "success", glyph: "✓" },
};

/** The Practice page (docs/UI_DESIGN.md section 7): one table, filters on top, the suggested challenge first. */
export function PracticeList({ data, persistent, onOpen }: { data: ProgressData; persistent: boolean; onOpen: (c: Challenge) => void }) {
  const [filters, setFilters] = useState<PracticeFilters>(NO_FILTERS);
  const set = (key: keyof PracticeFilters) => (v: string) => setFilters((f) => ({ ...f, [key]: v }));

  // Same advice as the home screen, so the two never disagree.
  const suggestion = useMemo((): Suggestion | null => {
    const a = buildHomeActions({ concepts: CONCEPTS, catalog: CATALOG, lessons: LESSONS, data }).challenge;
    return a ? { challengeId: a.targetId, tag: suggestionTag(a.label) } : null;
  }, [data]);
  const rows = useMemo(() => practiceRows(CATALOG, (c) => progressFor(data, c), suggestion, filters), [data, suggestion, filters]);
  const solved = CATALOG.filter((c) => progressFor(data, c).passed).length;

  const columns: Column<PracticeRow>[] = [
    {
      key: "title", header: "Challenge",
      render: (r) => (
        <>
          <button type="button" className="practice-open" onClick={(e) => { e.stopPropagation(); onOpen(r.challenge); }}>{r.challenge.title}</button>
          {r.tag && <> <Badge glyph="▸">{r.tag}</Badge></>}
        </>
      ),
    },
    { key: "type", header: "Type", hideNarrow: true, render: (r) => TYPE_LABEL[r.challenge.type] ?? r.challenge.type },
    { key: "lab", header: "Lab", render: (r) => LAB_LABEL[r.challenge.lab] },
    { key: "status", header: "Status", render: (r) => <Badge status={STATUS_BADGE[r.status].status} glyph={STATUS_BADGE[r.status].glyph}>{STATUS_LABEL[r.status]}</Badge> },
  ];

  return (
    <div className="practice">
      <div className="practice-head">
        <h2 className="page-title">Practice</h2>
        <Badge status={solved === CATALOG.length ? "success" : "neutral"}>{`${solved} of ${CATALOG.length} passed`}</Badge>
      </div>
      {!persistent && <p className="practice-notice" role="status">This browser is not letting the page save anything, so your progress will be lost when you close it.</p>}

      <div className="practice-filters" role="group" aria-label="Filters">
        {(["lab", "type", "status"] as const).map((k) => (
          <select key={k} className="k-picker" aria-label={k === "lab" ? "Lab" : k === "type" ? "Type" : "Status"} value={filters[k]} onChange={(e) => set(k)(e.target.value)}>
            {CHOICES[k].map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        ))}
        <span className="practice-count" role="status">{rows.length} of {CATALOG.length} shown</span>
      </div>

      {rows.length === 0
        ? <EmptyState message="No challenge matches these filters." action={isFiltered(filters) ? { label: "Clear filters", onClick: () => setFilters(NO_FILTERS) } : undefined} />
        : <Table caption="Challenges" columns={columns} rows={rows} rowKey={(r) => r.challenge.id} onRowClick={(r) => onOpen(r.challenge)} />}
    </div>
  );
}

import type { ReactNode } from "react";

export interface Column<R> {
  key: string;
  header: string;
  render(row: R): ReactNode;
  align?: "left" | "right" | "center";
  /** Leave this column out on a phone, where the others need the room. */
  hideNarrow?: boolean;
}

export interface TableProps<R> {
  /** Names the table for screen readers. Not shown. */
  caption: string;
  columns: readonly Column<R>[];
  rows: readonly R[];
  rowKey(row: R): string;
  /** Highlights one row, for the current step or selection. */
  selectedKey?: string;
  onRowClick?(row: R): void;
}

/** Lists of lessons, challenges, registers and truth tables. Scrolls inside itself, never the page sideways. */
export function Table<R>({ caption, columns, rows, rowKey, selectedKey, onRowClick }: TableProps<R>) {
  return (
    <div className="k-table-wrap">
      <table className="k-table">
        <caption className="k-sr">{caption}</caption>
        <thead>
          <tr>{columns.map((c) => <th key={c.key} scope="col" className={`k-${c.align ?? "left"}${c.hideNarrow ? " k-hide-narrow" : ""}`}>{c.header}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const k = rowKey(r);
            return (
              <tr key={k} className={k === selectedKey ? "k-selected" : undefined} aria-current={k === selectedKey ? "true" : undefined}
                  onClick={onRowClick ? () => onRowClick(r) : undefined}>
                {columns.map((c) => <td key={c.key} className={`k-${c.align ?? "left"}${c.hideNarrow ? " k-hide-narrow" : ""}`}>{c.render(r)}</td>)}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

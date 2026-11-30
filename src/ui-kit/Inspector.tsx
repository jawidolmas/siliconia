import type { InspectorRow } from "../engine/types";

export function Inspector({ rows }: { rows: InspectorRow[] }) {
  const groups = [...new Set(rows.map((r) => r.group))];
  return (
    <section className="panel" aria-label="State inspector">
      <h3>State inspector</h3>
      {groups.map((g) => (
        <dl key={g}>
          <dt>{g}</dt>
          {rows.filter((r) => r.group === g).map((r) => (
            <div className="row" key={r.name}>
              <dd className="k">{r.name}</dd>
              <dd className="v">{r.value}</dd>
            </div>
          ))}
        </dl>
      ))}
    </section>
  );
}

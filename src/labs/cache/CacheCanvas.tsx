import { ADDR_BITS, hex, type CacheState } from "./cacheEngine";
import "./cache.css";

const WAY_W = 96, ROW_H = 38, LABEL_W = 56, COL_GAP = 20, PER_ROW = 8, PER_COL = 16, TOP = 112;

/** Draws the address split, the sets and the ways from engine state only.
 *  Many sets wrap into columns and many ways wrap into rows, so every geometry fits. */
export function CacheCanvas({ state, addrBits = ADDR_BITS }: { state: CacheState; addrBits?: number }) {
  const c = state.cfg;
  const t = state.last;
  const bits = (t?.access.addr ?? 0).toString(2).padStart(addrBits, "0");
  const perRow = Math.min(c.ways, PER_ROW) || 1;
  const setW = LABEL_W + perRow * WAY_W;
  const setH = Math.ceil(c.ways / perRow) * ROW_H || ROW_H;
  const cols = Math.max(1, Math.ceil(state.sets.length / PER_COL));
  const perCol = Math.max(1, Math.ceil(state.sets.length / cols));
  const gridW = cols * setW + (cols - 1) * COL_GAP;
  const width = Math.max(600, gridW + 24);
  const height = TOP + perCol * setH + 12;
  const left = (width - gridW) / 2;
  const addrX = (width - 576) / 2;

  const fields = [
    { name: "tag", n: c.tagBits, from: 0, x: 0, w: 176, sub: t ? hex(t.tag) : "" },
    { name: "index", n: c.indexBits, from: c.tagBits, x: 184, w: 120, sub: t ? `set ${t.index}` : "" },
    { name: "offset", n: c.offsetBits, from: c.tagBits + c.indexBits, x: 312, w: 104, sub: t ? `byte ${t.offset}` : "" },
  ];

  let wire = "";
  if (t) {
    const col = Math.floor(t.index / perCol);
    const x = left + col * (setW + COL_GAP);
    const y = TOP + (t.index % perCol) * setH + setH / 2;
    wire = `M${addrX + 244} 62V80H${x - 6}V${y}H${x + 4}`;
  }

  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Cache with ${state.sets.length} sets of ${c.ways} ways`} className="canvas-svg wide cache">
      {fields.map((f) => (
        <g key={f.name}>
          <text x={addrX + f.x + f.w / 2} y="14" textAnchor="middle" className="t-small">{f.name} ({f.n} bits)</text>
          <rect x={addrX + f.x} y="20" width={f.w} height="42" rx="4" className={t && f.n > 0 ? "blk blk-on" : "blk"} />
          <text x={addrX + f.x + f.w / 2} y="37" textAnchor="middle" className="t-val">{t && f.n > 0 ? bits.slice(f.from, f.from + f.n) : "-"}</text>
          <text x={addrX + f.x + f.w / 2} y="54" textAnchor="middle" className="t-small">{f.sub}</text>
        </g>
      ))}
      <text x={addrX + 500} y="14" textAnchor="middle" className="t-small">{t ? `${t.access.kind === "W" ? "write" : "read"} ${hex(t.access.addr, 4)}` : "last access"}</text>
      <rect x={addrX + 424} y="20" width="152" height="42" rx="4" className={!t ? "blk" : t.hit ? "blk cache-hit" : "blk cache-miss"} />
      <text x={addrX + 500} y="37" textAnchor="middle" className="t-val">{!t ? "-" : t.hit ? "✓ HIT" : "✕ MISS"}</text>
      <text x={addrX + 500} y="54" textAnchor="middle" className="t-small">{t?.missKind ?? ""}</text>

      {wire && <path d={wire} className="wire wire-on" />}

      {state.sets.map((lines, si) => {
        const x = left + Math.floor(si / perCol) * (setW + COL_GAP);
        const y = TOP + (si % perCol) * setH;
        const chosen = t?.index === si;
        return (
          <g key={si} data-set={si} data-selected={chosen || undefined}>
            {chosen && <rect x={x} y={y} width={setW} height={setH} rx="5" className="cache-set" />}
            <text x={x + LABEL_W / 2 + 2} y={y + setH / 2 + 4} textAnchor="middle" className={chosen ? "t-val" : "t-small"}>{c.sets === 1 ? "all" : `set ${si}`}</text>
            {lines.map((l, wi) => {
              const wx = x + LABEL_W + (wi % perRow) * WAY_W;
              const wy = y + Math.floor(wi / perRow) * ROW_H;
              const used = chosen && t!.way === wi;
              const cls = used ? (t!.hit ? "cache-way cache-hit" : "cache-way cache-fill") : l.valid ? "cache-way" : "cache-way cache-empty";
              const note = used ? (t!.hit ? "= HIT" : "FILL") : chosen && l.valid ? "≠" : "";
              return (
                <g key={wi} data-way={wi}>
                  <rect x={wx + 3} y={wy + 3} width={WAY_W - 6} height={ROW_H - 6} rx="4" className={cls} />
                  <text x={wx + WAY_W / 2} y={wy + 17} textAnchor="middle" className={l.valid ? "t-val" : "t-small"}>{l.valid ? `tag ${hex(l.tag)}` : "empty"}</text>
                  <text x={wx + WAY_W / 2} y={wy + 30} textAnchor="middle" className="t-small">{l.valid ? [`V${l.dirty ? " D" : ""}`, note].filter(Boolean).join(" · ") : ""}</text>
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}

import { RETENTION, WORDS, type RamState } from "./ramEngine";
import "./ram.css";

const hex = (n: number, w = 2) => "0x" + n.toString(16).toUpperCase().padStart(w, "0");
const BITS = [7, 6, 5, 4, 3, 2, 1, 0];
const rowY = (i: number) => 66 + i * 22;
const colX = (k: number) => 160 + k * 36;
const BOTTOM = rowY(WORDS);

/** Draws the decoder, word lines, bit lines, cells and sense amplifiers from engine state only.
 *  A driven line is thick; every value is also written as text. */
export function RamCanvas({ state }: { state: RamState }) {
  const t = state.last;
  const sel = t?.wordLine ?? null;
  const data = t?.data ?? null;
  const dram = state.kind === "dram";
  const high = (b: number) => data !== null && ((data >> b) & 1) === 1;
  const op = t?.op.kind === "W" ? "write" : t?.op.kind === "R" ? "read" : t?.op.kind === "REFRESH" ? "refresh" : t ? "idle" : "-";

  return (
    <svg viewBox="0 0 600 512" role="img" aria-label={`${WORDS} word by 8 bit ${dram ? "DRAM" : "SRAM"} array`} className="canvas-svg wide ram">
      <text x="14" y="18" className="t-name">Address</text>
      {[3, 2, 1, 0].map((b, i) => (
        <g key={b}>
          <rect x={14 + i * 24} y="26" width="20" height="22" rx="3" className={sel !== null ? "blk blk-on" : "blk"} />
          <text x={24 + i * 24} y="42" textAnchor="middle" className="t-val">{sel !== null ? (sel >> b) & 1 : "-"}</text>
        </g>
      ))}
      <path d={`M60 48V${rowY(0)}`} className={sel !== null ? "wire wire-on" : "wire"} />

      <rect x="14" y={rowY(0)} width="92" height={WORDS * 22} rx="4" className={sel !== null ? "blk blk-on" : "blk"} />
      <text x="60" y={rowY(7)} textAnchor="middle" className="t-name">4-to-16</text>
      <text x="60" y={rowY(8)} textAnchor="middle" className="t-name">decoder</text>
      <text x="60" y={rowY(9)} textAnchor="middle" className="t-small">{sel !== null ? `line ${sel}` : "idle"}</text>

      {BITS.map((b, k) => (
        <g key={b}>
          <text x={colX(k) + 12} y="58" textAnchor="middle" className="t-small">b{b}</text>
          <path d={`M${colX(k) + 30} ${rowY(0)}V${BOTTOM + 8}H${colX(k) + 12}V${BOTTOM + 16}`} className={high(b) ? "wire wire-on" : "wire bitline"} />
        </g>
      ))}

      {dram && <text x="458" y="58" className="t-small">age since refresh</text>}

      {Array.from({ length: WORDS }, (_, i) => {
        const y = rowY(i);
        const on = sel === i;
        const lost = state.lost[i];
        return (
          <g key={i} data-row={i} data-selected={on || undefined}>
            <path d={`M106 ${y + 11}H${colX(7) + 24}`} className={on ? "wire wire-on" : "wire wordline"} />
            <text x="114" y={y + 8} className={on ? "t-val" : "t-small"}>{hex(i, 1)}</text>
            {BITS.map((b, k) => (
              <g key={b}>
                <rect x={colX(k)} y={y + 2} width="24" height="18" rx="3" className={lost ? "ram-cell ram-cell-lost" : on ? "ram-cell ram-cell-on" : "ram-cell"} />
                <text x={colX(k) + 12} y={y + 15} textAnchor="middle" className={lost ? "t-val lost" : state.written[i] ? "t-val" : "t-small"}>
                  {lost ? "?" : state.written[i] ? (state.cells[i] >> b) & 1 : "·"}
                </text>
              </g>
            ))}
            {dram && state.written[i] && (
              <g>
                <rect x="458" y={y + 6} width="70" height="10" rx="2" className="agebox" />
                <rect x="458" y={y + 6} width={Math.min(70, (state.age[i] / RETENTION) * 70)} height="10" rx="2" className={lost ? "agebar agebar-lost" : state.age[i] >= RETENTION - 1 ? "agebar agebar-warn" : "agebar"} />
                <text x="536" y={y + 15} className="t-small">{lost ? "✕ lost" : `${state.age[i]}/${RETENTION}`}</text>
              </g>
            )}
          </g>
        );
      })}

      <text x="14" y={BOTTOM + 34} className="t-name">Sense amps</text>
      {BITS.map((b, k) => (
        <g key={b}>
          <rect x={colX(k)} y={BOTTOM + 16} width="24" height="26" rx="3" className={data !== null ? "blk blk-on" : "blk"} />
          <text x={colX(k) + 12} y={BOTTOM + 34} textAnchor="middle" className="t-val">{data !== null ? (data >> b) & 1 : "-"}</text>
        </g>
      ))}

      <text x="14" y={BOTTOM + 72} className="t-name">Data bus</text>
      <rect x={colX(0)} y={BOTTOM + 54} width={colX(7) + 24 - colX(0)} height="28" rx="4" className={data !== null ? "blk blk-on" : "blk"} />
      <text x={(colX(0) + colX(7) + 24) / 2} y={BOTTOM + 73} textAnchor="middle" className={t?.corrupted ? "t-val lost" : "t-val"}>
        {t?.corrupted ? "✕ " : ""}{data !== null ? hex(data) : "-"} · {op}
      </text>
    </svg>
  );
}

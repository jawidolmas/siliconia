import { RETENTION, WORDS, type RamState } from "./ramEngine";

const hex = (n: number, w = 2) => "0x" + n.toString(16).toUpperCase().padStart(w, "0");

/** Draws the RAM array from engine state only. The selected word line is thick; lost cells show "?". */
export function RamCanvas({ state }: { state: RamState }) {
  const t = state.last;
  const sel = t?.wordLine ?? null;
  const dram = state.kind === "dram";
  const rowY = (i: number) => 40 + i * 24;
  return (
    <div className="cpu">
      {state.error && <p className="error" role="alert">{state.error}</p>}
      <svg viewBox="0 0 770 430" role="img" aria-label={`${WORDS} word by 8 bit ${dram ? "DRAM" : "SRAM"} array`} className="canvas-svg wide">
        <text x="10" y="22" className="t-name">Address bus</text>
        {[3, 2, 1, 0].map((b, i) => (
          <g key={b}>
            <rect x={10 + i * 30} y="30" width="26" height="22" rx="3" className={sel !== null ? "blk blk-on" : "blk"} />
            <text x={23 + i * 30} y="46" textAnchor="middle" className="t-val">{sel !== null ? (sel >> b) & 1 : "-"}</text>
          </g>
        ))}
        <rect x="10" y="64" width="120" height="340" rx="4" className={sel !== null ? "blk blk-on" : "blk"} />
        <text x="70" y="86" textAnchor="middle" className="t-name">4-to-16</text>
        <text x="70" y="102" textAnchor="middle" className="t-name">decoder</text>
        <text x="70" y="124" textAnchor="middle" className="t-small">{sel !== null ? `line ${sel} high` : "idle"}</text>

        <text x="270" y="22" className="t-name">Cells (bit 7 to bit 0)</text>
        {dram && <text x="530" y="22" className="t-name">Age since refresh</text>}
        <text x="650" y="22" className="t-name">Data bus</text>

        {Array.from({ length: WORDS }, (_, i) => {
          const y = rowY(i) + 8 + 2;
          const on = sel === i;
          const lost = state.lost[i];
          return (
            <g key={i}>
              <path d={`M130 ${y + 2}H200`} className={on ? "wire wire-on" : "wire"} />
              <rect x="200" y={rowY(i) + 2} width="60" height="20" rx="3" className={on ? "blk blk-on" : "blk"} />
              <text x="230" y={rowY(i) + 16} textAnchor="middle" className="t-small">{i} ({hex(i, 1)})</text>
              {Array.from({ length: 8 }, (_, k) => {
                const b = 7 - k;
                return (
                  <g key={k}>
                    <rect x={270 + k * 30} y={rowY(i) + 2} width="26" height="20" rx="3" className={on ? "blk blk-on" : "blk"} />
                    <text x={283 + k * 30} y={rowY(i) + 16} textAnchor="middle" className={lost ? "t-val lost" : "t-val"}>
                      {lost ? "?" : state.written[i] ? (state.cells[i] >> b) & 1 : "."}
                    </text>
                  </g>
                );
              })}
              {dram && state.written[i] && (
                <g>
                  <rect x="530" y={rowY(i) + 6} width="70" height="12" rx="2" className="agebox" />
                  <rect x="530" y={rowY(i) + 6} width={Math.min(70, (state.age[i] / RETENTION) * 70)} height="12" rx="2" className={lost ? "agebar agebar-lost" : state.age[i] >= RETENTION - 1 ? "agebar agebar-warn" : "agebar"} />
                  <text x="606" y={rowY(i) + 16} className="t-small">{lost ? "lost" : `${state.age[i]}/${RETENTION}`}</text>
                </g>
              )}
            </g>
          );
        })}

        {sel !== null && <path d={`M${dram ? 640 : 520} ${rowY(sel) + 12}H${dram ? 655 : 655}V75H665`} className="wire wire-on" />}
        <rect x="665" y="40" width="95" height="70" rx="4" className={t?.data != null ? "blk blk-on" : "blk"} />
        <text x="712" y="64" textAnchor="middle" className="t-small">{t?.op.kind === "W" ? "write" : t?.op.kind === "R" ? "read" : "-"}</text>
        <text x="712" y="90" textAnchor="middle" className={t?.corrupted ? "t-val lost" : "t-val"}>{t?.data != null ? hex(t.data) : "-"}</text>
      </svg>

      <p className="note">
        {dram
          ? "DRAM cell: one transistor and one capacitor. The capacitor leaks, so every row must be refreshed. A read is destructive and the row is rewritten afterwards. It is denser and cheaper per bit, which is why it is used for main memory. The retention of 6 cycles is a teaching scale, not a real timing."
          : "SRAM cell: a latch of cross-coupled transistors. It holds its value while powered and needs no refresh. It is faster but larger and costlier per bit, which is why it is used for caches."}
      </p>

      <ol className="listing scroll" aria-label="Program">
        {state.ops.map((op, i) => (
          <li key={i} className={i === state.next ? "next" : i === state.next - 1 ? "ran" : ""}>
            <span className="addr">{i + 1}</span>
            <code>{op.text}</code>
            <span className="tag">{i === state.next ? "next" : i === state.next - 1 ? "last run" : ""}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

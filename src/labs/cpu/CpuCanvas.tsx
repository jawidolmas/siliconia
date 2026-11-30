import type { CpuState } from "./engine";
import { hex } from "./engine";

/** Draws the datapath from engine state only. Active wires are solid and thick; idle wires are dashed. */
export function CpuCanvas({ state }: { state: CpuState }) {
  const t = state.last;
  const c = t?.ctrl;
  const on = {
    fetch: !!t,
    regRead: !!t && (t.usesRs1 || t.usesRs2),
    immPath: !!c?.aluSrc,
    rs2Path: !!t?.usesRs2 && !c?.aluSrc,
    mem: !!c && (c.memRead || c.memWrite),
    memToWb: !!c?.memToReg && c.regWrite,
    aluToWb: !!c && c.regWrite && !c.memToReg,
    writeBack: !!c?.regWrite,
  };
  const w = (a: boolean) => (a ? "wire wire-on" : "wire");
  const b = (a: boolean) => (a ? "blk blk-on" : "blk");
  return (
    <div className="cpu">
      {state.error && <p className="error" role="alert">{state.error}</p>}
      <svg viewBox="0 0 760 330" role="img" aria-label="Single-cycle RISC-V datapath" className="canvas-svg wide">
        <path d="M80 145H110" className={w(on.fetch)} />
        <path d="M210 130L225 130L225 55L240 55" className={w(on.fetch)} />
        <path d="M210 160H240" className={w(on.regRead)} />
        <path d="M370 150H420" className={w(on.regRead)} />
        <path d="M370 200H420" className={w(on.rs2Path)} />
        <path d="M370 270H395V215H420" className={w(on.immPath)} />
        <path d="M510 175H540" className={w(on.mem)} />
        <path d="M650 165H675" className={w(on.memToWb)} />
        <path d="M465 230V300H705V200" className={w(on.aluToWb)} />
        <path d="M705 140V8H225V200H240" className={w(on.writeBack)} />

        <rect x="10" y="120" width="70" height="50" rx="4" className={b(on.fetch)} />
        <text x="45" y="141" className="t-name" textAnchor="middle">PC</text>
        <text x="45" y="158" className="t-val" textAnchor="middle">{hex(state.pc, 4)}</text>

        <rect x="110" y="100" width="100" height="90" rx="4" className={b(on.fetch)} />
        <text x="160" y="120" className="t-name" textAnchor="middle">Instruction</text>
        <text x="160" y="134" className="t-name" textAnchor="middle">memory</text>
        <text x="160" y="160" className="t-val" textAnchor="middle">{t ? hex(t.word) : "-"}</text>
        <text x="160" y="176" className="t-small" textAnchor="middle">{t ? t.text.slice(0, 16) : ""}</text>

        <rect x="240" y="14" width="230" height="80" rx="4" className={b(on.fetch)} />
        <text x="255" y="32" className="t-name">Decoder and control</text>
        <text x="255" y="50" className="t-small">regWrite {c ? +c.regWrite : "-"}   aluSrc {c ? +c.aluSrc : "-"}   memToReg {c ? +c.memToReg : "-"}</text>
        <text x="255" y="66" className="t-small">memRead {c ? +c.memRead : "-"}   memWrite {c ? +c.memWrite : "-"}   branch {c ? +c.branch : "-"}</text>
        <text x="255" y="82" className="t-small">aluOp {c ? c.aluOp : "-"}</text>

        <rect x="240" y="120" width="130" height="110" rx="4" className={b(on.regRead || on.writeBack)} />
        <text x="305" y="140" className="t-name" textAnchor="middle">Register file</text>
        <text x="305" y="166" className="t-small" textAnchor="middle">{t?.usesRs1 ? `A = x${t.rs1} = ${t.a}` : "A: not used"}</text>
        <text x="305" y="184" className="t-small" textAnchor="middle">{t?.usesRs2 ? `B = x${t.rs2} = ${t.rb}` : "B: not used"}</text>
        <text x="305" y="212" className="t-small" textAnchor="middle">{t ? (t.wrote ? `write x${t.rd} = ${t.wbValue}` : "no write") : ""}</text>

        <rect x="240" y="250" width="130" height="40" rx="4" className={b(on.immPath)} />
        <text x="305" y="274" className="t-name" textAnchor="middle">Immediate {t ? t.imm : ""}</text>

        <rect x="420" y="130" width="90" height="100" rx="4" className={b(!!t && c!.aluOp !== "none")} />
        <text x="465" y="152" className="t-name" textAnchor="middle">ALU</text>
        <text x="465" y="174" className="t-small" textAnchor="middle">{c ? c.aluOp : ""}</text>
        <text x="465" y="196" className="t-small" textAnchor="middle">B = {t ? t.b : "-"}</text>
        <text x="465" y="216" className="t-val" textAnchor="middle">{t ? t.aluResult : ""}</text>

        <rect x="540" y="110" width="110" height="110" rx="4" className={b(on.mem)} />
        <text x="595" y="132" className="t-name" textAnchor="middle">Data memory</text>
        <text x="595" y="160" className="t-small" textAnchor="middle">{t?.memAddr != null ? `addr ${t.memAddr}` : "idle"}</text>
        <text x="595" y="180" className="t-small" textAnchor="middle">{t?.memAddr != null ? `${c!.memWrite ? "write" : "read"} ${t.memData}` : ""}</text>

        <rect x="675" y="140" width="50" height="60" rx="4" className={b(on.writeBack)} />
        <text x="700" y="165" className="t-name" textAnchor="middle">WB</text>
        <text x="700" y="184" className="t-small" textAnchor="middle">{t?.wbValue ?? ""}</text>
      </svg>

      <ol className="listing" aria-label="Program">
        {state.listing.map((line, i) => (
          <li key={i} className={i * 4 === state.pc ? "next" : t && i * 4 === t.pc ? "ran" : ""}>
            <span className="addr">{hex(i * 4, 4)}</span>
            <code>{line}</code>
            <span className="tag">{i * 4 === state.pc ? "next" : t && i * 4 === t.pc ? "last run" : ""}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

import { useMemo, useRef } from "react";
import { cacheFrames, cpuFrames, ramFrames, RAM_RETENTION, hexAddr, type CacheFrame, type CpuFrame, type RamFrame } from "./frames";
import { useInView, usePrefersReducedMotion, useTick } from "./motion";

const h = (n: number, w: number) => n.toString(16).toUpperCase().padStart(w, "0");

/** Loops through recorded frames while the panel is on screen. With reduced motion it holds one still frame. */
function useLoop(length: number, ms: number, still: number) {
  const ref = useRef<HTMLElement>(null);
  const reduced = usePrefersReducedMotion();
  const visible = useInView(ref, false, 0.25);
  const tick = useTick(ms, visible && !reduced);
  return { ref, i: reduced ? still : tick % (length + 2) >= length ? length - 1 : tick % (length + 2) }; // hold the last frame for two ticks
}

function Shell({ title, sub, children, innerRef }: { title: string; sub: string; children: React.ReactNode; innerRef: React.RefObject<HTMLElement | null> }) {
  return (
    <article className="ld-m" ref={innerRef as React.RefObject<HTMLDivElement>}>
      <header className="ld-m-bar">
        <span><i className="ld-led" aria-hidden="true" /><strong>{title}</strong></span>
        <small>{sub}</small>
      </header>
      {children}
    </article>
  );
}

export function CpuMachine() {
  const frames = useMemo(cpuFrames, []);
  const { ref, i } = useLoop(frames.length, 650, frames.length - 1);
  const f: CpuFrame = frames[i];
  const stages: [string, boolean][] = [["PC", f.stages.pc], ["REGS", f.stages.regs], ["ALU", f.stages.alu], ["MEM", f.stages.mem], ["WB", f.stages.wb]];
  return (
    <Shell title="CPU" sub="RV32I, single cycle" innerRef={ref}>
      <div className="ld-m-body" role="img" aria-label={`CPU running: ${f.text}`}>
        <div className="ld-kv"><span>PC</span><b>0x{h(f.pc, 4)}</b></div>
        <p className="ld-ins" key={i}>{f.text}</p>
        <div className="ld-stages" key={`s${i}`}>
          {stages.map(([n, on], k) => <span key={n} className={on ? "on" : ""} style={{ ["--k" as string]: k }}>{n}</span>)}
        </div>
        <div className="ld-regs">
          {f.regs.map((v, k) => (
            <div key={k} className={f.changed === k ? "chg" : ""}>
              <span>x{k + 1}</span><b key={`${i}-${v}`}>{v}</b>
            </div>
          ))}
        </div>
        <div className="ld-sig">
          {f.signals.map((s) => <span key={s.name} className={s.on ? "on" : ""}>{s.name}</span>)}
          <span className={f.taken ? "on" : ""}>taken</span>
        </div>
        <div className="ld-kv"><span>ALU</span><b>{f.alu === null ? "--" : "0x" + h(f.alu >>> 0, 8)}</b></div>
      </div>
    </Shell>
  );
}

export function RamMachine() {
  const frames = useMemo(ramFrames, []);
  const { ref, i } = useLoop(frames.length, 420, frames.length - 1);
  const f: RamFrame = frames[i];
  return (
    <Shell title="RAM" sub="16 x 8, DRAM" innerRef={ref}>
      <div className="ld-m-body" role="img" aria-label={`RAM running: ${f.op}. ${f.note}`}>
        <div className="ld-kv"><span>OP</span><b>{f.op}</b></div>
        <div className="ld-kv"><span>BUS</span><b>{f.wordLine === null ? "----" : f.wordLine.toString(2).padStart(4, "0")}</b></div>
        <div className="ld-ram">
          {f.cells.map((v, k) => {
            const lost = f.lost[k];
            const live = f.written[k] && !lost;
            return (
              <div key={k} className={`${f.wordLine === k ? "sel " : ""}${lost ? "lost" : live ? "live" : ""}`}>
                <small>{h(k, 1)}</small>
                <b>{lost ? "??" : live ? h(v, 2) : "--"}</b>
                <i style={{ height: live ? `${Math.max(0, 100 - (f.age[k] / (RAM_RETENTION + 1)) * 100)}%` : "0%" }} />
              </div>
            );
          })}
        </div>
        <p className="ld-note">{f.note}</p>
      </div>
    </Shell>
  );
}

export function CacheMachine() {
  const frames = useMemo(cacheFrames, []);
  const { ref, i } = useLoop(frames.length, 850, frames.length - 1);
  const f: CacheFrame = frames[i];
  const sp = f.split;
  return (
    <Shell title="CACHE" sub="128 B, 16 B blocks, LRU" innerRef={ref}>
      <div className="ld-m-body" role="img" aria-label={`Cache running as ${f.design}: ${f.access}${f.hit === null ? "" : f.hit ? ", hit" : ", miss"}`}>
        <div className="ld-kv"><span>DESIGN</span><b>{f.design}</b></div>
        <div className="ld-kv"><span>READ</span><b>{f.addr === null ? "----" : hexAddr(f.addr, 4)}</b></div>
        <div className="ld-split">
          {([["TAG", f.bits.tag, sp?.tag], ["INDEX", f.bits.index, sp?.index], ["OFFSET", f.bits.offset, sp?.offset]] as const).map(([n, bits, v]) => (
            <span key={n} className={n === "INDEX" && sp ? "hot" : ""} style={{ flexGrow: n === "TAG" ? 2 : 1 }}>
              <small>{n} {bits}b</small><b>{v === undefined ? "-" : h(v, 1)}</b>
            </span>
          ))}
        </div>
        <div className="ld-sets" style={{ gridTemplateColumns: `repeat(${f.ways}, 1fr)` }}>
          {f.lines.flatMap((set, si) => set.map((l, wi) => (
            <div key={`${si}-${wi}`} className={`${sp && sp.index === si ? "sel " : ""}${l.valid ? "full" : ""}`}>
              <small>{wi === 0 ? `S${si}` : ""}</small><b>{l.valid ? `T${h(l.tag, 1)}` : "--"}</b>
            </div>
          )))}
        </div>
        <div className={`ld-result ${f.hit === null ? "" : f.hit ? "hit" : "miss"}`} key={i}>
          <b>{f.hit === null ? "READY" : f.hit ? "HIT" : "MISS"}</b>
          <span>{f.hit === false && f.missKind ? f.missKind : f.hit ? "found in the set" : ""}</span>
          <em>{f.hits} hit{f.hits === 1 ? "" : "s"}, {f.misses} miss{f.misses === 1 ? "" : "es"}</em>
        </div>
      </div>
    </Shell>
  );
}

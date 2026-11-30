import { hex, type CacheState } from "./cacheEngine";

/** Draws the cache from engine state only. The selected set is outlined; hit and filled ways carry text labels. */
export function CacheCanvas({ state }: { state: CacheState }) {
  const c = state.cfg;
  const t = state.last;
  const a = t?.access.addr ?? 0;
  const bits = a.toString(2).padStart(16, "0");
  const tagB = bits.slice(0, c.tagBits);
  const idxB = bits.slice(c.tagBits, c.tagBits + c.indexBits);
  const offB = bits.slice(c.tagBits + c.indexBits);
  const total = state.hits + state.misses;
  return (
    <div className="cpu">
      {state.error && <p className="error" role="alert">{state.error}</p>}
      <div className="addrbar" aria-label="Address split">
        <div className="seg"><small>tag ({c.tagBits} bits)</small>{t ? tagB : "-"}<small>{t ? hex(t.tag) : ""}</small></div>
        <div className="seg"><small>index ({c.indexBits} bits)</small>{t ? (c.indexBits ? idxB : "none") : "-"}<small>{t ? `set ${t.index}` : ""}</small></div>
        <div className="seg"><small>offset ({c.offsetBits} bits)</small>{t ? offB : "-"}<small>{t ? `byte ${t.offset}` : ""}</small></div>
        <div className="seg result"><small>last access</small>{t ? (t.hit ? "HIT" : "MISS") : "-"}<small>{t ? `${t.access.kind === "W" ? "write" : "read"} ${hex(t.access.addr, 4)}` : ""}</small></div>
      </div>

      <div className="stats" aria-label="Totals">
        <span>hits {state.hits}</span>
        <span>misses {state.misses}</span>
        <span>hit rate {total ? ((state.hits / total) * 100).toFixed(1) + "%" : "-"}</span>
        <span>conflict {state.conflict}</span>
        <span>capacity {state.capacity}</span>
      </div>

      <div className="sets" role="table" aria-label="Cache contents">
        {state.sets.map((lines, si) => (
          <div key={si} className={t && t.index === si ? "set-row sel" : "set-row"} role="row">
            <span className="set-label">{c.sets === 1 ? "all lines" : `set ${si}`}</span>
            {lines.map((l, wi) => {
              const sel = t && t.index === si && t.way === wi;
              const cls = !l.valid ? "way empty" : sel ? (t!.hit ? "way hit" : "way fill") : "way";
              return (
                <div key={wi} className={cls} role="cell">
                  {l.valid ? `tag ${hex(l.tag)}` : "empty"}
                  <small>
                    {l.valid ? `V${l.dirty ? " D" : ""}` : ""}
                    {sel ? (t!.hit ? " hit" : ` filled${t!.evicted ? `, evicted ${hex(t!.evicted.tag)}${t!.evicted.dirty ? " (dirty)" : ""}` : ""}`) : ""}
                  </small>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <p className="note">Functional model: it shows which accesses hit or miss, not real timing. AMAT uses the hit time and miss penalty you set, which are assumptions. V means valid, D means dirty.</p>

      <ol className="listing scroll" aria-label="Access list">
        {state.accesses.map((x, i) => (
          <li key={i} className={i === state.next ? "next" : i === state.next - 1 ? "ran" : ""}>
            <span className="addr">{i + 1}</span>
            <code>{x.text}</code>
            <span className="tag wide">{i < state.outcomes.length ? state.outcomes[i] : i === state.next ? "next" : ""}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

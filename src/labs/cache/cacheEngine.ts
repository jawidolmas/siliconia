import type { BaseState, Engine, InspectorRow, SimEvent } from "../../engine/types";

export const ADDR_BITS = 16;
export type Policy = "lru" | "fifo" | "random";
export type WritePolicy = "back" | "through";
export type Allocate = "write-allocate" | "no-write-allocate";

export interface CacheConfig {
  source: string;
  size: number; // bytes
  block: number; // bytes
  ways: number; // 0 = fully associative
  policy: Policy;
  write: WritePolicy;
  allocate: Allocate;
  hitTime: number; // cycles, an assumption supplied by the learner
  missPenalty: number; // cycles, an assumption supplied by the learner
}
export interface Access { kind: "R" | "W"; addr: number; text: string }
export interface Line { valid: boolean; dirty: boolean; tag: number; lastUsed: number; inserted: number }
export type MissKind = "compulsory" | "conflict" | "capacity";
export interface Resolved {
  size: number; block: number; sets: number; ways: number; offsetBits: number; indexBits: number; tagBits: number;
  policy: Policy; write: WritePolicy; allocate: Allocate; hitTime: number; missPenalty: number;
}
export interface CacheTrace {
  access: Access; blockAddr: number; tag: number; index: number; offset: number;
  hit: boolean; way: number | null; missKind: MissKind | null;
  evicted: { tag: number; dirty: boolean } | null; memRead: boolean;
  memWrite: "writeback" | "writethrough" | "no-allocate" | null;
}
export interface CacheState extends BaseState {
  cfg: Resolved; sets: Line[][]; accesses: Access[]; next: number; error: string | null; last: CacheTrace | null;
  outcomes: string[]; hits: number; misses: number; compulsory: number; conflict: number; capacity: number;
  memReads: number; memWrites: number; seen: number[]; shadow: number[]; rng: number;
}

export const SAMPLE = `# Two addresses 128 bytes apart share one set in a direct-mapped cache
R 0x0000
R 0x0080
R 0x0000
R 0x0080
R 0x0000
R 0x0080
`;

export const DEFAULT_CONFIG: CacheConfig = {
  source: SAMPLE, size: 128, block: 16, ways: 1, policy: "lru", write: "back",
  allocate: "write-allocate", hitTime: 1, missPenalty: 100,
};

const isPow2 = (n: number) => n > 0 && (n & (n - 1)) === 0;
const log2 = (n: number) => Math.round(Math.log2(n));
export const hex = (n: number, w = 0) => "0x" + n.toString(16).toUpperCase().padStart(w, "0");
const nextRng = (x: number) => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return x >>> 0; };

export function parseAccesses(src: string): Access[] {
  const out: Access[] = [];
  src.split(/\r?\n/).forEach((raw, i) => {
    const t = raw.replace(/[#;].*$/, "").trim();
    if (!t) return;
    const at = `Line ${i + 1}: `;
    const tok = t.split(/[\s,]+/);
    let kind: "R" | "W" = "R";
    if (/^[rw]$/i.test(tok[0])) kind = tok.shift()!.toUpperCase() as "R" | "W";
    const addrTok = tok.shift();
    if (addrTok === undefined || !/^(0x[0-9a-f]+|\d+)$/i.test(addrTok)) throw new Error(`${at}Expected R or W followed by an address, like: R 0x0080`);
    const addr = Number(addrTok);
    if (addr >= 1 << ADDR_BITS) throw new Error(`${at}Address ${addrTok} does not fit in ${ADDR_BITS} bits (max 0xFFFF)`);
    let repeat = 1;
    if (tok.length) {
      const m = /^x(\d+)$/i.exec(tok[0]);
      if (!m || tok.length > 1) throw new Error(`${at}Unexpected "${tok.join(" ")}". Use an optional repeat like x4`);
      repeat = Number(m[1]);
      if (repeat < 1) throw new Error(`${at}Repeat count must be at least 1`);
    }
    for (let k = 0; k < repeat; k++) out.push({ kind, addr, text: `${kind} ${hex(addr, 4)}` });
  });
  if (out.length > 500) throw new Error("Too many accesses (max 500)");
  return out;
}

export const cacheEngine: Engine<CacheState, CacheConfig> = {
  id: "cache",
  fidelity: "functional",

  init(config) {
    const lines = config.size / config.block;
    const ways = config.ways === 0 || config.ways > lines ? lines : config.ways;
    const sets = lines / ways;
    const cfg: Resolved = {
      size: config.size, block: config.block, sets, ways,
      offsetBits: isPow2(config.block) ? log2(config.block) : 0, indexBits: isPow2(sets) ? log2(sets) : 0, tagBits: 0,
      policy: config.policy, write: config.write, allocate: config.allocate, hitTime: config.hitTime, missPenalty: config.missPenalty,
    };
    cfg.tagBits = ADDR_BITS - cfg.offsetBits - cfg.indexBits;
    const empty = Array.from({ length: Number.isFinite(sets) && sets > 0 ? sets : 0 }, () =>
      Array.from({ length: ways }, () => ({ valid: false, dirty: false, tag: 0, lastUsed: 0, inserted: 0 })));
    const base = {
      cycle: 0, cfg, sets: empty, next: 0, last: null, outcomes: [], hits: 0, misses: 0, compulsory: 0, conflict: 0,
      capacity: 0, memReads: 0, memWrites: 0, seen: [], shadow: [], rng: 2463534242,
    };
    if (!isPow2(config.size) || !isPow2(config.block) || config.block > config.size || cfg.tagBits < 1) {
      return { ...base, accesses: [], error: "Cache size and block size must be powers of two, with the block no larger than the cache." };
    }
    try {
      const accesses = parseAccesses(config.source);
      return { ...base, accesses, error: accesses.length === 0 ? "Access list is empty. Add at least one address." : null };
    } catch (e) {
      return { ...base, accesses: [], error: e instanceof Error ? e.message : String(e) };
    }
  },

  step(s) {
    const cycle = s.cycle + 1;
    const ev: SimEvent[] = [];
    if (s.error || s.next >= s.accesses.length) {
      ev.push({ cycle, component: "cache", kind: "fault", detail: s.error ?? "No accesses left to run" });
      return { state: { ...s, cycle }, events: ev, halted: true };
    }
    const c = s.cfg;
    const a = s.accesses[s.next];
    const blockAddr = a.addr >>> c.offsetBits;
    const index = blockAddr & (c.sets - 1);
    const tag = blockAddr >>> c.indexBits;
    const offset = a.addr & (c.block - 1);
    const sets = s.sets.slice();
    const lines = sets[index].map((l) => ({ ...l }));
    sets[index] = lines;
    let { hits, misses, compulsory, conflict, capacity, memReads, memWrites, rng } = s;

    const firstTime = !s.seen.includes(blockAddr);
    const inShadow = s.shadow.includes(blockAddr);
    const seen = firstTime ? [...s.seen, blockAddr] : s.seen;
    const shadow = s.shadow.filter((b) => b !== blockAddr);
    shadow.push(blockAddr);
    if (shadow.length > c.sets * c.ways) shadow.shift();

    ev.push({ cycle, component: "address", kind: "split", detail: `${a.kind === "W" ? "Write" : "Read"} ${hex(a.addr, 4)} splits into tag ${hex(tag)}, index ${index}, offset ${offset}` });
    ev.push({ cycle, component: "cache", kind: "lookup", detail: c.sets === 1 ? `Fully associative: every line's tag is compared with ${hex(tag)}` : `Set ${index} is selected and its ${c.ways} way${c.ways > 1 ? "s are" : " is"} compared with tag ${hex(tag)}` });

    const tr: CacheTrace = { access: a, blockAddr, tag, index, offset, hit: false, way: null, missKind: null, evicted: null, memRead: false, memWrite: null };
    const w = lines.findIndex((l) => l.valid && l.tag === tag);
    let outcome: string;

    if (w >= 0) {
      hits++;
      tr.hit = true; tr.way = w; lines[w].lastUsed = cycle;
      outcome = "hit";
      ev.push({ cycle, component: "cache", kind: "hit", detail: `Hit in way ${w}` });
      if (a.kind === "W") {
        if (c.write === "back") { lines[w].dirty = true; ev.push({ cycle, component: "cache", kind: "write", detail: "Write-back: only the cache line is updated and marked dirty" }); }
        else { memWrites++; tr.memWrite = "writethrough"; ev.push({ cycle, component: "memory", kind: "write", detail: "Write-through: the write also goes to memory" }); }
      }
    } else {
      misses++;
      const kind: MissKind = firstTime ? "compulsory" : inShadow ? "conflict" : "capacity";
      tr.missKind = kind;
      if (kind === "compulsory") compulsory++; else if (kind === "conflict") conflict++; else capacity++;
      outcome = `miss (${kind})`;
      const why = kind === "compulsory" ? "this block was never loaded before" : kind === "conflict" ? "a fully associative cache of the same size would have kept this block, so the set mapping caused the miss" : "even a fully associative cache of this size would have lost this block, so the cache is too small for the working set";
      ev.push({ cycle, component: "cache", kind: "miss", detail: `Miss, ${kind}: ${why}` });
      if (a.kind === "W" && c.allocate === "no-write-allocate") {
        memWrites++; tr.memWrite = "no-allocate";
        ev.push({ cycle, component: "memory", kind: "write", detail: "No-write-allocate: the write goes straight to memory and the cache is not filled" });
      } else {
        let v = lines.findIndex((l) => !l.valid);
        if (v < 0) {
          if (c.policy === "lru") v = lines.reduce((m, l, i) => (l.lastUsed < lines[m].lastUsed ? i : m), 0);
          else if (c.policy === "fifo") v = lines.reduce((m, l, i) => (l.inserted < lines[m].inserted ? i : m), 0);
          else { rng = nextRng(rng); v = rng % lines.length; }
          const old = lines[v];
          tr.evicted = { tag: old.tag, dirty: old.dirty };
          ev.push({ cycle, component: "cache", kind: "evict", detail: `Set is full, ${c.policy.toUpperCase()} evicts way ${v} (tag ${hex(old.tag)})` });
          if (old.dirty) { memWrites++; tr.memWrite = "writeback"; ev.push({ cycle, component: "memory", kind: "write", detail: "The evicted line is dirty, so it is written back to memory first" }); }
        } else {
          ev.push({ cycle, component: "cache", kind: "fill", detail: `Way ${v} is empty and is used for the new block` });
        }
        memReads++; tr.memRead = true; tr.way = v;
        lines[v] = { valid: true, dirty: a.kind === "W" && c.write === "back", tag, lastUsed: cycle, inserted: cycle };
        ev.push({ cycle, component: "memory", kind: "read", detail: `The ${c.block}-byte block is fetched from memory into way ${v}` });
        if (a.kind === "W" && c.write === "through") { memWrites++; tr.memWrite = "writethrough"; ev.push({ cycle, component: "memory", kind: "write", detail: "Write-through: the write also goes to memory" }); }
      }
    }

    const done = s.next + 1 >= s.accesses.length;
    if (done) ev.push({ cycle, component: "cache", kind: "halt", detail: "Access list finished" });
    return {
      state: { ...s, cycle, sets, next: s.next + 1, last: tr, outcomes: [...s.outcomes, outcome], hits, misses, compulsory, conflict, capacity, memReads, memWrites, seen, shadow, rng },
      events: ev, halted: done,
    };
  },

  inspect(s) {
    const c = s.cfg;
    const total = s.hits + s.misses;
    const rows: InspectorRow[] = [
      { group: "Geometry", name: "capacity", value: `${c.size} bytes, ${c.size / c.block} lines of ${c.block} bytes` },
      { group: "Geometry", name: "organization", value: c.sets === 1 ? "fully associative" : c.ways === 1 ? `direct-mapped, ${c.sets} sets` : `${c.ways}-way set-associative, ${c.sets} sets` },
      { group: "Geometry", name: "address bits", value: `tag ${c.tagBits} | index ${c.indexBits} | offset ${c.offsetBits}` },
    ];
    const t = s.last;
    if (t) {
      rows.push(
        { group: "Last access", name: "address", value: `${hex(t.access.addr, 4)} (${t.access.addr.toString(2).padStart(ADDR_BITS, "0")})` },
        { group: "Last access", name: "tag / index / offset", value: `${hex(t.tag)} / ${t.index} / ${t.offset}` },
        { group: "Last access", name: "result", value: t.hit ? "hit" : `miss (${t.missKind})` },
      );
    }
    const rate = total ? (s.hits / total) * 100 : 0;
    rows.push(
      { group: "Results", name: "accesses", value: String(total) },
      { group: "Results", name: "hits / misses", value: `${s.hits} / ${s.misses}` },
      { group: "Results", name: "hit rate", value: total ? `${rate.toFixed(1)}%` : "-" },
      { group: "Results", name: "compulsory misses", value: String(s.compulsory) },
      { group: "Results", name: "conflict misses", value: String(s.conflict) },
      { group: "Results", name: "capacity misses", value: String(s.capacity) },
      { group: "Memory traffic", name: "block fetches", value: String(s.memReads) },
      { group: "Memory traffic", name: "writes to memory", value: String(s.memWrites) },
      { group: "Average access time", name: "AMAT", value: total ? `${(c.hitTime + (s.misses / total) * c.missPenalty).toFixed(2)} cycles` : "-" },
      { group: "Average access time", name: "assumed", value: `hit ${c.hitTime} cycle, miss penalty ${c.missPenalty} cycles` },
    );
    return rows;
  },
};

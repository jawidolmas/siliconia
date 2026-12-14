import type { Sample } from "../../ui-kit/SamplePicker";
import type { CacheConfig } from "./cacheEngine";
import { SAMPLE } from "./cacheEngine";

type Patch = Partial<CacheConfig>;
const lines = (from: number, count: number, step: number) => Array.from({ length: count }, (_, i) => `R 0x${(from + i * step).toString(16).toUpperCase().padStart(4, "0")}`).join("\n");

/** Access traces for the cache lab. Each one also sets the cache it is meant for. */
export const CACHE_SAMPLES: Sample<Patch>[] = [
  { id: "conflict", title: "Two addresses, one set", note: "Direct-mapped, 128 B. Addresses 128 bytes apart evict each other every time.", source: SAMPLE, patch: { size: 128, block: 16, ways: 1, policy: "lru" } },
  {
    id: "assoc", title: "The same two, with 2 ways",
    note: "Two ways hold both addresses, so only the first two reads miss.",
    source: SAMPLE, patch: { size: 128, block: 16, ways: 2, policy: "lru" },
  },
  {
    id: "spatial", title: "Walking through memory",
    note: "Word by word, 16 B blocks: one miss, then three hits, for every block.",
    source: `# Spatial locality: one miss brings in the next three words too\n${lines(0, 16, 4)}\n`,
    patch: { size: 128, block: 16, ways: 1, policy: "lru" },
  },
  {
    id: "temporal", title: "Reading the same few again",
    note: "Temporal locality: the first read of each block misses, every repeat hits.",
    source: `# Three blocks, each read four times in a row
R 0x0040 x4
R 0x0050 x4
R 0x0060 x4
`,
    patch: { size: 128, block: 16, ways: 1, policy: "lru" },
  },
  {
    id: "capacity", title: "A loop bigger than the cache",
    note: "Ten blocks in a cache that holds eight. With LRU every read of the second pass misses too.",
    source: `# Capacity misses: 160 bytes read twice through a 128 byte cache\n${lines(0, 10, 16)}\n${lines(0, 10, 16)}\n`,
    patch: { size: 128, block: 16, ways: 0, policy: "lru" },
  },
  {
    id: "writes", title: "Writes and write policy",
    note: "Compare write-back with write-through, and write-allocate with no-write-allocate.",
    source: `# Writes, then reads of the same blocks
W 0x0000
W 0x0000
R 0x0000
W 0x0010
R 0x0010
W 0x0080
R 0x0000
`,
    patch: { size: 128, block: 16, ways: 1, policy: "lru" },
  },
];

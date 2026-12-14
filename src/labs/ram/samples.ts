import type { Sample } from "../../ui-kit/SamplePicker";
import type { RamConfig } from "./ramEngine";
import { SAMPLE } from "./ramEngine";

type Patch = Partial<RamConfig>;

/** Operation lists for the RAM lab. DRAM loses a row after 6 cycles without a refresh, SRAM never does. */
export const RAM_SAMPLES: Sample<Patch>[] = [
  { id: "mixed", title: "Write, read, refresh, forget", note: "DRAM: one refresh saves a row, and the row left alone is lost.", source: SAMPLE, patch: { kind: "dram" } },
  {
    id: "basic", title: "Write and read back",
    note: "Three words written, three read. Watch the decoder pick one word line each time.",
    source: `# Write three words, then read them back
W 0x0 0x11
W 0x1 0x22
W 0x2 0x33
R 0x0
R 0x1
R 0x2
`,
    patch: { kind: "dram" },
  },
  {
    id: "forget", title: "Forget to refresh",
    note: "DRAM leaks. After 8 idle cycles the row is gone and the read returns nothing useful.",
    source: `# Eight idle cycles is longer than the retention time
W 0x5 0xFF
NOP 8
R 0x5
`,
    patch: { kind: "dram" },
  },
  {
    id: "refresh", title: "Refresh in time",
    note: "The same wait, with a refresh in the middle. The value survives.",
    source: `# A refresh halfway keeps the row alive
W 0x5 0xFF
NOP 4
REFRESH
NOP 4
R 0x5
`,
    patch: { kind: "dram" },
  },
  {
    id: "sram", title: "SRAM does not forget",
    note: "Each cell is a latch, so twenty idle cycles change nothing.",
    source: `# No refresh needed
W 0x9 0x42
NOP 20
R 0x9
`,
    patch: { kind: "sram" },
  },
];

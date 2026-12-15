import { describe, expect, it } from "vitest";
import { assemble } from "./asm";
import { compile } from "./cc";
import { Machine } from "./machine";
import { DATA_BASE, RODATA_BASE, RODATA_LIMIT, regionOf } from "./memmap";
import { Trace } from "./trace";

const EXIT = "\nli a7, 93\necall";
const withImage = (src: string, image: { data?: number[]; rodata?: number[] }) => {
  const p = { ...assemble(src + EXIT), ...image };
  const t = new Trace(p);
  t.runToEnd();
  return t;
};

describe("memory images", () => {
  it("classifies the read-only region", () => {
    expect(regionOf(RODATA_BASE, 0x1100, RODATA_BASE + 8)).toBe("rodata");
    expect(regionOf(RODATA_BASE + 8, 0x1100, RODATA_BASE + 8)).toBe("unmapped");
    expect(regionOf(RODATA_BASE)).toBe("rodata");
    expect(regionOf(RODATA_LIMIT - 4)).toBe("rodata");
    expect(regionOf(RODATA_LIMIT)).toBe("data");
    expect(regionOf(0x7ffc, 0x1100)).toBe("unmapped");
  });

  it("loads static data before the first instruction and keeps it across step back", () => {
    const t = withImage("li s0, 0x10000\nlw a1, 0(s0)\nlw a2, 4(s0)\nlbu a3, 8(s0)", { data: [1, 0, 0, 0, 0xff, 0xff, 0xff, 0xff, 200] });
    expect([t.machine.regs[11], t.machine.regs[12], t.machine.regs[13]]).toEqual([1, -1, 200]);
    t.seek(0);
    expect(t.machine.mem[DATA_BASE]).toBe(1);
    expect(t.machine.mem[DATA_BASE + 8]).toBe(200);
  });

  it("reads string data and refuses writes to it", () => {
    const text = [104, 105, 0];
    const ok = withImage("li s0, 0x8000\nlbu a1, 1(s0)", { rodata: text });
    expect(ok.machine.regs[11]).toBe(105);
    const bad = withImage("li s0, 0x8000\nsb zero, 0(s0)", { rodata: text });
    expect(bad.machine.fault!.kind).toBe("write-readonly");
    expect(bad.machine.fault!.message).toMatch(/Write to read-only memory/);
    expect(bad.machine.mem[RODATA_BASE]).toBe(104);
  });

  it("maps only as much read-only data as was loaded", () => {
    const t = withImage("li s0, 0x8010\nlw a1, 0(s0)", { rodata: [1, 2, 3, 0] });
    expect(t.machine.fault!.kind).toBe("unmapped");
  });

  it("print_str reads a C string and stops at the zero byte", () => {
    const t = withImage("li a0, 0x8000\nli a7, 3\necall", { rodata: [104, 105, 0, 120, 0] });
    expect(t.machine.out).toBe("hi");
    const ev = t.records().flatMap((r) => r.events).find((e) => e.kind === "output")!;
    expect([ev.provenance, ev.detail]).toEqual(["runtime", 'Printed string "hi"']);
  });

  it("print_str reports a bad pointer as a fault of the call", () => {
    const t = withImage("li a0, 0\nli a7, 3\necall", {});
    expect(t.machine.fault!.kind).toBe("null-deref");
    expect(t.machine.fault!.message).toMatch(/^print_str: Null pointer dereference/);
  });

  it("refuses images that do not fit", () => {
    expect(() => new Machine({ ...assemble("nop"), data: new Array(0x10001).fill(0) })).toThrow(/Too much static data/);
    expect(() => new Machine({ ...assemble("nop"), rodata: new Array(0x8001).fill(0) })).toThrow(/Too many string literals/);
  });

  it("compiled programs carry their globals and strings as images", () => {
    const { program } = compile('int g = 258;\nchar *s = "ab";\nint main() { return 0; }\n');
    expect(program.data!.slice(0, 4)).toEqual([2, 1, 0, 0]);
    expect(program.rodata).toEqual([97, 98, 0]);
    expect(new DataView(new Uint8Array(program.data!).buffer).getUint32(4, true)).toBe(RODATA_BASE);
  });
});

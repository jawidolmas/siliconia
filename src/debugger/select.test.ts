import { describe, expect, it } from "vitest";
import { compile } from "./cc";
import { alive, lastWrite, links, select, type Selection } from "./select";
import { DebugSession } from "./session";

const SRC = `int *leak(void) {
  int x = 5;
  return &x;
}
int main(void) {
  int *h = malloc(4);
  *h = 7;
  int *p = leak();
  free(h);
  return 0;
}`;

describe("following an object", () => {
  const s = new DebugSession(compile(SRC).program);
  const m = s.trace.machine;
  const to = (line: number) => { while (s.line !== line) s.nextLine(); };
  const args = () => [m, s.trace.records(), s.trace.position] as const;
  const local = (frame: number, name: string): Selection => {
    const v = m.variables(frame).find((x) => x.info.name === name)!;
    return select(...args(), name, v.addr, v.info.type);
  };
  const writer = (o: Selection) => {
    const i = lastWrite(s.trace.records(), s.trace.position, o.addr, o.size, o.born);
    return i === null ? null : s.trace.records()[i].line;
  };

  it("finds the line that wrote it and follows the pointer", () => {
    to(8);
    const h = local(0, "h");
    expect(writer(h)).toBe(6);
    const [l] = links(m, h);
    expect(writer(select(...args(), l.name, l.addr, l.type))).toBe(7);
  });

  it("says a returned local is gone", () => {
    s.reset();
    to(3);
    const x = local(1, "x");
    expect(alive(...args(), x)).toBe(true);
    to(9);
    expect(alive(...args(), x)).toBe(false);
  });

  it("jumps to the moment of a write", () => {
    const h = local(0, "h");
    const i = lastWrite(s.trace.records(), s.trace.position, h.addr, h.size, h.born)!;
    s.seek(i + 1);
    expect([s.trace.position, s.span]).toEqual([i + 1, [i, i + 1]]);
  });
});

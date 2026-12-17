import { describe, expect, it } from "vitest";
import { compile } from "./cc";
import { Trace } from "./trace";

const run = (source: string) => {
  const t = new Trace(compile(source).program);
  t.runToEnd();
  return t.machine.out;
};

describe("printf, puts and #include", () => {
  it("prints text and values", () => {
    const source = `#include <stdio.h>
int main(void) {
  int n = -7;
  printf("Hello,World\\n");
  printf("%d %i %u %c %s 100%%\\n", n, 8, 9, 'x', "ok");
  puts("end");
  return 0;
}`;
    expect(run(source)).toBe("Hello,World\n-7 8 9 x ok 100%\nend\n");
  });
  it("keeps line numbers after an include", () => {
    expect(() => compile("#include <stdio.h>\nint main(void) {\n  return y;\n}")).toThrow(/Line 3/);
  });
  it("explains what it cannot do", () => {
    const of = (body: string) => () => compile(`int main(void) { ${body} return 0; }`);
    expect(of('printf("%f", 1);')).toThrow(/supports %d/);
    expect(of('printf("%d");')).toThrow(/more % places/);
    expect(of('printf("a", 1);')).toThrow(/more values/);
  });
});

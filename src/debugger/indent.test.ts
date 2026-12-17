import { describe, expect, it } from "vitest";
import { editFor } from "./ui/indent";

const apply = (text: string, start: number, end: number, key: "Tab" | "Outdent" | "Enter") => {
  const e = editFor(text, start, end, key);
  return e ? text.slice(0, e.from) + e.insert + text.slice(e.to) : text;
};

describe("editor keys", () => {
  it("indents at the caret", () => expect(apply("ab", 1, 1, "Tab")).toBe("a  b"));
  it("indents and outdents every selected line", () => {
    expect(apply("a\nb\nc", 0, 3, "Tab")).toBe("  a\n  b\nc");
    expect(apply("  a\n  b\nc", 0, 7, "Outdent")).toBe("a\nb\nc");
  });
  it("leaves a line with no indent alone", () => expect(editFor("a", 1, 1, "Outdent")).toBeNull());
  it("keeps the indent on Enter and adds one after a brace", () => {
    expect(apply("  x;", 4, 4, "Enter")).toBe("  x;\n  ");
    expect(apply("f() {", 5, 5, "Enter")).toBe("f() {\n  ");
  });
  it("works at the very start, even before an empty first line", () => expect(apply("\na", 0, 0, "Enter")).toBe("\n\na"));
});

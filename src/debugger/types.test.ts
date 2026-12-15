import { describe, expect, it } from "vitest";
import { CHAR, INT, VOID, array, isInteger, isPtr, ptr, same, sizeOf, typeName } from "./cc/types";

describe("types", () => {
  it("has the sizes of a 32-bit machine", () => {
    expect(sizeOf(INT)).toBe(4);
    expect(sizeOf(CHAR)).toBe(1);
    expect(sizeOf(ptr(CHAR))).toBe(4);
    expect(sizeOf(ptr(ptr(INT)))).toBe(4);
    expect(sizeOf(array(INT, 7))).toBe(28);
    expect(sizeOf(array(CHAR, 5))).toBe(5);
    expect(sizeOf(array(ptr(CHAR), 3))).toBe(12);
    expect(sizeOf(VOID)).toBe(1);
  });
  it("compares types structurally", () => {
    expect(same(ptr(INT), ptr(INT))).toBe(true);
    expect(same(ptr(INT), ptr(CHAR))).toBe(false);
    expect(same(ptr(ptr(INT)), ptr(INT))).toBe(false);
    expect(same(array(INT, 3), array(INT, 3))).toBe(true);
    expect(same(array(INT, 3), array(INT, 4))).toBe(false);
    expect(same(INT, CHAR)).toBe(false);
  });
  it("names types the way C reads them", () => {
    expect(typeName(INT)).toBe("int");
    expect(typeName(ptr(CHAR))).toBe("char*");
    expect(typeName(ptr(ptr(INT)))).toBe("int**");
    expect(typeName(array(INT, 5))).toBe("int[5]");
    expect(typeName(array(INT, -1))).toBe("int[]");
  });
  it("tells integers and pointers apart", () => {
    expect(isInteger(INT) && isInteger(CHAR)).toBe(true);
    expect(isInteger(ptr(INT))).toBe(false);
    expect(isPtr(ptr(INT))).toBe(true);
    expect(isPtr(array(INT, 2))).toBe(false);
  });
});

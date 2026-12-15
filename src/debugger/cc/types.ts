/** The types of the C subset. `char` is signed 8 bits, `int` and pointers are 32 bits. */
export type Type =
  | { k: "int" }
  | { k: "char" }
  | { k: "void" }
  | { k: "ptr"; to: Type }
  /** `n` is -1 for an array whose size comes from its initialiser, such as `int a[] = {1, 2}`. */
  | { k: "array"; of: Type; n: number };

export const INT: Type = { k: "int" };
export const CHAR: Type = { k: "char" };
export const VOID: Type = { k: "void" };
export const ptr = (to: Type): Type => ({ k: "ptr", to });
export const array = (of: Type, n: number): Type => ({ k: "array", of, n });

export const isPtr = (t: Type): t is Extract<Type, { k: "ptr" }> => t.k === "ptr";
export const isInteger = (t: Type) => t.k === "int" || t.k === "char";

/** Size in bytes. `void` counts as 1, as it does in GNU C; arithmetic on void pointers is refused separately. */
export function sizeOf(t: Type): number {
  switch (t.k) {
    case "int": case "ptr": return 4;
    case "char": case "void": return 1;
    case "array": return t.n * sizeOf(t.of);
  }
}

export function same(a: Type, b: Type): boolean {
  if (a.k !== b.k) return false;
  if (a.k === "ptr") return same(a.to, (b as typeof a).to);
  if (a.k === "array") return a.n === (b as typeof a).n && same(a.of, (b as typeof a).of);
  return true;
}

export function typeName(t: Type): string {
  switch (t.k) {
    case "ptr": return `${typeName(t.to)}*`;
    case "array": return `${typeName(t.of)}[${t.n < 0 ? "" : t.n}]`;
    default: return t.k;
  }
}

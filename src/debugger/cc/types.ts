/** The types of the C subset. `char` is signed 8 bits, `int` and pointers are 32 bits. */
export type Type =
  | { k: "int" }
  | { k: "char" }
  | { k: "void" }
  | { k: "ptr"; to: Type }
  /** `n` is -1 for an array whose size comes from its initialiser, such as `int a[] = {1, 2}`. */
  | { k: "array"; of: Type; n: number }
  | StructType;

export interface Field { name: string; type: Type; offset: number }
/**
 * One `struct Name`. A single object stands for each tag, filled in when the definition is read, so a struct can
 * hold pointers to itself. `size` is 0 while the struct is only declared.
 */
export interface StructType { k: "struct"; tag: string; fields: Field[]; size: number; align: number }

export const INT: Type = { k: "int" };
export const CHAR: Type = { k: "char" };
export const VOID: Type = { k: "void" };
export const ptr = (to: Type): Type => ({ k: "ptr", to });
export const array = (of: Type, n: number): Type => ({ k: "array", of, n });

export const struct = (tag: string): StructType => ({ k: "struct", tag, fields: [], size: 0, align: 1 });
export const alignOf = (t: Type): number => (t.k === "array" ? alignOf(t.of) : t.k === "struct" ? t.align : sizeOf(t));
const roundUp = (n: number, to: number) => Math.ceil(n / to) * to;
/** Give a struct its fields, placed and padded as C compilers do it. */
export function defineStruct(s: StructType, members: { name: string; type: Type }[]): void {
  let at = 0;
  for (const m of members) {
    const a = alignOf(m.type);
    at = roundUp(at, a);
    s.fields.push({ name: m.name, type: m.type, offset: at });
    s.align = Math.max(s.align, a);
    at += sizeOf(m.type);
  }
  s.size = roundUp(at, s.align);
}
/** True for a struct, or an array of structs, that has been declared but not defined. */
export const incomplete = (t: Type): boolean => (t.k === "array" ? incomplete(t.of) : t.k === "struct" && t.size === 0);

export const isPtr = (t: Type): t is Extract<Type, { k: "ptr" }> => t.k === "ptr";
export const isInteger = (t: Type) => t.k === "int" || t.k === "char";

/** Size in bytes. `void` counts as 1, as it does in GNU C; arithmetic on void pointers is refused separately. */
export function sizeOf(t: Type): number {
  switch (t.k) {
    case "int": case "ptr": return 4;
    case "char": case "void": return 1;
    case "array": return t.n * sizeOf(t.of);
    case "struct": return t.size;
  }
}

export function same(a: Type, b: Type): boolean {
  if (a.k !== b.k) return false;
  if (a.k === "ptr") return same(a.to, (b as typeof a).to);
  if (a.k === "array") return a.n === (b as typeof a).n && same(a.of, (b as typeof a).of);
  // Each struct tag is one object, so two struct types match only when they are that object.
  return a.k === "struct" ? a === b : true;
}

export function typeName(t: Type): string {
  switch (t.k) {
    case "ptr": return `${typeName(t.to)}*`;
    case "array": return `${typeName(t.of)}[${t.n < 0 ? "" : t.n}]`;
    case "struct": return `struct ${t.tag}`;
    default: return t.k;
  }
}

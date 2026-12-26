/**
 * The types of the C subset. `char` is 8 bits, `short` 16, `int`, `long` and pointers 32. Integers are signed unless
 * `unsigned` is set; `long` is another name for `int` on this machine.
 */
export type Type =
  | { k: "int"; unsigned?: true }
  | { k: "short"; unsigned?: true }
  /** `bool` (C++) is an unsigned byte that only ever holds 0 or 1. */
  | { k: "char"; unsigned?: true; bool?: true }
  | { k: "void" }
  /** With `ref`, a C++ reference: stored as an address, and followed on every use. */
  | { k: "ptr"; to: Type; ref?: true }
  /** `n` is -1 for an array whose size comes from its initialiser, such as `int a[] = {1, 2}`. */
  | { k: "array"; of: Type; n: number }
  | StructType;

export interface Field { name: string; type: Type; offset: number }
/**
 * One `struct Name`. A single object stands for each tag, filled in when the definition is read, so a struct can
 * hold pointers to itself. `size` is 0 while the struct is only declared. A struct written without a name has an
 * empty `tag`, and takes the `alias` of the first `typedef` that names it.
 */
/** What a C++ class has beyond its data. The functions themselves are named `Class::name`. */
export interface ClassInfo { name: string; methods: Set<string>; private: Set<string>; ctor: boolean; dtor: boolean }

export interface StructType {
  cls?: ClassInfo; k: "struct"; tag: string; fields: Field[]; size: number; align: number; alias?: string }

export const INT: Type = { k: "int" };
export const CHAR: Type = { k: "char" };
export const SHORT: Type = { k: "short" };
export const UINT: Type = { k: "int", unsigned: true };
export const USHORT: Type = { k: "short", unsigned: true };
export const UCHAR: Type = { k: "char", unsigned: true };
export const VOID: Type = { k: "void" };
export const BOOL: Type = { k: "char", unsigned: true, bool: true };
export const ptr = (to: Type): Type => ({ k: "ptr", to });
export const reference = (to: Type): Type => ({ k: "ptr", to, ref: true });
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

export const isRef = (t: Type): t is Extract<Type, { k: "ptr" }> => t.k === "ptr" && !!t.ref;
export const isBool = (t: Type): boolean => t.k === "char" && !!t.bool;
/** A class whose objects must be constructed or destroyed. Such an object is never copied whole. */
export const managed = (t: Type): boolean => (t.k === "array" ? managed(t.of) : t.k === "struct" && !!(t.cls?.ctor || t.cls?.dtor));
export const isPtr = (t: Type): t is Extract<Type, { k: "ptr" }> => t.k === "ptr";
export const isInteger = (t: Type): t is Extract<Type, { k: "int" | "short" | "char" }> => t.k === "int" || t.k === "short" || t.k === "char";
/** Only `unsigned int` stays unsigned in arithmetic: the narrower types are promoted to `int`, which holds them all. */
export const staysUnsigned = (t: Type) => t.k === "int" && !!t.unsigned;

/** Size in bytes. `void` counts as 1, as it does in GNU C; arithmetic on void pointers is refused separately. */
export function sizeOf(t: Type): number {
  switch (t.k) {
    case "int": case "ptr": return 4;
    case "short": return 2;
    case "char": case "void": return 1;
    case "array": return t.n * sizeOf(t.of);
    case "struct": return t.size;
  }
}

export function same(a: Type, b: Type): boolean {
  if (a.k !== b.k) return false;
  if (a.k === "ptr") return !!a.ref === !!(b as typeof a).ref && same(a.to, (b as typeof a).to);
  if (a.k === "array") return a.n === (b as typeof a).n && same(a.of, (b as typeof a).of);
  if (isBool(a) !== isBool(b)) return false;
  if (isInteger(a)) return a.unsigned === (b as typeof a).unsigned;
  // Each struct tag is one object, so two struct types match only when they are that object.
  return a.k === "struct" ? a === b : true;
}

/** The element type of a (possibly multi-dimensional) array, and its sizes written as `[2][3]`. */
const dims = (t: Type): [Type, string] => {
  let d = "";
  while (t.k === "array") { d += `[${t.n < 0 ? "" : t.n}]`; t = t.of; }
  return [t, d];
};

export function typeName(t: Type): string {
  switch (t.k) {
    case "ptr": { const [b, d] = dims(t.to); return d ? `${typeName(b)} (*)${d}` : `${typeName(t.to)}${t.ref ? "&" : "*"}`; }
    case "array": { const [b, d] = dims(t); return typeName(b) + d; }
    case "struct": return t.tag ? `struct ${t.tag}` : t.alias ?? "struct (no name)";
    case "void": return "void";
    default: return isBool(t) ? "bool" : t.unsigned ? `unsigned ${t.k}` : t.k;
  }
}

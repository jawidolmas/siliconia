/**
 * Siliconia's simulated memory map for the debugger.
 * These addresses belong to the execution model, never to the user's real RAM.
 *
 *   0x00000000 - 0x00000fff  unmapped; any access is a null-pointer dereference
 *   0x00001000 - 0x00007fff  code (read-only; filled from the program)
 *   0x00008000 - 0x0000ffff  read-only data: string literals (writing to it is a fault, as in real C)
 *   0x00010000 - 0x0001ffff  globals and static data (initial values are loaded before the program runs)
 *   0x00020000 - 0x0005ffff  heap (simulated malloc and free; every access is checked against the allocation table)
 *   0x00060000 - 0x0006ffff  guard gap; touching it means the stack ran away
 *   0x00070000 - 0x0007ffff  stack (grows down from STACK_TOP)
 */
export const MEM_SIZE = 0x80000;
export const CODE_BASE = 0x1000;
export const CODE_LIMIT = 0x8000;
export const RODATA_BASE = 0x8000;
export const RODATA_LIMIT = 0x10000;
export const DATA_BASE = 0x10000;
export const DATA_LIMIT = 0x20000;
export const HEAP_BASE = 0x20000;
export const HEAP_LIMIT = 0x60000;
/** Bytes of guard space before every heap block. Overflowing a block lands in it or in the block's rounding pad, so it is caught. */
export const HEAP_REDZONE = 16;
/** Bytes of guard space on each side of every stack and global array the compiler lays out. */
export const ARRAY_GUARD = 16;
export const STACK_LIMIT = 0x70000;
export const STACK_TOP = 0x80000;

export type Region = "null" | "code" | "rodata" | "data" | "heap" | "guard" | "stack" | "unmapped";

/**
 * Which region an address falls in. `codeEnd` and `rodataEnd` are the ends of what the program actually loaded,
 * so the unused parts of the code and read-only regions are unmapped.
 */
export function regionOf(addr: number, codeEnd: number = CODE_LIMIT, rodataEnd: number = RODATA_LIMIT): Region {
  const a = addr >>> 0;
  if (a < CODE_BASE) return "null";
  if (a < codeEnd) return "code";
  if (a < RODATA_BASE) return "unmapped";
  if (a < rodataEnd) return "rodata";
  if (a < DATA_BASE) return "unmapped";
  if (a < DATA_LIMIT) return "data";
  if (a < HEAP_LIMIT) return "heap";
  if (a < STACK_LIMIT) return "guard";
  if (a < STACK_TOP) return "stack";
  return "unmapped";
}

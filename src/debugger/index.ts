export { assemble, AsmError, type AsmLine, type Program } from "./asm";
export { compile, CompileError, type CompileResult } from "./cc";
export type { DebugEvent, Provenance } from "./events";
export { decode, disasm, encode, regName, type Instr } from "./isa";
export { Machine, alu, DEFAULT_MAX_STEPS, type Access, type Block, type BulkChange, type Fault, type FaultKind, type FrameDelta, type HeapDelta, type MachineOptions, type MemChange, type RegChange, type StepRecord } from "./machine";
export { ARRAY_GUARD, CODE_BASE, DATA_BASE, HEAP_BASE, HEAP_LIMIT, HEAP_REDZONE, STACK_LIMIT, STACK_TOP, regionOf, type Region } from "./memmap";
export { REF_C_PROGRAMS, type RefCProgram } from "./programs";
export { Trace } from "./trace";
export { addressOf, declare, type DebugInfo, type Frame, type FuncInfo, type Place, type VarInfo } from "./vars";

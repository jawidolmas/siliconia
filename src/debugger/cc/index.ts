import { assemble, type AsmLine, type Program } from "../asm";
import { CodeGen } from "./codegen";
import { parse } from "./parser";

export { CompileError } from "./lexer";

export interface CompileResult {
  program: Program;
  /** The generated assembly, each line tagged with the C line it came from. */
  asm: AsmLine[];
  functions: { name: string; line: number; endLine: number; address: number }[];
}

/** Compile a C-subset program to RV32IM. Throws CompileError (bad C) or AsmError (a limit such as branch range). */
export function compile(source: string): CompileResult {
  const funcs = parse(source);
  const asm = new CodeGen(funcs).generate();
  const program = assemble(asm);
  return { program, asm, functions: funcs.map((f) => ({ name: f.name, line: f.line, endLine: f.endLine, address: program.labels[f.name] })) };
}

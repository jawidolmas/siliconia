# ADR: the debugger's next language, C++ or Python

**Status:** Accepted: C++ for now, all four stages, up to virtual functions. Python is left out for now.
**Date:** 26 December 2026

## Context

The C subset, the trace, the panels, ten debugger challenges and four lessons are built. The roadmap says C++
(`new`/`delete`, classes) comes after the C subset is solid. Python is the other candidate.

What any new language must keep (roadmap, Phase 4):

- Every panel reads the execution trace and never invents what the CPU, memory or cache did.
- Every executed instruction maps to a source line, and stepping back is bit-exact.
- The build stays one self-contained `dist/index.html` (742.84 kB today, measured).
- Results are checked against a real compiler or interpreter, never typed by hand.

## Decision

Add a **C++ subset** to the existing compiler. Do not add Python now.

## Options

### A. C++ subset in our compiler

New syntax is lowered to the same RV32IM, so `machine.ts`, `trace.ts` and every panel keep working on the same
records.

| For | Against |
| --- | --- |
| Source, memory, CPU and cache views all stay true | Parser and code generator grow; C++ has a lot of surface |
| `new`/`delete`, references, destructors and vtables are memory ideas, which is what this tool shows | It will always be a subset, and must say so clearly |
| Small addition to the bundle | Students may paste STL code and be refused |

### B. Python through Pyodide (CPython in WebAssembly)

The WebAssembly binary alone is about 9 MB before compression and the standard library about 2.5 MB
(figures from [pyodide pull request 6240](https://github.com/pyodide/pyodide/pull/6240), not measured here).

| For | Against |
| --- | --- |
| Real Python semantics | Breaks the small single-file build |
| Line tracing is available through `sys.settrace` | No RV32 instructions, so no CPU or cache view; anything shown there would be invented |
| | Stepping back needs a second trace format of object snapshots |

### C. Our own Python interpreter in TypeScript

Small to ship, but it needs its own object model, trace and panels, and it still has no CPU or cache view. It is a
second product beside this one, and Python Tutor already covers much of it.

## Scope of the C++ subset

Each stage ships alone, with tests, docs and at least one reference program.

| Stage | Adds | What the student sees | Main changes |
| --- | --- | --- | --- |
| 1 | `bool`, `nullptr`, references `T &`, `new`, `delete`, `new[]`, `delete[]` | A reference is an address; heap blocks say how they were made | lexer, parser, types, codegen; allocation kind in `Block`; fault `mismatched-free` |
| 2 | `class` and `struct` with member functions, `this`, `public`/`private`, constructors, destructors | `this` as a hidden parameter; destructors running at the end of a scope | parser, codegen (destructors on `}`, `return`, `break`, `continue`), frame names |
| 3 | Function and constructor overloading, default arguments | Two functions with one name are two addresses | name mangling, shown demangled in every panel |
| 4 | Single inheritance, `virtual`, `override`, virtual destructors | The vtable in read-only memory and the pointer to it inside the object | layout, indirect calls, pointer diagram |

**Not planned:** templates, the STL (including `std::string`, `vector` and `iostream`), exceptions, multiple
inheritance, operator overloading, lambdas, `auto`, namespaces. Each gets a clear "not supported" message.

Output stays `print_int`, `print_str` and `putchar`. `std::cout` needs operator overloading and a library, and a
special case for it would teach something untrue.

## Rules

- **C stays C.** `compile(source, { language: "c" | "cpp" })`, default `"c"`. `class`, `new`, `this` and `bool` are
  keywords only in C++ mode, so no existing C program changes meaning.
- **The page says which language it is.** A picker beside the editor, saved with the program.
- **Undefined behaviour is reported.** `delete` on a `new[]` block, `delete[]` on a `new` block, and mixing `free`
  with either, stop the run with `mismatched-free`.
- **`new` cannot throw here.** With no exceptions, running out of heap stops the run with its own message. It does
  not return NULL.
- **Verification.** C++ reference programs run through native `g++` in `scripts/debugger_gcc_check.ts`, and
  output and exit code must match. All current C programs must still match `gcc`.

## Stage 1 in detail (build this first)

1. `language` option through `compile`, the session and the page.
2. `bool`, `true`, `false` (one byte) and `nullptr`.
3. References: locals and parameters first. Stored as a pointer, dereferenced on every use, shown as
   `int &r` with the address it holds and drawn as an arrow. Reference return types wait for stage 2.
4. `new T`, `new T(value)`, `new T[n]`, `delete p`, `delete[] p`. Deleting `nullptr` does nothing.
5. `Block` gets `by: "malloc" | "new" | "new[]"`, shown in the heap table.
6. Six reference programs checked with `g++`.

## Consequences

- Every later panel feature works for both languages.
- The compiler becomes the largest part of the debugger. After stage 2, review whether `codegen.ts` (908 lines
  today) should be split before going on.
- Python stays possible later as a separate source-and-objects view, without CPU or cache panels.

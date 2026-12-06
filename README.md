# Siliconia Lab

Interactive hardware engineering platform. See `docs/ENGINE_CONTRACT.md`.

```
npm install
npm run dev     # start with hot reload
npm run build   # then open dist/index.html by double-click (self-contained)
npm test        # engine tests
```

Layout
- `src/engine/` shared contract, Runner (replay, breakpoints), hook
- `src/labs/` one folder per lab; `registry.tsx` lists them
- `src/ui-kit/` shared lab shell: controls, inspector, timeline, fidelity badge
- `src/app/` app shell and the six destinations
- `content/` lessons (Phase 2) · `challenges/` challenge definitions (Phase 2)

Labs: `cpu` (RV32I single-cycle, assembler, fault injection), `ram` (SRAM/DRAM), `cache` (policies, miss classification) and `counter` (engine test).

Status: Phase 2 closed (challenge engine, 25 challenges, 10 lessons, Academy, progress in the browser). Content checked against lecture notes and RARS. Not done: exit test with students (first task of Phase 3), accounts (Phase 3). See `docs/PHASE2_PLAN.md`.

Deferred
- Web Workers for simulation. Engines run on the main thread; revisit when a lab needs it (pipeline, RTL).
- CI (GitHub Actions: typecheck, test, build). Skipped for now; solo dev, no testers yet. Revisit before Phase 2 challenge runner.
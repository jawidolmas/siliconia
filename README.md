# HW Lab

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

Labs: `cpu` (RV32I single-cycle, assembler, fault injection) and `counter` (engine test). Next: RAM and cache labs (Phase 1).

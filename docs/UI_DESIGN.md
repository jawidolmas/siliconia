# Siliconia UI design

Status: proposed. Audited against commit `b0afd05` on 11 December 2026.

One sentence: **the simulation gets the screen; everything else gets out of its way.**

## 1. Principles

1. One screen, one job, one primary button.
2. The canvas is the product. Chrome is quiet.
3. One navigation level on screen. No sidebar beside a sidebar.
4. Same thing, same place, same name, in every lab.
5. Text on demand. Short label first, explanation behind `?`.
6. Never colour alone. Every signal and status also has a shape, line style or word.
7. Finish one lab to this standard before adding another.

## 2. Audit

Measured on a 1536×740 viewport unless noted.

| Problem | Evidence |
|---|---|
| Two stacked sidebars | Main menu plus lab list take about 29% of width |
| Lab starts below the fold | Canvas panel starts 447–630 px down in seven labs |
| Pages are long | Home 1263 px (305 words), Practice 1841 px, Circuit builder 1608 px |
| Empty space | Home leaves about a quarter of a wide screen blank |
| Overflow | Latches and Technology mapping clip on the right |
| Nested scrolling | Page, events list, pipeline diagram, cache sets and RAM listing scroll separately |
| No visual system | 43 hex colours, 22 font sizes, 15 corner radius values |
| Unclear features | Daily loop, Academy, Arena, missions and mastery overlap |
| Noise | Disabled "Phase 3/4/5" menu items; "Counter (engine test)" visible to learners |
| Mobile | Builder board starts 931 px down on a 390 px screen |

## 3. Design tokens

All CSS uses these variables. No raw hex outside `tokens.css`.

### 3.1 Colour: Pistachio

| Token | Value | Use | Contrast on white |
|---|---|---|---|
| `--green-900` | `#1B3B1A` | Text, top bar | 12.5 |
| `--green-700` | `#2E5D2C` | Primary button, links, HIGH wire | 7.7 |
| `--green-500` | `#5B8F43` | Focus ring, selection, icons, large text | 3.9 |
| `--green-300` | `#8FCF6A` | Highlight on dark surfaces only | 1.9 |
| `--green-100` | `#C7E9A5` | Selected row, active step, lit gate | 1.3 (fill only) |
| `--green-50` | `#F3FBE6` | App background | fill only |
| `--surface` | `#FFFFFF` | Panels, canvas | |
| `--muted` | `#4F5E4B` | Secondary text, unknown signal | 6.9 |
| `--border-strong` | `#78866F` | Inputs, buttons, LOW wire | 3.9 |
| `--border` | `#D5E3C8` | Dividers only | decorative |
| `--danger` | `#B3261E` | Wrong answer, injected fault | 6.5 |
| `--warning` | `#8A5A00` | Hazard, stall | 5.9 |

Red and amber are the only colours outside the palette. They carry meaning that green cannot.

Rules: text needs 4.5:1 (large text 3:1); controls and graphics need 3:1 (WCAG 2.2 AA). `--green-500` is never small text. `--green-300` never sits on a light surface.

### 3.2 Signals (same in every lab)

| State | Wire | Label |
|---|---|---|
| HIGH | `--green-700`, 3.5 px, solid | `1` |
| LOW | `--border-strong`, 2 px, solid | `0` |
| Unknown | `--muted`, 2 px, dashed | `?` |
| Fault | `--danger`, 3 px, solid | `✕` |
| Just changed | `--green-500` outline on the part | event text |

### 3.3 Type

System sans for UI. System mono only for code, addresses and signal values.

| Token | Size / line | Use |
|---|---|---|
| `--text-xs` | 12 / 16 | Pin names, table headers |
| `--text-sm` | 14 / 20 | Controls, panels (default UI) |
| `--text-md` | 16 / 24 | Lesson and challenge reading |
| `--text-lg` | 20 / 28 | Page title |
| `--text-xl` | 40 / 44 | Landing headline only |

Weights: 400 and 600. Sentence case. No all-caps labels.

### 3.4 Space, shape, motion

- Spacing: 4, 8, 12, 16, 24, 32.
- Radius: 6 px controls, 10 px panels. Nothing else.
- No shadows except menus and popovers.
- Motion only to show a change the user caused, 150 ms. Respect reduced motion.
- Targets at least 24×24 px; 32 px height for buttons.

## 4. App shell

One top bar, 48 px. No left rail.

```
┌──────────────────────────────────────────────────────────────┐
│ Siliconia    Home   Lab   Learn   Practice               ⚙   │
├──────────────────────────────────────────────────────────────┤
│                         page                                 │
└──────────────────────────────────────────────────────────────┘
```

| Menu | Answers | Replaces |
|---|---|---|
| Home | What do I do now? | Home, Daily loop |
| Lab | Let me experiment | Interactive Lab |
| Learn | Teach me | Academy |
| Practice | Test me | Challenge Arena |

- Daily loop opens from Home. It is a routine, not a section.
- Weekly mission lives on Home only.
- Unbuilt sections are not shown.
- `⚙` holds export, import and metrics.
- Each page has its own URL (`#/lab/cpu`, `#/practice/12`) so back and refresh work.

## 5. Components

Build once in `ui-kit/`. Pages do not restyle them.

- **Button**: `primary` (one per screen), `secondary`, `quiet`.
- **Tabs**: one style, horizontal, underline on active. Only for views of the same thing. Never for app navigation, never nested, at most four.
- **Picker**: grouped dropdown for choosing a lab.
- **Panel**: title row, body, optional collapse. No panel inside a panel.
- **Table**: for lists of lessons, challenges, registers, truth tables.
- **Badge**: model fidelity and status. Always with text.
- **Empty state**: one sentence and one action.
- **Help**: `?` button opens a popover.

Scrolling: one scroll area per region. No scroller inside a scroller. Never scroll the page sideways.

## 6. Lab workspace

The most important screen. It fills the viewport (`100dvh − 48px`). **The page never scrolls on desktop.**

```
┌──────────────────────────────────────────────────────────────┐
│ [CPU ▾]  Cycle-accurate  ?        ⟲ ◀ ▶ ▶| speed   cycle 12 │ 48
├────────────┬─────────────────────────────────┬───────────────┤
│ SETUP      │                                 │ State│Events  │
│ code,      │             CANVAS              │      │Explain │
│ options,   │         (fit, zoom, pan)        │               │
│ or parts   │                                 │               │
│ 280 px     │                                 │ 280 px        │
│            ├─────────────────────────────────┤               │
│            │ DOCK: timing / table / diagram  │               │
└────────────┴─────────────────────────────────┴───────────────┘
```

- Setup and inspector collapse. Dock is collapsible and resizable.
- Lab description moves into `?`.
- Saved experiments is a menu, not a banner above the lab.
- Controls never move between labs. `Space` play, `→` step, `←` back, `R` reset.
- The current event shows as one line under the canvas.
- Errors show beside the field that caused them.
- Acceptance: at 1366×768 the canvas gets at least 55% of the viewport, with controls visible.

### 6.1 Slots per lab

| Lab | Setup | Canvas | Dock |
|---|---|---|---|
| CPU | Program, sample, fault | Datapath | Program listing |
| Pipeline | Program, forwarding, branch | Five stages | Cycle diagram, compare |
| RAM | Operations, SRAM/DRAM | Decoder and cells | Operation log |
| Cache | Trace, geometry, policy | Sets and ways | Hit statistics |
| Logic gates | Circuit, sweep, fault | Schematic | Truth table |
| Latches | Element, clock | Schematic | Waveforms |
| Technology mapping | Function, target | Schematic | Cost comparison |
| Circuit builder | Parts palette, goal | Board | Truth table |

Counter stays in tests, hidden from the picker.

### 6.2 Enforce it in code

Consistency must come from types, not discipline. A lab supplies content; the shell owns layout.

```ts
interface LabDefinition<S, C> {
  id: string; title: string; group: "Logic" | "Memory" | "Processor";
  help: string;
  engine: Engine<S, C>;
  defaultConfig: C;
  Setup: FC<{ config: C; setConfig(c: C): void }>;
  Canvas: FC<{ state: S; config: C; setConfig(c: C): void }>;
  Dock?: { title: string; View: FC<{ state: S; events: SimEvent[] }> };
}
```

The engine stays the only source of truth, as in the roadmap.

## 7. Pages

### Landing
Headline, one sentence, one button, one live simulator. Dark `--green-900` hero with `--green-300` accent.

### Home
Fits 1366×768 without scrolling. Max width 1200 px, centred. At most 80 words.

```
┌───────────────────────────────┬──────────────────────┐
│ Continue: Loads and stores    │ Today   0/5   [Start]│
│ [Continue lesson]             ├──────────────────────┤
│ Open CPU lab · Solve one      │ Mission  0/4         │
│                               │ 4 compact rows       │
└───────────────────────────────┴──────────────────────┘
```

### Daily loop
One step at a time. Five-dot progress, one task, one button. No stack of five cards.

### Learn
List grouped by topic: title, minutes, status. Side column shows the suggested next lesson. Concept graph is a second tab.

### Lesson
Reading column of 68 characters. Right column: outline, linked lab, challenges. "Predict first" stays inline.

### Practice
Table, not 30 cards: title, type, lab, difficulty, status. Filters on top. Suggested challenge pinned first.

### Challenge
Two columns: question and program left; answer, check, result and hints right. Result appears without scrolling.

## 8. Writing

- Page intro: one line or none.
- Button says what happens: "Check answer", "Open CPU lab".
- Same name everywhere: "Practice" and "challenge", never also "Arena".
- Remove roadmap words from the product: "Phase 3", "engine test".

## 9. Responsive

| Width | Lab layout |
|---|---|
| ≥ 1200 | Setup, canvas, inspector |
| 800–1199 | Canvas full; setup and inspector as drawers |
| < 800 | Canvas first; Setup / State / Events as bottom tabs; menu at bottom |

## 10. Build order

Each stage ships alone and keeps tests green.

1. `tokens.css` with Pistachio; replace raw colours. No layout change.
2. Shared components in `ui-kit/`.
3. Top bar and URLs; remove both sidebars.
4. Lab workspace with **CPU only** as the reference (roadmap: ship CPU first).
5. Move other labs one at a time.
6. Home, Practice, Challenge, Learn, Lesson, Daily loop.
7. Responsive and accessibility pass.

Do not start stage 5 until five students can use the CPU lab without help.

## 11. Done means

- [ ] No raw hex outside `tokens.css`
- [ ] Only the type, space and radius tokens above
- [ ] No sideways scroll at 390, 1366 and 1920 px
- [ ] Lab page does not scroll at 1366×768
- [ ] Every action works by keyboard with visible focus
- [ ] Signals readable in greyscale
- [ ] One primary button per screen
- [ ] Screenshots of each page reviewed before merge

## 12. Open decisions

1. Merge Daily loop into Home? Proposed: yes.
2. Rename Academy → Learn, Challenge Arena → Practice? Proposed: yes.
3. Dark theme? Proposed: later; tokens make it cheap.

## References

- [Ripes interface](https://deepwiki.com/mortbopet/Ripes/3-user-interface-components): separate views for code, processor and cache.
- [CircuitVerse interface](https://docs.circuitverse.org/chapter3/chapter3-understandingcvsimulator): parts panel, collapsible properties, central canvas.
- [WCAG 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/): contrast and target size.

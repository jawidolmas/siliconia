# Siliconia UI design

Status: proposed. Audited against commit `b0afd05` on 11 December 2026. Section 3 revised 12 December 2026: white page, ink type, one green accent (Brand Color `#118D4F`), mint for selection, flow colours added. Visual direction: graphify.com.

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

### 3.1 Colour: ground and brand

Direction: white page, black type, **one green**, used sparingly. Reference: graphify.com and its brand page. Green is an accent, not a ground: **about one use a screen**.

**Siliconia Brand Color: `#118D4F`** (`--brand`). Mint (`--mint`) marks selection and highlights.

| Token | Value | Use | Contrast on white |
|---|---|---|---|
| `--surface` | `#FFFFFF` | Page, panels, canvas. Pure white, never off-white | |
| `--ink` | `#000000` | All text, strokes, OFF wires, the ground of a dark section | 21 |
| `--brand` | `#118D4F` | The one accent: focus ring, pass marks, selection edges, logo mark. White text on it is only 4.25:1, below the 4.5:1 that WCAG AA asks for 14 px text, so it is never the fill behind text and never body text | 4.3 |
| `--brand-strong` | `#0F8049` | The Brand Color a little darker, for fills that carry white text: the primary button. Tested in `design-rules.test.ts` | 5.0 |
| `--mint` | `#4DEA9C` | Selection and highlight, accents on ink. Fill only on white | 1.6 |
| `--mint-tint` | 22% mint on white | Selected row, active step | fill only |
| `--wash` | 4% ink on white | Table heads, code blocks, idle parts | fill only |
| `--muted` | `#52575A` | Secondary text, unknown signal | 7.3 |
| `--border-strong` | `#80868A` | Inputs, buttons | 3.7 |
| `--border` | `#DDE0E2` | Dividers only | decorative |
| `--danger` | `#B3261E` | Wrong answer, injected fault | 6.5 |
| `--warning` | `#8A5A00` | Hazard, stall | 5.9 |

Rules:

- One filled green button per screen. Every other button is outlined in ink.
- The top bar is white with a hairline. No green fill behind chrome.
- Links and labels are ink. Green is never text colour on white.
- Mint on ink is the highlight on dark sections (landing hero).
- Text needs 4.5:1 (large text 3:1); controls and graphics need 3:1 (WCAG 2.2 AA).

### 3.2 Colour: flow

Brand colour is identity. **Colour inside a simulation describes physics**, so it is chosen to look like the real thing and is shared by every lab.

| Token | Value | Looks like | Use | Contrast on white |
|---|---|---|---|---|
| `--ink` | `#000000` | Dead copper | OFF (LOW) wire | 21 |
| `--hot` | `#F25C00` | Hot conductor | HIGH wire, driven net, junction | 3.3 |
| `--hot-glow` | `#FF8A2B` | Glow | HIGH input and toggle fill. Fill only | 2.4 |
| `--flow-1` | `#003E5C` | Deep current | Gate outline when HIGH, HIGH label | 11.4 |
| `--flow-2` | `#007EA7` | Current | Pulse for a wire that fell to OFF, selected row outline | 4.6 |
| `--flow-3` | `#00C2FF` | Spark | Pulse ("bump") travelling along a wire that rose to HIGH | 2.1 |
| `--flow-4` | `#7BEFFF` | Glow | Gate fill when HIGH. Fill only | 1.4 |
| `--flow-5` | `#E6FCFF` | Haze | Palest flow tint. Fill only | 1.1 |
| `--energy` | `#B87A00` | Energised metal | Active block outline, lit lamp outline | 3.6 |
| `--energy-glow` | `#F6C945` | Glow | Active block fill, lit lamp. Fill only | 1.6 |
| `--heat-1` to `--heat-5` | `#2F6DB5`, `#1F8A8A`, `#B87A00`, `#D2611A`, `#C2341C` | Cold to very hot | Activity and power ramp | 3.6 to 5.5 |

The `--flow` ramp is `#003E5C`, `#007EA7`, `#00C2FF`, `#7BEFFF`, `#E6FCFF`.

Where each is used:

| Area | Flow colour |
|---|---|
| Logic, latches, builder | Wires: OFF black, HIGH orange. Gates: HIGH cyan fill with a `HIGH` tag, OFF plain with an `OFF` tag. A change sends a cyan pulse along the wire. Lamps light `--energy-glow` |
| CPU datapath | Active wires `--hot`, idle wires black; active units `--energy`; activity and power on the `--heat` ramp |
| Pipeline, cache, RAM | Active stage, set or row `--energy`; utilisation and hot spots on the `--heat` ramp |

Rules:

- A heat colour always comes with a number or label. The ramp has five steps and is never the only signal.
- State is never colour alone: a HIGH gate says `HIGH`, an OFF gate says `OFF`, and wires also differ in thickness.
- `--heat-5` is close to `--danger`. Faults always add `✕` and a word, so the two are never confused.
- New physical quantities (clock, data bus, memory) get their own token here before any lab uses them. No raw hex in labs.
- Brand green is not used for flow. A green wire means nothing.

### 3.3 Signals (same in every lab)

| State | Wire | Gate or part | Label |
|---|---|---|---|
| HIGH | `--hot`, 3.5 px, solid | `--flow-4` fill, `--flow-1` outline | `1`, `HIGH` |
| LOW | `--ink`, 2 px, solid | white | `0`, `OFF` |
| Unknown | `--muted`, 2 px, dashed | dashed outline | `?` |
| Fault | `--danger`, 3 px, solid | `--danger` outline | `✕` |
| Just changed | cyan pulse along the wire | `--brand` outline on the part | event text |

### 3.4 Type

System sans for UI. System mono only for code, addresses and signal values.

| Token | Size / line | Use |
|---|---|---|
| `--text-xs` | 12 / 16 | Pin names, table headers |
| `--text-sm` | 14 / 20 | Controls, panels (default UI) |
| `--text-md` | 16 / 24 | Lesson and challenge reading |
| `--text-lg` | 20 / 28 | Page title |
| `--text-xl` | 40 / 44 | Landing headline only |

Weights: 400 and 600. Sentence case. No all-caps labels.

### 3.5 Space, shape, motion

- Spacing: 4, 8, 12, 16, 24, 32.
- Radius: 6 px controls, 10 px panels. Nothing else.
- No shadows except menus and popovers.
- Motion only to show a change the user caused, 150 ms. Respect reduced motion.
- Targets at least 24×24 px; 32 px height for buttons.

## 4. App shell

One top bar, 48 px, white with a hairline. No left rail.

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
- A lab whose table can grow tall or wide has no dock. Its table is the first inspector tab (`Side` slot), so the canvas keeps the full height.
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
| Circuit builder | Parts palette, goal | Board, filling the whole middle | None. The truth table is the first inspector tab, so it can grow to 64 rows and many lamps |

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
Headline, one sentence, one button, one live simulator. Dark `--ink` hero with `--mint` accent.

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

1. `tokens.css` with white ground, ink, Brand Color, mint and flow colours; replace raw colours. No layout change.
2. Shared components in `ui-kit/`.
3. Top bar and URLs; remove both sidebars.
4. Lab workspace with **CPU only** as the reference (roadmap: ship CPU first).
5. Move other labs one at a time.
6. Home, Practice, Challenge, Learn, Lesson, Daily loop.
7. Responsive and accessibility pass.

Do not start stage 5 until five students can use the CPU lab without help.

## 11. Done means

- [x] No raw hex outside `tokens.css` (`tokens.test.ts`)
- [ ] Only the type, space and radius tokens above. Every page rebuilt in stage 6 passes; older files are on a baseline that can only go down (`design-rules.test.ts`)
- [ ] No sideways scroll at 390, 1366 and 1920 px. No fixed width above 390 px is tested; the screenshots at each width are still to do
- [ ] Lab page does not scroll at 1366×768
- [ ] Every action works by keyboard with visible focus. Every control has a name or label and one focus ring is defined (`a11y.test.tsx`, `design-rules.test.ts`); trying each page by keyboard is still to do
- [ ] Signals readable in greyscale (shape, line style and label, not hue)
- [x] One primary button per screen (`a11y.test.tsx` checks every page)
- [ ] Screenshots of each page reviewed before merge

## 12. Open decisions

1. Merge Daily loop into Home? Proposed: yes.
2. Rename Academy → Learn, Challenge Arena → Practice? Proposed: yes.
3. Dark theme? Proposed: later; tokens make it cheap.

## References

- [Ripes interface](https://deepwiki.com/mortbopet/Ripes/3-user-interface-components): separate views for code, processor and cache.
- [CircuitVerse interface](https://docs.circuitverse.org/chapter3/chapter3-understandingcvsimulator): parts panel, collapsible properties, central canvas.
- [WCAG 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/): contrast and target size.

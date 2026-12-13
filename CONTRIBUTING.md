# Contributing to Siliconia Lab

Siliconia is an interactive hardware lab that runs in the browser. Students use it to learn how logic circuits, memory, caches and RISC-V processors work. Anyone can contribute, and you do not need permission to start.

## Pick an issue

1. Browse the [open issues](https://github.com/jawidolmas/siliconia/issues).
2. Choose one that nobody is working on.
3. Leave a comment such as "I would like to work on this", so others do not duplicate your work.
4. If you can no longer finish it, say so in the issue.

Found a bug or have an idea that is not listed? Open a new issue first and describe it. For bugs, include the steps, what you expected and what happened.

## Set up

You need Git and Node.js 20 or newer.

Fork the repository on GitHub, then run:

```bash
git clone https://github.com/<your-username>/siliconia.git
cd siliconia
npm ci
npm run dev
```

## Make your change

Create a branch from `main`:

```bash
git checkout -b fix/12-short-description
```

Keep each pull request to one issue.

### Where things live

| Path | Contents |
| --- | --- |
| `src/engine/` | Engine contract and runner |
| `src/labs/` | One folder per lab, listed in `registry.tsx` |
| `src/ui-kit/` | Shared interface components |
| `src/app/` | App shell and routing |
| `src/challenges/` | Challenge catalog and checkers |
| `src/lessons/` | Lesson catalog |
| `docs/` | Design documents and contracts |

### Read before you change

| You are working on | Read |
| --- | --- |
| A lab or engine | [Engine contract](docs/ENGINE_CONTRACT.md) |
| A challenge | [Challenge contract](docs/CHALLENGE_CONTRACT.md) |
| A lesson | [Lesson contract](docs/LESSON_CONTRACT.md) |
| The interface | [UI design](docs/UI_DESIGN.md) |

### Rules

- Engines are pure and deterministic. Simulation logic never goes in UI code.
- The simulator decides every answer. Each challenge needs a reference solution that passes.
- Numbers stated in lessons must match what the engine produces.
- Use the colour variables in `src/tokens.css` instead of raw hex values.
- Never use colour as the only signal.
- File names must be unique even when letter case is ignored.
- Add or update tests for every change in behaviour.

## Check your work

Both commands must pass:

```bash
npm test
npm run build
```

For interface changes, also check a narrow mobile screen.

## Commit

Use the format `type(scope): summary`, for example:

```
fix(cache): count conflict misses correctly
feat(practice): add difficulty filter
```

Common types are `feat`, `fix`, `test`, `docs`, `style` and `refactor`.

## Open a pull request

Push your branch and open a pull request against `main`. Include:

- The issue it closes, for example `Closes #12`
- What you changed and why
- How you tested it
- Screenshots for interface changes

A maintainer will review it and may ask for changes.

## License

Siliconia is licensed under [Apache 2.0](LICENSE). Contributions you submit are accepted under the same license.

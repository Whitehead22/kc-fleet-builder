# KC Fleet Builder — Agent & Contributor Rules

## Project Identity
- **Goal**: Autonomous Fleet Builder, Equipment Optimizer, and Sortie Simulator for Kantai Collection covering **Worlds 1–7 (all 36 Normal & EO maps)**.
- **Stack**: TypeScript (strict), Vite 6, React 19, Vitest, pnpm 12. Client-side Web Workers (zero backend).
- **Community Data**: MIT-licensed assets synced into gitignored `vendor/` via `pnpm sync:data` (`KC3Kai/kancolle-replay` and `KC3Kai/kc3-translations`). Never commit `vendor/`.

## Architecture Boundaries
- `src/types/` — Shared domain interfaces (`PlayerArsenal`, `OwnedShip`, `OwnedEquipment`, `MapId`, `SimulationSummary`).
- `src/data/` — Typed master ship/equipment/enemy/map data loaders.
- `src/parsers/` — Player arsenal importers (`.kc3` profile, FleetAnalysis JSON, DeckBuilder).
- `src/engine/` — Pure TypeScript KanColle stat calculators, routing rules, optimizer, and simulator worker bridge.
- `src/App.tsx` & `src/ui/` — React presentation layer (no battle math or parsing logic inside components).

## Verification Gate (Required Before Any PR)
Run from repo root:
```bash
pnpm typecheck && pnpm test && pnpm build
```

## Context & Workflow Conventions
- Prefer pure functions with deterministic unit tests in `*.test.ts` colocated next to implementation files.
- Look up `.agents/skills/kc-phase-workflow/SKILL.md` for vendor data schemas and KanColle formula conventions before modifying `src/data/`, `src/parsers/`, or `src/engine/`.
- Keep `AGENTS.md` short and invariant; put detailed schemas and procedures in `.agents/skills/`.

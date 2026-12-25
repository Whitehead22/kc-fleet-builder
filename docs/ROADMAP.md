# KC Fleet Builder — Scope, Resources & Roadmap

An autonomous fleet builder, equipment optimizer, and battle simulator for **Kantai Collection (KanColle)** targeting **all Normal Maps (Worlds 1–7, 36 maps including EOs)**, built as a lightweight localhost-first TypeScript + Vite + React web app using browser Web Workers.

## Community Resources

- **Sortie Simulator & Master Data**: [`KC3Kai/kancolle-replay`](https://github.com/KC3Kai/kancolle-replay) (MIT) — battle engine (`kcsim.js`, `kcsimcombined.js`), ship/equipment/enemy/map data, and equipment fit bonuses.
- **Player Arsenal Export Formats**: [`KC3Kai/KC3Kai`](https://github.com/KC3Kai/KC3Kai) (MIT) — `.kc3` profile and FleetAnalysis JSON schemas.
- **English Translations**: [`KC3Kai/kc3-translations`](https://github.com/KC3Kai/kc3-translations) (MIT) — English ship, equipment, and ship-type names.
- **Routing & Map Knowledge**: [KanColle English Wiki](https://en.kancollewiki.net/Kancolle_Wiki) & [TsunKit Nav](https://tsunkit.net/nav) — branching rules, LoS `e33` thresholds, and enemy composition frequencies.

Run `pnpm sync:data` to fetch and pin the MIT-licensed vendor assets locally into `vendor/`.

## Architecture Pipeline

1. **Arsenal Parser** (`src/parsers/`): Imports `.kc3` profiles and FleetAnalysis JSON into a typed `PlayerArsenal`.
2. **Routing Rule Engine** (`src/engine/routing/`): Evaluates Worlds 1–7 branching predicates, speed, `e33` LoS (`Cn`), and drum/transport checks.
3. **Two-Stage Optimizer** (`src/engine/optimizer/`):
   - Stage 1: Heuristic role scoring & constraint-aware equipment allocation (Air Power, LoS, OASW, AACI, night cut-in, fit bonuses).
   - Stage 2: Parallel Web Worker simulation via `kancolle-replay` with local swap refinement and high-sample verification.
4. **Localhost UI** (`src/App.tsx`): Arsenal upload & roster inspection, Worlds 1–7 map selector, ranked fleet cards with boss reach / S-rank / retreat / resource stats, and DeckBuilder / Sortie Simulator export.

## Phased Tasks

- [x] **Phase 0**: Environment setup, Vite + React + TypeScript + Vitest scaffold, `sync:data` script, and `.agents/environment.json`.
- [x] **Phase 1**: Master data loaders, `.kc3` + FleetAnalysis parsers, and core stat calculators (Fighter Power, `e33` LoS, OASW, AACI, Speed).
- [x] **Phase 2**: Declarative map definitions & routing rules for Worlds 1–7 + Web Worker wrapper around `kancolle-replay`.
- [x] **Phase 3**: Autonomous ship selection, equipment solver, and simulation-guided local search optimizer.
- [x] **Phase 4**: Full localhost UI (arsenal upload, progress view, ranked fleet comparison, DeckBuilder & Simulator export).
- [x] **Phase 5**: Sortie quest presets, LBAS/Support Expeditions (for 6-4, 6-5, 7-4, 7-5), and accuracy benchmarks.

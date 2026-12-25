# kc-fleet-builder

Autonomous Fleet Builder, Equipment Optimizer, and Sortie Simulator for **Kantai Collection (KanColle)** covering **Worlds 1–7 (all 36 Normal & EO maps)**.

## Quick Start

```bash
pnpm install
pnpm sync:data   # Fetches MIT-licensed kancolle-replay engine/data & kc3-translations into vendor/
pnpm dev         # Starts localhost dev server on http://localhost:5173
```

## Scripts

- `pnpm dev` — Start Vite dev server
- `pnpm build` — Type-check and build production bundle
- `pnpm test` — Run Vitest unit tests
- `pnpm typecheck` — Run TypeScript type check
- `pnpm sync:data` — Sync MIT-licensed community data from `KC3Kai/kancolle-replay` and `KC3Kai/kc3-translations`

See [docs/ROADMAP.md](docs/ROADMAP.md) for the full project scope, architecture, and phased task plan.
import { useState } from 'react';
import { NORMAL_MAPS, isExtraOperation } from './engine';
import type { MapId } from './types/domain';

export function App() {
  const [selectedMap, setSelectedMap] = useState<MapId>('2-5');

  return (
    <main className="app-shell">
      <header className="hero">
        <p className="eyebrow">Kantai Collection Autonomous Fleet Builder</p>
        <h1>KC Fleet Builder</h1>
        <p className="subtitle">
          Upload your KC3Kai arsenal, pick any normal map (Worlds 1–7), and let the
          optimizer assemble, route-check, and simulate top fleet compositions locally
          in your browser.
        </p>
      </header>

      <section className="card-grid">
        <article className="card">
          <h2>1. Player Arsenal</h2>
          <p>
            Planned: drop a <code>.kc3</code> profile or paste FleetAnalysis JSON to load
            your owned ships and improved equipment.
          </p>
          <span className="badge">Phase 1</span>
        </article>

        <article className="card">
          <h2>2. Target Map (Worlds 1–7)</h2>
          <label className="field">
            <span>Select Map</span>
            <select
              value={selectedMap}
              onChange={(e) => setSelectedMap(e.target.value as MapId)}
            >
              {NORMAL_MAPS.map((mapId) => (
                <option key={mapId} value={mapId}>
                  World {mapId} {isExtraOperation(mapId) ? '(EO)' : ''}
                </option>
              ))}
            </select>
          </label>
          <span className="badge">36 Maps Scoped</span>
        </article>

        <article className="card">
          <h2>3. Optimize &amp; Simulate</h2>
          <p>
            Planned: Web Worker pool powered by <code>KC3Kai/kancolle-replay</code> (MIT)
            to verify boss reach %, S-rank %, and resource efficiency.
          </p>
          <span className="badge">Phase 2–3</span>
        </article>
      </section>
    </main>
  );
}

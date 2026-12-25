import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_MASTER_ENEMY_COMPS_URL,
  loadEnemyCompsFromUrl,
} from './data/enemyComps';
import type { MapEnemyCompsCatalog } from './data/enemyComps';
import {
  DEFAULT_MASTER_EQUIPMENT_URL,
  DEFAULT_MASTER_SHIPS_URL,
  loadMasterDataFromUrls,
} from './data/masterData';
import type { MasterDataCatalog } from './data/masterData';
import {
  SimulatorPool,
  createBrowserSimulatorWorker,
  optimizeFleetForMap,
} from './engine';
import type {
  FleetCandidatePlan,
  MoraleMode,
  OptimizerProgress,
  ParetoOptimizationResult,
} from './engine';
import {
  exportToDeckBuilderJson,
  exportToSimulatorJson,
} from './engine/export/deckBuilder';
import type { MapId, PlayerArsenal } from './types/domain';
import { ArsenalPanel } from './ui/ArsenalPanel';
import {
  OptimizerControls,
  PRECISION_BUDGETS,
} from './ui/OptimizerControls';
import type { PrecisionPreset } from './ui/OptimizerControls';
import { ResultsDashboard } from './ui/ResultsDashboard';
import { RosterExclusionPanel } from './ui/RosterExclusionPanel';
import {
  clearStoredArsenal,
  loadExcludedShipIds,
  loadStoredArsenal,
  saveExcludedShipIds,
  saveStoredArsenal,
} from './ui/storage';

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function App() {
  const [masterCatalog, setMasterCatalog] = useState<MasterDataCatalog | null>(null);
  const [enemyCatalog, setEnemyCatalog] = useState<MapEnemyCompsCatalog | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);

  const [arsenal, setArsenal] = useState<PlayerArsenal | null>(() => loadStoredArsenal());
  const [excludedIds, setExcludedIds] = useState<number[]>(() => loadExcludedShipIds());

  const [mapId, setMapId] = useState<MapId>('2-5');
  const [phase, setPhase] = useState<number>(1);
  const [moraleMode, setMoraleMode] = useState<MoraleMode>('normal');
  const [precisionPreset, setPrecisionPreset] = useState<PrecisionPreset>('fast');

  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<OptimizerProgress | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [result, setResult] = useState<ParetoOptimizationResult | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const activePoolRef = useRef<SimulatorPool | null>(null);
  const cancelledRef = useRef(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      loadMasterDataFromUrls(DEFAULT_MASTER_SHIPS_URL, DEFAULT_MASTER_EQUIPMENT_URL),
      loadEnemyCompsFromUrl(DEFAULT_MASTER_ENEMY_COMPS_URL),
    ])
      .then(([master, enemies]) => {
        if (!active) return;
        setMasterCatalog(master);
        setEnemyCatalog(enemies);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setDataError(
          err instanceof Error
            ? err.message
            : 'Failed to load master game data. Run `pnpm sync:data` and reload.',
        );
      });
    return () => {
      active = false;
    };
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 2600);
  }, []);

  const handleArsenalLoaded = useCallback((loaded: PlayerArsenal) => {
    setArsenal(loaded);
    saveStoredArsenal(loaded);
    setResult(null);
    setRunError(null);
  }, []);

  const handleClearArsenal = useCallback(() => {
    setArsenal(null);
    clearStoredArsenal();
    setExcludedIds([]);
    saveExcludedShipIds([]);
    setResult(null);
    setRunError(null);
  }, []);

  const handleToggleExclude = useCallback((instanceId: number) => {
    setExcludedIds((prev) => {
      const next = prev.includes(instanceId)
        ? prev.filter((id) => id !== instanceId)
        : [...prev, instanceId];
      saveExcludedShipIds(next);
      return next;
    });
  }, []);

  const handleClearExclusions = useCallback(() => {
    setExcludedIds([]);
    saveExcludedShipIds([]);
  }, []);

  const handleMapChange = useCallback((nextMap: MapId) => {
    setMapId(nextMap);
    setPhase(1);
    setRunError(null);
  }, []);

  const handleCancel = useCallback(() => {
    cancelledRef.current = true;
    activePoolRef.current?.cancel();
    activePoolRef.current = null;
    setIsRunning(false);
    setProgress(null);
    showToast('Optimization cancelled.');
  }, [showToast]);

  const handleRun = useCallback(async () => {
    if (!arsenal || !masterCatalog || !enemyCatalog || isRunning) return;

    cancelledRef.current = false;
    setIsRunning(true);
    setRunError(null);
    setResult(null);
    setProgress({
      phase: 'generating',
      completedSteps: 0,
      totalSteps: 1,
      message: `Preparing candidate fleets for ${mapId}...`,
    });

    const concurrency = Math.max(
      1,
      Math.min(4, typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4),
    );
    const pool = new SimulatorPool(
      () => createBrowserSimulatorWorker('/vendor/kancolle-replay'),
      concurrency,
    );
    activePoolRef.current = pool;

    try {
      const optimizationResult = await optimizeFleetForMap({
        mapId,
        arsenal,
        masterCatalog,
        enemyCatalog,
        simRunner: (config) => {
          if (cancelledRef.current) {
            return Promise.reject(new Error('Simulation cancelled'));
          }
          return pool.run(config).promise;
        },
        constraints: {
          excludedShipInstanceIds: excludedIds,
          moraleMode,
          phase,
        },
        budget: PRECISION_BUDGETS[precisionPreset],
        onProgress: (p) => {
          if (!cancelledRef.current) {
            setProgress(p);
          }
        },
      });

      if (!cancelledRef.current) {
        setResult(optimizationResult);
      }
    } catch (err: unknown) {
      if (!cancelledRef.current) {
        const message = err instanceof Error ? err.message : 'Optimization failed.';
        setRunError(message);
      }
    } finally {
      activePoolRef.current = null;
      if (!cancelledRef.current) {
        setIsRunning(false);
      }
    }
  }, [
    arsenal,
    masterCatalog,
    enemyCatalog,
    isRunning,
    mapId,
    excludedIds,
    moraleMode,
    phase,
    precisionPreset,
  ]);

  const handleCopyDeckBuilder = useCallback(
    async (candidate: FleetCandidatePlan) => {
      const json = exportToDeckBuilderJson(candidate, arsenal?.hqLevel ?? 120);
      const ok = await copyTextToClipboard(json);
      showToast(ok ? 'Copied DeckBuilder v4 JSON to clipboard.' : 'Clipboard copy failed.');
    },
    [arsenal, showToast],
  );

  const handleCopySimulator = useCallback(
    async (candidate: FleetCandidatePlan) => {
      if (!enemyCatalog) return;
      const json = exportToSimulatorJson(candidate, enemyCatalog, 1000, {
        moraleMode,
        phase,
      });
      const ok = await copyTextToClipboard(json);
      showToast(ok ? 'Copied Sortie Simulator JSON to clipboard.' : 'Clipboard copy failed.');
    },
    [enemyCatalog, moraleMode, phase, showToast],
  );

  const dataReady = Boolean(masterCatalog && enemyCatalog);
  const canRun = Boolean(dataReady && arsenal && arsenal.ships.length > 0);

  return (
    <div className="app-shell">
      <header className="hero">
        <div className="hero-top">
          <div>
            <p className="eyebrow">Kantai Collection Autonomous Fleet Optimizer</p>
            <h1>KC Fleet Builder</h1>
          </div>
          <div className="hero-status">
            {dataReady ? (
              <span className="status-pill status-ready">
                {masterCatalog!.ships.length.toLocaleString()} Ships &middot; 36 Maps Ready
              </span>
            ) : dataError ? (
              <span className="status-pill status-error">Master Data Unavailable</span>
            ) : (
              <span className="status-pill status-loading">Loading Master Data...</span>
            )}
          </div>
        </div>
        <p className="subtitle">
          Upload your KC3Kai <code>.kc3</code> profile or FleetAnalysis JSON, choose any World 1–7
          map, and run client-side Web Worker Monte Carlo simulations powered by{' '}
          <code>kancolle-replay</code> to discover Pareto-optimal fleets.
        </p>
      </header>

      {dataError && (
        <div className="banner banner-error" role="alert">
          {dataError}
        </div>
      )}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}

      <main className="main-stack">
        <ArsenalPanel
          arsenal={arsenal}
          catalog={masterCatalog}
          onArsenalLoaded={handleArsenalLoaded}
          onClearArsenal={handleClearArsenal}
        />

        {arsenal && (
          <RosterExclusionPanel
            arsenal={arsenal}
            catalog={masterCatalog}
            excludedIds={excludedIds}
            onToggleExclude={handleToggleExclude}
            onClearExclusions={handleClearExclusions}
          />
        )}

        <section className="panel">
          <div className="panel-header">
            <div>
              <h2>2. Sortie Target &amp; Simulation Budget</h2>
              <p className="panel-subtitle">
                Select any World 1–7 map, morale assumption, and Web Worker Monte Carlo depth.
              </p>
            </div>
          </div>
          <OptimizerControls
            mapId={mapId}
            onMapChange={handleMapChange}
            phase={phase}
            onPhaseChange={setPhase}
            moraleMode={moraleMode}
            onMoraleModeChange={setMoraleMode}
            precisionPreset={precisionPreset}
            onPrecisionPresetChange={setPrecisionPreset}
            isRunning={isRunning}
            canRun={canRun}
            progress={progress}
            onRun={handleRun}
            onCancel={handleCancel}
          />
        </section>

        {runError && (
          <div className="banner banner-error" role="alert">
            {runError}
          </div>
        )}

        {result && (
          <section className="panel">
            <ResultsDashboard
              result={result}
              catalog={masterCatalog}
              onCopyDeckBuilder={handleCopyDeckBuilder}
              onCopySimulator={handleCopySimulator}
            />
          </section>
        )}
      </main>
    </div>
  );
}

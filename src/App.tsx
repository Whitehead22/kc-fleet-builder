import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  buildEquipmentHolderMap,
  countPreEquippedShips,
  createBrowserSimulatorWorker,
  getQuestPreset,
  isLbasMap,
  optimizeFleetForMap,
} from './engine';
import type {
  EquipmentMode,
  FleetCandidatePlan,
  MoraleMode,
  OptimizerProgress,
  ParetoOptimizationResult,
  VerifiedFleetCandidate,
} from './engine';
import {
  exportToDeckBuilderJson,
  exportToSimulatorJson,
} from './engine/export/deckBuilder';
import type { MapId, PlayerArsenal } from './types/domain';
import { ArsenalPanel } from './ui/ArsenalPanel';
import {
  buildFleetImageFilename,
  renderFleetCardPngWithMetadata,
  triggerBrowserDownload,
} from './ui/fleetImageExport';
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
  loadIncludedShipIds,
  loadStoredArsenal,
  saveExcludedShipIds,
  saveIncludedShipIds,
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
  const [includedIds, setIncludedIds] = useState<number[]>(() => loadIncludedShipIds());

  const [mapId, setMapId] = useState<MapId>('2-5');
  const [phase, setPhase] = useState<number>(1);
  const [moraleMode, setMoraleMode] = useState<MoraleMode>('normal');
  const [equipmentMode, setEquipmentMode] = useState<EquipmentMode>('optimize');
  const [precisionPreset, setPrecisionPreset] = useState<PrecisionPreset>('balanced');
  const [questPresetId, setQuestPresetId] = useState<string>('');
  const [enableLbas, setEnableLbas] = useState<boolean>(() => isLbasMap('2-5'));
  const [enableNodeSupport, setEnableNodeSupport] = useState<boolean>(false);
  const [enableBossSupport, setEnableBossSupport] = useState<boolean>(false);

  const equipmentHolders = useMemo(
    () => buildEquipmentHolderMap(arsenal, masterCatalog),
    [arsenal, masterCatalog],
  );
  const preEquippedShipCount = useMemo(
    () => countPreEquippedShips(arsenal),
    [arsenal],
  );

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
            : 'Failed to load master game data. Run `pnpm sync:data` and restart `pnpm dev`.',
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
    setIncludedIds([]);
    saveIncludedShipIds([]);
    setResult(null);
    setRunError(null);
  }, []);

  const handleToggleInclude = useCallback((instanceId: number) => {
    setIncludedIds((prev) => {
      const willInclude = !prev.includes(instanceId);
      const next = willInclude
        ? [...prev, instanceId]
        : prev.filter((id) => id !== instanceId);
      saveIncludedShipIds(next);
      if (willInclude) {
        setExcludedIds((prevEx) => {
          if (!prevEx.includes(instanceId)) return prevEx;
          const nextEx = prevEx.filter((id) => id !== instanceId);
          saveExcludedShipIds(nextEx);
          return nextEx;
        });
      }
      return next;
    });
  }, []);

  const handleToggleExclude = useCallback((instanceId: number) => {
    setExcludedIds((prev) => {
      const willExclude = !prev.includes(instanceId);
      const next = willExclude
        ? [...prev, instanceId]
        : prev.filter((id) => id !== instanceId);
      saveExcludedShipIds(next);
      if (willExclude) {
        setIncludedIds((prevInc) => {
          if (!prevInc.includes(instanceId)) return prevInc;
          const nextInc = prevInc.filter((id) => id !== instanceId);
          saveIncludedShipIds(nextInc);
          return nextInc;
        });
      }
      return next;
    });
  }, []);

  const handleClearIncluded = useCallback(() => {
    setIncludedIds([]);
    saveIncludedShipIds([]);
  }, []);

  const handleClearExclusions = useCallback(() => {
    setExcludedIds([]);
    saveExcludedShipIds([]);
  }, []);

  const handleMapChange = useCallback(
    (nextMap: MapId) => {
      setMapId(nextMap);
      setPhase(1);
      setEnableLbas(isLbasMap(nextMap));
      setQuestPresetId((prevId) => {
        if (!prevId) return '';
        const preset = getQuestPreset(prevId);
        return preset && preset.mapIds.includes(nextMap) ? prevId : '';
      });
      setRunError(null);
    },
    [],
  );

  const handleQuestPresetChange = useCallback(
    (nextQuestId: string) => {
      setQuestPresetId(nextQuestId);
      setRunError(null);
      if (!nextQuestId) return;
      const preset = getQuestPreset(nextQuestId);
      if (preset && preset.mapIds.length > 0 && !preset.mapIds.includes(mapId)) {
        const nextMap = preset.mapIds[0]!;
        setMapId(nextMap);
        setPhase(1);
        setEnableLbas(isLbasMap(nextMap));
      }
    },
    [mapId],
  );

  const handleCancel = useCallback(() => {
    cancelledRef.current = true;
    activePoolRef.current?.dispose();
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
      Math.min(8, typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4),
    );
    const pool = new SimulatorPool(
      () => createBrowserSimulatorWorker('/vendor/kancolle-replay'),
      concurrency,
      { reuseWorkers: true },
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
          includedShipInstanceIds: includedIds,
          moraleMode,
          equipmentMode,
          phase,
          questPresetId: questPresetId || undefined,
          enableLbas,
          enableNodeSupport,
          enableBossSupport,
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
      pool.dispose();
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
    includedIds,
    moraleMode,
    equipmentMode,
    phase,
    precisionPreset,
    questPresetId,
    enableLbas,
    enableNodeSupport,
    enableBossSupport,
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
        equipmentMode,
        phase,
        questPresetId: questPresetId || undefined,
        enableLbas,
        enableNodeSupport,
        enableBossSupport,
      });
      const ok = await copyTextToClipboard(json);
      showToast(ok ? 'Copied Sortie Simulator JSON to clipboard.' : 'Clipboard copy failed.');
    },
    [
      enemyCatalog,
      moraleMode,
      equipmentMode,
      phase,
      questPresetId,
      enableLbas,
      enableNodeSupport,
      enableBossSupport,
      showToast,
    ],
  );

  const handleDownloadImage = useCallback(
    async (verified: VerifiedFleetCandidate, highlightTitle?: string) => {
      if (!enemyCatalog) return;
      try {
        const simulatorJson = exportToSimulatorJson(verified.candidate, enemyCatalog, 1000, {
          moraleMode,
          equipmentMode,
          phase,
          questPresetId: questPresetId || undefined,
          enableLbas,
          enableNodeSupport,
          enableBossSupport,
        });
        const deckBuilderJson = exportToDeckBuilderJson(
          verified.candidate,
          arsenal?.hqLevel ?? 120,
        );
        const pngBlob = await renderFleetCardPngWithMetadata({
          verified,
          catalog: masterCatalog,
          simulatorJson,
          deckBuilderJson,
          highlightTitle,
        });
        triggerBrowserDownload(pngBlob, buildFleetImageFilename(verified.candidate));
        showToast('Downloaded PNG fleet card with embedded Simulator JSON metadata.');
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'PNG export failed.';
        showToast(msg);
      }
    },
    [
      arsenal,
      masterCatalog,
      enemyCatalog,
      moraleMode,
      equipmentMode,
      phase,
      questPresetId,
      enableLbas,
      enableNodeSupport,
      enableBossSupport,
      showToast,
    ],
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
          <strong>Master game data could not be loaded.</strong>
          <div style={{ marginTop: '0.35rem' }}>
            The compiled community data in <code>public/vendor/</code> is missing or stale (common on
            a fresh clone). Run <code>pnpm sync:data</code> once while online, then restart{' '}
            <code>pnpm dev</code> (it auto-runs <code>scripts/ensure-data.mjs</code> via{' '}
            <code>predev</code>) and reload this page.
          </div>
          <div style={{ marginTop: '0.35rem', opacity: 0.75, fontSize: '0.85em' }}>
            Details: {dataError}
          </div>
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
            includedIds={includedIds}
            excludedIds={excludedIds}
            onToggleInclude={handleToggleInclude}
            onToggleExclude={handleToggleExclude}
            onClearIncluded={handleClearIncluded}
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
            equipmentMode={equipmentMode}
            onEquipmentModeChange={setEquipmentMode}
            preEquippedShipCount={preEquippedShipCount}
            precisionPreset={precisionPreset}
            onPrecisionPresetChange={setPrecisionPreset}
            questPresetId={questPresetId}
            onQuestPresetChange={handleQuestPresetChange}
            enableLbas={enableLbas}
            onEnableLbasChange={setEnableLbas}
            enableNodeSupport={enableNodeSupport}
            onEnableNodeSupportChange={setEnableNodeSupport}
            enableBossSupport={enableBossSupport}
            onEnableBossSupportChange={setEnableBossSupport}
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
              equipmentHolders={equipmentHolders}
              onCopyDeckBuilder={handleCopyDeckBuilder}
              onCopySimulator={handleCopySimulator}
              onDownloadImage={handleDownloadImage}
            />
          </section>
        )}
      </main>
    </div>
  );
}

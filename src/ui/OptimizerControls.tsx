import type { CSSProperties } from 'react';
import {
  NORMAL_MAPS,
  getMapRouting,
  getWorldNumber,
  isExtraOperation,
  type MoraleMode,
  type OptimizerBudget,
  type OptimizerProgress,
} from '../engine';
import type { MapId } from '../types/domain';

export type PrecisionPreset = 'fast' | 'balanced' | 'deep';

export const PRECISION_BUDGETS: Record<PrecisionPreset, OptimizerBudget> = {
  fast: {
    stage1Candidates: 6,
    stage1Runs: 80,
    stage2TopN: 3,
    stage2Runs: 250,
    maxLocalSwaps: 3,
  },
  balanced: {
    stage1Candidates: 10,
    stage1Runs: 200,
    stage2TopN: 4,
    stage2Runs: 1000,
    maxLocalSwaps: 5,
  },
  deep: {
    stage1Candidates: 12,
    stage1Runs: 300,
    stage2TopN: 5,
    stage2Runs: 2000,
    maxLocalSwaps: 6,
  },
};

export type OptimizerControlsProps = {
  mapId: MapId;
  onMapChange: (mapId: MapId) => void;
  phase: number;
  onPhaseChange: (phase: number) => void;
  moraleMode: MoraleMode;
  onMoraleModeChange: (mode: MoraleMode) => void;
  precisionPreset: PrecisionPreset;
  onPrecisionPresetChange: (preset: PrecisionPreset) => void;
  isRunning: boolean;
  canRun: boolean;
  progress: OptimizerProgress | null;
  onRun: () => void;
  onCancel: () => void;
};

const WORLDS: readonly number[] = [1, 2, 3, 4, 5, 6, 7];

const MAPS_BY_WORLD: ReadonlyArray<{ world: number; maps: readonly MapId[] }> = WORLDS.map((world) => ({
  world,
  maps: NORMAL_MAPS.filter((id) => getWorldNumber(id) === world),
}));

const PRECISION_OPTIONS: ReadonlyArray<{
  value: PrecisionPreset;
  label: string;
  hint: string;
}> = [
  { value: 'fast', label: 'Fast', hint: '6 cand · 250 verify runs' },
  { value: 'balanced', label: 'Balanced', hint: '10 cand · 1000 verify runs' },
  { value: 'deep', label: 'Deep', hint: '12 cand · 2000 verify runs' },
];

function getMaxPhasesForMap(mapId: MapId): number {
  if (mapId === '7-5') return 3;
  if (mapId === '7-2' || mapId === '7-3') return 2;
  return 1;
}

const panelStyle: CSSProperties = {
  background: '#111827',
  border: '1px solid #1e293b',
  borderRadius: '12px',
  padding: '1.25rem',
  display: 'flex',
  flexDirection: 'column',
  gap: '1rem',
};

const controlsGridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
  gap: '1rem',
  alignItems: 'end',
};

const labelTextStyle: CSSProperties = {
  fontSize: '0.82rem',
  fontWeight: 600,
  color: '#cbd5e1',
  letterSpacing: '0.02em',
};

const selectStyle: CSSProperties = {
  width: '100%',
  padding: '0.55rem 0.75rem',
  borderRadius: '8px',
  border: '1px solid #334155',
  background: '#0f172a',
  color: '#f8fafc',
  fontSize: '0.92rem',
};

const segmentedGroupStyle: CSSProperties = {
  display: 'flex',
  gap: '0.35rem',
  background: '#0f172a',
  border: '1px solid #334155',
  borderRadius: '8px',
  padding: '0.25rem',
};

function getSegmentButtonStyle(active: boolean, disabled: boolean): CSSProperties {
  return {
    flex: 1,
    padding: '0.45rem 0.65rem',
    borderRadius: '6px',
    border: 'none',
    background: active ? '#0284c7' : 'transparent',
    color: active ? '#f8fafc' : '#94a3b8',
    fontSize: '0.85rem',
    fontWeight: active ? 600 : 500,
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled && !active ? 0.55 : 1,
    transition: 'background 0.15s ease, color 0.15s ease',
  };
}

export function OptimizerControls({
  mapId,
  onMapChange,
  phase,
  onPhaseChange,
  moraleMode,
  onMoraleModeChange,
  precisionPreset,
  onPrecisionPresetChange,
  isRunning,
  canRun,
  progress,
  onRun,
  onCancel,
}: OptimizerControlsProps) {
  const maxPhases = getMaxPhasesForMap(mapId);
  const clampedPhase = Math.min(Math.max(1, phase), maxPhases);

  const progressPct =
    progress && progress.totalSteps > 0
      ? Math.min(100, Math.max(0, Math.round((progress.completedSteps / progress.totalSteps) * 100)))
      : 0;

  return (
    <section className="optimizer-controls" style={panelStyle} aria-label="Sortie Optimizer Controls">
      <div style={controlsGridStyle}>
        <label className="field" style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <span style={labelTextStyle}>Target Map (Worlds 1–7)</span>
          <select
            value={mapId}
            disabled={isRunning}
            onChange={(e) => onMapChange(e.target.value as MapId)}
            style={selectStyle}
          >
            {MAPS_BY_WORLD.map(({ world, maps }) => (
              <optgroup key={world} label={`World ${world}`}>
                {maps.map((id) => {
                  const def = getMapRouting(id);
                  const eoSuffix = isExtraOperation(id) && !def.name.includes('(EO)') ? ' (EO)' : '';
                  return (
                    <option key={id} value={id}>
                      {id} — {def.name}
                      {eoSuffix}
                    </option>
                  );
                })}
              </optgroup>
            ))}
          </select>
        </label>

        {maxPhases > 1 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <span style={labelTextStyle}>Map Phase ({mapId})</span>
            <div style={segmentedGroupStyle} role="group" aria-label="Map Phase">
              {Array.from({ length: maxPhases }, (_, idx) => idx + 1).map((p) => (
                <button
                  key={p}
                  type="button"
                  disabled={isRunning}
                  aria-pressed={clampedPhase === p}
                  onClick={() => onPhaseChange(p)}
                  style={getSegmentButtonStyle(clampedPhase === p, isRunning)}
                >
                  Phase {p}
                </button>
              ))}
            </div>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <span style={labelTextStyle}>Morale Mode</span>
          <div style={segmentedGroupStyle} role="group" aria-label="Morale Mode">
            <button
              type="button"
              disabled={isRunning}
              aria-pressed={moraleMode === 'normal'}
              onClick={() => onMoraleModeChange('normal')}
              style={getSegmentButtonStyle(moraleMode === 'normal', isRunning)}
            >
              Normal (49)
            </button>
            <button
              type="button"
              disabled={isRunning}
              aria-pressed={moraleMode === 'sparkled'}
              onClick={() => onMoraleModeChange('sparkled')}
              style={getSegmentButtonStyle(moraleMode === 'sparkled', isRunning)}
            >
              Sparkled (85)
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <span style={labelTextStyle}>Simulation Precision</span>
          <div style={segmentedGroupStyle} role="group" aria-label="Simulation Precision">
            {PRECISION_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                disabled={isRunning}
                aria-pressed={precisionPreset === opt.value}
                title={opt.hint}
                onClick={() => onPrecisionPresetChange(opt.value)}
                style={getSegmentButtonStyle(precisionPreset === opt.value, isRunning)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          paddingTop: '0.25rem',
        }}
      >
        <div style={{ fontSize: '0.82rem', color: '#94a3b8' }}>
          Preset budget:{' '}
          <strong style={{ color: '#e2e8f0' }}>
            {PRECISION_OPTIONS.find((o) => o.value === precisionPreset)?.hint}
          </strong>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          {isRunning && (
            <button
              type="button"
              onClick={onCancel}
              style={{
                padding: '0.6rem 1rem',
                borderRadius: '8px',
                border: '1px solid #ef4444',
                background: 'rgba(239, 68, 68, 0.14)',
                color: '#fca5a5',
                fontSize: '0.9rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            disabled={!canRun || isRunning}
            onClick={onRun}
            style={{
              padding: '0.65rem 1.25rem',
              borderRadius: '8px',
              border: 'none',
              background: !canRun || isRunning ? '#1e293b' : '#0284c7',
              color: !canRun || isRunning ? '#64748b' : '#f8fafc',
              fontSize: '0.92rem',
              fontWeight: 700,
              cursor: !canRun || isRunning ? 'not-allowed' : 'pointer',
              transition: 'background 0.15s ease',
            }}
          >
            {isRunning ? 'Optimizing…' : 'Optimize & Simulate Fleet'}
          </button>
        </div>
      </div>

      {isRunning && progress && (
        <div
          className="optimizer-progress"
          style={{
            background: '#0f172a',
            border: '1px solid #1e293b',
            borderRadius: '8px',
            padding: '0.75rem 0.9rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.45rem',
          }}
          role="status"
          aria-live="polite"
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.5rem',
              fontSize: '0.82rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
              <span
                style={{
                  padding: '0.12rem 0.48rem',
                  borderRadius: '999px',
                  background: 'rgba(56, 189, 248, 0.16)',
                  color: '#7dd3fc',
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  flexShrink: 0,
                }}
              >
                {progress.phase}
              </span>
              <span
                style={{
                  color: '#cbd5e1',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {progress.message}
              </span>
            </div>
            <span
              style={{
                color: '#38bdf8',
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
                flexShrink: 0,
              }}
            >
              {progressPct}%
            </span>
          </div>

          <div
            style={{
              width: '100%',
              height: '6px',
              borderRadius: '999px',
              background: '#1e293b',
              overflow: 'hidden',
            }}
            aria-valuenow={progressPct}
            aria-valuemin={0}
            aria-valuemax={100}
            role="progressbar"
          >
            <div
              style={{
                width: `${progressPct}%`,
                height: '100%',
                background: 'linear-gradient(90deg, #0284c7, #38bdf8)',
                transition: 'width 0.2s ease',
              }}
            />
          </div>
        </div>
      )}
    </section>
  );
}

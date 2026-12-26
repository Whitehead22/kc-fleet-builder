import { useState, type CSSProperties } from 'react';
import type { MasterDataCatalog } from '../data/masterData';
import type {
  EquipmentHolderInfo,
  FleetCandidatePlan,
  ParetoOptimizationResult,
  VerifiedFleetCandidate,
} from '../engine';
import { FleetCard } from './FleetCard';

export type ResultsDashboardProps = {
  result: ParetoOptimizationResult;
  catalog: MasterDataCatalog | null;
  equipmentHolders?: ReadonlyMap<number, EquipmentHolderInfo>;
  onCopyDeckBuilder: (candidate: FleetCandidatePlan) => void;
  onCopySimulator: (candidate: FleetCandidatePlan) => void;
  onDownloadImage?: (verified: VerifiedFleetCandidate, highlightTitle?: string) => void;
};

interface DeduplicatedWinner {
  readonly verified: VerifiedFleetCandidate;
  readonly titles: string[];
}

function deduplicateHeadlineWinners(
  result: ParetoOptimizationResult,
): DeduplicatedWinner[] {
  const slots: Array<{ title: string; entry: VerifiedFleetCandidate | null }> = [
    { title: 'Best Boss S-Rank', entry: result.bestSRank },
    { title: 'Best Boss Clear', entry: result.bestClear },
    { title: 'Most Resource-Efficient', entry: result.mostEfficient },
  ];

  const byId = new Map<string, DeduplicatedWinner>();
  for (const slot of slots) {
    if (!slot.entry) continue;
    const id = slot.entry.candidate.id;
    const existing = byId.get(id);
    if (existing) {
      existing.titles.push(slot.title);
    } else {
      byId.set(id, { verified: slot.entry, titles: [slot.title] });
    }
  }

  return Array.from(byId.values());
}

const summaryHeaderStyle: CSSProperties = {
  background: '#111827',
  border: '1px solid #1e293b',
  borderRadius: '12px',
  padding: '1rem 1.25rem',
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '1rem',
};

const statsGroupStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: '1.25rem',
};

const statItemStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '0.15rem',
};

const statLabelStyle: CSSProperties = {
  fontSize: '0.72rem',
  color: '#94a3b8',
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
};

const statValueStyle: CSSProperties = {
  fontSize: '1.05rem',
  fontWeight: 700,
  color: '#f8fafc',
  fontVariantNumeric: 'tabular-nums',
};

const paretoGridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
  gap: '1rem',
  alignItems: 'stretch',
};

export function ResultsDashboard({
  result,
  catalog,
  equipmentHolders,
  onCopyDeckBuilder,
  onCopySimulator,
  onDownloadImage,
}: ResultsDashboardProps) {
  const [showAdditional, setShowAdditional] = useState(false);

  const winners = deduplicateHeadlineWinners(result);
  const headlineIds = new Set(winners.map((w) => w.verified.candidate.id));
  const additionalCandidates = result.allVerified.filter(
    (entry) => !headlineIds.has(entry.candidate.id),
  );

  return (
    <section
      className="results-dashboard"
      style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}
      aria-label="Optimization Results"
    >
      {/* Summary Header */}
      <header style={summaryHeaderStyle}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
          <span
            style={{
              fontSize: '0.75rem',
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              color: '#38bdf8',
            }}
          >
            Pareto Fleet Frontier
          </span>
          <h2 style={{ margin: 0, fontSize: '1.25rem', color: '#f8fafc' }}>
            World {result.mapId} Optimization Results
          </h2>
        </div>

        <div style={statsGroupStyle}>
          <div style={statItemStyle}>
            <span style={statLabelStyle}>Map</span>
            <span style={{ ...statValueStyle, color: '#7dd3fc' }}>{result.mapId}</span>
          </div>
          <div style={statItemStyle}>
            <span style={statLabelStyle}>Candidates Evaluated</span>
            <span style={statValueStyle}>
              {result.candidatesEvaluated.toLocaleString()}
            </span>
          </div>
          <div style={statItemStyle}>
            <span style={statLabelStyle}>Monte Carlo Runs</span>
            <span style={statValueStyle}>{result.totalSimRuns.toLocaleString()}</span>
          </div>
          <div style={statItemStyle}>
            <span style={statLabelStyle}>Pareto Frontier</span>
            <span style={{ ...statValueStyle, color: '#6ee7b7' }}>
              {result.paretoFrontier.length}
            </span>
          </div>
        </div>
      </header>

      {/* Side-by-side Pareto Grid */}
      {winners.length > 0 ? (
        <div className="pareto-grid" style={paretoGridStyle}>
          {winners.map(({ verified, titles }) => (
            <FleetCard
              key={verified.candidate.id}
              verified={verified}
              catalog={catalog}
              equipmentHolders={equipmentHolders}
              highlightTitle={titles.join(' & ')}
              onCopyDeckBuilder={onCopyDeckBuilder}
              onCopySimulator={onCopySimulator}
              onDownloadImage={onDownloadImage}
            />
          ))}
        </div>
      ) : (
        <div
          style={{
            background: '#111827',
            border: '1px solid #1e293b',
            borderRadius: '12px',
            padding: '1.5rem',
            color: '#94a3b8',
            fontSize: '0.92rem',
          }}
        >
          No eligible fleet candidates could be assembled for World {result.mapId} with the
          current arsenal and constraints.
        </div>
      )}

      {/* Collapsible Secondary Section for Additional Verified Candidates */}
      {additionalCandidates.length > 0 && (
        <div
          className="additional-candidates-section"
          style={{
            background: '#0f172a',
            border: '1px solid #1e293b',
            borderRadius: '12px',
            padding: '0.9rem 1.15rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
          }}
        >
          <button
            type="button"
            aria-expanded={showAdditional}
            onClick={() => setShowAdditional((prev) => !prev)}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              width: '100%',
              background: 'transparent',
              border: 'none',
              padding: 0,
              color: '#e2e8f0',
              fontSize: '0.95rem',
              fontWeight: 600,
              cursor: 'pointer',
              textAlign: 'left',
            }}
          >
            <span>
              Additional Verified Candidates ({additionalCandidates.length})
            </span>
            <span style={{ fontSize: '0.82rem', color: '#38bdf8' }}>
              {showAdditional ? 'Hide ▲' : 'Show ▼'}
            </span>
          </button>

          {showAdditional && (
            <div style={paretoGridStyle}>
              {additionalCandidates.map((verified) => (
                <FleetCard
                  key={verified.candidate.id}
                  verified={verified}
                  catalog={catalog}
                  equipmentHolders={equipmentHolders}
                  onCopyDeckBuilder={onCopyDeckBuilder}
                  onCopySimulator={onCopySimulator}
                  onDownloadImage={onDownloadImage}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

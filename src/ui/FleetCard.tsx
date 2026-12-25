import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { getEquipmentById, type MasterDataCatalog } from '../data/masterData';
import {
  calculateFleetSpeed,
  type FleetCandidatePlan,
  type ParetoTag,
  type VerifiedFleetCandidate,
} from '../engine';
import type { OwnedEquipment } from '../types/domain';

export type FleetCardProps = {
  verified: VerifiedFleetCandidate;
  catalog: MasterDataCatalog | null;
  highlightTitle?: string;
  onCopyDeckBuilder: (candidate: FleetCandidatePlan) => void;
  onCopySimulator: (candidate: FleetCandidatePlan) => void;
};

const PARETO_TAG_META: Record<
  ParetoTag,
  { label: string; bg: string; border: string; color: string }
> = {
  'best-s-rank': {
    label: 'Best Boss S-Rank',
    bg: 'rgba(250, 204, 21, 0.14)',
    border: 'rgba(250, 204, 21, 0.4)',
    color: '#fde047',
  },
  'best-clear': {
    label: 'Best Boss Clear',
    bg: 'rgba(56, 189, 248, 0.14)',
    border: 'rgba(56, 189, 248, 0.4)',
    color: '#7dd3fc',
  },
  'most-efficient': {
    label: 'Most Resource-Efficient',
    bg: 'rgba(52, 211, 153, 0.14)',
    border: 'rgba(52, 211, 153, 0.4)',
    color: '#6ee7b7',
  },
};

function formatPercent(rate: number): string {
  const clamped = Math.max(0, Math.min(1, rate));
  return `${(clamped * 100).toFixed(1)}%`;
}

function formatEquipmentLabel(
  eq: OwnedEquipment,
  catalog: MasterDataCatalog | null,
): string {
  const name = catalog
    ? (getEquipmentById(catalog, eq.masterId)?.name ?? `#${eq.masterId}`)
    : `#${eq.masterId}`;
  const parts = [name];
  if (eq.stars > 0) parts.push(`★${eq.stars}`);
  if (eq.ace > 0) parts.push(`>>${eq.ace}`);
  return parts.join(' ');
}

function formatBestRoute(candidate: FleetCandidatePlan): {
  pathText: string;
  probability: number;
} {
  const routes = candidate.routing.routes;
  const bossRoutes = routes
    .filter((r) => r.reachedBoss)
    .sort((a, b) => b.probability - a.probability);
  const chosen =
    bossRoutes[0] ?? [...routes].sort((a, b) => b.probability - a.probability)[0];

  if (!chosen) {
    return { pathText: 'No route trace', probability: 0 };
  }

  const trimmed = chosen.path.filter((node) => !node.startsWith('START'));
  const displayNodes = trimmed.length > 0 ? trimmed : chosen.path;
  const pathText = displayNodes
    .map((node, idx) =>
      idx === displayNodes.length - 1 && chosen.reachedBoss
        ? `${node} (Boss)`
        : node,
    )
    .join(' → ');

  return { pathText, probability: chosen.probability };
}

const cardStyle: CSSProperties = {
  background: '#111827',
  border: '1px solid #1e293b',
  borderRadius: '12px',
  padding: '1.15rem',
  display: 'flex',
  flexDirection: 'column',
  gap: '0.95rem',
};

const kpiGridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(105px, 1fr))',
  gap: '0.55rem',
};

const kpiBoxStyle: CSSProperties = {
  background: '#0f172a',
  border: '1px solid #1e293b',
  borderRadius: '8px',
  padding: '0.55rem 0.65rem',
  display: 'flex',
  flexDirection: 'column',
  gap: '0.15rem',
};

const kpiLabelStyle: CSSProperties = {
  fontSize: '0.72rem',
  color: '#94a3b8',
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
};

const kpiValueStyle: CSSProperties = {
  fontSize: '1.05rem',
  fontWeight: 700,
  color: '#f8fafc',
  fontVariantNumeric: 'tabular-nums',
};

export function FleetCard({
  verified,
  catalog,
  highlightTitle,
  onCopyDeckBuilder,
  onCopySimulator,
}: FleetCardProps) {
  const { candidate, simulation, paretoTags } = verified;
  const [copiedTarget, setCopiedTarget] = useState<'deckbuilder' | 'simulator' | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const triggerCopy = (target: 'deckbuilder' | 'simulator') => {
    if (target === 'deckbuilder') {
      onCopyDeckBuilder(candidate);
    } else {
      onCopySimulator(candidate);
    }
    setCopiedTarget(target);
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      setCopiedTarget(null);
      timerRef.current = null;
    }, 1800);
  };

  const speedLabel = calculateFleetSpeed([candidate.fleetSpeed]).label;
  const routeInfo = formatBestRoute(candidate);
  const airRatioOk =
    candidate.targetAirPower <= 0 || candidate.totalFighterPower >= candidate.targetAirPower;

  return (
    <article className="fleet-card" style={cardStyle}>
      {/* Header */}
      <header
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '0.45rem',
          borderBottom: '1px solid #1e293b',
          paddingBottom: '0.75rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
          }}
        >
          <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#f8fafc' }}>
            {highlightTitle ?? candidate.archetypeLabel}
          </h3>
          <span
            style={{
              fontSize: '0.74rem',
              color: '#94a3b8',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {simulation.runs.toLocaleString()} sim runs
          </span>
        </div>

        {highlightTitle && (
          <div style={{ fontSize: '0.82rem', color: '#94a3b8' }}>
            {candidate.archetypeLabel}
          </div>
        )}

        {(paretoTags.length > 0 || candidate.questCompliance) && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
            {paretoTags.map((tag) => {
              const meta = PARETO_TAG_META[tag];
              return (
                <span
                  key={tag}
                  style={{
                    padding: '0.18rem 0.55rem',
                    borderRadius: '999px',
                    fontSize: '0.74rem',
                    fontWeight: 600,
                    background: meta.bg,
                    border: `1px solid ${meta.border}`,
                    color: meta.color,
                  }}
                >
                  {meta.label}
                </span>
              );
            })}
            {candidate.questCompliance && (
              <span
                title={
                  candidate.questCompliance.ok
                    ? `${candidate.questCompliance.presetName} requirements satisfied`
                    : candidate.questCompliance.violations.join('; ')
                }
                style={{
                  padding: '0.18rem 0.55rem',
                  borderRadius: '999px',
                  fontSize: '0.74rem',
                  fontWeight: 600,
                  background: candidate.questCompliance.ok
                    ? 'rgba(16, 185, 129, 0.16)'
                    : 'rgba(239, 68, 68, 0.16)',
                  border: candidate.questCompliance.ok
                    ? '1px solid rgba(16, 185, 129, 0.45)'
                    : '1px solid rgba(239, 68, 68, 0.45)',
                  color: candidate.questCompliance.ok ? '#6ee7b7' : '#fca5a5',
                }}
              >
                {candidate.questCompliance.ok
                  ? `✓ ${candidate.questCompliance.presetId} Compliant (Target: ${candidate.questCompliance.targetRank})`
                  : `⚠ ${candidate.questCompliance.presetId} Violation`}
              </span>
            )}
          </div>
        )}
      </header>

      {/* Simulation KPI Grid */}
      <div className="fleet-kpi-grid" style={kpiGridStyle}>
        <div style={kpiBoxStyle}>
          <span style={kpiLabelStyle}>Boss S-Rank</span>
          <span style={{ ...kpiValueStyle, color: '#fde047' }}>
            {formatPercent(simulation.bossSRankRate)}
          </span>
        </div>
        <div style={kpiBoxStyle}>
          <span style={kpiLabelStyle}>Boss Clear</span>
          <span style={{ ...kpiValueStyle, color: '#7dd3fc' }}>
            {formatPercent(simulation.bossClearRate)}
          </span>
        </div>
        <div style={kpiBoxStyle}>
          <span style={kpiLabelStyle}>Boss Reach</span>
          <span style={kpiValueStyle}>{formatPercent(simulation.bossReachRate)}</span>
        </div>
        <div style={kpiBoxStyle}>
          <span style={kpiLabelStyle}>Retreat</span>
          <span style={{ ...kpiValueStyle, color: '#fca5a5' }}>
            {formatPercent(simulation.retreatRate)}
          </span>
        </div>
        <div style={{ ...kpiBoxStyle, gridColumn: 'span 2' }}>
          <span style={kpiLabelStyle}>Avg Cost (Fuel / Ammo / Baux / Buckets)</span>
          <span style={{ ...kpiValueStyle, fontSize: '0.92rem', color: '#6ee7b7' }}>
            {Math.round(simulation.avgFuel)} / {Math.round(simulation.avgAmmo)} /{' '}
            {Math.round(simulation.avgBauxite)} / {simulation.avgBuckets.toFixed(2)}
          </span>
        </div>
      </div>

      {/* Tactical Summary Bar */}
      <div
        className="fleet-tactical-summary"
        style={{
          background: '#0f172a',
          border: '1px solid #1e293b',
          borderRadius: '8px',
          padding: '0.65rem 0.75rem',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.6rem 1.1rem',
          fontSize: '0.8rem',
          color: '#cbd5e1',
        }}
      >
        <div>
          <span style={{ color: '#94a3b8' }}>Route: </span>
          <strong style={{ color: '#f8fafc' }}>{routeInfo.pathText}</strong>
          {routeInfo.probability > 0 && routeInfo.probability < 0.999 && (
            <span style={{ color: '#94a3b8' }}> ({formatPercent(routeInfo.probability)})</span>
          )}
        </div>
        <div>
          <span style={{ color: '#94a3b8' }}>Fighter Power: </span>
          <strong style={{ color: airRatioOk ? '#6ee7b7' : '#fbbf24' }}>
            {candidate.totalFighterPower}
          </strong>
          <span style={{ color: '#94a3b8' }}> / {candidate.targetAirPower} target</span>
        </div>
        <div>
          <span style={{ color: '#94a3b8' }}>e33 LoS: </span>
          <strong style={{ color: '#f8fafc' }}>
            Cn=1 {candidate.losByCn[1].toFixed(1)}
          </strong>
          <span style={{ color: '#64748b' }}> · </span>
          <strong style={{ color: '#f8fafc' }}>
            Cn=2 {candidate.losByCn[2].toFixed(1)}
          </strong>
        </div>
        <div>
          <span style={{ color: '#94a3b8' }}>Speed: </span>
          <strong style={{ color: '#7dd3fc' }}>{speedLabel}</strong>
        </div>
      </div>

      {/* Ship Roster List */}
      <ol
        className="fleet-roster"
        style={{
          listStyle: 'none',
          margin: 0,
          padding: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.45rem',
        }}
      >
        {candidate.ships.map((ship, idx) => (
          <li
            key={`${ship.ownedShip.instanceId}-${idx}`}
            style={{
              background: '#0f172a',
              border: '1px solid #1e293b',
              borderRadius: '8px',
              padding: '0.55rem 0.7rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.35rem',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.4rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: '1.35rem',
                    height: '1.35rem',
                    borderRadius: '999px',
                    background: '#1e293b',
                    color: '#94a3b8',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                  }}
                >
                  {idx + 1}
                </span>
                <strong style={{ fontSize: '0.9rem', color: '#f8fafc' }}>
                  {ship.masterShip.name}
                </strong>
                <span
                  style={{
                    padding: '0.08rem 0.42rem',
                    borderRadius: '4px',
                    background: '#1e293b',
                    color: '#cbd5e1',
                    fontSize: '0.72rem',
                    fontWeight: 600,
                  }}
                >
                  {ship.masterShip.type}
                </span>
                <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>
                  Lv.{ship.ownedShip.level}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                <span
                  style={{
                    padding: '0.1rem 0.45rem',
                    borderRadius: '999px',
                    background: 'rgba(56, 189, 248, 0.12)',
                    color: '#7dd3fc',
                    fontSize: '0.72rem',
                    fontWeight: 600,
                  }}
                >
                  {ship.role}
                </span>
                {ship.canOasw && (
                  <span
                    style={{
                      padding: '0.1rem 0.45rem',
                      borderRadius: '999px',
                      background: 'rgba(52, 211, 153, 0.14)',
                      color: '#6ee7b7',
                      fontSize: '0.72rem',
                      fontWeight: 600,
                    }}
                  >
                    OASW
                  </span>
                )}
                {ship.aaciTypes.length > 0 && (
                  <span
                    style={{
                      padding: '0.1rem 0.45rem',
                      borderRadius: '999px',
                      background: 'rgba(251, 191, 36, 0.14)',
                      color: '#fcd34d',
                      fontSize: '0.72rem',
                      fontWeight: 600,
                    }}
                  >
                    AACI
                  </span>
                )}
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '0.3rem',
                fontSize: '0.76rem',
              }}
            >
              {ship.slots.map((eq, slotIdx) => (
                <span
                  key={slotIdx}
                  style={{
                    padding: '0.15rem 0.45rem',
                    borderRadius: '5px',
                    background: '#111827',
                    border: '1px solid #1e293b',
                    color: eq ? '#e2e8f0' : '#64748b',
                  }}
                >
                  {eq ? formatEquipmentLabel(eq, catalog) : 'Empty'}
                </span>
              ))}
              {ship.exSlot && (
                <span
                  style={{
                    padding: '0.15rem 0.45rem',
                    borderRadius: '5px',
                    background: 'rgba(168, 85, 247, 0.12)',
                    border: '1px solid rgba(168, 85, 247, 0.3)',
                    color: '#d8b4fe',
                  }}
                >
                  Ex: {formatEquipmentLabel(ship.exSlot, catalog)}
                </span>
              )}
            </div>
          </li>
        ))}
      </ol>

      {/* LBAS Squadrons */}
      {candidate.lbasPlan && candidate.lbasPlan.squadrons.length > 0 && (
        <div
          className="fleet-lbas-section"
          style={{
            background: '#0f172a',
            border: '1px solid rgba(56, 189, 248, 0.28)',
            borderRadius: '8px',
            padding: '0.6rem 0.75rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.45rem',
            fontSize: '0.78rem',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              color: '#7dd3fc',
              fontWeight: 700,
              fontSize: '0.74rem',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            <span>LBAS Squadrons</span>
            <span style={{ color: '#94a3b8', textTransform: 'none', fontWeight: 500 }}>
              {candidate.lbasPlan.squadrons.length} base
              {candidate.lbasPlan.squadrons.length > 1 ? 's' : ''}
            </span>
          </div>
          {candidate.lbasPlan.squadrons.map((sq) => (
            <div
              key={sq.baseIndex}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '0.28rem',
                paddingTop: sq.baseIndex > 1 ? '0.35rem' : 0,
                borderTop: sq.baseIndex > 1 ? '1px solid #1e293b' : 'none',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.4rem',
                  color: '#e2e8f0',
                }}
              >
                <strong>
                  Base {sq.baseIndex} &rarr; {sq.targetNodes.join(', ')} (&times;2)
                </strong>
                <span style={{ color: '#94a3b8' }}>
                  FP <strong style={{ color: '#6ee7b7' }}>{sq.fighterPower}</strong> &middot; Radius{' '}
                  <strong style={{ color: '#f8fafc' }}>{sq.radius}</strong>
                </span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.28rem', fontSize: '0.74rem' }}>
                {sq.equipment.map((eq, i) => (
                  <span
                    key={`${sq.baseIndex}-${eq.instanceId}-${i}`}
                    style={{
                      padding: '0.12rem 0.42rem',
                      borderRadius: '5px',
                      background: '#111827',
                      border: '1px solid #1e293b',
                      color: '#cbd5e1',
                    }}
                  >
                    {formatEquipmentLabel(eq, catalog)}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Support Expeditions */}
      {candidate.supportPlans &&
        (candidate.supportPlans.fleetSupportN || candidate.supportPlans.fleetSupportB) && (
          <div
            className="fleet-support-section"
            style={{
              background: '#0f172a',
              border: '1px solid rgba(251, 191, 36, 0.28)',
              borderRadius: '8px',
              padding: '0.6rem 0.75rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.45rem',
              fontSize: '0.78rem',
            }}
          >
            <div
              style={{
                color: '#fcd34d',
                fontWeight: 700,
                fontSize: '0.74rem',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Support Expeditions
            </div>
            {[
              candidate.supportPlans.fleetSupportN,
              candidate.supportPlans.fleetSupportB,
            ]
              .filter((plan): plan is NonNullable<typeof plan> => Boolean(plan))
              .map((plan, idx) => (
                <div
                  key={plan.kind}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.25rem',
                    paddingTop: idx > 0 ? '0.35rem' : 0,
                    borderTop: idx > 0 ? '1px solid #1e293b' : 'none',
                  }}
                >
                  <strong style={{ color: '#e2e8f0' }}>
                    {plan.kind === 'boss' ? 'Boss Support' : 'Node Support'} ({plan.ships.length}{' '}
                    ships)
                  </strong>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.28rem', fontSize: '0.74rem' }}>
                    {plan.ships.map((sp) => (
                      <span
                        key={sp.ownedShip.instanceId}
                        title={sp.equipment.map((eq) => formatEquipmentLabel(eq, catalog)).join(', ')}
                        style={{
                          padding: '0.12rem 0.42rem',
                          borderRadius: '5px',
                          background: '#111827',
                          border: '1px solid #1e293b',
                          color: '#cbd5e1',
                        }}
                      >
                        {sp.masterShip.name} ({sp.masterShip.type}) &middot; {sp.equipment.length}{' '}
                        gear
                      </span>
                    ))}
                  </div>
                </div>
              ))}
          </div>
        )}

      {/* Action Footer */}
      <footer
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.6rem',
          paddingTop: '0.25rem',
          marginTop: 'auto',
        }}
      >
        <button
          type="button"
          onClick={() => triggerCopy('deckbuilder')}
          style={{
            flex: 1,
            minWidth: '150px',
            padding: '0.52rem 0.8rem',
            borderRadius: '8px',
            border: '1px solid #334155',
            background: copiedTarget === 'deckbuilder' ? '#065f46' : '#0f172a',
            color: copiedTarget === 'deckbuilder' ? '#a7f3d0' : '#e2e8f0',
            fontSize: '0.82rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          {copiedTarget === 'deckbuilder' ? 'Copied!' : 'Copy DeckBuilder JSON'}
        </button>
        <button
          type="button"
          onClick={() => triggerCopy('simulator')}
          style={{
            flex: 1,
            minWidth: '150px',
            padding: '0.52rem 0.8rem',
            borderRadius: '8px',
            border: '1px solid #334155',
            background: copiedTarget === 'simulator' ? '#065f46' : '#0f172a',
            color: copiedTarget === 'simulator' ? '#a7f3d0' : '#e2e8f0',
            fontSize: '0.82rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          {copiedTarget === 'simulator' ? 'Copied!' : 'Copy Simulator JSON'}
        </button>
      </footer>
    </article>
  );
}

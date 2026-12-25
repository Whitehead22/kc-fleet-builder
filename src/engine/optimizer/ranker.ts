import type { MapId, SimulationSummary } from '../../types/domain';
import type {
  ParetoOptimizationResult,
  ParetoTag,
  VerifiedFleetCandidate,
} from './types';

const PARETO_EPSILON = 1e-6;
const MIN_VIABLE_CLEAR_RATE = 0.5;
const LOW_CLEAR_PENALTY_SCALE = 4000;

/**
 * Computes a scalar weighted resource cost for a simulated sortie.
 * Formula: fuel + ammo + 3 * bauxite + 150 * buckets, plus a penalty when
 * `bossClearRate` falls below 0.5 so degenerate early-retreat fleets do not
 * appear artificially cheap.
 */
export function computeResourceCost(sim: SimulationSummary): number {
  const fuel = Math.max(0, sim.avgFuel);
  const ammo = Math.max(0, sim.avgAmmo);
  const bauxite = Math.max(0, sim.avgBauxite);
  const buckets = Math.max(0, sim.avgBuckets);
  const clearRate = Math.max(0, Math.min(1, sim.bossClearRate));

  const baseCost = fuel + ammo + bauxite * 3 + buckets * 150;
  const lowClearPenalty =
    clearRate < MIN_VIABLE_CLEAR_RATE
      ? (MIN_VIABLE_CLEAR_RATE - clearRate) * LOW_CLEAR_PENALTY_SCALE
      : 0;

  return baseCost + lowClearPenalty;
}

/**
 * Returns true if candidate `a` Pareto-dominates candidate `b` across the three
 * optimization axes:
 *   1. Maximize `bossSRankRate`
 *   2. Maximize `bossClearRate`
 *   3. Minimize `computeResourceCost(simulation)`
 */
export function dominates(
  a: VerifiedFleetCandidate,
  b: VerifiedFleetCandidate,
): boolean {
  const sA = a.simulation.bossSRankRate;
  const sB = b.simulation.bossSRankRate;
  const cA = a.simulation.bossClearRate;
  const cB = b.simulation.bossClearRate;
  const costA = computeResourceCost(a.simulation);
  const costB = computeResourceCost(b.simulation);

  const noWorse =
    sA >= sB - PARETO_EPSILON &&
    cA >= cB - PARETO_EPSILON &&
    costA <= costB + PARETO_EPSILON;

  if (!noWorse) {
    return false;
  }

  const strictlyBetter =
    sA > sB + PARETO_EPSILON ||
    cA > cB + PARETO_EPSILON ||
    costA < costB - PARETO_EPSILON;

  return strictlyBetter;
}

function compareBySRank(
  a: VerifiedFleetCandidate,
  b: VerifiedFleetCandidate,
): number {
  const sDiff = b.simulation.bossSRankRate - a.simulation.bossSRankRate;
  if (Math.abs(sDiff) > PARETO_EPSILON) return sDiff;

  const cDiff = b.simulation.bossClearRate - a.simulation.bossClearRate;
  if (Math.abs(cDiff) > PARETO_EPSILON) return cDiff;

  const costDiff =
    computeResourceCost(a.simulation) - computeResourceCost(b.simulation);
  if (Math.abs(costDiff) > PARETO_EPSILON) return costDiff;

  return 0;
}

function compareByClear(
  a: VerifiedFleetCandidate,
  b: VerifiedFleetCandidate,
): number {
  const cDiff = b.simulation.bossClearRate - a.simulation.bossClearRate;
  if (Math.abs(cDiff) > PARETO_EPSILON) return cDiff;

  const sDiff = b.simulation.bossSRankRate - a.simulation.bossSRankRate;
  if (Math.abs(sDiff) > PARETO_EPSILON) return sDiff;

  const costDiff =
    computeResourceCost(a.simulation) - computeResourceCost(b.simulation);
  if (Math.abs(costDiff) > PARETO_EPSILON) return costDiff;

  return 0;
}

function compareByEfficiency(
  a: VerifiedFleetCandidate,
  b: VerifiedFleetCandidate,
): number {
  const costDiff =
    computeResourceCost(a.simulation) - computeResourceCost(b.simulation);
  if (Math.abs(costDiff) > PARETO_EPSILON) return costDiff;

  const cDiff = b.simulation.bossClearRate - a.simulation.bossClearRate;
  if (Math.abs(cDiff) > PARETO_EPSILON) return cDiff;

  const sDiff = b.simulation.bossSRankRate - a.simulation.bossSRankRate;
  if (Math.abs(sDiff) > PARETO_EPSILON) return sDiff;

  return 0;
}

function pickBestIndex(
  items: readonly VerifiedFleetCandidate[],
  comparator: (a: VerifiedFleetCandidate, b: VerifiedFleetCandidate) => number,
  eligibleIndices?: readonly number[],
): number {
  const indices =
    eligibleIndices && eligibleIndices.length > 0
      ? eligibleIndices
      : items.map((_, i) => i);

  let bestIdx = indices[0]!;
  for (let i = 1; i < indices.length; i++) {
    const idx = indices[i]!;
    if (comparator(items[idx]!, items[bestIdx]!) < 0) {
      bestIdx = idx;
    }
  }
  return bestIdx;
}

/**
 * Ranks verified fleet candidates across the 3-objective Pareto space
 * (Boss S-Rank, Boss Clear, Resource Cost), tags the winner of each axis,
 * and computes the non-dominated Pareto frontier.
 */
export function rankParetoCandidates(
  mapId: MapId,
  verified: readonly VerifiedFleetCandidate[],
  stats: { candidatesEvaluated: number; totalSimRuns: number },
): ParetoOptimizationResult {
  if (verified.length === 0) {
    return {
      mapId,
      bestSRank: null,
      bestClear: null,
      mostEfficient: null,
      paretoFrontier: [],
      allVerified: [],
      candidatesEvaluated: stats.candidatesEvaluated,
      totalSimRuns: stats.totalSimRuns,
    };
  }

  const bestSRankIdx = pickBestIndex(verified, compareBySRank);
  const bestClearIdx = pickBestIndex(verified, compareByClear);

  const viableIndices: number[] = [];
  for (let i = 0; i < verified.length; i++) {
    if (verified[i]!.simulation.bossClearRate >= MIN_VIABLE_CLEAR_RATE - PARETO_EPSILON) {
      viableIndices.push(i);
    }
  }
  const mostEfficientIdx = pickBestIndex(
    verified,
    compareByEfficiency,
    viableIndices.length > 0 ? viableIndices : undefined,
  );

  const tagged: VerifiedFleetCandidate[] = verified.map((entry, idx) => {
    const tags: ParetoTag[] = [];
    if (idx === bestSRankIdx) tags.push('best-s-rank');
    if (idx === bestClearIdx) tags.push('best-clear');
    if (idx === mostEfficientIdx) tags.push('most-efficient');

    return {
      ...entry,
      paretoTags: tags,
    };
  });

  const bestSRank = tagged[bestSRankIdx]!;
  const bestClear = tagged[bestClearIdx]!;
  const mostEfficient = tagged[mostEfficientIdx]!;

  const paretoFrontier = tagged
    .filter((candidate, idx) => {
      for (let otherIdx = 0; otherIdx < tagged.length; otherIdx++) {
        if (otherIdx === idx) continue;
        if (dominates(tagged[otherIdx]!, candidate)) {
          return false;
        }
      }
      return true;
    })
    .sort(compareBySRank);

  const allVerified = [...tagged].sort(compareBySRank);

  return {
    mapId,
    bestSRank,
    bestClear,
    mostEfficient,
    paretoFrontier,
    allVerified,
    candidatesEvaluated: stats.candidatesEvaluated,
    totalSimRuns: stats.totalSimRuns,
  };
}

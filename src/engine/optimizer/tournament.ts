import type { MapId, SimulationSummary } from '../../types/domain';
import type { SimFormation, SimSortieConfig } from '../simulator/types';
import { computeResourceCost, dominates, rankParetoCandidates } from './ranker';
import type {
  EquippedShipPlan,
  FleetCandidatePlan,
  OptimizerBudget,
  OptimizerProgress,
  ParetoOptimizationResult,
  SimRunner,
  VerifiedFleetCandidate,
} from './types';

export type TournamentMutationKind =
  | 'ship-swap'
  | 'gear-swap'
  | 'ship-order'
  | 'preboss-formation';

export interface TournamentMutation {
  readonly kind: TournamentMutationKind;
  readonly description: string;
  readonly candidate: FleetCandidatePlan;
}

export interface TournamentParams {
  readonly mapId: MapId;
  readonly initialCandidates: readonly FleetCandidatePlan[];
  readonly buildSortieConfig: (
    candidate: FleetCandidatePlan,
    runs: number,
  ) => SimSortieConfig;
  readonly simRunner: SimRunner;
  readonly generateCustomMutations?: (
    candidate: FleetCandidatePlan,
  ) => TournamentMutation[];
  readonly validateCandidate?: (candidate: FleetCandidatePlan) => boolean;
  readonly budget?: OptimizerBudget;
  readonly onProgress?: (progress: OptimizerProgress) => void;
}

type TargetMetric = 's-rank' | 'clear' | 'efficient';

const EPSILON = 1e-6;
const MIN_VIABLE_CLEAR_RATE = 0.5;
const SURFACE_FORMATIONS = new Set<SimFormation>([1, 2, 4, 6]);

function fleetSignature(candidate: FleetCandidatePlan): string {
  const shipsPart = candidate.ships
    .map((ship) => {
      const slots = ship.slots
        .map((item) =>
          item ? `${item.instanceId}:${item.masterId}:${item.stars}:${item.ace}` : '_',
        )
        .join(',');
      const ex = ship.exSlot
        ? `${ship.exSlot.instanceId}:${ship.exSlot.masterId}:${ship.exSlot.stars}:${ship.exSlot.ace}`
        : '_';
      return `${ship.ownedShip.instanceId}:${ship.masterShip.id}[${slots}|${ex}]`;
    })
    .join(';');

  const formationsPart = Object.entries(candidate.nodeFormations)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([node, form]) => `${node}=${form}`)
    .join(',');

  return `${shipsPart}||${formationsPart}`;
}

function swapShipPositions(
  ships: readonly EquippedShipPlan[],
  indexA: number,
  indexB: number,
): EquippedShipPlan[] {
  const copy = [...ships];
  const temp = copy[indexA]!;
  copy[indexA] = copy[indexB]!;
  copy[indexB] = temp;
  return copy;
}

function finisherScore(ship: EquippedShipPlan): number {
  const ciBonus = ship.role === 'night-ci' ? 1000 : 0;
  const nightPower = ship.masterShip.fp + ship.masterShip.tp;
  return ciBonus + nightPower * 10 + ship.ownedShip.luck;
}

function fragilityScore(ship: EquippedShipPlan): number {
  const effectiveHp = ship.masterShip.hp + ship.ownedShip.hpMod;
  return effectiveHp * 10 + ship.masterShip.ar;
}

function identifyBossNodes(candidate: FleetCandidatePlan): Set<string> {
  const bossNodes = new Set<string>();
  for (const route of candidate.routing.routes) {
    if (route.reachedBoss && route.path.length > 0) {
      bossNodes.add(route.path[route.path.length - 1]!);
    }
  }
  for (const key of Object.keys(candidate.nodeFormations)) {
    if (key.toLowerCase() === 'boss') {
      bossNodes.add(key);
    }
  }
  return bossNodes;
}

function identifyPreBossSurfaceNodes(
  candidate: FleetCandidatePlan,
): string[] {
  const bossNodes = identifyBossNodes(candidate);
  const fromOverrides = Object.entries(candidate.nodeFormations)
    .filter(
      ([nodeId, form]) =>
        !bossNodes.has(nodeId) && SURFACE_FORMATIONS.has(form),
    )
    .map(([nodeId]) => nodeId);

  if (fromOverrides.length > 0) {
    return fromOverrides;
  }

  // Fallback: infer pre-boss nodes from the highest-probability boss route
  const sortedRoutes = [...candidate.routing.routes]
    .filter((route) => route.reachedBoss)
    .sort((a, b) => b.probability - a.probability);

  const primaryRoute = sortedRoutes[0];
  if (!primaryRoute || primaryRoute.path.length <= 2) {
    return [];
  }

  return primaryRoute.path.filter((nodeId, idx) => {
    if (idx === primaryRoute.path.length - 1) return false;
    if (bossNodes.has(nodeId)) return false;
    if (nodeId.toUpperCase().startsWith('START')) return false;
    const existingForm = candidate.nodeFormations[nodeId];
    if (existingForm !== undefined && !SURFACE_FORMATIONS.has(existingForm)) {
      return false;
    }
    return true;
  });
}

function formationLabel(formation: SimFormation): string {
  switch (formation) {
    case 1:
      return 'Line Ahead';
    case 2:
      return 'Double Line';
    case 6:
      return 'Vanguard';
    default:
      return `Formation ${formation}`;
  }
}

/**
 * Generates bounded built-in ship-order and pre-boss formation mutations
 * for a candidate fleet plan.
 */
export function generateDefaultOrderAndFormationMutations(
  candidate: FleetCandidatePlan,
): TournamentMutation[] {
  const mutations: TournamentMutation[] = [];
  const seenSignatures = new Set<string>([fleetSignature(candidate)]);

  const pushUnique = (mutation: TournamentMutation): void => {
    const sig = fleetSignature(mutation.candidate);
    if (seenSignatures.has(sig)) return;
    seenSignatures.add(sig);
    mutations.push(mutation);
  };

  // 1. Ship order mutations
  if (candidate.ships.length >= 2) {
    const lastIdx = candidate.ships.length - 1;

    // 1a. Move highest night-battle finisher to the final slot (slot 6)
    let bestFinisherIdx = 0;
    let bestScore = finisherScore(candidate.ships[0]!);
    for (let i = 1; i < candidate.ships.length; i++) {
      const score = finisherScore(candidate.ships[i]!);
      if (score > bestScore) {
        bestScore = score;
        bestFinisherIdx = i;
      }
    }
    if (bestFinisherIdx !== lastIdx) {
      const movedShip = candidate.ships[bestFinisherIdx]!;
      const reordered = swapShipPositions(candidate.ships, bestFinisherIdx, lastIdx);
      pushUnique({
        kind: 'ship-order',
        description: `Move ${movedShip.masterShip.name} to slot ${lastIdx + 1} (night finisher)`,
        candidate: {
          ...candidate,
          id: `${candidate.id}#order-finisher`,
          ships: reordered,
          notes: [
            ...candidate.notes,
            `Order swap: moved ${movedShip.masterShip.name} to slot ${lastIdx + 1} for night finish`,
          ],
        },
      });
    }

    // 1b. Move most fragile ship to flagship (slot 0) for flagship protection
    let fragileIdx = 0;
    let lowestDurability = fragilityScore(candidate.ships[0]!);
    for (let i = 1; i < candidate.ships.length; i++) {
      const score = fragilityScore(candidate.ships[i]!);
      if (score < lowestDurability) {
        lowestDurability = score;
        fragileIdx = i;
      }
    }
    if (fragileIdx !== 0) {
      const protectedShip = candidate.ships[fragileIdx]!;
      const reordered = swapShipPositions(candidate.ships, 0, fragileIdx);
      pushUnique({
        kind: 'ship-order',
        description: `Move ${protectedShip.masterShip.name} to flagship (slot 1) for protection`,
        candidate: {
          ...candidate,
          id: `${candidate.id}#order-flagship`,
          ships: reordered,
          notes: [
            ...candidate.notes,
            `Order swap: moved ${protectedShip.masterShip.name} to flagship for protection`,
          ],
        },
      });
    }
  }

  // 2. Pre-boss surface formation toggles (Line Ahead 1 <-> Vanguard 6 / Double Line 2)
  const preBossNodes = identifyPreBossSurfaceNodes(candidate);
  if (preBossNodes.length > 0) {
    const currentFormations = preBossNodes.map(
      (nodeId) => candidate.nodeFormations[nodeId] ?? 1,
    );
    const allVanguard = currentFormations.every((f) => f === 6);
    const allDoubleLine = currentFormations.every((f) => f === 2);
    const allLineAhead = currentFormations.every((f) => f === 1);

    const targetFormations: SimFormation[] = [];
    if (!allVanguard) targetFormations.push(6);
    if (!allDoubleLine) targetFormations.push(2);
    if (!allLineAhead) targetFormations.push(1);

    for (const targetForm of targetFormations) {
      const updatedFormations: Record<string, SimFormation> = {
        ...candidate.nodeFormations,
      };
      for (const nodeId of preBossNodes) {
        updatedFormations[nodeId] = targetForm;
      }

      const label = formationLabel(targetForm);
      pushUnique({
        kind: 'preboss-formation',
        description: `Set pre-boss nodes (${preBossNodes.join(', ')}) to ${label}`,
        candidate: {
          ...candidate,
          id: `${candidate.id}#form-${targetForm}`,
          nodeFormations: updatedFormations,
          notes: [
            ...candidate.notes,
            `Pre-boss formation: ${preBossNodes.join(', ')} -> ${label}`,
          ],
        },
      });
    }
  }

  return mutations;
}

function improvesTargetMetric(
  candidate: VerifiedFleetCandidate,
  baseline: VerifiedFleetCandidate,
  target: TargetMetric,
): boolean {
  if (dominates(candidate, baseline)) {
    return true;
  }

  const simC = candidate.simulation;
  const simB = baseline.simulation;
  const costC = computeResourceCost(simC);
  const costB = computeResourceCost(simB);

  switch (target) {
    case 's-rank': {
      if (simC.bossSRankRate > simB.bossSRankRate + EPSILON) return true;
      if (Math.abs(simC.bossSRankRate - simB.bossSRankRate) <= EPSILON) {
        if (simC.bossClearRate > simB.bossClearRate + EPSILON) return true;
        if (
          Math.abs(simC.bossClearRate - simB.bossClearRate) <= EPSILON &&
          costC < costB - EPSILON
        ) {
          return true;
        }
      }
      return false;
    }
    case 'clear': {
      if (simC.bossClearRate > simB.bossClearRate + EPSILON) return true;
      if (Math.abs(simC.bossClearRate - simB.bossClearRate) <= EPSILON) {
        if (simC.bossSRankRate > simB.bossSRankRate + EPSILON) return true;
        if (
          Math.abs(simC.bossSRankRate - simB.bossSRankRate) <= EPSILON &&
          costC < costB - EPSILON
        ) {
          return true;
        }
      }
      return false;
    }
    case 'efficient': {
      const baselineViable =
        simB.bossClearRate >= MIN_VIABLE_CLEAR_RATE - EPSILON;
      if (baselineViable && simC.bossClearRate < MIN_VIABLE_CLEAR_RATE - EPSILON) {
        return false;
      }
      if (costC < costB - EPSILON) return true;
      if (Math.abs(costC - costB) <= EPSILON) {
        if (simC.bossClearRate > simB.bossClearRate + EPSILON) return true;
        if (
          Math.abs(simC.bossClearRate - simB.bossClearRate) <= EPSILON &&
          simC.bossSRankRate > simB.bossSRankRate + EPSILON
        ) {
          return true;
        }
      }
      return false;
    }
  }
}

interface Stage2Seed {
  readonly entry: VerifiedFleetCandidate;
  readonly targetMetric: TargetMetric;
}

function selectDiverseStage2Seeds(
  mapId: MapId,
  screened: readonly VerifiedFleetCandidate[],
  stage2TopN: number,
  stats: { candidatesEvaluated: number; totalSimRuns: number },
): Stage2Seed[] {
  if (screened.length === 0) return [];

  const ranked = rankParetoCandidates(mapId, screened, stats);
  const seeds: Stage2Seed[] = [];
  const chosenIds = new Set<string>();

  const tryAdd = (
    entry: VerifiedFleetCandidate | null,
    targetMetric: TargetMetric,
  ): void => {
    if (!entry || seeds.length >= stage2TopN) return;
    const sig = fleetSignature(entry.candidate);
    if (chosenIds.has(sig)) return;
    chosenIds.add(sig);
    seeds.push({ entry, targetMetric });
  };

  // Guarantee diversity across all three Pareto axes first
  tryAdd(ranked.bestSRank, 's-rank');
  tryAdd(ranked.bestClear, 'clear');
  tryAdd(ranked.mostEfficient, 'efficient');

  // Fill remaining slots from the Pareto frontier, then overall ranked list
  for (const frontierEntry of ranked.paretoFrontier) {
    tryAdd(frontierEntry, 's-rank');
  }
  for (const fallbackEntry of ranked.allVerified) {
    tryAdd(fallbackEntry, 's-rank');
  }

  return seeds;
}

function resolveSimRuns(sim: SimulationSummary, requestedRuns: number): number {
  return sim.runs > 0 ? sim.runs : requestedRuns;
}

/**
 * Executes the Two-Stage Simulation-Guided Tournament Optimizer:
 *  - Stage 1 (Fast Screen): screens up to `stage1Candidates` at `stage1Runs`.
 *  - Stage 2a (Bounded Local Refinement): takes top `stage2TopN` diverse seeds
 *    and tests up to `maxLocalSwaps` mutations per seed at `stage1Runs`, keeping
 *    improvements on each seed's target objective.
 *  - Stage 2b (Deep Verification): runs `stage2Runs` on the deduplicated top
 *    `stage2TopN` fleets and returns the final Pareto-ranked result.
 */
export async function runTwoStageTournament(
  params: TournamentParams,
): Promise<ParetoOptimizationResult> {
  const {
    mapId,
    initialCandidates,
    buildSortieConfig,
    simRunner,
    generateCustomMutations,
    validateCandidate,
    budget,
    onProgress,
  } = params;

  const stage1Candidates = Math.max(1, Math.floor(budget?.stage1Candidates ?? 24));
  const stage1Runs = Math.max(1, Math.floor(budget?.stage1Runs ?? 200));
  const stage2TopN = Math.max(1, Math.floor(budget?.stage2TopN ?? 6));
  const stage2Runs = Math.max(1, Math.floor(budget?.stage2Runs ?? 1200));
  const maxLocalSwaps = Math.max(0, Math.floor(budget?.maxLocalSwaps ?? 12));

  if (initialCandidates.length === 0) {
    onProgress?.({
      phase: 'done',
      completedSteps: 0,
      totalSteps: 0,
      message: 'No candidate fleets available to evaluate.',
    });
    return rankParetoCandidates(mapId, [], {
      candidatesEvaluated: 0,
      totalSimRuns: 0,
    });
  }

  // Deduplicate initial candidates by structural signature and cap at stage1Candidates
  const screenedPool: FleetCandidatePlan[] = [];
  const evaluatedSignatures = new Set<string>();
  for (const candidate of initialCandidates) {
    if (screenedPool.length >= stage1Candidates) break;
    const sig = fleetSignature(candidate);
    if (evaluatedSignatures.has(sig)) continue;
    evaluatedSignatures.add(sig);
    screenedPool.push(candidate);
  }

  let candidatesEvaluated = 0;
  let totalSimRuns = 0;

  // --- Stage 1: Fast Screen ---
  const stage1Results: VerifiedFleetCandidate[] = [];
  for (let i = 0; i < screenedPool.length; i++) {
    const candidate = screenedPool[i]!;
    onProgress?.({
      phase: 'stage1-screen',
      completedSteps: i,
      totalSteps: screenedPool.length,
      message: `Stage 1 screening ${i + 1}/${screenedPool.length}: ${candidate.archetypeLabel} (${stage1Runs} runs)`,
    });

    const config = buildSortieConfig(candidate, stage1Runs);
    const simulation = await simRunner(config);
    candidatesEvaluated += 1;
    totalSimRuns += resolveSimRuns(simulation, stage1Runs);

    stage1Results.push({
      candidate,
      simulation,
      stage: 'screened',
      paretoTags: [],
    });
  }

  onProgress?.({
    phase: 'stage1-screen',
    completedSteps: screenedPool.length,
    totalSteps: screenedPool.length,
    message: `Stage 1 complete: screened ${screenedPool.length} candidates.`,
  });

  // --- Select Diverse Top-N Seeds for Stage 2 ---
  const stage2Seeds = selectDiverseStage2Seeds(
    mapId,
    stage1Results,
    stage2TopN,
    { candidatesEvaluated, totalSimRuns },
  );

  // --- Stage 2a: Up to 2-Round Greedy Hill-Climbing ---
  const refinedCandidates: VerifiedFleetCandidate[] = [];

  const collectUnseenMutations = (
    basePlan: FleetCandidatePlan,
    limit: number,
  ): TournamentMutation[] => {
    if (limit <= 0) return [];
    const customMutations = generateCustomMutations ? generateCustomMutations(basePlan) : [];
    const defaultMutations = generateDefaultOrderAndFormationMutations(basePlan);

    const collected: TournamentMutation[] = [];
    const localSeen = new Set<string>();
    for (const mutation of [...customMutations, ...defaultMutations]) {
      if (collected.length >= limit) break;
      if (validateCandidate && !validateCandidate(mutation.candidate)) continue;
      const sig = fleetSignature(mutation.candidate);
      if (evaluatedSignatures.has(sig) || localSeen.has(sig)) continue;
      localSeen.add(sig);
      collected.push(mutation);
    }
    return collected;
  };

  if (maxLocalSwaps > 0) {
    const totalRefineBudget = stage2Seeds.length * maxLocalSwaps;
    let refineStepsDone = 0;

    for (let seedIdx = 0; seedIdx < stage2Seeds.length; seedIdx++) {
      const seed = stage2Seeds[seedIdx]!;
      let currentBest: VerifiedFleetCandidate = seed.entry;
      let swapsUsed = 0;

      const evaluateRound = async (
        mutations: readonly TournamentMutation[],
        roundLabel: string,
      ): Promise<boolean> => {
        let improved = false;
        for (const mutation of mutations) {
          onProgress?.({
            phase: 'stage2-refine',
            completedSteps: refineStepsDone,
            totalSteps: Math.max(totalRefineBudget, refineStepsDone + 1),
            message: `Stage 2a ${roundLabel} refining seed ${seedIdx + 1}/${stage2Seeds.length}: ${mutation.description}`,
          });

          const config = buildSortieConfig(mutation.candidate, stage1Runs);
          const simulation = await simRunner(config);
          candidatesEvaluated += 1;
          totalSimRuns += resolveSimRuns(simulation, stage1Runs);
          evaluatedSignatures.add(fleetSignature(mutation.candidate));
          refineStepsDone += 1;
          swapsUsed += 1;

          const mutatedVerified: VerifiedFleetCandidate = {
            candidate: mutation.candidate,
            simulation,
            stage: 'refined',
            paretoTags: [],
          };

          if (improvesTargetMetric(mutatedVerified, currentBest, seed.targetMetric)) {
            currentBest = mutatedVerified;
            improved = true;
          }
        }
        return improved;
      };

      // Round 1: explore neighborhood around initial seed
      const round1Budget =
        maxLocalSwaps >= 8 ? Math.ceil(maxLocalSwaps * 0.65) : maxLocalSwaps;
      const round1Mutations = collectUnseenMutations(currentBest.candidate, round1Budget);
      const round1Improved = await evaluateRound(round1Mutations, 'R1');

      // Round 2: if Round 1 found an improvement and budget remains, climb from new best
      if (round1Improved && swapsUsed < maxLocalSwaps) {
        const round2Mutations = collectUnseenMutations(
          currentBest.candidate,
          maxLocalSwaps - swapsUsed,
        );
        if (round2Mutations.length > 0) {
          await evaluateRound(round2Mutations, 'R2');
        }
      }

      refinedCandidates.push(currentBest);
    }

    onProgress?.({
      phase: 'stage2-refine',
      completedSteps: refineStepsDone,
      totalSteps: Math.max(refineStepsDone, 1),
      message: `Stage 2a complete: tested ${refineStepsDone} local mutations.`,
    });
  } else {
    for (const seed of stage2Seeds) {
      refinedCandidates.push(seed.entry);
    }
  }

  // Deduplicate final top-N fleets before deep verification
  const finalPool: FleetCandidatePlan[] = [];
  const finalSignatures = new Set<string>();
  for (const entry of refinedCandidates) {
    if (finalPool.length >= stage2TopN) break;
    const sig = fleetSignature(entry.candidate);
    if (finalSignatures.has(sig)) continue;
    finalSignatures.add(sig);
    finalPool.push(entry.candidate);
  }

  // --- Stage 2b: Deep Verification ---
  const verifiedResults: VerifiedFleetCandidate[] = [];
  for (let i = 0; i < finalPool.length; i++) {
    const candidate = finalPool[i]!;
    onProgress?.({
      phase: 'stage2-verify',
      completedSteps: i,
      totalSteps: finalPool.length,
      message: `Stage 2b verifying ${i + 1}/${finalPool.length}: ${candidate.archetypeLabel} (${stage2Runs} runs)`,
    });

    const config = buildSortieConfig(candidate, stage2Runs);
    const simulation = await simRunner(config);
    totalSimRuns += resolveSimRuns(simulation, stage2Runs);

    verifiedResults.push({
      candidate,
      simulation,
      stage: 'verified',
      paretoTags: [],
    });
  }

  onProgress?.({
    phase: 'stage2-verify',
    completedSteps: finalPool.length,
    totalSteps: finalPool.length,
    message: `Stage 2b complete: verified ${finalPool.length} fleets at ${stage2Runs} runs each.`,
  });

  const result = rankParetoCandidates(mapId, verifiedResults, {
    candidatesEvaluated,
    totalSimRuns,
  });

  onProgress?.({
    phase: 'done',
    completedSteps: finalPool.length,
    totalSteps: finalPool.length,
    message: `Optimization complete for ${mapId}: ${result.paretoFrontier.length} Pareto-optimal fleet(s).`,
  });

  return result;
}

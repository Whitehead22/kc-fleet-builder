import type { MapEnemyCompsCatalog } from '../../data/enemyComps';
import { buildSimNodesForRoute, getRouteTargetAirPower } from '../../data/enemyComps';
import type { MasterDataCatalog } from '../../data/masterData';
import type { MapId, PlayerArsenal } from '../../types/domain';
import { evaluateMapRoute, getMapRouting } from '../routing';
import type { SimEquipInput, SimShipInput, SimSortieConfig } from '../simulator/types';
import { generateCandidateArchetypes } from './archetypes';
import { solveFleetEquipment } from './equipSolver';
import { filterAvailableShips, selectShipsForArchetype } from './shipScorer';
import type { TournamentMutation } from './tournament';
import { runTwoStageTournament } from './tournament';
import type {
  FleetArchetype,
  FleetCandidatePlan,
  OptimizerBudget,
  OptimizerConstraints,
  OptimizerProgress,
  ParetoOptimizationResult,
  ShipRole,
  SimRunner,
} from './types';

export interface OptimizeFleetForMapParams {
  readonly mapId: MapId;
  readonly arsenal: PlayerArsenal;
  readonly masterCatalog: MasterDataCatalog;
  readonly enemyCatalog: MapEnemyCompsCatalog;
  readonly simRunner: SimRunner;
  readonly constraints?: OptimizerConstraints;
  readonly budget?: OptimizerBudget;
  readonly onProgress?: (progress: OptimizerProgress) => void;
}

/**
 * Converts a FleetCandidatePlan into a kancolle-replay SimSortieConfig
 * using the highest-probability boss route (or highest-probability route overall).
 */
export function buildSortieConfigForCandidate(
  candidate: FleetCandidatePlan,
  enemyCatalog: MapEnemyCompsCatalog,
  runs: number,
  constraints?: OptimizerConstraints,
): SimSortieConfig {
  const mapDef = getMapRouting(candidate.mapId);
  const bossRoutes = candidate.routing.routes
    .filter((r) => r.reachedBoss)
    .sort((a, b) => b.probability - a.probability);
  const chosenRoute =
    bossRoutes[0] ??
    [...candidate.routing.routes].sort((a, b) => b.probability - a.probability)[0];

  const routeNodes = chosenRoute ? chosenRoute.path : [mapDef.startNode, ...mapDef.bossNodes];
  const nodes = buildSimNodesForRoute(
    candidate.mapId,
    routeNodes,
    mapDef,
    enemyCatalog,
    candidate.nodeFormations,
  );

  const morale = constraints?.moraleMode === 'sparkled' ? 85 : 49;
  const simShips: SimShipInput[] = candidate.ships.map((plan) => {
    const equips: SimEquipInput[] = [];
    for (const eq of plan.slots) {
      if (eq) {
        equips.push({ masterId: eq.masterId, improve: eq.stars, proficiency: eq.ace });
      }
    }
    if (plan.exSlot) {
      equips.push({
        masterId: plan.exSlot.masterId,
        improve: plan.exSlot.stars,
        proficiency: plan.exSlot.ace,
      });
    }
    return {
      masterId: plan.ownedShip.masterId,
      level: plan.ownedShip.level,
      morale,
      equips,
      stats: {
        LUK: plan.ownedShip.luck,
      },
    };
  });

  return {
    runs,
    fleetF: { ships: simShips },
    nodes,
  };
}

function estimateTargetAirPowerForArchetype(
  mapId: MapId,
  archetype: FleetArchetype,
  enemyCatalog: MapEnemyCompsCatalog,
  masterCatalog: MasterDataCatalog,
  constraints?: OptimizerConstraints,
): { asTarget: number; asPlusTarget: number; apTarget: number } {
  const mapDef = getMapRouting(mapId);
  const probeSpeed = archetype.requiresFastPlus ? 15 : archetype.requiresFast ? 10 : 10;
  const probeRouting = evaluateMapRoute(mapId, {
    ships: archetype.shipTypes.map((shipType, idx) => ({
      masterId: idx + 1,
      shipType,
      speed: probeSpeed,
      isFlagship: idx === 0,
      drums: idx === 0 ? (archetype.minDrums ?? 0) : 0,
      hasSurfaceRadar: (archetype.minSurfaceRadars ?? 0) > 0,
      hasRadar: (archetype.minSurfaceRadars ?? 0) > 0,
    })),
    losByCn: { 1: 120, 2: 120, 3: 120, 4: 120 },
    phase: constraints?.phase ?? archetype.phase,
  });

  const bestBossRoute = probeRouting.routes
    .filter((r) => r.reachedBoss)
    .sort((a, b) => b.probability - a.probability)[0];
  const nodeIds = bestBossRoute
    ? bestBossRoute.path
    : Object.keys(mapDef.nodes);

  return getRouteTargetAirPower(mapId, nodeIds, enemyCatalog, masterCatalog);
}

/**
 * End-to-end autonomous fleet optimizer for any Worlds 1-7 normal/EO map:
 * 1. Generates hybrid (curated + dynamic) archetypes playable with the player's roster.
 * 2. Selects best-in-slot ships + Stage 2 reserves (no duplicate base ships or excluded IDs).
 * 3. Solves unique equipment constraints (routing gear -> adaptive Air Power -> e33 LoS -> OASW/AACI -> damage).
 * 4. Runs the two-stage simulation tournament with bounded local mutations and Pareto ranking.
 */
export async function optimizeFleetForMap(
  params: OptimizeFleetForMapParams,
): Promise<ParetoOptimizationResult> {
  const {
    mapId,
    arsenal,
    masterCatalog,
    enemyCatalog,
    simRunner,
    constraints,
    budget,
    onProgress,
  } = params;

  onProgress?.({
    phase: 'generating',
    completedSteps: 0,
    totalSteps: 1,
    message: `Generating candidate compositions for ${mapId}...`,
  });

  const availableShips = filterAvailableShips(arsenal, masterCatalog, constraints);
  const archetypes = generateCandidateArchetypes(mapId, arsenal, masterCatalog, constraints);

  const initialCandidates: FleetCandidatePlan[] = [];
  const candidateMeta = new Map<
    string,
    {
      archetype: FleetArchetype;
      reserves: ReturnType<typeof selectShipsForArchetype> extends infer R
        ? R extends { reserves: infer Res }
          ? Res
          : never
        : never;
      airTargets: { asTarget: number; asPlusTarget: number; apTarget: number };
    }
  >();

  for (const archetype of archetypes) {
    const selection = selectShipsForArchetype(archetype, availableShips, masterCatalog, constraints);
    if (!selection || selection.selected.length === 0) continue;

    const airTargets = estimateTargetAirPowerForArchetype(
      mapId,
      archetype,
      enemyCatalog,
      masterCatalog,
      constraints,
    );

    const plan = solveFleetEquipment({
      mapId,
      archetype,
      ships: selection.selected,
      ownedEquipment: arsenal.equipment,
      catalog: masterCatalog,
      hqLevel: arsenal.hqLevel,
      targetAirPower: airTargets.asTarget,
      constraints,
    });

    initialCandidates.push(plan);
    candidateMeta.set(plan.id, {
      archetype,
      reserves: selection.reserves,
      airTargets,
    });
  }

  onProgress?.({
    phase: 'generating',
    completedSteps: 1,
    totalSteps: 1,
    message: `Generated ${initialCandidates.length} equipped candidate fleets for ${mapId}.`,
  });

  const generateCustomMutations = (candidate: FleetCandidatePlan): TournamentMutation[] => {
    const meta = candidateMeta.get(candidate.id);
    if (!meta) return [];

    const mutations: TournamentMutation[] = [];
    const baseShips = candidate.ships.map((s) => ({
      ownedShip: s.ownedShip,
      masterShip: s.masterShip,
      role: s.role,
    }));

    // 1. Reserve ship swap (try swapping the first matching reserve into its class slot)
    for (const reserve of meta.reserves.slice(0, 2)) {
      const slotIdx = baseShips.findIndex(
        (s) => s.masterShip.type === reserve.masterShip.type,
      );
      if (slotIdx >= 0) {
        const swapped = [...baseShips];
        swapped[slotIdx] = {
          ownedShip: reserve.ownedShip,
          masterShip: reserve.masterShip,
          role: swapped[slotIdx].role,
        };
        const mutatedPlan = solveFleetEquipment({
          mapId,
          archetype: meta.archetype,
          ships: swapped,
          ownedEquipment: arsenal.equipment,
          catalog: masterCatalog,
          hqLevel: arsenal.hqLevel,
          targetAirPower: meta.airTargets.asTarget,
          constraints,
        });
        mutations.push({
          kind: 'ship-swap',
          description: `Swap slot ${slotIdx + 1} -> ${reserve.masterShip.name}`,
          candidate: { ...mutatedPlan, id: `${candidate.id}#swap-${reserve.ownedShip.instanceId}` },
        });
      }
    }

    // 2. Fighter <-> Bomber tradeoff when carriers & enemy air power exist
    const hasCarrier = baseShips.some(
      (s) => s.masterShip.type === 'CV' || s.masterShip.type === 'CVL' || s.masterShip.type === 'CVB',
    );
    if (hasCarrier && meta.airTargets.asTarget > 0) {
      const relaxedTarget = Math.max(meta.airTargets.apTarget, Math.floor(meta.airTargets.asTarget * 0.75));
      if (relaxedTarget !== candidate.targetAirPower) {
        const bomberHeavy = solveFleetEquipment({
          mapId,
          archetype: meta.archetype,
          ships: baseShips,
          ownedEquipment: arsenal.equipment,
          catalog: masterCatalog,
          hqLevel: arsenal.hqLevel,
          targetAirPower: relaxedTarget,
          constraints,
        });
        mutations.push({
          kind: 'gear-swap',
          description: `Relax air target (${candidate.targetAirPower} -> ${relaxedTarget}) for extra bombers`,
          candidate: { ...bomberHeavy, id: `${candidate.id}#air-bomber` },
        });
      }
    }

    // 3. DA <-> Night-CI toggle on highest-luck DD/CL/CA
    const highLuckIdx = baseShips.findIndex(
      (s) =>
        (s.masterShip.type === 'DD' || s.masterShip.type === 'CL' || s.masterShip.type === 'CA') &&
        s.ownedShip.luck >= 35,
    );
    if (highLuckIdx >= 0) {
      const altRole: ShipRole = baseShips[highLuckIdx].role === 'night-ci' ? 'shelling' : 'night-ci';
      const toggled = baseShips.map((s, idx) =>
        idx === highLuckIdx ? { ...s, role: altRole } : s,
      );
      const toggledPlan = solveFleetEquipment({
        mapId,
        archetype: meta.archetype,
        ships: toggled,
        ownedEquipment: arsenal.equipment,
        catalog: masterCatalog,
        hqLevel: arsenal.hqLevel,
        targetAirPower: meta.airTargets.asTarget,
        constraints,
      });
      mutations.push({
        kind: 'gear-swap',
        description: `Switch ${baseShips[highLuckIdx].masterShip.name} to ${altRole}`,
        candidate: { ...toggledPlan, id: `${candidate.id}#role-${altRole}` },
      });
    }

    return mutations;
  };

  return runTwoStageTournament({
    mapId,
    initialCandidates,
    buildSortieConfig: (candidate, runs) =>
      buildSortieConfigForCandidate(candidate, enemyCatalog, runs, constraints),
    simRunner,
    generateCustomMutations,
    budget,
    onProgress,
  });
}

export * from './types';
export * from './shipScorer';
export * from './archetypes';
export * from './equipSolver';
export * from './ranker';
export * from './tournament';

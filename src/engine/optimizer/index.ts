import type { MapEnemyCompsCatalog } from '../../data/enemyComps';
import {
  buildSimNodesForRoute,
  getNodePeakAirPower,
  getRouteTargetAirPower,
} from '../../data/enemyComps';
import type { MasterDataCatalog } from '../../data/masterData';
import type { MapId, PlayerArsenal } from '../../types/domain';
import {
  applyQuestToArchetypes,
  getQuestPreset,
  selectShipsForQuestArchetype,
  validateFleetAgainstQuest,
} from '../quests/presets';
import type { SortieQuestPreset } from '../quests/presets';
import { evaluateMapRoute, getMapRouting } from '../routing';
import type { SimEquipInput, SimShipInput, SimSortieConfig } from '../simulator/types';
import { generateCandidateArchetypes } from './archetypes';
import { evaluateEquippedFleet, solveFleetEquipment } from './equipSolver';
import {
  assertNoDuplicateSortieAssets,
  buildSupportFleets,
  collectFleetUsedAssets,
  isLbasMap,
  planLbas,
} from './lbasAndSupport';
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

function choosePrimaryRouteNodes(candidate: FleetCandidatePlan): string[] {
  const mapDef = getMapRouting(candidate.mapId);
  const bossRoutes = candidate.routing.routes
    .filter((r) => r.reachedBoss)
    .sort((a, b) => b.probability - a.probability);
  const chosenRoute =
    bossRoutes[0] ??
    [...candidate.routing.routes].sort((a, b) => b.probability - a.probability)[0];

  return chosenRoute ? [...chosenRoute.path] : [mapDef.startNode, ...mapDef.bossNodes];
}

/**
 * Converts a FleetCandidatePlan into a kancolle-replay SimSortieConfig
 * using the highest-probability boss route (or highest-probability route overall),
 * wiring LBAS squadrons (`config.lbas` + `node.lbas`) and support expeditions when present.
 */
export function buildSortieConfigForCandidate(
  candidate: FleetCandidatePlan,
  enemyCatalog: MapEnemyCompsCatalog,
  runs: number,
  constraints?: OptimizerConstraints,
): SimSortieConfig {
  const mapDef = getMapRouting(candidate.mapId);
  const routeNodes = choosePrimaryRouteNodes(candidate);
  const nodes = buildSimNodesForRoute(
    candidate.mapId,
    routeNodes,
    mapDef,
    enemyCatalog,
    candidate.nodeFormations,
  );

  if (candidate.lbasPlan && candidate.lbasPlan.lbas.length > 0) {
    for (const node of nodes) {
      const nodeId = node.label?.split(' ')[0];
      if (!nodeId) continue;
      const assignments = candidate.lbasPlan.nodeAssignments[nodeId];
      if (assignments && assignments.length > 0) {
        node.lbas = [...assignments];
      }
    }
  }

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

  const config: SimSortieConfig = {
    runs,
    fleetF: { ships: simShips },
    nodes,
  };

  if (candidate.lbasPlan && candidate.lbasPlan.lbas.length > 0) {
    config.lbas = [...candidate.lbasPlan.lbas];
  }
  if (candidate.supportPlans?.fleetSupportN) {
    config.fleetSupportN = candidate.supportPlans.fleetSupportN.fleet;
  }
  if (candidate.supportPlans?.fleetSupportB) {
    config.fleetSupportB = candidate.supportPlans.fleetSupportB.fleet;
  }

  return config;
}

function attachSortieSupportAndMeta(
  plan: FleetCandidatePlan,
  mapId: MapId,
  arsenal: PlayerArsenal,
  masterCatalog: MasterDataCatalog,
  enemyCatalog: MapEnemyCompsCatalog,
  constraints: OptimizerConstraints | undefined,
  activeQuest: SortieQuestPreset | undefined,
): FleetCandidatePlan {
  const { usedShipInstanceIds, usedBaseRootIds, usedEquipmentIds } = collectFleetUsedAssets(
    plan.ships,
    masterCatalog,
  );

  let lbasPlan = null;
  if (isLbasMap(mapId) && constraints?.enableLbas !== false) {
    const routeNodes = choosePrimaryRouteNodes(plan);
    const enemyAirByNode: Record<string, number> = {};
    for (const nodeId of routeNodes) {
      enemyAirByNode[nodeId] = getNodePeakAirPower(mapId, nodeId, enemyCatalog, masterCatalog);
    }
    lbasPlan = planLbas({
      mapId,
      routeNodes,
      ownedEquipment: arsenal.equipment,
      usedEquipmentIds,
      catalog: masterCatalog,
      enemyAirByNode,
    });
    if (lbasPlan) {
      for (const eqId of lbasPlan.usedEquipmentIds) {
        usedEquipmentIds.add(eqId);
      }
    }
  }

  let supportPlans = null;
  if (constraints?.enableNodeSupport || constraints?.enableBossSupport) {
    const morale = constraints?.moraleMode === 'sparkled' ? 85 : 49;
    supportPlans = buildSupportFleets({
      mapId,
      ownedShips: arsenal.ships,
      ownedEquipment: arsenal.equipment,
      usedShipInstanceIds,
      usedBaseRootIds,
      usedEquipmentIds,
      catalog: masterCatalog,
      includeNode: Boolean(constraints?.enableNodeSupport),
      includeBoss: Boolean(constraints?.enableBossSupport),
      excludedShipInstanceIds: constraints?.excludedShipInstanceIds,
      morale,
    });
  }

  let questCompliance = null;
  if (activeQuest) {
    const check = validateFleetAgainstQuest(
      plan.ships.map((s) => s.masterShip),
      activeQuest,
      masterCatalog,
      mapId,
    );
    questCompliance = {
      presetId: activeQuest.id,
      presetName: activeQuest.name,
      targetRank: activeQuest.targetRank,
      ok: check.ok,
      violations: check.violations,
    };
  }

  const enriched: FleetCandidatePlan = {
    ...plan,
    lbasPlan,
    supportPlans,
    questCompliance,
  };

  assertNoDuplicateSortieAssets(
    {
      ships: enriched.ships,
      lbasPlan: enriched.lbasPlan,
      supportPlans: enriched.supportPlans,
    },
    masterCatalog,
  );

  return enriched;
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
      drums: idx < (archetype.minDrums ?? 0) ? 1 : 0,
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
 * 1. Generates hybrid (curated + dynamic) archetypes playable with the player's roster,
 *    optionally filtered/synthesized for an active sortie quest preset.
 * 2. Selects best-in-slot ships + Stage 2 reserves (no duplicate base ships or excluded IDs).
 * 3. Solves unique equipment constraints (routing gear -> adaptive Air Power -> e33 LoS -> OASW/AACI -> damage).
 * 4. Plans LBAS squadrons (6-4/6-5/7-4/7-5) and optional Node/Boss support fleets from unused assets.
 * 5. Runs the two-stage simulation tournament with bounded local mutations and Pareto ranking.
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

  const activeQuest = constraints?.questPresetId
    ? getQuestPreset(constraints.questPresetId)
    : undefined;
  const keepEquipped = constraints?.equipmentMode === 'keep-equipped';
  const buildPlan = keepEquipped ? evaluateEquippedFleet : solveFleetEquipment;

  onProgress?.({
    phase: 'generating',
    completedSteps: 0,
    totalSteps: 1,
    message: activeQuest
      ? `Generating quest-compliant (${activeQuest.id}) candidates for ${mapId}...`
      : keepEquipped
        ? `Evaluating user-equipped candidates for ${mapId}...`
        : `Generating candidate compositions for ${mapId}...`,
  });

  const availableShips = filterAvailableShips(arsenal, masterCatalog, constraints);
  const baseArchetypes = generateCandidateArchetypes(mapId, arsenal, masterCatalog, constraints);
  const archetypes = activeQuest
    ? applyQuestToArchetypes(baseArchetypes, activeQuest, mapId, masterCatalog)
    : baseArchetypes;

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
    const selection = activeQuest
      ? selectShipsForQuestArchetype(archetype, availableShips, masterCatalog, activeQuest, constraints)
      : selectShipsForArchetype(archetype, availableShips, masterCatalog, constraints);
    if (!selection || selection.selected.length === 0) continue;

    const airTargets = estimateTargetAirPowerForArchetype(
      mapId,
      archetype,
      enemyCatalog,
      masterCatalog,
      constraints,
    );

    const solvedPlan = buildPlan({
      mapId,
      archetype,
      ships: selection.selected,
      ownedEquipment: arsenal.equipment,
      catalog: masterCatalog,
      hqLevel: arsenal.hqLevel,
      targetAirPower: airTargets.asTarget,
      constraints,
    });

    const plan = attachSortieSupportAndMeta(
      solvedPlan,
      mapId,
      arsenal,
      masterCatalog,
      enemyCatalog,
      constraints,
      activeQuest,
    );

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
    message: `Generated ${initialCandidates.length} ${keepEquipped ? 'user-equipped' : 'equipped'} candidate fleets for ${mapId}.`,
  });

  const isQuestValid = (candidate: FleetCandidatePlan): boolean => {
    if (!activeQuest) return true;
    return validateFleetAgainstQuest(
      candidate.ships.map((s) => s.masterShip),
      activeQuest,
      masterCatalog,
      mapId,
    ).ok;
  };

  const generateCustomMutations = (candidate: FleetCandidatePlan): TournamentMutation[] => {
    const meta = candidateMeta.get(candidate.id);
    if (!meta) return [];

    const mutations: TournamentMutation[] = [];
    const baseShips = candidate.ships.map((s) => ({
      ownedShip: s.ownedShip,
      masterShip: s.masterShip,
      role: s.role,
    }));

    const finalizeMutation = (plan: FleetCandidatePlan, idSuffix: string): FleetCandidatePlan =>
      attachSortieSupportAndMeta(
        { ...plan, id: `${candidate.id}#${idSuffix}` },
        mapId,
        arsenal,
        masterCatalog,
        enemyCatalog,
        constraints,
        activeQuest,
      );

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
        if (
          activeQuest &&
          !validateFleetAgainstQuest(
            swapped.map((s) => s.masterShip),
            activeQuest,
            masterCatalog,
            mapId,
          ).ok
        ) {
          continue;
        }
        const mutatedPlan = buildPlan({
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
          candidate: finalizeMutation(mutatedPlan, `swap-${reserve.ownedShip.instanceId}`),
        });
      }
    }

    if (keepEquipped) {
      return mutations;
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
          candidate: finalizeMutation(bomberHeavy, 'air-bomber'),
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
        candidate: finalizeMutation(toggledPlan, `role-${altRole}`),
      });
    }

    // 4. Hybrid-OASW toggle on pre-boss sub-node maps (not sub-boss maps)
    const mapDef = getMapRouting(mapId);
    const activePhase = constraints?.phase ?? meta.archetype.phase;
    const isSubBoss = mapId === '1-5' || mapId === '7-1' || (mapId === '7-2' && activePhase === 1);
    const hasSubNode = Object.values(mapDef.nodes).some((n) => n.kind === 'sub');
    if (hasSubNode && !isSubBoss) {
      const aswIdx = baseShips.findIndex(
        (s) =>
          (s.masterShip.type === 'DD' || s.masterShip.type === 'CL') &&
          (s.role === 'shelling' || s.role === 'oasw') &&
          (s.masterShip.alwaysOASW === true || s.masterShip.asw + s.ownedShip.aswMod >= 75),
      );
      if (aswIdx >= 0) {
        const altRole: ShipRole = baseShips[aswIdx].role === 'oasw' ? 'shelling' : 'oasw';
        const toggled = baseShips.map((s, idx) =>
          idx === aswIdx ? { ...s, role: altRole } : s,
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
          description: `Toggle hybrid ASW on ${baseShips[aswIdx].masterShip.name} -> ${altRole}`,
          candidate: finalizeMutation(toggledPlan, `asw-${altRole}`),
        });
      }
    }

    // 5. AACI toggle on air-threat maps for Akizuki/Fletcher/Atlanta/Maya K2
    const hasAirThreat =
      meta.airTargets.asTarget > 0 ||
      Object.values(mapDef.nodes).some((n) => n.kind === 'air-raid' || n.kind === 'air-battle');
    if (hasAirThreat) {
      const aaciIdx = baseShips.findIndex((s) => {
        const sc = s.masterShip.sclass;
        const isSpec = sc === 54 || sc === 91 || sc === 99 || s.masterShip.id === 428;
        return isSpec && (s.role === 'aaci' || s.role === 'shelling');
      });
      if (aaciIdx >= 0) {
        const altRole: ShipRole = baseShips[aaciIdx].role === 'aaci' ? 'shelling' : 'aaci';
        const toggled = baseShips.map((s, idx) =>
          idx === aaciIdx ? { ...s, role: altRole } : s,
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
          description: `Toggle AACI on ${baseShips[aaciIdx].masterShip.name} -> ${altRole}`,
          candidate: finalizeMutation(toggledPlan, `aaci-${altRole}`),
        });
      }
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
    validateCandidate: activeQuest ? isQuestValid : undefined,
    budget,
    onProgress,
  });
}

export * from './types';
export * from './shipScorer';
export * from './archetypes';
export * from './equipSolver';
export * from './equipmentOwnership';
export * from './ranker';
export * from './tournament';
export * from './lbasAndSupport';

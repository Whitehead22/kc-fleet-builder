import type { MapEnemyCompsCatalog } from '../../data/enemyComps';
import {
  buildSimNodesForRoute,
  getNodePeakAirPower,
  getRouteTargetAirPower,
} from '../../data/enemyComps';
import { getMapMetaProfile } from '../../data/kcnavMeta';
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
import {
  createSpecialTouchVariantPlan,
  evaluateEquippedFleet,
  solveFleetEquipment,
} from './equipSolver';
import {
  assertNoDuplicateSortieAssets,
  buildSupportFleets,
  collectFleetUsedAssets,
  isLbasMap,
  planLbas,
} from './lbasAndSupport';
import {
  filterAvailableShips,
  getBaseShipRootId,
  resolveIncludedShips,
  selectShipsForArchetype,
} from './shipScorer';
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

function planSignature(candidate: FleetCandidatePlan): string {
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

function findLastMatchingSlotIndex(
  ships: readonly {
    readonly ownedShip: { readonly instanceId: number };
    readonly masterShip: { readonly type: string };
  }[],
  shipType: string,
  lockedInstanceIds?: ReadonlySet<number>,
): number {
  for (let i = ships.length - 1; i >= 0; i -= 1) {
    const entry = ships[i]!;
    if (entry.masterShip.type !== shipType) continue;
    if (lockedInstanceIds?.has(entry.ownedShip.instanceId)) continue;
    return i;
  }
  return -1;
}

function isAaciSpecialist(masterShip: { readonly sclass: number | null; readonly id: number }): boolean {
  const sc = masterShip.sclass;
  return sc === 54 || sc === 91 || sc === 99 || masterShip.id === 428;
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
 * 4. Expands Stage 1 candidates in 3 waves: base plans, Special Attack Touch variants,
 *    and round-robin tactical variants (air tradeoff, reserve swaps, role toggles).
 * 5. Plans LBAS squadrons (6-4/6-5/7-4/7-5) and optional Node/Boss support fleets from unused assets.
 * 6. Runs the two-stage simulation tournament with 2-round hill-climbing and Pareto ranking.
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
  const stage1Target = Math.max(1, Math.floor(budget?.stage1Candidates ?? 24));
  const mapDef = getMapRouting(mapId);
  const mapMeta = getMapMetaProfile(mapId);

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
  const baseArchetypes = generateCandidateArchetypes(
    mapId,
    arsenal,
    masterCatalog,
    constraints,
    Math.max(12, stage1Target),
  );
  const archetypes = activeQuest
    ? applyQuestToArchetypes(baseArchetypes, activeQuest, mapId, masterCatalog)
    : baseArchetypes;

  type SelectionResult = NonNullable<ReturnType<typeof selectShipsForArchetype>>;
  type AirTargets = { asTarget: number; asPlusTarget: number; apTarget: number };
  type CandidateMetaEntry = {
    archetype: FleetArchetype;
    reserves: SelectionResult['reserves'];
    airTargets: AirTargets;
  };
  type PlayableEntry = {
    archetype: FleetArchetype;
    selection: SelectionResult;
    airTargets: AirTargets;
    basePlan: FleetCandidatePlan;
    meta: CandidateMetaEntry;
  };

  const initialCandidates: FleetCandidatePlan[] = [];
  const seenInitialSigs = new Set<string>();
  const candidateMeta = new Map<string, CandidateMetaEntry>();
  const playableEntries: PlayableEntry[] = [];

  const includedPool = resolveIncludedShips(availableShips, masterCatalog, constraints);
  const includedInstanceSet = new Set<number>(
    includedPool.map((entry) => entry.ownedShip.instanceId),
  );

  const isQuestValid = (candidate: FleetCandidatePlan): boolean => {
    if (!activeQuest) return true;
    return validateFleetAgainstQuest(
      candidate.ships.map((s) => s.masterShip),
      activeQuest,
      masterCatalog,
      mapId,
    ).ok;
  };

  const isIncludeValid = (candidate: FleetCandidatePlan): boolean => {
    if (includedInstanceSet.size === 0) return true;
    if (includedInstanceSet.size <= candidate.ships.length) {
      const fleetIds = new Set(candidate.ships.map((s) => s.ownedShip.instanceId));
      for (const reqId of includedInstanceSet) {
        if (!fleetIds.has(reqId)) return false;
      }
      return true;
    }
    return candidate.ships.every((s) => includedInstanceSet.has(s.ownedShip.instanceId));
  };

  const isCandidateValid = (candidate: FleetCandidatePlan): boolean =>
    isQuestValid(candidate) && isIncludeValid(candidate);

  const registerCandidate = (plan: FleetCandidatePlan, meta: CandidateMetaEntry): boolean => {
    if (initialCandidates.length >= stage1Target) return false;
    if (!isCandidateValid(plan)) return false;
    const sig = planSignature(plan);
    if (seenInitialSigs.has(sig)) return false;
    seenInitialSigs.add(sig);
    initialCandidates.push(plan);
    candidateMeta.set(plan.id, meta);
    return true;
  };

  const enrichPlan = (plan: FleetCandidatePlan, idSuffix?: string): FleetCandidatePlan =>
    attachSortieSupportAndMeta(
      idSuffix ? { ...plan, id: `${plan.id}#${idSuffix}` } : plan,
      mapId,
      arsenal,
      masterCatalog,
      enemyCatalog,
      constraints,
      activeQuest,
    );

  // Wave 1: Base plan for every playable archetype (up to stage1Target)
  for (const archetype of archetypes) {
    if (initialCandidates.length >= stage1Target) break;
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

    const basePlan = enrichPlan(solvedPlan);
    const meta: CandidateMetaEntry = {
      archetype,
      reserves: selection.reserves,
      airTargets,
    };

    registerCandidate(basePlan, meta);
    playableEntries.push({
      archetype,
      selection,
      airTargets,
      basePlan,
      meta,
    });
  }

  // Wave 2: Special Attack Touch variants (prioritize BB fleets on maps flagged as Special Touch)
  if (initialCandidates.length < stage1Target) {
    const touchEntries = mapMeta?.useCaseFlags.specialTouch
      ? [...playableEntries].sort((a, b) => {
          const aHasBb = a.selection.selected.some(
            (s) =>
              s.masterShip.type === 'BB' ||
              s.masterShip.type === 'FBB' ||
              s.masterShip.type === 'BBV',
          );
          const bHasBb = b.selection.selected.some(
            (s) =>
              s.masterShip.type === 'BB' ||
              s.masterShip.type === 'FBB' ||
              s.masterShip.type === 'BBV',
          );
          return Number(bHasBb) - Number(aHasBb);
        })
      : playableEntries;
    for (const entry of touchEntries) {
      if (initialCandidates.length >= stage1Target) break;
      const touchPlan = createSpecialTouchVariantPlan(entry.basePlan, mapId, {
        catalog: masterCatalog,
        phase: constraints?.phase ?? entry.archetype.phase,
      });
      if (!touchPlan) continue;
      const enrichedTouch = enrichPlan(touchPlan);
      registerCandidate(enrichedTouch, entry.meta);
    }
  }

  // Wave 3: Round-robin tactical diversity expansion (skipped in keep-equipped mode)
  const hasSubNode = Object.values(mapDef.nodes).some((n) => n.kind === 'sub');
  const mapHasAirNodes = Object.values(mapDef.nodes).some(
    (n) => n.kind === 'air-raid' || n.kind === 'air-battle',
  );

  const trySwapReserveVariant = (
    entry: PlayableEntry,
    reserveIndex: number,
    allowFlagshipSlot: boolean,
    idTag: string,
  ): FleetCandidatePlan | null => {
    const reserve = entry.selection.reserves[reserveIndex];
    if (!reserve) return null;
    const baseShips = entry.selection.selected;
    const isMustInclude =
      includedInstanceSet.size > 0 && includedInstanceSet.size <= baseShips.length;
    const isRosterPool = includedInstanceSet.size > baseShips.length;
    if (isRosterPool && !includedInstanceSet.has(reserve.ownedShip.instanceId)) {
      return null;
    }
    const lockedIds = isMustInclude ? includedInstanceSet : undefined;
    const reserveRootId = getBaseShipRootId(reserve.masterShip.id, masterCatalog);
    const lastIdx = findLastMatchingSlotIndex(baseShips, reserve.masterShip.type, lockedIds);
    const targetIdx =
      lastIdx >= 0
        ? lastIdx
        : allowFlagshipSlot &&
            baseShips[0]?.masterShip.type === reserve.masterShip.type &&
            !lockedIds?.has(baseShips[0]!.ownedShip.instanceId)
          ? 0
          : -1;
    if (targetIdx < 0) return null;

    const alreadyPresent = baseShips.some(
      (s, idx) =>
        idx !== targetIdx &&
        (s.ownedShip.instanceId === reserve.ownedShip.instanceId ||
          getBaseShipRootId(s.masterShip.id, masterCatalog) === reserveRootId),
    );
    if (alreadyPresent) return null;

    const swapped = [...baseShips];
    swapped[targetIdx] = {
      ownedShip: reserve.ownedShip,
      masterShip: reserve.masterShip,
      role: swapped[targetIdx]!.role,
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
      return null;
    }

    const plan = solveFleetEquipment({
      mapId,
      archetype: entry.archetype,
      ships: swapped,
      ownedEquipment: arsenal.equipment,
      catalog: masterCatalog,
      hqLevel: arsenal.hqLevel,
      targetAirPower: entry.airTargets.asTarget,
      constraints,
    });
    return enrichPlan({ ...plan, id: `${entry.basePlan.id}#${idTag}-${reserve.ownedShip.instanceId}` });
  };

  if (!keepEquipped && initialCandidates.length < stage1Target && playableEntries.length > 0) {
    for (let round = 0; round <= 4 && initialCandidates.length < stage1Target; round += 1) {
      let madeProgress = false;
      for (const entry of playableEntries) {
        if (initialCandidates.length >= stage1Target) break;
        const baseShips = entry.selection.selected;
        const hasCarrier = baseShips.some(
          (s) =>
            s.masterShip.type === 'CV' ||
            s.masterShip.type === 'CVL' ||
            s.masterShip.type === 'CVB',
        );
        let variant: FleetCandidatePlan | null = null;

        if (round === 0) {
          // Bomber-heavy AP-relaxed air variant on carrier fleets
          if (hasCarrier && entry.airTargets.asTarget > 0) {
            const relaxedTarget = Math.max(
              entry.airTargets.apTarget,
              Math.floor(entry.airTargets.asTarget * 0.78),
            );
            if (relaxedTarget !== entry.basePlan.targetAirPower) {
              const solved = solveFleetEquipment({
                mapId,
                archetype: entry.archetype,
                ships: baseShips,
                ownedEquipment: arsenal.equipment,
                catalog: masterCatalog,
                hqLevel: arsenal.hqLevel,
                targetAirPower: relaxedTarget,
                constraints,
              });
              variant = enrichPlan({ ...solved, id: `${entry.basePlan.id}#init-air-bomber` });
            }
          }
        } else if (round === 1) {
          // Reserve ship swap #1 into last matching-class slot
          variant = trySwapReserveVariant(entry, 0, false, 'init-swap1');
        } else if (round === 2) {
          // Tactical role toggle: AACI on air-threat -> hybrid OASW on sub-node -> night-CI on high-luck
          const activePhase = constraints?.phase ?? entry.archetype.phase;
          const isSubBoss =
            mapId === '1-5' || mapId === '7-1' || (mapId === '7-2' && activePhase === 1);
          const hasAirThreat = entry.airTargets.asTarget > 0 || mapHasAirNodes;

          let toggleIdx = -1;
          let altRole: ShipRole | null = null;
          let tag = 'role';

          if (hasAirThreat) {
            toggleIdx = baseShips.findIndex(
              (s) => isAaciSpecialist(s.masterShip) && (s.role === 'aaci' || s.role === 'shelling'),
            );
            if (toggleIdx >= 0) {
              altRole = baseShips[toggleIdx]!.role === 'aaci' ? 'shelling' : 'aaci';
              tag = `init-aaci-${altRole}`;
            }
          }
          if (toggleIdx < 0 && hasSubNode && !isSubBoss) {
            toggleIdx = baseShips.findIndex(
              (s) =>
                (s.masterShip.type === 'DD' || s.masterShip.type === 'CL') &&
                (s.role === 'shelling' || s.role === 'oasw') &&
                (s.masterShip.alwaysOASW === true || s.masterShip.asw + s.ownedShip.aswMod >= 75),
            );
            if (toggleIdx >= 0) {
              altRole = baseShips[toggleIdx]!.role === 'oasw' ? 'shelling' : 'oasw';
              tag = `init-asw-${altRole}`;
            }
          }
          if (toggleIdx < 0) {
            toggleIdx = baseShips.findIndex(
              (s) =>
                (s.masterShip.type === 'DD' ||
                  s.masterShip.type === 'CL' ||
                  s.masterShip.type === 'CA') &&
                s.ownedShip.luck >= 35,
            );
            if (toggleIdx >= 0) {
              altRole = baseShips[toggleIdx]!.role === 'night-ci' ? 'shelling' : 'night-ci';
              tag = `init-role-${altRole}`;
            }
          }

          if (toggleIdx >= 0 && altRole) {
            const toggled = baseShips.map((s, idx) =>
              idx === toggleIdx ? { ...s, role: altRole } : s,
            );
            const solved = solveFleetEquipment({
              mapId,
              archetype: entry.archetype,
              ships: toggled,
              ownedEquipment: arsenal.equipment,
              catalog: masterCatalog,
              hqLevel: arsenal.hqLevel,
              targetAirPower: entry.airTargets.asTarget,
              constraints,
            });
            variant = enrichPlan({ ...solved, id: `${entry.basePlan.id}#${tag}` });
          }
        } else if (round === 3) {
          // Reserve ship swap #2 into last matching-class slot (or flagship if distinct)
          variant = trySwapReserveVariant(entry, 1, true, 'init-swap2');
        } else if (round === 4) {
          // Fighter-heavy AS+ air variant on carrier fleets
          if (hasCarrier && entry.airTargets.asPlusTarget > entry.airTargets.asTarget) {
            const solved = solveFleetEquipment({
              mapId,
              archetype: entry.archetype,
              ships: baseShips,
              ownedEquipment: arsenal.equipment,
              catalog: masterCatalog,
              hqLevel: arsenal.hqLevel,
              targetAirPower: entry.airTargets.asPlusTarget,
              constraints,
            });
            variant = enrichPlan({ ...solved, id: `${entry.basePlan.id}#init-air-plus` });
          }
        }

        if (variant && registerCandidate(variant, entry.meta)) {
          madeProgress = true;
        }
      }
      if (!madeProgress && round >= 4) break;
    }
  }

  onProgress?.({
    phase: 'generating',
    completedSteps: 1,
    totalSteps: 1,
    message: `Generated ${initialCandidates.length} ${keepEquipped ? 'user-equipped' : 'equipped'} candidate fleets for ${mapId}.`,
  });

  const generateCustomMutations = (candidate: FleetCandidatePlan): TournamentMutation[] => {
    const meta =
      candidateMeta.get(candidate.id) ?? candidateMeta.get(candidate.id.split('#')[0]!);
    if (!meta) return [];

    const mutations: TournamentMutation[] = [];
    const baseShips = candidate.ships.map((s) => ({
      ownedShip: s.ownedShip,
      masterShip: s.masterShip,
      role: s.role,
    }));

    const currentInstIds = new Set(baseShips.map((s) => s.ownedShip.instanceId));
    const currentRootIds = new Set(
      baseShips.map((s) => getBaseShipRootId(s.masterShip.id, masterCatalog)),
    );

    const finalizeMutation = (plan: FleetCandidatePlan, idSuffix: string): FleetCandidatePlan => {
      const enriched = attachSortieSupportAndMeta(
        { ...plan, id: `${candidate.id}#${idSuffix}` },
        mapId,
        arsenal,
        masterCatalog,
        enemyCatalog,
        constraints,
        activeQuest,
      );
      candidateMeta.set(enriched.id, meta);
      return enriched;
    };

    // 1. Up to 6 reserve ship swaps (last/weakest unlocked slot of matching class; slot 0 option for first 2)
    const isMustInclude =
      includedInstanceSet.size > 0 && includedInstanceSet.size <= baseShips.length;
    const isRosterPool = includedInstanceSet.size > baseShips.length;
    const lockedIds = isMustInclude ? includedInstanceSet : undefined;
    const reservesToTry = meta.reserves.slice(0, 6);
    for (let rIdx = 0; rIdx < reservesToTry.length; rIdx += 1) {
      const reserve = reservesToTry[rIdx]!;
      if (isRosterPool && !includedInstanceSet.has(reserve.ownedShip.instanceId)) {
        continue;
      }
      const reserveRootId = getBaseShipRootId(reserve.masterShip.id, masterCatalog);
      if (
        currentInstIds.has(reserve.ownedShip.instanceId) ||
        currentRootIds.has(reserveRootId)
      ) {
        continue;
      }

      const lastSlotIdx = findLastMatchingSlotIndex(baseShips, reserve.masterShip.type, lockedIds);
      if (lastSlotIdx < 0) continue;

      const targetSlots = [lastSlotIdx];
      if (
        rIdx < 2 &&
        lastSlotIdx !== 0 &&
        baseShips[0]?.masterShip.type === reserve.masterShip.type &&
        !lockedIds?.has(baseShips[0]!.ownedShip.instanceId)
      ) {
        targetSlots.push(0);
      }

      for (const slotIdx of targetSlots) {
        const swapped = [...baseShips];
        swapped[slotIdx] = {
          ownedShip: reserve.ownedShip,
          masterShip: reserve.masterShip,
          role: swapped[slotIdx]!.role,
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
          candidate: finalizeMutation(
            mutatedPlan,
            slotIdx === 0 ? `swap0-${reserve.ownedShip.instanceId}` : `swap-${reserve.ownedShip.instanceId}`,
          ),
        });
      }
    }

    // 2. Special Attack Touch variant mutation (reorder flagship/partners + boss formation)
    const touchVariant = createSpecialTouchVariantPlan(candidate, mapId, {
      catalog: masterCatalog,
      phase: constraints?.phase ?? meta.archetype.phase,
    });
    if (touchVariant && isQuestValid(touchVariant)) {
      const enrichedTouch = attachSortieSupportAndMeta(
        touchVariant,
        mapId,
        arsenal,
        masterCatalog,
        enemyCatalog,
        constraints,
        activeQuest,
      );
      candidateMeta.set(enrichedTouch.id, meta);
      mutations.push({
        kind: 'ship-order',
        description: `Enable Special Attack Touch order & formation`,
        candidate: enrichedTouch,
      });
    }

    if (keepEquipped) {
      return mutations;
    }

    // 3. Fighter <-> Bomber tradeoffs (both AP-relaxed bomber-heavy and AS+ fighter-heavy)
    const hasCarrier = baseShips.some(
      (s) => s.masterShip.type === 'CV' || s.masterShip.type === 'CVL' || s.masterShip.type === 'CVB',
    );
    if (hasCarrier && meta.airTargets.asTarget > 0) {
      const relaxedTarget = Math.max(
        meta.airTargets.apTarget,
        Math.floor(meta.airTargets.asTarget * 0.75),
      );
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

      if (
        meta.airTargets.asPlusTarget > meta.airTargets.asTarget &&
        meta.airTargets.asPlusTarget !== candidate.targetAirPower
      ) {
        const fighterHeavy = solveFleetEquipment({
          mapId,
          archetype: meta.archetype,
          ships: baseShips,
          ownedEquipment: arsenal.equipment,
          catalog: masterCatalog,
          hqLevel: arsenal.hqLevel,
          targetAirPower: meta.airTargets.asPlusTarget,
          constraints,
        });
        mutations.push({
          kind: 'gear-swap',
          description: `Raise air target (${candidate.targetAirPower} -> ${meta.airTargets.asPlusTarget}) for AS+ buffer`,
          candidate: finalizeMutation(fighterHeavy, 'air-plus'),
        });
      }
    }

    // 4. Up to 2 DA <-> Night-CI toggles on highest-luck DD/CL/CA
    const highLuckCandidates = baseShips
      .map((s, idx) => ({ s, idx }))
      .filter(
        ({ s }) =>
          (s.masterShip.type === 'DD' || s.masterShip.type === 'CL' || s.masterShip.type === 'CA') &&
          s.ownedShip.luck >= 35,
      )
      .sort((a, b) => b.s.ownedShip.luck - a.s.ownedShip.luck)
      .slice(0, 2);

    for (const { s, idx } of highLuckCandidates) {
      const altRole: ShipRole = s.role === 'night-ci' ? 'shelling' : 'night-ci';
      const toggled = baseShips.map((ship, i) => (i === idx ? { ...ship, role: altRole } : ship));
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
        description: `Switch ${s.masterShip.name} to ${altRole}`,
        candidate: finalizeMutation(toggledPlan, `role${idx}-${altRole}`),
      });
    }

    // 5. Up to 2 hybrid-OASW toggles on pre-boss sub-node maps (not sub-boss maps)
    const activePhase = constraints?.phase ?? meta.archetype.phase;
    const isSubBoss = mapId === '1-5' || mapId === '7-1' || (mapId === '7-2' && activePhase === 1);
    if (hasSubNode && !isSubBoss) {
      const aswIndices = baseShips
        .map((s, idx) => ({ s, idx }))
        .filter(
          ({ s }) =>
            (s.masterShip.type === 'DD' || s.masterShip.type === 'CL') &&
            (s.role === 'shelling' || s.role === 'oasw') &&
            (s.masterShip.alwaysOASW === true || s.masterShip.asw + s.ownedShip.aswMod >= 75),
        )
        .slice(0, 2);

      for (const { s, idx } of aswIndices) {
        const altRole: ShipRole = s.role === 'oasw' ? 'shelling' : 'oasw';
        const toggled = baseShips.map((ship, i) => (i === idx ? { ...ship, role: altRole } : ship));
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
          description: `Toggle hybrid ASW on ${s.masterShip.name} -> ${altRole}`,
          candidate: finalizeMutation(toggledPlan, `asw${idx}-${altRole}`),
        });
      }
    }

    // 6. AACI specialist toggle on air-threat maps for Akizuki/Fletcher/Atlanta/Maya K2
    const hasAirThreat = meta.airTargets.asTarget > 0 || mapHasAirNodes;
    if (hasAirThreat) {
      const aaciIdx = baseShips.findIndex(
        (s) => isAaciSpecialist(s.masterShip) && (s.role === 'aaci' || s.role === 'shelling'),
      );
      if (aaciIdx >= 0) {
        const altRole: ShipRole = baseShips[aaciIdx]!.role === 'aaci' ? 'shelling' : 'aaci';
        const toggled = baseShips.map((ship, i) =>
          i === aaciIdx ? { ...ship, role: altRole } : ship,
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
          description: `Toggle AACI on ${baseShips[aaciIdx]!.masterShip.name} -> ${altRole}`,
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
    validateCandidate:
      activeQuest || includedInstanceSet.size > 0 ? isCandidateValid : undefined,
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

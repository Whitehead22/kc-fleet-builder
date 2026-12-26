import { getMapShipMetaBonus } from '../../data/kcnavMeta';
import type { MasterDataCatalog, MasterShip } from '../../data/masterData';
import type { MapId, OwnedShip, PlayerArsenal } from '../../types/domain';
import { interpolateShipStat } from '../calculators';
import type { FleetArchetype, OptimizerConstraints, ShipRole } from './types';

export interface AvailableShip {
  readonly ownedShip: OwnedShip;
  readonly masterShip: MasterShip;
}

export interface SelectedShipSlot {
  readonly ownedShip: OwnedShip;
  readonly masterShip: MasterShip;
  readonly role: ShipRole;
}

export interface ArchetypeShipSelection {
  readonly selected: SelectedShipSlot[];
  readonly reserves: SelectedShipSlot[];
}

const AKIZUKI_CLASS_ID = 54;
const FLETCHER_CLASS_ID = 91;
const ATLANTA_CLASS_ID = 99;
const MAYA_KAI_NI_ID = 428;
const ATLANTA_IDS = new Set<number>([597, 696]);
const MIDGET_SUB_BONUS_IDS = new Set<number>([
  200, 488, 750, 623, 657, 668, 751, 506, 507, 753, 581, 690, 586, 348, 106, 107,
]);

const RESERVES_PER_GROUP = 5;

/**
 * Walks the `prevId` remodel chain (with cycle protection) to find the
 * canonical base ship root ID. Two remodels of the same ship (e.g. Yuudachi
 * and Yuudachi Kai Ni, or convertible remodels) resolve to the same root ID
 * so they are never placed together in the same fleet.
 */
export function getBaseShipRootId(
  masterId: number,
  catalog: MasterDataCatalog,
): number {
  const visited = new Set<number>();
  let currentId = masterId;

  while (true) {
    visited.add(currentId);
    const ship = catalog.shipsById.get(currentId);
    if (!ship || ship.prevId === null) {
      return currentId;
    }

    const prevId = ship.prevId;
    if (visited.has(prevId)) {
      // Cycle detected (e.g. convertible remodel loop): return canonical minimum ID in cycle.
      let minId = prevId;
      for (const id of visited) {
        if (id < minId) {
          minId = id;
        }
      }
      return minId;
    }

    currentId = prevId;
  }
}

/**
 * Filters a player's arsenal to eligible non-abyssal ships present in the
 * master catalog and not excluded by optimizer constraints.
 */
export function filterAvailableShips(
  arsenal: PlayerArsenal,
  catalog: MasterDataCatalog,
  constraints?: OptimizerConstraints,
): AvailableShip[] {
  const excludedIds = new Set<number>(constraints?.excludedShipInstanceIds ?? []);
  const available: AvailableShip[] = [];

  for (const ownedShip of arsenal.ships) {
    if (excludedIds.has(ownedShip.instanceId)) {
      continue;
    }
    const masterShip = catalog.shipsById.get(ownedShip.masterId);
    if (!masterShip || masterShip.isAbyssal) {
      continue;
    }
    available.push({ ownedShip, masterShip });
  }

  return available;
}

/**
 * Scores a ship for a specific tactical role using level-scaled stats,
 * aircraft slots, luck, Reinforcement Expansion unlock, OASW flags, and speed.
 */
export function scoreShipForRole(
  owned: OwnedShip,
  master: MasterShip,
  role: ShipRole,
  mapId?: MapId,
): number {
  const base = scoreShipForRoleBase(owned, master, role);
  return mapId ? base + getMapShipMetaBonus(mapId, master.id) : base;
}

function scoreShipForRoleBase(
  owned: OwnedShip,
  master: MasterShip,
  role: ShipRole,
): number {
  const level = Math.max(1, owned.level);
  const ev = interpolateShipStat(master.evBase, master.ev, level);
  const asw = interpolateShipStat(master.aswBase, master.asw, level) + owned.aswMod;
  const los = interpolateShipStat(master.losBase, master.los, level);
  const hp = Math.min(master.hpMax, master.hp + owned.hpMod);
  const luck = Math.max(owned.luck, master.luck);
  const totalPlanes = master.slots.reduce((sum, count) => sum + Math.max(0, count), 0);
  const maxSlot = master.slots.reduce((max, count) => Math.max(max, count), 0);
  const exBonus = owned.hasExSlot ? 1 : 0;
  const fastBonus = master.speed >= 10 ? 1 : 0;
  const midgetSubBonus = MIDGET_SUB_BONUS_IDS.has(master.id) ? 1 : 0;

  switch (role) {
    case 'shelling':
      return (
        master.fp * 3.0 +
        hp * 0.4 +
        master.ar * 0.5 +
        ev * 0.3 +
        master.range * 8 +
        master.slotCount * 12 +
        midgetSubBonus * 28 +
        exBonus * 10 +
        fastBonus * 5 +
        level * 0.5
      );

    case 'carrier':
      return (
        totalPlanes * 2.2 +
        maxSlot * 1.5 +
        master.fp * 1.8 +
        master.slotCount * 18 +
        (master.type === 'CVB' ? 25 : 0) +
        exBonus * 10 +
        fastBonus * 8 +
        level * 0.5
      );

    case 'oasw':
      return (
        asw * 3.5 +
        (master.alwaysOASW ? 180 : 0) +
        (master.canOASW ? 50 : 0) +
        (master.type === 'DE' ? 60 : 0) +
        master.slotCount * 15 +
        exBonus * 10 +
        level * 0.4
      );

    case 'aaci': {
      let specialAaciBonus = 0;
      if (master.sclass === ATLANTA_CLASS_ID || ATLANTA_IDS.has(master.id)) {
        specialAaciBonus = 135;
      } else if (master.id === MAYA_KAI_NI_ID) {
        specialAaciBonus = 130;
      } else if (master.sclass === AKIZUKI_CLASS_ID) {
        specialAaciBonus = 120;
      } else if (master.sclass === FLETCHER_CLASS_ID) {
        specialAaciBonus = 110;
      }

      return (
        master.aa * 2.8 +
        specialAaciBonus +
        exBonus * 25 +
        master.slotCount * 12 +
        level * 0.4
      );
    }

    case 'torpedo':
      return (
        master.tp * 3.0 +
        master.fp * 1.2 +
        (master.type === 'CLT' ? 60 : 0) +
        midgetSubBonus * 40 +
        master.slotCount * 10 +
        exBonus * 12 +
        level * 0.5
      );

    case 'night-ci':
      return (
        (master.fp + master.tp) * 1.6 +
        luck * 4.5 +
        (luck >= 50 ? 40 : luck >= 35 ? 20 : 0) +
        master.slotCount * 12 +
        exBonus * 15 +
        level * 0.4
      );

    case 'transport':
      return (
        master.slotCount * 35 +
        ev * 1.0 +
        hp * 0.8 +
        los * 0.4 +
        (master.type === 'AV' || master.type === 'LHA' ? 25 : 0) +
        exBonus * 15 +
        level * 0.5
      );

    case 'speed-boost':
      return (
        master.speed * 15 +
        exBonus * 120 +
        master.slotCount * 20 +
        (master.fp + master.tp) * 0.8 +
        totalPlanes * 0.5 +
        level * 0.5
      );
  }
}

function matchesShipType(actualType: string, requestedType: string): boolean {
  const actual = actualType.toUpperCase();
  const requested = requestedType.toUpperCase();
  if (actual === requested) {
    return true;
  }
  // Armored carriers (CVB) satisfy CV slots in Phase 2 routing.
  if (requested === 'CV' && actual === 'CVB') {
    return true;
  }
  // Aircraft-carrying submarines (SSV) satisfy SS slots.
  if (requested === 'SS' && actual === 'SSV') {
    return true;
  }
  return false;
}

function getDefaultRoleForType(
  shipType: string,
  requiresFastPlus?: boolean,
): ShipRole {
  if (requiresFastPlus) {
    return 'speed-boost';
  }
  switch (shipType.toUpperCase()) {
    case 'CV':
    case 'CVB':
    case 'CVL':
      return 'carrier';
    case 'DE':
      return 'oasw';
    case 'CLT':
    case 'SS':
    case 'SSV':
      return 'torpedo';
    case 'AV':
    case 'LHA':
    case 'AO':
    case 'AS':
      return 'transport';
    case 'DD':
      return 'night-ci';
    default:
      return 'shelling';
  }
}

/**
 * Resolves valid, non-excluded included ships from `availableShips`,
 * deduplicating by `baseShipRootId` (keeping highest level / lowest instanceId).
 */
export function resolveIncludedShips(
  availableShips: readonly AvailableShip[],
  catalog: MasterDataCatalog,
  constraints?: OptimizerConstraints,
): AvailableShip[] {
  const rawIds = constraints?.includedShipInstanceIds;
  if (!rawIds || rawIds.length === 0) {
    return [];
  }

  const includedIdSet = new Set<number>(rawIds);
  const matching = availableShips
    .filter((entry) => includedIdSet.has(entry.ownedShip.instanceId))
    .sort(
      (a, b) =>
        b.ownedShip.level - a.ownedShip.level ||
        a.ownedShip.instanceId - b.ownedShip.instanceId,
    );

  const deduped: AvailableShip[] = [];
  const seenRoots = new Set<number>();
  for (const entry of matching) {
    const rootId = getBaseShipRootId(entry.masterShip.id, catalog);
    if (seenRoots.has(rootId)) continue;
    seenRoots.add(rootId);
    deduped.push(entry);
  }
  return deduped;
}

/**
 * Selects best-in-slot ships matching an archetype's ordered `shipTypes`,
 * enforcing speed constraints, maxFleetSize, unique `instanceId`, unique
 * `baseShipRootId` (no duplicate remodels in the same fleet), and optional
 * `includedShipInstanceIds`:
 * - If `0 < included.length <= fleetSize`: every included ship MUST be placed.
 * - If `included.length > fleetSize`: all fleet & reserve ships are picked
 *   exclusively from the included roster pool.
 *
 * Also collects top reserve candidates per slot class/role for Stage 2 swap
 * refinement. Returns `null` if the archetype cannot be completely filled.
 */
export function selectShipsForArchetype(
  archetype: FleetArchetype,
  availableShips: readonly AvailableShip[],
  catalog: MasterDataCatalog,
  constraints?: OptimizerConstraints,
): ArchetypeShipSelection | null {
  const fleetSize = archetype.shipTypes.length;
  if (
    constraints?.maxFleetSize !== undefined &&
    fleetSize > constraints.maxFleetSize
  ) {
    return null;
  }

  if (fleetSize === 0) {
    return null;
  }

  const requireFast = Boolean(archetype.requiresFast || archetype.requiresFastPlus);
  const includedPool = resolveIncludedShips(availableShips, catalog, constraints);
  const isRosterPoolMode = includedPool.length > fleetSize;
  const isMustIncludeMode = includedPool.length > 0 && includedPool.length <= fleetSize;
  const candidatePool = isRosterPoolMode ? includedPool : availableShips;

  const rootIdByInstance = new Map<number, number>();
  for (const entry of candidatePool) {
    rootIdByInstance.set(
      entry.ownedShip.instanceId,
      getBaseShipRootId(entry.masterShip.id, catalog),
    );
  }

  const slotRoles: ShipRole[] = archetype.shipTypes.map(
    (requestedType, i) =>
      archetype.preferredRoles?.[i] ??
      getDefaultRoleForType(requestedType, archetype.requiresFastPlus),
  );

  const selectedSlots: Array<SelectedShipSlot | null> = new Array(fleetSize).fill(null);
  const usedInstanceIds = new Set<number>();
  const usedRootIds = new Set<number>();

  // Must-include mode: assign all included ships to distinct compatible slots maximizing total role score.
  if (isMustIncludeMode) {
    for (const reqShip of includedPool) {
      if (requireFast && reqShip.masterShip.speed < 10) {
        return null;
      }
    }

    const compatibleSlotsByReq: Array<Array<{ slotIdx: number; score: number }>> =
      includedPool.map((reqShip) => {
        const list: Array<{ slotIdx: number; score: number }> = [];
        for (let slotIdx = 0; slotIdx < fleetSize; slotIdx += 1) {
          if (matchesShipType(reqShip.masterShip.type, archetype.shipTypes[slotIdx])) {
            list.push({
              slotIdx,
              score: scoreShipForRole(
                reqShip.ownedShip,
                reqShip.masterShip,
                slotRoles[slotIdx],
                archetype.mapId,
              ),
            });
          }
        }
        return list;
      });

    if (compatibleSlotsByReq.some((slots) => slots.length === 0)) {
      return null;
    }

    let bestAssignment: number[] | null = null;
    let bestTotalScore = -Infinity;
    const currentAssignment: number[] = new Array(includedPool.length).fill(-1);
    const slotTaken = new Array<boolean>(fleetSize).fill(false);

    const search = (reqIdx: number, totalScore: number): void => {
      if (reqIdx === includedPool.length) {
        if (totalScore > bestTotalScore) {
          bestTotalScore = totalScore;
          bestAssignment = [...currentAssignment];
        }
        return;
      }
      for (const option of compatibleSlotsByReq[reqIdx]!) {
        if (slotTaken[option.slotIdx]) continue;
        slotTaken[option.slotIdx] = true;
        currentAssignment[reqIdx] = option.slotIdx;
        search(reqIdx + 1, totalScore + option.score);
        slotTaken[option.slotIdx] = false;
      }
    };

    search(0, 0);
    if (bestAssignment === null) {
      return null;
    }

    const chosenAssignment: number[] = bestAssignment;
    for (let reqIdx = 0; reqIdx < includedPool.length; reqIdx += 1) {
      const slotIdx = chosenAssignment[reqIdx]!;
      const reqShip = includedPool[reqIdx]!;
      const instId = reqShip.ownedShip.instanceId;
      usedInstanceIds.add(instId);
      usedRootIds.add(rootIdByInstance.get(instId)!);
      selectedSlots[slotIdx] = {
        ownedShip: reqShip.ownedShip,
        masterShip: reqShip.masterShip,
        role: slotRoles[slotIdx]!,
      };
    }
  }

  for (let i = 0; i < fleetSize; i += 1) {
    if (selectedSlots[i] !== null) {
      continue;
    }

    const requestedType = archetype.shipTypes[i];
    const role = slotRoles[i]!;

    let bestCandidate: AvailableShip | null = null;
    let bestScore = -Infinity;

    for (const candidate of candidatePool) {
      const instanceId = candidate.ownedShip.instanceId;
      if (usedInstanceIds.has(instanceId)) {
        continue;
      }

      const rootId = rootIdByInstance.get(instanceId)!;
      if (usedRootIds.has(rootId)) {
        continue;
      }

      if (!matchesShipType(candidate.masterShip.type, requestedType)) {
        continue;
      }

      if (requireFast && candidate.masterShip.speed < 10) {
        continue;
      }

      const score = scoreShipForRole(
        candidate.ownedShip,
        candidate.masterShip,
        role,
        archetype.mapId,
      );

      if (
        bestCandidate === null ||
        score > bestScore ||
        (score === bestScore &&
          (candidate.ownedShip.level > bestCandidate.ownedShip.level ||
            (candidate.ownedShip.level === bestCandidate.ownedShip.level &&
              instanceId < bestCandidate.ownedShip.instanceId)))
      ) {
        bestCandidate = candidate;
        bestScore = score;
      }
    }

    if (bestCandidate === null) {
      return null;
    }

    const chosenInstanceId = bestCandidate.ownedShip.instanceId;
    const chosenRootId = rootIdByInstance.get(chosenInstanceId)!;
    usedInstanceIds.add(chosenInstanceId);
    usedRootIds.add(chosenRootId);

    selectedSlots[i] = {
      ownedShip: bestCandidate.ownedShip,
      masterShip: bestCandidate.masterShip,
      role,
    };
  }

  const selected = selectedSlots.filter(
    (slot): slot is SelectedShipSlot => slot !== null,
  );
  if (selected.length !== fleetSize) {
    return null;
  }

  // Collect top reserve candidates per unique (requestedType, role) for Stage 2 swaps.
  const reserves: SelectedShipSlot[] = [];
  const reserveInstanceIds = new Set<number>();
  const reserveRootIds = new Set<number>();
  const seenGroups = new Set<string>();

  for (let i = 0; i < fleetSize; i += 1) {
    const requestedType = archetype.shipTypes[i].toUpperCase();
    const role = slotRoles[i]!;
    const groupKey = `${requestedType}:${role}`;
    if (seenGroups.has(groupKey)) {
      continue;
    }
    seenGroups.add(groupKey);

    const eligible = candidatePool
      .filter((candidate) => {
        const instanceId = candidate.ownedShip.instanceId;
        const rootId = rootIdByInstance.get(instanceId)!;
        if (usedInstanceIds.has(instanceId) || usedRootIds.has(rootId)) {
          return false;
        }
        if (reserveInstanceIds.has(instanceId) || reserveRootIds.has(rootId)) {
          return false;
        }
        if (!matchesShipType(candidate.masterShip.type, requestedType)) {
          return false;
        }
        if (requireFast && candidate.masterShip.speed < 10) {
          return false;
        }
        return true;
      })
      .map((candidate) => ({
        candidate,
        score: scoreShipForRole(candidate.ownedShip, candidate.masterShip, role, archetype.mapId),
      }))
      .sort(
        (a, b) =>
          b.score - a.score ||
          b.candidate.ownedShip.level - a.candidate.ownedShip.level ||
          a.candidate.ownedShip.instanceId - b.candidate.ownedShip.instanceId,
      );

    let addedForGroup = 0;
    for (const entry of eligible) {
      if (addedForGroup >= RESERVES_PER_GROUP) {
        break;
      }
      const instanceId = entry.candidate.ownedShip.instanceId;
      const rootId = rootIdByInstance.get(instanceId)!;
      if (reserveInstanceIds.has(instanceId) || reserveRootIds.has(rootId)) {
        continue;
      }
      reserveInstanceIds.add(instanceId);
      reserveRootIds.add(rootId);
      reserves.push({
        ownedShip: entry.candidate.ownedShip,
        masterShip: entry.candidate.masterShip,
        role,
      });
      addedForGroup += 1;
    }
  }

  return { selected, reserves };
}

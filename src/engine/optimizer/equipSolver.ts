/**
 * Constraint-First Unique Equipment Solver for KC Fleet Builder.
 *
 * Assigns player-owned equipment instances (`OwnedEquipment.instanceId`) to a
 * candidate fleet over a strict unique-item inventory pool: once an equipment
 * instance is assigned to a main slot or exSlot, it is removed from the pool
 * so zero duplicate `instanceId`s can ever occur.
 */

import type { MasterDataCatalog, MasterEquipment, MasterShip } from '../../data/masterData';
import type { MapId, OwnedEquipment, OwnedShip, ShipSpeed } from '../../types/domain';
import {
  calculateFleetLosE33,
  calculateFleetSpeed,
  calculateSlotFighterPower,
  canPerformOasw,
  detectAaciTypes,
  interpolateShipStat,
  type AaciEquipSpec,
  type EquipLosSpec,
  type ShipLosSpec,
} from '../calculators';
import { ALL_MAP_ROUTING, evaluateMapRoute } from '../routing/index';
import type { FleetShipRoutingInfo } from '../routing/types';
import type { SimFormation } from '../simulator/types';
import type {
  EquippedShipPlan,
  FleetArchetype,
  FleetCandidatePlan,
  OptimizerConstraints,
  ShipRole,
} from './types';

/** KanColle / kancolle-replay equipment type IDs (`MasterEquipment.type`). */
const EQ_TYPE = {
  MAIN_GUN_S: 1,
  MAIN_GUN_M: 2,
  MAIN_GUN_L: 3,
  SEC_GUN: 4,
  TORPEDO: 5,
  FIGHTER: 6,
  DIVE_BOMBER: 7,
  TORP_BOMBER: 8,
  CARRIER_RECON: 9,
  RECON_SEAPLANE: 10,
  SEAPLANE_BOMBER: 11,
  SMALL_RADAR: 12,
  LARGE_RADAR: 13,
  SMALL_SONAR: 14,
  DEPTH_CHARGE: 15,
  ENGINE: 17,
  TYPE3_SHELL: 18,
  AP_SHELL: 19,
  AA_GUN: 21,
  MIDGET_SUB: 22,
  REPAIR: 23,
  LANDING_CRAFT: 24,
  AUTOGYRO: 25,
  ASW_PATROL: 26,
  BULGE_M: 27,
  BULGE_L: 28,
  SEARCHLIGHT_S: 29,
  DRUM: 30,
  SUB_TORPEDO: 32,
  STAR_SHELL: 33,
  AAFD: 36,
  MAIN_GUN_XL: 38,
  SKILLED_LOOKOUT: 39,
  LARGE_SONAR: 40,
  SEARCHLIGHT_L: 42,
  RATION: 43,
  SEAPLANE_FIGHTER: 45,
  LANDING_TANK: 46,
  SUB_RADAR: 51,
  JET_BOMBER: 57,
  LARGE_RADAR_II: 93,
  CARRIER_RECON_II: 94,
  MAIN_GUN_S_AA: 101,
  SEC_GUN_AA: 104,
} as const;

/** KanColle anti-air type IDs (`MasterEquipment.atype`). */
const ATYPE = {
  HA_GUN: 1,
  AAFD: 2,
  HA_GUN_BUILT_IN_AAFD: 3,
  AIR_RADAR: 6,
} as const;

const SUB_TYPES = new Set(['SS', 'SSV']);
const CARRIER_TYPES = new Set(['CV', 'CVL', 'CVB']);
const BB_TYPES = new Set(['BB', 'FBB', 'BBV']);
const CA_TYPES = new Set(['CA', 'CAV']);

const SMALL_MAIN_GUN_SHIPS = new Set(['DD', 'DE', 'CL', 'CLT', 'CT', 'AV', 'AS', 'AO', 'AR', 'LHA']);
const MED_MAIN_GUN_SHIPS = new Set(['CL', 'CLT', 'CT', 'CA', 'CAV', 'BB', 'FBB', 'BBV']);
const SEC_GUN_SHIPS = new Set([
  'CL', 'CLT', 'CT', 'CA', 'CAV', 'BB', 'FBB', 'BBV', 'CVL', 'CV', 'CVB', 'AV', 'AS', 'AO', 'AR', 'LHA',
]);
const TORPEDO_SHIPS = new Set(['DD', 'CL', 'CLT', 'CT', 'CA', 'CAV', 'SS', 'SSV']);
const SEAPLANE_SHIPS = new Set(['BB', 'FBB', 'BBV', 'CA', 'CAV', 'CL', 'CT', 'AV', 'AS', 'AO', 'SSV']);
const LARGE_RADAR_SHIPS = new Set(['CL', 'CT', 'CA', 'CAV', 'BB', 'FBB', 'BBV', 'CVL', 'CV', 'CVB', 'AV']);
const SMALL_SONAR_SHIPS = new Set(['DD', 'DE', 'CL', 'CLT', 'CT', 'AV', 'CVL', 'AO', 'LHA']);
const LARGE_SONAR_SHIPS = new Set([
  'BB', 'FBB', 'BBV', 'CA', 'CAV', 'CL', 'CLT', 'CT', 'CVL', 'CV', 'CVB', 'AV', 'AO', 'LHA',
]);
const DEPTH_CHARGE_SHIPS = new Set(['DD', 'DE', 'CL', 'CLT', 'CT', 'AV', 'AO', 'LHA']);
const AUTOGYRO_SHIPS = new Set(['CVL', 'BBV', 'CAV', 'AV', 'LHA', 'AO']);
const DRUM_SHIPS = new Set(['DD', 'CL', 'CAV', 'AV', 'LHA', 'AO']);
const LANDING_CRAFT_SHIPS = new Set(['DD', 'CL', 'CAV', 'BBV', 'AV', 'LHA', 'AO', 'SS', 'SSV']);
const MIDGET_SUB_SHIPS = new Set(['CLT', 'AV', 'SS', 'SSV', 'CL']);
const BULGE_M_SHIPS = new Set(['CA', 'CAV', 'CL', 'CVL', 'AV', 'AR', 'AS', 'LHA']);
const BULGE_L_SHIPS = new Set(['BB', 'FBB', 'BBV', 'CV', 'CVB']);
const TYPE3_SHELL_SHIPS = new Set(['BB', 'FBB', 'BBV', 'CA', 'CAV']);
const SEARCHLIGHT_S_SHIPS = new Set(['DD', 'CL', 'CA', 'CAV', 'BB', 'FBB', 'BBV', 'AV']);
const STAR_SHELL_SHIPS = new Set(['DD', 'CL', 'CLT', 'CT', 'CA', 'CAV', 'BB', 'FBB', 'BBV', 'AV']);

export interface SolveFleetShipInput {
  readonly ownedShip: OwnedShip;
  readonly masterShip: MasterShip;
  readonly role: ShipRole;
}

export interface SolveFleetEquipmentParams {
  readonly mapId: MapId;
  readonly archetype: FleetArchetype;
  readonly ships: ReadonlyArray<SolveFleetShipInput>;
  readonly ownedEquipment: readonly OwnedEquipment[];
  readonly catalog: MasterDataCatalog;
  readonly hqLevel: number;
  readonly targetAirPower: number;
  readonly constraints?: OptimizerConstraints;
}

interface PoolEntry {
  readonly owned: OwnedEquipment;
  readonly master: MasterEquipment;
}

interface MutableShipState {
  readonly index: number;
  readonly ownedShip: OwnedShip;
  readonly masterShip: MasterShip;
  readonly role: ShipRole;
  readonly slots: (PoolEntry | null)[];
  exSlot: PoolEntry | null;
}

// ---------------------------------------------------------------------------
// Equipment Classification Helpers
// ---------------------------------------------------------------------------

function normalizeShipType(type: string): string {
  return type.trim().toUpperCase();
}

function normalizeShipSpeed(speed: number): ShipSpeed {
  if (speed >= 20) return 20;
  if (speed >= 15) return 15;
  if (speed >= 10) return 10;
  return 5;
}

function isTurbine(equip: MasterEquipment): boolean {
  if (equip.type !== EQ_TYPE.ENGINE) return false;
  return equip.id === 33 || equip.name.toLowerCase().includes('turbine');
}

function isBoiler(equip: MasterEquipment): boolean {
  if (equip.type !== EQ_TYPE.ENGINE) return false;
  return !isTurbine(equip);
}

function isHighPressureBoiler(equip: MasterEquipment): boolean {
  if (!isBoiler(equip)) return false;
  const lower = equip.name.toLowerCase();
  return (
    equip.id === 87 ||
    equip.ev >= 10 ||
    lower.includes('high temperature') ||
    lower.includes('new model')
  );
}

function isRadar(equip: MasterEquipment): boolean {
  return (
    equip.type === EQ_TYPE.SMALL_RADAR ||
    equip.type === EQ_TYPE.LARGE_RADAR ||
    equip.type === EQ_TYPE.LARGE_RADAR_II
  );
}

function isSurfaceRadar(equip: MasterEquipment): boolean {
  return isRadar(equip) && equip.los >= 5;
}

function isAirRadar(equip: MasterEquipment): boolean {
  return isRadar(equip) && (equip.atype === ATYPE.AIR_RADAR || equip.aa >= 2);
}

function isHighAngleGun(equip: MasterEquipment): boolean {
  return (
    equip.type === EQ_TYPE.MAIN_GUN_S_AA ||
    equip.type === EQ_TYPE.SEC_GUN_AA ||
    equip.atype === ATYPE.HA_GUN ||
    equip.atype === ATYPE.HA_GUN_BUILT_IN_AAFD
  );
}

function isBuiltInAafdHaGun(equip: MasterEquipment): boolean {
  return isHighAngleGun(equip) && equip.atype === ATYPE.HA_GUN_BUILT_IN_AAFD;
}

function isSeparateAafd(equip: MasterEquipment): boolean {
  return !isHighAngleGun(equip) && (equip.type === EQ_TYPE.AAFD || equip.atype === ATYPE.AAFD);
}

function isConcentratedAaGun(equip: MasterEquipment): boolean {
  return equip.type === EQ_TYPE.AA_GUN && equip.aa >= 9;
}

function isSonar(equip: MasterEquipment): boolean {
  return equip.type === EQ_TYPE.SMALL_SONAR || equip.type === EQ_TYPE.LARGE_SONAR;
}

function isDepthCharge(equip: MasterEquipment): boolean {
  return equip.type === EQ_TYPE.DEPTH_CHARGE;
}

function isSmallMainGun(equip: MasterEquipment): boolean {
  return equip.type === EQ_TYPE.MAIN_GUN_S || equip.type === EQ_TYPE.MAIN_GUN_S_AA;
}

function isLargeMainGun(equip: MasterEquipment): boolean {
  return equip.type === EQ_TYPE.MAIN_GUN_L || equip.type === EQ_TYPE.MAIN_GUN_XL;
}

function isMainGun(equip: MasterEquipment): boolean {
  return isSmallMainGun(equip) || equip.type === EQ_TYPE.MAIN_GUN_M || isLargeMainGun(equip);
}

function isCarrierRecon(equip: MasterEquipment): boolean {
  return equip.type === EQ_TYPE.CARRIER_RECON || equip.type === EQ_TYPE.CARRIER_RECON_II;
}

function isSeaplaneRecon(equip: MasterEquipment): boolean {
  return equip.type === EQ_TYPE.RECON_SEAPLANE;
}

function isTorpedo(equip: MasterEquipment): boolean {
  return equip.type === EQ_TYPE.TORPEDO || equip.type === EQ_TYPE.SUB_TORPEDO;
}

function calculateEffectiveSpeed(
  baseSpeed: ShipSpeed,
  equips: readonly MasterEquipment[],
): ShipSpeed {
  let hasTurbine = false;
  let totalBoilers = 0;
  let highPressureBoilers = 0;

  for (const eq of equips) {
    if (isTurbine(eq)) {
      hasTurbine = true;
    } else if (isBoiler(eq)) {
      totalBoilers += 1;
      if (isHighPressureBoiler(eq)) {
        highPressureBoilers += 1;
      }
    }
  }

  if (!hasTurbine || totalBoilers === 0) {
    return baseSpeed;
  }

  let steps = 1;
  if (totalBoilers >= 2 && (highPressureBoilers >= 1 || totalBoilers >= 3)) {
    steps = 2;
  }

  const tiers: readonly ShipSpeed[] = [5, 10, 15, 20];
  const baseIdx = tiers.indexOf(baseSpeed);
  const nextIdx = Math.min(tiers.length - 1, Math.max(0, baseIdx) + steps);
  return tiers[nextIdx];
}

// ---------------------------------------------------------------------------
// Public Equippability Checker
// ---------------------------------------------------------------------------

/**
 * Checks whether `masterShip` can legally equip `equip` in a main slot
 * (`isExSlot = false`) or Reinforcement Expansion slot (`isExSlot = true`).
 */
export function canShipEquipItem(
  masterShip: MasterShip,
  equip: MasterEquipment,
  isExSlot = false,
): boolean {
  if (equip.isAbyssal) return false;

  const stype = normalizeShipType(masterShip.type);
  const isSub = SUB_TYPES.has(stype);

  if (isExSlot) {
    switch (equip.type) {
      case EQ_TYPE.AA_GUN:
      case EQ_TYPE.SKILLED_LOOKOUT:
        return !isSub;
      case EQ_TYPE.ENGINE:
      case EQ_TYPE.REPAIR:
      case EQ_TYPE.RATION:
        return true;
      case EQ_TYPE.BULGE_M:
        return BULGE_M_SHIPS.has(stype);
      case EQ_TYPE.BULGE_L:
        return BULGE_L_SHIPS.has(stype);
      case EQ_TYPE.SMALL_RADAR:
        return !isSub;
      case EQ_TYPE.SUB_RADAR:
        return isSub;
      default:
        return false;
    }
  }

  switch (equip.type) {
    case EQ_TYPE.MAIN_GUN_S:
    case EQ_TYPE.MAIN_GUN_S_AA:
      return SMALL_MAIN_GUN_SHIPS.has(stype);
    case EQ_TYPE.MAIN_GUN_M:
      return MED_MAIN_GUN_SHIPS.has(stype);
    case EQ_TYPE.MAIN_GUN_L:
    case EQ_TYPE.MAIN_GUN_XL:
      return BB_TYPES.has(stype);
    case EQ_TYPE.SEC_GUN:
    case EQ_TYPE.SEC_GUN_AA:
      return SEC_GUN_SHIPS.has(stype);
    case EQ_TYPE.TORPEDO:
      return TORPEDO_SHIPS.has(stype);
    case EQ_TYPE.SUB_TORPEDO:
      return isSub;
    case EQ_TYPE.FIGHTER:
    case EQ_TYPE.DIVE_BOMBER:
    case EQ_TYPE.TORP_BOMBER:
    case EQ_TYPE.CARRIER_RECON:
    case EQ_TYPE.CARRIER_RECON_II:
      return CARRIER_TYPES.has(stype);
    case EQ_TYPE.JET_BOMBER:
      return stype === 'CVB' || stype === 'CV';
    case EQ_TYPE.RECON_SEAPLANE:
    case EQ_TYPE.SEAPLANE_BOMBER:
    case EQ_TYPE.SEAPLANE_FIGHTER:
      return SEAPLANE_SHIPS.has(stype);
    case EQ_TYPE.SMALL_RADAR:
      return !isSub;
    case EQ_TYPE.LARGE_RADAR:
    case EQ_TYPE.LARGE_RADAR_II:
      return LARGE_RADAR_SHIPS.has(stype);
    case EQ_TYPE.SUB_RADAR:
      return isSub;
    case EQ_TYPE.SMALL_SONAR:
      return SMALL_SONAR_SHIPS.has(stype);
    case EQ_TYPE.LARGE_SONAR:
      return LARGE_SONAR_SHIPS.has(stype);
    case EQ_TYPE.DEPTH_CHARGE:
      return DEPTH_CHARGE_SHIPS.has(stype);
    case EQ_TYPE.AUTOGYRO:
    case EQ_TYPE.ASW_PATROL:
      return AUTOGYRO_SHIPS.has(stype);
    case EQ_TYPE.AA_GUN:
    case EQ_TYPE.AAFD:
    case EQ_TYPE.SKILLED_LOOKOUT:
      return !isSub;
    case EQ_TYPE.AP_SHELL:
      return BB_TYPES.has(stype);
    case EQ_TYPE.TYPE3_SHELL:
      return TYPE3_SHELL_SHIPS.has(stype);
    case EQ_TYPE.DRUM:
      return DRUM_SHIPS.has(stype);
    case EQ_TYPE.LANDING_CRAFT:
    case EQ_TYPE.LANDING_TANK:
      return LANDING_CRAFT_SHIPS.has(stype);
    case EQ_TYPE.ENGINE:
    case EQ_TYPE.REPAIR:
    case EQ_TYPE.RATION:
      return true;
    case EQ_TYPE.MIDGET_SUB:
      return MIDGET_SUB_SHIPS.has(stype);
    case EQ_TYPE.BULGE_M:
      return BULGE_M_SHIPS.has(stype);
    case EQ_TYPE.BULGE_L:
      return BULGE_L_SHIPS.has(stype);
    case EQ_TYPE.SEARCHLIGHT_S:
      return SEARCHLIGHT_S_SHIPS.has(stype);
    case EQ_TYPE.SEARCHLIGHT_L:
      return BB_TYPES.has(stype);
    case EQ_TYPE.STAR_SHELL:
      return STAR_SHELL_SHIPS.has(stype);
    default:
      return false;
  }
}

// ---------------------------------------------------------------------------
// Uniqueness Verification Helpers
// ---------------------------------------------------------------------------

/**
 * Returns true if any `OwnedEquipment.instanceId` appears more than once across
 * all ships' main slots and exSlots in the plan.
 */
export function hasDuplicateEquipment(plan: FleetCandidatePlan): boolean {
  const seen = new Set<number>();
  for (const ship of plan.ships) {
    for (const item of ship.slots) {
      if (item !== null) {
        if (seen.has(item.instanceId)) return true;
        seen.add(item.instanceId);
      }
    }
    if (ship.exSlot !== null) {
      if (seen.has(ship.exSlot.instanceId)) return true;
      seen.add(ship.exSlot.instanceId);
    }
  }
  return false;
}

/**
 * Throws an Error if any `OwnedEquipment.instanceId` is assigned more than once
 * in `plan`.
 */
export function assertUniqueEquipment(plan: FleetCandidatePlan): void {
  const seen = new Set<number>();
  for (const ship of plan.ships) {
    for (const item of ship.slots) {
      if (item !== null) {
        if (seen.has(item.instanceId)) {
          throw new Error(
            `Duplicate equipment instanceId ${item.instanceId} detected on ship ${ship.masterShip.name}`,
          );
        }
        seen.add(item.instanceId);
      }
    }
    if (ship.exSlot !== null) {
      if (seen.has(ship.exSlot.instanceId)) {
        throw new Error(
          `Duplicate equipment instanceId ${ship.exSlot.instanceId} detected in exSlot of ship ${ship.masterShip.name}`,
        );
      }
      seen.add(ship.exSlot.instanceId);
    }
  }
}

// ---------------------------------------------------------------------------
// Unique Inventory Pool Manager
// ---------------------------------------------------------------------------

class UniqueEquipmentPool {
  private readonly available = new Map<number, PoolEntry>();

  constructor(ownedEquipment: readonly OwnedEquipment[], catalog: MasterDataCatalog) {
    for (const owned of ownedEquipment) {
      if (this.available.has(owned.instanceId)) continue;
      const master = catalog.equipmentById.get(owned.masterId);
      if (!master || master.isAbyssal) continue;
      this.available.set(owned.instanceId, { owned, master });
    }
  }

  /**
   * Returns the highest-scoring available item matching `predicate`, without removing it.
   */
  findBest(
    predicate: (entry: PoolEntry) => boolean,
    scoreFn: (entry: PoolEntry) => number,
  ): PoolEntry | null {
    let best: PoolEntry | null = null;
    let bestScore = -Infinity;

    for (const entry of this.available.values()) {
      if (!predicate(entry)) continue;
      const score = scoreFn(entry);
      if (
        score > bestScore ||
        (score === bestScore &&
          best !== null &&
          entry.owned.instanceId < best.owned.instanceId)
      ) {
        best = entry;
        bestScore = score;
      }
    }

    return best;
  }

  /**
   * Removes and returns the item by instanceId. Throws if already taken.
   */
  take(instanceId: number): PoolEntry {
    const entry = this.available.get(instanceId);
    if (!entry) {
      throw new Error(`Equipment instanceId ${instanceId} is not available in pool`);
    }
    this.available.delete(instanceId);
    return entry;
  }

  /**
   * Returns a previously taken item back to the pool (used for rollback).
   */
  release(entry: PoolEntry): void {
    this.available.set(entry.owned.instanceId, entry);
  }

  values(): IterableIterator<PoolEntry> {
    return this.available.values();
  }
}

// ---------------------------------------------------------------------------
// State Query & Mutation Helpers
// ---------------------------------------------------------------------------

function getAllEquippedEntries(ship: MutableShipState): PoolEntry[] {
  const result: PoolEntry[] = [];
  for (const slot of ship.slots) {
    if (slot !== null) result.push(slot);
  }
  if (ship.exSlot !== null) result.push(ship.exSlot);
  return result;
}

function getSlotSize(ship: MutableShipState, slotIdx: number): number {
  return ship.masterShip.slots[slotIdx] ?? 0;
}

function getOpenMainSlotIndices(
  ship: MutableShipState,
  order: 'first' | 'last' | 'smallest' | 'largest' = 'first',
): number[] {
  const indices: number[] = [];
  for (let i = 0; i < ship.slots.length; i += 1) {
    if (ship.slots[i] === null) indices.push(i);
  }
  if (order === 'last') {
    indices.reverse();
  } else if (order === 'smallest') {
    indices.sort((a, b) => getSlotSize(ship, a) - getSlotSize(ship, b) || b - a);
  } else if (order === 'largest') {
    indices.sort((a, b) => getSlotSize(ship, b) - getSlotSize(ship, a) || a - b);
  }
  return indices;
}

function getShipFighterPower(ship: MutableShipState): number {
  let total = 0;
  for (let i = 0; i < ship.slots.length; i += 1) {
    const entry = ship.slots[i];
    if (!entry) continue;
    total += calculateSlotFighterPower({
      aa: entry.master.aa,
      slotSize: getSlotSize(ship, i),
      equipType: entry.master.type,
      stars: entry.owned.stars,
      ace: entry.owned.ace,
    });
  }
  return total;
}

function getFleetFighterPower(states: readonly MutableShipState[]): number {
  let total = 0;
  for (const s of states) {
    total += getShipFighterPower(s);
  }
  return total;
}

function getShipEffectiveSpeed(ship: MutableShipState): ShipSpeed {
  const base = normalizeShipSpeed(ship.masterShip.speed);
  const equips = getAllEquippedEntries(ship).map((e) => e.master);
  return calculateEffectiveSpeed(base, equips);
}

function getShipDisplayedAswAndOasw(ship: MutableShipState): {
  displayedAsw: number;
  canOasw: boolean;
} {
  const baseAsw =
    interpolateShipStat(
      ship.masterShip.aswBase,
      ship.masterShip.asw,
      ship.ownedShip.level,
    ) + ship.ownedShip.aswMod;

  const entries = getAllEquippedEntries(ship);
  let equipAsw = 0;
  let hasSonar = false;
  let hasDepthCharge = false;
  let hasAsPatrolOrAutogyro = false;
  let hasAswBomber = false;

  for (const { master } of entries) {
    equipAsw += master.asw;
    if (isSonar(master)) hasSonar = true;
    if (isDepthCharge(master)) hasDepthCharge = true;
    if (master.type === EQ_TYPE.AUTOGYRO || master.type === EQ_TYPE.ASW_PATROL) {
      hasAsPatrolOrAutogyro = true;
    }
    if (
      (master.type === EQ_TYPE.TORP_BOMBER || master.type === EQ_TYPE.DIVE_BOMBER) &&
      master.asw > 0
    ) {
      hasAswBomber = true;
    }
  }

  const displayedAsw = baseAsw + equipAsw;
  const canOasw =
    ship.masterShip.alwaysOASW === true ||
    canPerformOasw({
      shipType: ship.masterShip.type,
      masterId: ship.masterShip.id,
      displayedAsw,
      hasSonar,
      equipAsw,
      hasAsPatrolOrAutogyro,
      hasAswBomber,
      hasDepthCharge,
    });

  return { displayedAsw, canOasw };
}

function getShipAaciTypes(ship: MutableShipState): number[] {
  const entries = getAllEquippedEntries(ship);
  const equips: AaciEquipSpec[] = entries.map(({ master }) => ({
    equipType: master.type,
    aa: master.aa,
    isHighAngle: isHighAngleGun(master),
    isAirRadar: isAirRadar(master),
    isConcentratedAaGun: isConcentratedAaGun(master),
    isAafd: isBuiltInAafdHaGun(master) || isSeparateAafd(master),
  }));

  return detectAaciTypes({
    shipClass: ship.masterShip.sclass ?? undefined,
    masterId: ship.masterShip.id,
    equips,
  });
}

function buildFleetLosSpecs(states: readonly MutableShipState[]): ShipLosSpec[] {
  return states.map((ship) => {
    const baseLos = interpolateShipStat(
      ship.masterShip.losBase,
      ship.masterShip.los,
      ship.ownedShip.level,
    );
    const equips: EquipLosSpec[] = getAllEquippedEntries(ship).map(({ owned, master }) => ({
      los: master.los,
      equipType: master.type,
      stars: owned.stars,
    }));
    return { baseLos, equips };
  });
}

function computeFleetLos(
  states: readonly MutableShipState[],
  hqLevel: number,
  cn: 1 | 2 | 3 | 4,
): number {
  return calculateFleetLosE33({
    ships: buildFleetLosSpecs(states),
    hqLevel,
    nodeFactor: cn,
  });
}

function equipInSlot(
  pool: UniqueEquipmentPool,
  ship: MutableShipState,
  slotIdx: number | 'ex',
  instanceId: number,
): PoolEntry {
  const entry = pool.take(instanceId);
  if (slotIdx === 'ex') {
    ship.exSlot = entry;
  } else {
    ship.slots[slotIdx] = entry;
  }
  return entry;
}

// ---------------------------------------------------------------------------
// Pass 1: Routing Gear (Speed Boost, Drums, Surface Radars)
// ---------------------------------------------------------------------------

function runPass1RoutingGear(
  states: MutableShipState[],
  pool: UniqueEquipmentPool,
  archetype: FleetArchetype,
  notes: string[],
): void {
  // 1a. Speed boost (requiresFastPlus -> 15, requiresFast -> 10)
  const targetSpeed: ShipSpeed = archetype.requiresFastPlus
    ? 15
    : archetype.requiresFast
      ? 10
      : 5;

  if (targetSpeed > 5) {
    for (const ship of states) {
      if (getShipEffectiveSpeed(ship) >= targetSpeed) continue;

      const placed: Array<{ slot: number | 'ex'; entry: PoolEntry }> = [];

      // Step 1: Equip a Turbine (prefer exSlot if unlocked, else last main slot)
      const turbine = pool.findBest(
        (e) => isTurbine(e.master) && canShipEquipItem(ship.masterShip, e.master, false),
        (e) => e.master.ev * 10 + e.owned.stars,
      );

      if (turbine) {
        if (ship.ownedShip.hasExSlot && ship.exSlot === null && canShipEquipItem(ship.masterShip, turbine.master, true)) {
          placed.push({ slot: 'ex', entry: equipInSlot(pool, ship, 'ex', turbine.owned.instanceId) });
        } else {
          const openSlots = getOpenMainSlotIndices(ship, 'last');
          if (openSlots.length > 0) {
            placed.push({
              slot: openSlots[0],
              entry: equipInSlot(pool, ship, openSlots[0], turbine.owned.instanceId),
            });
          }
        }
      }

      // Step 2: Equip Boiler(s) until effectiveSpeed >= targetSpeed
      if (placed.length > 0) {
        const needsTwoSteps = normalizeShipSpeed(ship.masterShip.speed) === 5 && targetSpeed >= 15;
        while (getShipEffectiveSpeed(ship) < targetSpeed) {
          const boiler = pool.findBest(
            (e) => isBoiler(e.master) && canShipEquipItem(ship.masterShip, e.master, false),
            (e) => {
              const hpBonus = isHighPressureBoiler(e.master) ? (needsTwoSteps ? 100 : 10) : 20;
              return hpBonus + e.master.ev * 2 + e.owned.stars;
            },
          );
          if (!boiler) break;

          if (
            ship.ownedShip.hasExSlot &&
            ship.exSlot === null &&
            canShipEquipItem(ship.masterShip, boiler.master, true)
          ) {
            placed.push({ slot: 'ex', entry: equipInSlot(pool, ship, 'ex', boiler.owned.instanceId) });
          } else {
            const openSlots = getOpenMainSlotIndices(ship, 'last');
            if (openSlots.length === 0) break;
            placed.push({
              slot: openSlots[0],
              entry: equipInSlot(pool, ship, openSlots[0], boiler.owned.instanceId),
            });
          }
        }
      }

      // Roll back if unable to reach targetSpeed
      if (getShipEffectiveSpeed(ship) < targetSpeed) {
        for (const p of placed) {
          if (p.slot === 'ex') {
            ship.exSlot = null;
          } else {
            ship.slots[p.slot] = null;
          }
          pool.release(p.entry);
        }
        notes.push(
          `Could not boost ${ship.masterShip.name} to speed ${targetSpeed} (insufficient turbine/boilers or slots).`,
        );
      }
    }
  }

  // 1b. Required Drum Canisters
  const minDrums = archetype.minDrums ?? 0;
  if (minDrums > 0) {
    let equippedDrums = 0;
    // Order ships: transport role first, then DD/CL/CAV/AV
    const drumShipOrder = [...states].sort((a, b) => {
      const aTrans = a.role === 'transport' ? 0 : 1;
      const bTrans = b.role === 'transport' ? 0 : 1;
      return aTrans - bTrans || a.index - b.index;
    });

    // Spread drums across ships round-robin to maximize both totalDrums and shipsWithDrums
    let progress = true;
    while (equippedDrums < minDrums && progress) {
      progress = false;
      for (const ship of drumShipOrder) {
        if (equippedDrums >= minDrums) break;
        const openSlots = getOpenMainSlotIndices(ship, 'last');
        if (openSlots.length === 0) continue;

        const drum = pool.findBest(
          (e) =>
            e.master.type === EQ_TYPE.DRUM &&
            canShipEquipItem(ship.masterShip, e.master, false),
          (e) => e.owned.instanceId * -1,
        );
        if (!drum) break;

        equipInSlot(pool, ship, openSlots[0], drum.owned.instanceId);
        equippedDrums += 1;
        progress = true;
      }
    }

    if (equippedDrums < minDrums) {
      notes.push(`Drum shortfall: equipped ${equippedDrums} / required ${minDrums}.`);
    }
  }

  // 1c. Required Surface Radars (LOS >= 5)
  const minSurfaceRadars = archetype.minSurfaceRadars ?? 0;
  if (minSurfaceRadars > 0) {
    let shipsWithSurfaceRadar = 0;

    for (const ship of states) {
      if (shipsWithSurfaceRadar >= minSurfaceRadars) break;
      const alreadyHas = getAllEquippedEntries(ship).some((e) => isSurfaceRadar(e.master));
      if (alreadyHas) {
        shipsWithSurfaceRadar += 1;
        continue;
      }

      // Prefer exSlot if unlocked and small surface radar is available
      if (ship.ownedShip.hasExSlot && ship.exSlot === null) {
        const exRadar = pool.findBest(
          (e) =>
            isSurfaceRadar(e.master) &&
            canShipEquipItem(ship.masterShip, e.master, true),
          (e) => e.master.fp * 3 + e.master.acc * 2 + e.master.los + e.owned.stars,
        );
        if (exRadar) {
          equipInSlot(pool, ship, 'ex', exRadar.owned.instanceId);
          shipsWithSurfaceRadar += 1;
          continue;
        }
      }

      const openSlots = getOpenMainSlotIndices(ship, 'last');
      if (openSlots.length === 0) continue;

      const mainRadar = pool.findBest(
        (e) =>
          isSurfaceRadar(e.master) &&
          canShipEquipItem(ship.masterShip, e.master, false),
        (e) => e.master.fp * 3 + e.master.acc * 2 + e.master.los + e.owned.stars,
      );
      if (mainRadar) {
        equipInSlot(pool, ship, openSlots[0], mainRadar.owned.instanceId);
        shipsWithSurfaceRadar += 1;
      }
    }

    if (shipsWithSurfaceRadar < minSurfaceRadars) {
      notes.push(
        `Surface radar shortfall: equipped on ${shipsWithSurfaceRadar} / required ${minSurfaceRadars} ships.`,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Pass 2: Adaptive Air Power
// ---------------------------------------------------------------------------

function runPass2AirPower(
  states: MutableShipState[],
  pool: UniqueEquipmentPool,
  targetAirPower: number,
  notes: string[],
): void {
  if (targetAirPower <= 0) return;

  // Collect open slots with slotSize > 0 on ships that can equip Fighters or Seaplane Fighters
  interface AirSlotCandidate {
    ship: MutableShipState;
    slotIdx: number;
    slotSize: number;
    isCarrier: boolean;
  }

  const candidates: AirSlotCandidate[] = [];
  for (const ship of states) {
    const stype = normalizeShipType(ship.masterShip.type);
    const isCarrier = CARRIER_TYPES.has(stype);
    const isSpfCapable = SEAPLANE_SHIPS.has(stype);
    if (!isCarrier && !isSpfCapable) continue;

    for (let i = 0; i < ship.slots.length; i += 1) {
      if (ship.slots[i] !== null) continue;
      const slotSize = getSlotSize(ship, i);
      if (slotSize <= 0) continue;
      candidates.push({ ship, slotIdx: i, slotSize, isCarrier });
    }
  }

  if (candidates.length === 0) {
    notes.push(
      `Skipped air power pass (target ${targetAirPower}): fleet has no carriers or seaplane-fighter-capable ships with plane slots.`,
    );
    return;
  }

  // Prefer smaller/medium slots first to preserve big bomber slots!
  // Among equal slot sizes, prefer non-carrier SPF mules first so carrier slots stay free for bombers.
  candidates.sort((a, b) => {
    if (a.slotSize !== b.slotSize) return a.slotSize - b.slotSize;
    if (a.isCarrier !== b.isCarrier) return a.isCarrier ? 1 : -1;
    return a.ship.index - b.ship.index || b.slotIdx - a.slotIdx;
  });

  for (const cand of candidates) {
    if (getFleetFighterPower(states) >= targetAirPower) break;

    const targetType = cand.isCarrier ? EQ_TYPE.FIGHTER : EQ_TYPE.SEAPLANE_FIGHTER;
    const bestFighter = pool.findBest(
      (e) =>
        e.master.type === targetType &&
        canShipEquipItem(cand.ship.masterShip, e.master, false),
      (e) =>
        calculateSlotFighterPower({
          aa: e.master.aa,
          slotSize: cand.slotSize,
          equipType: e.master.type,
          stars: e.owned.stars,
          ace: e.owned.ace,
        }) *
          100 +
        e.master.aa * 5 +
        e.owned.stars,
    );

    if (!bestFighter) continue;
    equipInSlot(pool, cand.ship, cand.slotIdx, bestFighter.owned.instanceId);
  }

  const achieved = getFleetFighterPower(states);
  if (achieved < targetAirPower) {
    notes.push(`Air power below target: achieved ${achieved} / target ${targetAirPower}.`);
  }
}

// ---------------------------------------------------------------------------
// Pass 3: e33 LoS Margin
// ---------------------------------------------------------------------------

function isLosGear(equip: MasterEquipment): boolean {
  if (equip.los <= 0) return false;
  return (
    isSeaplaneRecon(equip) ||
    isCarrierRecon(equip) ||
    equip.type === EQ_TYPE.SEAPLANE_BOMBER ||
    isRadar(equip)
  );
}

function estimateSingleEquipLosContribution(entry: PoolEntry, cn: 1 | 2 | 3 | 4): number {
  const type = entry.master.type;
  let weight = 0.6;
  let impFactor = 0;

  if (type === EQ_TYPE.RECON_SEAPLANE) {
    weight = 1.2;
    impFactor = 1.2;
  } else if (type === EQ_TYPE.CARRIER_RECON || type === EQ_TYPE.CARRIER_RECON_II) {
    weight = 1.0;
    impFactor = 1.2;
  } else if (type === EQ_TYPE.SEAPLANE_BOMBER) {
    weight = 1.1;
    impFactor = 1.15;
  } else if (type === EQ_TYPE.SMALL_RADAR) {
    weight = 0.6;
    impFactor = 1.25;
  } else if (type === EQ_TYPE.LARGE_RADAR || type === EQ_TYPE.LARGE_RADAR_II) {
    weight = 0.6;
    impFactor = 1.4;
  }

  return cn * weight * (entry.master.los + impFactor * Math.sqrt(entry.owned.stars));
}

function runPass3LosMargin(
  states: MutableShipState[],
  pool: UniqueEquipmentPool,
  archetype: FleetArchetype,
  hqLevel: number,
  notes: string[],
): void {
  const req = archetype.losRequirement;
  if (!req) return;

  const { cn, minLos } = req;

  while (computeFleetLos(states, hqLevel, cn) < minLos) {
    let bestMove: {
      ship: MutableShipState;
      slot: number | 'ex';
      entry: PoolEntry;
      score: number;
    } | null = null;

    for (const ship of states) {
      // Check exSlot first for small radars
      if (ship.ownedShip.hasExSlot && ship.exSlot === null) {
        const exCandidate = pool.findBest(
          (e) => isLosGear(e.master) && canShipEquipItem(ship.masterShip, e.master, true),
          (e) => estimateSingleEquipLosContribution(e, cn),
        );
        if (exCandidate) {
          const delta = estimateSingleEquipLosContribution(exCandidate, cn);
          // Slight preference (+0.05) for exSlot so main slots stay open
          const score = delta + 0.05;
          if (!bestMove || score > bestMove.score) {
            bestMove = { ship, slot: 'ex', entry: exCandidate, score };
          }
        }
      }

      // Check open main slots (smallest non-zero plane slot for planes, last slot for radars)
      const openSlots = getOpenMainSlotIndices(ship, 'smallest');
      if (openSlots.length === 0) continue;

      const planeSlot = openSlots.find((idx) => getSlotSize(ship, idx) > 0);
      const lastSlot = getOpenMainSlotIndices(ship, 'last')[0];

      const mainCandidate = pool.findBest(
        (e) => {
          if (!isLosGear(e.master)) return false;
          if (!canShipEquipItem(ship.masterShip, e.master, false)) return false;
          const needsPlaneSlot =
            isSeaplaneRecon(e.master) ||
            isCarrierRecon(e.master) ||
            e.master.type === EQ_TYPE.SEAPLANE_BOMBER;
          if (needsPlaneSlot && planeSlot === undefined) return false;
          return true;
        },
        (e) => estimateSingleEquipLosContribution(e, cn),
      );

      if (mainCandidate) {
        const needsPlaneSlot =
          isSeaplaneRecon(mainCandidate.master) ||
          isCarrierRecon(mainCandidate.master) ||
          mainCandidate.master.type === EQ_TYPE.SEAPLANE_BOMBER;
        const chosenSlot = needsPlaneSlot && planeSlot !== undefined ? planeSlot : lastSlot;
        const delta = estimateSingleEquipLosContribution(mainCandidate, cn);
        if (!bestMove || delta > bestMove.score) {
          bestMove = { ship, slot: chosenSlot, entry: mainCandidate, score: delta };
        }
      }
    }

    if (!bestMove) break;
    equipInSlot(pool, bestMove.ship, bestMove.slot, bestMove.entry.owned.instanceId);
  }

  const finalLos = computeFleetLos(states, hqLevel, cn);
  if (finalLos < minLos) {
    notes.push(
      `LoS (Cn=${cn}) below target: achieved ${finalLos.toFixed(1)} / required ${minLos}.`,
    );
  }
}

// ---------------------------------------------------------------------------
// Pass 4: OASW & AACI
// ---------------------------------------------------------------------------

function isPureSubMap(mapId: MapId): boolean {
  const def = ALL_MAP_ROUTING[mapId];
  if (!def) return false;
  const battleNodes = Object.values(def.nodes).filter(
    (n) => n.kind === 'battle' || n.kind === 'boss' || n.kind === 'sub',
  );
  if (battleNodes.length === 0) return false;
  // Maps like 1-5 have sub nodes leading to a sub boss
  return mapId === '1-5';
}

function equipOaswShip(ship: MutableShipState, pool: UniqueEquipmentPool): void {
  const stype = normalizeShipType(ship.masterShip.type);

  // CVL OASW needs an ASW-capable aircraft first
  if (stype === 'CVL') {
    const hasAswAircraft = getAllEquippedEntries(ship).some(
      ({ master }) =>
        master.type === EQ_TYPE.AUTOGYRO ||
        master.type === EQ_TYPE.ASW_PATROL ||
        ((master.type === EQ_TYPE.TORP_BOMBER || master.type === EQ_TYPE.DIVE_BOMBER) &&
          master.asw > 0),
    );
    if (!hasAswAircraft) {
      const openSlots = getOpenMainSlotIndices(ship, 'largest');
      const planeSlot = openSlots.find((idx) => getSlotSize(ship, idx) > 0);
      if (planeSlot !== undefined) {
        const aswPlane = pool.findBest(
          (e) =>
            canShipEquipItem(ship.masterShip, e.master, false) &&
            (e.master.type === EQ_TYPE.ASW_PATROL ||
              e.master.type === EQ_TYPE.AUTOGYRO ||
              ((e.master.type === EQ_TYPE.TORP_BOMBER || e.master.type === EQ_TYPE.DIVE_BOMBER) &&
                e.master.asw > 0)),
          (e) => e.master.asw * 10 + e.master.tp * 2 + e.owned.stars,
        );
        if (aswPlane) {
          equipInSlot(pool, ship, planeSlot, aswPlane.owned.instanceId);
        }
      }
    }
  }

  // 1. Equip best Sonar if not already carrying one
  const hasSonar = getAllEquippedEntries(ship).some((e) => isSonar(e.master));
  if (!hasSonar) {
    const openSlots = getOpenMainSlotIndices(ship, 'first');
    if (openSlots.length > 0) {
      const sonar = pool.findBest(
        (e) => isSonar(e.master) && canShipEquipItem(ship.masterShip, e.master, false),
        (e) => e.master.asw * 10 + e.master.acc * 2 + e.owned.stars,
      );
      if (sonar) {
        equipInSlot(pool, ship, openSlots[0], sonar.owned.instanceId);
      }
    }
  }

  // 2. Equip best Depth Charge / Depth Charge Projector for synergy + ASW
  const hasDc = getAllEquippedEntries(ship).some((e) => isDepthCharge(e.master));
  if (!hasDc) {
    const openSlots = getOpenMainSlotIndices(ship, 'first');
    if (openSlots.length > 0) {
      const dc = pool.findBest(
        (e) => isDepthCharge(e.master) && canShipEquipItem(ship.masterShip, e.master, false),
        (e) => e.master.asw * 10 + e.owned.stars,
      );
      if (dc) {
        equipInSlot(pool, ship, openSlots[0], dc.owned.instanceId);
      }
    }
  }

  // 3. If still not OASW-capable, keep adding best ASW gear (Sonar / Depth Charge / Autogyro)
  while (!getShipDisplayedAswAndOasw(ship).canOasw) {
    const openSlots = getOpenMainSlotIndices(ship, 'first');
    if (openSlots.length === 0) break;

    const bestAswItem = pool.findBest(
      (e) =>
        e.master.asw > 0 &&
        (isSonar(e.master) ||
          isDepthCharge(e.master) ||
          e.master.type === EQ_TYPE.AUTOGYRO ||
          e.master.type === EQ_TYPE.ASW_PATROL) &&
        canShipEquipItem(ship.masterShip, e.master, false),
      (e) => e.master.asw * 10 + (isSonar(e.master) ? 5 : 0) + e.owned.stars,
    );
    if (!bestAswItem) break;
    equipInSlot(pool, ship, openSlots[0], bestAswItem.owned.instanceId);
  }
}

function equipAaciShip(ship: MutableShipState, pool: UniqueEquipmentPool): void {
  const sclass = ship.masterShip.sclass;
  const masterId = ship.masterShip.id;
  const isAkizukiOrFletcher = sclass === 54 || sclass === 91;
  const isMayaK2 = masterId === 428;

  const targetHaGuns = isAkizukiOrFletcher ? 2 : 1;

  // 1. Equip High-Angle Gun(s) (preferring built-in AAFD HA guns)
  let currentHaGuns = getAllEquippedEntries(ship).filter((e) => isHighAngleGun(e.master)).length;
  while (currentHaGuns < targetHaGuns) {
    const openSlots = getOpenMainSlotIndices(ship, 'first');
    if (openSlots.length === 0) break;

    const haGun = pool.findBest(
      (e) => isHighAngleGun(e.master) && canShipEquipItem(ship.masterShip, e.master, false),
      (e) =>
        (isBuiltInAafdHaGun(e.master) ? 100 : 0) +
        e.master.aa * 8 +
        e.master.fp * 3 +
        e.owned.stars,
    );
    if (!haGun) break;
    equipInSlot(pool, ship, openSlots[0], haGun.owned.instanceId);
    currentHaGuns += 1;
  }

  // 2. Maya Kai Ni: Concentrated AA Machine Gun
  if (isMayaK2) {
    const hasCdmg = getAllEquippedEntries(ship).some((e) => isConcentratedAaGun(e.master));
    if (!hasCdmg) {
      const cdmg = pool.findBest(
        (e) => isConcentratedAaGun(e.master) && canShipEquipItem(ship.masterShip, e.master, false),
        (e) => e.master.aa * 10 + e.owned.stars,
      );
      if (cdmg) {
        if (
          ship.ownedShip.hasExSlot &&
          ship.exSlot === null &&
          canShipEquipItem(ship.masterShip, cdmg.master, true)
        ) {
          equipInSlot(pool, ship, 'ex', cdmg.owned.instanceId);
        } else {
          const openSlots = getOpenMainSlotIndices(ship, 'last');
          if (openSlots.length > 0) {
            equipInSlot(pool, ship, openSlots[0], cdmg.owned.instanceId);
          }
        }
      }
    }
  } else if (!isAkizukiOrFletcher) {
    // General AACI: if no built-in AAFD HA gun equipped, equip separate AAFD
    const hasBuiltIn = getAllEquippedEntries(ship).some((e) => isBuiltInAafdHaGun(e.master));
    const hasSeparate = getAllEquippedEntries(ship).some((e) => isSeparateAafd(e.master));
    if (!hasBuiltIn && !hasSeparate) {
      const openSlots = getOpenMainSlotIndices(ship, 'last');
      if (openSlots.length > 0) {
        const aafd = pool.findBest(
          (e) => isSeparateAafd(e.master) && canShipEquipItem(ship.masterShip, e.master, false),
          (e) => e.master.aa * 10 + e.owned.stars,
        );
        if (aafd) {
          equipInSlot(pool, ship, openSlots[0], aafd.owned.instanceId);
        }
      }
    }
  }

  // 3. Equip Air Radar (prefer exSlot if small air radar fits)
  const hasAirRadarEquipped = getAllEquippedEntries(ship).some((e) => isAirRadar(e.master));
  if (!hasAirRadarEquipped) {
    if (ship.ownedShip.hasExSlot && ship.exSlot === null) {
      const exAirRadar = pool.findBest(
        (e) => isAirRadar(e.master) && canShipEquipItem(ship.masterShip, e.master, true),
        (e) => e.master.aa * 10 + e.master.los + e.owned.stars,
      );
      if (exAirRadar) {
        equipInSlot(pool, ship, 'ex', exAirRadar.owned.instanceId);
        return;
      }
    }

    const openSlots = getOpenMainSlotIndices(ship, 'last');
    if (openSlots.length > 0) {
      const mainAirRadar = pool.findBest(
        (e) => isAirRadar(e.master) && canShipEquipItem(ship.masterShip, e.master, false),
        (e) => e.master.aa * 10 + e.master.los + e.owned.stars,
      );
      if (mainAirRadar) {
        equipInSlot(pool, ship, openSlots[0], mainAirRadar.owned.instanceId);
      }
    }
  }
}

function runPass4OaswAndAaci(
  states: MutableShipState[],
  pool: UniqueEquipmentPool,
  mapId: MapId,
): void {
  const pureSub = isPureSubMap(mapId);

  for (const ship of states) {
    const stype = normalizeShipType(ship.masterShip.type);
    const shouldOasw =
      ship.role === 'oasw' ||
      (pureSub && (stype === 'DD' || stype === 'DE' || stype === 'CL' || stype === 'CLT' || stype === 'CVL'));

    if (shouldOasw) {
      equipOaswShip(ship, pool);
    }

    if (ship.role === 'aaci') {
      equipAaciShip(ship, pool);
    }
  }
}

// ---------------------------------------------------------------------------
// Pass 5: Offensive / Role Loadouts & ExSlot
// ---------------------------------------------------------------------------

function fillCarrierOffensiveSlots(ship: MutableShipState, pool: UniqueEquipmentPool): void {
  // Fill largest open slots first with Torpedo Bombers & Dive Bombers (aiming for CVCI: TB + DB)
  const openSlots = getOpenMainSlotIndices(ship, 'largest');

  for (const slotIdx of openSlots) {
    const slotSize = getSlotSize(ship, slotIdx);
    const equipped = getAllEquippedEntries(ship);
    const hasTb = equipped.some((e) => e.master.type === EQ_TYPE.TORP_BOMBER);
    const hasDb = equipped.some(
      (e) => e.master.type === EQ_TYPE.DIVE_BOMBER || e.master.type === EQ_TYPE.JET_BOMBER,
    );

    if (slotSize > 0) {
      let chosen: PoolEntry | null = null;

      if (!hasTb) {
        chosen = pool.findBest(
          (e) =>
            e.master.type === EQ_TYPE.TORP_BOMBER &&
            canShipEquipItem(ship.masterShip, e.master, false),
          (e) => e.master.tp * 10 + e.master.acc * 2 + e.owned.ace * 3 + e.owned.stars,
        );
      }
      if (!chosen && !hasDb) {
        chosen = pool.findBest(
          (e) =>
            (e.master.type === EQ_TYPE.DIVE_BOMBER || e.master.type === EQ_TYPE.JET_BOMBER) &&
            canShipEquipItem(ship.masterShip, e.master, false),
          (e) => e.master.diveBomb * 10 + e.master.aa * 2 + e.owned.ace * 3 + e.owned.stars,
        );
      }
      if (!chosen) {
        chosen = pool.findBest(
          (e) =>
            (e.master.type === EQ_TYPE.TORP_BOMBER ||
              e.master.type === EQ_TYPE.DIVE_BOMBER ||
              e.master.type === EQ_TYPE.JET_BOMBER) &&
            canShipEquipItem(ship.masterShip, e.master, false),
          (e) =>
            Math.max(e.master.tp, e.master.diveBomb) * 10 +
            e.master.acc * 2 +
            e.owned.ace * 3 +
            e.owned.stars,
        );
      }
      if (!chosen) {
        chosen = pool.findBest(
          (e) => isCarrierRecon(e.master) && canShipEquipItem(ship.masterShip, e.master, false),
          (e) => e.master.los * 10 + e.master.acc * 2 + e.owned.stars,
        );
      }
      if (chosen) {
        equipInSlot(pool, ship, slotIdx, chosen.owned.instanceId);
        continue;
      }
    }

    // Fallback for 0-plane slot or when no planes remain: Radar or Secondary Gun
    const fallback = pool.findBest(
      (e) =>
        (isRadar(e.master) || e.master.type === EQ_TYPE.SEC_GUN || e.master.type === EQ_TYPE.SEC_GUN_AA) &&
        canShipEquipItem(ship.masterShip, e.master, false),
      (e) => e.master.fp * 4 + e.master.acc * 3 + e.master.los + e.owned.stars,
    );
    if (fallback) {
      equipInSlot(pool, ship, slotIdx, fallback.owned.instanceId);
    }
  }
}

function fillSurfaceOffensiveSlots(ship: MutableShipState, pool: UniqueEquipmentPool): void {
  const stype = normalizeShipType(ship.masterShip.type);

  // Submarines: pure Torpedoes
  if (SUB_TYPES.has(stype)) {
    for (const slotIdx of getOpenMainSlotIndices(ship, 'first')) {
      const torp = pool.findBest(
        (e) => isTorpedo(e.master) && canShipEquipItem(ship.masterShip, e.master, false),
        (e) =>
          (e.master.type === EQ_TYPE.SUB_TORPEDO ? 20 : 0) +
          e.master.tp * 10 +
          e.master.acc * 2 +
          e.owned.stars,
      );
      if (torp) {
        equipInSlot(pool, ship, slotIdx, torp.owned.instanceId);
      }
    }
    return;
  }

  // CLT: Midget Sub first for opening torpedo
  if (stype === 'CLT') {
    const hasMidgetSub = getAllEquippedEntries(ship).some((e) => e.master.type === EQ_TYPE.MIDGET_SUB);
    if (!hasMidgetSub) {
      const openSlots = getOpenMainSlotIndices(ship, 'last');
      if (openSlots.length > 0) {
        const midget = pool.findBest(
          (e) => e.master.type === EQ_TYPE.MIDGET_SUB && canShipEquipItem(ship.masterShip, e.master, false),
          (e) => e.master.tp * 10 + e.owned.stars,
        );
        if (midget) {
          equipInSlot(pool, ship, openSlots[0], midget.owned.instanceId);
        }
      }
    }
  }

  // Night Cut-In role (high-luck DD / CL / CA): 2-3x Torpedoes
  if (ship.role === 'night-ci') {
    let torpCount = getAllEquippedEntries(ship).filter((e) => isTorpedo(e.master)).length;
    for (const slotIdx of getOpenMainSlotIndices(ship, 'first')) {
      if (torpCount < 3) {
        const torp = pool.findBest(
          (e) => e.master.type === EQ_TYPE.TORPEDO && canShipEquipItem(ship.masterShip, e.master, false),
          (e) => e.master.tp * 10 + e.master.acc * 2 + e.owned.stars,
        );
        if (torp) {
          equipInSlot(pool, ship, slotIdx, torp.owned.instanceId);
          torpCount += 1;
          continue;
        }
      }
      const nightUtility = pool.findBest(
        (e) =>
          (e.master.type === EQ_TYPE.SKILLED_LOOKOUT ||
            e.master.type === EQ_TYPE.STAR_SHELL ||
            e.master.type === EQ_TYPE.SEARCHLIGHT_S ||
            isRadar(e.master)) &&
          canShipEquipItem(ship.masterShip, e.master, false),
        (e) => e.master.fp * 3 + e.master.acc * 2 + e.master.los + e.owned.stars,
      );
      if (nightUtility) {
        equipInSlot(pool, ship, slotIdx, nightUtility.owned.instanceId);
      }
    }
    return;
  }

  // Standard surface combatants: 2x Main Gun for Double Attack
  let mainGunCount = getAllEquippedEntries(ship).filter((e) => isMainGun(e.master)).length;
  for (const slotIdx of getOpenMainSlotIndices(ship, 'first')) {
    if (mainGunCount >= 2) break;

    let gun: PoolEntry | null = null;
    if (BB_TYPES.has(stype)) {
      gun = pool.findBest(
        (e) => isLargeMainGun(e.master) && canShipEquipItem(ship.masterShip, e.master, false),
        (e) => e.master.fp * 10 + e.master.acc * 3 + e.owned.stars * 2,
      );
    } else if (CA_TYPES.has(stype) || stype === 'CL' || stype === 'CT' || stype === 'CLT') {
      gun = pool.findBest(
        (e) => e.master.type === EQ_TYPE.MAIN_GUN_M && canShipEquipItem(ship.masterShip, e.master, false),
        (e) => e.master.fp * 10 + e.master.acc * 3 + e.owned.stars * 2,
      );
      if (!gun && (stype === 'CL' || stype === 'CT' || stype === 'CLT')) {
        gun = pool.findBest(
          (e) => isSmallMainGun(e.master) && canShipEquipItem(ship.masterShip, e.master, false),
          (e) => e.master.fp * 10 + e.master.aa * 2 + e.owned.stars * 2,
        );
      }
    } else if (stype === 'DD' || stype === 'DE') {
      gun = pool.findBest(
        (e) => isSmallMainGun(e.master) && canShipEquipItem(ship.masterShip, e.master, false),
        (e) => e.master.fp * 10 + e.master.aa * 2 + e.master.acc * 2 + e.owned.stars * 2,
      );
    }

    if (!gun) break;
    equipInSlot(pool, ship, slotIdx, gun.owned.instanceId);
    mainGunCount += 1;
  }

  // Artillery Spotting Recon Seaplane for BB / CA / CL / AV if ship has an open plane slot
  if (BB_TYPES.has(stype) || CA_TYPES.has(stype) || stype === 'CL' || stype === 'AV') {
    const hasRecon = getAllEquippedEntries(ship).some(
      (e) => isSeaplaneRecon(e.master) || e.master.type === EQ_TYPE.SEAPLANE_BOMBER,
    );
    if (!hasRecon) {
      const planeSlot = getOpenMainSlotIndices(ship, 'smallest').find(
        (idx) => getSlotSize(ship, idx) > 0,
      );
      if (planeSlot !== undefined) {
        const recon = pool.findBest(
          (e) =>
            isSeaplaneRecon(e.master) && canShipEquipItem(ship.masterShip, e.master, false),
          (e) => e.master.los * 8 + e.master.acc * 4 + e.master.fp * 2 + e.owned.stars,
        );
        if (recon) {
          equipInSlot(pool, ship, planeSlot, recon.owned.instanceId);
        }
      }
    }
  }

  // BB / FBB / BBV: AP Shell for APCI / DA bonus
  if (BB_TYPES.has(stype)) {
    const hasAp = getAllEquippedEntries(ship).some((e) => e.master.type === EQ_TYPE.AP_SHELL);
    if (!hasAp) {
      const openSlots = getOpenMainSlotIndices(ship, 'last');
      if (openSlots.length > 0) {
        const apShell = pool.findBest(
          (e) => e.master.type === EQ_TYPE.AP_SHELL && canShipEquipItem(ship.masterShip, e.master, false),
          (e) => e.master.fp * 10 + e.master.acc * 4 + e.owned.stars,
        );
        if (apShell) {
          equipInSlot(pool, ship, openSlots[0], apShell.owned.instanceId);
        }
      }
    }
  }

  // Fill any remaining open main slots with best utility/combat gear (Radar, Torpedo, Sonar, Depth Charge, Secondary, AA Gun)
  for (const slotIdx of getOpenMainSlotIndices(ship, 'first')) {
    const filler = pool.findBest(
      (e) => {
        if (!canShipEquipItem(ship.masterShip, e.master, false)) return false;
        // Avoid adding a 3rd main gun (prevents DA penalty / overweight)
        if (isMainGun(e.master) && mainGunCount >= 2) return false;
        // Avoid wasting turbines/boilers/drums in offensive filler pass
        if (e.master.type === EQ_TYPE.ENGINE || e.master.type === EQ_TYPE.DRUM) return false;
        // Avoid seaplanes in 0-plane slots
        if (
          (isSeaplaneRecon(e.master) ||
            e.master.type === EQ_TYPE.SEAPLANE_BOMBER ||
            e.master.type === EQ_TYPE.SEAPLANE_FIGHTER) &&
          getSlotSize(ship, slotIdx) <= 0
        ) {
          return false;
        }
        return (
          isRadar(e.master) ||
          e.master.type === EQ_TYPE.TORPEDO ||
          e.master.type === EQ_TYPE.TYPE3_SHELL ||
          isSonar(e.master) ||
          isDepthCharge(e.master) ||
          e.master.type === EQ_TYPE.SEC_GUN ||
          e.master.type === EQ_TYPE.SEC_GUN_AA ||
          e.master.type === EQ_TYPE.AA_GUN ||
          e.master.type === EQ_TYPE.SEAPLANE_BOMBER
        );
      },
      (e) => {
        let bonus = 0;
        if (isRadar(e.master)) bonus += 25;
        if (e.master.type === EQ_TYPE.TORPEDO && (stype === 'DD' || stype === 'CL' || stype === 'CLT')) {
          bonus += 20;
        }
        if (e.master.type === EQ_TYPE.SEAPLANE_BOMBER && stype === 'AV') bonus += 30;
        return (
          bonus +
          e.master.fp * 4 +
          e.master.tp * 3 +
          e.master.acc * 3 +
          e.master.aa * 2 +
          e.master.asw * 2 +
          e.master.los +
          e.owned.stars
        );
      },
    );
    if (filler) {
      equipInSlot(pool, ship, slotIdx, filler.owned.instanceId);
    }
  }
}

function fillExSlot(ship: MutableShipState, pool: UniqueEquipmentPool): void {
  if (!ship.ownedShip.hasExSlot || ship.exSlot !== null) return;

  const bestEx = pool.findBest(
    (e) => canShipEquipItem(ship.masterShip, e.master, true),
    (e) => {
      const t = e.master.type;
      let priority = 0;
      if (t === EQ_TYPE.SKILLED_LOOKOUT && ship.role === 'night-ci') {
        priority = 120;
      } else if (t === EQ_TYPE.SMALL_RADAR || t === EQ_TYPE.SUB_RADAR) {
        priority = 90;
      } else if (t === EQ_TYPE.AA_GUN) {
        priority = 80;
      } else if (t === EQ_TYPE.SKILLED_LOOKOUT) {
        priority = 70;
      } else if (t === EQ_TYPE.BULGE_M || t === EQ_TYPE.BULGE_L) {
        priority = 65;
      } else if (t === EQ_TYPE.ENGINE) {
        priority = 50;
      } else if (t === EQ_TYPE.REPAIR) {
        priority = 40;
      } else {
        priority = 10;
      }
      return (
        priority +
        e.master.aa * 2 +
        e.master.fp * 2 +
        e.master.ar * 2 +
        e.master.ev +
        e.master.acc +
        e.owned.stars
      );
    },
  );

  if (bestEx) {
    equipInSlot(pool, ship, 'ex', bestEx.owned.instanceId);
  }
}

function runPass5OffensiveAndExSlots(
  states: MutableShipState[],
  pool: UniqueEquipmentPool,
): void {
  const rolePriority = (role: ShipRole): number => {
    if (role === 'carrier') return 0;
    if (role === 'night-ci' || role === 'torpedo') return 1;
    return 2;
  };

  const ordered = [...states].sort(
    (a, b) => rolePriority(a.role) - rolePriority(b.role) || a.index - b.index,
  );

  for (const ship of ordered) {
    const stype = normalizeShipType(ship.masterShip.type);
    if (CARRIER_TYPES.has(stype)) {
      fillCarrierOffensiveSlots(ship, pool);
    } else {
      fillSurfaceOffensiveSlots(ship, pool);
    }
  }

  // Fill unlocked exSlots across the fleet
  for (const ship of states) {
    fillExSlot(ship, pool);
  }
}

// ---------------------------------------------------------------------------
// Final Plan Assembly & Default Node Formations
// ---------------------------------------------------------------------------

function buildDefaultNodeFormations(mapId: MapId): Record<string, SimFormation> {
  const mapDef = ALL_MAP_ROUTING[mapId];
  const formations: Record<string, SimFormation> = {};
  if (!mapDef) return formations;

  for (const [nodeId, node] of Object.entries(mapDef.nodes)) {
    if (node.defaultFormation !== undefined) {
      formations[nodeId] = node.defaultFormation;
    } else if (node.kind === 'sub') {
      formations[nodeId] = 5; // Line Abreast
    } else if (node.kind === 'air-raid') {
      formations[nodeId] = 3; // Diamond
    } else if (node.kind === 'battle' || node.kind === 'boss' || node.kind === 'night') {
      formations[nodeId] = 1; // Line Ahead
    }
  }

  return formations;
}

/**
 * Solves equipment assignment for a candidate fleet using a 5-pass
 * Constraint-First Greedy Solver over a strict unique equipment pool.
 */
export function solveFleetEquipment(params: SolveFleetEquipmentParams): FleetCandidatePlan {
  const {
    mapId,
    archetype,
    ships,
    ownedEquipment,
    catalog,
    hqLevel,
    targetAirPower,
    constraints,
  } = params;

  const pool = new UniqueEquipmentPool(ownedEquipment, catalog);
  const notes: string[] = [];

  const states: MutableShipState[] = ships.map((s, index) => ({
    index,
    ownedShip: s.ownedShip,
    masterShip: s.masterShip,
    role: s.role,
    slots: Array.from({ length: s.masterShip.slotCount }, () => null),
    exSlot: null,
  }));

  // Execute the 5-pass Constraint-First Greedy Solver
  runPass1RoutingGear(states, pool, archetype, notes);
  runPass2AirPower(states, pool, targetAirPower, notes);
  runPass3LosMargin(states, pool, archetype, hqLevel, notes);
  runPass4OaswAndAaci(states, pool, mapId);
  runPass5OffensiveAndExSlots(states, pool);

  // Recompute accurate per-ship stats and routing metadata
  const equippedShips: EquippedShipPlan[] = [];
  const routingShips: FleetShipRoutingInfo[] = [];
  const shipSpeeds: ShipSpeed[] = [];

  for (const ship of states) {
    const fighterPower = getShipFighterPower(ship);
    const { displayedAsw, canOasw } = getShipDisplayedAswAndOasw(ship);
    const aaciTypes = getShipAaciTypes(ship);
    const effectiveSpeed = getShipEffectiveSpeed(ship);
    shipSpeeds.push(effectiveSpeed);

    const allEquipped = getAllEquippedEntries(ship);
    let drums = 0;
    let daihatsu = 0;
    let hasRadar = false;
    let hasSurfaceRadarFlag = false;
    let hasSeaplane = false;

    for (const { master } of allEquipped) {
      if (master.type === EQ_TYPE.DRUM) drums += 1;
      if (master.type === EQ_TYPE.LANDING_CRAFT || master.type === EQ_TYPE.LANDING_TANK) {
        daihatsu += 1;
      }
      if (isRadar(master) || master.type === EQ_TYPE.SUB_RADAR) hasRadar = true;
      if (isSurfaceRadar(master)) hasSurfaceRadarFlag = true;
      if (master.type === EQ_TYPE.SEAPLANE_BOMBER || master.type === EQ_TYPE.SEAPLANE_FIGHTER) {
        hasSeaplane = true;
      }
    }

    equippedShips.push({
      ownedShip: ship.ownedShip,
      masterShip: ship.masterShip,
      role: ship.role,
      slots: ship.slots.map((entry) => (entry ? entry.owned : null)),
      exSlot: ship.exSlot ? ship.exSlot.owned : null,
      fighterPower,
      displayedAsw,
      canOasw,
      aaciTypes,
      effectiveSpeed,
    });

    routingShips.push({
      masterId: ship.masterShip.id,
      shipType: ship.masterShip.type,
      speed: effectiveSpeed,
      isFlagship: ship.index === 0,
      drums,
      daihatsu,
      hasRadar,
      hasSurfaceRadar: hasSurfaceRadarFlag,
      hasSeaplane,
      isFast: effectiveSpeed >= 10,
    });
  }

  const totalFighterPower = equippedShips.reduce((sum, s) => sum + s.fighterPower, 0);
  const losByCn: Record<1 | 2 | 3 | 4, number> = {
    1: computeFleetLos(states, hqLevel, 1),
    2: computeFleetLos(states, hqLevel, 2),
    3: computeFleetLos(states, hqLevel, 3),
    4: computeFleetLos(states, hqLevel, 4),
  };
  const fleetSpeed = calculateFleetSpeed(shipSpeeds).speed;

  const routing = evaluateMapRoute(mapId, {
    ships: routingShips,
    losByCn,
    hqLevel,
    phase: constraints?.phase ?? archetype.phase,
  });

  const plan: FleetCandidatePlan = {
    id: `${mapId}:${archetype.id}:${ships.map((s) => s.ownedShip.instanceId).join('-')}`,
    mapId,
    archetypeId: archetype.id,
    archetypeLabel: archetype.label,
    ships: equippedShips,
    totalFighterPower,
    targetAirPower,
    losByCn,
    fleetSpeed,
    routing,
    nodeFormations: buildDefaultNodeFormations(mapId),
    notes,
  };

  assertUniqueEquipment(plan);
  return plan;
}

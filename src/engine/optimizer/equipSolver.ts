/**
 * Constraint-First Unique Equipment Solver for KC Fleet Builder.
 *
 * Assigns player-owned equipment instances (`OwnedEquipment.instanceId`) to a
 * candidate fleet over a strict unique-item inventory pool: once an equipment
 * instance is assigned to a main slot or exSlot, it is removed from the pool
 * so zero duplicate `instanceId`s can ever occur.
 *
 * Pass ordering (Phase 8):
 *   1. Routing gear (speed boost, drums, required surface radars)
 *   2. Adaptive Air Power (carriers + Ise/Hyuuga K2 first, then SPF respecting core slots)
 *   3. Combat roles & core loadouts (full/hybrid OASW, AACI, Midget Subs, CV/Surface DA+AS)
 *   4. e33 LoS margin (after AS recons & bombers are placed, max 1 radar per ship)
 *   5. Filler slots & Reinforcement Expansions (strict caps, no duplicate radars/midget subs)
 */

import {
  detectSpecialTouchSetup,
  getMapMetaProfile,
  isAntiInstallationMap,
} from '../../data/kcnavMeta';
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
  EquipmentMode,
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
  AVIATION_PERSONNEL: 35,
  AAFD: 36,
  GROUND_ROCKET: 37,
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
  AA_GUN: 7,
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
const GROUND_ROCKET_SHIPS = new Set([
  'DD', 'CL', 'CLT', 'CT', 'CA', 'CAV', 'BBV', 'AV', 'LHA', 'AO', 'SS', 'SSV',
]);
const BULGE_M_SHIPS = new Set(['CA', 'CAV', 'CL', 'CVL', 'AV', 'AR', 'AS', 'LHA']);
const BULGE_L_SHIPS = new Set(['BB', 'FBB', 'BBV', 'CV', 'CVB']);
const TYPE3_SHELL_SHIPS = new Set(['BB', 'FBB', 'BBV', 'CA', 'CAV']);
const SEARCHLIGHT_S_SHIPS = new Set(['DD', 'CL', 'CA', 'CAV', 'BB', 'FBB', 'BBV', 'AV']);
const STAR_SHELL_SHIPS = new Set(['DD', 'CL', 'CLT', 'CT', 'CA', 'CAV', 'BB', 'FBB', 'BBV', 'AV']);

/** Authentic DLC/Amphibious-Tank capable DD/CL IDs used for proactive anti-install loadout selection. */
const DLC_PROACTIVE_DD_CL_IDS = new Set([
  961, 656, 1035, 1040, 464, 470, 147, 463, 468, 199, 490, 489, 568, 434, 435,
  418, 548, 951, 623, 488, 668, 662, 200, 478, 487,
]);

const SPF_CAPABLE_TYPES = new Set(['BBV', 'CAV', 'AV', 'SSV']);
const SPF_CAPABLE_SHIP_IDS = new Set([541, 573, 546, 911, 916, 488, 547, 652, 668, 496, 361]);

const SEABOMBER_CAPABLE_TYPES = new Set(['BBV', 'CAV', 'AV', 'SSV']);
const SEABOMBER_CAPABLE_SHIP_IDS = new Set([488, 547, 652, 668, 496, 361]);

/** Exact Midget Sub rules (Dec 2026 wikiwiki.jp/kancolle/甲標的 甲型). */
const MIDGET_SUB_EXCLUDED_AV_IDS = new Set([445, 450, 491, 372]);
const MIDGET_SUB_EXCLUDED_SUB_IDS = new Set([539, 605, 530]);
const MIDGET_SUB_CAPABLE_SHIP_IDS = new Set([200, 488, 750, 623, 657, 668, 751, 506, 507, 753]);

/** Destroyers allowed to carry Large Radars (type 13). */
const LARGE_RADAR_DD_SCLASSES = new Set([54]);
const LARGE_RADAR_DD_IDS = new Set([470, 961, 1035, 1040, 395, 967]);

/** Ships allowed to carry Large Radar II (type 93) in ExSlot. */
const EX_LARGE_RADAR_II_IDS = new Set([148, 546, 911, 916, 541, 573, 553, 554]);

const EX_RADAR_SCLASSES = new Set([54, 91, 99]);
const EX_RADAR_SHIP_IDS = new Set([
  145, 961, 464, 470, 656, 428, 541, 573, 546, 911, 916,
  553, 554, 591, 592, 593, 694, 501, 506, 507, 663, 668, 662,
  622, 623, 624, 200, 488, 750, 751, 963, 968, 1035, 1040,
]);

/** Exotic Kai Ni+ special ship sets. */
const ISE_HYUUGA_K2_IDS = new Set([553, 554]);
const YUUBARI_K2_IDS = new Set([622, 623, 624]);
const EX_8CM_HA_IDS = new Set([66, 220, 475]);
const EX_8CM_HA_SHIP_IDS = new Set([488, 750, 501, 502, 503, 504, 506, 507]);
const EX_8CM_HA_SHIP_TYPES = new Set(['CT', 'AR', 'AS']);
const EX_DECK_PERSONNEL_IDS = new Set([402, 477, 478]);

const ATLANTA_DP_GFCS_ID = 363;
const ATLANTA_DP_ID = 362;
const GFCS_MK37_ID = 307;
const FLETCHER_PREFERRED_HA_IDS = new Set([308, 313, 284]);

const LEGACY_PURE_DC_IDS = new Set([226, 227, 378, 439, 488]);

const AIRCRAFT_EQUIP_TYPES = new Set<number>([
  EQ_TYPE.FIGHTER,
  EQ_TYPE.DIVE_BOMBER,
  EQ_TYPE.TORP_BOMBER,
  EQ_TYPE.CARRIER_RECON,
  EQ_TYPE.CARRIER_RECON_II,
  EQ_TYPE.RECON_SEAPLANE,
  EQ_TYPE.SEAPLANE_BOMBER,
  EQ_TYPE.SEAPLANE_FIGHTER,
  EQ_TYPE.AUTOGYRO,
  EQ_TYPE.ASW_PATROL,
  EQ_TYPE.JET_BOMBER,
]);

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
// Equipment & Ship Classification Helpers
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

function canEquipMidgetSub(masterShip: MasterShip): boolean {
  const stype = normalizeShipType(masterShip.type);
  if (stype === 'CLT') return true;
  if (stype === 'AV') return !MIDGET_SUB_EXCLUDED_AV_IDS.has(masterShip.id);
  if (SUB_TYPES.has(stype)) return !MIDGET_SUB_EXCLUDED_SUB_IDS.has(masterShip.id);
  return MIDGET_SUB_CAPABLE_SHIP_IDS.has(masterShip.id);
}

function canEquipEx8cmHa(masterShip: MasterShip): boolean {
  const stype = normalizeShipType(masterShip.type);
  return (
    masterShip.sclass === 41 ||
    EX_8CM_HA_SHIP_IDS.has(masterShip.id) ||
    EX_8CM_HA_SHIP_TYPES.has(stype)
  );
}

function isAntiInstallationLandingCraft(equip: MasterEquipment): boolean {
  if (equip.type !== EQ_TYPE.LANDING_CRAFT) return false;
  if (equip.id === 68 || equip.id === 193) return false;
  const n = equip.name.toLowerCase();
  return (
    equip.id === 166 ||
    equip.id === 230 ||
    equip.id === 355 ||
    equip.id === 408 ||
    equip.id === 409 ||
    equip.id === 436 ||
    n.includes('tank') ||
    n.includes('t89') ||
    n.includes('11th') ||
    n.includes('m4a1') ||
    n.includes('panzer') ||
    n.includes('armored') ||
    n.includes('armed')
  );
}

function isAntiInstallationWeapon(equip: MasterEquipment): boolean {
  return (
    isAntiInstallationLandingCraft(equip) ||
    equip.type === EQ_TYPE.LANDING_TANK ||
    equip.type === EQ_TYPE.GROUND_ROCKET
  );
}

function canProactivelyEquipAntiInstallDlc(masterShip: MasterShip): boolean {
  const stype = normalizeShipType(masterShip.type);
  if (stype === 'AV' || stype === 'LHA' || stype === 'AO' || stype === 'CAV' || stype === 'SSV') {
    return true;
  }
  return DLC_PROACTIVE_DD_CL_IDS.has(masterShip.id);
}

function isAntiGroundDiveBomber(equip: MasterEquipment): boolean {
  if (equip.type !== EQ_TYPE.DIVE_BOMBER && equip.type !== EQ_TYPE.JET_BOMBER) return false;
  const n = equip.name.toLowerCase();
  return (
    n.includes('suisei') ||
    n.includes('f4u-1d') ||
    n.includes('fm-2') ||
    n.includes('ju 87c') ||
    n.includes('au-1') ||
    n.includes('type 3 cluster')
  );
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

function isAnyRadar(equip: MasterEquipment): boolean {
  return isRadar(equip) || equip.type === EQ_TYPE.SUB_RADAR;
}

function isSurfaceRadar(equip: MasterEquipment): boolean {
  return isRadar(equip) && equip.los >= 5;
}

function isAirRadar(equip: MasterEquipment): boolean {
  return isRadar(equip) && (equip.atype === ATYPE.AIR_RADAR || equip.aa >= 2);
}

function isHighAngleGun(equip: MasterEquipment): boolean {
  return (
    equip.atype === ATYPE.HA_GUN ||
    equip.atype === ATYPE.HA_GUN_BUILT_IN_AAFD ||
    equip.type === EQ_TYPE.MAIN_GUN_S_AA ||
    equip.type === EQ_TYPE.SEC_GUN_AA
  );
}

function isBuiltInAafdHaGun(equip: MasterEquipment): boolean {
  return equip.atype === ATYPE.HA_GUN_BUILT_IN_AAFD;
}

function isSeparateAafd(equip: MasterEquipment): boolean {
  return !isHighAngleGun(equip) && (equip.type === EQ_TYPE.AAFD || equip.atype === ATYPE.AAFD);
}

function isConcentratedAaGun(equip: MasterEquipment): boolean {
  return equip.isConcentratedAa === true || (equip.type === EQ_TYPE.AA_GUN && equip.aa >= 9);
}

function isSmallSonar(equip: MasterEquipment): boolean {
  return equip.type === EQ_TYPE.SMALL_SONAR;
}

function isSonar(equip: MasterEquipment): boolean {
  return equip.type === EQ_TYPE.SMALL_SONAR || equip.type === EQ_TYPE.LARGE_SONAR;
}

function isDepthCharge(equip: MasterEquipment): boolean {
  return equip.type === EQ_TYPE.DEPTH_CHARGE;
}

function isDepthChargeProjector(equip: MasterEquipment): boolean {
  return (
    equip.type === EQ_TYPE.DEPTH_CHARGE &&
    (equip.isDCProjector === true ||
      (equip.isDCProjector === undefined &&
        equip.isDCOnly !== true &&
        equip.btype !== 13 &&
        !LEGACY_PURE_DC_IDS.has(equip.id) &&
        equip.id !== 346 &&
        equip.id !== 347))
  );
}

function isPureDepthCharge(equip: MasterEquipment): boolean {
  return (
    equip.type === EQ_TYPE.DEPTH_CHARGE &&
    (equip.isDCOnly === true || equip.btype === 13 || LEGACY_PURE_DC_IDS.has(equip.id))
  );
}

function isHeavyCruiserGun(equip: MasterEquipment): boolean {
  return (
    equip.type === EQ_TYPE.MAIN_GUN_M &&
    /20\.3cm|203mm|8inch|skc34/i.test(equip.name)
  );
}

function isAircraftEquipment(equip: MasterEquipment): boolean {
  return AIRCRAFT_EQUIP_TYPES.has(equip.type);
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

function isSecondaryGun(equip: MasterEquipment): boolean {
  return equip.type === EQ_TYPE.SEC_GUN || equip.type === EQ_TYPE.SEC_GUN_AA;
}

function isCarrierRecon(equip: MasterEquipment): boolean {
  return equip.type === EQ_TYPE.CARRIER_RECON || equip.type === EQ_TYPE.CARRIER_RECON_II;
}

function isSaiun(equip: MasterEquipment): boolean {
  return (
    equip.noRedT === true ||
    equip.id === 54 ||
    equip.id === 212 ||
    equip.id === 273 ||
    equip.name.toLowerCase().includes('saiun')
  );
}

function isNightScout(equip: MasterEquipment): boolean {
  return equip.isNightScout === true || equip.id === 102 || equip.name.toLowerCase().includes('night recon');
}

function isSeaplaneRecon(equip: MasterEquipment): boolean {
  return equip.type === EQ_TYPE.RECON_SEAPLANE;
}

function isTorpedo(equip: MasterEquipment): boolean {
  return equip.type === EQ_TYPE.TORPEDO || equip.type === EQ_TYPE.SUB_TORPEDO;
}

function isSearchlight(equip: MasterEquipment): boolean {
  return equip.type === EQ_TYPE.SEARCHLIGHT_S || equip.type === EQ_TYPE.SEARCHLIGHT_L;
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
        return (
          !isSub &&
          ((masterShip.sclass !== null && EX_RADAR_SCLASSES.has(masterShip.sclass)) ||
            EX_RADAR_SHIP_IDS.has(masterShip.id))
        );
      case EQ_TYPE.LARGE_RADAR_II:
        return EX_LARGE_RADAR_II_IDS.has(masterShip.id);
      case EQ_TYPE.SUB_RADAR:
        return isSub;
      case EQ_TYPE.SEC_GUN:
      case EQ_TYPE.SEC_GUN_AA:
        return EX_8CM_HA_IDS.has(equip.id) && canEquipEx8cmHa(masterShip);
      case EQ_TYPE.AVIATION_PERSONNEL:
        return CARRIER_TYPES.has(stype) && EX_DECK_PERSONNEL_IDS.has(equip.id);
      default:
        return false;
    }
  }

  switch (equip.type) {
    case EQ_TYPE.MAIN_GUN_S:
    case EQ_TYPE.MAIN_GUN_S_AA:
      return SMALL_MAIN_GUN_SHIPS.has(stype);
    case EQ_TYPE.MAIN_GUN_M:
      if (stype === 'CLT' && isHeavyCruiserGun(equip)) return false;
      return MED_MAIN_GUN_SHIPS.has(stype);
    case EQ_TYPE.MAIN_GUN_L:
    case EQ_TYPE.MAIN_GUN_XL:
      return BB_TYPES.has(stype);
    case EQ_TYPE.SEC_GUN:
    case EQ_TYPE.SEC_GUN_AA:
      if (YUUBARI_K2_IDS.has(masterShip.id)) return false;
      return SEC_GUN_SHIPS.has(stype);
    case EQ_TYPE.TORPEDO:
      return TORPEDO_SHIPS.has(stype);
    case EQ_TYPE.SUB_TORPEDO:
      return isSub;
    case EQ_TYPE.FIGHTER:
    case EQ_TYPE.DIVE_BOMBER:
      return CARRIER_TYPES.has(stype) || ISE_HYUUGA_K2_IDS.has(masterShip.id);
    case EQ_TYPE.TORP_BOMBER:
    case EQ_TYPE.CARRIER_RECON:
    case EQ_TYPE.CARRIER_RECON_II:
      return CARRIER_TYPES.has(stype);
    case EQ_TYPE.JET_BOMBER:
      return stype === 'CVB' || stype === 'CV';
    case EQ_TYPE.RECON_SEAPLANE:
      if (YUUBARI_K2_IDS.has(masterShip.id)) return false;
      return SEAPLANE_SHIPS.has(stype);
    case EQ_TYPE.SEAPLANE_BOMBER:
      if (YUUBARI_K2_IDS.has(masterShip.id)) return false;
      return SEABOMBER_CAPABLE_TYPES.has(stype) || SEABOMBER_CAPABLE_SHIP_IDS.has(masterShip.id);
    case EQ_TYPE.SEAPLANE_FIGHTER:
      if (YUUBARI_K2_IDS.has(masterShip.id)) return false;
      return SPF_CAPABLE_TYPES.has(stype) || SPF_CAPABLE_SHIP_IDS.has(masterShip.id);
    case EQ_TYPE.SMALL_RADAR:
      return !isSub;
    case EQ_TYPE.LARGE_RADAR:
      return (
        (LARGE_RADAR_SHIPS.has(stype) && masterShip.id !== 623) ||
        (masterShip.sclass !== null && LARGE_RADAR_DD_SCLASSES.has(masterShip.sclass)) ||
        LARGE_RADAR_DD_IDS.has(masterShip.id)
      );
    case EQ_TYPE.LARGE_RADAR_II:
      return BB_TYPES.has(stype);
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
    case EQ_TYPE.AVIATION_PERSONNEL:
      return (
        CARRIER_TYPES.has(stype) ||
        ISE_HYUUGA_K2_IDS.has(masterShip.id) ||
        stype === 'CAV' ||
        stype === 'AV'
      );
    case EQ_TYPE.AP_SHELL:
      return BB_TYPES.has(stype);
    case EQ_TYPE.TYPE3_SHELL:
      return TYPE3_SHELL_SHIPS.has(stype);
    case EQ_TYPE.DRUM:
      return DRUM_SHIPS.has(stype);
    case EQ_TYPE.LANDING_CRAFT:
    case EQ_TYPE.LANDING_TANK:
      return LANDING_CRAFT_SHIPS.has(stype);
    case EQ_TYPE.GROUND_ROCKET:
      return GROUND_ROCKET_SHIPS.has(stype);
    case EQ_TYPE.ENGINE:
    case EQ_TYPE.REPAIR:
    case EQ_TYPE.RATION:
      return true;
    case EQ_TYPE.MIDGET_SUB:
      return canEquipMidgetSub(masterShip);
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

function violatesSlotRestriction(
  masterShip: MasterShip,
  slotIdx: number,
  equipType: number,
): boolean {
  const slotKey = String(slotIdx + 1);
  if (masterShip.excludeEquip?.[slotKey]?.includes(equipType)) {
    return true;
  }
  const onlyList = masterShip.onlyEquip?.[slotKey];
  if (onlyList && !onlyList.includes(equipType)) {
    return true;
  }
  return false;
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
   * Returns a previously taken item back to the pool (used for rollback / upgrades).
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
    masterId: master.id,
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

function canEquipInMainSlot(
  ship: MutableShipState,
  slotIdx: number,
  equip: MasterEquipment,
): boolean {
  if (!canShipEquipItem(ship.masterShip, equip, false)) return false;
  if (violatesSlotRestriction(ship.masterShip, slotIdx, equip.type)) return false;
  if (isAircraftEquipment(equip) && getSlotSize(ship, slotIdx) <= 0) return false;
  return true;
}

function countShipRadars(ship: MutableShipState): number {
  return getAllEquippedEntries(ship).filter((e) => isAnyRadar(e.master)).length;
}

function countFleetSaiun(states: readonly MutableShipState[]): number {
  let count = 0;
  for (const ship of states) {
    for (const entry of getAllEquippedEntries(ship)) {
      if (isSaiun(entry.master)) count += 1;
    }
  }
  return count;
}

function countFleetNightScouts(states: readonly MutableShipState[]): number {
  let count = 0;
  for (const ship of states) {
    for (const entry of getAllEquippedEntries(ship)) {
      if (isNightScout(entry.master)) count += 1;
    }
  }
  return count;
}

function countFleetStarShells(states: readonly MutableShipState[]): number {
  let count = 0;
  for (const ship of states) {
    for (const entry of getAllEquippedEntries(ship)) {
      if (entry.master.type === EQ_TYPE.STAR_SHELL) count += 1;
    }
  }
  return count;
}

function countFleetSearchlights(states: readonly MutableShipState[]): number {
  let count = 0;
  for (const ship of states) {
    for (const entry of getAllEquippedEntries(ship)) {
      if (isSearchlight(entry.master)) count += 1;
    }
  }
  return count;
}

function countShipCarrierRecons(ship: MutableShipState): number {
  let count = 0;
  for (const entry of getAllEquippedEntries(ship)) {
    if (isCarrierRecon(entry.master)) count += 1;
  }
  return count;
}

function hasBomberEquipped(ship: MutableShipState): boolean {
  return getAllEquippedEntries(ship).some(
    (e) =>
      e.master.type === EQ_TYPE.TORP_BOMBER ||
      e.master.type === EQ_TYPE.DIVE_BOMBER ||
      e.master.type === EQ_TYPE.JET_BOMBER,
  );
}

function countOpenPlaneSlots(ship: MutableShipState): number {
  let count = 0;
  for (let i = 0; i < ship.slots.length; i += 1) {
    if (ship.slots[i] === null && getSlotSize(ship, i) > 0) count += 1;
  }
  return count;
}

function isSubBossMap(mapId: MapId, phase?: number): boolean {
  return mapId === '1-5' || mapId === '7-1' || (mapId === '7-2' && phase === 1);
}

function hasSubNodesOnMap(mapId: MapId): boolean {
  const def = ALL_MAP_ROUTING[mapId];
  if (!def) return false;
  return Object.values(def.nodes).some((n) => n.kind === 'sub');
}

function hasAirThreatOnMap(mapId: MapId, targetAirPower: number): boolean {
  if (targetAirPower > 0) return true;
  const def = ALL_MAP_ROUTING[mapId];
  if (!def) return false;
  return Object.values(def.nodes).some((n) => n.kind === 'air-raid' || n.kind === 'air-battle');
}

function equipInSlot(
  pool: UniqueEquipmentPool,
  ship: MutableShipState,
  slotIdx: number | 'ex',
  instanceId: number,
): PoolEntry {
  const entry = pool.take(instanceId);
  if (slotIdx !== 'ex' && isAircraftEquipment(entry.master) && getSlotSize(ship, slotIdx) <= 0) {
    pool.release(entry);
    throw new Error(
      `Cannot place aircraft ${entry.master.name} into 0-plane slot ${slotIdx} on ${ship.masterShip.name}`,
    );
  }
  if (slotIdx === 'ex') {
    ship.exSlot = entry;
  } else {
    ship.slots[slotIdx] = entry;
  }
  return entry;
}

function equipCarrierReconInSmallestSlot(
  pool: UniqueEquipmentPool,
  ship: MutableShipState,
  openSlotIdx: number,
  instanceId: number,
): PoolEntry {
  const openSize = getSlotSize(ship, openSlotIdx);
  let smallestFighterIdx = -1;
  let smallestFighterSize = openSize;

  for (let i = 0; i < ship.slots.length; i += 1) {
    const existing = ship.slots[i];
    if (!existing || existing.master.type !== EQ_TYPE.FIGHTER) continue;
    const size = getSlotSize(ship, i);
    if (size > 0 && size < smallestFighterSize) {
      smallestFighterSize = size;
      smallestFighterIdx = i;
    }
  }

  if (smallestFighterIdx >= 0 && ship.slots[openSlotIdx] === null) {
    const movedFighter = ship.slots[smallestFighterIdx];
    ship.slots[openSlotIdx] = movedFighter;
    ship.slots[smallestFighterIdx] = null;
    return equipInSlot(pool, ship, smallestFighterIdx, instanceId);
  }

  return equipInSlot(pool, ship, openSlotIdx, instanceId);
}

// ---------------------------------------------------------------------------
// Pass 1: Routing Gear (Speed Boost, Drums, Required Surface Radars)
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
        if (
          ship.ownedShip.hasExSlot &&
          ship.exSlot === null &&
          canShipEquipItem(ship.masterShip, turbine.master, true)
        ) {
          placed.push({ slot: 'ex', entry: equipInSlot(pool, ship, 'ex', turbine.owned.instanceId) });
        } else {
          const openSlots = getOpenMainSlotIndices(ship, 'last');
          if (openSlots.length > 0 && canEquipInMainSlot(ship, openSlots[0], turbine.master)) {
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
            const legalSlot = openSlots.find((idx) => canEquipInMainSlot(ship, idx, boiler.master));
            if (legalSlot === undefined) break;
            placed.push({
              slot: legalSlot,
              entry: equipInSlot(pool, ship, legalSlot, boiler.owned.instanceId),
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
    const drumShipOrder = [...states].sort((a, b) => {
      const aTrans = a.role === 'transport' ? 0 : 1;
      const bTrans = b.role === 'transport' ? 0 : 1;
      return aTrans - bTrans || a.index - b.index;
    });

    let progress = true;
    while (equippedDrums < minDrums && progress) {
      progress = false;
      for (const ship of drumShipOrder) {
        if (equippedDrums >= minDrums) break;
        const openSlots = getOpenMainSlotIndices(ship, 'last');
        const drum = pool.findBest(
          (e) =>
            e.master.type === EQ_TYPE.DRUM &&
            openSlots.some((idx) => canEquipInMainSlot(ship, idx, e.master)),
          (e) => e.owned.instanceId * -1,
        );
        if (!drum) break;
        const legalSlot = openSlots.find((idx) => canEquipInMainSlot(ship, idx, drum.master));
        if (legalSlot === undefined) continue;

        equipInSlot(pool, ship, legalSlot, drum.owned.instanceId);
        equippedDrums += 1;
        progress = true;
      }
    }

    if (equippedDrums < minDrums) {
      notes.push(`Drum shortfall: equipped ${equippedDrums} / required ${minDrums}.`);
    }
  }

  // 1c. Required Surface Radars (LOS >= 5, strictly max 1 radar per ship)
  const minSurfaceRadars = archetype.minSurfaceRadars ?? 0;
  if (minSurfaceRadars > 0) {
    let shipsWithSurfaceRadar = 0;

    for (const ship of states) {
      if (shipsWithSurfaceRadar >= minSurfaceRadars) break;
      const alreadyHasSurface = getAllEquippedEntries(ship).some((e) => isSurfaceRadar(e.master));
      if (alreadyHasSurface) {
        shipsWithSurfaceRadar += 1;
        continue;
      }
      if (countShipRadars(ship) >= 1) continue;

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

      const isCarrier = CARRIER_TYPES.has(normalizeShipType(ship.masterShip.type));
      const allowedSlots = isCarrier
        ? openSlots.filter((idx) => getSlotSize(ship, idx) <= 0)
        : openSlots;
      if (allowedSlots.length === 0) continue;

      const mainRadar = pool.findBest(
        (e) =>
          isSurfaceRadar(e.master) &&
          allowedSlots.some((idx) => canEquipInMainSlot(ship, idx, e.master)),
        (e) => e.master.fp * 3 + e.master.acc * 2 + e.master.los + e.owned.stars,
      );
      if (mainRadar) {
        const chosenSlot = allowedSlots.find((idx) => canEquipInMainSlot(ship, idx, mainRadar.master));
        if (chosenSlot !== undefined) {
          equipInSlot(pool, ship, chosenSlot, mainRadar.owned.instanceId);
          shipsWithSurfaceRadar += 1;
        }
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
// Pass 2: Adaptive Air Power (Carriers/Ise K2 first, then SPF respecting core)
// ---------------------------------------------------------------------------

function getSurfaceSpfBudget(ship: MutableShipState, hasCarriers: boolean): {
  reservedCoreSlots: number;
  maxSpfSlots: number;
} {
  const stype = normalizeShipType(ship.masterShip.type);
  if (stype === 'AV') {
    return {
      reservedCoreSlots: canEquipMidgetSub(ship.masterShip) ? 1 : 0,
      maxSpfSlots: ship.masterShip.slotCount,
    };
  }
  if (BB_TYPES.has(stype)) {
    return {
      reservedCoreSlots: 3, // 2 Main Guns + 1 Recon
      maxSpfSlots: Math.max(0, ship.masterShip.slotCount - 3),
    };
  }
  if (stype === 'CAV') {
    if (canEquipMidgetSub(ship.masterShip)) {
      return { reservedCoreSlots: 3, maxSpfSlots: 1 }; // 2 Main Guns + Midget Sub
    }
    return { reservedCoreSlots: 2, maxSpfSlots: hasCarriers ? 1 : 2 };
  }
  if (stype === 'CL') {
    return {
      reservedCoreSlots: canEquipMidgetSub(ship.masterShip) ? 3 : 2,
      maxSpfSlots: hasCarriers ? 0 : 1,
    };
  }
  return { reservedCoreSlots: 2, maxSpfSlots: 1 };
}

function runPass2AirPower(
  states: MutableShipState[],
  pool: UniqueEquipmentPool,
  targetAirPower: number,
  notes: string[],
): void {
  if (targetAirPower <= 0) return;

  interface AirSlotCandidate {
    ship: MutableShipState;
    slotIdx: number;
    slotSize: number;
    isCarrier: boolean;
    isCarrierLargestSlot: boolean;
  }

  const hasCarriers = states.some((s) => CARRIER_TYPES.has(normalizeShipType(s.masterShip.type)));

  // Phase 2a: Carriers (CV/CVB/CVL) + Ise/Hyuuga K2 fighter slots (slots 3-5)
  const fighterCandidates: AirSlotCandidate[] = [];
  for (const ship of states) {
    const stype = normalizeShipType(ship.masterShip.type);
    const isCarrier = CARRIER_TYPES.has(stype);
    const isIseK2 = ISE_HYUUGA_K2_IDS.has(ship.masterShip.id);
    if (!isCarrier && !isIseK2) continue;

    let largestCarrierSlotIdx = -1;
    if (isCarrier) {
      let maxSlotSize = 0;
      for (let i = 0; i < ship.slots.length; i += 1) {
        if (ship.slots[i] !== null) continue;
        const size = getSlotSize(ship, i);
        if (size > maxSlotSize) {
          maxSlotSize = size;
          largestCarrierSlotIdx = i;
        }
      }
    }

    for (let i = 0; i < ship.slots.length; i += 1) {
      if (ship.slots[i] !== null) continue;
      if (isIseK2 && i < 2) continue; // Reserve slots 1-2 for main guns
      const slotSize = getSlotSize(ship, i);
      if (slotSize <= 0) continue;
      fighterCandidates.push({
        ship,
        slotIdx: i,
        slotSize,
        isCarrier,
        isCarrierLargestSlot: isCarrier && i === largestCarrierSlotIdx,
      });
    }
  }

  fighterCandidates.sort((a, b) => {
    if (a.isCarrierLargestSlot !== b.isCarrierLargestSlot) {
      return a.isCarrierLargestSlot ? 1 : -1;
    }
    if (a.slotSize !== b.slotSize) return a.slotSize - b.slotSize;
    if (a.isCarrier !== b.isCarrier) return a.isCarrier ? 1 : -1;
    return a.ship.index - b.ship.index || b.slotIdx - a.slotIdx;
  });

  for (const cand of fighterCandidates) {
    if (getFleetFighterPower(states) >= targetAirPower) break;

    const bestFighter = pool.findBest(
      (e) =>
        e.master.type === EQ_TYPE.FIGHTER &&
        canEquipInMainSlot(cand.ship, cand.slotIdx, e.master),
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

  if (getFleetFighterPower(states) >= targetAirPower) return;

  // Phase 2b: Seaplane Fighters (SPF) on SPF-capable surface ships respecting core slots
  const spfCandidates: Array<{
    ship: MutableShipState;
    slotIdx: number;
    slotSize: number;
    reservedCoreSlots: number;
    maxSpfSlots: number;
  }> = [];

  for (const ship of states) {
    const stype = normalizeShipType(ship.masterShip.type);
    if (CARRIER_TYPES.has(stype)) continue;
    const isSpfCapable = SPF_CAPABLE_TYPES.has(stype) || SPF_CAPABLE_SHIP_IDS.has(ship.masterShip.id);
    if (!isSpfCapable) continue;

    const { reservedCoreSlots, maxSpfSlots } = getSurfaceSpfBudget(ship, hasCarriers);
    if (maxSpfSlots <= 0) continue;

    const openMainCount = getOpenMainSlotIndices(ship, 'first').length;
    if (openMainCount <= reservedCoreSlots) continue;

    for (let i = 0; i < ship.slots.length; i += 1) {
      if (ship.slots[i] !== null) continue;
      if (BB_TYPES.has(stype) && i < 2) continue; // Keep BB/FBB/BBV main gun slots clean
      const slotSize = getSlotSize(ship, i);
      if (slotSize <= 0) continue;
      spfCandidates.push({ ship, slotIdx: i, slotSize, reservedCoreSlots, maxSpfSlots });
    }
  }

  if (fighterCandidates.length === 0 && spfCandidates.length === 0) {
    notes.push(
      `Skipped air power pass (target ${targetAirPower}): fleet has no carriers or seaplane-fighter-capable ships with plane slots.`,
    );
    return;
  }

  // Sort smallest surface slots first (unless AV has larger slots that yield much better FP)
  spfCandidates.sort((a, b) => {
    const aAv = normalizeShipType(a.ship.masterShip.type) === 'AV' ? 0 : 1;
    const bAv = normalizeShipType(b.ship.masterShip.type) === 'AV' ? 0 : 1;
    return aAv - bAv || b.slotSize - a.slotSize || a.ship.index - b.ship.index || b.slotIdx - a.slotIdx;
  });

  // On 0-carrier fleets facing very high air targets, skip SPF if unattainable (<45% of target)
  if (!hasCarriers && targetAirPower > 160 && spfCandidates.length > 0) {
    const availableSpfs = [...pool.values()]
      .filter((e) => e.master.type === EQ_TYPE.SEAPLANE_FIGHTER)
      .sort((a, b) => b.master.aa - a.master.aa || b.owned.ace - a.owned.ace || b.owned.stars - a.owned.stars);

    const simUsedByShip = new Map<number, number>();
    const simOpenByShip = new Map<number, number>();
    for (const s of states) {
      simOpenByShip.set(s.index, getOpenMainSlotIndices(s, 'first').length);
      simUsedByShip.set(s.index, 0);
    }

    let potentialFp = getFleetFighterPower(states);
    let spfIdx = 0;
    for (const cand of spfCandidates) {
      if (spfIdx >= availableSpfs.length) break;
      const used = simUsedByShip.get(cand.ship.index) ?? 0;
      const openCount = simOpenByShip.get(cand.ship.index) ?? 0;
      if (used >= cand.maxSpfSlots || openCount - used <= cand.reservedCoreSlots) continue;
      const spf = availableSpfs[spfIdx]!;
      if (!canEquipInMainSlot(cand.ship, cand.slotIdx, spf.master)) continue;
      potentialFp += calculateSlotFighterPower({
        aa: spf.master.aa,
        slotSize: cand.slotSize,
        equipType: spf.master.type,
        stars: spf.owned.stars,
        ace: spf.owned.ace,
      });
      simUsedByShip.set(cand.ship.index, used + 1);
      spfIdx += 1;
    }

    if (potentialFp < Math.floor(targetAirPower * 0.45)) {
      notes.push(
        `Skipped SPF allocation (target ${targetAirPower}): max achievable ${potentialFp} is below 45% threshold.`,
      );
      return;
    }
  }

  const placedSpfByShip = new Map<number, number>();
  for (const cand of spfCandidates) {
    if (getFleetFighterPower(states) >= targetAirPower) break;

    const alreadyPlaced = placedSpfByShip.get(cand.ship.index) ?? 0;
    const openNow = getOpenMainSlotIndices(cand.ship, 'first').length;
    if (alreadyPlaced >= cand.maxSpfSlots || openNow <= cand.reservedCoreSlots) {
      continue;
    }

    const bestSpf = pool.findBest(
      (e) =>
        e.master.type === EQ_TYPE.SEAPLANE_FIGHTER &&
        canEquipInMainSlot(cand.ship, cand.slotIdx, e.master),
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
    if (!bestSpf) continue;
    equipInSlot(pool, cand.ship, cand.slotIdx, bestSpf.owned.instanceId);
    placedSpfByShip.set(cand.ship.index, alreadyPlaced + 1);
  }

  const achieved = getFleetFighterPower(states);
  if (achieved < targetAirPower) {
    notes.push(`Air power below target: achieved ${achieved} / target ${targetAirPower}.`);
  }
}

// ---------------------------------------------------------------------------
// Pass 3: Combat Roles & Core Loadouts (OASW, AACI, Midget Subs, CV/Surface)
// ---------------------------------------------------------------------------

function equipOaswShip(
  ship: MutableShipState,
  pool: UniqueEquipmentPool,
  mapId: MapId,
  phase?: number,
): void {
  const stype = normalizeShipType(ship.masterShip.type);
  const fullAswMode = isSubBossMap(mapId, phase) || stype === 'DE';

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
            canEquipInMainSlot(ship, planeSlot, e.master) &&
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

  // 1. ALWAYS equip 1x Active/Small Sonar first (fallback Large Sonar), even if alwaysOASW
  if (!getAllEquippedEntries(ship).some((e) => isSonar(e.master))) {
    const openSlots = getOpenMainSlotIndices(ship, 'last');
    if (openSlots.length > 0) {
      const sonar = pool.findBest(
        (e) =>
          isSonar(e.master) &&
          openSlots.some((idx) => canEquipInMainSlot(ship, idx, e.master)),
        (e) =>
          (isSmallSonar(e.master) ? 100 : 0) +
          e.master.asw * 10 +
          e.master.acc * 2 +
          e.owned.stars,
      );
      if (sonar) {
        const slotIdx = openSlots.find((idx) => canEquipInMainSlot(ship, idx, sonar.master));
        if (slotIdx !== undefined) {
          equipInSlot(pool, ship, slotIdx, sonar.owned.instanceId);
        }
      }
    }
  }

  // Hybrid mode: if a single active sonar achieves OASW, STOP so guns/DA/Midget Sub fit!
  if (!fullAswMode && getShipDisplayedAswAndOasw(ship).canOasw) {
    return;
  }

  // 2. Equip 1x Depth Charge Projector (DCP)
  if (!getAllEquippedEntries(ship).some((e) => isDepthChargeProjector(e.master))) {
    const openSlots = getOpenMainSlotIndices(ship, 'last');
    if (openSlots.length > 0) {
      const dcp = pool.findBest(
        (e) =>
          isDepthChargeProjector(e.master) &&
          openSlots.some((idx) => canEquipInMainSlot(ship, idx, e.master)),
        (e) => e.master.asw * 10 + e.owned.stars,
      );
      if (dcp) {
        const slotIdx = openSlots.find((idx) => canEquipInMainSlot(ship, idx, dcp.master));
        if (slotIdx !== undefined) {
          equipInSlot(pool, ship, slotIdx, dcp.owned.instanceId);
        }
      }
    }
  }

  if (!fullAswMode && getShipDisplayedAswAndOasw(ship).canOasw) {
    return;
  }

  // 3. Equip 1x Pure Depth Charge (DC) for full 3-piece synergy (Sonar + DCP + DC)
  if (!getAllEquippedEntries(ship).some((e) => isPureDepthCharge(e.master))) {
    const openSlots = getOpenMainSlotIndices(ship, 'last');
    if (openSlots.length > 0) {
      const dc = pool.findBest(
        (e) =>
          isPureDepthCharge(e.master) &&
          openSlots.some((idx) => canEquipInMainSlot(ship, idx, e.master)),
        (e) => e.master.asw * 10 + e.owned.stars,
      );
      if (dc) {
        const slotIdx = openSlots.find((idx) => canEquipInMainSlot(ship, idx, dc.master));
        if (slotIdx !== undefined) {
          equipInSlot(pool, ship, slotIdx, dc.owned.instanceId);
        }
      }
    }
  }

  // 4. If still not OASW-capable, add best ASW gear until canOasw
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
        openSlots.some((idx) => canEquipInMainSlot(ship, idx, e.master)),
      (e) => e.master.asw * 10 + (isSmallSonar(e.master) ? 15 : isSonar(e.master) ? 5 : 0) + e.owned.stars,
    );
    if (!bestAswItem) break;
    const slotIdx = openSlots.find((idx) => canEquipInMainSlot(ship, idx, bestAswItem.master));
    if (slotIdx === undefined) break;
    equipInSlot(pool, ship, slotIdx, bestAswItem.owned.instanceId);
  }
}

function equipAirRadarRespectingCap(ship: MutableShipState, pool: UniqueEquipmentPool, preferGfcs = false): void {
  if (countShipRadars(ship) >= 1) return;

  const scoreAirRadar = (e: PoolEntry): number => {
    const gfcsBonus = preferGfcs && e.master.id === GFCS_MK37_ID ? 500 : 0;
    return gfcsBonus + e.master.aa * 10 + e.master.acc * 3 + e.master.los + e.owned.stars;
  };

  // Prefer ExSlot if unlocked and an eligible air radar fits (saves main slots)
  if (ship.ownedShip.hasExSlot && ship.exSlot === null) {
    const exAirRadar = pool.findBest(
      (e) => isAirRadar(e.master) && canShipEquipItem(ship.masterShip, e.master, true),
      scoreAirRadar,
    );
    if (exAirRadar) {
      equipInSlot(pool, ship, 'ex', exAirRadar.owned.instanceId);
      return;
    }
  }

  const openSlots = getOpenMainSlotIndices(ship, 'last');
  if (openSlots.length === 0) return;

  const isCarrier = CARRIER_TYPES.has(normalizeShipType(ship.masterShip.type));
  const allowedSlots = isCarrier
    ? openSlots.filter((idx) => getSlotSize(ship, idx) <= 0)
    : openSlots;
  if (allowedSlots.length === 0) return;

  const mainAirRadar = pool.findBest(
    (e) =>
      isAirRadar(e.master) &&
      allowedSlots.some((idx) => canEquipInMainSlot(ship, idx, e.master)),
    scoreAirRadar,
  );
  if (mainAirRadar) {
    const slotIdx = allowedSlots.find((idx) => canEquipInMainSlot(ship, idx, mainAirRadar.master));
    if (slotIdx !== undefined) {
      equipInSlot(pool, ship, slotIdx, mainAirRadar.owned.instanceId);
    }
  }
}

function equipAaciShip(ship: MutableShipState, pool: UniqueEquipmentPool): void {
  const sclass = ship.masterShip.sclass;
  const masterId = ship.masterShip.id;
  const isAkizuki = sclass === 54;
  const isFletcher = sclass === 91;
  const isAtlanta = sclass === 99;
  const isMayaK2 = masterId === 428;

  // Maya Kai Ni: 1x 20.3cm Main + 1x HA Secondary + 1x Recon (if ExSlot unlocked) + CDMG (ExSlot preferred) + Air Radar
  if (isMayaK2) {
    const existing = getAllEquippedEntries(ship);
    if (!existing.some((e) => e.master.type === EQ_TYPE.MAIN_GUN_M)) {
      const openSlots = getOpenMainSlotIndices(ship, 'first');
      const mainGun = pool.findBest(
        (e) =>
          e.master.type === EQ_TYPE.MAIN_GUN_M &&
          openSlots.some((idx) => canEquipInMainSlot(ship, idx, e.master)),
        (e) => e.master.fp * 10 + e.master.acc * 3 + e.owned.stars * 2,
      );
      if (mainGun) {
        const slotIdx = openSlots.find((idx) => canEquipInMainSlot(ship, idx, mainGun.master));
        if (slotIdx !== undefined) {
          equipInSlot(pool, ship, slotIdx, mainGun.owned.instanceId);
        }
      }
    }

    if (!getAllEquippedEntries(ship).some((e) => isHighAngleGun(e.master) && isSecondaryGun(e.master))) {
      const openSlots = getOpenMainSlotIndices(ship, 'first');
      const haSec = pool.findBest(
        (e) =>
          isHighAngleGun(e.master) &&
          isSecondaryGun(e.master) &&
          openSlots.some((idx) => canEquipInMainSlot(ship, idx, e.master)),
        (e) =>
          (isBuiltInAafdHaGun(e.master) ? 60 : 0) +
          e.master.aa * 8 +
          e.master.fp * 3 +
          e.owned.stars,
      );
      if (haSec) {
        const slotIdx = openSlots.find((idx) => canEquipInMainSlot(ship, idx, haSec.master));
        if (slotIdx !== undefined) {
          equipInSlot(pool, ship, slotIdx, haSec.owned.instanceId);
        }
      }
    }

    if (!getAllEquippedEntries(ship).some((e) => isConcentratedAaGun(e.master))) {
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
          const slotIdx = openSlots.find((idx) => canEquipInMainSlot(ship, idx, cdmg.master));
          if (slotIdx !== undefined) {
            equipInSlot(pool, ship, slotIdx, cdmg.owned.instanceId);
          }
        }
      }
    }

    if (
      ship.ownedShip.hasExSlot &&
      !getAllEquippedEntries(ship).some((e) => isSeaplaneRecon(e.master)) &&
      getOpenMainSlotIndices(ship, 'first').length >= 2
    ) {
      const planeSlot = getOpenMainSlotIndices(ship, 'smallest').find(
        (idx) => getSlotSize(ship, idx) > 0,
      );
      if (planeSlot !== undefined) {
        const recon = pool.findBest(
          (e) => isSeaplaneRecon(e.master) && canEquipInMainSlot(ship, planeSlot, e.master),
          (e) => e.master.los * 8 + e.master.acc * 4 + e.owned.stars,
        );
        if (recon) {
          equipInSlot(pool, ship, planeSlot, recon.owned.instanceId);
        }
      }
    }

    equipAirRadarRespectingCap(ship, pool);
    return;
  }

  // Atlanta-class: 2x Atlanta DP Guns (363/362 preferred) + 1x Air Radar (GFCS Mk.37 preferred)
  if (isAtlanta) {
    let haCount = getAllEquippedEntries(ship).filter((e) => isHighAngleGun(e.master)).length;
    while (haCount < 2) {
      const openSlots = getOpenMainSlotIndices(ship, 'first');
      if (openSlots.length === 0) break;
      const gun = pool.findBest(
        (e) =>
          (e.master.id === ATLANTA_DP_GFCS_ID ||
            e.master.id === ATLANTA_DP_ID ||
            isHighAngleGun(e.master)) &&
          openSlots.some((idx) => canEquipInMainSlot(ship, idx, e.master)),
        (e) => {
          const special =
            e.master.id === ATLANTA_DP_GFCS_ID
              ? 300
              : e.master.id === ATLANTA_DP_ID
                ? 250
                : isBuiltInAafdHaGun(e.master)
                  ? 100
                  : 0;
          return special + e.master.aa * 8 + e.master.fp * 3 + e.owned.stars;
        },
      );
      if (!gun) break;
      const slotIdx = openSlots.find((idx) => canEquipInMainSlot(ship, idx, gun.master));
      if (slotIdx === undefined) break;
      equipInSlot(pool, ship, slotIdx, gun.owned.instanceId);
      haCount += 1;
    }

    equipAirRadarRespectingCap(ship, pool, true);
    return;
  }

  // Akizuki / Fletcher / General AACI
  const targetHaGuns = isAkizuki || isFletcher ? 2 : 1;
  let currentHaGuns = getAllEquippedEntries(ship).filter((e) => isHighAngleGun(e.master)).length;
  while (currentHaGuns < targetHaGuns) {
    const openSlots = getOpenMainSlotIndices(ship, 'first');
    if (openSlots.length === 0) break;

    const haGun = pool.findBest(
      (e) =>
        isHighAngleGun(e.master) &&
        openSlots.some((idx) => canEquipInMainSlot(ship, idx, e.master)),
      (e) =>
        (isFletcher && FLETCHER_PREFERRED_HA_IDS.has(e.master.id) ? 200 : 0) +
        (isBuiltInAafdHaGun(e.master) ? 100 : 0) +
        e.master.aa * 8 +
        e.master.fp * 3 +
        e.owned.stars,
    );
    if (!haGun) break;
    const slotIdx = openSlots.find((idx) => canEquipInMainSlot(ship, idx, haGun.master));
    if (slotIdx === undefined) break;
    equipInSlot(pool, ship, slotIdx, haGun.owned.instanceId);
    currentHaGuns += 1;
  }

  if (!isAkizuki && !isFletcher) {
    const hasBuiltIn = getAllEquippedEntries(ship).some((e) => isBuiltInAafdHaGun(e.master));
    const hasSeparate = getAllEquippedEntries(ship).some((e) => isSeparateAafd(e.master));
    if (!hasBuiltIn && !hasSeparate) {
      const openSlots = getOpenMainSlotIndices(ship, 'last');
      if (openSlots.length > 0) {
        const aafd = pool.findBest(
          (e) =>
            isSeparateAafd(e.master) &&
            openSlots.some((idx) => canEquipInMainSlot(ship, idx, e.master)),
          (e) => e.master.aa * 10 + e.owned.stars,
        );
        if (aafd) {
          const slotIdx = openSlots.find((idx) => canEquipInMainSlot(ship, idx, aafd.master));
          if (slotIdx !== undefined) {
            equipInSlot(pool, ship, slotIdx, aafd.owned.instanceId);
          }
        }
      }
    }
  }

  equipAirRadarRespectingCap(ship, pool);
}

function equipMidgetSubIfCapable(
  ship: MutableShipState,
  pool: UniqueEquipmentPool,
  mapId: MapId,
  phase?: number,
): void {
  const stype = normalizeShipType(ship.masterShip.type);
  if (SUB_TYPES.has(stype)) return;
  if (!canEquipMidgetSub(ship.masterShip)) return;
  const allowClMidgetOnSubBoss =
    getMapMetaProfile(mapId)?.useCaseFlags.allowClMidgetSubOnSubBoss === true &&
    stype === 'CL' &&
    ship.masterShip.slotCount >= 4;
  if (isSubBossMap(mapId, phase) && ship.role === 'oasw' && !allowClMidgetOnSubBoss) return;

  if (getAllEquippedEntries(ship).some((e) => e.master.type === EQ_TYPE.MIDGET_SUB)) {
    return;
  }

  const openSlots = getOpenMainSlotIndices(ship, 'last');
  if (openSlots.length === 0) return;

  const midget = pool.findBest(
    (e) =>
      e.master.type === EQ_TYPE.MIDGET_SUB &&
      openSlots.some((idx) => canEquipInMainSlot(ship, idx, e.master)),
    (e) => e.master.tp * 10 + e.master.acc * 2 + e.owned.stars,
  );
  if (!midget) return;

  const slotIdx = openSlots.find((idx) => canEquipInMainSlot(ship, idx, midget.master));
  if (slotIdx !== undefined) {
    equipInSlot(pool, ship, slotIdx, midget.owned.instanceId);
  }
}

function fillCarrierOffensiveSlots(
  ship: MutableShipState,
  pool: UniqueEquipmentPool,
  states: readonly MutableShipState[],
  preferAntiGround = false,
): void {
  const openPlaneSlots = getOpenMainSlotIndices(ship, 'largest').filter(
    (idx) => getSlotSize(ship, idx) > 0,
  );

  // Step 1: Largest open plane slot -> best Torpedo Bomber
  if (
    openPlaneSlots.length > 0 &&
    !getAllEquippedEntries(ship).some((e) => e.master.type === EQ_TYPE.TORP_BOMBER)
  ) {
    const slotIdx = openPlaneSlots[0];
    const tb = pool.findBest(
      (e) => e.master.type === EQ_TYPE.TORP_BOMBER && canEquipInMainSlot(ship, slotIdx, e.master),
      (e) => e.master.tp * 10 + e.master.acc * 2 + e.owned.ace * 3 + e.owned.stars,
    );
    if (tb) {
      equipInSlot(pool, ship, slotIdx, tb.owned.instanceId);
      openPlaneSlots.shift();
    }
  }

  // Step 2: 2nd largest open plane slot -> best Dive Bomber / Jet Bomber
  if (
    openPlaneSlots.length > 0 &&
    !getAllEquippedEntries(ship).some(
      (e) => e.master.type === EQ_TYPE.DIVE_BOMBER || e.master.type === EQ_TYPE.JET_BOMBER,
    )
  ) {
    const slotIdx = openPlaneSlots[0];
    const db = pool.findBest(
      (e) =>
        (e.master.type === EQ_TYPE.DIVE_BOMBER || e.master.type === EQ_TYPE.JET_BOMBER) &&
        canEquipInMainSlot(ship, slotIdx, e.master),
      (e) =>
        (preferAntiGround && isAntiGroundDiveBomber(e.master) ? 30 : 0) +
        e.master.diveBomb * 10 +
        e.master.aa * 2 +
        e.owned.ace * 3 +
        e.owned.stars,
    );
    if (db) {
      equipInSlot(pool, ship, slotIdx, db.owned.instanceId);
      openPlaneSlots.shift();
    }
  }

  // Step 3: Put at most 1 Saiun fleet-wide in smallest slot <= 12
  if (
    openPlaneSlots.length > 0 &&
    countFleetSaiun(states) === 0 &&
    countShipCarrierRecons(ship) === 0 &&
    hasBomberEquipped(ship)
  ) {
    const smallestOpenIdx = openPlaneSlots[openPlaneSlots.length - 1];
    const smallestShipSlotSize = Math.min(
      getSlotSize(ship, smallestOpenIdx),
      ...ship.slots.map((entry, idx) =>
        entry && entry.master.type === EQ_TYPE.FIGHTER && getSlotSize(ship, idx) > 0
          ? getSlotSize(ship, idx)
          : Infinity,
      ),
    );
    if (smallestShipSlotSize <= 12) {
      const saiun = pool.findBest(
        (e) =>
          isSaiun(e.master) &&
          isCarrierRecon(e.master) &&
          canEquipInMainSlot(ship, smallestOpenIdx, e.master),
        (e) => e.master.los * 10 + e.master.acc * 2 + e.owned.stars,
      );
      if (saiun) {
        equipCarrierReconInSmallestSlot(pool, ship, smallestOpenIdx, saiun.owned.instanceId);
        openPlaneSlots.pop();
      }
    }
  }

  // Step 4: Fill remaining open non-zero plane slots with Bombers/Fighters/Recon (NEVER Radar!)
  for (const slotIdx of openPlaneSlots) {
    const equipped = getAllEquippedEntries(ship);
    const hasTb = equipped.some((e) => e.master.type === EQ_TYPE.TORP_BOMBER);
    const hasDb = equipped.some(
      (e) => e.master.type === EQ_TYPE.DIVE_BOMBER || e.master.type === EQ_TYPE.JET_BOMBER,
    );
    const hasFighter = equipped.some(
      (e) => e.master.type === EQ_TYPE.FIGHTER || e.master.type === EQ_TYPE.SEAPLANE_FIGHTER,
    );

    let chosen: PoolEntry | null = null;
    if (hasTb && hasDb && !hasFighter) {
      chosen = pool.findBest(
        (e) => e.master.type === EQ_TYPE.FIGHTER && canEquipInMainSlot(ship, slotIdx, e.master),
        (e) => e.master.aa * 10 + e.owned.ace * 3 + e.owned.stars,
      );
    }
    if (!chosen) {
      chosen = pool.findBest(
        (e) =>
          (e.master.type === EQ_TYPE.TORP_BOMBER ||
            e.master.type === EQ_TYPE.DIVE_BOMBER ||
            e.master.type === EQ_TYPE.JET_BOMBER) &&
          canEquipInMainSlot(ship, slotIdx, e.master),
        (e) =>
          (preferAntiGround && isAntiGroundDiveBomber(e.master) ? 30 : 0) +
          Math.max(e.master.tp, e.master.diveBomb) * 10 +
          e.master.acc * 2 +
          e.owned.ace * 3 +
          e.owned.stars,
      );
    }
    if (!chosen) {
      chosen = pool.findBest(
        (e) => e.master.type === EQ_TYPE.FIGHTER && canEquipInMainSlot(ship, slotIdx, e.master),
        (e) => e.master.aa * 10 + e.owned.ace * 3 + e.owned.stars,
      );
    }
    if (!chosen && countShipCarrierRecons(ship) === 0 && hasBomberEquipped(ship)) {
      chosen = pool.findBest(
        (e) =>
          isCarrierRecon(e.master) &&
          (!isSaiun(e.master) || countFleetSaiun(states) === 0) &&
          canEquipInMainSlot(ship, slotIdx, e.master),
        (e) => e.master.los * 10 + e.master.acc * 2 + e.owned.stars,
      );
    }
    if (!chosen) {
      chosen = pool.findBest(
        (e) => isSecondaryGun(e.master) && canEquipInMainSlot(ship, slotIdx, e.master),
        (e) => e.master.fp * 4 + e.master.acc * 3 + e.owned.stars,
      );
    }
    if (chosen) {
      equipInSlot(pool, ship, slotIdx, chosen.owned.instanceId);
    }
  }
}

function fillSurfaceCoreSlots(
  ship: MutableShipState,
  pool: UniqueEquipmentPool,
  mapId: MapId,
  states: readonly MutableShipState[],
  phase?: number,
): void {
  const stype = normalizeShipType(ship.masterShip.type);
  const antiInstallTier = isAntiInstallationMap(mapId, phase);
  const isPrimaryInstall = antiInstallTier === 'primary';

  // Submarines: pure Torpedoes
  if (SUB_TYPES.has(stype)) {
    for (const slotIdx of getOpenMainSlotIndices(ship, 'first')) {
      const torp = pool.findBest(
        (e) => isTorpedo(e.master) && canEquipInMainSlot(ship, slotIdx, e.master),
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

  // Night Cut-In role: 0 Main Guns + 2-3 Torpedoes
  if (ship.role === 'night-ci') {
    const hasMidgetSub = getAllEquippedEntries(ship).some(
      (e) => e.master.type === EQ_TYPE.MIDGET_SUB,
    );
    const torpCap = hasMidgetSub ? 2 : 3;
    let torpCount = getAllEquippedEntries(ship).filter((e) => isTorpedo(e.master)).length;
    for (const slotIdx of getOpenMainSlotIndices(ship, 'first')) {
      if (torpCount >= torpCap) break;
      const torp = pool.findBest(
        (e) =>
          e.master.type === EQ_TYPE.TORPEDO && canEquipInMainSlot(ship, slotIdx, e.master),
        (e) => e.master.tp * 10 + e.master.acc * 2 + e.owned.stars,
      );
      if (!torp) break;
      equipInSlot(pool, ship, slotIdx, torp.owned.instanceId);
      torpCount += 1;
    }
    return;
  }

  // CLT (non-night-ci): 2x Secondary Gun or light Medium Main Gun (never 20.3cm)
  if (stype === 'CLT') {
    let cltGunCount = getAllEquippedEntries(ship).filter(
      (e) => isMainGun(e.master) || isSecondaryGun(e.master),
    ).length;
    for (const slotIdx of getOpenMainSlotIndices(ship, 'first')) {
      if (cltGunCount >= 2) break;
      let gun = pool.findBest(
        (e) =>
          (e.master.type === EQ_TYPE.MAIN_GUN_M || isSecondaryGun(e.master)) &&
          canEquipInMainSlot(ship, slotIdx, e.master),
        (e) => e.master.fp * 10 + e.master.acc * 3 + e.owned.stars * 2,
      );
      if (!gun) {
        gun = pool.findBest(
          (e) => isSmallMainGun(e.master) && canEquipInMainSlot(ship, slotIdx, e.master),
          (e) => e.master.fp * 10 + e.master.aa * 2 + e.owned.stars * 2,
        );
      }
      if (!gun) break;
      equipInSlot(pool, ship, slotIdx, gun.owned.instanceId);
      cltGunCount += 1;
    }
    return;
  }

  // Exotic 3-slot Yura K2 (488) with ExSlot + Midget Sub + <= 2 open slots: 1 Main + Ex: 8cm HA
  const hasMidgetSub = getAllEquippedEntries(ship).some(
    (e) => e.master.type === EQ_TYPE.MIDGET_SUB,
  );
  if (
    ship.masterShip.id === 488 &&
    ship.ownedShip.hasExSlot &&
    ship.exSlot === null &&
    hasMidgetSub &&
    getOpenMainSlotIndices(ship, 'first').length <= 2
  ) {
    const ex8cm = pool.findBest(
      (e) => EX_8CM_HA_IDS.has(e.master.id) && canShipEquipItem(ship.masterShip, e.master, true),
      (e) => e.master.aa * 5 + e.master.fp * 3 + e.owned.stars,
    );
    if (ex8cm) {
      equipInSlot(pool, ship, 'ex', ex8cm.owned.instanceId);
    }
  }

  // Standard surface combatants: up to 2x Main Gun (stop if mainGunCount + secGunCount >= 2)
  let mainGunCount = getAllEquippedEntries(ship).filter((e) => isMainGun(e.master)).length;
  let secGunCount = getAllEquippedEntries(ship).filter((e) => isSecondaryGun(e.master)).length;

  for (const slotIdx of getOpenMainSlotIndices(ship, 'first')) {
    if (mainGunCount >= 2 || mainGunCount + secGunCount >= 2) break;

    let gun: PoolEntry | null = null;
    if (BB_TYPES.has(stype)) {
      gun = pool.findBest(
        (e) => isLargeMainGun(e.master) && canEquipInMainSlot(ship, slotIdx, e.master),
        (e) => e.master.fp * 10 + e.master.acc * 3 + e.owned.stars * 2,
      );
    } else if (CA_TYPES.has(stype)) {
      gun = pool.findBest(
        (e) => e.master.type === EQ_TYPE.MAIN_GUN_M && canEquipInMainSlot(ship, slotIdx, e.master),
        (e) => e.master.fp * 10 + e.master.acc * 3 + e.owned.stars * 2,
      );
    } else if (stype === 'CL' || stype === 'CT') {
      gun = pool.findBest(
        (e) => e.master.type === EQ_TYPE.MAIN_GUN_M && canEquipInMainSlot(ship, slotIdx, e.master),
        (e) =>
          (!isHeavyCruiserGun(e.master) ? 50 : 0) +
          e.master.fp * 10 +
          e.master.acc * 3 +
          e.owned.stars * 2,
      );
      if (!gun) {
        gun = pool.findBest(
          (e) => isSmallMainGun(e.master) && canEquipInMainSlot(ship, slotIdx, e.master),
          (e) => e.master.fp * 10 + e.master.aa * 2 + e.owned.stars * 2,
        );
      }
    } else if (stype === 'DD' || stype === 'DE') {
      gun = pool.findBest(
        (e) => isSmallMainGun(e.master) && canEquipInMainSlot(ship, slotIdx, e.master),
        (e) => e.master.fp * 10 + e.master.aa * 2 + e.master.acc * 2 + e.owned.stars * 2,
      );
    }

    if (!gun) continue;
    equipInSlot(pool, ship, slotIdx, gun.owned.instanceId);
    mainGunCount += 1;
  }

  // BB / FBB / BBV / CA / CAV: Type 3 Shell on primary installation maps (before Recon so 4-slot CAV w/ midget sub gets Type 3)
  if (isPrimaryInstall && (BB_TYPES.has(stype) || CA_TYPES.has(stype))) {
    if (!getAllEquippedEntries(ship).some((e) => e.master.type === EQ_TYPE.TYPE3_SHELL)) {
      const openSlots = getOpenMainSlotIndices(ship, 'last');
      const t3 = pool.findBest(
        (e) =>
          e.master.type === EQ_TYPE.TYPE3_SHELL &&
          openSlots.some((idx) => canEquipInMainSlot(ship, idx, e.master)),
        (e) => e.master.aa * 5 + e.master.fp * 3 + e.owned.stars,
      );
      if (t3) {
        const slotIdx = openSlots.find((idx) => canEquipInMainSlot(ship, idx, t3.master));
        if (slotIdx !== undefined) {
          equipInSlot(pool, ship, slotIdx, t3.owned.instanceId);
        }
      }
    }
  }

  // Artillery Spotting Recon Seaplane (prefer 1 Night Scout per fleet on CL/CA)
  if (BB_TYPES.has(stype) || CA_TYPES.has(stype) || stype === 'CL' || stype === 'CT' || stype === 'AV') {
    const hasRecon = getAllEquippedEntries(ship).some(
      (e) => isSeaplaneRecon(e.master) || e.master.type === EQ_TYPE.SEAPLANE_BOMBER,
    );
    if (!hasRecon) {
      const planeSlot = getOpenMainSlotIndices(ship, 'smallest').find(
        (idx) => getSlotSize(ship, idx) > 0,
      );
      if (planeSlot !== undefined) {
        const allowNightScoutPref =
          (stype === 'CL' || CA_TYPES.has(stype)) && countFleetNightScouts(states) === 0;
        const recon = pool.findBest(
          (e) =>
            isSeaplaneRecon(e.master) && canEquipInMainSlot(ship, planeSlot, e.master),
          (e) =>
            (allowNightScoutPref && isNightScout(e.master) ? 100 : 0) +
            e.master.los * 8 +
            e.master.acc * 4 +
            e.master.fp * 2 +
            e.owned.stars,
        );
        if (recon) {
          equipInSlot(pool, ship, planeSlot, recon.owned.instanceId);
        }
      }
    }
  }

  // Ise / Hyuuga K2: prioritize Zuiun / Seaplane Bombers (up to 2) in open plane slots (3-5)
  if (ship.masterShip.canZuiunCI === true || ISE_HYUUGA_K2_IDS.has(ship.masterShip.id)) {
    let sbCount = getAllEquippedEntries(ship).filter(
      (e) => e.master.type === EQ_TYPE.SEAPLANE_BOMBER,
    ).length;
    const planeSlots = getOpenMainSlotIndices(ship, 'largest').filter(
      (idx) => getSlotSize(ship, idx) > 0,
    );
    for (const slotIdx of planeSlots) {
      if (sbCount >= 2) break;
      const sb = pool.findBest(
        (e) =>
          e.master.type === EQ_TYPE.SEAPLANE_BOMBER &&
          canEquipInMainSlot(ship, slotIdx, e.master),
        (e) =>
          (e.master.name.toLowerCase().includes('zuiun') ? 50 : 0) +
          e.master.diveBomb * 10 +
          e.master.aa * 4 +
          e.master.los * 2 +
          e.owned.ace * 3 +
          e.owned.stars,
      );
      if (!sb) break;
      equipInSlot(pool, ship, slotIdx, sb.owned.instanceId);
      sbCount += 1;
    }
  }

  // Primary anti-installation maps (4-5, 6-4, 7-5 P2/P3): proactively equip 1x Amphib Tank / Anti-Install DLC / WG42
  if (
    isPrimaryInstall &&
    (ship.role === 'shelling' || ship.role === 'transport') &&
    !getAllEquippedEntries(ship).some((e) => isAntiInstallationWeapon(e.master))
  ) {
    const openSlots = getOpenMainSlotIndices(ship, 'last');
    if (openSlots.length > 0) {
      const allowDlcProactive = canProactivelyEquipAntiInstallDlc(ship.masterShip);
      const aiWeapon = pool.findBest(
        (e) => {
          if (e.master.type === EQ_TYPE.GROUND_ROCKET) {
            return openSlots.some((idx) => canEquipInMainSlot(ship, idx, e.master));
          }
          if (
            allowDlcProactive &&
            (e.master.type === EQ_TYPE.LANDING_TANK || isAntiInstallationLandingCraft(e.master))
          ) {
            return openSlots.some((idx) => canEquipInMainSlot(ship, idx, e.master));
          }
          return false;
        },
        (e) => {
          if (e.master.type === EQ_TYPE.LANDING_TANK) return 100 + e.owned.stars * 2;
          if (isAntiInstallationLandingCraft(e.master)) return 85 + e.owned.stars * 2;
          return 70 + e.master.fp * 2 + e.owned.stars;
        },
      );
      if (aiWeapon) {
        const slotIdx = openSlots.find((idx) => canEquipInMainSlot(ship, idx, aiWeapon.master));
        if (slotIdx !== undefined) {
          equipInSlot(pool, ship, slotIdx, aiWeapon.owned.instanceId);
        }
      }
    }
  }

  // Night-battle focus maps (5-3, 5-4, 5-5, 6-5, 7-2 P2): proactively place 1x Star Shell fleet-wide
  if (
    getMapMetaProfile(mapId)?.useCaseFlags.nightBattleFocus === true &&
    ship.role === 'shelling' &&
    countFleetStarShells(states) === 0 &&
    (stype === 'DD' || stype === 'CL' || CA_TYPES.has(stype))
  ) {
    const openSlots = getOpenMainSlotIndices(ship, 'last');
    const starShell = pool.findBest(
      (e) =>
        e.master.type === EQ_TYPE.STAR_SHELL &&
        openSlots.some((idx) => canEquipInMainSlot(ship, idx, e.master)),
      (e) => e.master.los + e.owned.stars,
    );
    if (starShell) {
      const slotIdx = openSlots.find((idx) => canEquipInMainSlot(ship, idx, starShell.master));
      if (slotIdx !== undefined) {
        equipInSlot(pool, ship, slotIdx, starShell.owned.instanceId);
      }
    }
  }

  // BB / FBB / BBV: AP Shell
  if (BB_TYPES.has(stype)) {
    if (!getAllEquippedEntries(ship).some((e) => e.master.type === EQ_TYPE.AP_SHELL)) {
      const openSlots = getOpenMainSlotIndices(ship, 'last');
      const apShell = pool.findBest(
        (e) =>
          e.master.type === EQ_TYPE.AP_SHELL &&
          openSlots.some((idx) => canEquipInMainSlot(ship, idx, e.master)),
        (e) => e.master.fp * 10 + e.master.acc * 4 + e.owned.stars,
      );
      if (apShell) {
        const slotIdx = openSlots.find((idx) => canEquipInMainSlot(ship, idx, apShell.master));
        if (slotIdx !== undefined) {
          equipInSlot(pool, ship, slotIdx, apShell.owned.instanceId);
        }
      }
    }
  }
}

function runPass3CombatRolesAndLoadouts(
  states: MutableShipState[],
  pool: UniqueEquipmentPool,
  mapId: MapId,
  targetAirPower: number,
  phase?: number,
): void {
  const subBoss = isSubBossMap(mapId, phase);
  const airThreat = hasAirThreatOnMap(mapId, targetAirPower);
  const preferAntiGround = isAntiInstallationMap(mapId, phase) === 'primary';
  const allowClMidgetFirst =
    getMapMetaProfile(mapId)?.useCaseFlags.allowClMidgetSubOnSubBoss === true;

  // 3a-pre. On maps like 7-1, reserve Midget Sub on 4/5-slot CLs before OASW consumes restricted slots (e.g. Yuubari K2T slot 4 excludes type 22)
  if (allowClMidgetFirst) {
    for (const ship of states) {
      if (normalizeShipType(ship.masterShip.type) === 'CL' && ship.masterShip.slotCount >= 4) {
        equipMidgetSubIfCapable(ship, pool, mapId, phase);
      }
    }
  }

  // 3a. OASW (full trio on sub-boss maps/DE, hybrid 1-sonar on surface maps)
  for (const ship of states) {
    const stype = normalizeShipType(ship.masterShip.type);
    const shouldOasw =
      ship.role === 'oasw' ||
      (subBoss && (stype === 'DD' || stype === 'DE' || stype === 'CL' || stype === 'CLT' || stype === 'CVL'));
    if (shouldOasw) {
      equipOaswShip(ship, pool, mapId, phase);
    }
  }

  // 3b. AACI (explicit role or auto on air-threat maps for Akizuki/Atlanta/Maya K2)
  for (const ship of states) {
    const sclass = ship.masterShip.sclass;
    const isPremierAaci = sclass === 54 || sclass === 99 || ship.masterShip.id === 428;
    const shouldAaci =
      ship.role === 'aaci' ||
      (airThreat &&
        isPremierAaci &&
        ship.role !== 'oasw' &&
        ship.role !== 'night-ci' &&
        ship.role !== 'speed-boost');
    if (shouldAaci) {
      equipAaciShip(ship, pool);
    }
  }

  // 3c. Midget Submarines on every capable non-sub ship (unless full-ASW role on sub-boss map,
  //     or 4/5-slot CL on allowClMidgetSubOnSubBoss maps like 7-1)
  for (const ship of states) {
    equipMidgetSubIfCapable(ship, pool, mapId, phase);
  }

  // 3d. Core Offensive Loadouts (Carriers -> Night-CI/Torpedo -> remaining surface)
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
      fillCarrierOffensiveSlots(ship, pool, states, preferAntiGround);
    } else {
      fillSurfaceCoreSlots(ship, pool, mapId, states, phase);
    }
  }
}

// ---------------------------------------------------------------------------
// Pass 4: e33 LoS Margin (max 1 radar per ship, no radar in carrier plane slots)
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

function runPass4LosMargin(
  states: MutableShipState[],
  pool: UniqueEquipmentPool,
  archetype: FleetArchetype,
  hqLevel: number,
  notes: string[],
): void {
  const req = archetype.losRequirement;
  if (!req) return;

  const { cn, minLos } = req;

  let iterations = 0;
  while (computeFleetLos(states, hqLevel, cn) < minLos && iterations < 40) {
    iterations += 1;

    interface LosMove {
      ship: MutableShipState;
      slot: number | 'ex';
      entry: PoolEntry;
      score: number;
      replaceExisting?: PoolEntry;
      replaceFromExSlot?: boolean;
    }

    let bestTier1Move: LosMove | null = null;
    let bestTier2Move: LosMove | null = null;
    let bestUpgradeMove: LosMove | null = null;
    let bestTier3aMove: LosMove | null = null;
    let bestTier3bMove: LosMove | null = null;

    const fleetSaiunCount = countFleetSaiun(states);

    for (const ship of states) {
      const stype = normalizeShipType(ship.masterShip.type);
      const isCarrier = CARRIER_TYPES.has(stype);
      const shipEntries = getAllEquippedEntries(ship);
      const radarCount = countShipRadars(ship);
      const seaplaneReconCount = shipEntries.filter((x) => isSeaplaneRecon(x.master)).length;
      const seaplaneBomberCount = shipEntries.filter(
        (x) => x.master.type === EQ_TYPE.SEAPLANE_BOMBER,
      ).length;
      const shipCarrierReconCount = countShipCarrierRecons(ship);
      const canPlaceCarrierReconSafely =
        !isCarrier || hasBomberEquipped(ship) || countOpenPlaneSlots(ship) > 1;
      const preserveAirRadar =
        ship.role === 'aaci' ||
        ship.masterShip.sclass === 54 ||
        ship.masterShip.sclass === 99 ||
        ship.masterShip.id === 428;

      // ExSlot eligible radar (strictly only when radarCount === 0)
      if (ship.ownedShip.hasExSlot && ship.exSlot === null && radarCount === 0) {
        const exCandidate = pool.findBest(
          (e) =>
            isRadar(e.master) &&
            isLosGear(e.master) &&
            canShipEquipItem(ship.masterShip, e.master, true),
          (e) => estimateSingleEquipLosContribution(e, cn),
        );
        if (exCandidate) {
          const score = estimateSingleEquipLosContribution(exCandidate, cn) + 0.05;
          if (!bestTier1Move || score > bestTier1Move.score) {
            bestTier1Move = { ship, slot: 'ex', entry: exCandidate, score };
          }
        }
      }

      const openSlots = getOpenMainSlotIndices(ship, 'smallest');
      if (openSlots.length > 0) {
        const planeSlot = openSlots.find((idx) => getSlotSize(ship, idx) > 0);
        const nonPlaneSlots = getOpenMainSlotIndices(ship, 'last').filter(
          (idx) => !isCarrier || getSlotSize(ship, idx) <= 0,
        );
        const radarSlot = nonPlaneSlots[0];

        // Tier 1: 1st Recon Seaplane, 1st Saiun (fleet), 1st Carrier Recon (carrier), 1st Radar, 1st Seaplane Bomber
        const tier1Candidate = pool.findBest(
          (e) => {
            if (!isLosGear(e.master)) return false;
            if (isSaiun(e.master) && fleetSaiunCount >= 1) return false;
            if (isCarrierRecon(e.master)) {
              if (shipCarrierReconCount >= 1) return false;
              if (!canPlaceCarrierReconSafely) return false;
            }
            if (isSeaplaneRecon(e.master) && seaplaneReconCount >= 1) return false;
            if (e.master.type === EQ_TYPE.SEAPLANE_BOMBER && seaplaneBomberCount >= 1) return false;
            if (isRadar(e.master) && radarCount >= 1) return false;

            const targetSlot = isAircraftEquipment(e.master) ? planeSlot : radarSlot;
            if (targetSlot === undefined) return false;
            return canEquipInMainSlot(ship, targetSlot, e.master);
          },
          (e) => estimateSingleEquipLosContribution(e, cn),
        );

        if (tier1Candidate) {
          const chosenSlot = isAircraftEquipment(tier1Candidate.master) ? planeSlot : radarSlot;
          if (chosenSlot !== undefined) {
            const score = estimateSingleEquipLosContribution(tier1Candidate, cn);
            if (!bestTier1Move || score > bestTier1Move.score) {
              bestTier1Move = { ship, slot: chosenSlot, entry: tier1Candidate, score };
            }
          }
        }

        // Tier 2a: 2nd Recon Seaplane on 4-slot CA/CAV/CL/AV
        if (
          planeSlot !== undefined &&
          seaplaneReconCount === 1 &&
          ship.masterShip.slotCount >= 4 &&
          (CA_TYPES.has(stype) || stype === 'CL' || stype === 'AV')
        ) {
          const tier2Candidate = pool.findBest(
            (e) =>
              isSeaplaneRecon(e.master) &&
              isLosGear(e.master) &&
              canEquipInMainSlot(ship, planeSlot, e.master),
            (e) => estimateSingleEquipLosContribution(e, cn),
          );
          if (tier2Candidate) {
            const score = estimateSingleEquipLosContribution(tier2Candidate, cn);
            if (!bestTier2Move || score > bestTier2Move.score) {
              bestTier2Move = { ship, slot: planeSlot, entry: tier2Candidate, score };
            }
          }
        }
      }

      // Tier 2b: In-place upgrade of an already-equipped Radar or Recon Seaplane
      for (let slotIdx = 0; slotIdx < ship.slots.length; slotIdx += 1) {
        const current = ship.slots[slotIdx];
        if (!current) continue;
        const currIsRadar = isRadar(current.master);
        const currIsRecon = isSeaplaneRecon(current.master);
        if (!currIsRadar && !currIsRecon) continue;

        const currVal = estimateSingleEquipLosContribution(current, cn);
        const upgrade = pool.findBest(
          (e) => {
            if (currIsRadar && !isRadar(e.master)) return false;
            if (currIsRadar && preserveAirRadar && isAirRadar(current.master) && !isAirRadar(e.master)) {
              return false;
            }
            if (currIsRecon && !isSeaplaneRecon(e.master)) return false;
            if (!canEquipInMainSlot(ship, slotIdx, e.master)) return false;
            return estimateSingleEquipLosContribution(e, cn) > currVal + 0.05;
          },
          (e) => estimateSingleEquipLosContribution(e, cn) - currVal,
        );
        if (upgrade) {
          const gain = estimateSingleEquipLosContribution(upgrade, cn) - currVal;
          if (!bestUpgradeMove || gain > bestUpgradeMove.score) {
            bestUpgradeMove = {
              ship,
              slot: slotIdx,
              entry: upgrade,
              score: gain,
              replaceExisting: current,
            };
          }
        }
      }
      if (ship.exSlot && isRadar(ship.exSlot.master)) {
        const current = ship.exSlot;
        const currVal = estimateSingleEquipLosContribution(current, cn);
        const upgrade = pool.findBest(
          (e) =>
            isRadar(e.master) &&
            (!preserveAirRadar || !isAirRadar(current.master) || isAirRadar(e.master)) &&
            canShipEquipItem(ship.masterShip, e.master, true) &&
            estimateSingleEquipLosContribution(e, cn) > currVal + 0.05,
          (e) => estimateSingleEquipLosContribution(e, cn) - currVal,
        );
        if (upgrade) {
          const gain = estimateSingleEquipLosContribution(upgrade, cn) - currVal;
          if (!bestUpgradeMove || gain > bestUpgradeMove.score) {
            bestUpgradeMove = {
              ship,
              slot: 'ex',
              entry: upgrade,
              score: gain,
              replaceExisting: current,
            };
          }
        }

        // Tier 2c: Upgrade ExSlot radar into an open non-plane main slot
        const openNonPlane = getOpenMainSlotIndices(ship, 'last').filter(
          (idx) => !isCarrier || getSlotSize(ship, idx) <= 0,
        );
        if (openNonPlane.length > 0) {
          const mainSlot = openNonPlane[0];
          const mainUpgrade = pool.findBest(
            (e) =>
              isRadar(e.master) &&
              (!preserveAirRadar || !isAirRadar(current.master) || isAirRadar(e.master)) &&
              canEquipInMainSlot(ship, mainSlot, e.master) &&
              estimateSingleEquipLosContribution(e, cn) > currVal + 0.05,
            (e) => estimateSingleEquipLosContribution(e, cn) - currVal,
          );
          if (mainUpgrade) {
            const gain = estimateSingleEquipLosContribution(mainUpgrade, cn) - currVal;
            if (!bestUpgradeMove || gain > bestUpgradeMove.score) {
              bestUpgradeMove = {
                ship,
                slot: mainSlot,
                entry: mainUpgrade,
                score: gain,
                replaceExisting: current,
                replaceFromExSlot: true,
              };
            }
          }
        }
      }

      // Tier 3a: Swap 3rd Torpedo on a 0-radar night-ci ship for 1st LoS Radar (keeps 2x Torp + Radar TCI)
      if (!isCarrier && radarCount === 0) {
        const torpIndices: number[] = [];
        for (let slotIdx = 0; slotIdx < ship.slots.length; slotIdx += 1) {
          if (ship.slots[slotIdx]?.master.type === EQ_TYPE.TORPEDO) {
            torpIndices.push(slotIdx);
          }
        }
        if (torpIndices.length >= 3) {
          let weakIdx = torpIndices[0];
          let weakEntry = ship.slots[weakIdx]!;
          let weakScore = weakEntry.master.tp * 10 + weakEntry.owned.stars;
          for (let i = 1; i < torpIndices.length; i += 1) {
            const idx = torpIndices[i];
            const candidate = ship.slots[idx]!;
            const candidateScore = candidate.master.tp * 10 + candidate.owned.stars;
            if (candidateScore < weakScore) {
              weakIdx = idx;
              weakEntry = candidate;
              weakScore = candidateScore;
            }
          }
          const radar = pool.findBest(
            (e) =>
              isRadar(e.master) &&
              isLosGear(e.master) &&
              canEquipInMainSlot(ship, weakIdx, e.master),
            (e) => estimateSingleEquipLosContribution(e, cn),
          );
          if (radar) {
            const gain =
              estimateSingleEquipLosContribution(radar, cn) -
              estimateSingleEquipLosContribution(weakEntry, cn);
            if (gain > 0.05 && (!bestTier3aMove || gain > bestTier3aMove.score)) {
              bestTier3aMove = {
                ship,
                slot: weakIdx,
                entry: radar,
                score: gain,
                replaceExisting: weakEntry,
              };
            }
          }
        }
      }

      // Tier 3b: Last-resort non-core LoS swaps (SPF -> Recon Seaplane, or AP/Type3 Shell -> 1st Radar)
      if (!isCarrier && seaplaneReconCount === 0) {
        for (let slotIdx = 0; slotIdx < ship.slots.length; slotIdx += 1) {
          const current = ship.slots[slotIdx];
          if (!current || current.master.type !== EQ_TYPE.SEAPLANE_FIGHTER) continue;
          const currVal = estimateSingleEquipLosContribution(current, cn);
          const recon = pool.findBest(
            (e) =>
              isSeaplaneRecon(e.master) &&
              isLosGear(e.master) &&
              canEquipInMainSlot(ship, slotIdx, e.master) &&
              estimateSingleEquipLosContribution(e, cn) > currVal + 0.5,
            (e) => estimateSingleEquipLosContribution(e, cn) - currVal,
          );
          if (recon) {
            const gain = estimateSingleEquipLosContribution(recon, cn) - currVal;
            if (!bestTier3bMove || gain > bestTier3bMove.score) {
              bestTier3bMove = {
                ship,
                slot: slotIdx,
                entry: recon,
                score: gain,
                replaceExisting: current,
              };
            }
          }
        }
      }
      if (!isCarrier && radarCount === 0) {
        for (let slotIdx = 0; slotIdx < ship.slots.length; slotIdx += 1) {
          const current = ship.slots[slotIdx];
          if (
            !current ||
            (current.master.type !== EQ_TYPE.AP_SHELL &&
              current.master.type !== EQ_TYPE.TYPE3_SHELL)
          ) {
            continue;
          }
          const currVal = estimateSingleEquipLosContribution(current, cn);
          const penalty = current.master.type === EQ_TYPE.TYPE3_SHELL ? 0.5 : 0;
          const radar = pool.findBest(
            (e) =>
              isRadar(e.master) &&
              isLosGear(e.master) &&
              canEquipInMainSlot(ship, slotIdx, e.master) &&
              estimateSingleEquipLosContribution(e, cn) > currVal + 0.05,
            (e) => estimateSingleEquipLosContribution(e, cn) - currVal,
          );
          if (radar) {
            const gain = estimateSingleEquipLosContribution(radar, cn) - currVal - penalty;
            if (!bestTier3bMove || gain > bestTier3bMove.score) {
              bestTier3bMove = {
                ship,
                slot: slotIdx,
                entry: radar,
                score: gain,
                replaceExisting: current,
              };
            }
          }
        }
      }
    }

    const bestMove =
      bestTier1Move ?? bestTier2Move ?? bestUpgradeMove ?? bestTier3aMove ?? bestTier3bMove;
    if (!bestMove) break;

    if (bestMove.replaceExisting) {
      if (bestMove.replaceFromExSlot || bestMove.slot === 'ex') {
        bestMove.ship.exSlot = null;
      } else {
        bestMove.ship.slots[bestMove.slot] = null;
      }
      pool.release(bestMove.replaceExisting);
    }

    if (
      !bestMove.replaceExisting &&
      bestMove.slot !== 'ex' &&
      isCarrierRecon(bestMove.entry.master) &&
      CARRIER_TYPES.has(normalizeShipType(bestMove.ship.masterShip.type))
    ) {
      equipCarrierReconInSmallestSlot(
        pool,
        bestMove.ship,
        bestMove.slot,
        bestMove.entry.owned.instanceId,
      );
    } else {
      equipInSlot(pool, bestMove.ship, bestMove.slot, bestMove.entry.owned.instanceId);
    }
  }

  const finalLos = computeFleetLos(states, hqLevel, cn);
  if (finalLos < minLos) {
    notes.push(
      `LoS (Cn=${cn}) below target: achieved ${finalLos.toFixed(1)} / required ${minLos}.`,
    );
  }
}

// ---------------------------------------------------------------------------
// Pass 5: Filler Slots & Reinforcement Expansion
// ---------------------------------------------------------------------------

function fillExSlot(ship: MutableShipState, pool: UniqueEquipmentPool): void {
  if (!ship.ownedShip.hasExSlot || ship.exSlot !== null) return;

  const stype = normalizeShipType(ship.masterShip.type);
  const isCarrier = CARRIER_TYPES.has(stype);
  const hasRadarAlready = countShipRadars(ship) > 0;
  const currentEntries = getAllEquippedEntries(ship);
  const mainGunCount = currentEntries.filter((e) => isMainGun(e.master)).length;
  const secGunCount = currentEntries.filter((e) => isSecondaryGun(e.master)).length;

  const bestEx = pool.findBest(
    (e) => {
      if (!canShipEquipItem(ship.masterShip, e.master, true)) return false;
      if (isAnyRadar(e.master) && hasRadarAlready) return false;
      if (EX_8CM_HA_IDS.has(e.master.id) && isSecondaryGun(e.master)) {
        // Never degrade a 2-Main-Gun ship or interfere with existing secondary setups
        return mainGunCount === 1 && secGunCount === 0;
      }
      return true;
    },
    (e) => {
      const t = e.master.type;
      let priority = 10;

      if (isCarrier) {
        if (t === EQ_TYPE.AVIATION_PERSONNEL && EX_DECK_PERSONNEL_IDS.has(e.master.id)) {
          priority = 130;
        } else if (t === EQ_TYPE.AA_GUN) {
          priority = 90;
        } else if (t === EQ_TYPE.SKILLED_LOOKOUT) {
          priority = 70;
        } else if (t === EQ_TYPE.BULGE_M || t === EQ_TYPE.BULGE_L) {
          priority = 65;
        } else if (t === EQ_TYPE.ENGINE) {
          priority = 50;
        } else if (t === EQ_TYPE.REPAIR) {
          priority = 40;
        }
      } else if (ship.role === 'night-ci') {
        if (t === EQ_TYPE.SKILLED_LOOKOUT) {
          priority = 120;
        } else if (t === EQ_TYPE.SMALL_RADAR || t === EQ_TYPE.SUB_RADAR) {
          priority = 90;
        } else if (t === EQ_TYPE.AA_GUN) {
          priority = 80;
        } else if (t === EQ_TYPE.BULGE_M || t === EQ_TYPE.BULGE_L) {
          priority = 65;
        } else if (t === EQ_TYPE.ENGINE) {
          priority = 50;
        } else if (t === EQ_TYPE.REPAIR) {
          priority = 40;
        }
      } else {
        if (
          t === EQ_TYPE.SMALL_RADAR ||
          t === EQ_TYPE.LARGE_RADAR_II ||
          t === EQ_TYPE.SUB_RADAR
        ) {
          priority = 95;
        } else if (t === EQ_TYPE.SKILLED_LOOKOUT) {
          priority = 82;
        } else if (t === EQ_TYPE.AA_GUN) {
          priority = 80;
        } else if (t === EQ_TYPE.BULGE_M || t === EQ_TYPE.BULGE_L) {
          priority = 65;
        } else if (t === EQ_TYPE.ENGINE) {
          priority = 50;
        } else if (t === EQ_TYPE.REPAIR) {
          priority = 40;
        }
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

function runPass5FillerAndExSlots(
  states: MutableShipState[],
  pool: UniqueEquipmentPool,
  mapId: MapId,
  phase?: number,
): void {
  const antiInstallTier = isAntiInstallationMap(mapId, phase);
  const isInstallationMap = antiInstallTier !== false;
  const isPrimaryInstall = antiInstallTier === 'primary';
  const subMap = hasSubNodesOnMap(mapId);

  // Fill unlocked exSlots first in specialist priority order so carriers claim
  // Skilled Deck Personnel and night-ci ships claim Skilled Lookouts in ExSlot
  // before generic main-slot fillers can consume them.
  const exPriority = (ship: MutableShipState): number => {
    const stype = normalizeShipType(ship.masterShip.type);
    if (CARRIER_TYPES.has(stype)) return 0;
    if (ship.role === 'night-ci') return 1;
    return 2;
  };
  const exOrdered = [...states].sort(
    (a, b) => exPriority(a) - exPriority(b) || a.index - b.index,
  );
  for (const ship of exOrdered) {
    fillExSlot(ship, pool);
  }

  for (const ship of states) {
    const stype = normalizeShipType(ship.masterShip.type);
    const isCarrier = CARRIER_TYPES.has(stype);

    if (isCarrier) {
      // Fill only 0-plane open slots on carriers with non-aircraft Radar (max 1) or Secondary Gun
      for (const slotIdx of getOpenMainSlotIndices(ship, 'first')) {
        if (getSlotSize(ship, slotIdx) > 0) continue;
        const radarCount = countShipRadars(ship);
        const fallback = pool.findBest(
          (e) =>
            canEquipInMainSlot(ship, slotIdx, e.master) &&
            ((isRadar(e.master) && radarCount === 0) || isSecondaryGun(e.master)),
          (e) =>
            (isRadar(e.master) ? 50 : 0) +
            e.master.fp * 4 +
            e.master.acc * 3 +
            e.master.los +
            e.owned.stars,
        );
        if (fallback) {
          equipInSlot(pool, ship, slotIdx, fallback.owned.instanceId);
        }
      }
      continue;
    }

    if (SUB_TYPES.has(stype)) continue;

    for (const slotIdx of getOpenMainSlotIndices(ship, 'first')) {
      const currentEntries = getAllEquippedEntries(ship);
      const radarCount = countShipRadars(ship);
      const mainGunCount = currentEntries.filter((e) => isMainGun(e.master)).length;
      const secGunCount = currentEntries.filter((e) => isSecondaryGun(e.master)).length;
      const hasMidgetSub = currentEntries.some((e) => e.master.type === EQ_TYPE.MIDGET_SUB);
      const hasSonar = currentEntries.some((e) => isSonar(e.master));
      const forbidTorpedo = mainGunCount >= 1 || secGunCount >= 1 || stype === 'CLT';
      const fleetStarShells = countFleetStarShells(states);
      const fleetSearchlights = countFleetSearchlights(states);
      const isNightCi = ship.role === 'night-ci';
      const canFillAntiInstall = (e: PoolEntry): boolean =>
        isInstallationMap &&
        (e.master.type === EQ_TYPE.GROUND_ROCKET ||
          ((e.master.type === EQ_TYPE.LANDING_TANK || isAntiInstallationLandingCraft(e.master)) &&
            canProactivelyEquipAntiInstallDlc(ship.masterShip)));

      const filler = pool.findBest(
        (e) => {
          if (!canEquipInMainSlot(ship, slotIdx, e.master)) return false;
          if (isRadar(e.master) && radarCount >= 1) return false;
          if (e.master.type === EQ_TYPE.MIDGET_SUB && hasMidgetSub) return false;
          if (isMainGun(e.master) && (mainGunCount >= 2 || isNightCi)) return false;
          if (e.master.type === EQ_TYPE.ENGINE || e.master.type === EQ_TYPE.DRUM) return false;
          if (e.master.type === EQ_TYPE.TORPEDO && forbidTorpedo) return false;
          if (e.master.type === EQ_TYPE.TYPE3_SHELL && !isInstallationMap) return false;
          if (e.master.type === EQ_TYPE.STAR_SHELL && fleetStarShells >= 1) return false;
          if (isSearchlight(e.master) && fleetSearchlights >= 1) return false;

          return (
            isRadar(e.master) ||
            e.master.type === EQ_TYPE.AAFD ||
            e.master.type === EQ_TYPE.STAR_SHELL ||
            e.master.type === EQ_TYPE.SEARCHLIGHT_S ||
            e.master.type === EQ_TYPE.SEARCHLIGHT_L ||
            e.master.type === EQ_TYPE.SKILLED_LOOKOUT ||
            e.master.type === EQ_TYPE.TORPEDO ||
            e.master.type === EQ_TYPE.TYPE3_SHELL ||
            canFillAntiInstall(e) ||
            isSonar(e.master) ||
            isDepthCharge(e.master) ||
            e.master.type === EQ_TYPE.AA_GUN ||
            e.master.type === EQ_TYPE.SEAPLANE_BOMBER ||
            (mainGunCount === 0 && !isNightCi && isSecondaryGun(e.master))
          );
        },
        (e) => {
          let bonus = 0;
          if (stype === 'AV' && e.master.type === EQ_TYPE.SEAPLANE_BOMBER && getSlotSize(ship, slotIdx) > 0) {
            bonus += 65;
          }
          if (
            subMap &&
            !hasSonar &&
            isSmallSonar(e.master) &&
            (stype === 'DD' || stype === 'CL' || stype === 'CLT' || stype === 'CT')
          ) {
            bonus += 60;
          }
          if (isRadar(e.master) && radarCount === 0) {
            bonus += 45;
          }
          if (e.master.type === EQ_TYPE.AAFD && ship.masterShip.sclass === 54) {
            bonus += 42;
          }
          if (e.master.type === EQ_TYPE.TYPE3_SHELL && isInstallationMap) {
            bonus += isPrimaryInstall ? 55 : 40;
          }
          if (isAntiInstallationWeapon(e.master) && isInstallationMap) {
            bonus += isPrimaryInstall ? 52 : 34;
          }
          if (e.master.type === EQ_TYPE.SEAPLANE_BOMBER && (stype === 'CAV' || stype === 'BBV')) {
            bonus += 35;
          }
          if (
            e.master.type === EQ_TYPE.STAR_SHELL ||
            e.master.type === EQ_TYPE.SEARCHLIGHT_S ||
            e.master.type === EQ_TYPE.SEARCHLIGHT_L ||
            e.master.type === EQ_TYPE.SKILLED_LOOKOUT
          ) {
            bonus += isNightCi ? 48 : 32;
          }
          if (isSonar(e.master) && (stype === 'DD' || stype === 'CL' || stype === 'DE')) {
            bonus += hasSonar ? 10 : 25;
          }
          if (e.master.type === EQ_TYPE.AA_GUN) bonus += 20;
          if (e.master.type === EQ_TYPE.TORPEDO) bonus += isNightCi ? 25 : 15;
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

function finalizeFleetCandidatePlan(params: {
  mapId: MapId;
  archetype: FleetArchetype;
  states: readonly MutableShipState[];
  hqLevel: number;
  targetAirPower: number;
  constraints?: OptimizerConstraints;
  notes: string[];
  equipmentMode: EquipmentMode;
}): FleetCandidatePlan {
  const {
    mapId,
    archetype,
    states,
    hqLevel,
    targetAirPower,
    constraints,
    notes,
    equipmentMode,
  } = params;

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
      if (isAnyRadar(master)) hasRadar = true;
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
    id: `${mapId}:${archetype.id}:${states.map((s) => s.ownedShip.instanceId).join('-')}`,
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
    equipmentMode,
  };

  assertUniqueEquipment(plan);
  return plan;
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

  const phase = constraints?.phase ?? archetype.phase;

  // Execute the reordered 5-pass Constraint-First Solver
  runPass1RoutingGear(states, pool, archetype, notes);
  runPass2AirPower(states, pool, targetAirPower, notes);
  runPass3CombatRolesAndLoadouts(states, pool, mapId, targetAirPower, phase);
  runPass4LosMargin(states, pool, archetype, hqLevel, notes);
  runPass5FillerAndExSlots(states, pool, mapId, phase);

  return finalizeFleetCandidatePlan({
    mapId,
    archetype,
    states,
    hqLevel,
    targetAirPower,
    constraints,
    notes,
    equipmentMode: 'optimize',
  });
}

/**
 * Evaluates a candidate fleet using each ship's currently equipped gear
 * (`ownedShip.slotInstanceIds` and `ownedShip.exSlotInstanceId`) without
 * modifying or optimizing loadouts.
 */
export function evaluateEquippedFleet(params: SolveFleetEquipmentParams): FleetCandidatePlan {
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

  const equipmentByInstanceId = new Map<number, PoolEntry>();
  for (const owned of ownedEquipment) {
    if (equipmentByInstanceId.has(owned.instanceId)) continue;
    const master = catalog.equipmentById.get(owned.masterId);
    if (!master || master.isAbyssal) continue;
    equipmentByInstanceId.set(owned.instanceId, { owned, master });
  }

  const claimedInstanceIds = new Set<number>();
  const notes: string[] = ["Using player's currently equipped gear (User Default mode)."];

  const states: MutableShipState[] = ships.map((s, index) => {
    const slots: (PoolEntry | null)[] = Array.from(
      { length: s.masterShip.slotCount },
      () => null,
    );

    for (let slotIdx = 0; slotIdx < s.masterShip.slotCount; slotIdx += 1) {
      const instId = s.ownedShip.slotInstanceIds[slotIdx];
      if (instId === undefined || instId <= 0) continue;

      if (claimedInstanceIds.has(instId)) {
        notes.push(
          `Duplicate equipment instanceId ${instId} skipped on ${s.masterShip.name} slot ${slotIdx + 1}.`,
        );
        continue;
      }

      const entry = equipmentByInstanceId.get(instId);
      if (!entry) {
        notes.push(
          `Missing or unknown equipment instanceId ${instId} on ${s.masterShip.name} slot ${slotIdx + 1}.`,
        );
        continue;
      }

      slots[slotIdx] = entry;
      claimedInstanceIds.add(instId);
    }

    let exSlot: PoolEntry | null = null;
    if (
      s.ownedShip.hasExSlot &&
      s.ownedShip.exSlotInstanceId !== undefined &&
      s.ownedShip.exSlotInstanceId > 0
    ) {
      const exId = s.ownedShip.exSlotInstanceId;
      if (claimedInstanceIds.has(exId)) {
        notes.push(
          `Duplicate equipment instanceId ${exId} skipped in exSlot of ${s.masterShip.name}.`,
        );
      } else {
        const entry = equipmentByInstanceId.get(exId);
        if (!entry) {
          notes.push(
            `Missing or unknown equipment instanceId ${exId} in exSlot of ${s.masterShip.name}.`,
          );
        } else {
          exSlot = entry;
          claimedInstanceIds.add(exId);
        }
      }
    }

    return {
      index,
      ownedShip: s.ownedShip,
      masterShip: s.masterShip,
      role: s.role,
      slots,
      exSlot,
    };
  });

  return finalizeFleetCandidatePlan({
    mapId,
    archetype,
    states,
    hqLevel,
    targetAirPower,
    constraints,
    notes,
    equipmentMode: 'keep-equipped',
  });
}

/**
 * Validates a `FleetCandidatePlan` against KanColle `Help:Equipment_Setup` rules
 * and Phase 8 smart-solver invariants.
 * Returns an empty array when valid, or a list of human-readable violation strings.
 */
export function validateEquipmentSetupRules(
  plan: FleetCandidatePlan,
  catalog: MasterDataCatalog,
): string[] {
  const violations: string[] = [];
  let fleetSaiunCount = 0;

  for (const ship of plan.ships) {
    const stype = normalizeShipType(ship.masterShip.type);
    const isCarrier = CARRIER_TYPES.has(stype);
    let carrierReconCount = 0;
    let mainGunCount = 0;
    let torpedoCount = 0;
    let radarCount = 0;
    let midgetSubCount = 0;

    for (let slotIdx = 0; slotIdx < ship.slots.length; slotIdx += 1) {
      const item = ship.slots[slotIdx];
      if (!item) continue;

      const master = catalog.equipmentById.get(item.masterId);
      if (!master) {
        violations.push(
          `Unknown equipment masterId ${item.masterId} on ${ship.masterShip.name} slot ${slotIdx + 1}.`,
        );
        continue;
      }

      if (!canShipEquipItem(ship.masterShip, master, false)) {
        violations.push(
          `${ship.masterShip.name} cannot equip ${master.name} in main slot ${slotIdx + 1}.`,
        );
      }

      if (violatesSlotRestriction(ship.masterShip, slotIdx, master.type)) {
        violations.push(
          `${ship.masterShip.name} slot ${slotIdx + 1} restricts ${master.name} (type ${master.type}).`,
        );
      }

      const slotSize = ship.masterShip.slots[slotIdx] ?? 0;
      if (isAircraftEquipment(master) && slotSize <= 0) {
        violations.push(
          `${ship.masterShip.name} has aircraft ${master.name} in 0-plane slot ${slotIdx + 1}.`,
        );
      }

      if (isCarrier && isRadar(master) && slotSize > 0) {
        violations.push(
          `${ship.masterShip.name} places radar ${master.name} in non-zero plane slot ${slotIdx + 1} ([${slotSize}]).`,
        );
      }

      if (isSaiun(master)) fleetSaiunCount += 1;
      if (isCarrierRecon(master)) carrierReconCount += 1;
      if (isMainGun(master)) mainGunCount += 1;
      if (isTorpedo(master)) torpedoCount += 1;
      if (isAnyRadar(master)) radarCount += 1;
      if (master.type === EQ_TYPE.MIDGET_SUB) midgetSubCount += 1;
    }

    if (ship.exSlot) {
      const master = catalog.equipmentById.get(ship.exSlot.masterId);
      if (!master) {
        violations.push(
          `Unknown equipment masterId ${ship.exSlot.masterId} in exSlot of ${ship.masterShip.name}.`,
        );
      } else {
        if (!canShipEquipItem(ship.masterShip, master, true)) {
          violations.push(
            `${ship.masterShip.name} cannot equip ${master.name} in Reinforcement Expansion slot.`,
          );
        }
        if (isSaiun(master)) fleetSaiunCount += 1;
        if (isCarrierRecon(master)) carrierReconCount += 1;
        if (isMainGun(master)) mainGunCount += 1;
        if (isTorpedo(master)) torpedoCount += 1;
        if (isAnyRadar(master)) radarCount += 1;
        if (master.type === EQ_TYPE.MIDGET_SUB) midgetSubCount += 1;
      }
    }

    if (carrierReconCount > 1) {
      violations.push(
        `${ship.masterShip.name} equips ${carrierReconCount} Carrier Recons (max 1 per carrier).`,
      );
    }

    if (radarCount > 1) {
      violations.push(
        `${ship.masterShip.name} equips ${radarCount} Radars (max 1 per ship).`,
      );
    }

    if (midgetSubCount > 1) {
      violations.push(
        `${ship.masterShip.name} equips ${midgetSubCount} Midget Subs (max 1 per ship).`,
      );
    }

    if (mainGunCount >= 2 && torpedoCount >= 1) {
      violations.push(
        `${ship.masterShip.name} has mixed ${mainGunCount} Main Guns + ${torpedoCount} Torpedoes (forbids Night Double Attack).`,
      );
    }
  }

  if (fleetSaiunCount > 1) {
    violations.push(`Fleet equips ${fleetSaiunCount} Saiun (max 1 per fleet).`);
  }

  if (hasDuplicateEquipment(plan)) {
    violations.push('Fleet contains duplicate OwnedEquipment.instanceId assignments.');
  }

  return violations;
}

/**
 * Generates a Battleship Special Attack ("Touch") variant of a fleet candidate
 * plan by reordering the Touch flagship and partner(s) into authentic slots and
 * setting boss node formations to Echelon (4) or Double Line (2).
 *
 * Returns `null` if the fleet does not qualify for Touch, is already configured
 * identically, or if reordering significantly degrades boss routing probability.
 */
export function createSpecialTouchVariantPlan(
  plan: FleetCandidatePlan,
  mapId: MapId,
  options?: { readonly catalog?: MasterDataCatalog; readonly phase?: number },
): FleetCandidatePlan | null {
  const touch = detectSpecialTouchSetup(plan.ships.map((s) => s.masterShip));
  if (!touch) return null;

  const n = plan.ships.length;
  const reserved = new Set<number>([touch.flagshipIndex, ...touch.partnerIndices]);
  const reordered: (EquippedShipPlan | null)[] = Array.from({ length: n }, () => null);
  reordered[0] = plan.ships[touch.flagshipIndex] ?? null;

  if (touch.kind === 'nelson') {
    if (n < 5) return null;
    reordered[2] = plan.ships[touch.partnerIndices[0]!] ?? null;
    reordered[4] = plan.ships[touch.partnerIndices[1]!] ?? null;
  } else if (touch.kind === 'colorado') {
    if (n < 3) return null;
    reordered[1] = plan.ships[touch.partnerIndices[0]!] ?? null;
    reordered[2] = plan.ships[touch.partnerIndices[1]!] ?? null;
  } else {
    if (n < 2) return null;
    reordered[1] = plan.ships[touch.partnerIndices[0]!] ?? null;
  }

  const remaining = plan.ships.filter((_, idx) => !reserved.has(idx));
  let remCursor = 0;
  for (let i = 0; i < n; i += 1) {
    if (reordered[i] === null) {
      reordered[i] = remaining[remCursor++] ?? null;
    }
  }
  const orderedShips = reordered.filter((s): s is EquippedShipPlan => s !== null);
  if (orderedShips.length !== n) return null;

  const nodeFormations: Record<string, SimFormation> = { ...plan.nodeFormations };
  const mapDef = ALL_MAP_ROUTING[mapId];
  const bossNodeIds = new Set<string>();
  if (mapDef) {
    for (const [nodeId, node] of Object.entries(mapDef.nodes)) {
      if (node.kind === 'boss') bossNodeIds.add(nodeId);
    }
  }
  for (const route of plan.routing.routes) {
    if (route.reachedBoss && route.path.length > 0) {
      bossNodeIds.add(route.path[route.path.length - 1]!);
    }
  }
  for (const bossId of bossNodeIds) {
    nodeFormations[bossId] = touch.bossFormation;
  }

  const sameOrder = orderedShips.every(
    (s, idx) => s.ownedShip.instanceId === plan.ships[idx]?.ownedShip.instanceId,
  );
  const sameFormations = [...bossNodeIds].every(
    (id) => plan.nodeFormations[id] === touch.bossFormation,
  );
  if (sameOrder && sameFormations) return null;

  const catalog = options?.catalog;
  const routingShips: FleetShipRoutingInfo[] = orderedShips.map((ship, idx) => {
    let drums = 0;
    let daihatsu = 0;
    let hasRadar = false;
    let hasSurfaceRadarFlag = false;
    let hasSeaplane = false;

    if (catalog) {
      for (const item of [...ship.slots, ship.exSlot]) {
        if (!item) continue;
        const master = catalog.equipmentById.get(item.masterId);
        if (!master) continue;
        if (master.type === EQ_TYPE.DRUM) drums += 1;
        if (master.type === EQ_TYPE.LANDING_CRAFT || master.type === EQ_TYPE.LANDING_TANK) {
          daihatsu += 1;
        }
        if (isAnyRadar(master)) hasRadar = true;
        if (isSurfaceRadar(master)) hasSurfaceRadarFlag = true;
        if (master.type === EQ_TYPE.SEAPLANE_BOMBER || master.type === EQ_TYPE.SEAPLANE_FIGHTER) {
          hasSeaplane = true;
        }
      }
    }

    return {
      masterId: ship.masterShip.id,
      shipType: ship.masterShip.type,
      speed: ship.effectiveSpeed,
      isFlagship: idx === 0,
      drums,
      daihatsu,
      hasRadar,
      hasSurfaceRadar: hasSurfaceRadarFlag,
      hasSeaplane,
      isFast: ship.effectiveSpeed >= 10,
    };
  });

  const nextRouting = catalog
    ? evaluateMapRoute(mapId, {
        ships: routingShips,
        losByCn: plan.losByCn,
        phase: options?.phase,
      })
    : plan.routing;

  if (nextRouting.bossReachProbability < plan.routing.bossReachProbability - 0.05) {
    return null;
  }

  const touchNote = `Special Attack Touch setup (${touch.label}).`;
  const nextNotes = plan.notes.includes(touchNote) ? plan.notes : [...plan.notes, touchNote];

  return {
    ...plan,
    id: `${plan.id}#touch-${touch.kind}`,
    ships: orderedShips,
    routing: nextRouting,
    nodeFormations,
    notes: nextNotes,
  };
}


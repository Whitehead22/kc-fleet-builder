/**
 * Pure KanColle game-mechanics stat calculators.
 *
 * Self-contained module with no dependency on `src/data/`, using clean
 * structural input interfaces so calculators can be used by the optimizer,
 * routing engine, and UI independently.
 */

import type { ShipSpeed } from '../types/domain';

/** Standard KanColle slotitem type IDs (api_type[2]) referenced by calculators. */
export const EQUIP_TYPE = {
  MAIN_GUN_SMALL: 1,
  SECONDARY_GUN: 4,
  FIGHTER: 6,
  DIVE_BOMBER: 7,
  TORPEDO_BOMBER: 8,
  CARRIER_RECON: 9,
  RECON_SEAPLANE: 10,
  SEAPLANE_BOMBER: 11,
  SMALL_RADAR: 12,
  LARGE_RADAR: 13,
  SMALL_SONAR: 14,
  DEPTH_CHARGE: 15,
  AA_GUN: 21,
  AUTOGYRO: 25,
  ASW_PATROL: 26,
  AAFD: 36,
  LARGE_SONAR: 40,
  SEAPLANE_FIGHTER: 45,
  JET_FIGHTER_BOMBER: 57,
  LARGE_RADAR_II: 93,
  CARRIER_RECON_II: 94,
} as const;

/** Input specification for a single aircraft slot in fighter power calculations. */
export interface EquipPlaneSpec {
  /** Base anti-air stat of the aircraft */
  aa: number;
  /** Number of planes in this slot */
  slotSize: number;
  /** Equipment type ID (e.g. 6=Fighter, 7=Dive Bomber, 8=Torp Bomber, 11=Seaplane Bomber, 45=Seaplane Fighter, 57=Jet) */
  equipType: number;
  /** Akashi improvement stars (0-10) */
  stars?: number;
  /** Aircraft proficiency chevron rank (0-7) */
  ace?: number;
}

/** Input specification for an equipment item in Formula 33 (e33) LoS calculations. */
export interface EquipLosSpec {
  /** Equipment LoS stat */
  los: number;
  /** Equipment type ID */
  equipType: number;
  /** Akashi improvement stars (0-10) */
  stars?: number;
}

/** Input specification for a ship in Formula 33 (e33) LoS calculations. */
export interface ShipLosSpec {
  /** Ship naked/base LoS at current level (excluding equipment LoS) */
  baseLos: number;
  /** Equipped items contributing LoS */
  equips: EquipLosSpec[];
}

/** Input parameters for Formula 33 (e33) fleet LoS calculation. */
export interface FleetLosE33Params {
  ships: ShipLosSpec[];
  hqLevel: number;
  /** Node-specific Branching Point Coefficient (Cn, e.g. 1, 2, 3, or 4) */
  nodeFactor: number;
}

export type FleetSpeedLabel = 'Slow' | 'Fast' | 'Fast+' | 'Fastest';

export interface FleetSpeedResult {
  speed: ShipSpeed;
  label: FleetSpeedLabel;
}

/** Input specification for Opening Anti-Submarine Warfare (OASW) eligibility. */
export interface OaswShipSpec {
  /** Ship type abbreviation (e.g. 'DD', 'DE', 'CL', 'CVL') */
  shipType: string;
  /** Optional master ship ID for unconditional / special OASW ships */
  masterId?: number;
  /** Total displayed ASW stat (base + equipment) */
  displayedAsw: number;
  /** Whether the ship has at least one Sonar equipped */
  hasSonar: boolean;
  /** Optional sum of equipment ASW stats (used for DE 75+ ASW without sonar rule) */
  equipAsw?: number;
  /** Whether the ship has an ASW Patrol Aircraft or Autogyro equipped */
  hasAsPatrolOrAutogyro?: boolean;
  /** Whether the ship has an ASW-capable bomber (torp/dive bomber with ASW) equipped */
  hasAswBomber?: boolean;
  /** Whether the ship has a Depth Charge or Depth Charge Projector equipped */
  hasDepthCharge?: boolean;
}

/** Input specification for an equipment item in AACI detection. */
export interface AaciEquipSpec {
  /** Optional master equipment ID (used for unique AACI setups like Atlanta-class) */
  masterId?: number;
  /** Equipment type ID */
  equipType: number;
  /** Equipment anti-air stat */
  aa: number;
  /** True if the equipment is a High-Angle gun */
  isHighAngle?: boolean;
  /** True if the equipment is an Air Radar (defaults to Radar with AA >= 2) */
  isAirRadar?: boolean;
  /** True if the equipment is a Concentrated AA Machine Gun (defaults to AA Gun with AA >= 9) */
  isConcentratedAaGun?: boolean;
  /** True if the equipment is an AAFD or has a built-in AAFD (defaults to equipType === 36) */
  isAafd?: boolean;
}

/** Input specification for a ship in AACI detection. */
export interface AaciShipSpec {
  /** Ship class ID (sclass, e.g. 54=Akizuki-class, 91=Fletcher-class) */
  shipClass?: number;
  /** Master ship ID (e.g. 428=Maya Kai Ni) */
  masterId?: number;
  /** Equipped items on the ship */
  equips: AaciEquipSpec[];
}

// ---------------------------------------------------------------------------
// 1. Ship Level Stat Interpolation
// ---------------------------------------------------------------------------

/**
 * Interpolates a level-scaling ship stat (EV, ASW, LOS) from base (Lv.0) and
 * Lv.99 maximum values using KanColle's integer scaling formula:
 * `base + Math.floor(((maxAt99 - base) * level) / 99)`
 */
export function interpolateShipStat(
  base: number,
  maxAt99: number,
  level: number,
): number {
  const clampedLevel = Math.max(0, level);
  return base + Math.floor(((maxAt99 - base) * clampedLevel) / 99);
}

// ---------------------------------------------------------------------------
// 2 & 3. Fighter Power (Slot & Fleet)
// ---------------------------------------------------------------------------

const AIR_COMBAT_EQUIP_TYPES = new Set<number>([
  EQUIP_TYPE.FIGHTER,
  EQUIP_TYPE.DIVE_BOMBER,
  EQUIP_TYPE.TORPEDO_BOMBER,
  EQUIP_TYPE.SEAPLANE_BOMBER,
  EQUIP_TYPE.SEAPLANE_FIGHTER,
  EQUIP_TYPE.JET_FIGHTER_BOMBER,
]);

/** Guaranteed minimum internal proficiency for each chevron rank 0..7. */
const INTERNAL_PROFICIENCY_MIN = [0, 10, 25, 40, 55, 70, 85, 100] as const;

/** Fixed rank bonus by proficiency 0..7 for Fighters and Seaplane Fighters. */
const FIGHTER_RANK_BONUS = [0, 0, 2, 5, 9, 14, 14, 22] as const;

/** Fixed rank bonus by proficiency 0..7 for Seaplane Bombers. */
const SEAPLANE_BOMBER_RANK_BONUS = [0, 0, 1, 1, 1, 3, 3, 6] as const;

function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.floor(value)));
}

/**
 * Calculates the fighter power contribution of a single aircraft slot.
 *
 * Uses the standard KanColle formula:
 * `Math.floor(Math.sqrt(slotSize) * (aa + impBonus) + rankBonus + Math.sqrt(internalProficiency / 10))`
 *
 * Uses the conservative lower-bound internal proficiency for each ace rank (0..7)
 * so air state thresholds (AS / AS+) are never overestimated.
 */
export function calculateSlotFighterPower(params: EquipPlaneSpec): number {
  const { aa, slotSize, equipType, stars = 0, ace = 0 } = params;

  if (slotSize <= 0 || !AIR_COMBAT_EQUIP_TYPES.has(equipType)) {
    return 0;
  }

  const clampedStars = clampInt(stars, 0, 10);
  const clampedAce = clampInt(ace, 0, 7);

  let impBonus = 0;
  if (
    equipType === EQUIP_TYPE.FIGHTER ||
    equipType === EQUIP_TYPE.SEAPLANE_FIGHTER ||
    equipType === EQUIP_TYPE.JET_FIGHTER_BOMBER
  ) {
    impBonus = 0.2 * clampedStars;
  } else if (equipType === EQUIP_TYPE.DIVE_BOMBER && aa > 0) {
    // Only fighter-bombers (dive bombers with non-zero AA) receive AA improvement bonus.
    impBonus = 0.25 * clampedStars;
  }

  let rankBonus = 0;
  if (
    equipType === EQUIP_TYPE.FIGHTER ||
    equipType === EQUIP_TYPE.SEAPLANE_FIGHTER
  ) {
    rankBonus = FIGHTER_RANK_BONUS[clampedAce];
  } else if (equipType === EQUIP_TYPE.SEAPLANE_BOMBER) {
    rankBonus = SEAPLANE_BOMBER_RANK_BONUS[clampedAce];
  }

  const internalBonus = Math.sqrt(INTERNAL_PROFICIENCY_MIN[clampedAce] / 10);
  const rawPower = Math.sqrt(slotSize) * (aa + impBonus) + rankBonus + internalBonus;

  return Math.max(0, Math.floor(rawPower));
}

/**
 * Calculates total fleet fighter power by summing all individual aircraft slots.
 */
export function calculateFleetFighterPower(slots: EquipPlaneSpec[]): number {
  let total = 0;
  for (const slot of slots) {
    total += calculateSlotFighterPower(slot);
  }
  return total;
}

// ---------------------------------------------------------------------------
// 4. Formula 33 (e33) Effective Line of Sight
// ---------------------------------------------------------------------------

function getLosEquipWeight(equipType: number): number {
  switch (equipType) {
    case EQUIP_TYPE.DIVE_BOMBER:
      return 0.6;
    case EQUIP_TYPE.TORPEDO_BOMBER:
      return 0.8;
    case EQUIP_TYPE.CARRIER_RECON:
    case EQUIP_TYPE.CARRIER_RECON_II:
      return 1.0;
    case EQUIP_TYPE.RECON_SEAPLANE:
      return 1.2;
    case EQUIP_TYPE.SEAPLANE_BOMBER:
      return 1.1;
    case EQUIP_TYPE.SMALL_RADAR:
    case EQUIP_TYPE.LARGE_RADAR:
    case EQUIP_TYPE.LARGE_RADAR_II:
    case EQUIP_TYPE.SEAPLANE_FIGHTER:
      return 0.6;
    default:
      return 0.6;
  }
}

function getLosImprovementFactor(equipType: number): number {
  switch (equipType) {
    case EQUIP_TYPE.CARRIER_RECON:
    case EQUIP_TYPE.CARRIER_RECON_II:
    case EQUIP_TYPE.RECON_SEAPLANE:
      return 1.2;
    case EQUIP_TYPE.SEAPLANE_BOMBER:
      return 1.15;
    case EQUIP_TYPE.SMALL_RADAR:
      return 1.25;
    case EQUIP_TYPE.LARGE_RADAR:
    case EQUIP_TYPE.LARGE_RADAR_II:
      return 1.4;
    default:
      return 0;
  }
}

/**
 * Calculates fleet effective Line of Sight using KanColle Formula 33 (e33):
 *
 * `sum(sqrt(shipBaseLoS)) + Cn * sum(weight * (equipLoS + impFactor * sqrt(stars))) - ceil(0.4 * hqLevel) + 2 * (6 - shipCount)`
 */
export function calculateFleetLosE33(params: FleetLosE33Params): number {
  const { ships, hqLevel, nodeFactor } = params;

  let shipLosSum = 0;
  let equipLosSum = 0;

  for (const ship of ships) {
    shipLosSum += Math.sqrt(Math.max(0, ship.baseLos));
    for (const equip of ship.equips) {
      const weight = getLosEquipWeight(equip.equipType);
      const stars = clampInt(equip.stars ?? 0, 0, 10);
      const impBonus = getLosImprovementFactor(equip.equipType) * Math.sqrt(stars);
      equipLosSum += weight * (equip.los + impBonus);
    }
  }

  const hqPenalty = Math.ceil(0.4 * Math.max(0, hqLevel));
  const emptySlotBonus = 2 * (6 - ships.length);

  return shipLosSum + nodeFactor * equipLosSum - hqPenalty + emptySlotBonus;
}

// ---------------------------------------------------------------------------
// 5. Fleet Speed
// ---------------------------------------------------------------------------

const SPEED_LABELS: Record<ShipSpeed, FleetSpeedLabel> = {
  5: 'Slow',
  10: 'Fast',
  15: 'Fast+',
  20: 'Fastest',
};

/**
 * Determines overall fleet speed, equal to the slowest ship in the fleet.
 * Defaults to `{ speed: 5, label: 'Slow' }` if the speed list is empty.
 */
export function calculateFleetSpeed(speeds: ShipSpeed[]): FleetSpeedResult {
  if (speeds.length === 0) {
    return { speed: 5, label: 'Slow' };
  }

  let minSpeed: ShipSpeed = speeds[0];
  for (let i = 1; i < speeds.length; i += 1) {
    if (speeds[i] < minSpeed) {
      minSpeed = speeds[i];
    }
  }

  return {
    speed: minSpeed,
    label: SPEED_LABELS[minSpeed],
  };
}

// ---------------------------------------------------------------------------
// 6. Opening Anti-Submarine Warfare (OASW)
// ---------------------------------------------------------------------------

/** Master ship IDs capable of unconditional OASW (no ASW threshold or sonar needed). */
const UNCONDITIONAL_OASW_SHIP_IDS = new Set<number>([
  141, // Isuzu Kai Ni
  478, // Tatsuta Kai Ni
  561, // Samuel B. Roberts
  681, // Samuel B. Roberts Kai
  920, // Samuel B. Roberts Mk.II
  562, // Johnston
  689, // Johnston Kai
  596, // Fletcher
  690, // Fletcher Kai / Johnston variant
  692, // Fletcher Kai
  628, // Fletcher Kai Mod.2
  629, // Fletcher Mk.II
  519, // Jervis
  394, // Jervis Kai
  520, // Janus
  893, // Janus Kai
  624, // Yuubari Kai Ni D
  726, // Heywood L.E. Kai
  737, // Richard P. Leary Kai
]);

/** Escort CVLs with lower OASW thresholds (Taiyou-class, Shinyou, Zuihou K2B, Gambier Bay Mk.II). */
const ESCORT_CVL_SHIP_IDS = new Set<number>([
  380, // Taiyou Kai
  526, // Taiyou
  529, // Taiyou Kai Ni
  381, // Shinyou Kai
  534, // Shinyou
  536, // Shinyou Kai Ni
  560, // Zuihou Kai Ni B
  707, // Gambier Bay Mk.II
]);

const STANDARD_OASW_SHIP_TYPES = new Set<string>([
  'DD',
  'CL',
  'CLT',
  'CT',
  'AO',
  'LHA',
]);

/**
 * Determines whether a ship can perform Opening Anti-Submarine Warfare (OASW).
 */
export function canPerformOasw(spec: OaswShipSpec): boolean {
  const {
    shipType,
    masterId,
    displayedAsw,
    hasSonar,
    equipAsw = 0,
    hasAsPatrolOrAutogyro = false,
    hasAswBomber = false,
  } = spec;

  if (masterId !== undefined && UNCONDITIONAL_OASW_SHIP_IDS.has(masterId)) {
    return true;
  }

  const normalizedType = shipType.toUpperCase();

  // Escort (DE): 60+ ASW with Sonar, or 75+ ASW with >= 4 equipment ASW.
  if (normalizedType === 'DE') {
    if (displayedAsw >= 60 && hasSonar) {
      return true;
    }
    if (displayedAsw >= 75 && equipAsw >= 4) {
      return true;
    }
    return false;
  }

  // Light Carrier (CVL): requires an ASW-capable aircraft.
  if (normalizedType === 'CVL') {
    const hasAswAircraft = hasAswBomber || hasAsPatrolOrAutogyro;
    if (!hasAswAircraft) {
      return false;
    }

    if (masterId !== undefined && ESCORT_CVL_SHIP_IDS.has(masterId)) {
      if (displayedAsw >= 65) {
        return true;
      }
      if (displayedAsw >= 50 && hasSonar) {
        return true;
      }
      return false;
    }

    // Standard CVL rules
    if (displayedAsw >= 100 && hasSonar) {
      return true;
    }
    if (displayedAsw >= 65 && hasAsPatrolOrAutogyro && hasSonar) {
      return true;
    }
    return false;
  }

  // Standard surface ASW ships (DD, CL, CLT, CT, AO, LHA): 100+ ASW + Sonar.
  if (STANDARD_OASW_SHIP_TYPES.has(normalizedType)) {
    return displayedAsw >= 100 && hasSonar;
  }

  return false;
}

// ---------------------------------------------------------------------------
// 7. Anti-Air Cut-In (AACI) Detection
// ---------------------------------------------------------------------------

const AKIZUKI_CLASS_ID = 54;
const FLETCHER_CLASS_ID = 91;
const ATLANTA_CLASS_ID = 99;
const MAYA_KAI_NI_ID = 428;
const ISUZU_KAI_NI_ID = 141;
const KASUMI_KAI_NI_B_ID = 470;
const YUUBARI_KAI_NI_ID = 622;
const YURA_KAI_NI_ID = 488;

function isRadarEquip(equip: AaciEquipSpec): boolean {
  return (
    equip.equipType === EQUIP_TYPE.SMALL_RADAR ||
    equip.equipType === EQUIP_TYPE.LARGE_RADAR ||
    equip.equipType === EQUIP_TYPE.LARGE_RADAR_II ||
    Boolean(equip.isAirRadar)
  );
}

/**
 * Detects eligible KanColle Anti-Air Cut-In (AACI) API IDs for a ship and its
 * equipment loadout. Returns unique matching API IDs sorted in ascending order.
 */
export function detectAaciTypes(spec: AaciShipSpec): number[] {
  const { shipClass, masterId, equips } = spec;

  let haCount = 0;
  let builtInHaCount = 0;
  let separateAafdCount = 0;
  let radarCount = 0;
  let airRadarCount = 0;
  let aaGunCount = 0;
  let cdmgCount = 0;
  let atlantaDpGfcsCount = 0; // masterId 363
  let atlantaDpCount = 0; // masterId 362
  let gfcsMk37Count = 0; // masterId 307
  let medHighAaGunCount = 0; // fallback for Atlanta without masterId
  let hasAnyEquipMasterId = false;

  for (const equip of equips) {
    if (equip.masterId !== undefined) {
      hasAnyEquipMasterId = true;
      if (equip.masterId === 363) atlantaDpGfcsCount += 1;
      if (equip.masterId === 362) atlantaDpCount += 1;
      if (equip.masterId === 307) gfcsMk37Count += 1;
    }

    const isHa = Boolean(equip.isHighAngle);
    const isAafd = equip.isAafd ?? equip.equipType === EQUIP_TYPE.AAFD;
    const isRadar = isRadarEquip(equip);
    const isAirRadar = equip.isAirRadar ?? (isRadar && equip.aa >= 2);
    const isCdmg =
      equip.isConcentratedAaGun ??
      (equip.equipType === EQUIP_TYPE.AA_GUN && equip.aa >= 9);
    const isAaGun = equip.equipType === EQUIP_TYPE.AA_GUN || isCdmg;

    if (equip.equipType === 2 && equip.aa >= 9) {
      medHighAaGunCount += 1;
    }

    if (isHa) {
      haCount += 1;
      if (isAafd) {
        builtInHaCount += 1;
      }
    } else if (isAafd) {
      separateAafdCount += 1;
    }

    if (isRadar) {
      radarCount += 1;
    }
    if (isAirRadar) {
      airRadarCount += 1;
    }
    if (isAaGun) {
      aaGunCount += 1;
    }
    if (isCdmg) {
      cdmgCount += 1;
    }
  }

  const hasAafd = builtInHaCount > 0 || separateAafdCount > 0;
  const detected = new Set<number>();

  // Akizuki-class AACI (#1, #2, #3)
  if (shipClass === AKIZUKI_CLASS_ID) {
    if (haCount >= 2 && radarCount >= 1) {
      detected.add(1);
    }
    if (haCount >= 1 && radarCount >= 1) {
      detected.add(2);
    }
    if (haCount >= 2) {
      detected.add(3);
    }
  }

  // Maya Kai Ni AACI (#10, #11)
  if (masterId === MAYA_KAI_NI_ID) {
    if (haCount >= 1 && cdmgCount >= 1 && airRadarCount >= 1) {
      detected.add(10);
    }
    if (haCount >= 1 && cdmgCount >= 1) {
      detected.add(11);
    }
  }

  // Isuzu Kai Ni AACI (#14, #15)
  if (masterId === ISUZU_KAI_NI_ID) {
    if (haCount >= 1 && aaGunCount >= 1 && airRadarCount >= 1) {
      detected.add(14);
    }
    if (haCount >= 1 && aaGunCount >= 1) {
      detected.add(15);
    }
  }

  // Kasumi Kai Ni B / Yuubari Kai Ni AACI (#16, #17)
  if (masterId === KASUMI_KAI_NI_B_ID || masterId === YUUBARI_KAI_NI_ID) {
    if (haCount >= 1 && aaGunCount >= 1 && airRadarCount >= 1) {
      detected.add(16);
    }
    if (masterId === KASUMI_KAI_NI_B_ID && haCount >= 1 && aaGunCount >= 1) {
      detected.add(17);
    }
  }

  // Yura Kai Ni AACI (#21)
  if (masterId === YURA_KAI_NI_ID && haCount >= 1 && airRadarCount >= 1) {
    detected.add(21);
  }

  // Fletcher-class AACI (#34, #35, #36, #37)
  if (shipClass === FLETCHER_CLASS_ID) {
    if (builtInHaCount >= 2) {
      detected.add(34);
    }
    if (builtInHaCount >= 1 && haCount >= 2) {
      detected.add(35);
    }
    if (haCount >= 2 && airRadarCount >= 1) {
      detected.add(36);
    }
    if (haCount >= 2) {
      detected.add(37);
    }
  }

  // Atlanta-class AACI (#38, #39, #40, #41)
  if (shipClass === ATLANTA_CLASS_ID) {
    if (hasAnyEquipMasterId) {
      const totalAtlantaDp = atlantaDpGfcsCount + atlantaDpCount;
      if (atlantaDpGfcsCount >= 2) {
        detected.add(38);
      }
      if (atlantaDpGfcsCount >= 1 && atlantaDpCount >= 1) {
        detected.add(39);
      }
      if (gfcsMk37Count >= 1 && totalAtlantaDp >= 2) {
        detected.add(40);
      }
      if (totalAtlantaDp >= 2) {
        detected.add(41);
      }
    } else if (haCount >= 2 || medHighAaGunCount >= 2) {
      if (airRadarCount >= 1) {
        detected.add(40);
      }
      detected.add(41);
    }
  }

  // General AACI (#5, #7, #8, #9, #12)
  if (builtInHaCount >= 2 && airRadarCount >= 1) {
    detected.add(5);
  }
  if (haCount >= 1 && separateAafdCount >= 1 && airRadarCount >= 1) {
    detected.add(7);
  }
  if (builtInHaCount >= 1 && airRadarCount >= 1) {
    detected.add(8);
  }
  if (haCount >= 1 && hasAafd) {
    detected.add(9);
  }
  if (cdmgCount >= 1 && aaGunCount >= 2 && airRadarCount >= 1) {
    detected.add(12);
  }

  return Array.from(detected).sort((a, b) => a - b);
}

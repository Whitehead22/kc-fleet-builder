import type { MasterDataCatalog, MasterEquipment, MasterShip } from '../../data/masterData';
import type { MapId, OwnedEquipment, OwnedShip } from '../../types/domain';
import type { SimEquipInput, SimFleetInput, SimLBASInput, SimShipInput } from '../simulator/types';
import { getBaseShipRootId } from './shipScorer';
import type { EquippedShipPlan } from './types';

// ---------------------------------------------------------------------------
// 1. LBAS Combat Radius
// ---------------------------------------------------------------------------

/**
 * Curated KanColle combat radius (`distance`) table for LBAS-compatible aircraft.
 * `kcEQDATA.js` / `MasterEquipment` omits combat radius, so known aircraft IDs
 * are mapped explicitly with type-based fallbacks in `DEFAULT_RADIUS_BY_TYPE`.
 */
export const LBAS_AIRCRAFT_RADIUS: Readonly<Record<number, number>> = {
  // Land-based Attack Aircraft (type 47) & Heavy Bombers (type 53)
  168: 8,  // Type 96 Land-based Attack Aircraft
  169: 9,  // Type 1 Land-based Attack Aircraft
  170: 9,  // Type 1 Land-based Attack Aircraft (Nonaka Squadron)
  180: 10, // Type 1 Land-based Attack Aircraft Model 22A
  186: 8,  // Type 1 Land-based Attack Aircraft Model 34
  187: 9,  // Ginga
  388: 9,  // Ginga (Egusa Squadron)
  403: 8,  // Type 4 Heavy Bomber Hiryuu
  395: 7,  // Shinzan
  396: 7,  // Shinzan Kai
  224: 5,  // Bomb-carrying Type 1 Fighter Hayabusa Model III Kai (65th Squadron)
  269: 8,  // Prototype Toukai
  270: 8,  // Toukai (901 Air Group)
  401: 5,  // Do 17 Z-2

  // Land-based Interceptors / Fighters (type 48)
  175: 2,  // Raiden
  176: 3,  // Type 3 Fighter Hien
  177: 4,  // Type 3 Fighter Hien (244th Air Combat Group)
  185: 3,  // Type 3 Fighter Hien Model 1D
  201: 3,  // Shiden Model 11
  202: 3,  // Shiden Model 21 Shiden Kai
  218: 5,  // Type 4 Fighter Hayate
  221: 6,  // Type 1 Fighter Hayabusa Model II
  222: 6,  // Type 1 Fighter Hayabusa Model III A
  223: 7,  // Type 1 Fighter Hayabusa Model III A (54th Squadron)
  225: 7,  // Type 1 Fighter Hayabusa Model II (64th Squadron)
  250: 4,  // Spitfire Mk.I

  // Land-based Recon (type 49) & Flying Boats (type 41)
  311: 8,  // Type 2 Land-based Reconnaissance Aircraft
  312: 8,  // Type 2 Land-based Reconnaissance Aircraft (Skilled)
  480: 8,  // Mosquito PR Mk.IV
  138: 20, // Type 2 Large-sized Flying Boat
  178: 10, // PBY-5A Catalina

  // Carrier Fighters (type 6)
  22: 5,   // Prototype Reppuu Late Model
  53: 5,   // Reppuu Model 11
  55: 3,   // Shiden Kai 2
  21: 6,   // Type 0 Fighter Model 52
  20: 7,   // Type 0 Fighter Model 21

  // Carrier & Seaplane Recons (types 9, 10)
  54: 6,   // Saiun
  61: 6,   // Type 2 Reconnaissance Aircraft
  25: 5,   // Type 0 Reconnaissance Seaplane
  59: 5,   // Type 0 Observation Seaplane

  // Torpedo Bombers (type 8)
  16: 5,   // Type 97 Torpedo Bomber
  17: 5,   // Tenzan
  18: 5,   // Ryuusei
  52: 6,   // Ryuusei Kai
  93: 5,   // Type 97 Torpedo Bomber (Tomonaga Squadron)
  94: 5,   // Tenzan Model 12 (Tomonaga Squadron)

  // Dive Bombers (type 7)
  23: 4,   // Type 99 Dive Bomber
  24: 4,   // Suisei
  57: 4,   // Suisei Model 12A
  100: 4,  // Suisei (Egusa Squadron)
  60: 5,   // Type 0 Fighter Model 62 (Fighter-bomber)

  // Seaplane Bombers (type 11) & Seaplane Fighters (type 45)
  26: 5,   // Zuiun
  80: 5,   // Zuiun Model 12
  165: 4,  // Type 2 Seaplane Fighter Kai
  164: 4,  // Ro.44 Seaplane Fighter

  // Jet Aircraft (types 56, 57)
  199: 3,  // Jet Keiun Kai
  200: 3,  // Kikka Kai
  548: 4,  // Shinden Kai 3 (Prototype Jet Shinden)
};

/** Fallback combat radius by `MasterEquipment.type` ID. */
export const DEFAULT_RADIUS_BY_TYPE: Readonly<Record<number, number>> = {
  6: 5,   // Carrier Fighter
  7: 4,   // Dive Bomber
  8: 5,   // Torpedo Bomber
  9: 6,   // Carrier Recon
  10: 5,  // Recon Seaplane
  11: 4,  // Seaplane Bomber
  25: 2,  // Autogyro
  26: 3,  // ASW Patrol
  41: 10, // Large Flying Boat
  45: 4,  // Seaplane Fighter
  47: 8,  // Land-based Attack Aircraft
  48: 3,  // Land-based Interceptor / Fighter
  49: 8,  // Land-based Recon
  53: 7,  // Heavy Land-based Bomber
  56: 4,  // Jet Fighter
  57: 3,  // Jet Fighter-Bomber
  59: 5,  // Jet Recon
  94: 6,  // Carrier Recon II
};

/**
 * Returns the LBAS combat radius for a master equipment entry.
 */
export function getEquipmentCombatRadius(master: MasterEquipment): number {
  const known = LBAS_AIRCRAFT_RADIUS[master.id];
  if (known !== undefined) {
    return known;
  }
  return DEFAULT_RADIUS_BY_TYPE[master.type] ?? 0;
}

// ---------------------------------------------------------------------------
// 2. LBAS Map Configs
// ---------------------------------------------------------------------------

export interface LbasMapConfig {
  readonly mapId: MapId;
  readonly bases: number;
  readonly nodeDistances: Readonly<Record<string, number>>;
  readonly defaultTargets: readonly string[];
  readonly notes?: string;
}

export const LBAS_MAP_CONFIGS: Readonly<Partial<Record<MapId, LbasMapConfig>>> = {
  '6-4': {
    mapId: '6-4',
    bases: 1,
    nodeDistances: { A: 4, B: 4, C: 5, D: 5, F: 5, I: 6, J: 7, K: 7, M: 8, N: 5 },
    defaultTargets: ['N'],
    notes: '1 sortie base; boss N requires radius 5.',
  },
  '6-5': {
    mapId: '6-5',
    bases: 2,
    nodeDistances: { A: 2, B: 2, C: 3, D: 4, E: 4, F: 3, G: 5, H: 4, I: 4, J: 5, M: 5 },
    defaultTargets: ['M'],
    notes: '2 sortie bases; boss M requires radius 5.',
  },
  '7-4': {
    mapId: '7-4',
    bases: 1,
    nodeDistances: { A: 1, B: 2, E: 2, F: 2, H: 2, I: 3, J: 2, K: 3, L: 2, N: 3, P: 2 },
    defaultTargets: ['P'],
    notes: '1 sortie base; boss P requires radius 2.',
  },
  '7-5': {
    mapId: '7-5',
    bases: 1,
    nodeDistances: { B: 3, C: 4, D: 3, F: 5, J: 5, K: 6, M: 6, Q: 7, R: 7, T: 8 },
    defaultTargets: ['T', 'Q', 'K'],
    notes: 'Planning LBAS profile for 7-5 (bosses K/Q/T); distances are approximate.',
  },
};

export function isLbasMap(mapId: MapId): boolean {
  return LBAS_MAP_CONFIGS[mapId] !== undefined;
}

// ---------------------------------------------------------------------------
// 3. LBAS Slot Sizes & Formulas (kancolle-replay LandBase semantics)
// ---------------------------------------------------------------------------

const RECON_TYPES = new Set<number>([9, 10, 41, 49, 59, 94]);
const HEAVY_BOMBER_TYPE = 53;
const STANDARD_LBAS_PLANE_TYPES = new Set<number>([47, 48, 6, 7, 8, 11, 45, 56, 57]);
const LBAS_FIGHTER_ACE_BONUS = [0, 1, 3, 7, 11, 16, 17, 25] as const;
const LBAS_BOMBER_ACE_BONUS = [0, 1, 2, 3, 4, 5, 6, 8] as const;
const FIGHTER_ACE_TYPES = new Set<number>([6, 45, 48, 56]);

/**
 * Returns LBAS slot aircraft count: `4` for recons, `9` for heavy bombers,
 * `18` for all other LBAS planes, and `0` for non-LBAS items.
 */
export function getLbasSlotSize(master: MasterEquipment): number {
  if (RECON_TYPES.has(master.type)) {
    return 4;
  }
  if (master.type === HEAVY_BOMBER_TYPE) {
    return 9;
  }
  if (STANDARD_LBAS_PLANE_TYPES.has(master.type)) {
    return 18;
  }
  return 0;
}

/**
 * Computes effective LBAS squadron combat radius with recon range extension:
 * `minRadius + Math.min(reconCap, Math.round(Math.sqrt(maxReconRadius - minRadius)))`
 * where `reconCap` is `3` if a Type 41 flying boat holds `maxReconRadius`, else `2`.
 */
export function getLbasSquadronRadius(equips: readonly MasterEquipment[]): number {
  if (equips.length === 0) {
    return 0;
  }

  let minRadius = Infinity;
  let maxReconRadius = -Infinity;
  let hasFlyingBoatAtMax = false;

  for (const eq of equips) {
    const radius = getEquipmentCombatRadius(eq);
    if (radius < minRadius) {
      minRadius = radius;
    }
    if (RECON_TYPES.has(eq.type)) {
      if (radius > maxReconRadius) {
        maxReconRadius = radius;
        hasFlyingBoatAtMax = eq.type === 41;
      } else if (radius === maxReconRadius && eq.type === 41) {
        hasFlyingBoatAtMax = true;
      }
    }
  }

  if (!Number.isFinite(minRadius)) {
    return 0;
  }

  let extension = 0;
  if (maxReconRadius > minRadius) {
    const reconCap = hasFlyingBoatAtMax ? 3 : 2;
    extension = Math.min(reconCap, Math.round(Math.sqrt(maxReconRadius - minRadius)));
  }

  return minRadius + extension;
}

/**
 * Computes LBAS sortie fighter power for a squadron matching
 * `vendor/kancolle-replay/js/kcships.js` `LandBase.prototype.airPower`.
 */
export function calculateLbasSquadronFighterPower(
  entries: readonly { master: MasterEquipment; owned: OwnedEquipment; slots: number }[],
): number {
  let sumSlotAp = 0;
  let landScoutMod = 1.0;

  for (const { master, owned, slots } of entries) {
    const type = master.type;
    if (type === 49) {
      if (master.los >= 9) {
        landScoutMod = Math.max(landScoutMod, 1.18);
      } else {
        landScoutMod = Math.max(landScoutMod, 1.15);
      }
    }

    if (slots <= 0) {
      continue;
    }

    const stars = Math.max(0, owned.stars);
    const aaImprove =
      type === 6 || type === 45 || type === 48
        ? 0.2 * stars
        : type === 47 || type === 53
          ? 0.5 * Math.sqrt(stars)
          : master.isFighterBomber
            ? 0.25 * stars
            : 0;

    const base = master.aa + aaImprove + (type === 48 ? master.ev * 1.5 : 0);
    const aceIndex = Math.max(0, Math.min(7, Math.floor(owned.ace)));
    const aceBonus = FIGHTER_ACE_TYPES.has(type)
      ? LBAS_FIGHTER_ACE_BONUS[aceIndex]!
      : LBAS_BOMBER_ACE_BONUS[aceIndex]!;

    sumSlotAp += Math.floor(base * Math.sqrt(slots) + aceBonus);
  }

  return Math.floor(sumSlotAp * landScoutMod);
}

// ---------------------------------------------------------------------------
// 4. LBAS Planner
// ---------------------------------------------------------------------------

export interface LbasSquadronPlan {
  readonly baseIndex: number;
  readonly equipment: readonly OwnedEquipment[];
  readonly slots: readonly number[];
  readonly fighterPower: number;
  readonly radius: number;
  readonly targetNodes: readonly string[];
  readonly mode: 'sortie';
}

export interface LbasPlan {
  readonly mapId: MapId;
  readonly squadrons: readonly LbasSquadronPlan[];
  readonly lbas: readonly SimLBASInput[];
  readonly nodeAssignments: Readonly<Record<string, readonly number[]>>;
  readonly usedEquipmentIds: readonly number[];
  readonly notes: readonly string[];
}

export interface PlanLbasParams {
  readonly mapId: MapId;
  readonly routeNodes: readonly string[];
  readonly ownedEquipment: readonly OwnedEquipment[];
  readonly usedEquipmentIds: ReadonlySet<number> | readonly number[];
  readonly catalog: MasterDataCatalog;
  readonly enemyAirByNode?: Readonly<Record<string, number>>;
}

interface LbasEquipCandidate {
  readonly owned: OwnedEquipment;
  readonly master: MasterEquipment;
  readonly radius: number;
  readonly slotSize: number;
}

const LBAS_FIGHTER_TYPES = new Set<number>([48, 6]);
const LBAS_LAND_BOMBER_TYPES = new Set<number>([47, 53]);
const LBAS_FALLBACK_BOMBER_TYPES = new Set<number>([7, 8, 11]);

function toIdSet(ids: ReadonlySet<number> | readonly number[]): Set<number> {
  return ids instanceof Set ? new Set(ids) : new Set(ids);
}

function scoreLbasFighter(entry: LbasEquipCandidate): number {
  const typeBonus = entry.master.type === 48 ? 0.5 : 0;
  const sortieAa = entry.master.aa + (entry.master.type === 48 ? entry.master.ev * 1.5 : 0);
  return sortieAa + typeBonus + entry.owned.stars * 0.2 + entry.owned.ace * 0.1;
}

function scoreLbasBomber(entry: LbasEquipCandidate): number {
  const isLandBomber = LBAS_LAND_BOMBER_TYPES.has(entry.master.type);
  const landTier = isLandBomber ? 1000 : 0;
  const slotWeight = entry.slotSize === 18 ? 20 : entry.slotSize === 9 ? 10 : 0;
  const offensive = entry.master.tp * 1.2 + entry.master.diveBomb;
  return landTier + slotWeight + offensive * 2 + entry.master.aa * 0.5 + entry.owned.stars * 0.2 + entry.owned.ace * 0.1;
}

function scoreLbasRecon(entry: LbasEquipCandidate): number {
  // Prefer Type 49 Land Recon when range suffices (gives 1.15/1.18 FP bonus),
  // otherwise higher radius (Type 41 Flying Boat gives +3 cap) and higher LoS.
  const landReconBonus = entry.master.type === 49 ? 25 : entry.master.type === 41 ? 15 : 0;
  return entry.radius * 4 + landReconBonus + entry.master.los + entry.owned.stars * 0.1;
}

function selectSquadronDirect(
  pool: readonly LbasEquipCandidate[],
  targetDistance: number,
  needsFighter: boolean,
): LbasEquipCandidate[] {
  const fighters = pool
    .filter((e) => LBAS_FIGHTER_TYPES.has(e.master.type) && e.radius >= targetDistance)
    .sort((a, b) => scoreLbasFighter(b) - scoreLbasFighter(a) || a.owned.instanceId - b.owned.instanceId);

  const bombers = pool
    .filter(
      (e) =>
        (LBAS_LAND_BOMBER_TYPES.has(e.master.type) || LBAS_FALLBACK_BOMBER_TYPES.has(e.master.type)) &&
        e.radius >= targetDistance,
    )
    .sort((a, b) => scoreLbasBomber(b) - scoreLbasBomber(a) || a.owned.instanceId - b.owned.instanceId);

  const chosen: LbasEquipCandidate[] = [];
  if (needsFighter && fighters.length > 0) {
    chosen.push(fighters[0]!);
  }
  const remainingSlots = 4 - chosen.length;
  for (let i = 0; i < Math.min(remainingSlots, bombers.length); i++) {
    chosen.push(bombers[i]!);
  }
  return chosen;
}

function selectSquadronWithRecon(
  pool: readonly LbasEquipCandidate[],
  targetDistance: number,
  needsFighter: boolean,
): LbasEquipCandidate[] | null {
  const recons = pool
    .filter((e) => RECON_TYPES.has(e.master.type))
    .sort((a, b) => scoreLbasRecon(b) - scoreLbasRecon(a) || a.owned.instanceId - b.owned.instanceId);

  let bestChoice: LbasEquipCandidate[] | null = null;
  let bestScore = -Infinity;

  for (const recon of recons) {
    const reconCap = recon.master.type === 41 ? 3 : 2;
    const minNeededForRecon = (() => {
      if (recon.radius >= targetDistance) {
        // Solve smallest integer r in [1..targetDistance] where r + min(reconCap, round(sqrt(recon.radius - r))) >= targetDistance
        for (let r = 1; r <= targetDistance; r++) {
          const ext = recon.radius > r ? Math.min(reconCap, Math.round(Math.sqrt(recon.radius - r))) : 0;
          if (r + ext >= targetDistance) {
            return r;
          }
        }
      }
      return targetDistance;
    })();

    const fighters = pool
      .filter(
        (e) =>
          e.owned.instanceId !== recon.owned.instanceId &&
          LBAS_FIGHTER_TYPES.has(e.master.type) &&
          e.radius >= minNeededForRecon,
      )
      .sort((a, b) => scoreLbasFighter(b) - scoreLbasFighter(a) || a.owned.instanceId - b.owned.instanceId);

    const bombers = pool
      .filter(
        (e) =>
          e.owned.instanceId !== recon.owned.instanceId &&
          (LBAS_LAND_BOMBER_TYPES.has(e.master.type) || LBAS_FALLBACK_BOMBER_TYPES.has(e.master.type)) &&
          e.radius >= minNeededForRecon,
      )
      .sort((a, b) => scoreLbasBomber(b) - scoreLbasBomber(a) || a.owned.instanceId - b.owned.instanceId);

    const candidate: LbasEquipCandidate[] = [recon];
    let hasFighter = false;
    if (needsFighter && fighters.length > 0) {
      candidate.push(fighters[0]!);
      hasFighter = true;
    }
    const remaining = 4 - candidate.length;
    for (let i = 0; i < Math.min(remaining, bombers.length); i++) {
      candidate.push(bombers[i]!);
    }

    // Need at least one combat plane (fighter or bomber), and actual squadron radius must reach targetDistance
    if (candidate.length < 2) {
      continue;
    }
    const radius = getLbasSquadronRadius(candidate.map((c) => c.master));
    if (radius < targetDistance) {
      continue;
    }

    const fp = calculateLbasSquadronFighterPower(
      candidate.map((c) => ({ master: c.master, owned: c.owned, slots: c.slotSize })),
    );
    const combatCount = candidate.length - 1;
    const landBomberCount = candidate.filter((c) => LBAS_LAND_BOMBER_TYPES.has(c.master.type)).length;
    const score =
      (needsFighter && hasFighter ? 10000 : 0) +
      combatCount * 1500 +
      landBomberCount * 400 +
      fp * 2 +
      scoreLbasRecon(recon) * 0.1;

    if (score > bestScore) {
      bestScore = score;
      bestChoice = candidate;
    }
  }

  return bestChoice;
}

function resolveLbasTargetNode(
  config: LbasMapConfig,
  routeNodes: readonly string[],
): string | null {
  for (let i = routeNodes.length - 1; i >= 0; i--) {
    const node = routeNodes[i];
    if (node !== undefined && config.nodeDistances[node] !== undefined) {
      return node;
    }
  }
  for (const fallback of config.defaultTargets) {
    if (config.nodeDistances[fallback] !== undefined) {
      return fallback;
    }
  }
  return null;
}

/**
 * Plans sortie LBAS squadrons for LBAS-enabled maps (`6-4`, `6-5`, `7-4`, `7-5`),
 * strictly excluding `usedEquipmentIds` and never reusing equipment across bases.
 */
export function planLbas(params: PlanLbasParams): LbasPlan | null {
  const config = LBAS_MAP_CONFIGS[params.mapId];
  if (!config) {
    return null;
  }

  const targetNode = resolveLbasTargetNode(config, params.routeNodes);
  if (targetNode === null) {
    return null;
  }

  const targetDistance = config.nodeDistances[targetNode]!;
  const targetEnemyAir = params.enemyAirByNode?.[targetNode] ?? 0;
  const needsFighter = targetEnemyAir >= 120;

  const workingUsed = toIdSet(params.usedEquipmentIds);
  const allCandidates: LbasEquipCandidate[] = [];

  for (const owned of params.ownedEquipment) {
    if (workingUsed.has(owned.instanceId)) {
      continue;
    }
    const master = params.catalog.equipmentById.get(owned.masterId);
    if (!master || master.isAbyssal) {
      continue;
    }
    const slotSize = getLbasSlotSize(master);
    if (slotSize <= 0) {
      continue;
    }
    const radius = getEquipmentCombatRadius(master);
    if (radius <= 0) {
      continue;
    }
    allCandidates.push({ owned, master, radius, slotSize });
  }

  const squadrons: LbasSquadronPlan[] = [];
  const lbasInputs: SimLBASInput[] = [];
  const newlyUsedEquipmentIds: number[] = [];
  const notes: string[] = [];

  if (config.notes) {
    notes.push(config.notes);
  }

  for (let i = 0; i < config.bases; i++) {
    const baseIndex = i + 1;
    const availablePool = allCandidates.filter((c) => !workingUsed.has(c.owned.instanceId));
    if (availablePool.length === 0) {
      break;
    }

    const direct = selectSquadronDirect(availablePool, targetDistance, needsFighter);
    const directHasFighter = direct.some((c) => LBAS_FIGHTER_TYPES.has(c.master.type));
    const directBomberCount = direct.filter(
      (c) => LBAS_LAND_BOMBER_TYPES.has(c.master.type) || LBAS_FALLBACK_BOMBER_TYPES.has(c.master.type),
    ).length;

    let selected: LbasEquipCandidate[] | null = direct.length > 0 ? direct : null;

    const directIsFullTarget = needsFighter
      ? directHasFighter && direct.length === 4
      : directBomberCount === 4;

    if (!directIsFullTarget) {
      const reconChoice = selectSquadronWithRecon(availablePool, targetDistance, needsFighter);
      if (reconChoice) {
        const reconHasFighter = reconChoice.some((c) => LBAS_FIGHTER_TYPES.has(c.master.type));
        const reconBomberCount = reconChoice.filter(
          (c) => LBAS_LAND_BOMBER_TYPES.has(c.master.type) || LBAS_FALLBACK_BOMBER_TYPES.has(c.master.type),
        ).length;

        const useRecon =
          direct.length === 0 ||
          (needsFighter && !directHasFighter && reconHasFighter) ||
          (reconHasFighter === directHasFighter && reconBomberCount > directBomberCount);

        if (useRecon) {
          selected = reconChoice;
          notes.push(`Base ${baseIndex} uses recon range extension to reach node ${targetNode} (distance ${targetDistance}).`);
        }
      }
    }

    if (!selected || selected.length === 0) {
      notes.push(`Base ${baseIndex} omitted: no available LBAS planes reach node ${targetNode} (distance ${targetDistance}).`);
      continue;
    }

    for (const item of selected) {
      workingUsed.add(item.owned.instanceId);
      newlyUsedEquipmentIds.push(item.owned.instanceId);
    }

    const equipment = selected.map((c) => c.owned);
    const masters = selected.map((c) => c.master);
    const slots = selected.map((c) => c.slotSize);
    const fighterPower = calculateLbasSquadronFighterPower(
      selected.map((c) => ({ master: c.master, owned: c.owned, slots: c.slotSize })),
    );
    const radius = getLbasSquadronRadius(masters);

    squadrons.push({
      baseIndex,
      equipment,
      slots,
      fighterPower,
      radius,
      targetNodes: [targetNode],
      mode: 'sortie',
    });

    lbasInputs.push({
      equips: equipment.map((eq) => ({
        masterId: eq.masterId,
        improve: eq.stars,
        proficiency: eq.ace,
      })),
      slots: [...slots],
    });
  }

  if (squadrons.length === 0) {
    return null;
  }

  const waves: number[] = [];
  for (const sq of squadrons) {
    waves.push(sq.baseIndex, sq.baseIndex);
  }

  return {
    mapId: params.mapId,
    squadrons,
    lbas: lbasInputs,
    nodeAssignments: {
      [targetNode]: waves,
    },
    usedEquipmentIds: newlyUsedEquipmentIds,
    notes,
  };
}

// ---------------------------------------------------------------------------
// 5. Shelling Support Builder (kancolle-replay supportType === 2)
// ---------------------------------------------------------------------------

export interface SupportShipPlan {
  readonly ownedShip: OwnedShip;
  readonly masterShip: MasterShip;
  readonly equipment: readonly OwnedEquipment[];
}

export interface SupportFleetPlan {
  readonly kind: 'node' | 'boss';
  readonly ships: readonly SupportShipPlan[];
  readonly fleet: SimFleetInput;
  readonly notes: readonly string[];
}

export interface BuildSupportParams {
  readonly mapId: MapId;
  readonly ownedShips: readonly OwnedShip[];
  readonly ownedEquipment: readonly OwnedEquipment[];
  readonly usedShipInstanceIds: ReadonlySet<number> | readonly number[];
  readonly usedBaseRootIds: ReadonlySet<number> | readonly number[];
  readonly usedEquipmentIds: ReadonlySet<number> | readonly number[];
  readonly catalog: MasterDataCatalog;
  readonly includeNode?: boolean;
  readonly includeBoss?: boolean;
  readonly excludedShipInstanceIds?: readonly number[];
  readonly morale?: number;
}

export interface SupportPlans {
  readonly fleetSupportN?: SupportFleetPlan;
  readonly fleetSupportB?: SupportFleetPlan;
  readonly usedShipInstanceIds: readonly number[];
  readonly usedEquipmentIds: readonly number[];
  readonly notes: readonly string[];
}

interface SupportShipCandidate {
  readonly ownedShip: OwnedShip;
  readonly masterShip: MasterShip;
  readonly baseRootId: number;
}

interface SupportEquipCandidate {
  readonly owned: OwnedEquipment;
  readonly master: MasterEquipment;
}

const SUPPORT_BB_TYPES = new Set<string>(['BB', 'FBB', 'BBV']);
const SUPPORT_CV_TYPES = new Set<string>(['CV', 'CVB', 'CVL']);
const SUPPORT_CA_TYPES = new Set<string>(['CA', 'CAV']);

function isValidShellingSupportComposition(ships: readonly SupportShipCandidate[]): boolean {
  let numDD = 0;
  let numCV = 0;
  let numAir1 = 0;
  let numBB = 0;
  let numCA = 0;

  for (const { masterShip } of ships) {
    const type = masterShip.type.toUpperCase();
    if (type === 'DD') numDD++;
    if (SUPPORT_CV_TYPES.has(type)) numCV++;
    if (type === 'AV' || type === 'LHA') numAir1++;
    if (SUPPORT_BB_TYPES.has(type)) numBB++;
    if (SUPPORT_CA_TYPES.has(type)) numCA++;
  }

  return numDD === 2 && numCV + numAir1 <= 1 && (numBB >= 2 || numBB + numCA >= 4);
}

function scoreSupportDD(candidate: SupportShipCandidate): number {
  return (
    candidate.masterShip.fp * 3 +
    candidate.masterShip.slotCount * 10 +
    candidate.ownedShip.level * 0.4 +
    candidate.ownedShip.luck * 0.1
  );
}

function scoreSupportBB(candidate: SupportShipCandidate): number {
  // Small tie-break preference for BB/FBB over BBV so shell-capable BBs lead when FP ties.
  const shellBonus = candidate.masterShip.type === 'BBV' ? 0 : 0.5;
  return (
    candidate.masterShip.fp * 10 +
    shellBonus +
    candidate.masterShip.slotCount * 4 +
    candidate.ownedShip.level * 0.2
  );
}

function scoreSupportCV(candidate: SupportShipCandidate): number {
  const totalPlanes = candidate.masterShip.slots.reduce((sum, s) => sum + Math.max(0, s), 0);
  return (
    candidate.masterShip.fp * 6 +
    candidate.masterShip.slotCount * 8 +
    totalPlanes * 0.2 +
    candidate.ownedShip.level * 0.2
  );
}

function scoreSupportCA(candidate: SupportShipCandidate): number {
  const shellBonus = candidate.masterShip.type === 'CAV' ? 0 : 0.5;
  return (
    candidate.masterShip.fp * 8 +
    shellBonus +
    candidate.masterShip.slotCount * 4 +
    candidate.ownedShip.level * 0.2
  );
}

function equipSupportShip(
  masterShip: MasterShip,
  ownedEquipment: readonly OwnedEquipment[],
  workingUsedEquipment: Set<number>,
  catalog: MasterDataCatalog,
): OwnedEquipment[] {
  const slotCount = Math.max(0, masterShip.slotCount);
  if (slotCount === 0) {
    return [];
  }

  const shipType = masterShip.type.toUpperCase();
  const pool: SupportEquipCandidate[] = [];
  for (const owned of ownedEquipment) {
    if (workingUsedEquipment.has(owned.instanceId)) {
      continue;
    }
    const master = catalog.equipmentById.get(owned.masterId);
    if (!master || master.isAbyssal) {
      continue;
    }
    pool.push({ owned, master });
  }

  let primaryList: SupportEquipCandidate[] = [];
  let secondaryList: SupportEquipCandidate[] = [];
  let targetPrimary = slotCount;

  const sortRadar = (a: SupportEquipCandidate, b: SupportEquipCandidate) =>
    b.master.acc - a.master.acc ||
    b.master.fp - a.master.fp ||
    b.master.los - a.master.los ||
    b.owned.stars - a.owned.stars ||
    a.owned.instanceId - b.owned.instanceId;

  if (SUPPORT_BB_TYPES.has(shipType)) {
    primaryList = pool
      .filter((e) => e.master.type === 3)
      .sort(
        (a, b) =>
          b.master.fp + b.master.acc - (a.master.fp + a.master.acc) ||
          b.owned.stars - a.owned.stars ||
          a.owned.instanceId - b.owned.instanceId,
      );
    secondaryList = pool
      .filter((e) => e.master.type === 12 || e.master.type === 13)
      .sort(sortRadar);
    targetPrimary = slotCount >= 2 ? Math.min(3, slotCount - 1) : slotCount;
  } else if (SUPPORT_CA_TYPES.has(shipType)) {
    primaryList = pool
      .filter((e) => e.master.type === 2)
      .sort(
        (a, b) =>
          b.master.fp + b.master.acc - (a.master.fp + a.master.acc) ||
          b.owned.stars - a.owned.stars ||
          a.owned.instanceId - b.owned.instanceId,
      );
    secondaryList = pool
      .filter((e) => e.master.type === 12 || e.master.type === 13)
      .sort(sortRadar);
    targetPrimary = slotCount >= 2 ? Math.min(3, slotCount - 1) : slotCount;
  } else if (SUPPORT_CV_TYPES.has(shipType)) {
    primaryList = pool
      .filter((e) => e.master.type === 7)
      .sort(
        (a, b) =>
          b.master.diveBomb - a.master.diveBomb ||
          b.master.acc - a.master.acc ||
          b.master.fp - a.master.fp ||
          b.owned.ace - a.owned.ace ||
          a.owned.instanceId - b.owned.instanceId,
      );
    secondaryList = pool
      .filter((e) => e.master.type === 12 || e.master.type === 13)
      .sort(sortRadar);
    targetPrimary = slotCount >= 2 ? Math.min(3, slotCount - 1) : slotCount;
  } else {
    // DD
    primaryList = pool
      .filter((e) => e.master.type === 1)
      .sort(
        (a, b) =>
          b.master.fp + b.master.acc - (a.master.fp + a.master.acc) ||
          b.owned.stars - a.owned.stars ||
          a.owned.instanceId - b.owned.instanceId,
      );
    secondaryList = pool
      .filter((e) => e.master.type === 12)
      .sort(sortRadar);
    targetPrimary = slotCount >= 2 ? Math.min(2, slotCount - 1) : slotCount;
  }

  const equipped: OwnedEquipment[] = [];
  const usedLocal = new Set<number>();

  // 1. Primary offensive items up to targetPrimary
  for (const item of primaryList) {
    if (equipped.length >= targetPrimary) {
      break;
    }
    equipped.push(item.owned);
    usedLocal.add(item.owned.instanceId);
  }

  // 2. Radars for remaining slots
  for (const item of secondaryList) {
    if (equipped.length >= slotCount) {
      break;
    }
    if (usedLocal.has(item.owned.instanceId)) {
      continue;
    }
    equipped.push(item.owned);
    usedLocal.add(item.owned.instanceId);
  }

  // 3. Fallback fill with remaining primary items if radars were scarce
  for (const item of primaryList) {
    if (equipped.length >= slotCount) {
      break;
    }
    if (usedLocal.has(item.owned.instanceId)) {
      continue;
    }
    equipped.push(item.owned);
    usedLocal.add(item.owned.instanceId);
  }

  for (const eq of equipped) {
    workingUsedEquipment.add(eq.instanceId);
  }

  return equipped;
}

function buildSingleShellingSupportFleet(
  kind: 'node' | 'boss',
  params: BuildSupportParams,
  workingUsedShipIds: Set<number>,
  workingUsedBaseRootIds: Set<number>,
  workingUsedEquipmentIds: Set<number>,
  excludedShipIds: Set<number>,
  newlyUsedShipIds: number[],
  newlyUsedEquipmentIds: number[],
  notes: string[],
): SupportFleetPlan | undefined {
  const label = kind === 'boss' ? 'Boss support' : 'Node support';

  const eligible: SupportShipCandidate[] = [];
  for (const ownedShip of params.ownedShips) {
    if (
      workingUsedShipIds.has(ownedShip.instanceId) ||
      excludedShipIds.has(ownedShip.instanceId)
    ) {
      continue;
    }
    const masterShip = params.catalog.shipsById.get(ownedShip.masterId);
    if (!masterShip || masterShip.isAbyssal) {
      continue;
    }
    const baseRootId = getBaseShipRootId(masterShip.id, params.catalog);
    if (workingUsedBaseRootIds.has(baseRootId)) {
      continue;
    }
    eligible.push({ ownedShip, masterShip, baseRootId });
  }

  const pickedShips: SupportShipCandidate[] = [];
  const localUsedShipIds = new Set<number>();
  const localUsedRootIds = new Set<number>();

  const claimCandidate = (cand: SupportShipCandidate) => {
    pickedShips.push(cand);
    localUsedShipIds.add(cand.ownedShip.instanceId);
    localUsedRootIds.add(cand.baseRootId);
  };

  const isAvailableLocally = (cand: SupportShipCandidate) =>
    !localUsedShipIds.has(cand.ownedShip.instanceId) &&
    !localUsedRootIds.has(cand.baseRootId);

  // 1. Pick exact 2 DDs
  const ddCandidates = eligible
    .filter((c) => c.masterShip.type.toUpperCase() === 'DD')
    .sort((a, b) => scoreSupportDD(b) - scoreSupportDD(a) || a.ownedShip.instanceId - b.ownedShip.instanceId);

  for (const dd of ddCandidates) {
    if (!isAvailableLocally(dd)) continue;
    claimCandidate(dd);
    if (pickedShips.length === 2) break;
  }

  if (pickedShips.length < 2) {
    notes.push(`${label} omitted: fewer than 2 reserve DDs available.`);
    return undefined;
  }

  // 2. Pick up to 4 heavy ships: BB/FBB/BBV first, then <= 1 CV/CVB/CVL if numBB >= 2, then CA/CAV
  const bbCandidates = eligible
    .filter((c) => SUPPORT_BB_TYPES.has(c.masterShip.type.toUpperCase()))
    .sort((a, b) => scoreSupportBB(b) - scoreSupportBB(a) || a.ownedShip.instanceId - b.ownedShip.instanceId);

  let numBB = 0;
  for (const bb of bbCandidates) {
    if (pickedShips.length >= 6) break;
    if (!isAvailableLocally(bb)) continue;
    claimCandidate(bb);
    numBB++;
  }

  if (pickedShips.length < 6 && numBB >= 2) {
    const cvCandidates = eligible
      .filter((c) => SUPPORT_CV_TYPES.has(c.masterShip.type.toUpperCase()))
      .sort((a, b) => scoreSupportCV(b) - scoreSupportCV(a) || a.ownedShip.instanceId - b.ownedShip.instanceId);

    for (const cv of cvCandidates) {
      if (!isAvailableLocally(cv)) continue;
      claimCandidate(cv);
      break;
    }
  }

  if (pickedShips.length < 6) {
    const caCandidates = eligible
      .filter((c) => SUPPORT_CA_TYPES.has(c.masterShip.type.toUpperCase()))
      .sort((a, b) => scoreSupportCA(b) - scoreSupportCA(a) || a.ownedShip.instanceId - b.ownedShip.instanceId);

    for (const ca of caCandidates) {
      if (pickedShips.length >= 6) break;
      if (!isAvailableLocally(ca)) continue;
      claimCandidate(ca);
    }
  }

  if (!isValidShellingSupportComposition(pickedShips)) {
    notes.push(
      `${label} omitted: reserve heavy ships cannot satisfy shelling support rules (need 2 DD + (2+ BB or 4+ BB/CA)).`,
    );
    return undefined;
  }

  // Commit ship reservations
  for (const cand of pickedShips) {
    workingUsedShipIds.add(cand.ownedShip.instanceId);
    workingUsedBaseRootIds.add(cand.baseRootId);
    newlyUsedShipIds.push(cand.ownedShip.instanceId);
  }

  // Equip each ship from remaining equipment pool
  const fleetNotes: string[] = [];
  const shipPlans: SupportShipPlan[] = [];
  const simShips: SimShipInput[] = [];

  for (const cand of pickedShips) {
    const equipment = equipSupportShip(
      cand.masterShip,
      params.ownedEquipment,
      workingUsedEquipmentIds,
      params.catalog,
    );
    for (const eq of equipment) {
      newlyUsedEquipmentIds.push(eq.instanceId);
    }

    shipPlans.push({
      ownedShip: cand.ownedShip,
      masterShip: cand.masterShip,
      equipment,
    });

    const simEquips: SimEquipInput[] = equipment.map((eq) => ({
      masterId: eq.masterId,
      improve: eq.stars,
      proficiency: eq.ace,
    }));

    simShips.push({
      masterId: cand.ownedShip.masterId,
      level: cand.ownedShip.level,
      morale: params.morale ?? cand.ownedShip.morale,
      equips: simEquips,
      stats: {
        LUK: cand.ownedShip.luck,
      },
    });
  }

  fleetNotes.push(`${label}: ${shipPlans.map((s) => s.masterShip.name).join(', ')}`);

  return {
    kind,
    ships: shipPlans,
    fleet: {
      ships: simShips,
      formation: 1,
    },
    notes: fleetNotes,
  };
}

/**
 * Builds shelling support expedition fleets (`fleetSupportB` first when `includeBoss`
 * is true, then `fleetSupportN` when `includeNode` is true), enforcing strict
 * `kancolle-replay` shelling support composition and asset uniqueness.
 */
export function buildSupportFleets(params: BuildSupportParams): SupportPlans {
  const workingUsedShipIds = toIdSet(params.usedShipInstanceIds);
  const workingUsedBaseRootIds = toIdSet(params.usedBaseRootIds);
  const workingUsedEquipmentIds = toIdSet(params.usedEquipmentIds);
  const excludedShipIds = new Set<number>(params.excludedShipInstanceIds ?? []);

  const newlyUsedShipIds: number[] = [];
  const newlyUsedEquipmentIds: number[] = [];
  const notes: string[] = [];

  let fleetSupportB: SupportFleetPlan | undefined;
  let fleetSupportN: SupportFleetPlan | undefined;

  if (params.includeBoss) {
    fleetSupportB = buildSingleShellingSupportFleet(
      'boss',
      params,
      workingUsedShipIds,
      workingUsedBaseRootIds,
      workingUsedEquipmentIds,
      excludedShipIds,
      newlyUsedShipIds,
      newlyUsedEquipmentIds,
      notes,
    );
    if (fleetSupportB) {
      notes.push(...fleetSupportB.notes);
    }
  }

  if (params.includeNode) {
    fleetSupportN = buildSingleShellingSupportFleet(
      'node',
      params,
      workingUsedShipIds,
      workingUsedBaseRootIds,
      workingUsedEquipmentIds,
      excludedShipIds,
      newlyUsedShipIds,
      newlyUsedEquipmentIds,
      notes,
    );
    if (fleetSupportN) {
      notes.push(...fleetSupportN.notes);
    }
  }

  return {
    ...(fleetSupportN ? { fleetSupportN } : {}),
    ...(fleetSupportB ? { fleetSupportB } : {}),
    usedShipInstanceIds: newlyUsedShipIds,
    usedEquipmentIds: newlyUsedEquipmentIds,
    notes,
  };
}

// ---------------------------------------------------------------------------
// 6. Asset Accounting & Uniqueness Guards
// ---------------------------------------------------------------------------

/**
 * Collects all ship instance IDs, canonical base ship root IDs, and equipment
 * instance IDs (main slots + exSlot) used by a fleet's ships.
 */
export function collectFleetUsedAssets(
  ships: readonly EquippedShipPlan[],
  catalog: MasterDataCatalog,
): {
  usedShipInstanceIds: Set<number>;
  usedBaseRootIds: Set<number>;
  usedEquipmentIds: Set<number>;
} {
  const usedShipInstanceIds = new Set<number>();
  const usedBaseRootIds = new Set<number>();
  const usedEquipmentIds = new Set<number>();

  for (const ship of ships) {
    usedShipInstanceIds.add(ship.ownedShip.instanceId);
    usedBaseRootIds.add(getBaseShipRootId(ship.masterShip.id, catalog));

    for (const eq of ship.slots) {
      if (eq !== null) {
        usedEquipmentIds.add(eq.instanceId);
      }
    }
    if (ship.exSlot !== null) {
      usedEquipmentIds.add(ship.exSlot.instanceId);
    }
  }

  return {
    usedShipInstanceIds,
    usedBaseRootIds,
    usedEquipmentIds,
  };
}

/**
 * Verifies zero duplicate ship instance IDs, base ship root IDs, or equipment
 * instance IDs across main fleet, LBAS squadrons, boss support, and node support.
 */
export function assertNoDuplicateSortieAssets(
  plan: {
    ships: readonly EquippedShipPlan[];
    lbasPlan?: LbasPlan | null;
    supportPlans?: SupportPlans | null;
  },
  catalog: MasterDataCatalog,
): void {
  const seenShipIds = new Map<number, string>();
  const seenBaseRootIds = new Map<number, string>();
  const seenEquipmentIds = new Map<number, string>();

  const claimShip = (owned: OwnedShip, master: MasterShip, source: string) => {
    const existingShipSource = seenShipIds.get(owned.instanceId);
    if (existingShipSource !== undefined) {
      throw new Error(
        `Duplicate ship instanceId ${owned.instanceId} (${master.name}) in ${source}; already assigned to ${existingShipSource}.`,
      );
    }
    seenShipIds.set(owned.instanceId, source);

    const rootId = getBaseShipRootId(master.id, catalog);
    const existingRootSource = seenBaseRootIds.get(rootId);
    if (existingRootSource !== undefined) {
      throw new Error(
        `Duplicate baseShipRootId ${rootId} (${master.name}, instanceId ${owned.instanceId}) in ${source}; already assigned to ${existingRootSource}.`,
      );
    }
    seenBaseRootIds.set(rootId, source);
  };

  const claimEquip = (eq: OwnedEquipment, source: string) => {
    const existingSource = seenEquipmentIds.get(eq.instanceId);
    if (existingSource !== undefined) {
      throw new Error(
        `Duplicate equipment instanceId ${eq.instanceId} (masterId ${eq.masterId}) in ${source}; already assigned to ${existingSource}.`,
      );
    }
    seenEquipmentIds.set(eq.instanceId, source);
  };

  for (const ship of plan.ships) {
    claimShip(ship.ownedShip, ship.masterShip, 'main fleet');
    for (const eq of ship.slots) {
      if (eq !== null) {
        claimEquip(eq, 'main fleet');
      }
    }
    if (ship.exSlot !== null) {
      claimEquip(ship.exSlot, 'main fleet');
    }
  }

  if (plan.lbasPlan) {
    for (const sq of plan.lbasPlan.squadrons) {
      const source = `LBAS base ${sq.baseIndex}`;
      for (const eq of sq.equipment) {
        claimEquip(eq, source);
      }
    }
  }

  if (plan.supportPlans?.fleetSupportB) {
    for (const ship of plan.supportPlans.fleetSupportB.ships) {
      claimShip(ship.ownedShip, ship.masterShip, 'boss support');
      for (const eq of ship.equipment) {
        claimEquip(eq, 'boss support');
      }
    }
  }

  if (plan.supportPlans?.fleetSupportN) {
    for (const ship of plan.supportPlans.fleetSupportN.ships) {
      claimShip(ship.ownedShip, ship.masterShip, 'node support');
      for (const eq of ship.equipment) {
        claimEquip(eq, 'node support');
      }
    }
  }
}

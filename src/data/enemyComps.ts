/**
 * Enemy fleet compositions catalog, air power estimation, and simulator node builder
 * for Kantai Collection Worlds 1-7 (all 36 Normal & EO maps).
 *
 * Consumes `public/vendor/master-enemy-comps.json` compiled from `kcENEMYCOMP.js`
 * and supplements Worlds 7-3, 7-4, and 7-5 with curated fallback compositions.
 */

import type { MapRoutingDef, NodeKind } from '../engine/routing/types.ts';
import type {
  SimEnemyCompWeighted,
  SimFleetInput,
  SimFormation,
  SimNodeInput,
} from '../engine/simulator/types.ts';
import type { MapId } from '../types/domain.ts';
import type { MasterDataCatalog, MasterShip } from './masterData.ts';

export interface EnemyCompEntry {
  readonly shipIds: readonly number[];
  readonly escortShipIds?: readonly number[];
  readonly formation: SimFormation;
  readonly weight: number;
  readonly isNightBattle?: boolean;
  readonly isAirRaid?: boolean;
  readonly isSubNode?: boolean;
}

export type MapEnemyCompsCatalog = Record<MapId, Record<string, EnemyCompEntry[]>>;

export interface RouteAirPowerTarget {
  readonly peakEnemyAir: number;
  readonly asTarget: number;
  readonly asPlusTarget: number;
  readonly apTarget: number;
}

export const DEFAULT_MASTER_ENEMY_COMPS_URL = '/vendor/master-enemy-comps.json';

const ALL_MAP_IDS: readonly MapId[] = [
  '1-1', '1-2', '1-3', '1-4', '1-5', '1-6',
  '2-1', '2-2', '2-3', '2-4', '2-5',
  '3-1', '3-2', '3-3', '3-4', '3-5',
  '4-1', '4-2', '4-3', '4-4', '4-5',
  '5-1', '5-2', '5-3', '5-4', '5-5',
  '6-1', '6-2', '6-3', '6-4', '6-5',
  '7-1', '7-2', '7-3', '7-4', '7-5',
];

const COMBAT_NODE_KINDS: ReadonlySet<NodeKind> = new Set<NodeKind>([
  'battle',
  'boss',
  'air-raid',
  'air-battle',
  'night',
  'sub',
]);

/**
 * Equipment type IDs that participate in aerial combat fighter power calculation:
 * 6=Fighter, 7=Dive Bomber, 8=Torpedo Bomber, 11=Seaplane Bomber,
 * 45=Seaplane Fighter, 56=Jet Fighter, 57=Jet Fighter-Bomber, 58=Jet Torpedo Bomber.
 */
const AIR_POWER_EQUIP_TYPES: ReadonlySet<number> = new Set<number>([
  6, 7, 8, 11, 45, 56, 57, 58,
]);

const CARRIER_SHIP_TYPES: ReadonlySet<string> = new Set<string>(['CV', 'CVL', 'CVB']);
const HYBRID_AIR_SHIP_TYPES: ReadonlySet<string> = new Set<string>(['BBV', 'CAV', 'AV', 'LHA']);

/**
 * Exact fighter power values derived from `kcSHIPDATA.js` + `kcEQDATA.js` for
 * Worlds 1-7 abyssal ships that carry air-combat-capable aircraft.
 * Used when `MasterShip` does not carry raw abyssal equipment IDs.
 */
const KNOWN_ABYSSAL_AIR_POWER: Readonly<Record<number, number>> = {
  1510: 8,   // CVL Nu-Class
  1512: 10,  // CV Wo-Class
  1523: 24,  // CVL Nu-Class Elite
  1525: 27,  // CV Wo-Class Elite
  1528: 28,  // CV Wo-Class Flagship
  1545: 48,  // Armoured Carrier Princess
  1548: 47,  // Southern War Princess
  1549: 29,  // Escort Fortress A (Dive)
  1550: 29,  // Escort Fortress B (Torpedo)
  1551: 29,  // Escort Fortress C (Torpedo)
  1560: 23,  // CVL Nu-Class Flagship
  1561: 94,  // BBV Re-Class
  1562: 107, // BBV Re-Class Elite
  1565: 102, // CV Wo-Class Flagship Kai
  1573: 80,  // Harbour Princess
  1579: 84,  // CV Wo-Class Flagship 2
  1585: 96,  // Aircraft Carrier Demon
  1586: 106, // Aircraft Carrier Princess
  1587: 76,  // Northern Princess (3-5)
  1588: 109, // Northern Princess 2 (3-5)
  1589: 72,  // Northern Princess 3 (3-5)
  1590: 105, // Northern Princess 4 (3-5)
  1613: 53,  // Harbour Princess 2
  1614: 100, // CV Wo-Class Flagship 3
  1615: 103, // CV Wo-Class Flagship 4
  1616: 108, // CV Wo-Class Flagship Kai 2
  1617: 126, // CV Wo-Class Flagship Kai 3
  1618: 132, // CV Wo-Class Flagship Kai 4
  1619: 117, // Aircraft Carrier Demon 2
  1620: 129, // Aircraft Carrier Princess 2
  1653: 34,  // Supply Depot Princess 1
  1656: 48,  // Supply Depot Princess Damaged 1
  1668: 59,  // Isolated Island Princess 1
  1669: 82,  // Isolated Island Princess 2
  1671: 78,  // Isolated Island Princess 4
  1762: 69,  // CVL Nu-Class Elite 2
  1763: 77,  // CVL Nu-Class Flagship 2
  1764: 93,  // CVL Nu-Class Flagship 3
  1779: 107, // CVL Nu-Class Kai Flagship 3
};

/**
 * Curated fallback enemy compositions for World 7 maps not present in
 * `vendor/kancolle-replay/js/kcENEMYCOMP.js` (`7-3`, `7-4`, `7-5`).
 * Every ship ID is a valid Abyssal entry present in `public/vendor/master-ships.json`.
 */
export const FALLBACK_WORLD7_ENEMY_COMPS: Pick<MapEnemyCompsCatalog, '7-3' | '7-4' | '7-5'> = {
  '7-3': {
    B: [
      { shipIds: [1522, 1519, 1516, 1515, 1515], formation: 1, weight: 1 },
      { shipIds: [1522, 1519, 1516, 1516, 1515], formation: 2, weight: 1 },
    ],
    C: [
      { shipIds: [1554, 1516, 1516, 1515, 1515], formation: 1, weight: 1 },
      { shipIds: [1554, 1516, 1515, 1515], formation: 2, weight: 1 },
    ],
    D: [
      { shipIds: [1527, 1591, 1575, 1575, 1516], formation: 1, weight: 1 },
      { shipIds: [1527, 1591, 1575, 1516, 1516], formation: 2, weight: 1 },
    ],
    E: [
      { shipIds: [1527, 1522, 1555, 1575, 1575, 1516], formation: 1, weight: 1 },
      { shipIds: [1527, 1522, 1555, 1575, 1516, 1516], formation: 2, weight: 1 },
    ],
    J: [
      { shipIds: [1571, 1533, 1532, 1532], formation: 4, weight: 1, isSubNode: true },
      { shipIds: [1571, 1533, 1533, 1532], formation: 5, weight: 1, isSubNode: true },
    ],
    M: [
      { shipIds: [1529, 1522, 1591, 1575, 1575, 1516], formation: 1, weight: 1 },
      { shipIds: [1529, 1527, 1591, 1575, 1516, 1516], formation: 2, weight: 1 },
    ],
    N: [
      { shipIds: [1595, 1527, 1592, 1575, 1575, 1516], formation: 1, weight: 1 },
      { shipIds: [1595, 1555, 1592, 1575, 1516, 1516], formation: 2, weight: 1 },
    ],
    P: [
      { shipIds: [1659, 1595, 1555, 1575, 1575, 1639], formation: 1, weight: 1 },
      { shipIds: [1659, 1595, 1555, 1575, 1639, 1639], formation: 2, weight: 1 },
    ],
  },
  '7-4': {
    B: [
      { shipIds: [1571, 1533, 1532, 1532], formation: 4, weight: 1, isSubNode: true },
      { shipIds: [1571, 1533, 1533, 1532], formation: 5, weight: 1, isSubNode: true },
    ],
    C: [
      { shipIds: [1572, 1533, 1533, 1532, 1532], formation: 4, weight: 1, isSubNode: true },
      { shipIds: [1572, 1571, 1533, 1532, 1532], formation: 5, weight: 1, isSubNode: true },
    ],
    D: [
      { shipIds: [1579, 1763, 1592, 1575, 1575], formation: 3, weight: 1, isAirRaid: true },
    ],
    E: [
      { shipIds: [1565, 1763, 1592, 1575, 1575, 1516], formation: 3, weight: 1, isAirRaid: true },
      { shipIds: [1579, 1763, 1592, 1575, 1575, 1516], formation: 3, weight: 1, isAirRaid: true },
    ],
    G: [
      { shipIds: [1572, 1571, 1535, 1532, 1532], formation: 4, weight: 1, isSubNode: true },
      { shipIds: [1572, 1571, 1535, 1533, 1532], formation: 5, weight: 1, isSubNode: true },
    ],
    H: [
      { shipIds: [1527, 1592, 1575, 1575, 1516, 1516], formation: 1, weight: 1 },
    ],
    J: [
      { shipIds: [1529, 1527, 1591, 1575, 1575, 1516], formation: 1, weight: 1 },
    ],
    K: [
      { shipIds: [1572, 1571, 1535, 1533, 1532], formation: 4, weight: 1, isSubNode: true },
      { shipIds: [1572, 1571, 1535, 1532, 1532], formation: 5, weight: 1, isSubNode: true },
    ],
    L: [
      { shipIds: [1528, 1527, 1592, 1575, 1575, 1516], formation: 3, weight: 1 },
    ],
    M: [
      { shipIds: [1565, 1763, 1592, 1575, 1575, 1516], formation: 3, weight: 1, isAirRaid: true },
      { shipIds: [1579, 1763, 1592, 1575, 1575, 1516], formation: 3, weight: 1, isAirRaid: true },
    ],
    P: [
      { shipIds: [1736, 1779, 1592, 1575, 1575, 1571], formation: 5, weight: 1 },
      { shipIds: [1736, 1763, 1592, 1575, 1575, 1571], formation: 4, weight: 1 },
    ],
  },
  '7-5': {
    A: [
      { shipIds: [1779, 1579, 1592, 1575, 1575], formation: 3, weight: 1, isAirRaid: true },
      { shipIds: [1764, 1579, 1592, 1575, 1575], formation: 3, weight: 1, isAirRaid: true },
    ],
    B: [
      { shipIds: [1572, 1533, 1533, 1532], formation: 4, weight: 1, isSubNode: true },
      { shipIds: [1572, 1571, 1533, 1532], formation: 5, weight: 1, isSubNode: true },
    ],
    C: [
      { shipIds: [1527, 1522, 1555, 1575, 1575, 1516], formation: 1, weight: 1 },
    ],
    D: [
      { shipIds: [1529, 1522, 1591, 1575, 1575, 1516], formation: 1, weight: 1 },
    ],
    E: [
      { shipIds: [1763, 1527, 1592, 1575, 1575, 1516], formation: 3, weight: 1 },
      { shipIds: [1560, 1527, 1592, 1575, 1575, 1516], formation: 3, weight: 1 },
    ],
    G: [
      { shipIds: [1595, 1527, 1592, 1575, 1575, 1516], formation: 1, weight: 1 },
    ],
    J: [
      { shipIds: [1567, 1579, 1592, 1575, 1575, 1516], formation: 3, weight: 1 },
    ],
    K: [
      { shipIds: [1653, 1527, 1592, 1575, 1575, 1639], formation: 1, weight: 1 },
      { shipIds: [1653, 1527, 1592, 1575, 1639, 1639], formation: 2, weight: 1 },
    ],
    L: [
      { shipIds: [1761, 1527, 1592, 1575, 1575, 1516], formation: 1, weight: 1 },
    ],
    M: [
      { shipIds: [1579, 1595, 1592, 1575, 1575, 1516], formation: 3, weight: 1 },
    ],
    N: [
      { shipIds: [1572, 1571, 1535, 1532, 1532], formation: 4, weight: 1, isSubNode: true },
      { shipIds: [1572, 1571, 1535, 1533, 1532], formation: 5, weight: 1, isSubNode: true },
    ],
    Q: [
      { shipIds: [1573, 1653, 1527, 1592, 1575, 1575], formation: 3, weight: 1 },
      { shipIds: [1573, 1653, 1527, 1592, 1575, 1639], formation: 3, weight: 1 },
    ],
    R: [
      { shipIds: [1567, 1764, 1595, 1592, 1575, 1575], formation: 3, weight: 1 },
    ],
    T: [
      { shipIds: [1898, 1761, 1779, 1592, 1575, 1575], formation: 3, weight: 1 },
      { shipIds: [1898, 1595, 1764, 1592, 1575, 1575], formation: 1, weight: 1 },
    ],
  },
};

function cloneEntry(entry: EnemyCompEntry): EnemyCompEntry {
  const cloned: {
    shipIds: number[];
    escortShipIds?: number[];
    formation: SimFormation;
    weight: number;
    isNightBattle?: boolean;
    isAirRaid?: boolean;
    isSubNode?: boolean;
  } = {
    shipIds: [...entry.shipIds],
    formation: entry.formation,
    weight: entry.weight,
  };

  if (entry.escortShipIds && entry.escortShipIds.length > 0) {
    cloned.escortShipIds = [...entry.escortShipIds];
  }
  if (entry.isNightBattle) cloned.isNightBattle = true;
  if (entry.isAirRaid) cloned.isAirRaid = true;
  if (entry.isSubNode) cloned.isSubNode = true;

  return cloned;
}

function cloneNodeMap(
  nodes: Readonly<Record<string, readonly EnemyCompEntry[]>>,
): Record<string, EnemyCompEntry[]> {
  const result: Record<string, EnemyCompEntry[]> = {};
  for (const [nodeId, comps] of Object.entries(nodes)) {
    if (Array.isArray(comps) && comps.length > 0) {
      result[nodeId] = comps.map(cloneEntry);
    }
  }
  return result;
}

/**
 * Merges compiled enemy compositions (`1-1`..`7-2`) with curated fallbacks for
 * `7-3`, `7-4`, and `7-5` so all 36 Normal & EO maps are guaranteed to be covered.
 */
export function createEnemyCompsCatalog(
  compiledData: Partial<Record<MapId, Record<string, readonly EnemyCompEntry[]>>> = {},
): MapEnemyCompsCatalog {
  const fallbackMap = FALLBACK_WORLD7_ENEMY_COMPS as Partial<
    Record<MapId, Record<string, readonly EnemyCompEntry[]>>
  >;
  const catalog = {} as MapEnemyCompsCatalog;

  for (const mapId of ALL_MAP_IDS) {
    const compiledNodes = compiledData[mapId];
    if (compiledNodes && Object.keys(compiledNodes).length > 0) {
      const cloned = cloneNodeMap(compiledNodes);
      if (mapId === '3-5') {
        if (cloned.A && !cloned.B) {
          cloned.B = cloned.A;
        }
        delete cloned.A;
      }
      catalog[mapId] = cloned;
    } else if (fallbackMap[mapId]) {
      catalog[mapId] = cloneNodeMap(fallbackMap[mapId]);
    } else {
      catalog[mapId] = {};
    }
  }

  return catalog;
}

/**
 * Fetches compiled enemy compositions JSON from a URL and merges with World 7 fallbacks.
 */
export async function loadEnemyCompsFromUrl(
  url: string = DEFAULT_MASTER_ENEMY_COMPS_URL,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<MapEnemyCompsCatalog> {
  const response = await fetchImpl(url);
  if (!response.ok) {
    throw new Error(`Failed to load master enemy comps from ${url} (HTTP ${response.status})`);
  }

  const data: unknown = await response.json();
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`Invalid master enemy comps payload from ${url}: expected a JSON object`);
  }

  return createEnemyCompsCatalog(
    data as Partial<Record<MapId, Record<string, readonly EnemyCompEntry[]>>>,
  );
}

function getOptionalShipEquips(ship: MasterShip): readonly number[] | null {
  const candidate = (ship as MasterShip & { readonly equips?: unknown }).equips;
  if (!Array.isArray(candidate)) return null;
  if (!candidate.every((id): id is number => typeof id === 'number' && Number.isInteger(id))) {
    return null;
  }
  return candidate;
}

function estimateSingleShipAirPower(ship: MasterShip, catalog: MasterDataCatalog): number {
  const equips = getOptionalShipEquips(ship);
  if (equips && equips.length > 0) {
    let total = 0;
    for (let i = 0; i < equips.length; i += 1) {
      const slot = ship.slots[i] ?? 0;
      if (slot <= 0) continue;
      const eq = catalog.equipmentById.get(equips[i]);
      if (eq && AIR_POWER_EQUIP_TYPES.has(eq.type) && eq.aa > 0) {
        total += Math.floor(Math.sqrt(slot) * eq.aa);
      }
    }
    return total;
  }

  const known = KNOWN_ABYSSAL_AIR_POWER[ship.id];
  if (known !== undefined) {
    return known;
  }

  const maxSlot = ship.slots.reduce((max, s) => (s > max ? s : max), 0);
  if (maxSlot <= 0) return 0;

  if (CARRIER_SHIP_TYPES.has(ship.type)) {
    const estimatedAA = Math.max(2, Math.min(12, Math.round(ship.aa / 10)));
    return Math.floor(Math.sqrt(maxSlot) * estimatedAA);
  }

  if (HYBRID_AIR_SHIP_TYPES.has(ship.type) && maxSlot >= 8) {
    const estimatedAA = Math.max(2, Math.min(8, Math.round(ship.aa / 15)));
    return Math.floor(Math.sqrt(maxSlot) * estimatedAA);
  }

  return 0;
}

/**
 * Estimates total enemy fighter power for an abyssal ship composition.
 * Uses equipment AA + slot counts when available, known abyssal fighter power for
 * Worlds 1-7 ships, and a slot/type-based fallback for any other carrier/hybrid ship.
 */
export function estimateEnemyCompAirPower(
  shipIds: readonly number[],
  catalog: MasterDataCatalog,
): number {
  let total = 0;
  for (const shipId of shipIds) {
    const ship = catalog.shipsById.get(shipId);
    if (!ship) continue;
    total += estimateSingleShipAirPower(ship, catalog);
  }
  return total;
}

/**
 * Returns the peak (maximum) enemy fighter power across all enemy composition
 * variants at a given map node.
 */
export function getNodePeakAirPower(
  mapId: MapId,
  nodeId: string,
  enemyCatalog: MapEnemyCompsCatalog,
  masterCatalog: MasterDataCatalog,
): number {
  const comps = enemyCatalog[mapId]?.[nodeId];
  if (!comps || comps.length === 0) return 0;

  let peak = 0;
  for (const comp of comps) {
    const allShipIds =
      comp.escortShipIds && comp.escortShipIds.length > 0
        ? [...comp.shipIds, ...comp.escortShipIds]
        : comp.shipIds;
    const airPower = estimateEnemyCompAirPower(allShipIds, masterCatalog);
    if (airPower > peak) {
      peak = airPower;
    }
  }
  return peak;
}

/**
 * Computes the route-level peak enemy air power and standard KanColle air state
 * fighter power targets across all nodes on a sortie route.
 */
export function getRouteTargetAirPower(
  mapId: MapId,
  nodeIds: readonly string[],
  enemyCatalog: MapEnemyCompsCatalog,
  masterCatalog: MasterDataCatalog,
): RouteAirPowerTarget {
  let peakEnemyAir = 0;
  for (const nodeId of nodeIds) {
    const nodePeak = getNodePeakAirPower(mapId, nodeId, enemyCatalog, masterCatalog);
    if (nodePeak > peakEnemyAir) {
      peakEnemyAir = nodePeak;
    }
  }

  return {
    peakEnemyAir,
    asTarget: Math.ceil(peakEnemyAir * 1.5),
    asPlusTarget: Math.ceil(peakEnemyAir * 3),
    apTarget: Math.ceil((peakEnemyAir * 2) / 3),
  };
}

function toSimEnemyFleet(comp: EnemyCompEntry): SimFleetInput {
  const fleet: SimFleetInput = {
    ships: comp.shipIds.map((masterId) => ({ masterId })),
    formation: comp.formation,
  };

  if (comp.escortShipIds && comp.escortShipIds.length > 0) {
    fleet.shipsC = comp.escortShipIds.map((masterId) => ({ masterId }));
    fleet.combineType = 1;
  }

  return fleet;
}

/**
 * Converts a route's combat nodes into `SimNodeInput[]` ready for `kancolle-replay`
 * simulation via `buildKancolleReplayInput`.
 * Non-combat nodes (`start`, `empty`, `resource`, `maelstrom`, `anchor`) are skipped.
 */
export function buildSimNodesForRoute(
  mapId: MapId,
  routeNodes: readonly string[],
  mapDef: MapRoutingDef,
  enemyCatalog: MapEnemyCompsCatalog,
  nodeFormations?: Readonly<Record<string, SimFormation>>,
): SimNodeInput[] {
  const simNodes: SimNodeInput[] = [];
  const mapComps = enemyCatalog[mapId] ?? {};

  for (const nodeId of routeNodes) {
    const nodeDef = mapDef.nodes[nodeId];
    if (!nodeDef || !COMBAT_NODE_KINDS.has(nodeDef.kind)) {
      continue;
    }

    const comps = mapComps[nodeId];
    if (!comps || comps.length === 0) {
      continue;
    }

    const fleetEComps: SimEnemyCompWeighted[] = comps.map((comp) => ({
      fleet: toSimEnemyFleet(comp),
      weight: comp.weight,
    }));

    const isBoss = nodeDef.kind === 'boss';
    const isNightOnly = nodeDef.kind === 'night' || comps.every((c) => c.isNightBattle === true);
    const isAirOnly = nodeDef.kind === 'air-battle';
    const isAirRaid = nodeDef.kind === 'air-raid' || comps.every((c) => c.isAirRaid === true);
    const isSubNode = nodeDef.kind === 'sub' || comps.every((c) => c.isSubNode === true);

    const formationOverride: SimFormation | undefined =
      nodeFormations?.[nodeId] ?? nodeDef.defaultFormation;

    const simNode: SimNodeInput = {
      label: isBoss ? `${nodeId} (Boss)` : nodeId,
      fleetEComps,
    };

    if (formationOverride !== undefined) {
      simNode.formationOverride = formationOverride;
    }
    if (isBoss && !isNightOnly && !isAirOnly && !isAirRaid) {
      simNode.doNB = true;
    }
    if (isNightOnly) {
      simNode.nbOnly = true;
    }
    if (isAirOnly) {
      simNode.airOnly = true;
    }
    if (isAirRaid) {
      simNode.airRaid = true;
    }
    if (isSubNode) {
      simNode.noAmmo = true;
    }

    simNodes.push(simNode);
  }

  return simNodes;
}

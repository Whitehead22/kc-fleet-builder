/**
 * Typed master ship & equipment data catalog and pure lookup/loader utilities.
 * Consumes JSON compiled by `scripts/build-master-data.mjs`.
 */

export interface MasterShip {
  readonly id: number;
  readonly name: string;
  readonly nameJP: string;
  readonly type: string;
  readonly stypeId: number | null;
  readonly sclass: number | null;
  readonly isAbyssal: boolean;
  readonly hp: number;
  readonly hpMax: number;
  readonly fp: number;
  readonly fpBase: number;
  readonly tp: number;
  readonly tpBase: number;
  readonly aa: number;
  readonly aaBase: number;
  readonly ar: number;
  readonly arBase: number;
  readonly ev: number;
  readonly evBase: number;
  readonly asw: number;
  readonly aswBase: number;
  readonly los: number;
  readonly losBase: number;
  readonly luck: number;
  readonly luckMax: number;
  readonly range: number;
  readonly speed: number;
  readonly slots: readonly number[];
  readonly slotCount: number;
  readonly fuel: number;
  readonly ammo: number;
  readonly nextId: number | null;
  readonly prevId: number | null;
  readonly nextLevel: number | null;
  readonly alwaysOASW?: boolean;
  readonly canOASW?: boolean;
  readonly hasBuiltInFD?: boolean;
  readonly canZuiunCI?: boolean;
  readonly attackSpecial?: number;
  readonly excludeEquip?: Readonly<Record<string, readonly number[]>>;
  readonly onlyEquip?: Readonly<Record<string, readonly number[]>>;
}

export interface MasterEquipment {
  readonly id: number;
  readonly name: string;
  readonly nameJP: string;
  readonly type: number;
  readonly typeName: string;
  readonly btype: number;
  readonly atype: number;
  readonly isAbyssal: boolean;
  readonly fp: number;
  readonly tp: number;
  readonly aa: number;
  readonly ar: number;
  readonly asw: number;
  readonly ev: number;
  readonly los: number;
  readonly acc: number;
  readonly diveBomb: number;
  readonly range: number;
  readonly isFighterBomber?: boolean;
  readonly isDCProjector?: boolean;
  readonly isDCOnly?: boolean;
  readonly isConcentratedAa?: boolean;
  readonly isNightScout?: boolean;
  readonly noRedT?: boolean;
}

export interface MasterDataCatalog {
  readonly ships: readonly MasterShip[];
  readonly equipment: readonly MasterEquipment[];
  readonly shipsById: ReadonlyMap<number, MasterShip>;
  readonly equipmentById: ReadonlyMap<number, MasterEquipment>;
}

export interface SearchShipsOptions {
  /** Include abyssal / enemy ship entries (id >= 1500). Defaults to false. */
  readonly includeAbyssal?: boolean;
  /** Optional maximum number of results to return. */
  readonly limit?: number;
}

export const DEFAULT_MASTER_SHIPS_URL = '/vendor/master-ships.json';
export const DEFAULT_MASTER_EQUIPMENT_URL = '/vendor/master-equipment.json';

/**
 * Builds an indexed, immutable master data catalog from ship and equipment arrays.
 */
export function createMasterCatalog(
  ships: readonly MasterShip[],
  equipment: readonly MasterEquipment[],
): MasterDataCatalog {
  const shipsById = new Map<number, MasterShip>();
  for (const ship of ships) {
    shipsById.set(ship.id, ship);
  }

  const equipmentById = new Map<number, MasterEquipment>();
  for (const item of equipment) {
    equipmentById.set(item.id, item);
  }

  return {
    ships: [...ships],
    equipment: [...equipment],
    shipsById,
    equipmentById,
  };
}

/**
 * Looks up a master ship by its numeric master ID.
 */
export function getShipById(
  catalog: MasterDataCatalog,
  id: number,
): MasterShip | undefined {
  return catalog.shipsById.get(id);
}

/**
 * Looks up a master equipment entry by its numeric master ID.
 */
export function getEquipmentById(
  catalog: MasterDataCatalog,
  id: number,
): MasterEquipment | undefined {
  return catalog.equipmentById.get(id);
}

/**
 * Case-insensitive search over ship English (`name`) and Japanese (`nameJP`) names.
 * Ranks exact matches first, then prefix matches, then substring matches, tie-breaking by ID.
 */
export function searchShipsByName(
  catalog: MasterDataCatalog,
  query: string,
  options: SearchShipsOptions = {},
): MasterShip[] {
  const normalized = query.trim().toLowerCase();
  if (normalized.length === 0) return [];

  const includeAbyssal = options.includeAbyssal ?? false;
  const scored: Array<{ ship: MasterShip; rank: number }> = [];

  for (const ship of catalog.ships) {
    if (!includeAbyssal && ship.isAbyssal) continue;

    const en = ship.name.toLowerCase();
    const jp = ship.nameJP.toLowerCase();

    let rank = -1;
    if (en === normalized || jp === normalized) {
      rank = 0;
    } else if (en.startsWith(normalized) || jp.startsWith(normalized)) {
      rank = 1;
    } else if (en.includes(normalized) || jp.includes(normalized)) {
      rank = 2;
    }

    if (rank >= 0) {
      scored.push({ ship, rank });
    }
  }

  scored.sort((a, b) => a.rank - b.rank || a.ship.id - b.ship.id);
  const results = scored.map((entry) => entry.ship);

  if (typeof options.limit === 'number' && options.limit >= 0) {
    return results.slice(0, options.limit);
  }

  return results;
}

async function fetchJsonArray<T>(
  url: string,
  label: string,
  fetchFn: typeof fetch,
): Promise<T[]> {
  const response = await fetchFn(url);
  if (!response.ok) {
    throw new Error(`Failed to load ${label} from ${url} (HTTP ${response.status})`);
  }
  const data: unknown = await response.json();
  if (!Array.isArray(data)) {
    throw new Error(`Invalid ${label} payload from ${url}: expected a JSON array`);
  }
  return data as T[];
}

/**
 * Fetches compiled master ship and equipment JSON catalogs from URLs (browser runtime).
 */
export async function loadMasterDataFromUrls(
  shipsUrl: string = DEFAULT_MASTER_SHIPS_URL,
  equipUrl: string = DEFAULT_MASTER_EQUIPMENT_URL,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<MasterDataCatalog> {
  const [ships, equipment] = await Promise.all([
    fetchJsonArray<MasterShip>(shipsUrl, 'master ships', fetchImpl),
    fetchJsonArray<MasterEquipment>(equipUrl, 'master equipment', fetchImpl),
  ]);
  return createMasterCatalog(ships, equipment);
}

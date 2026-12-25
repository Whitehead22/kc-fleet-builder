import type {
  OwnedEquipment,
  OwnedShip,
  PlayerArsenal,
} from '../types/domain';

export type ParseArsenalResult =
  | { ok: true; arsenal: PlayerArsenal; warnings: string[] }
  | { ok: false; error: string };

const DEFAULT_HQ_LEVEL = 120;
const DEFAULT_MORALE = 49;

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toFiniteNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return undefined;
}

function toInt(value: unknown): number | undefined {
  const num = toFiniteNumber(value);
  return num === undefined ? undefined : Math.trunc(num);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function parseMapKeyId(key: string): number | undefined {
  const normalized = key.startsWith('x') || key.startsWith('X') ? key.slice(1) : key;
  const parsed = toInt(normalized);
  return parsed !== undefined && parsed > 0 ? parsed : undefined;
}

function toNumberArray(value: unknown): number[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const result: number[] = [];
  for (const entry of value) {
    const num = toInt(entry);
    if (num !== undefined) {
      result.push(num);
    }
  }
  return result;
}

function toBoolean(value: unknown, fallback = false): boolean {
  if (typeof value === 'boolean') {
    return value;
  }
  const num = toFiniteNumber(value);
  if (num !== undefined) {
    return num !== 0;
  }
  return fallback;
}

function extractEntries(
  collection: unknown,
): Array<{ key?: string; value: unknown }> | null {
  if (Array.isArray(collection)) {
    return collection.map((value) => ({ value }));
  }
  if (isRecord(collection)) {
    return Object.entries(collection).map(([key, value]) => ({ key, value }));
  }
  return null;
}

function extractLuck(
  raw: UnknownRecord,
  kyouka: number[],
): number {
  const directCandidates = [raw.lk, raw.luck, raw.api_lucky];
  for (const candidate of directCandidates) {
    if (Array.isArray(candidate) && candidate.length > 0) {
      const first = toInt(candidate[0]);
      if (first !== undefined && first >= 0) {
        return first;
      }
    }
    const num = toInt(candidate);
    if (num !== undefined && num >= 0) {
      return num;
    }
  }
  const modLuck = kyouka[4];
  if (modLuck !== undefined && modLuck >= 0) {
    return modLuck;
  }
  return 0;
}

function extractHqLevel(
  raw: UnknownRecord,
  explicitHqLevel: number | undefined,
  warnings: string[],
): number {
  const candidates: unknown[] = [explicitHqLevel];

  if (isRecord(raw.player)) {
    candidates.push(raw.player.level, raw.player.hq, raw.player.hqLevel);
  }
  candidates.push(raw.hqLevel, raw.hq, raw.level, raw.api_level);

  for (const candidate of candidates) {
    const parsed = toInt(candidate);
    if (parsed !== undefined && parsed >= 1) {
      return clamp(parsed, 1, 120);
    }
  }

  warnings.push(
    `HQ level not found in export; defaulting to ${DEFAULT_HQ_LEVEL}.`,
  );
  return DEFAULT_HQ_LEVEL;
}

function parseKc3ShipEntry(
  raw: unknown,
  mapKey: string | undefined,
  fallbackId: number,
  warnings: string[],
): OwnedShip | null {
  if (!isRecord(raw)) {
    warnings.push(`Skipped non-object ship entry at index ${fallbackId - 1}.`);
    return null;
  }

  const masterId =
    toInt(raw.masterId) ??
    toInt(raw.api_ship_id) ??
    toInt(raw.shipId);

  if (masterId === undefined || masterId <= 0) {
    warnings.push(
      `Skipped ship entry ${mapKey ?? `#${fallbackId}`}: missing valid masterId.`,
    );
    return null;
  }

  const instanceId =
    toInt(raw.rosterId) ??
    toInt(raw.instanceId) ??
    toInt(raw.id) ??
    toInt(raw.api_id) ??
    (mapKey !== undefined ? parseMapKeyId(mapKey) : undefined) ??
    fallbackId;

  let level = toInt(raw.level) ?? toInt(raw.api_lv) ?? toInt(raw.lv);
  if (level === undefined || level < 1) {
    warnings.push(
      `Ship instance ${instanceId} (masterId ${masterId}) missing valid level; defaulting to 1.`,
    );
    level = 1;
  }

  const mod = toNumberArray(raw.mod ?? raw.api_kyouka ?? raw.st);
  const luck = extractLuck(raw, mod);
  const hpMod = Math.max(0, toInt(raw.hpMod) ?? mod[5] ?? 0);
  const aswMod = Math.max(0, toInt(raw.aswMod) ?? mod[6] ?? 0);

  const slotInstanceIds = toNumberArray(
    raw.items ?? raw.api_slot ?? raw.slotInstanceIds,
  );

  const rawExItem =
    raw.ex_item ?? raw.api_slot_ex ?? raw.exSlotInstanceId ?? raw.exSlot;
  const exItemNum = toInt(rawExItem);
  const explicitHasExSlot =
    typeof raw.hasExSlot === 'boolean' ? raw.hasExSlot : undefined;

  let hasExSlot = false;
  let exSlotInstanceId: number | undefined;

  if (exItemNum !== undefined) {
    if (exItemNum === -1) {
      hasExSlot = true;
    } else if (exItemNum > 0) {
      hasExSlot = true;
      exSlotInstanceId = exItemNum;
    } else {
      hasExSlot = explicitHasExSlot ?? false;
    }
  } else if (explicitHasExSlot !== undefined) {
    hasExSlot = explicitHasExSlot;
  }

  const rawMorale = toInt(raw.morale ?? raw.api_cond ?? raw.cond);
  const morale =
    rawMorale !== undefined ? clamp(rawMorale, 0, 100) : DEFAULT_MORALE;

  const rawSally = toInt(raw.sally ?? raw.api_sally_area ?? raw.sallyArea);
  const sallyArea =
    rawSally !== undefined && rawSally > 0 ? rawSally : undefined;

  const ship: OwnedShip = {
    instanceId,
    masterId,
    level,
    luck,
    hpMod,
    aswMod,
    hasExSlot,
    slotInstanceIds,
    morale,
  };

  if (exSlotInstanceId !== undefined) {
    ship.exSlotInstanceId = exSlotInstanceId;
  }
  if (sallyArea !== undefined) {
    ship.sallyArea = sallyArea;
  }

  return ship;
}

function parseKc3EquipmentEntry(
  raw: unknown,
  mapKey: string | undefined,
  fallbackId: number,
  warnings: string[],
): OwnedEquipment | null {
  if (!isRecord(raw)) {
    warnings.push(
      `Skipped non-object equipment entry at index ${fallbackId - 1}.`,
    );
    return null;
  }

  const masterId =
    toInt(raw.masterId) ??
    toInt(raw.api_slotitem_id) ??
    toInt(raw.slotitemId);

  if (masterId === undefined || masterId <= 0) {
    warnings.push(
      `Skipped equipment entry ${mapKey ?? `#${fallbackId}`}: missing valid masterId.`,
    );
    return null;
  }

  const instanceId =
    toInt(raw.itemId) ??
    toInt(raw.instanceId) ??
    toInt(raw.id) ??
    toInt(raw.api_id) ??
    (mapKey !== undefined ? parseMapKeyId(mapKey) : undefined) ??
    fallbackId;

  const rawStars =
    toInt(raw.stars) ??
    toInt(raw.api_level) ??
    toInt(raw.lv) ??
    toInt(raw.level) ??
    0;
  const rawAce = toInt(raw.ace) ?? toInt(raw.api_alv) ?? toInt(raw.alv) ?? 0;
  const locked = toBoolean(raw.lock ?? raw.locked ?? raw.api_locked, false);

  return {
    instanceId,
    masterId,
    stars: clamp(rawStars, 0, 10),
    ace: clamp(rawAce, 0, 7),
    locked,
  };
}

/**
 * Parse a KC3Kai `.kc3` profile export object into a normalized PlayerArsenal.
 * Supports both object-map and array representations for `ships` and `gears`/`items`.
 */
export function parseKc3Profile(raw: unknown): ParseArsenalResult {
  if (!isRecord(raw)) {
    return {
      ok: false,
      error: 'Invalid KC3 profile: expected a JSON object.',
    };
  }

  const shipEntries = extractEntries(raw.ships);
  if (!shipEntries) {
    return {
      ok: false,
      error: 'Invalid KC3 profile: missing "ships" collection.',
    };
  }

  const warnings: string[] = [];
  const hqLevel = extractHqLevel(raw, undefined, warnings);

  const ships: OwnedShip[] = [];
  shipEntries.forEach((entry, index) => {
    const parsed = parseKc3ShipEntry(
      entry.value,
      entry.key,
      index + 1,
      warnings,
    );
    if (parsed) {
      ships.push(parsed);
    }
  });

  if (ships.length === 0) {
    return {
      ok: false,
      error: 'KC3 profile contains an empty ship roster (no valid ships found).',
    };
  }

  const rawEquipCollection = raw.gears ?? raw.items ?? raw.equipment;
  const equipEntries = extractEntries(rawEquipCollection);
  const equipment: OwnedEquipment[] = [];

  if (equipEntries) {
    equipEntries.forEach((entry, index) => {
      const parsed = parseKc3EquipmentEntry(
        entry.value,
        entry.key,
        index + 1,
        warnings,
      );
      if (parsed) {
        equipment.push(parsed);
      }
    });
  } else if (rawEquipCollection !== undefined && rawEquipCollection !== null) {
    warnings.push(
      'KC3 profile equipment field ("gears"/"items") has an unrecognized format and was ignored.',
    );
  }

  return {
    ok: true,
    arsenal: {
      hqLevel,
      ships,
      equipment,
      sourceFormat: 'kc3-profile',
      importedAt: new Date().toISOString(),
    },
    warnings,
  };
}

function parseFleetAnalysisShipEntry(
  raw: unknown,
  fallbackId: number,
  warnings: string[],
): OwnedShip | null {
  if (!isRecord(raw)) {
    warnings.push(
      `Skipped non-object FleetAnalysis ship entry at index ${fallbackId - 1}.`,
    );
    return null;
  }

  const masterId =
    toInt(raw.api_ship_id) ??
    toInt(raw.id) ??
    toInt(raw.masterId);

  if (masterId === undefined || masterId <= 0) {
    warnings.push(
      `Skipped FleetAnalysis ship entry #${fallbackId}: missing valid ship ID.`,
    );
    return null;
  }

  const instanceId =
    toInt(raw.api_id) ??
    toInt(raw.rosterId) ??
    toInt(raw.instanceId) ??
    fallbackId;

  let level = toInt(raw.api_lv) ?? toInt(raw.lv) ?? toInt(raw.level);
  if (level === undefined || level < 1) {
    warnings.push(
      `Ship #${instanceId} (masterId ${masterId}) missing valid level; defaulting to 1.`,
    );
    level = 1;
  }

  const kyouka = toNumberArray(raw.api_kyouka ?? raw.st ?? raw.mod);
  const luck = extractLuck(raw, kyouka);
  const hpMod = Math.max(0, toInt(raw.hpMod) ?? kyouka[5] ?? 0);
  const aswMod = Math.max(0, toInt(raw.aswMod) ?? kyouka[6] ?? 0);

  const slotInstanceIds = toNumberArray(
    raw.api_slot ?? raw.items ?? raw.slotInstanceIds,
  );

  let hasExSlot = false;
  let exSlotInstanceId: number | undefined;

  if (raw.api_slot_ex !== undefined) {
    const apiSlotEx = toInt(raw.api_slot_ex);
    if (apiSlotEx !== undefined) {
      if (apiSlotEx === -1) {
        hasExSlot = true;
      } else if (apiSlotEx > 0) {
        hasExSlot = true;
        exSlotInstanceId = apiSlotEx;
      }
    }
  } else if (raw.ex !== undefined) {
    if (typeof raw.ex === 'boolean') {
      hasExSlot = raw.ex;
    } else {
      const exNum = toInt(raw.ex);
      if (exNum !== undefined && exNum !== 0) {
        hasExSlot = true;
        // In FleetAnalysis short format, `ex: 1` is a boolean flag meaning unlocked.
        // Only treat values > 1 as an equipped item instance ID when slot IDs are present.
        if (exNum > 1 && slotInstanceIds.length > 0) {
          exSlotInstanceId = exNum;
        }
      }
    }
  } else if (typeof raw.hasExSlot === 'boolean') {
    hasExSlot = raw.hasExSlot;
  }

  const rawMorale = toInt(raw.api_cond ?? raw.morale ?? raw.cond);
  const morale =
    rawMorale !== undefined ? clamp(rawMorale, 0, 100) : DEFAULT_MORALE;

  const rawSally = toInt(raw.api_sally_area ?? raw.sp ?? raw.sallyArea);
  const sallyArea =
    rawSally !== undefined && rawSally > 0 ? rawSally : undefined;

  const ship: OwnedShip = {
    instanceId,
    masterId,
    level,
    luck,
    hpMod,
    aswMod,
    hasExSlot,
    slotInstanceIds,
    morale,
  };

  if (exSlotInstanceId !== undefined) {
    ship.exSlotInstanceId = exSlotInstanceId;
  }
  if (sallyArea !== undefined) {
    ship.sallyArea = sallyArea;
  }

  return ship;
}

function parseFleetAnalysisEquipmentEntry(
  raw: unknown,
  fallbackId: number,
  warnings: string[],
): OwnedEquipment | null {
  if (!isRecord(raw)) {
    warnings.push(
      `Skipped non-object FleetAnalysis equipment entry at index ${fallbackId - 1}.`,
    );
    return null;
  }

  const masterId =
    toInt(raw.api_slotitem_id) ??
    toInt(raw.id) ??
    toInt(raw.masterId);

  if (masterId === undefined || masterId <= 0) {
    warnings.push(
      `Skipped FleetAnalysis equipment entry #${fallbackId}: missing valid equipment ID.`,
    );
    return null;
  }

  const instanceId =
    toInt(raw.api_id) ??
    toInt(raw.itemId) ??
    toInt(raw.instanceId) ??
    fallbackId;

  const rawStars =
    toInt(raw.api_level) ??
    toInt(raw.lv) ??
    toInt(raw.stars) ??
    toInt(raw.level) ??
    0;
  const rawAce = toInt(raw.api_alv) ?? toInt(raw.alv) ?? toInt(raw.ace) ?? 0;
  const locked = toBoolean(raw.api_locked ?? raw.locked ?? raw.lock, false);

  return {
    instanceId,
    masterId,
    stars: clamp(rawStars, 0, 10),
    ace: clamp(rawAce, 0, 7),
    locked,
  };
}

/**
 * Parse FleetAnalysis JSON exports into a normalized PlayerArsenal.
 * Supports both combined `{ ships, items, hqLevel }` objects and separate ship/equipment arrays,
 * with either short keys (`id/lv/st/ex/sp/alv`) or KanColle API keys (`api_ship_id/api_lv/...`).
 */
export function parseFleetAnalysis(
  rawShips: unknown,
  rawItems?: unknown,
  hqLevel?: number,
): ParseArsenalResult {
  const warnings: string[] = [];

  let shipsSource: unknown = rawShips;
  let itemsSource: unknown = rawItems;
  let containerObj: UnknownRecord = {};

  if (isRecord(rawShips)) {
    if (!Array.isArray(rawShips.ships)) {
      return {
        ok: false,
        error:
          'Invalid FleetAnalysis object: expected a "ships" array.',
      };
    }
    containerObj = rawShips;
    shipsSource = rawShips.ships;
    if (itemsSource === undefined) {
      itemsSource = rawShips.items ?? rawShips.equipment ?? rawShips.gears;
    }
  } else if (!Array.isArray(rawShips)) {
    return {
      ok: false,
      error:
        'Invalid FleetAnalysis data: expected an array of ships or a { ships, items } object.',
    };
  }

  const resolvedHqLevel = extractHqLevel(containerObj, hqLevel, warnings);

  const ships: OwnedShip[] = [];
  (shipsSource as unknown[]).forEach((entry, index) => {
    const parsed = parseFleetAnalysisShipEntry(entry, index + 1, warnings);
    if (parsed) {
      ships.push(parsed);
    }
  });

  if (ships.length === 0) {
    return {
      ok: false,
      error:
        'FleetAnalysis export contains an empty ship roster (no valid ships found).',
    };
  }

  const equipment: OwnedEquipment[] = [];
  if (itemsSource !== undefined && itemsSource !== null) {
    if (!Array.isArray(itemsSource)) {
      warnings.push(
        'FleetAnalysis equipment payload is not an array and was ignored.',
      );
    } else {
      itemsSource.forEach((entry, index) => {
        const parsed = parseFleetAnalysisEquipmentEntry(
          entry,
          index + 1,
          warnings,
        );
        if (parsed) {
          equipment.push(parsed);
        }
      });
    }
  }

  return {
    ok: true,
    arsenal: {
      hqLevel: resolvedHqLevel,
      ships,
      equipment,
      sourceFormat: 'fleet-analysis',
      importedAt: new Date().toISOString(),
    },
    warnings,
  };
}

function isLikelyKc3Profile(parsed: UnknownRecord): boolean {
  if ('player' in parsed || 'gears' in parsed) {
    return true;
  }

  if (isRecord(parsed.ships)) {
    return true;
  }

  if (Array.isArray(parsed.ships) && parsed.ships.length > 0) {
    const first = parsed.ships[0];
    if (isRecord(first)) {
      if (
        'rosterId' in first ||
        'masterId' in first ||
        'ex_item' in first ||
        'mod' in first
      ) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Safely parse JSON text and auto-detect KC3Kai `.kc3` profile vs FleetAnalysis format.
 */
export function parseArsenalJson(
  jsonText: string,
  optionalEquipJsonText?: string,
): ParseArsenalResult {
  if (typeof jsonText !== 'string' || jsonText.trim() === '') {
    return {
      ok: false,
      error: 'Input JSON is empty. Please provide a KC3Kai (.kc3) or FleetAnalysis export.',
    };
  }

  let primaryParsed: unknown;
  try {
    primaryParsed = JSON.parse(jsonText);
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Syntax error';
    return {
      ok: false,
      error: `Invalid JSON: ${detail}`,
    };
  }

  let equipParsed: unknown = undefined;
  if (optionalEquipJsonText !== undefined && optionalEquipJsonText.trim() !== '') {
    try {
      equipParsed = JSON.parse(optionalEquipJsonText);
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Syntax error';
      return {
        ok: false,
        error: `Invalid equipment JSON: ${detail}`,
      };
    }
  }

  if (Array.isArray(primaryParsed)) {
    return parseFleetAnalysis(primaryParsed, equipParsed);
  }

  if (isRecord(primaryParsed)) {
    if (isLikelyKc3Profile(primaryParsed)) {
      const result = parseKc3Profile(primaryParsed);
      if (result.ok && equipParsed !== undefined) {
        result.warnings.push(
          'Secondary equipment JSON was ignored because KC3 profiles include their own equipment.',
        );
      }
      return result;
    }

    if ('ships' in primaryParsed) {
      return parseFleetAnalysis(primaryParsed, equipParsed);
    }
  }

  return {
    ok: false,
    error:
      'Unsupported JSON format: expected a KC3Kai (.kc3) profile or FleetAnalysis ship/equipment export.',
  };
}

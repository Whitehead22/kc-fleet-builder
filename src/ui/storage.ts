import type { PlayerArsenal } from '../types/domain';

const ARSENAL_STORAGE_KEY = 'kc-fleet-builder:arsenal';
const EXCLUDED_SHIP_IDS_STORAGE_KEY = 'kc-fleet-builder:excluded-ship-ids';

function getSafeStorage(): Storage | null {
  try {
    if (typeof globalThis === 'undefined') {
      return null;
    }
    const storage = globalThis.localStorage;
    if (!storage || typeof storage.getItem !== 'function') {
      return null;
    }
    return storage;
  } catch {
    return null;
  }
}

function isValidStoredArsenal(value: unknown): value is PlayerArsenal {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.hqLevel === 'number' &&
    Number.isFinite(record.hqLevel) &&
    Array.isArray(record.ships) &&
    Array.isArray(record.equipment)
  );
}

/**
 * Loads the persisted `PlayerArsenal` from `localStorage`, returning `null`
 * when unavailable, missing, or malformed.
 */
export function loadStoredArsenal(): PlayerArsenal | null {
  const storage = getSafeStorage();
  if (!storage) {
    return null;
  }

  try {
    const raw = storage.getItem(ARSENAL_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    return isValidStoredArsenal(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Persists a `PlayerArsenal` to `localStorage`, silently ignoring storage
 * unavailability or `QuotaExceededError`.
 */
export function saveStoredArsenal(arsenal: PlayerArsenal): void {
  const storage = getSafeStorage();
  if (!storage) {
    return;
  }

  try {
    storage.setItem(ARSENAL_STORAGE_KEY, JSON.stringify(arsenal));
  } catch {
    // Gracefully ignore QuotaExceededError or restricted storage access
  }
}

/**
 * Removes the persisted `PlayerArsenal` from `localStorage`.
 */
export function clearStoredArsenal(): void {
  const storage = getSafeStorage();
  if (!storage) {
    return;
  }

  try {
    storage.removeItem(ARSENAL_STORAGE_KEY);
  } catch {
    // Gracefully ignore unavailable or restricted storage access
  }
}

/**
 * Loads excluded ship instance IDs from `localStorage`, returning `[]`
 * when unavailable, missing, or malformed.
 */
export function loadExcludedShipIds(): number[] {
  const storage = getSafeStorage();
  if (!storage) {
    return [];
  }

  try {
    const raw = storage.getItem(EXCLUDED_SHIP_IDS_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const unique = new Set<number>();
    for (const item of parsed) {
      if (typeof item === 'number' && Number.isInteger(item) && item > 0) {
        unique.add(item);
      }
    }
    return Array.from(unique);
  } catch {
    return [];
  }
}

/**
 * Persists excluded ship instance IDs to `localStorage`, silently ignoring
 * storage unavailability or `QuotaExceededError`.
 */
export function saveExcludedShipIds(ids: number[]): void {
  const storage = getSafeStorage();
  if (!storage) {
    return;
  }

  try {
    const normalized = Array.from(
      new Set(ids.filter((id) => typeof id === 'number' && Number.isInteger(id) && id > 0)),
    );
    storage.setItem(EXCLUDED_SHIP_IDS_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Gracefully ignore QuotaExceededError or restricted storage access
  }
}

const INCLUDED_SHIP_IDS_STORAGE_KEY = 'kc-fleet-builder:included-ship-ids';

/**
 * Loads included ship instance IDs from `localStorage`, returning `[]`
 * when unavailable, missing, or malformed.
 */
export function loadIncludedShipIds(): number[] {
  const storage = getSafeStorage();
  if (!storage) {
    return [];
  }

  try {
    const raw = storage.getItem(INCLUDED_SHIP_IDS_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const unique = new Set<number>();
    for (const item of parsed) {
      if (typeof item === 'number' && Number.isInteger(item) && item > 0) {
        unique.add(item);
      }
    }
    return Array.from(unique);
  } catch {
    return [];
  }
}

/**
 * Persists included ship instance IDs to `localStorage`, silently ignoring
 * storage unavailability or `QuotaExceededError`.
 */
export function saveIncludedShipIds(ids: number[]): void {
  const storage = getSafeStorage();
  if (!storage) {
    return;
  }

  try {
    const normalized = Array.from(
      new Set(ids.filter((id) => typeof id === 'number' && Number.isInteger(id) && id > 0)),
    );
    storage.setItem(INCLUDED_SHIP_IDS_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Gracefully ignore QuotaExceededError or restricted storage access
  }
}

import { beforeAll, describe, expect, it } from 'vitest';

import compiledEquipment from '../../public/vendor/master-equipment.json';
import compiledShips from '../../public/vendor/master-ships.json';
import {
  createMasterCatalog,
  getEquipmentById,
  getShipById,
  loadMasterDataFromUrls,
  searchShipsByName,
  type MasterDataCatalog,
  type MasterEquipment,
  type MasterShip,
} from './masterData.ts';

describe('masterData', () => {
  const rawShips = compiledShips as unknown as MasterShip[];
  const rawEquipment = compiledEquipment as unknown as MasterEquipment[];
  let catalog: MasterDataCatalog;

  beforeAll(() => {
    catalog = createMasterCatalog(rawShips, rawEquipment);
  });

  it('compiles a valid catalog without entry 0 or malformed records', () => {
    expect(catalog.ships.length).toBeGreaterThan(500);
    expect(catalog.equipment.length).toBeGreaterThan(300);

    expect(getShipById(catalog, 0)).toBeUndefined();
    expect(getEquipmentById(catalog, 0)).toBeUndefined();

    for (const ship of catalog.ships) {
      expect(Number.isInteger(ship.id) && ship.id > 0).toBe(true);
      expect(ship.name.length).toBeGreaterThan(0);
      expect(ship.type.length).toBeGreaterThan(0);
      expect(Number.isFinite(ship.hp)).toBe(true);
      expect(Number.isFinite(ship.fp)).toBe(true);
      expect(Number.isFinite(ship.tp)).toBe(true);
      expect(Number.isFinite(ship.aa)).toBe(true);
      expect(Number.isFinite(ship.ar)).toBe(true);
      expect(Number.isFinite(ship.ev)).toBe(true);
      expect(Number.isFinite(ship.asw)).toBe(true);
      expect(Number.isFinite(ship.los)).toBe(true);
      expect(Number.isFinite(ship.luck)).toBe(true);
      expect(ship.slotCount).toBe(ship.slots.length);
    }

    for (const item of catalog.equipment) {
      expect(Number.isInteger(item.id) && item.id > 0).toBe(true);
      expect(item.name.length).toBeGreaterThan(0);
      expect(Number.isFinite(item.type)).toBe(true);
      expect(Number.isFinite(item.fp)).toBe(true);
      expect(Number.isFinite(item.aa)).toBe(true);
      expect(Number.isFinite(item.asw)).toBe(true);
      expect(Number.isFinite(item.los)).toBe(true);
    }
  });

  it('contains well-known player ships with accurate stats and slots', () => {
    const mutsuki = getShipById(catalog, 1);
    expect(mutsuki).toBeDefined();
    expect(mutsuki?.name).toBe('Mutsuki');
    expect(mutsuki?.nameJP).toBe('睦月');
    expect(mutsuki?.type).toBe('DD');
    expect(mutsuki?.stypeId).toBe(2);
    expect(mutsuki?.isAbyssal).toBe(false);
    expect(mutsuki?.hp).toBe(13);
    expect(mutsuki?.speed).toBe(10);
    expect(mutsuki?.slotCount).toBe(2);
    expect(mutsuki?.slots).toEqual([0, 0]);

    const kongou = getShipById(catalog, 78);
    expect(kongou).toBeDefined();
    expect(kongou?.name).toBe('Kongou');
    expect(kongou?.type).toBe('FBB');
    expect(kongou?.stypeId).toBe(8);
    expect(kongou?.range).toBe(3);
    expect(kongou?.slotCount).toBe(3);
    expect(kongou?.slots).toEqual([3, 3, 3]);

    const akagi = getShipById(catalog, 83);
    expect(akagi).toBeDefined();
    expect(akagi?.name).toBe('Akagi');
    expect(akagi?.type).toBe('CV');
    expect(akagi?.stypeId).toBe(11);
    expect(akagi?.slotCount).toBe(4);
    expect(akagi?.slots).toEqual([18, 18, 27, 10]);

    const shimakaze = getShipById(catalog, 50);
    expect(shimakaze).toBeDefined();
    expect(shimakaze?.name).toBe('Shimakaze');
    expect(shimakaze?.type).toBe('DD');
    expect(shimakaze?.tp).toBe(89);
    expect(shimakaze?.ev).toBe(99);
    expect(shimakaze?.slotCount).toBe(2);
  });

  it('contains well-known equipment with accurate type and combat stats', () => {
    const gun12cm = getEquipmentById(catalog, 1);
    expect(gun12cm).toBeDefined();
    expect(gun12cm?.name).toBe('12cm Single Gun Mount');
    expect(gun12cm?.type).toBe(1);
    expect(gun12cm?.typeName).toBe('Main Gun (S)');
    expect(gun12cm?.fp).toBe(1);
    expect(gun12cm?.aa).toBe(1);
    expect(gun12cm?.range).toBe(1);
    expect(gun12cm?.isAbyssal).toBe(false);

    const reppuu = getEquipmentById(catalog, 22);
    expect(reppuu).toBeDefined();
    expect(reppuu?.name).toContain('Reppuu');
    expect(reppuu?.type).toBe(6);
    expect(reppuu?.aa).toBe(10);

    const type3Sonar = getEquipmentById(catalog, 47);
    expect(type3Sonar).toBeDefined();
    expect(type3Sonar?.name.toLowerCase()).toBe('type 3 active sonar');
    expect(type3Sonar?.type).toBe(14);
    expect(type3Sonar?.asw).toBe(10);
    expect(type3Sonar?.acc).toBe(2);
  });

  it('returns undefined for missing IDs', () => {
    expect(getShipById(catalog, 999999)).toBeUndefined();
    expect(getEquipmentById(catalog, 999999)).toBeUndefined();
  });

  it('searches ships by English and Japanese names with ranking and filtering', () => {
    expect(searchShipsByName(catalog, '')).toEqual([]);
    expect(searchShipsByName(catalog, '   ')).toEqual([]);

    const kongouMatches = searchShipsByName(catalog, 'kongou');
    expect(kongouMatches.length).toBeGreaterThanOrEqual(3);
    expect(kongouMatches[0]?.id).toBe(78);
    expect(kongouMatches.every((ship) => !ship.isAbyssal)).toBe(true);

    const kongouWithAbyssal = searchShipsByName(catalog, 'kongou', { includeAbyssal: true });
    expect(kongouWithAbyssal.some((ship) => ship.isAbyssal)).toBe(true);

    const limited = searchShipsByName(catalog, 'kongou', { limit: 2 });
    expect(limited).toHaveLength(2);

    const akagiJpMatches = searchShipsByName(catalog, '赤城');
    expect(akagiJpMatches.length).toBeGreaterThanOrEqual(1);
    expect(akagiJpMatches[0]?.id).toBe(83);
  });

  it('loads master data from URLs using fetch and handles errors cleanly', async () => {
    const sampleShips = rawShips.slice(0, 5);
    const sampleEquip = rawEquipment.slice(0, 5);

    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/test/ships.json') {
        return new Response(JSON.stringify(sampleShips), { status: 200 });
      }
      if (url === '/test/equip.json') {
        return new Response(JSON.stringify(sampleEquip), { status: 200 });
      }
      return new Response('Not Found', { status: 404 });
    };

    const loaded = await loadMasterDataFromUrls('/test/ships.json', '/test/equip.json', mockFetch);
    expect(loaded.ships).toHaveLength(5);
    expect(loaded.equipment).toHaveLength(5);
    expect(getShipById(loaded, 1)?.name).toBe('Mutsuki');
    expect(getEquipmentById(loaded, 1)?.name).toBe('12cm Single Gun Mount');

    await expect(
      loadMasterDataFromUrls('/test/missing.json', '/test/equip.json', mockFetch),
    ).rejects.toThrow('HTTP 404');

    const badPayloadFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ not: 'an-array' }), { status: 200 });
    await expect(
      loadMasterDataFromUrls('/test/ships.json', '/test/equip.json', badPayloadFetch),
    ).rejects.toThrow('expected a JSON array');
  });
});

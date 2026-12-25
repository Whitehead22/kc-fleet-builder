import { describe, expect, it } from 'vitest';
import {
  parseArsenalJson,
  parseFleetAnalysis,
  parseKc3Profile,
} from './arsenalParser';
import {
  MOCK_FLEET_ANALYSIS_COMBINED,
  MOCK_FLEET_ANALYSIS_ITEMS_API,
  MOCK_FLEET_ANALYSIS_ITEMS_SHORT,
  MOCK_FLEET_ANALYSIS_SHIPS_API,
  MOCK_FLEET_ANALYSIS_SHIPS_SHORT,
  MOCK_KC3_PROFILE_ARRAY,
  MOCK_KC3_PROFILE_MAP,
} from './fixtures';

describe('parseKc3Profile', () => {
  it('parses a KC3Kai profile in object-map form with full ship and gear details', () => {
    const result = parseKc3Profile(MOCK_KC3_PROFILE_MAP);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.warnings).toEqual([]);
    expect(result.arsenal.sourceFormat).toBe('kc3-profile');
    expect(result.arsenal.hqLevel).toBe(118);
    expect(result.arsenal.ships).toHaveLength(6);
    expect(result.arsenal.equipment).toHaveLength(23);
    expect(Date.parse(result.arsenal.importedAt)).not.toBeNaN();

    // Shigure Kai Ni: equipped ex-slot, HP/ASW mods, sallyArea
    const shigure = result.arsenal.ships.find((s) => s.instanceId === 101);
    expect(shigure).toEqual({
      instanceId: 101,
      masterId: 145,
      level: 99,
      luck: 58,
      hpMod: 2,
      aswMod: 4,
      hasExSlot: true,
      slotInstanceIds: [1001, 1002, 1003, -1],
      exSlotInstanceId: 1004,
      morale: 52,
      sallyArea: 1,
    });

    // Abukuma Kai Ni: ex_item = -1 (unlocked & empty), sally = 0 (omitted)
    const abukuma = result.arsenal.ships.find((s) => s.instanceId === 102);
    expect(abukuma).toBeDefined();
    expect(abukuma?.hasExSlot).toBe(true);
    expect(abukuma?.exSlotInstanceId).toBeUndefined();
    expect(abukuma?.sallyArea).toBeUndefined();

    // Zuikaku Kai Ni: ex_item = 0 (locked)
    const zuikaku = result.arsenal.ships.find((s) => s.instanceId === 103);
    expect(zuikaku?.hasExSlot).toBe(false);
    expect(zuikaku?.exSlotInstanceId).toBeUndefined();
    expect(zuikaku?.morale).toBe(85);

    // Equipment: stars, ace, locked
    const reppuu = result.arsenal.equipment.find((e) => e.instanceId === 1008);
    expect(reppuu).toEqual({
      instanceId: 1008,
      masterId: 53,
      stars: 0,
      ace: 7,
      locked: true,
    });

    const gun = result.arsenal.equipment.find((e) => e.instanceId === 1001);
    expect(gun).toEqual({
      instanceId: 1001,
      masterId: 63,
      stars: 10,
      ace: 0,
      locked: true,
    });
  });

  it('parses a KC3Kai profile in array form with API keys and items collection', () => {
    const result = parseKc3Profile(MOCK_KC3_PROFILE_ARRAY);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.warnings).toEqual([]);
    expect(result.arsenal.hqLevel).toBe(105);
    expect(result.arsenal.ships).toHaveLength(2);
    expect(result.arsenal.equipment).toHaveLength(6);

    const fusou = result.arsenal.ships.find((s) => s.instanceId === 202);
    expect(fusou).toEqual({
      instanceId: 202,
      masterId: 411,
      level: 92,
      luck: 15,
      hpMod: 1,
      aswMod: 0,
      hasExSlot: true,
      slotInstanceIds: [2003, 2004, 2005, 2006],
      morale: 72,
      sallyArea: 3,
    });

    const zuiun = result.arsenal.equipment.find((e) => e.instanceId === 2006);
    expect(zuiun).toEqual({
      instanceId: 2006,
      masterId: 79,
      stars: 0,
      ace: 7,
      locked: true,
    });
  });

  it('falls back to map keys, default morale, missing exSlot, and default HQ level with warning', () => {
    const minimalKc3 = {
      ships: {
        x555: {
          masterId: 145,
          level: 75,
        },
      },
      gears: {
        x999: {
          masterId: 63,
          stars: 15, // clamped to 10
          ace: 9, // clamped to 7
          lock: 0,
        },
      },
    };

    const result = parseKc3Profile(minimalKc3);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.arsenal.hqLevel).toBe(120);
    expect(result.warnings.some((w) => w.includes('HQ level'))).toBe(true);

    expect(result.arsenal.ships[0]).toEqual({
      instanceId: 555,
      masterId: 145,
      level: 75,
      luck: 0,
      hpMod: 0,
      aswMod: 0,
      hasExSlot: false,
      slotInstanceIds: [],
      morale: 49,
    });

    expect(result.arsenal.equipment[0]).toEqual({
      instanceId: 999,
      masterId: 63,
      stars: 10,
      ace: 7,
      locked: false,
    });
  });

  it('skips malformed ship/gear entries with warnings while keeping valid ones', () => {
    const partialKc3 = {
      player: { level: 110 },
      ships: [
        null,
        { masterId: 0, level: 50 },
        { rosterId: 10, masterId: 145, level: 80 },
      ],
      gears: [
        'bad-entry',
        { itemId: 1, masterId: -5 },
        { itemId: 2, masterId: 47, stars: 3 },
      ],
    };

    const result = parseKc3Profile(partialKc3);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.arsenal.ships).toHaveLength(1);
    expect(result.arsenal.equipment).toHaveLength(1);
    expect(result.warnings.length).toBeGreaterThanOrEqual(4);
  });

  it('returns errors for invalid inputs and empty rosters', () => {
    expect(parseKc3Profile(null).ok).toBe(false);
    expect(parseKc3Profile([]).ok).toBe(false);
    expect(parseKc3Profile({ player: { level: 100 } }).ok).toBe(false);

    const emptyMap = parseKc3Profile({ player: { level: 100 }, ships: {}, gears: {} });
    expect(emptyMap.ok).toBe(false);
    if (!emptyMap.ok) {
      expect(emptyMap.error).toMatch(/empty/i);
    }

    const emptyArr = parseKc3Profile({ player: { level: 100 }, ships: [] });
    expect(emptyArr.ok).toBe(false);
  });
});

describe('parseFleetAnalysis', () => {
  it('parses separate short-key ship and equipment arrays', () => {
    const result = parseFleetAnalysis(
      MOCK_FLEET_ANALYSIS_SHIPS_SHORT,
      MOCK_FLEET_ANALYSIS_ITEMS_SHORT,
      116,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.warnings).toEqual([]);
    expect(result.arsenal.sourceFormat).toBe('fleet-analysis');
    expect(result.arsenal.hqLevel).toBe(116);
    expect(result.arsenal.ships).toHaveLength(4);
    expect(result.arsenal.equipment).toHaveLength(5);

    expect(result.arsenal.ships[0]).toEqual({
      instanceId: 1,
      masterId: 145,
      level: 99,
      luck: 8,
      hpMod: 2,
      aswMod: 4,
      hasExSlot: true,
      slotInstanceIds: [],
      morale: 49,
      sallyArea: 1,
    });

    // Ship with ex: 0 and sp: 0
    expect(result.arsenal.ships[2]?.hasExSlot).toBe(false);
    expect(result.arsenal.ships[2]?.sallyArea).toBeUndefined();

    // Equipment short keys (id/lv/alv)
    expect(result.arsenal.equipment[2]).toEqual({
      instanceId: 3,
      masterId: 53,
      stars: 0,
      ace: 7,
      locked: false,
    });
  });

  it('parses combined { ships, items, hqLevel } object', () => {
    const result = parseFleetAnalysis(MOCK_FLEET_ANALYSIS_COMBINED);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.warnings).toEqual([]);
    expect(result.arsenal.hqLevel).toBe(115);
    expect(result.arsenal.ships).toHaveLength(4);
    expect(result.arsenal.equipment).toHaveLength(5);
  });

  it('parses API-key ship and equipment arrays', () => {
    const result = parseFleetAnalysis(
      MOCK_FLEET_ANALYSIS_SHIPS_API,
      MOCK_FLEET_ANALYSIS_ITEMS_API,
      120,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.warnings).toEqual([]);
    expect(result.arsenal.ships).toHaveLength(2);
    expect(result.arsenal.equipment).toHaveLength(5);

    expect(result.arsenal.ships[0]).toEqual({
      instanceId: 301,
      masterId: 541,
      level: 130,
      luck: 12,
      hpMod: 2,
      aswMod: 0,
      hasExSlot: true,
      slotInstanceIds: [3001, 3002, 3003, 3004],
      exSlotInstanceId: 3005,
      morale: 55,
      sallyArea: 4,
    });

    // Mutsu: api_slot_ex = -1 (unlocked, empty), api_cond omitted -> default 49
    expect(result.arsenal.ships[1]).toEqual({
      instanceId: 302,
      masterId: 573,
      level: 122,
      luck: 4,
      hpMod: 1,
      aswMod: 0,
      hasExSlot: true,
      slotInstanceIds: [3006, 3007, -1, -1],
      morale: 49,
    });

    expect(result.arsenal.equipment[3]).toEqual({
      instanceId: 3004,
      masterId: 102,
      stars: 4,
      ace: 7,
      locked: true,
    });
  });

  it('supports ships-only array with default HQ level warning', () => {
    const result = parseFleetAnalysis([{ id: 145, lv: 80 }]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.arsenal.hqLevel).toBe(120);
    expect(result.arsenal.equipment).toEqual([]);
    expect(result.arsenal.ships[0]?.hasExSlot).toBe(false);
    expect(result.arsenal.ships[0]?.morale).toBe(49);
    expect(result.warnings.some((w) => w.includes('HQ level'))).toBe(true);
  });

  it('rejects empty rosters and invalid structures', () => {
    const emptyArr = parseFleetAnalysis([]);
    expect(emptyArr.ok).toBe(false);
    if (!emptyArr.ok) {
      expect(emptyArr.error).toMatch(/empty/i);
    }

    expect(parseFleetAnalysis({ ships: [] }).ok).toBe(false);
    expect(parseFleetAnalysis({ notShips: [] }).ok).toBe(false);
    expect(parseFleetAnalysis('invalid').ok).toBe(false);
  });
});

describe('parseArsenalJson', () => {
  it('auto-detects KC3Kai profile (map and array forms)', () => {
    const mapResult = parseArsenalJson(JSON.stringify(MOCK_KC3_PROFILE_MAP));
    expect(mapResult.ok).toBe(true);
    if (mapResult.ok) {
      expect(mapResult.arsenal.sourceFormat).toBe('kc3-profile');
      expect(mapResult.arsenal.ships).toHaveLength(6);
    }

    const arrayResult = parseArsenalJson(JSON.stringify(MOCK_KC3_PROFILE_ARRAY));
    expect(arrayResult.ok).toBe(true);
    if (arrayResult.ok) {
      expect(arrayResult.arsenal.sourceFormat).toBe('kc3-profile');
      expect(arrayResult.arsenal.ships).toHaveLength(2);
    }
  });

  it('auto-detects combined FleetAnalysis JSON object', () => {
    const result = parseArsenalJson(JSON.stringify(MOCK_FLEET_ANALYSIS_COMBINED));
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.arsenal.sourceFormat).toBe('fleet-analysis');
    expect(result.arsenal.hqLevel).toBe(115);
    expect(result.arsenal.ships).toHaveLength(4);
    expect(result.arsenal.equipment).toHaveLength(5);
  });

  it('auto-detects separate FleetAnalysis ship and equipment JSON strings', () => {
    const result = parseArsenalJson(
      JSON.stringify(MOCK_FLEET_ANALYSIS_SHIPS_SHORT),
      JSON.stringify(MOCK_FLEET_ANALYSIS_ITEMS_SHORT),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.arsenal.sourceFormat).toBe('fleet-analysis');
    expect(result.arsenal.ships).toHaveLength(4);
    expect(result.arsenal.equipment).toHaveLength(5);
  });

  it('warns if secondary equipment JSON is passed alongside a KC3 profile', () => {
    const result = parseArsenalJson(
      JSON.stringify(MOCK_KC3_PROFILE_MAP),
      JSON.stringify(MOCK_FLEET_ANALYSIS_ITEMS_SHORT),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.arsenal.sourceFormat).toBe('kc3-profile');
    expect(
      result.warnings.some((w) => w.includes('Secondary equipment JSON')),
    ).toBe(true);
  });

  it('returns clear user-friendly errors on empty, malformed, or unsupported JSON', () => {
    const empty = parseArsenalJson('   ');
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.error).toMatch(/empty/i);

    const malformedPrimary = parseArsenalJson('{ "ships": [');
    expect(malformedPrimary.ok).toBe(false);
    if (!malformedPrimary.ok) expect(malformedPrimary.error).toMatch(/Invalid JSON/i);

    const malformedEquip = parseArsenalJson(
      JSON.stringify(MOCK_FLEET_ANALYSIS_SHIPS_SHORT),
      '[{ bad json',
    );
    expect(malformedEquip.ok).toBe(false);
    if (!malformedEquip.ok) {
      expect(malformedEquip.error).toMatch(/Invalid equipment JSON/i);
    }

    const unsupportedObj = parseArsenalJson(JSON.stringify({ hello: 'world' }));
    expect(unsupportedObj.ok).toBe(false);
    if (!unsupportedObj.ok) {
      expect(unsupportedObj.error).toMatch(/Unsupported JSON format/i);
    }

    const unsupportedPrimitive = parseArsenalJson('42');
    expect(unsupportedPrimitive.ok).toBe(false);
  });
});

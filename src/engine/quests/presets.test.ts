import { describe, expect, it } from 'vitest';
import { createMasterCatalog } from '../../data/masterData';
import type {
  MasterDataCatalog,
  MasterEquipment,
  MasterShip,
} from '../../data/masterData';
import type { MapId, OwnedShip } from '../../types/domain';
import { CURATED_ARCHETYPES } from '../optimizer/archetypes';
import { getBaseShipRootId } from '../optimizer/shipScorer';
import type { AvailableShip, FleetArchetype } from '../optimizer/index';
import {
  SORTIE_QUEST_PRESETS,
  applyQuestToArchetypes,
  getQuestPreset,
  getQuestPresetsForMap,
  selectShipsForQuestArchetype,
  validateFleetAgainstQuest,
} from './presets';

const VALID_MAP_IDS = new Set<MapId>([
  '1-1', '1-2', '1-3', '1-4', '1-5', '1-6',
  '2-1', '2-2', '2-3', '2-4', '2-5',
  '3-1', '3-2', '3-3', '3-4', '3-5',
  '4-1', '4-2', '4-3', '4-4', '4-5',
  '5-1', '5-2', '5-3', '5-4', '5-5',
  '6-1', '6-2', '6-3', '6-4', '6-5',
  '7-1', '7-2', '7-3', '7-4', '7-5',
]);

async function readJsonRelative<T>(relativePath: string): Promise<T> {
  const fsModuleId = 'node:fs/promises';
  const fs = (await import(/* @vite-ignore */ fsModuleId)) as {
    readFile: (path: URL, encoding: 'utf8') => Promise<string>;
  };
  const fileUrl = new URL(relativePath, import.meta.url);
  return JSON.parse(await fs.readFile(fileUrl, 'utf8')) as T;
}

async function loadMasterCatalog(): Promise<MasterDataCatalog> {
  const [ships, equipment] = await Promise.all([
    readJsonRelative<MasterShip[]>('../../../public/vendor/master-ships.json'),
    readJsonRelative<MasterEquipment[]>('../../../public/vendor/master-equipment.json'),
  ]);
  return createMasterCatalog(ships, equipment);
}

function makeAvailableShip(
  catalog: MasterDataCatalog,
  instanceId: number,
  masterId: number,
  level = 90,
): AvailableShip {
  const masterShip = catalog.shipsById.get(masterId);
  if (!masterShip) {
    throw new Error(`Master ship ${masterId} not found in catalog`);
  }
  const ownedShip: OwnedShip = {
    instanceId,
    masterId,
    level,
    luck: masterShip.luck,
    hpMod: 0,
    aswMod: 0,
    hasExSlot: true,
    slotInstanceIds: Array.from({ length: masterShip.slotCount }, () => 0),
    morale: 49,
  };
  return { ownedShip, masterShip };
}

function shipById(catalog: MasterDataCatalog, id: number): MasterShip {
  const ship = catalog.shipsById.get(id);
  if (!ship) {
    throw new Error(`Ship ${id} missing from catalog`);
  }
  return ship;
}

describe('SORTIE_QUEST_PRESETS catalog integrity', () => {
  it('contains all 15 unique presets with valid mapIds and unremodeled baseShipIds', async () => {
    const catalog = await loadMasterCatalog();

    expect(SORTIE_QUEST_PRESETS).toHaveLength(15);
    const seenIds = new Set<string>();

    for (const preset of SORTIE_QUEST_PRESETS) {
      expect(seenIds.has(preset.id)).toBe(false);
      seenIds.add(preset.id);
      expect(preset.mapIds.length).toBeGreaterThan(0);

      for (const mapId of preset.mapIds) {
        expect(VALID_MAP_IDS.has(mapId)).toBe(true);
      }

      for (const group of preset.requiredGroups ?? []) {
        expect(group.baseShipIds.length).toBeGreaterThanOrEqual(group.min);
        for (const baseId of group.baseShipIds) {
          const master = catalog.shipsById.get(baseId);
          expect(master).toBeDefined();
          expect(master!.prevId).toBeNull();
          expect(getBaseShipRootId(baseId, catalog)).toBe(baseId);
        }
      }

      if (preset.flagshipGroup) {
        for (const baseId of preset.flagshipGroup.baseShipIds) {
          const master = catalog.shipsById.get(baseId);
          expect(master).toBeDefined();
          expect(master!.prevId).toBeNull();
        }
      }
    }

    expect(getQuestPreset('Bm1')?.name).toBe('Sortie the 5th Fleet');
    expect(getQuestPreset('UNKNOWN')).toBeUndefined();

    const map25Presets = getQuestPresetsForMap('2-5').map((p) => p.id);
    expect(map25Presets).toEqual(expect.arrayContaining(['Bm1', 'Bm7', 'By1']));
  });
});

describe('applyQuestToArchetypes', () => {
  it('returns non-empty compliant archetypes for every preset & map, and [] for non-matching maps', async () => {
    const catalog = await loadMasterCatalog();

    for (const preset of SORTIE_QUEST_PRESETS) {
      const nonMatchingMap: MapId = preset.mapIds.includes('1-1') ? '5-4' : '1-1';
      expect(
        applyQuestToArchetypes(
          CURATED_ARCHETYPES[nonMatchingMap] ?? [],
          preset,
          nonMatchingMap,
          catalog,
        ),
      ).toEqual([]);

      for (const mapId of preset.mapIds) {
        const inputArchetypes = CURATED_ARCHETYPES[mapId] ?? [];
        const adapted = applyQuestToArchetypes(inputArchetypes, preset, mapId, catalog);

        expect(adapted.length).toBeGreaterThan(0);
        const synthOnly = applyQuestToArchetypes([], preset, mapId, catalog);
        const synthesized = synthOnly.filter(
          (a) => a.source === 'dynamic' && a.id.startsWith(`${mapId}-quest-${preset.id}-`),
        );
        expect(synthesized.length).toBeGreaterThanOrEqual(1);

        for (const arch of adapted) {
          expect(arch.mapId).toBe(mapId);
          if (preset.minShips !== undefined) {
            expect(arch.shipTypes.length).toBeGreaterThanOrEqual(preset.minShips);
          }
          if (preset.maxShips !== undefined) {
            expect(arch.shipTypes.length).toBeLessThanOrEqual(preset.maxShips);
          }
          if (preset.allowedTypes) {
            for (const t of arch.shipTypes) {
              expect(preset.allowedTypes).toContain(t);
            }
          }
          if (preset.flagshipTypes) {
            expect(preset.flagshipTypes).toContain(arch.shipTypes[0]);
          }
        }
      }
    }
  });

  it('synthesizes 2-5 quest archetypes for Bm1 and Bm7 with fast routing & e33 LoS', async () => {
    const catalog = await loadMasterCatalog();

    const bm1 = getQuestPreset('Bm1')!;
    const bm1Archs = applyQuestToArchetypes(
      CURATED_ARCHETYPES['2-5'] ?? [],
      bm1,
      '2-5',
      catalog,
    );
    expect(bm1Archs.some((a) => a.shipTypes.join(',') === 'CA,CA,CA,CL,DD,DD')).toBe(true);
    expect(bm1Archs.some((a) => a.shipTypes.join(',') === 'CA,CA,CA,CVL,DD,DD')).toBe(true);
    for (const arch of bm1Archs) {
      expect(arch.requiresFast).toBe(true);
      expect(arch.losRequirement).toEqual({ cn: 1, minLos: 41 });
    }

    const bm7 = getQuestPreset('Bm7')!;
    const bm7Archs = applyQuestToArchetypes(
      CURATED_ARCHETYPES['2-5'] ?? [],
      bm7,
      '2-5',
      catalog,
    );
    const canonicalBm7 = bm7Archs.find((a) => a.shipTypes.join(',') === 'DD,CA,CL,DD,DD,DD');
    expect(canonicalBm7).toBeDefined();
    expect(canonicalBm7!.requiresFast).toBe(true);
    expect(canonicalBm7!.losRequirement).toEqual({ cn: 1, minLos: 34 });
  });

  it('deduplicates archetypes by signature', async () => {
    const catalog = await loadMasterCatalog();
    const bm7 = getQuestPreset('Bm7')!;
    const dupInput: FleetArchetype[] = [
      {
        id: 'dup-1',
        mapId: '2-5',
        label: 'Dup 1',
        shipTypes: ['DD', 'CA', 'CL', 'DD', 'DD', 'DD'],
        requiresFast: true,
        source: 'curated',
      },
      {
        id: 'dup-2',
        mapId: '2-5',
        label: 'Dup 2',
        shipTypes: ['DD', 'DD', 'CA', 'CL', 'DD', 'DD'],
        requiresFast: true,
        source: 'curated',
      },
    ];

    const result = applyQuestToArchetypes(dupInput, bm7, '2-5', catalog);
    const ddCaClCount = result.filter(
      (a) => a.shipTypes[0] === 'DD' && [...a.shipTypes.slice(1)].sort().join(',') === 'CA,CL,DD,DD,DD',
    ).length;
    expect(ddCaClCount).toBe(1);
  });
});

describe('validateFleetAgainstQuest', () => {
  it('accepts Kai Ni remodels resolved via getBaseShipRootId for Bm1 and By1', async () => {
    const catalog = await loadMasterCatalog();

    const bm1 = getQuestPreset('Bm1')!;
    const bm1Fleet = [
      shipById(catalog, 319), // Myoukou Kai 2
      shipById(catalog, 192), // Nachi Kai 2
      shipById(catalog, 194), // Haguro Kai 2
      shipById(catalog, 200), // Abukuma Kai 2
      shipById(catalog, 144), // Yuudachi Kai 2
      shipById(catalog, 145), // Shigure Kai 2
    ];
    expect(validateFleetAgainstQuest(bm1Fleet, bm1, catalog, '2-5')).toEqual({
      ok: true,
      violations: [],
    });

    const by1 = getQuestPreset('By1')!;
    const by1Fleet = [
      shipById(catalog, 195), // Ayanami Kai 2
      shipById(catalog, 627), // Shikinami Kai 2
      shipById(catalog, 149), // Kongou Kai 2
      shipById(catalog, 461), // Shoukaku Kai 2
      shipById(catalog, 462), // Zuikaku Kai 2
      shipById(catalog, 428), // Maya Kai 2
    ];
    expect(validateFleetAgainstQuest(by1Fleet, by1, catalog, '4-5').ok).toBe(true);
  });

  it('flags missing group ship and duplicate base roots for Bm1', async () => {
    const catalog = await loadMasterCatalog();
    const bm1 = getQuestPreset('Bm1')!;

    // Missing Haguro (using Maya K2 instead)
    const missingHaguro = [
      shipById(catalog, 319), // Myoukou K2
      shipById(catalog, 192), // Nachi K2
      shipById(catalog, 428), // Maya K2
      shipById(catalog, 200), // Abukuma K2
      shipById(catalog, 144), // Yuudachi K2
      shipById(catalog, 145), // Shigure K2
    ];
    const res1 = validateFleetAgainstQuest(missingHaguro, bm1, catalog, '2-5');
    expect(res1.ok).toBe(false);
    expect(res1.violations.some((v) => v.includes('CruDiv 5'))).toBe(true);

    // Two remodels of Myoukou only count as 1 distinct root
    const dupMyoukou = [
      shipById(catalog, 319), // Myoukou K2
      shipById(catalog, 62),  // Myoukou base
      shipById(catalog, 192), // Nachi K2
      shipById(catalog, 200),
      shipById(catalog, 144),
      shipById(catalog, 145),
    ];
    const res2 = validateFleetAgainstQuest(dupMyoukou, bm1, catalog, '2-5');
    expect(res2.ok).toBe(false);
    expect(res2.violations.some((v) => v.includes('CruDiv 5'))).toBe(true);
  });

  it('flags wrong flagship types for Bm3 and Bm7, and CAV instead of CA for Bm7 and By3', async () => {
    const catalog = await loadMasterCatalog();

    // Bm3: DD flagship instead of CL
    const bm3 = getQuestPreset('Bm3')!;
    const bm3WrongFlag = [
      shipById(catalog, 144), // Yuudachi K2 (DD)
      shipById(catalog, 200), // Abukuma K2 (CL)
      shipById(catalog, 145), // Shigure K2 (DD)
      shipById(catalog, 195), // Ayanami K2 (DD)
    ];
    const bm3Res = validateFleetAgainstQuest(bm3WrongFlag, bm3, catalog, '1-4');
    expect(bm3Res.ok).toBe(false);
    expect(bm3Res.violations.some((v) => v.toLowerCase().includes('flagship'))).toBe(true);

    // Bm7: CL flagship instead of DD
    const bm7 = getQuestPreset('Bm7')!;
    const bm7WrongFlag = [
      shipById(catalog, 200), // Abukuma K2 (CL)
      shipById(catalog, 428), // Maya K2 (CA)
      shipById(catalog, 144), // DD
      shipById(catalog, 145), // DD
      shipById(catalog, 195), // DD
      shipById(catalog, 426), // DD
    ];
    const bm7FlagRes = validateFleetAgainstQuest(bm7WrongFlag, bm7, catalog, '2-5');
    expect(bm7FlagRes.ok).toBe(false);
    expect(bm7FlagRes.violations.some((v) => v.toLowerCase().includes('flagship'))).toBe(true);

    // Bm7: CAV (Suzuya K2 #503) instead of CA
    const bm7CavFleet = [
      shipById(catalog, 144), // DD flagship
      shipById(catalog, 503), // Suzuya Kai 2 (CAV!)
      shipById(catalog, 200), // CL
      shipById(catalog, 145), // DD
      shipById(catalog, 195), // DD
      shipById(catalog, 426), // DD
    ];
    const bm7CavRes = validateFleetAgainstQuest(bm7CavFleet, bm7, catalog, '2-5');
    expect(bm7CavRes.ok).toBe(false);
    expect(bm7CavRes.violations.some((v) => v.includes('CAV'))).toBe(true);
    expect(bm7CavRes.violations.some((v) => v.includes('CA'))).toBe(true);

    // By3: 2 CA + 1 CAV is invalid (CA does not match CAV)
    const by3 = getQuestPreset('By3')!;
    const by3CavFleet = [
      shipById(catalog, 319), // CA
      shipById(catalog, 192), // CA
      shipById(catalog, 503), // CAV
      shipById(catalog, 157), // CVL
      shipById(catalog, 144), // DD
      shipById(catalog, 145), // DD
    ];
    const by3Res = validateFleetAgainstQuest(by3CavFleet, by3, catalog, '4-2');
    expect(by3Res.ok).toBe(false);
    expect(by3Res.violations.some((v) => v.includes('CA'))).toBe(true);
  });

  it('flags FBB instead of slow BB/BBV for Bm4 and excess ships for By2', async () => {
    const catalog = await loadMasterCatalog();

    const bm4 = getQuestPreset('Bm4')!;
    const bm4FbbFleet = [
      shipById(catalog, 541), // Nagato K2 (BB)
      shipById(catalog, 573), // Mutsu K2 (BB)
      shipById(catalog, 149), // Kongou K2 (FBB - excluded!)
      shipById(catalog, 200), // Abukuma K2 (CL)
      shipById(catalog, 144), // DD
      shipById(catalog, 145), // DD
    ];
    const bm4Res = validateFleetAgainstQuest(bm4FbbFleet, bm4, catalog, '5-1');
    expect(bm4Res.ok).toBe(false);
    expect(bm4Res.violations.some((v) => v.includes('BB/BBV'))).toBe(true);

    // Valid Bm4 with 2 BB + 1 BBV + 1 CL + 2 DD
    const bm4ValidFleet = [
      shipById(catalog, 541), // Nagato K2 (BB)
      shipById(catalog, 573), // Mutsu K2 (BB)
      shipById(catalog, 553), // Ise K2 (BBV)
      shipById(catalog, 200), // Abukuma K2 (CL)
      shipById(catalog, 144), // DD
      shipById(catalog, 145), // DD
    ];
    expect(validateFleetAgainstQuest(bm4ValidFleet, bm4, catalog, '5-1').ok).toBe(true);

    // By2: maxShips = 5
    const by2 = getQuestPreset('By2')!;
    const by2TooMany = [
      shipById(catalog, 200),
      shipById(catalog, 144),
      shipById(catalog, 517), // DE
      shipById(catalog, 518), // DE
      shipById(catalog, 524), // DE
      shipById(catalog, 525), // DE (6th ship)
    ];
    const by2Res = validateFleetAgainstQuest(by2TooMany, by2, catalog, '1-2');
    expect(by2Res.ok).toBe(false);
    expect(by2Res.violations.some((v) => v.includes('at most 5'))).toBe(true);
  });
});

describe('selectShipsForQuestArchetype', () => {
  it('selects Myoukou/Nachi/Haguro for Bm1 even when Maya K2 has higher level and stats', async () => {
    const catalog = await loadMasterCatalog();
    const bm1 = getQuestPreset('Bm1')!;
    const [archetype] = applyQuestToArchetypes([], bm1, '2-5', catalog);

    const available: AvailableShip[] = [
      makeAvailableShip(catalog, 1, 428, 99), // Maya Kai 2 lv99 (highest CA stats)
      makeAvailableShip(catalog, 2, 427, 99), // Choukai Kai 2 lv99 (highest CA FP)
      makeAvailableShip(catalog, 3, 319, 85), // Myoukou Kai 2
      makeAvailableShip(catalog, 4, 192, 85), // Nachi Kai 2
      makeAvailableShip(catalog, 5, 194, 85), // Haguro Kai 2
      makeAvailableShip(catalog, 6, 62, 10),  // Unremodeled Myoukou duplicate root
      makeAvailableShip(catalog, 7, 200, 95), // Abukuma Kai 2 (CL)
      makeAvailableShip(catalog, 8, 159, 92), // Jintsuu Kai 2 (CL)
      makeAvailableShip(catalog, 9, 144, 95), // Yuudachi Kai 2 (DD)
      makeAvailableShip(catalog, 10, 145, 95), // Shigure Kai 2 (DD)
      makeAvailableShip(catalog, 11, 195, 90), // Ayanami Kai 2 (DD)
      makeAvailableShip(catalog, 12, 157, 90), // Ryuujou Kai 2 (CVL)
    ];

    const selection = selectShipsForQuestArchetype(archetype, available, catalog, bm1);
    expect(selection).not.toBeNull();

    const selectedRoots = selection!.selected.map((s) =>
      getBaseShipRootId(s.masterShip.id, catalog),
    );
    expect(selectedRoots).toEqual(expect.arrayContaining([62, 63, 65]));
    expect(
      validateFleetAgainstQuest(
        selection!.selected.map((s) => s.masterShip),
        bm1,
        catalog,
        '2-5',
      ).ok,
    ).toBe(true);

    // Reserves should contain Choukai/Maya K2 and must NOT contain duplicate Myoukou (#62)
    const reserveRootSet = new Set(
      selection!.reserves.map((r) => getBaseShipRootId(r.masterShip.id, catalog)),
    );
    for (const root of selectedRoots) {
      expect(reserveRootSet.has(root)).toBe(false);
    }
    expect(reserveRootSet.has(getBaseShipRootId(428, catalog))).toBe(true);
  });

  it('puts a DD flagship for Bm7 and excludes CAV even if CAV has higher stats', async () => {
    const catalog = await loadMasterCatalog();
    const bm7 = getQuestPreset('Bm7')!;
    const [archetype] = applyQuestToArchetypes([], bm7, '2-5', catalog);

    const available: AvailableShip[] = [
      makeAvailableShip(catalog, 1, 503, 99), // Suzuya Kai 2 (CAV - must NOT be selected)
      makeAvailableShip(catalog, 2, 188, 99), // Tone Kai 2 (CAV - must NOT be selected)
      makeAvailableShip(catalog, 3, 428, 95), // Maya Kai 2 (CA)
      makeAvailableShip(catalog, 4, 200, 95), // Abukuma Kai 2 (CL)
      makeAvailableShip(catalog, 5, 144, 95), // Yuudachi Kai 2 (DD)
      makeAvailableShip(catalog, 6, 145, 95), // Shigure Kai 2 (DD)
      makeAvailableShip(catalog, 7, 195, 95), // Ayanami Kai 2 (DD)
      makeAvailableShip(catalog, 8, 426, 95), // Fubuki Kai 2 (DD)
    ];

    const selection = selectShipsForQuestArchetype(archetype, available, catalog, bm7);
    expect(selection).not.toBeNull();
    expect(selection!.selected[0].masterShip.type).toBe('DD');
    expect(
      selection!.selected.some((s) => s.masterShip.type === 'CAV'),
    ).toBe(false);
    expect(
      validateFleetAgainstQuest(
        selection!.selected.map((s) => s.masterShip),
        bm7,
        catalog,
        '2-5',
      ).ok,
    ).toBe(true);
  });

  it('returns null when required quest ships are missing or FBB is substituted for Bm4 slow BB', async () => {
    const catalog = await loadMasterCatalog();
    const bm4 = getQuestPreset('Bm4')!;
    const [archetype] = applyQuestToArchetypes([], bm4, '5-1', catalog);

    const insufficientBm4: AvailableShip[] = [
      makeAvailableShip(catalog, 1, 541, 95), // Nagato K2 (BB)
      makeAvailableShip(catalog, 2, 573, 95), // Mutsu K2 (BB)
      makeAvailableShip(catalog, 3, 149, 99), // Kongou K2 (FBB - does not count)
      makeAvailableShip(catalog, 4, 200, 95), // CL
      makeAvailableShip(catalog, 5, 144, 95), // DD
      makeAvailableShip(catalog, 6, 145, 95), // DD
    ];

    expect(
      selectShipsForQuestArchetype(archetype, insufficientBm4, catalog, bm4),
    ).toBeNull();
  });
});

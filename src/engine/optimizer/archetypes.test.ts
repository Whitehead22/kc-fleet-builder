import { describe, expect, it } from 'vitest';
import { createMasterCatalog, type MasterShip } from '../../data/masterData';
import type { MapId, OwnedShip, PlayerArsenal } from '../../types/domain';
import { ALL_MAP_ROUTING, evaluateMapRoute } from '../routing';
import {
  CURATED_ARCHETYPES,
  generateCandidateArchetypes,
  generateDynamicArchetypes,
} from './archetypes';
import {
  filterAvailableShips,
  getBaseShipRootId,
  scoreShipForRole,
  selectShipsForArchetype,
} from './shipScorer';
import type { FleetArchetype } from './types';

function makeMasterShip(
  overrides: Partial<MasterShip> & Pick<MasterShip, 'id' | 'name' | 'type'>,
): MasterShip {
  return {
    nameJP: overrides.name,
    stypeId: null,
    sclass: null,
    isAbyssal: false,
    hp: 30,
    hpMax: 49,
    fp: 50,
    fpBase: 10,
    tp: 70,
    tpBase: 20,
    aa: 50,
    aaBase: 15,
    ar: 48,
    arBase: 14,
    ev: 85,
    evBase: 40,
    asw: 65,
    aswBase: 25,
    los: 40,
    losBase: 12,
    luck: 15,
    luckMax: 60,
    range: 1,
    speed: 10,
    slots: [0, 0, 0],
    slotCount: 3,
    fuel: 15,
    ammo: 20,
    nextId: null,
    prevId: null,
    nextLevel: null,
    ...overrides,
  };
}

function makeOwnedShip(
  instanceId: number,
  masterId: number,
  overrides: Partial<OwnedShip> = {},
): OwnedShip {
  return {
    instanceId,
    masterId,
    level: 90,
    luck: 15,
    hpMod: 0,
    aswMod: 0,
    hasExSlot: false,
    slotInstanceIds: [0, 0, 0],
    morale: 49,
    ...overrides,
  };
}

function createTestCatalog() {
  const ships: MasterShip[] = [
    // Yuudachi remodel chain: 46 (Base) -> 244 (Kai) -> 144 (Kai Ni)
    makeMasterShip({
      id: 46,
      name: 'Yuudachi',
      type: 'DD',
      fp: 49,
      tp: 79,
      nextId: 244,
      prevId: null,
    }),
    makeMasterShip({
      id: 244,
      name: 'Yuudachi Kai',
      type: 'DD',
      fp: 55,
      tp: 82,
      nextId: 144,
      prevId: 46,
    }),
    makeMasterShip({
      id: 144,
      name: 'Yuudachi Kai Ni',
      type: 'DD',
      fp: 73,
      tp: 93,
      luck: 20,
      prevId: 244,
    }),

    // Convertible remodel cycle test: 901 <-> 902
    makeMasterShip({
      id: 901,
      name: 'Convertible A',
      type: 'CV',
      slots: [24, 24, 20, 12],
      slotCount: 4,
      prevId: 902,
      nextId: 902,
    }),
    makeMasterShip({
      id: 902,
      name: 'Convertible B',
      type: 'CVB',
      slots: [28, 24, 18, 10],
      slotCount: 4,
      prevId: 901,
      nextId: 901,
    }),

    // High-luck Night-CI DD (Yukikaze Kai Ni)
    makeMasterShip({
      id: 656,
      name: 'Yukikaze Kai Ni',
      type: 'DD',
      fp: 60,
      tp: 94,
      luck: 60,
      luckMax: 99,
    }),

    // AACI DD (Akizuki Kai, sclass=54)
    makeMasterShip({
      id: 330,
      name: 'Akizuki Kai',
      type: 'DD',
      sclass: 54,
      fp: 56,
      tp: 54,
      aa: 116,
    }),

    // Unconditional OASW DD (Fletcher Mk.II, sclass=91)
    makeMasterShip({
      id: 629,
      name: 'Fletcher Mk.II',
      type: 'DD',
      sclass: 91,
      fp: 58,
      tp: 64,
      aa: 89,
      asw: 88,
      aswBase: 46,
      alwaysOASW: true,
      canOASW: true,
    }),

    // Extra distinct DDs
    makeMasterShip({ id: 195, name: 'Ayanami Kai Ni', type: 'DD', fp: 70, tp: 97, luck: 40 }),
    makeMasterShip({ id: 464, name: 'Kasumi Kai Ni', type: 'DD', fp: 65, tp: 92, luck: 37 }),
    makeMasterShip({ id: 468, name: 'Asashio Kai Ni D', type: 'DD', fp: 63, tp: 82, asw: 89, aswBase: 48 }),
    makeMasterShip({ id: 516, name: 'Tashkent Kai', type: 'DD', fp: 60, tp: 84, slotCount: 4, slots: [0, 0, 0, 0] }),
    makeMasterShip({ id: 470, name: 'Shigure Kai Ni', type: 'DD', fp: 57, tp: 84, luck: 50 }),

    // Slow DE
    makeMasterShip({
      id: 517,
      name: 'Shimushu Kai',
      type: 'DE',
      speed: 5,
      asw: 79,
      aswBase: 45,
      canOASW: true,
    }),
    makeMasterShip({
      id: 518,
      name: 'Kunashiri Kai',
      type: 'DE',
      speed: 5,
      asw: 78,
      aswBase: 44,
      canOASW: true,
    }),
    makeMasterShip({
      id: 525,
      name: 'Etorofu Kai',
      type: 'DE',
      speed: 5,
      asw: 80,
      aswBase: 46,
      canOASW: true,
    }),

    // CLs
    makeMasterShip({
      id: 141,
      name: 'Isuzu Kai Ni',
      type: 'CL',
      fp: 60,
      tp: 72,
      asw: 94,
      aswBase: 55,
      alwaysOASW: true,
      canOASW: true,
    }),
    makeMasterShip({
      id: 200,
      name: 'Abukuma Kai Ni',
      type: 'CL',
      fp: 56,
      tp: 94,
      asw: 82,
    }),
    makeMasterShip({
      id: 622,
      name: 'Yuubari Kai Ni Toku',
      type: 'CL',
      fp: 62,
      tp: 88,
      slotCount: 5,
      slots: [0, 0, 0, 0, 0],
      speed: 5, // Slow!
    }),
    makeMasterShip({
      id: 668,
      name: 'Yahagi Kai Ni B',
      type: 'CL',
      fp: 74,
      tp: 94,
      slotCount: 4,
      slots: [2, 2, 2, 2],
      speed: 10,
    }),

    // CLT
    makeMasterShip({
      id: 119,
      name: 'Kitakami Kai Ni',
      type: 'CLT',
      fp: 63,
      tp: 139,
      luck: 30,
    }),

    // CAs & CAVs
    makeMasterShip({
      id: 428,
      name: 'Maya Kai Ni',
      type: 'CA',
      fp: 77,
      tp: 76,
      aa: 106,
      slotCount: 4,
      slots: [3, 3, 3, 3],
    }),
    makeMasterShip({
      id: 194,
      name: 'Haguro Kai Ni',
      type: 'CA',
      fp: 84,
      tp: 84,
      aa: 74,
      slotCount: 4,
      slots: [3, 3, 3, 3],
    }),
    makeMasterShip({
      id: 427,
      name: 'Choukai Kai Ni',
      type: 'CA',
      fp: 85,
      tp: 86,
      aa: 76,
      slotCount: 4,
      slots: [3, 3, 3, 3],
    }),
    makeMasterShip({
      id: 503,
      name: 'Suzuya Kai Ni',
      type: 'CAV',
      fp: 82,
      tp: 82,
      slotCount: 4,
      slots: [3, 3, 7, 11],
    }),

    // CVLs
    makeMasterShip({
      id: 555,
      name: 'Zuihou Kai Ni',
      type: 'CVL',
      fp: 47,
      speed: 10,
      slots: [21, 18, 12, 6],
      slotCount: 4,
    }),
    makeMasterShip({
      id: 508,
      name: 'Suzuya Carrier Kai Ni',
      type: 'CVL',
      fp: 55,
      speed: 10,
      slots: [18, 15, 12, 8],
      slotCount: 4,
    }),
    makeMasterShip({
      id: 529,
      name: 'Taiyou Kai Ni',
      type: 'CVL',
      fp: 32,
      speed: 5, // Slow
      asw: 85,
      aswBase: 55,
      slots: [18, 12, 9, 3],
      slotCount: 4,
      canOASW: true,
    }),

    // CVs / CVBs
    makeMasterShip({
      id: 466,
      name: 'Shoukaku Kai Ni A',
      type: 'CVB',
      fp: 70,
      speed: 10,
      slots: [34, 21, 12, 9],
      slotCount: 4,
    }),
    makeMasterShip({
      id: 467,
      name: 'Zuikaku Kai Ni A',
      type: 'CVB',
      fp: 65,
      speed: 10,
      slots: [34, 24, 12, 6],
      slotCount: 4,
    }),
    makeMasterShip({
      id: 594,
      name: 'Akagi Kai Ni',
      type: 'CV',
      fp: 67,
      speed: 10,
      slots: [21, 21, 32, 12, 4],
      slotCount: 5,
    }),

    // FBB / BB / BBV
    makeMasterShip({
      id: 149,
      name: 'Kongou Kai Ni',
      type: 'FBB',
      fp: 98,
      hp: 82,
      hpMax: 94,
      ar: 94,
      range: 3,
      speed: 10,
      slotCount: 4,
      slots: [3, 3, 3, 3],
    }),
    makeMasterShip({
      id: 150,
      name: 'Hiei Kai Ni',
      type: 'FBB',
      fp: 98,
      hp: 83,
      hpMax: 95,
      ar: 96,
      range: 3,
      speed: 10,
      slotCount: 4,
      slots: [3, 3, 3, 3],
    }),
    makeMasterShip({
      id: 541,
      name: 'Nagato Kai Ni',
      type: 'BB',
      fp: 118,
      hp: 91,
      hpMax: 99,
      ar: 110,
      range: 3,
      speed: 5, // Slow
      slotCount: 4,
      slots: [3, 3, 6, 3],
    }),
    makeMasterShip({
      id: 553,
      name: 'Ise Kai Ni',
      type: 'BBV',
      fp: 88,
      hp: 80,
      hpMax: 92,
      ar: 95,
      range: 3,
      speed: 5,
      slotCount: 5,
      slots: [2, 2, 22, 22, 9],
    }),

    // AV / AS / SS / SSV
    makeMasterShip({
      id: 565,
      name: 'Nisshin A',
      type: 'AV',
      fp: 58,
      tp: 78,
      speed: 10,
      slotCount: 4,
      slots: [12, 12, 8, 8],
    }),
    makeMasterShip({
      id: 184,
      name: 'Taigei',
      type: 'AS',
      speed: 5,
      slotCount: 3,
      slots: [1, 1, 1],
    }),
    makeMasterShip({ id: 398, name: 'I-58 Kai', type: 'SSV', speed: 5, tp: 84 }),
    makeMasterShip({ id: 399, name: 'I-19 Kai', type: 'SSV', speed: 5, tp: 89 }),
    makeMasterShip({ id: 400, name: 'I-8 Kai', type: 'SSV', speed: 5, tp: 84 }),

    // Abyssal ship (must be excluded)
    makeMasterShip({
      id: 1501,
      name: 'Destroyer I-Class',
      type: 'DD',
      isAbyssal: true,
    }),
  ];

  return createMasterCatalog(ships, []);
}

function createFullArsenal(): PlayerArsenal {
  const masterIds = [
    144, 656, 330, 629, 195, 464, 468, 516, 470, // DDs
    517, 518, 525, // DEs
    141, 200, 622, 668, // CLs
    119, // CLT
    428, 194, 427, 503, // CAs / CAV
    555, 508, 529, // CVLs
    466, 467, 594, // CVBs / CV
    149, 150, 541, 553, // FBB / BB / BBV
    565, 184, // AV / AS
    398, 399, 400, // SSVs
  ];

  return {
    hqLevel: 120,
    ships: masterIds.map((mid, idx) =>
      makeOwnedShip(idx + 1, mid, {
        level: 95,
        hasExSlot: idx % 2 === 0,
      }),
    ),
    equipment: [],
    sourceFormat: 'kc3-profile',
    importedAt: '2026-01-01T00:00:00Z',
  };
}

describe('shipScorer', () => {
  const catalog = createTestCatalog();

  it('walks prevId chain so two remodels of the same ship share one baseShipRootId', () => {
    expect(getBaseShipRootId(46, catalog)).toBe(46);
    expect(getBaseShipRootId(244, catalog)).toBe(46);
    expect(getBaseShipRootId(144, catalog)).toBe(46);

    // Convertible remodel cycle protection returns canonical min ID
    expect(getBaseShipRootId(901, catalog)).toBe(901);
    expect(getBaseShipRootId(902, catalog)).toBe(901);

    // Unknown masterId returns itself
    expect(getBaseShipRootId(99999, catalog)).toBe(99999);
  });

  it('filters out excludedShipInstanceIds, unknown masterIds, and abyssal ships', () => {
    const arsenal: PlayerArsenal = {
      hqLevel: 100,
      ships: [
        makeOwnedShip(1, 144), // Valid Yuudachi K2
        makeOwnedShip(2, 195), // Excluded
        makeOwnedShip(3, 99999), // Unknown masterId
        makeOwnedShip(4, 1501), // Abyssal
        makeOwnedShip(5, 668), // Valid Yahagi K2B
      ],
      equipment: [],
      sourceFormat: 'kc3-profile',
      importedAt: '2026-01-01T00:00:00Z',
    };

    const available = filterAvailableShips(arsenal, catalog, {
      excludedShipInstanceIds: [2],
    });
    expect(available.map((s) => s.ownedShip.instanceId)).toEqual([1, 5]);
  });

  it('scores ships accurately across all tactical roles', () => {
    const nagato = catalog.shipsById.get(541)!;
    const yuudachi = catalog.shipsById.get(144)!;
    const akagi = catalog.shipsById.get(594)!;
    const zuihou = catalog.shipsById.get(555)!;
    const fletcher = catalog.shipsById.get(629)!;
    const akizuki = catalog.shipsById.get(330)!;
    const maya = catalog.shipsById.get(428)!;
    const haguro = catalog.shipsById.get(194)!;
    const kitakami = catalog.shipsById.get(119)!;
    const yukikaze = catalog.shipsById.get(656)!;
    const nisshin = catalog.shipsById.get(565)!;
    const kongou = catalog.shipsById.get(149)!;

    // Shelling: Nagato (BB, high FP/HP/range) > Yuudachi (DD)
    expect(
      scoreShipForRole(makeOwnedShip(1, nagato.id), nagato, 'shelling'),
    ).toBeGreaterThan(
      scoreShipForRole(makeOwnedShip(2, yuudachi.id), yuudachi, 'shelling'),
    );

    // Carrier: Akagi K2 (5-slot, 90 planes) > Zuihou K2 (4-slot, 57 planes)
    expect(
      scoreShipForRole(makeOwnedShip(1, akagi.id), akagi, 'carrier'),
    ).toBeGreaterThan(
      scoreShipForRole(makeOwnedShip(2, zuihou.id), zuihou, 'carrier'),
    );

    // OASW: Fletcher Mk.II (alwaysOASW + high ASW) > Yuudachi K2; higher level beats lower level
    expect(
      scoreShipForRole(makeOwnedShip(1, fletcher.id), fletcher, 'oasw'),
    ).toBeGreaterThan(
      scoreShipForRole(makeOwnedShip(2, yuudachi.id), yuudachi, 'oasw'),
    );
    expect(
      scoreShipForRole(makeOwnedShip(1, yuudachi.id, { level: 99 }), yuudachi, 'oasw'),
    ).toBeGreaterThan(
      scoreShipForRole(makeOwnedShip(2, yuudachi.id, { level: 10 }), yuudachi, 'oasw'),
    );

    // AACI: Akizuki-class > standard DD; Maya K2 > Haguro K2
    expect(
      scoreShipForRole(makeOwnedShip(1, akizuki.id), akizuki, 'aaci'),
    ).toBeGreaterThan(
      scoreShipForRole(makeOwnedShip(2, yuudachi.id), yuudachi, 'aaci'),
    );
    expect(
      scoreShipForRole(makeOwnedShip(1, maya.id), maya, 'aaci'),
    ).toBeGreaterThan(
      scoreShipForRole(makeOwnedShip(2, haguro.id), haguro, 'aaci'),
    );

    // Torpedo: Kitakami K2 (CLT, 139 TP) > Yuudachi K2
    expect(
      scoreShipForRole(makeOwnedShip(1, kitakami.id), kitakami, 'torpedo'),
    ).toBeGreaterThan(
      scoreShipForRole(makeOwnedShip(2, yuudachi.id), yuudachi, 'torpedo'),
    );

    // Night-CI: Yukikaze K2 (luck 60) > Yuudachi K2 (luck 20)
    expect(
      scoreShipForRole(makeOwnedShip(1, yukikaze.id, { luck: 60 }), yukikaze, 'night-ci'),
    ).toBeGreaterThan(
      scoreShipForRole(makeOwnedShip(2, yuudachi.id, { luck: 20 }), yuudachi, 'night-ci'),
    );

    // Transport: Nisshin A (4-slot AV) > 3-slot DD
    expect(
      scoreShipForRole(makeOwnedShip(1, nisshin.id), nisshin, 'transport'),
    ).toBeGreaterThan(
      scoreShipForRole(makeOwnedShip(2, yuudachi.id), yuudachi, 'transport'),
    );

    // Speed-boost: Fast ship with ex-slot > Slow ship without ex-slot
    expect(
      scoreShipForRole(makeOwnedShip(1, kongou.id, { hasExSlot: true }), kongou, 'speed-boost'),
    ).toBeGreaterThan(
      scoreShipForRole(makeOwnedShip(2, nagato.id, { hasExSlot: false }), nagato, 'speed-boost'),
    );
  });

  it('prevents duplicate remodels (same baseShipRootId) from being placed in the same fleet', () => {
    const arsenal: PlayerArsenal = {
      hqLevel: 100,
      ships: [
        makeOwnedShip(1, 144, { level: 99 }), // Yuudachi K2
        makeOwnedShip(2, 244, { level: 95 }), // Yuudachi Kai (same root 46!)
        makeOwnedShip(3, 46, { level: 80 }), // Yuudachi Base (same root 46!)
        makeOwnedShip(4, 195, { level: 90 }), // Ayanami K2 (different root)
      ],
      equipment: [],
      sourceFormat: 'kc3-profile',
      importedAt: '2026-01-01T00:00:00Z',
    };

    const available = filterAvailableShips(arsenal, catalog);
    const twoDdArchetype: FleetArchetype = {
      id: 'test-2dd',
      mapId: '1-1',
      label: '2DD',
      shipTypes: ['DD', 'DD'],
      source: 'curated',
    };

    const selection = selectShipsForArchetype(twoDdArchetype, available, catalog);
    expect(selection).not.toBeNull();
    const rootIds = selection!.selected.map((s) =>
      getBaseShipRootId(s.masterShip.id, catalog),
    );
    expect(new Set(rootIds).size).toBe(2);
    // Ayanami K2 (luck 40) ranks #1 for default DD night-ci role, Yuudachi K2 #2 (never Kai/Base)
    expect(selection!.selected.map((s) => s.ownedShip.instanceId)).toEqual([4, 1]);

    // Asking for 3 DDs must fail because only 2 unique base ships exist
    const threeDdArchetype: FleetArchetype = {
      id: 'test-3dd',
      mapId: '1-1',
      label: '3DD',
      shipTypes: ['DD', 'DD', 'DD'],
      source: 'curated',
    };
    expect(selectShipsForArchetype(threeDdArchetype, available, catalog)).toBeNull();
  });

  it('enforces requiresFast, maxFleetSize, CVB->CV matching, and returns reserves', () => {
    const arsenal: PlayerArsenal = {
      hqLevel: 120,
      ships: [
        makeOwnedShip(1, 622, { level: 99 }), // Yuubari K2T (Slow CL, 5-slot)
        makeOwnedShip(2, 668, { level: 95 }), // Yahagi K2B (Fast CL)
        makeOwnedShip(3, 200, { level: 90 }), // Abukuma K2 (Fast CL - reserve)
        makeOwnedShip(4, 466, { level: 99 }), // Shoukaku K2A (CVB -> matches CV)
        makeOwnedShip(5, 467, { level: 95 }), // Zuikaku K2A (CVB - reserve)
        makeOwnedShip(6, 144, { level: 95 }), // Yuudachi K2 (DD)
        makeOwnedShip(7, 195, { level: 92 }), // Ayanami K2 (DD - reserve)
      ],
      equipment: [],
      sourceFormat: 'kc3-profile',
      importedAt: '2026-01-01T00:00:00Z',
    };

    const available = filterAvailableShips(arsenal, catalog);
    const fastArchetype: FleetArchetype = {
      id: 'test-fast',
      mapId: '2-5',
      label: 'Fast 1CV 1CL 1DD',
      shipTypes: ['CV', 'CL', 'DD'],
      requiresFast: true,
      source: 'curated',
    };

    // maxFleetSize rejection
    expect(
      selectShipsForArchetype(fastArchetype, available, catalog, { maxFleetSize: 2 }),
    ).toBeNull();

    const selection = selectShipsForArchetype(fastArchetype, available, catalog);
    expect(selection).not.toBeNull();

    // Must pick Fast CL (Yahagi, id 668), NOT Slow CL (Yuubari, id 622)
    expect(selection!.selected[1].masterShip.id).toBe(668);
    // CVB Shoukaku K2A satisfies CV slot
    expect(selection!.selected[0].masterShip.id).toBe(466);
    // Reserves must contain eligible unused Fast ships (Abukuma, Zuikaku, Yuudachi), never Slow Yuubari
    const reserveMasterIds = selection!.reserves.map((r) => r.masterShip.id);
    expect(reserveMasterIds).toContain(200);
    expect(reserveMasterIds).toContain(467);
    expect(reserveMasterIds).toContain(144);
    expect(reserveMasterIds).not.toContain(622);
  });
});

describe('archetypes (curated, dynamic, and hybrid)', () => {
  const catalog = createTestCatalog();

  it('provides at least 1 curated archetype for all 36 maps across Worlds 1-7', () => {
    const allMapIds = Object.keys(ALL_MAP_ROUTING) as MapId[];
    expect(allMapIds).toHaveLength(36);

    for (const mapId of allMapIds) {
      const list = CURATED_ARCHETYPES[mapId];
      expect(list, `Missing curated archetypes for ${mapId}`).toBeDefined();
      expect(list!.length, `Empty curated archetypes for ${mapId}`).toBeGreaterThanOrEqual(1);
    }
  });

  it('returns curated meta archetypes for a full roster (including phase filtering)', () => {
    const fullArsenal = createFullArsenal();

    const candidates25 = generateCandidateArchetypes('2-5', fullArsenal, catalog);
    expect(candidates25.length).toBeGreaterThanOrEqual(2);
    expect(candidates25.some((a) => a.source === 'curated')).toBe(true);
    expect(candidates25.some((a) => a.id === '2-5-1cl-5dd')).toBe(true);

    const candidates32 = generateCandidateArchetypes('3-2', fullArsenal, catalog);
    expect(candidates32.some((a) => a.requiresFastPlus)).toBe(true);
    expect(candidates32.some((a) => a.minSurfaceRadars === 1)).toBe(true);

    const candidates72P1 = generateCandidateArchetypes('7-2', fullArsenal, catalog, {
      phase: 1,
    });
    expect(candidates72P1.every((a) => a.phase === undefined || a.phase === 1)).toBe(true);
    expect(candidates72P1.some((a) => a.id.startsWith('7-2-p1-'))).toBe(true);

    const candidates72P2 = generateCandidateArchetypes('7-2', fullArsenal, catalog, {
      phase: 2,
    });
    expect(candidates72P2.some((a) => a.id.startsWith('7-2-p2-'))).toBe(true);
  });

  it('triggers dynamic fallback when a restricted roster cannot fill curated archetypes', () => {
    // Restricted roster: 2 CA + 2 CL + 2 DD (no CVL, no FBB, no CV, fewer than 4 DDs)
    // On 1-3, curated archetypes are 2CVL+4DD and 1CL+5DD — neither is playable!
    // On 4-1, curated archetypes are 2CVL+1CL+3DD and 1FBB+1CV+2CA+2DD — neither is playable!
    const restrictedArsenal: PlayerArsenal = {
      hqLevel: 100,
      ships: [
        makeOwnedShip(1, 428), // Maya K2 (CA)
        makeOwnedShip(2, 194), // Haguro K2 (CA)
        makeOwnedShip(3, 668), // Yahagi K2B (CL)
        makeOwnedShip(4, 200), // Abukuma K2 (CL)
        makeOwnedShip(5, 144), // Yuudachi K2 (DD)
        makeOwnedShip(6, 195), // Ayanami K2 (DD)
      ],
      equipment: [],
      sourceFormat: 'fleet-analysis',
      importedAt: '2026-01-01T00:00:00Z',
    };

    const candidates41 = generateCandidateArchetypes('4-1', restrictedArsenal, catalog);
    expect(candidates41.length).toBeGreaterThan(0);
    expect(candidates41.every((a) => a.source === 'dynamic')).toBe(true);

    // Every returned dynamic archetype must be fillable and actually reach the 4-1 boss
    const available = filterAvailableShips(restrictedArsenal, catalog);
    for (const archetype of candidates41) {
      const sel = selectShipsForArchetype(archetype, available, catalog);
      expect(sel).not.toBeNull();

      const evalResult = evaluateMapRoute('4-1', {
        ships: sel!.selected.map((s, idx) => ({
          masterId: s.masterShip.id,
          shipType: s.masterShip.type,
          speed: s.masterShip.speed as 5 | 10 | 15 | 20,
          isFlagship: idx === 0,
        })),
        losByCn: { 1: 100, 2: 100, 3: 100, 4: 100 },
      });
      expect(evalResult.bossReachProbability).toBeGreaterThanOrEqual(0.8);
    }
  });

  it('generateDynamicArchetypes filters out off-routing compositions via evaluateMapRoute', () => {
    // On 1-5, only <= 4 ships with no BB/CV/CA/SS reach boss; 6-ship fleets off-route.
    const types = new Map<string, number>([
      ['CVL', 2],
      ['CL', 2],
      ['DD', 6],
      ['BB', 2],
    ]);

    const dynamic15 = generateDynamicArchetypes('1-5', types);
    expect(dynamic15.length).toBeGreaterThan(0);
    for (const archetype of dynamic15) {
      expect(archetype.source).toBe('dynamic');
      expect(archetype.shipTypes.length).toBeLessThanOrEqual(4);
      expect(archetype.shipTypes).not.toContain('BB');
    }
  });

  it('generateDynamicArchetypes infers losRequirement from the primary boss route and probes Fast+/Radar', () => {
    const types25 = new Map<string, number>([
      ['CL', 1],
      ['DD', 5],
    ]);
    const dynamic25 = generateDynamicArchetypes('2-5', types25);
    expect(dynamic25.length).toBeGreaterThan(0);
    expect(dynamic25[0]?.losRequirement).toEqual({ cn: 1, minLos: 49 });

    const types52 = new Map<string, number>([
      ['CV', 2],
      ['CA', 2],
      ['DD', 2],
    ]);
    const dynamic52 = generateDynamicArchetypes('5-2', types52);
    expect(dynamic52.length).toBeGreaterThan(0);
    expect(dynamic52[0]?.losRequirement).toEqual({ cn: 2, minLos: 70 });

    const types55 = new Map<string, number>([
      ['FBB', 3],
      ['CV', 2],
      ['DD', 1],
    ]);
    const dynamic55 = generateDynamicArchetypes('5-5', types55);
    expect(dynamic55.length).toBeGreaterThan(0);
    expect(dynamic55.some((a) => a.requiresFastPlus)).toBe(true);
  });

  it('encodes authentic Phase 2 LoS, speed, and flagship constraints in CURATED_ARCHETYPES', () => {
    expect(CURATED_ARCHETYPES['1-2']?.every((a) => a.requiresFast)).toBe(true);
    expect(CURATED_ARCHETYPES['3-5']?.find((a) => a.id === '3-5-north-heavy')?.losRequirement).toEqual({
      cn: 4,
      minLos: 40,
    });
    expect(CURATED_ARCHETYPES['3-5']?.find((a) => a.id === '3-5-south-1cl-5dd')?.losRequirement).toEqual({
      cn: 4,
      minLos: 28,
    });
    expect(CURATED_ARCHETYPES['4-5']?.every((a) => a.losRequirement?.cn === 2 && a.losRequirement.minLos === 70)).toBe(true);
    expect(CURATED_ARCHETYPES['5-3']?.every((a) => a.losRequirement === undefined && a.requiresFast)).toBe(true);
    expect(CURATED_ARCHETYPES['5-5']?.find((a) => a.id === '5-5-north-heavy')?.losRequirement).toEqual({
      cn: 2,
      minLos: 80,
    });
    expect(CURATED_ARCHETYPES['6-1']?.find((a) => a.id === '6-1-as-4ss-1cl')?.losRequirement).toEqual({
      cn: 4,
      minLos: 25,
    });
    expect(CURATED_ARCHETYPES['6-2']?.find((a) => a.id === '6-2-1bb-1cv-1ca-1cl-2dd')?.losRequirement?.minLos).toBe(50);
    expect(CURATED_ARCHETYPES['6-2']?.find((a) => a.id === '6-2-2bb-1ca-1cl-2dd')?.losRequirement?.minLos).toBe(40);
    expect(CURATED_ARCHETYPES['6-2']?.find((a) => a.id === '6-2-1cl-5dd')?.losRequirement?.minLos).toBe(32);
    expect(CURATED_ARCHETYPES['6-2']?.find((a) => a.id === '6-2-1av-1bb-1cv-1cav-2dd')?.losRequirement).toEqual({
      cn: 3,
      minLos: 50,
    });
    expect(CURATED_ARCHETYPES['6-2']?.find((a) => a.id === '6-2-1bb-1cv-1cav-1clt-2dd')?.losRequirement).toEqual({
      cn: 3,
      minLos: 50,
    });
    expect(CURATED_ARCHETYPES['6-4']?.[0]?.shipTypes).toEqual(['CL', 'FBB', 'CAV', 'DD', 'DD', 'DD']);
    expect(CURATED_ARCHETYPES['6-4']?.[0]?.requiresFast).toBe(true);
    expect(CURATED_ARCHETYPES['6-5']?.find((a) => a.id === '6-5-north-heavy')?.losRequirement).toEqual({
      cn: 3,
      minLos: 50,
    });
    expect(CURATED_ARCHETYPES['6-5']?.find((a) => a.id === '6-5-south-surface')?.losRequirement).toEqual({
      cn: 3,
      minLos: 35,
    });
    expect(
      CURATED_ARCHETYPES['7-5']
        ?.filter((a) => a.phase === 3)
        .every((a) => a.losRequirement?.cn === 4 && a.losRequirement.minLos === 63),
    ).toBe(true);
  });

  it('verifies every curated archetype reaches its map boss with high probability', () => {
    for (const [mapIdStr, list] of Object.entries(CURATED_ARCHETYPES)) {
      const mapId = mapIdStr as MapId;
      for (const arch of list ?? []) {
        const speed = arch.requiresFastPlus ? 15 : arch.requiresFast ? 10 : 10;
        const evalRes = evaluateMapRoute(mapId, {
          ships: arch.shipTypes.map((shipType, idx) => ({
            masterId: idx + 1,
            shipType,
            speed: ['BB', 'BBV', 'DE', 'SS', 'SSV', 'AS'].includes(shipType) ? 5 : speed,
            isFlagship: idx === 0,
            hasRadar: (arch.minSurfaceRadars ?? 0) > 0 && idx === 0,
            hasSurfaceRadar: (arch.minSurfaceRadars ?? 0) > 0 && idx === 0,
          })),
          losByCn: {
            1: arch.losRequirement?.cn === 1 ? arch.losRequirement.minLos : 100,
            2: arch.losRequirement?.cn === 2 ? arch.losRequirement.minLos : 100,
            3: arch.losRequirement?.cn === 3 ? arch.losRequirement.minLos : 100,
            4: arch.losRequirement?.cn === 4 ? arch.losRequirement.minLos : 100,
          },
          phase: arch.phase,
        });
        const minExpected =
          arch.id === '3-5-south-1av-1cl-4dd' ? 0.75 : mapId === '1-1' ? 0.5 : 0.8;
        expect(
          evalRes.bossReachProbability,
          `Curated archetype ${arch.id} on ${mapId} bossReachProbability`,
        ).toBeGreaterThanOrEqual(minExpected);
      }
    }
  });

  it('broadens beyond curated archetypes using dynamic exploration up to targetCount', () => {
    const fullArsenal = createFullArsenal();
    const curatedCount = (CURATED_ARCHETYPES['4-1'] ?? []).length;
    const targetCount = curatedCount + 4;
    const broadened = generateCandidateArchetypes(
      '4-1',
      fullArsenal,
      catalog,
      undefined,
      targetCount,
    );

    expect(broadened.length).toBeGreaterThan(curatedCount);
    expect(broadened.length).toBeLessThanOrEqual(targetCount);
    expect(broadened.some((a) => a.source === 'curated')).toBe(true);
    expect(broadened.some((a) => a.source === 'dynamic')).toBe(true);
  });
});

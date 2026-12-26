import { describe, expect, it } from 'vitest';
import { createMasterCatalog } from '../../data/masterData';
import type { MasterDataCatalog, MasterEquipment, MasterShip } from '../../data/masterData';
import type { OwnedEquipment, OwnedShip } from '../../types/domain';
import {
  assertNoDuplicateSortieAssets,
  buildSupportFleets,
  calculateLbasSquadronFighterPower,
  collectFleetUsedAssets,
  getEquipmentCombatRadius,
  getLbasSlotSize,
  getLbasSquadronRadius,
  isLbasMap,
  LBAS_AIRCRAFT_RADIUS,
  LBAS_MAP_CONFIGS,
  planLbas,
} from './lbasAndSupport';
import type { EquippedShipPlan } from './types';

async function readJsonRelative<T>(relativePath: string): Promise<T> {
  const fsModuleId = 'node:fs/promises';
  const fs = (await import(/* @vite-ignore */ fsModuleId)) as {
    readFile: (path: URL, encoding: 'utf8') => Promise<string>;
  };
  const fileUrl = new URL(relativePath, import.meta.url);
  return JSON.parse(await fs.readFile(fileUrl, 'utf8')) as T;
}

async function loadMasterCatalog(): Promise<{
  catalog: MasterDataCatalog;
  rawEquipment: MasterEquipment[];
}> {
  const [ships, equipment] = await Promise.all([
    readJsonRelative<MasterShip[]>('../../../public/vendor/master-ships.json'),
    readJsonRelative<MasterEquipment[]>('../../../public/vendor/master-equipment.json'),
  ]);

  return {
    catalog: createMasterCatalog(ships, equipment),
    rawEquipment: equipment,
  };
}

function makeOwnedEq(
  instanceId: number,
  masterId: number,
  stars = 0,
  ace = 7,
): OwnedEquipment {
  return {
    instanceId,
    masterId,
    stars,
    ace,
    locked: true,
  };
}

function makeOwnedShip(
  instanceId: number,
  masterId: number,
  level = 95,
  morale = 49,
): OwnedShip {
  return {
    instanceId,
    masterId,
    level,
    luck: 20,
    hpMod: 0,
    aswMod: 0,
    hasExSlot: false,
    slotInstanceIds: [-1, -1, -1, -1],
    morale,
  };
}

describe('lbasAndSupport', () => {
  it('verifies every LBAS_AIRCRAFT_RADIUS ID exists in public/vendor/master-equipment.json', async () => {
    const { catalog } = await loadMasterCatalog();
    const entries = Object.entries(LBAS_AIRCRAFT_RADIUS);
    expect(entries.length).toBeGreaterThan(40);

    for (const [idStr, radius] of entries) {
      const id = Number(idStr);
      const eq = catalog.equipmentById.get(id);
      expect(eq, `Missing master equipment ID ${id}`).toBeDefined();
      expect(radius).toBeGreaterThan(0);
      if (eq) {
        expect(getEquipmentCombatRadius(eq)).toBe(radius);
      }
    }
  });

  it('recognizes LBAS maps and returns null for non-LBAS maps like 2-5 and 7-5', async () => {
    const { catalog } = await loadMasterCatalog();

    expect(isLbasMap('2-5')).toBe(false);
    expect(isLbasMap('6-4')).toBe(true);
    expect(isLbasMap('6-5')).toBe(true);
    expect(isLbasMap('7-4')).toBe(true);
    expect(isLbasMap('7-5')).toBe(false);
    expect(LBAS_MAP_CONFIGS['7-5']).toBeUndefined();
    expect(LBAS_MAP_CONFIGS['6-5']?.bases).toBe(2);
    expect(LBAS_MAP_CONFIGS['6-4']?.nodeDistances).toEqual({
      A: 1, B: 1, C: 3, D: 2, E: 2, F: 4, G: 3, H: 7, I: 6, J: 6, K: 7, L: 7, M: 8, N: 5,
    });
    expect(LBAS_MAP_CONFIGS['6-5']?.nodeDistances).toEqual({
      A: 1, B: 1, C: 2, D: 3, E: 3, F: 2, G: 4, H: 4, I: 3, J: 4, K: 5, L: 5, M: 5,
    });
    expect(LBAS_MAP_CONFIGS['7-4']?.nodeDistances).toEqual({
      B: 7, C: 7, D: 6, E: 5, G: 4, H: 4, J: 3, K: 3, L: 3, M: 2, P: 2,
    });

    const ownedEquipment: OwnedEquipment[] = [
      makeOwnedEq(101, 169, 0, 7),
      makeOwnedEq(102, 169, 0, 7),
      makeOwnedEq(103, 187, 0, 7),
      makeOwnedEq(104, 187, 0, 7),
    ];

    expect(
      planLbas({
        mapId: '2-5',
        routeNodes: ['B', 'E', 'I', 'O'],
        ownedEquipment,
        usedEquipmentIds: [],
        catalog,
      }),
    ).toBeNull();
    expect(
      planLbas({
        mapId: '7-5',
        routeNodes: ['A', 'B', 'C', 'M', 'R', 'T'],
        ownedEquipment,
        usedEquipmentIds: [],
        catalog,
      }),
    ).toBeNull();
  });

  it('plans 6-5 with 2 bases targeting M, respects distance 5, excludes used IDs, and emits SimLBASInput[]', async () => {
    const { catalog } = await loadMasterCatalog();

    const ownedEquipment: OwnedEquipment[] = [
      // Used by main fleet (must be strictly excluded)
      makeOwnedEq(1, 22, 0, 7),   // Reppuu
      makeOwnedEq(2, 187, 0, 7),  // Ginga
      // Available fighters reaching distance 5+
      makeOwnedEq(10, 225, 0, 7), // Hayabusa II 64th (radius 7)
      makeOwnedEq(11, 223, 0, 7), // Hayabusa III A 54th (radius 7)
      makeOwnedEq(12, 175, 0, 7), // Raiden (radius 2 - too short without recon)
      // Available land bombers reaching distance 5+
      makeOwnedEq(20, 187, 0, 7), // Ginga (radius 9)
      makeOwnedEq(21, 388, 0, 7), // Ginga Egusa (radius 9)
      makeOwnedEq(22, 403, 0, 7), // Hiryuu (radius 8)
      makeOwnedEq(23, 180, 0, 7), // Model 22A (radius 10)
      makeOwnedEq(24, 170, 0, 7), // Nonaka (radius 9)
      makeOwnedEq(25, 169, 0, 7), // Type 1 LBA (radius 9)
      makeOwnedEq(26, 168, 0, 7), // Type 96 LBA (radius 8)
    ];

    const plan = planLbas({
      mapId: '6-5',
      routeNodes: ['A', 'C', 'D', 'G', 'M'],
      ownedEquipment,
      usedEquipmentIds: new Set([1, 2]),
      catalog,
      enemyAirByNode: { M: 210 },
    });

    expect(plan).not.toBeNull();
    if (!plan) return;

    expect(plan.mapId).toBe('6-5');
    expect(plan.squadrons).toHaveLength(2);
    expect(plan.lbas).toHaveLength(2);
    expect(plan.nodeAssignments).toEqual({ M: [1, 1, 2, 2] });

    const seenEqIds = new Set<number>();
    for (const sq of plan.squadrons) {
      expect(sq.mode).toBe('sortie');
      expect(sq.targetNodes).toEqual(['M']);
      expect(sq.radius).toBeGreaterThanOrEqual(5);
      expect(sq.fighterPower).toBeGreaterThan(0);
      expect(sq.equipment).toHaveLength(4);
      expect(sq.slots).toEqual([18, 18, 18, 18]);

      // 1 fighter + 3 bombers when enemyAir >= 120
      const fighterCount = sq.equipment.filter((eq) => {
        const m = catalog.equipmentById.get(eq.masterId)!;
        return m.type === 48 || m.type === 6;
      }).length;
      expect(fighterCount).toBe(1);

      for (const eq of sq.equipment) {
        expect(eq.instanceId).not.toBe(1);
        expect(eq.instanceId).not.toBe(2);
        expect(seenEqIds.has(eq.instanceId)).toBe(false);
        seenEqIds.add(eq.instanceId);
      }
    }

    expect(plan.usedEquipmentIds).toHaveLength(8);
    expect(plan.lbas[0]?.equips).toHaveLength(4);
    expect(plan.lbas[0]?.slots).toEqual([18, 18, 18, 18]);
    expect(plan.lbas[0]?.equips[0]).toEqual({
      masterId: plan.squadrons[0]!.equipment[0]!.masterId,
      improve: 0,
      proficiency: 7,
    });
  });

  it('extends short-radius interceptor (Hien=3) with Type 2 Flying Boat (20) to radius 6 and reaches distance 5', async () => {
    const { catalog } = await loadMasterCatalog();

    const hien = catalog.equipmentById.get(176)!; // Hien, radius 3
    const flyingBoat = catalog.equipmentById.get(138)!; // Type 2 Flying Boat, radius 20
    const landRecon = catalog.equipmentById.get(311)!; // Type 2 Land Recon, radius 8
    const suisei = catalog.equipmentById.get(24)!; // Suisei, radius 4

    expect(getLbasSquadronRadius([hien, flyingBoat])).toBe(6);
    expect(getLbasSquadronRadius([suisei, landRecon])).toBe(6);

    const ownedEquipment: OwnedEquipment[] = [
      makeOwnedEq(301, 176, 0, 7), // Hien (radius 3)
      makeOwnedEq(302, 138, 0, 7), // Type 2 Flying Boat (radius 20)
      makeOwnedEq(303, 187, 0, 7), // Ginga (radius 9)
      makeOwnedEq(304, 169, 0, 7), // Type 1 LBA (radius 9)
    ];

    const plan = planLbas({
      mapId: '6-4',
      routeNodes: ['A', 'D', 'F', 'N'],
      ownedEquipment,
      usedEquipmentIds: [],
      catalog,
      enemyAirByNode: { N: 150 },
    });

    expect(plan).not.toBeNull();
    if (!plan) return;

    expect(plan.squadrons).toHaveLength(1);
    const sq = plan.squadrons[0]!;
    expect(sq.radius).toBe(6);
    expect(sq.equipment.map((e) => e.masterId)).toContain(176);
    expect(sq.equipment.map((e) => e.masterId)).toContain(138);
    expect(sq.slots).toEqual([4, 18, 18, 18]);
    expect(plan.nodeAssignments).toEqual({ N: [1, 1] });
  });

  it('applies exact LBAS slot sizes, Interceptor aa + 1.5*ev, and Land Scout 1.15 vs 1.18 multipliers', async () => {
    const { catalog } = await loadMasterCatalog();

    const hien = catalog.equipmentById.get(176)!; // type 48, aa=8, ev=3
    const landRecon8 = catalog.equipmentById.get(311)!; // type 49, aa=3, los=8
    const landRecon9 = catalog.equipmentById.get(312)!; // type 49, aa=3, los=9
    const shinzan = catalog.equipmentById.get(395)!; // type 53, aa=1

    expect(getLbasSlotSize(hien)).toBe(18);
    expect(getLbasSlotSize(landRecon8)).toBe(4);
    expect(getLbasSlotSize(shinzan)).toBe(9);

    // Interceptor alone: base = 8 + 3*1.5 = 12.5, floor(12.5 * sqrt(18) + 25) = floor(78.033) = 78
    const hienOwned = makeOwnedEq(401, 176, 0, 7);
    expect(
      calculateLbasSquadronFighterPower([{ master: hien, owned: hienOwned, slots: 18 }]),
    ).toBe(78);

    // Interceptor + Type 2 Land Recon (los=8 -> 1.15x):
    // recon slot AP = floor(3 * sqrt(4) + 8) = 14 -> sum = 92 -> floor(92 * 1.15) = 105
    const recon8Owned = makeOwnedEq(402, 311, 0, 7);
    expect(
      calculateLbasSquadronFighterPower([
        { master: hien, owned: hienOwned, slots: 18 },
        { master: landRecon8, owned: recon8Owned, slots: 4 },
      ]),
    ).toBe(105);

    // Interceptor + Type 2 Land Recon Skilled (los=9 -> 1.18x):
    // sum = 92 -> floor(92 * 1.18) = 108
    const recon9Owned = makeOwnedEq(403, 312, 0, 7);
    expect(
      calculateLbasSquadronFighterPower([
        { master: hien, owned: hienOwned, slots: 18 },
        { master: landRecon9, owned: recon9Owned, slots: 4 },
      ]),
    ).toBe(108);

    // Heavy bomber (type 53): 0.5 * sqrt(stars), slots=9, ace=7 (+8)
    // base = 1 + 0.5*sqrt(4) = 2, floor(2 * sqrt(9) + 8) = 14
    const shinzanOwned = makeOwnedEq(404, 395, 4, 7);
    expect(
      calculateLbasSquadronFighterPower([{ master: shinzan, owned: shinzanOwned, slots: 9 }]),
    ).toBe(14);
  });

  it('builds shelling support fleets with 2 DD + valid shelling core, never 2+ CVs, and zero shared assets', async () => {
    const { catalog } = await loadMasterCatalog();

    // Main fleet: Abukuma K2 (200), Yuudachi K2 (144)
    const mainShip1 = makeOwnedShip(1, 200, 95);
    const mainShip2 = makeOwnedShip(2, 144, 98);
    const mainGun = makeOwnedEq(1001, 2, 6, 0);
    const mainPlan: EquippedShipPlan[] = [
      {
        ownedShip: mainShip1,
        masterShip: catalog.shipsById.get(200)!,
        role: 'torpedo',
        slots: [mainGun, null, null],
        exSlot: null,
        fighterPower: 0,
        displayedAsw: 80,
        canOasw: true,
        aaciTypes: [],
        effectiveSpeed: 10,
      },
      {
        ownedShip: mainShip2,
        masterShip: catalog.shipsById.get(144)!,
        role: 'night-ci',
        slots: [null, null, null],
        exSlot: null,
        fighterPower: 0,
        displayedAsw: 70,
        canOasw: false,
        aaciTypes: [],
        effectiveSpeed: 10,
      },
    ];

    const mainUsed = collectFleetUsedAssets(mainPlan, catalog);

    // Reserves:
    // Note: include an extra Yuudachi base form (id 45, prevId chain root of 144) to test baseShipRootId filtering!
    const ownedShips: OwnedShip[] = [
      mainShip1,
      mainShip2,
      makeOwnedShip(3, 45, 90),  // Yuudachi base (same root as mainShip2!)
      // 4 unique DDs for Boss + Node support
      makeOwnedShip(10, 145, 95), // Shigure K2
      makeOwnedShip(11, 195, 95), // Ayanami K2
      makeOwnedShip(12, 426, 92), // Fubuki K2
      makeOwnedShip(13, 229, 92), // Shimakaze Kai
      // 5 BBs/FBBs
      makeOwnedShip(20, 541, 98), // Nagato K2
      makeOwnedShip(21, 276, 90), // Mutsu Kai
      makeOwnedShip(22, 149, 96), // Kongou K2
      makeOwnedShip(23, 150, 95), // Hiei K2
      makeOwnedShip(24, 151, 95), // Haruna K2
      // 3 CVs (builder must pick at most 1 CV per support fleet!)
      makeOwnedShip(30, 277, 94), // Akagi Kai
      makeOwnedShip(31, 278, 94), // Kaga Kai
      makeOwnedShip(32, 461, 95), // Shoukaku K2
      // 4 CAs
      makeOwnedShip(40, 319, 94), // Myoukou K2
      makeOwnedShip(41, 428, 94), // Maya K2
      makeOwnedShip(42, 188, 93), // Tone K2
      makeOwnedShip(43, 189, 93), // Chikuma K2
    ];

    const ownedEquipment: OwnedEquipment[] = [mainGun];
    let eqId = 2000;
    const addBatch = (masterId: number, count: number, stars = 4) => {
      for (let i = 0; i < count; i++) {
        ownedEquipment.push(makeOwnedEq(eqId++, masterId, stars, 0));
      }
    };
    addBatch(9, 16, 4);   // 46cm Triple Gun (type 3)
    addBatch(50, 12, 6);  // 20.3cm No.3 (type 2)
    addBatch(122, 10, 4); // 10cm HA+AAFD (type 1)
    addBatch(100, 6, 0);  // Suisei Egusa (type 7)
    addBatch(29, 8, 0);   // Type 33 Surface Radar (type 12)
    addBatch(31, 8, 0);   // Type 32 Surface Radar (type 13)

    const supportPlans = buildSupportFleets({
      mapId: '5-5',
      ownedShips,
      ownedEquipment,
      usedShipInstanceIds: mainUsed.usedShipInstanceIds,
      usedBaseRootIds: mainUsed.usedBaseRootIds,
      usedEquipmentIds: mainUsed.usedEquipmentIds,
      catalog,
      includeBoss: true,
      includeNode: true,
      morale: 85,
    });

    expect(supportPlans.fleetSupportB).toBeDefined();
    expect(supportPlans.fleetSupportN).toBeDefined();

    const boss = supportPlans.fleetSupportB!;
    const node = supportPlans.fleetSupportN!;

    expect(boss.ships).toHaveLength(6);
    expect(node.ships).toHaveLength(6);

    for (const fleetPlan of [boss, node]) {
      const ddCount = fleetPlan.ships.filter((s) => s.masterShip.type === 'DD').length;
      const cvCount = fleetPlan.ships.filter((s) =>
        ['CV', 'CVB', 'CVL'].includes(s.masterShip.type),
      ).length;
      const bbCount = fleetPlan.ships.filter((s) =>
        ['BB', 'FBB', 'BBV'].includes(s.masterShip.type),
      ).length;
      const caCount = fleetPlan.ships.filter((s) =>
        ['CA', 'CAV'].includes(s.masterShip.type),
      ).length;

      expect(ddCount).toBe(2);
      expect(cvCount).toBeLessThanOrEqual(1);
      expect(bbCount >= 2 || bbCount + caCount >= 4).toBe(true);

      // Verify DDs never equip large radars (type 13)
      for (const s of fleetPlan.ships) {
        if (s.masterShip.type === 'DD') {
          for (const eq of s.equipment) {
            const master = catalog.equipmentById.get(eq.masterId)!;
            expect([1, 12]).toContain(master.type);
          }
        }
        expect(s.ownedShip.instanceId).not.toBe(3); // Yuudachi base excluded by rootId
      }

      expect(fleetPlan.fleet.ships).toHaveLength(6);
      expect(fleetPlan.fleet.ships[0]?.morale).toBe(85);
    }

    // Should pass strict uniqueness assertion across main + boss + node
    expect(() =>
      assertNoDuplicateSortieAssets({ ships: mainPlan, supportPlans }, catalog),
    ).not.toThrow();
  });

  it('omits invalid shelling support fleets (e.g. 1 BB + 2 CA or < 2 DD) with explanatory notes', async () => {
    const { catalog } = await loadMasterCatalog();

    const ownedShips: OwnedShip[] = [
      makeOwnedShip(10, 145, 95), // Shigure K2 (DD)
      makeOwnedShip(11, 195, 95), // Ayanami K2 (DD)
      makeOwnedShip(20, 149, 96), // Kongou K2 (FBB)
      makeOwnedShip(40, 319, 94), // Myoukou K2 (CA)
      makeOwnedShip(41, 428, 94), // Maya K2 (CA)
      makeOwnedShip(30, 277, 94), // Akagi Kai (CV) - cannot substitute for BB/CA requirement
    ];

    const plans = buildSupportFleets({
      mapId: '5-3',
      ownedShips,
      ownedEquipment: [],
      usedShipInstanceIds: [],
      usedBaseRootIds: [],
      usedEquipmentIds: [],
      catalog,
      includeBoss: true,
    });

    expect(plans.fleetSupportB).toBeUndefined();
    expect(plans.notes.some((n) => n.toLowerCase().includes('shelling support'))).toBe(true);
  });

  it('assertNoDuplicateSortieAssets throws on duplicate ship, baseShipRootId, or equipment', async () => {
    const { catalog } = await loadMasterCatalog();

    const shipMain = makeOwnedShip(1, 144, 98); // Yuudachi K2
    const shipRemodel = makeOwnedShip(2, 45, 80); // Yuudachi base (same rootId!)
    const shipBB1 = makeOwnedShip(20, 541, 98);
    const shipBB2 = makeOwnedShip(21, 276, 90);
    const shipDD1 = makeOwnedShip(10, 145, 95);
    const shipDD2 = makeOwnedShip(11, 195, 95);

    const eq1 = makeOwnedEq(100, 187, 0, 7);
    const eq2 = makeOwnedEq(101, 2, 6, 0);

    const mainPlan: EquippedShipPlan[] = [
      {
        ownedShip: shipMain,
        masterShip: catalog.shipsById.get(144)!,
        role: 'night-ci',
        slots: [eq2, null, null],
        exSlot: null,
        fighterPower: 0,
        displayedAsw: 70,
        canOasw: false,
        aaciTypes: [],
        effectiveSpeed: 10,
      },
    ];

    // 1. Duplicate equipment across main fleet & LBAS
    expect(() =>
      assertNoDuplicateSortieAssets(
        {
          ships: mainPlan,
          lbasPlan: {
            mapId: '6-5',
            squadrons: [
              {
                baseIndex: 1,
                equipment: [eq2],
                slots: [18],
                fighterPower: 10,
                radius: 5,
                targetNodes: ['M'],
                mode: 'sortie',
              },
            ],
            lbas: [],
            nodeAssignments: { M: [1, 1] },
            usedEquipmentIds: [eq2.instanceId],
            notes: [],
          },
        },
        catalog,
      ),
    ).toThrow(/Duplicate equipment instanceId 101/);

    // 2. Duplicate baseShipRootId across main fleet & boss support
    expect(() =>
      assertNoDuplicateSortieAssets(
        {
          ships: mainPlan,
          supportPlans: {
            fleetSupportB: {
              kind: 'boss',
              ships: [
                { ownedShip: shipRemodel, masterShip: catalog.shipsById.get(45)!, equipment: [] },
                { ownedShip: shipDD1, masterShip: catalog.shipsById.get(145)!, equipment: [] },
                { ownedShip: shipBB1, masterShip: catalog.shipsById.get(541)!, equipment: [] },
                { ownedShip: shipBB2, masterShip: catalog.shipsById.get(276)!, equipment: [] },
              ],
              fleet: { ships: [] },
              notes: [],
            },
            usedShipInstanceIds: [2, 10, 20, 21],
            usedEquipmentIds: [],
            notes: [],
          },
        },
        catalog,
      ),
    ).toThrow(/Duplicate baseShipRootId/);

    // 3. Duplicate ship instanceId across boss & node support
    expect(() =>
      assertNoDuplicateSortieAssets(
        {
          ships: mainPlan,
          supportPlans: {
            fleetSupportB: {
              kind: 'boss',
              ships: [
                { ownedShip: shipDD1, masterShip: catalog.shipsById.get(145)!, equipment: [eq1] },
                { ownedShip: shipDD2, masterShip: catalog.shipsById.get(195)!, equipment: [] },
                { ownedShip: shipBB1, masterShip: catalog.shipsById.get(541)!, equipment: [] },
                { ownedShip: shipBB2, masterShip: catalog.shipsById.get(276)!, equipment: [] },
              ],
              fleet: { ships: [] },
              notes: [],
            },
            fleetSupportN: {
              kind: 'node',
              ships: [
                { ownedShip: shipDD1, masterShip: catalog.shipsById.get(145)!, equipment: [] },
              ],
              fleet: { ships: [] },
              notes: [],
            },
            usedShipInstanceIds: [10, 11, 20, 21],
            usedEquipmentIds: [100],
            notes: [],
          },
        },
        catalog,
      ),
    ).toThrow(/Duplicate ship instanceId 10/);
  });
});

import { describe, expect, it } from 'vitest';
import {
  createMasterCatalog,
  type MasterEquipment,
  type MasterShip,
} from '../../data/masterData';
import type { OwnedEquipment, OwnedShip } from '../../types/domain';
import {
  assertUniqueEquipment,
  canShipEquipItem,
  hasDuplicateEquipment,
  solveFleetEquipment,
  type SolveFleetShipInput,
} from './equipSolver';
import type { FleetArchetype, FleetCandidatePlan } from './types';

function makeShip(overrides: Partial<MasterShip> & { id: number; name: string; type: string }): MasterShip {
  const slots = overrides.slots ?? [0, 0, 0];
  return {
    nameJP: overrides.name,
    stypeId: null,
    sclass: null,
    isAbyssal: false,
    hp: 32,
    hpMax: 49,
    fp: 60,
    fpBase: 12,
    tp: 80,
    tpBase: 24,
    aa: 60,
    aaBase: 15,
    ar: 50,
    arBase: 14,
    ev: 85,
    evBase: 40,
    asw: 75,
    aswBase: 30,
    los: 50,
    losBase: 15,
    luck: 20,
    luckMax: 79,
    range: 1,
    speed: 10,
    slots,
    slotCount: slots.length,
    fuel: 15,
    ammo: 20,
    nextId: null,
    prevId: null,
    nextLevel: null,
    ...overrides,
  };
}

function makeEquip(
  overrides: Partial<MasterEquipment> & { id: number; name: string; type: number },
): MasterEquipment {
  return {
    nameJP: overrides.name,
    typeName: '',
    btype: 0,
    atype: 0,
    isAbyssal: false,
    fp: 0,
    tp: 0,
    aa: 0,
    ar: 0,
    asw: 0,
    ev: 0,
    los: 0,
    acc: 0,
    diveBomb: 0,
    range: 0,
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
    level: 99,
    luck: 20,
    hpMod: 0,
    aswMod: 0,
    hasExSlot: false,
    slotInstanceIds: [],
    morale: 49,
    ...overrides,
  };
}

function makeOwnedEquip(
  instanceId: number,
  masterId: number,
  stars = 0,
  ace = 0,
): OwnedEquipment {
  return {
    instanceId,
    masterId,
    stars,
    ace,
    locked: true,
  };
}

// Reusable master fixtures
const MASTER_DD = makeShip({
  id: 144,
  name: 'Yuudachi Kai Ni',
  type: 'DD',
  slots: [0, 0, 0],
  asw: 78,
  aswBase: 30,
  los: 55,
  losBase: 15,
  speed: 10,
});

const MASTER_DE = makeShip({
  id: 517,
  name: 'Shimushu Kai',
  type: 'DE',
  slots: [0, 0, 0],
  asw: 58,
  aswBase: 35,
  los: 40,
  losBase: 12,
  speed: 5,
});

const MASTER_CL = makeShip({
  id: 137,
  name: 'Abukuma Kai Ni',
  type: 'CL',
  slots: [2, 2, 2],
  asw: 82,
  aswBase: 35,
  los: 65,
  losBase: 20,
  speed: 10,
});

const MASTER_CA = makeShip({
  id: 1410,
  name: 'Myoukou Kai Ni',
  type: 'CA',
  slots: [3, 3, 3, 3],
  asw: 0,
  aswBase: 0,
  los: 75,
  losBase: 25,
  speed: 10,
});

const MASTER_BB = makeShip({
  id: 149,
  name: 'Kongou Kai Ni',
  type: 'FBB',
  slots: [3, 3, 3, 3],
  asw: 0,
  aswBase: 0,
  los: 80,
  losBase: 25,
  speed: 10,
});

const MASTER_CV = makeShip({
  id: 466,
  name: 'Shoukaku Kai Ni',
  type: 'CV',
  slots: [34, 24, 18, 12],
  asw: 0,
  aswBase: 0,
  los: 90,
  losBase: 35,
  speed: 10,
});

const MASTER_AKIZUKI = makeShip({
  id: 330,
  name: 'Akizuki Kai',
  type: 'DD',
  sclass: 54,
  slots: [0, 0, 0],
  asw: 72,
  aswBase: 30,
  los: 50,
  losBase: 15,
  speed: 10,
});

const MASTER_SS = makeShip({
  id: 398,
  name: 'I-58 Kai',
  type: 'SSV',
  slots: [2, 2],
  asw: 0,
  aswBase: 0,
  los: 30,
  losBase: 10,
  speed: 5,
});

const EQ_SMALL_GUN = makeEquip({ id: 2, name: '12.7cm Twin Gun Mount', type: 1, fp: 3, aa: 2 });
const EQ_HA_GUN_FD = makeEquip({
  id: 122,
  name: '10cm Twin High-angle Gun Mount + AAFD',
  type: 101,
  atype: 3,
  fp: 3,
  aa: 10,
});
const EQ_MED_GUN = makeEquip({ id: 50, name: '20.3cm (No.3) Twin Gun Mount', type: 2, fp: 10, aa: 4 });
const EQ_LARGE_GUN = makeEquip({ id: 9, name: '46cm Triple Gun Mount', type: 3, fp: 26, aa: 5 });
const EQ_TORPEDO = makeEquip({ id: 58, name: '61cm Quintuple (Oxygen) Torpedo Mount', type: 5, tp: 12 });
const EQ_FIGHTER = makeEquip({ id: 21, name: 'Reppuu', type: 6, aa: 10 });
const EQ_DIVE_BOMBER = makeEquip({ id: 57, name: 'Suisei Model 12A', type: 7, diveBomb: 10, los: 3 });
const EQ_TORP_BOMBER = makeEquip({ id: 52, name: 'Ryuusei Kai', type: 8, tp: 13, asw: 3, los: 2 });
const EQ_CARRIER_RECON = makeEquip({ id: 54, name: 'Saiun', type: 9, los: 9, acc: 2 });
const EQ_RECON_SEAPLANE = makeEquip({ id: 25, name: 'Type 0 Reconnaissance Seaplane', type: 10, los: 5, acc: 1 });
const EQ_RECON_SEAPLANE_HI = makeEquip({ id: 102, name: 'Type 98 Reconnaissance Seaplane (Night Recon)', type: 10, los: 8, acc: 2 });
const EQ_SMALL_SURF_RADAR = makeEquip({ id: 28, name: 'Type 22 Surface Radar', type: 12, los: 5, acc: 3 });
const EQ_SMALL_AIR_RADAR = makeEquip({ id: 106, name: 'Type 13 Air Radar Kai', type: 12, atype: 6, aa: 4, los: 4, acc: 2 });
const EQ_LARGE_RADAR = makeEquip({ id: 31, name: 'Type 32 Surface Radar', type: 13, los: 10, acc: 8 });
const EQ_SONAR = makeEquip({ id: 47, name: 'Type 3 Active SONAR', type: 14, asw: 10, acc: 2 });
const EQ_SONAR_HFDF = makeEquip({ id: 149, name: 'Type 4 Passive SONAR', type: 14, asw: 12, acc: 1 });
const EQ_DEPTH_CHARGE = makeEquip({ id: 45, name: 'Type 3 Depth Charge Projector', type: 15, asw: 8 });
const EQ_TURBINE = makeEquip({ id: 33, name: 'Improved Kanhon Type Turbine', type: 17, ev: 6 });
const EQ_BOILER = makeEquip({ id: 34, name: 'Enhanced Kanhon Type Boiler', type: 17, ev: 7 });
const EQ_NEW_BOILER = makeEquip({ id: 87, name: 'New Model High Temperature High Pressure Boiler', type: 17, ev: 13 });
const EQ_AP_SHELL = makeEquip({ id: 116, name: 'Type 1 Armor Piercing Shell', type: 19, fp: 9, acc: 1 });
const EQ_AA_GUN = makeEquip({ id: 131, name: '25mm Triple Autocannon Mount (Concentrated Deployment)', type: 21, aa: 9 });
const EQ_REPAIR = makeEquip({ id: 42, name: 'Emergency Repair Personnel', type: 23 });
const EQ_DAIHATSU = makeEquip({ id: 68, name: 'Daihatsu Landing Craft', type: 24 });
const EQ_BULGE_L = makeEquip({ id: 73, name: 'Anti-torpedo Bulge (Large)', type: 28, ar: 9 });
const EQ_DRUM = makeEquip({ id: 75, name: 'Drum Canister (Transport Use)', type: 30 });
const EQ_AAFD = makeEquip({ id: 121, name: 'Type 94 Anti-Aircraft Fire Director', type: 36, aa: 3 });
const EQ_LOOKOUT = makeEquip({ id: 129, name: 'Skilled Lookouts', type: 39, fp: 1, aa: 1, acc: 2, los: 2 });
const EQ_SPF = makeEquip({ id: 165, name: 'Type 2 Seaplane Fighter Kai', type: 45, aa: 5 });
const EQ_ABYSSAL = makeEquip({ id: 1501, name: 'Abyssal Gun', type: 1, isAbyssal: true, fp: 20 });

const TEST_CATALOG = createMasterCatalog(
  [MASTER_DD, MASTER_DE, MASTER_CL, MASTER_CA, MASTER_BB, MASTER_CV, MASTER_AKIZUKI, MASTER_SS],
  [
    EQ_SMALL_GUN,
    EQ_HA_GUN_FD,
    EQ_MED_GUN,
    EQ_LARGE_GUN,
    EQ_TORPEDO,
    EQ_FIGHTER,
    EQ_DIVE_BOMBER,
    EQ_TORP_BOMBER,
    EQ_CARRIER_RECON,
    EQ_RECON_SEAPLANE,
    EQ_RECON_SEAPLANE_HI,
    EQ_SMALL_SURF_RADAR,
    EQ_SMALL_AIR_RADAR,
    EQ_LARGE_RADAR,
    EQ_SONAR,
    EQ_SONAR_HFDF,
    EQ_DEPTH_CHARGE,
    EQ_TURBINE,
    EQ_BOILER,
    EQ_NEW_BOILER,
    EQ_AP_SHELL,
    EQ_AA_GUN,
    EQ_REPAIR,
    EQ_DAIHATSU,
    EQ_BULGE_L,
    EQ_DRUM,
    EQ_AAFD,
    EQ_LOOKOUT,
    EQ_SPF,
    EQ_ABYSSAL,
  ],
);

describe('canShipEquipItem', () => {
  it('enforces KanColle main slot equippability rules', () => {
    expect(canShipEquipItem(MASTER_DD, EQ_SMALL_GUN)).toBe(true);
    expect(canShipEquipItem(MASTER_DD, EQ_LARGE_GUN)).toBe(false);
    expect(canShipEquipItem(MASTER_DD, EQ_FIGHTER)).toBe(false);
    expect(canShipEquipItem(MASTER_DD, EQ_SONAR)).toBe(true);
    expect(canShipEquipItem(MASTER_DD, EQ_DEPTH_CHARGE)).toBe(true);
    expect(canShipEquipItem(MASTER_DD, EQ_DRUM)).toBe(true);
    expect(canShipEquipItem(MASTER_DD, EQ_DAIHATSU)).toBe(true);
    expect(canShipEquipItem(MASTER_DD, EQ_LARGE_RADAR)).toBe(false);

    expect(canShipEquipItem(MASTER_CV, EQ_FIGHTER)).toBe(true);
    expect(canShipEquipItem(MASTER_CV, EQ_DIVE_BOMBER)).toBe(true);
    expect(canShipEquipItem(MASTER_CV, EQ_TORP_BOMBER)).toBe(true);
    expect(canShipEquipItem(MASTER_CV, EQ_CARRIER_RECON)).toBe(true);
    expect(canShipEquipItem(MASTER_CV, EQ_LARGE_GUN)).toBe(false);

    expect(canShipEquipItem(MASTER_BB, EQ_LARGE_GUN)).toBe(true);
    expect(canShipEquipItem(MASTER_BB, EQ_AP_SHELL)).toBe(true);
    expect(canShipEquipItem(MASTER_BB, EQ_RECON_SEAPLANE)).toBe(true);
    expect(canShipEquipItem(MASTER_BB, EQ_SPF)).toBe(true);
    expect(canShipEquipItem(MASTER_BB, EQ_TORPEDO)).toBe(false);

    expect(canShipEquipItem(MASTER_DD, EQ_ABYSSAL)).toBe(false);
  });

  it('enforces Reinforcement Expansion (exSlot) rules', () => {
    expect(canShipEquipItem(MASTER_DD, EQ_AA_GUN, true)).toBe(true);
    expect(canShipEquipItem(MASTER_DD, EQ_TURBINE, true)).toBe(true);
    expect(canShipEquipItem(MASTER_DD, EQ_BOILER, true)).toBe(true);
    expect(canShipEquipItem(MASTER_DD, EQ_REPAIR, true)).toBe(true);
    expect(canShipEquipItem(MASTER_DD, EQ_LOOKOUT, true)).toBe(true);
    expect(canShipEquipItem(MASTER_DD, EQ_SMALL_SURF_RADAR, true)).toBe(true);

    expect(canShipEquipItem(MASTER_DD, EQ_SMALL_GUN, true)).toBe(false);
    expect(canShipEquipItem(MASTER_DD, EQ_TORPEDO, true)).toBe(false);
    expect(canShipEquipItem(MASTER_DD, EQ_LARGE_RADAR, true)).toBe(false);
    expect(canShipEquipItem(MASTER_BB, EQ_BULGE_L, true)).toBe(true);
    expect(canShipEquipItem(MASTER_DD, EQ_BULGE_L, true)).toBe(false);
  });
});

describe('solveFleetEquipment — unique equipment invariant', () => {
  it('never assigns duplicate OwnedEquipment.instanceId even with scarce gear', () => {
    const ships: SolveFleetShipInput[] = [
      { ownedShip: makeOwnedShip(1, MASTER_CL.id, { hasExSlot: true }), masterShip: MASTER_CL, role: 'shelling' },
      { ownedShip: makeOwnedShip(2, MASTER_DD.id, { hasExSlot: true }), masterShip: MASTER_DD, role: 'shelling' },
      { ownedShip: makeOwnedShip(3, MASTER_DD.id, { hasExSlot: true }), masterShip: MASTER_DD, role: 'oasw' },
      { ownedShip: makeOwnedShip(4, MASTER_DD.id, { hasExSlot: false }), masterShip: MASTER_DD, role: 'night-ci' },
      { ownedShip: makeOwnedShip(5, MASTER_DD.id, { hasExSlot: false }), masterShip: MASTER_DD, role: 'shelling' },
      { ownedShip: makeOwnedShip(6, MASTER_DD.id, { hasExSlot: false }), masterShip: MASTER_DD, role: 'shelling' },
    ];

    // Intentionally scarce pool: only 5 items for 18+ slots
    const scarcePool: OwnedEquipment[] = [
      makeOwnedEquip(101, EQ_SMALL_GUN.id, 6),
      makeOwnedEquip(102, EQ_MED_GUN.id, 4),
      makeOwnedEquip(103, EQ_SONAR.id, 5),
      makeOwnedEquip(104, EQ_SMALL_SURF_RADAR.id, 0),
      makeOwnedEquip(105, EQ_AA_GUN.id, 0),
    ];

    const archetype: FleetArchetype = {
      id: '3-2-torpedo',
      mapId: '3-2',
      label: '1CL 5DD',
      shipTypes: ['CL', 'DD', 'DD', 'DD', 'DD', 'DD'],
      minSurfaceRadars: 2,
      source: 'curated',
    };

    const plan = solveFleetEquipment({
      mapId: '3-2',
      archetype,
      ships,
      ownedEquipment: scarcePool,
      catalog: TEST_CATALOG,
      hqLevel: 100,
      targetAirPower: 0,
    });

    expect(hasDuplicateEquipment(plan)).toBe(false);
    expect(() => assertUniqueEquipment(plan)).not.toThrow();

    const assignedIds: number[] = [];
    for (const s of plan.ships) {
      for (const item of s.slots) {
        if (item) assignedIds.push(item.instanceId);
      }
      if (s.exSlot) assignedIds.push(s.exSlot.instanceId);
    }

    expect(assignedIds.length).toBeLessThanOrEqual(scarcePool.length);
    expect(new Set(assignedIds).size).toBe(assignedIds.length);
  });

  it('assertUniqueEquipment throws and hasDuplicateEquipment detects duplicates', () => {
    const dupEquip = makeOwnedEquip(999, EQ_SMALL_GUN.id);
    const fakePlan = {
      id: 'dup-test',
      mapId: '1-1',
      archetypeId: 'test',
      archetypeLabel: 'test',
      ships: [
        {
          ownedShip: makeOwnedShip(1, MASTER_DD.id),
          masterShip: MASTER_DD,
          role: 'shelling',
          slots: [dupEquip, null, null],
          exSlot: null,
          fighterPower: 0,
          displayedAsw: 78,
          canOasw: false,
          aaciTypes: [],
          effectiveSpeed: 10,
        },
        {
          ownedShip: makeOwnedShip(2, MASTER_DD.id),
          masterShip: MASTER_DD,
          role: 'shelling',
          slots: [dupEquip, null, null],
          exSlot: null,
          fighterPower: 0,
          displayedAsw: 78,
          canOasw: false,
          aaciTypes: [],
          effectiveSpeed: 10,
        },
      ],
      totalFighterPower: 0,
      targetAirPower: 0,
      losByCn: { 1: 0, 2: 0, 3: 0, 4: 0 },
      fleetSpeed: 10,
      routing: {
        mapId: '1-1',
        summary: {} as FleetCandidatePlan['routing']['summary'],
        bossReachProbability: 0,
        routes: [],
        guaranteedBoss: false,
      },
      nodeFormations: {},
      notes: [],
    } satisfies FleetCandidatePlan;

    expect(hasDuplicateEquipment(fakePlan)).toBe(true);
    expect(() => assertUniqueEquipment(fakePlan)).toThrow(/Duplicate equipment instanceId 999/);
  });
});

describe('solveFleetEquipment — Pass 2 Adaptive Air Power', () => {
  it('hits AS target on carrier fleet while preserving largest slots for bombers', () => {
    const ships: SolveFleetShipInput[] = [
      { ownedShip: makeOwnedShip(1, MASTER_CV.id), masterShip: MASTER_CV, role: 'carrier' },
      { ownedShip: makeOwnedShip(2, MASTER_BB.id), masterShip: MASTER_BB, role: 'shelling' },
    ];

    const pool: OwnedEquipment[] = [
      makeOwnedEquip(201, EQ_FIGHTER.id, 0, 7), // Reppuu >>
      makeOwnedEquip(202, EQ_FIGHTER.id, 0, 7), // Reppuu >>
      makeOwnedEquip(203, EQ_TORP_BOMBER.id, 0, 7),
      makeOwnedEquip(204, EQ_DIVE_BOMBER.id, 0, 7),
      makeOwnedEquip(205, EQ_LARGE_GUN.id, 6),
      makeOwnedEquip(206, EQ_LARGE_GUN.id, 6),
      makeOwnedEquip(207, EQ_RECON_SEAPLANE.id, 0),
      makeOwnedEquip(208, EQ_AP_SHELL.id, 4),
    ];

    const archetype: FleetArchetype = {
      id: '2-4-cv',
      mapId: '2-4',
      label: '1CV 1BB',
      shipTypes: ['CV', 'FBB'],
      source: 'curated',
    };

    // Shoukaku K2 slots: [34, 24, 18, 12]
    // Slot 3 (12) with Reppuu >> => floor(sqrt(12)*10 + 22 + sqrt(10)) = 59
    // Slot 2 (18) with Reppuu >> => floor(sqrt(18)*10 + 22 + sqrt(10)) = 67
    // Total = 126 >= 110, leaving slots 0 (34) and 1 (24) for TB + DB!
    const plan = solveFleetEquipment({
      mapId: '2-4',
      archetype,
      ships,
      ownedEquipment: pool,
      catalog: TEST_CATALOG,
      hqLevel: 100,
      targetAirPower: 110,
    });

    expect(plan.totalFighterPower).toBeGreaterThanOrEqual(110);
    const cvPlan = plan.ships[0];
    // Smaller slots (2 and 3) hold fighters; larger slots (0 and 1) hold bombers
    expect(cvPlan.slots[3]?.masterId).toBe(EQ_FIGHTER.id);
    expect(cvPlan.slots[2]?.masterId).toBe(EQ_FIGHTER.id);
    const bigSlotMasterIds = [cvPlan.slots[0]?.masterId, cvPlan.slots[1]?.masterId];
    expect(bigSlotMasterIds).toContain(EQ_TORP_BOMBER.id);
    expect(bigSlotMasterIds).toContain(EQ_DIVE_BOMBER.id);
    expect(hasDuplicateEquipment(plan)).toBe(false);
  });

  it('skips air power pass gracefully on 1CL+5DD fleet with an explanatory note', () => {
    // Use CL with [0, 0, 0] plane slots and 5 DDs
    const clNoPlanes = makeShip({ ...MASTER_CL, id: 1370, slots: [0, 0, 0] });
    const catalog = createMasterCatalog(
      [...TEST_CATALOG.ships, clNoPlanes],
      TEST_CATALOG.equipment,
    );

    const ships: SolveFleetShipInput[] = [
      { ownedShip: makeOwnedShip(1, clNoPlanes.id), masterShip: clNoPlanes, role: 'shelling' },
      { ownedShip: makeOwnedShip(2, MASTER_DD.id), masterShip: MASTER_DD, role: 'shelling' },
      { ownedShip: makeOwnedShip(3, MASTER_DD.id), masterShip: MASTER_DD, role: 'shelling' },
      { ownedShip: makeOwnedShip(4, MASTER_DD.id), masterShip: MASTER_DD, role: 'shelling' },
      { ownedShip: makeOwnedShip(5, MASTER_DD.id), masterShip: MASTER_DD, role: 'shelling' },
      { ownedShip: makeOwnedShip(6, MASTER_DD.id), masterShip: MASTER_DD, role: 'shelling' },
    ];

    const pool: OwnedEquipment[] = [
      makeOwnedEquip(301, EQ_FIGHTER.id, 0, 7),
      makeOwnedEquip(302, EQ_SMALL_GUN.id, 0),
      makeOwnedEquip(303, EQ_SMALL_GUN.id, 0),
    ];

    const archetype: FleetArchetype = {
      id: '1cl-5dd',
      mapId: '3-2',
      label: '1CL 5DD',
      shipTypes: ['CL', 'DD', 'DD', 'DD', 'DD', 'DD'],
      source: 'curated',
    };

    const plan = solveFleetEquipment({
      mapId: '3-2',
      archetype,
      ships,
      ownedEquipment: pool,
      catalog,
      hqLevel: 100,
      targetAirPower: 150,
    });

    expect(plan.totalFighterPower).toBe(0);
    expect(plan.notes.some((n) => n.toLowerCase().includes('skipped air power'))).toBe(true);
    expect(hasDuplicateEquipment(plan)).toBe(false);
  });
});

describe('solveFleetEquipment — Pass 3 e33 LoS Margin', () => {
  it('equips recons and radars to cross 2-5 Cn=1 >= 34 e33 LoS threshold', () => {
    const ships: SolveFleetShipInput[] = [
      { ownedShip: makeOwnedShip(1, MASTER_CA.id), masterShip: MASTER_CA, role: 'shelling' },
      { ownedShip: makeOwnedShip(2, MASTER_CA.id), masterShip: MASTER_CA, role: 'shelling' },
      { ownedShip: makeOwnedShip(3, MASTER_CL.id), masterShip: MASTER_CL, role: 'shelling' },
      { ownedShip: makeOwnedShip(4, MASTER_DD.id), masterShip: MASTER_DD, role: 'shelling' },
      { ownedShip: makeOwnedShip(5, MASTER_DD.id), masterShip: MASTER_DD, role: 'shelling' },
      { ownedShip: makeOwnedShip(6, MASTER_DD.id), masterShip: MASTER_DD, role: 'shelling' },
    ];

    const pool: OwnedEquipment[] = [
      makeOwnedEquip(401, EQ_RECON_SEAPLANE_HI.id, 4),
      makeOwnedEquip(402, EQ_RECON_SEAPLANE_HI.id, 4),
      makeOwnedEquip(403, EQ_RECON_SEAPLANE.id, 0),
      makeOwnedEquip(404, EQ_LARGE_RADAR.id, 0),
      makeOwnedEquip(405, EQ_LARGE_RADAR.id, 0),
      makeOwnedEquip(406, EQ_SMALL_SURF_RADAR.id, 0),
      makeOwnedEquip(407, EQ_SMALL_SURF_RADAR.id, 0),
      makeOwnedEquip(408, EQ_MED_GUN.id, 0),
      makeOwnedEquip(409, EQ_MED_GUN.id, 0),
      makeOwnedEquip(410, EQ_SMALL_GUN.id, 0),
      makeOwnedEquip(411, EQ_SMALL_GUN.id, 0),
    ];

    const archetype: FleetArchetype = {
      id: '2-5-south',
      mapId: '2-5',
      label: '2CA 1CL 3DD',
      shipTypes: ['CA', 'CA', 'CL', 'DD', 'DD', 'DD'],
      losRequirement: { cn: 1, minLos: 34 },
      source: 'curated',
    };

    const plan = solveFleetEquipment({
      mapId: '2-5',
      archetype,
      ships,
      ownedEquipment: pool,
      catalog: TEST_CATALOG,
      hqLevel: 100,
      targetAirPower: 0,
    });

    expect(plan.losByCn[1]).toBeGreaterThanOrEqual(34);
    expect(hasDuplicateEquipment(plan)).toBe(false);
  });
});

describe('solveFleetEquipment — Pass 4 OASW & AACI', () => {
  it('equips sonar + depth charge to enable canOasw on DDs and DEs', () => {
    const ships: SolveFleetShipInput[] = [
      { ownedShip: makeOwnedShip(1, MASTER_DD.id, { level: 99 }), masterShip: MASTER_DD, role: 'oasw' },
      { ownedShip: makeOwnedShip(2, MASTER_DE.id, { level: 99 }), masterShip: MASTER_DE, role: 'oasw' },
    ];

    // DD base ASW = 78 -> needs +22 ASW with sonar to reach 100
    // DE base ASW = 58 -> needs +2 ASW with sonar to reach 60
    const pool: OwnedEquipment[] = [
      makeOwnedEquip(501, EQ_SONAR_HFDF.id, 0), // +12 ASW
      makeOwnedEquip(502, EQ_SONAR.id, 0),      // +10 ASW
      makeOwnedEquip(503, EQ_SONAR.id, 0),      // +10 ASW
      makeOwnedEquip(504, EQ_DEPTH_CHARGE.id, 0), // +8 ASW
      makeOwnedEquip(505, EQ_DEPTH_CHARGE.id, 0), // +8 ASW
    ];

    const archetype: FleetArchetype = {
      id: '1-5-asw',
      mapId: '1-5',
      label: '1DD 1DE',
      shipTypes: ['DD', 'DE'],
      source: 'curated',
    };

    const plan = solveFleetEquipment({
      mapId: '1-5',
      archetype,
      ships,
      ownedEquipment: pool,
      catalog: TEST_CATALOG,
      hqLevel: 100,
      targetAirPower: 0,
    });

    expect(plan.ships[0].canOasw).toBe(true);
    expect(plan.ships[0].displayedAsw).toBeGreaterThanOrEqual(100);
    expect(plan.ships[1].canOasw).toBe(true);
    expect(plan.ships[1].displayedAsw).toBeGreaterThanOrEqual(60);
    expect(hasDuplicateEquipment(plan)).toBe(false);
  });

  it('equips HA gun + air radar for AACI on an Akizuki-class ship', () => {
    const ships: SolveFleetShipInput[] = [
      {
        ownedShip: makeOwnedShip(1, MASTER_AKIZUKI.id, { hasExSlot: true }),
        masterShip: MASTER_AKIZUKI,
        role: 'aaci',
      },
    ];

    const pool: OwnedEquipment[] = [
      makeOwnedEquip(601, EQ_HA_GUN_FD.id, 6),
      makeOwnedEquip(602, EQ_HA_GUN_FD.id, 6),
      makeOwnedEquip(603, EQ_SMALL_AIR_RADAR.id, 0),
    ];

    const archetype: FleetArchetype = {
      id: 'aaci-test',
      mapId: '1-4',
      label: '1DD AACI',
      shipTypes: ['DD'],
      source: 'curated',
    };

    const plan = solveFleetEquipment({
      mapId: '1-4',
      archetype,
      ships,
      ownedEquipment: pool,
      catalog: TEST_CATALOG,
      hqLevel: 100,
      targetAirPower: 0,
    });

    expect(plan.ships[0].aaciTypes).toContain(1);
    expect(hasDuplicateEquipment(plan)).toBe(false);
  });
});

describe('solveFleetEquipment — Pass 1 Speed Boost & ExSlot Handling', () => {
  it('uses turbine + boiler (utilizing exSlot when unlocked) to elevate fleet speed to Fast+ (15)', () => {
    const ships: SolveFleetShipInput[] = [
      { ownedShip: makeOwnedShip(1, MASTER_CL.id, { hasExSlot: true }), masterShip: MASTER_CL, role: 'speed-boost' },
      { ownedShip: makeOwnedShip(2, MASTER_DD.id, { hasExSlot: true }), masterShip: MASTER_DD, role: 'speed-boost' },
      { ownedShip: makeOwnedShip(3, MASTER_DD.id, { hasExSlot: false }), masterShip: MASTER_DD, role: 'speed-boost' },
    ];

    const pool: OwnedEquipment[] = [
      makeOwnedEquip(701, EQ_TURBINE.id),
      makeOwnedEquip(702, EQ_TURBINE.id),
      makeOwnedEquip(703, EQ_TURBINE.id),
      makeOwnedEquip(704, EQ_BOILER.id),
      makeOwnedEquip(705, EQ_BOILER.id),
      makeOwnedEquip(706, EQ_NEW_BOILER.id),
      makeOwnedEquip(707, EQ_SMALL_GUN.id),
      makeOwnedEquip(708, EQ_SMALL_GUN.id),
      makeOwnedEquip(709, EQ_MED_GUN.id),
    ];

    const archetype: FleetArchetype = {
      id: '3-2-fastplus',
      mapId: '3-2',
      label: '1CL 2DD Fast+',
      shipTypes: ['CL', 'DD', 'DD'],
      requiresFastPlus: true,
      source: 'curated',
    };

    const plan = solveFleetEquipment({
      mapId: '3-2',
      archetype,
      ships,
      ownedEquipment: pool,
      catalog: TEST_CATALOG,
      hqLevel: 100,
      targetAirPower: 0,
    });

    expect(plan.fleetSpeed).toBe(15);
    expect(plan.routing.summary.isFastPlus).toBe(true);
    for (const s of plan.ships) {
      expect(s.effectiveSpeed).toBe(15);
    }
    // Ships 0 & 1 have hasExSlot=true and should place Turbine in exSlot
    expect(plan.ships[0].exSlot?.masterId).toBe(EQ_TURBINE.id);
    expect(plan.ships[1].exSlot?.masterId).toBe(EQ_TURBINE.id);
    // Ship 2 has hasExSlot=false and MUST keep exSlot=null
    expect(plan.ships[2].exSlot).toBeNull();
    expect(hasDuplicateEquipment(plan)).toBe(false);
  });

  it('leaves exSlot null when hasExSlot is false and fills exSlot when hasExSlot is true', () => {
    const ships: SolveFleetShipInput[] = [
      { ownedShip: makeOwnedShip(1, MASTER_DD.id, { hasExSlot: false }), masterShip: MASTER_DD, role: 'shelling' },
      { ownedShip: makeOwnedShip(2, MASTER_DD.id, { hasExSlot: true }), masterShip: MASTER_DD, role: 'night-ci' },
    ];

    const pool: OwnedEquipment[] = [
      makeOwnedEquip(801, EQ_SMALL_GUN.id),
      makeOwnedEquip(802, EQ_SMALL_GUN.id),
      makeOwnedEquip(803, EQ_TORPEDO.id),
      makeOwnedEquip(804, EQ_TORPEDO.id),
      makeOwnedEquip(807, EQ_TORPEDO.id),
      makeOwnedEquip(805, EQ_LOOKOUT.id),
      makeOwnedEquip(806, EQ_AA_GUN.id),
    ];

    const archetype: FleetArchetype = {
      id: 'exslot-test',
      mapId: '1-1',
      label: '2DD',
      shipTypes: ['DD', 'DD'],
      source: 'curated',
    };

    const plan = solveFleetEquipment({
      mapId: '1-1',
      archetype,
      ships,
      ownedEquipment: pool,
      catalog: TEST_CATALOG,
      hqLevel: 80,
      targetAirPower: 0,
    });

    expect(plan.ships[0].exSlot).toBeNull();
    expect(plan.ships[1].exSlot).not.toBeNull();
    expect(plan.ships[1].exSlot?.masterId).toBe(EQ_LOOKOUT.id);
    expect(hasDuplicateEquipment(plan)).toBe(false);
  });

  it('distributes required drums and surface radars in Pass 1', () => {
    const ships: SolveFleetShipInput[] = [
      { ownedShip: makeOwnedShip(1, MASTER_CL.id), masterShip: MASTER_CL, role: 'shelling' },
      { ownedShip: makeOwnedShip(2, MASTER_DD.id), masterShip: MASTER_DD, role: 'transport' },
      { ownedShip: makeOwnedShip(3, MASTER_DD.id), masterShip: MASTER_DD, role: 'transport' },
    ];

    const pool: OwnedEquipment[] = [
      makeOwnedEquip(901, EQ_DRUM.id),
      makeOwnedEquip(902, EQ_DRUM.id),
      makeOwnedEquip(903, EQ_DRUM.id),
      makeOwnedEquip(904, EQ_SMALL_SURF_RADAR.id),
      makeOwnedEquip(905, EQ_SMALL_SURF_RADAR.id),
      makeOwnedEquip(906, EQ_SMALL_GUN.id),
    ];

    const archetype: FleetArchetype = {
      id: 'drums-radar',
      mapId: '2-5',
      label: '1CL 2DD',
      shipTypes: ['CL', 'DD', 'DD'],
      minDrums: 3,
      minSurfaceRadars: 2,
      source: 'curated',
    };

    const plan = solveFleetEquipment({
      mapId: '2-5',
      archetype,
      ships,
      ownedEquipment: pool,
      catalog: TEST_CATALOG,
      hqLevel: 100,
      targetAirPower: 0,
    });

    expect(plan.routing.summary.totalDrums).toBe(3);
    expect(plan.routing.summary.shipsWithSurfaceRadar).toBeGreaterThanOrEqual(2);
    expect(hasDuplicateEquipment(plan)).toBe(false);
  });
});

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
  createSpecialTouchVariantPlan,
  evaluateEquippedFleet,
  hasDuplicateEquipment,
  solveFleetEquipment,
  validateEquipmentSetupRules,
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

const MASTER_BBV = makeShip({
  id: 411,
  name: 'Fusou Kai Ni',
  type: 'BBV',
  slots: [4, 4, 9, 23],
  asw: 0,
  aswBase: 0,
  los: 75,
  losBase: 25,
  speed: 5,
});

const MASTER_CAV = makeShip({
  id: 417,
  name: 'Tone Kai Ni',
  type: 'CAV',
  slots: [2, 2, 9, 5],
  asw: 0,
  aswBase: 0,
  los: 80,
  losBase: 25,
  speed: 10,
});

const MASTER_NAGATO_K2 = makeShip({
  id: 541,
  name: 'Nagato Kai Ni',
  type: 'BB',
  slots: [3, 3, 6, 3],
  asw: 0,
  aswBase: 0,
  los: 85,
  losBase: 28,
  speed: 5,
});

const MASTER_SENDAI_K2 = makeShip({
  id: 158,
  name: 'Sendai Kai Ni',
  type: 'CL',
  slots: [2, 2, 2],
  asw: 80,
  aswBase: 32,
  los: 60,
  losBase: 20,
  speed: 10,
});

const MASTER_ABUKUMA_K2 = makeShip({
  id: 200,
  name: 'Abukuma Kai Ni',
  type: 'CL',
  slots: [1, 1, 2],
  asw: 82,
  aswBase: 35,
  los: 65,
  losBase: 20,
  speed: 10,
});

const MASTER_SHIGURE_K2 = makeShip({
  id: 145,
  name: 'Shigure Kai Ni',
  type: 'DD',
  slots: [0, 0, 0],
  asw: 76,
  aswBase: 30,
  los: 52,
  losBase: 14,
  luck: 50,
  speed: 10,
});

const MASTER_KITAKAMI_K2 = makeShip({
  id: 119,
  name: 'Kitakami Kai Ni',
  type: 'CLT',
  slots: [0, 0, 0],
  asw: 68,
  aswBase: 25,
  los: 45,
  losBase: 12,
  luck: 30,
  speed: 10,
});

const MASTER_ZUIKAKU_K2 = makeShip({
  id: 467,
  name: 'Zuikaku Kai Ni',
  type: 'CV',
  slots: [34, 24, 18, 12],
  asw: 0,
  aswBase: 0,
  los: 92,
  losBase: 35,
  speed: 10,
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
const EQ_LIGHT_MED_GUN = makeEquip({ id: 139, name: '15.2cm Twin Gun Mount Kai', type: 2, fp: 5, aa: 3, acc: 4 });
const EQ_OTO_SEC_GUN = makeEquip({ id: 135, name: 'OTO 152mm Triple Rapid Fire Gun Mount', type: 4, fp: 8, aa: 2, acc: 1 });
const EQ_LARGE_GUN = makeEquip({ id: 9, name: '46cm Triple Gun Mount', type: 3, fp: 26, aa: 5 });
const EQ_TORPEDO = makeEquip({ id: 58, name: '61cm Quintuple (Oxygen) Torpedo Mount', type: 5, tp: 12 });
const EQ_FIGHTER = makeEquip({ id: 21, name: 'Reppuu', type: 6, aa: 10 });
const EQ_DIVE_BOMBER = makeEquip({ id: 57, name: 'Suisei Model 12A', type: 7, diveBomb: 10, los: 3 });
const EQ_TORP_BOMBER = makeEquip({ id: 52, name: 'Ryuusei Kai', type: 8, tp: 13, asw: 3, los: 2 });
const EQ_CARRIER_RECON = makeEquip({ id: 54, name: 'Saiun', type: 9, los: 9, acc: 2 });
const EQ_CARRIER_RECON_II = makeEquip({ id: 61, name: 'Type 2 Reconnaissance Aircraft', type: 9, los: 7, acc: 3 });
const EQ_RECON_SEAPLANE = makeEquip({ id: 25, name: 'Type 0 Reconnaissance Seaplane', type: 10, los: 5, acc: 1 });
const EQ_RECON_SEAPLANE_HI = makeEquip({ id: 102, name: 'Type 98 Reconnaissance Seaplane (Night Recon)', type: 10, los: 8, acc: 2 });
const EQ_SEAPLANE_BOMBER = makeEquip({ id: 26, name: 'Zuiun', type: 11, diveBomb: 4, asw: 4, los: 6, aa: 2 });
const EQ_SMALL_SURF_RADAR = makeEquip({ id: 28, name: 'Type 22 Surface Radar', type: 12, los: 5, acc: 3 });
const EQ_SMALL_AIR_RADAR = makeEquip({ id: 106, name: 'Type 13 Air Radar Kai', type: 12, atype: 6, aa: 4, los: 4, acc: 2 });
const EQ_LARGE_RADAR = makeEquip({ id: 31, name: 'Type 32 Surface Radar', type: 13, los: 10, acc: 8 });
const EQ_SONAR = makeEquip({ id: 47, name: 'Type 3 Active SONAR', type: 14, asw: 10, acc: 2 });
const EQ_SONAR_HFDF = makeEquip({ id: 149, name: 'Type 4 Passive SONAR', type: 14, asw: 12, acc: 1 });
const EQ_DEPTH_CHARGE = makeEquip({ id: 45, name: 'Type 3 Depth Charge Projector', type: 15, asw: 8 });
const EQ_PURE_DC = makeEquip({ id: 226, name: 'Type 95 Depth Charge', type: 15, btype: 13, asw: 4 });
const EQ_TURBINE = makeEquip({ id: 33, name: 'Improved Kanhon Type Turbine', type: 17, ev: 6 });
const EQ_BOILER = makeEquip({ id: 34, name: 'Enhanced Kanhon Type Boiler', type: 17, ev: 7 });
const EQ_NEW_BOILER = makeEquip({ id: 87, name: 'New Model High Temperature High Pressure Boiler', type: 17, ev: 13 });
const EQ_TYPE3_SHELL = makeEquip({ id: 35, name: 'Type 3 Shell', type: 18, aa: 5 });
const EQ_AP_SHELL = makeEquip({ id: 116, name: 'Type 1 Armor Piercing Shell', type: 19, fp: 9, acc: 1 });
const EQ_AA_GUN = makeEquip({ id: 131, name: '25mm Triple Autocannon Mount (Concentrated Deployment)', type: 21, aa: 9 });
const EQ_MIDGET_SUB = makeEquip({ id: 41, name: 'Type A Ko-hyoteki', type: 22, tp: 12 });
const EQ_REPAIR = makeEquip({ id: 42, name: 'Emergency Repair Personnel', type: 23 });
const EQ_DAIHATSU = makeEquip({ id: 68, name: 'Daihatsu Landing Craft', type: 24 });
const EQ_BULGE_L = makeEquip({ id: 73, name: 'Anti-torpedo Bulge (Large)', type: 28, ar: 9 });
const EQ_DRUM = makeEquip({ id: 75, name: 'Drum Canister (Transport Use)', type: 30 });
const EQ_STAR_SHELL = makeEquip({ id: 101, name: 'Star Shell', type: 33 });
const EQ_AAFD = makeEquip({ id: 121, name: 'Type 94 Anti-Aircraft Fire Director', type: 36, aa: 3 });
const EQ_LOOKOUT = makeEquip({ id: 129, name: 'Skilled Lookouts', type: 39, fp: 1, aa: 1, acc: 2, los: 2 });
const EQ_SPF = makeEquip({ id: 165, name: 'Type 2 Seaplane Fighter Kai', type: 45, aa: 5 });
const EQ_ABYSSAL = makeEquip({ id: 1501, name: 'Abyssal Gun', type: 1, isAbyssal: true, fp: 20 });

const TEST_CATALOG = createMasterCatalog(
  [
    MASTER_DD,
    MASTER_DE,
    MASTER_CL,
    MASTER_CA,
    MASTER_BB,
    MASTER_CV,
    MASTER_AKIZUKI,
    MASTER_SS,
    MASTER_BBV,
    MASTER_CAV,
    MASTER_NAGATO_K2,
    MASTER_SENDAI_K2,
    MASTER_ABUKUMA_K2,
    MASTER_SHIGURE_K2,
    MASTER_KITAKAMI_K2,
    MASTER_ZUIKAKU_K2,
  ],
  [
    EQ_SMALL_GUN,
    EQ_HA_GUN_FD,
    EQ_MED_GUN,
    EQ_LIGHT_MED_GUN,
    EQ_OTO_SEC_GUN,
    EQ_LARGE_GUN,
    EQ_TORPEDO,
    EQ_FIGHTER,
    EQ_DIVE_BOMBER,
    EQ_TORP_BOMBER,
    EQ_CARRIER_RECON,
    EQ_CARRIER_RECON_II,
    EQ_RECON_SEAPLANE,
    EQ_RECON_SEAPLANE_HI,
    EQ_SEAPLANE_BOMBER,
    EQ_SMALL_SURF_RADAR,
    EQ_SMALL_AIR_RADAR,
    EQ_LARGE_RADAR,
    EQ_SONAR,
    EQ_SONAR_HFDF,
    EQ_DEPTH_CHARGE,
    EQ_PURE_DC,
    EQ_TURBINE,
    EQ_BOILER,
    EQ_NEW_BOILER,
    EQ_TYPE3_SHELL,
    EQ_AP_SHELL,
    EQ_AA_GUN,
    EQ_MIDGET_SUB,
    EQ_REPAIR,
    EQ_DAIHATSU,
    EQ_BULGE_L,
    EQ_DRUM,
    EQ_STAR_SHELL,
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
    expect(canShipEquipItem(MASTER_BB, EQ_SPF)).toBe(false);
    expect(canShipEquipItem(MASTER_BB, EQ_TORPEDO)).toBe(false);

    // Authentic Seaplane Fighter / Seaplane Bomber capability checks
    expect(canShipEquipItem(MASTER_BBV, EQ_SPF)).toBe(true);
    expect(canShipEquipItem(MASTER_CAV, EQ_SPF)).toBe(true);
    expect(canShipEquipItem(MASTER_NAGATO_K2, EQ_SPF)).toBe(true);
    expect(canShipEquipItem(MASTER_SENDAI_K2, EQ_SPF)).toBe(false);
    expect(canShipEquipItem(MASTER_CA, EQ_SPF)).toBe(false);
    expect(canShipEquipItem(MASTER_BBV, EQ_SEAPLANE_BOMBER)).toBe(true);
    expect(canShipEquipItem(MASTER_CAV, EQ_SEAPLANE_BOMBER)).toBe(true);
    expect(canShipEquipItem(MASTER_SENDAI_K2, EQ_SEAPLANE_BOMBER)).toBe(false);

    // Authentic Midget Sub & CLT Medium Gun checks
    expect(canShipEquipItem(MASTER_KITAKAMI_K2, EQ_MIDGET_SUB)).toBe(true);
    expect(canShipEquipItem(MASTER_ABUKUMA_K2, EQ_MIDGET_SUB)).toBe(true);
    expect(canShipEquipItem(MASTER_SENDAI_K2, EQ_MIDGET_SUB)).toBe(false);
    expect(canShipEquipItem(MASTER_KITAKAMI_K2, EQ_MED_GUN)).toBe(false);
    expect(canShipEquipItem(MASTER_KITAKAMI_K2, EQ_LIGHT_MED_GUN)).toBe(true);
    expect(canShipEquipItem(MASTER_KITAKAMI_K2, EQ_OTO_SEC_GUN)).toBe(true);

    expect(canShipEquipItem(MASTER_DD, EQ_ABYSSAL)).toBe(false);
  });

  it('enforces Reinforcement Expansion (exSlot) rules', () => {
    expect(canShipEquipItem(MASTER_DD, EQ_AA_GUN, true)).toBe(true);
    expect(canShipEquipItem(MASTER_DD, EQ_TURBINE, true)).toBe(true);
    expect(canShipEquipItem(MASTER_DD, EQ_BOILER, true)).toBe(true);
    expect(canShipEquipItem(MASTER_DD, EQ_REPAIR, true)).toBe(true);
    expect(canShipEquipItem(MASTER_DD, EQ_LOOKOUT, true)).toBe(true);

    // ExSlot Small Radar restricted to eligible ship classes / IDs
    expect(canShipEquipItem(MASTER_SHIGURE_K2, EQ_SMALL_SURF_RADAR, true)).toBe(true);
    expect(canShipEquipItem(MASTER_AKIZUKI, EQ_SMALL_SURF_RADAR, true)).toBe(true);
    expect(canShipEquipItem(MASTER_DD, EQ_SMALL_SURF_RADAR, true)).toBe(false);
    expect(canShipEquipItem(MASTER_KITAKAMI_K2, EQ_SMALL_SURF_RADAR, true)).toBe(false);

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

describe('solveFleetEquipment — Help:Equipment_Setup Authentic Rules', () => {
  it('eliminates 3-Saiun bug: enforces <= 1 Saiun per fleet, <= 1 Carrier Recon per carrier, and Saiun in smallest slot', () => {
    const ships: SolveFleetShipInput[] = [
      { ownedShip: makeOwnedShip(1, MASTER_CV.id), masterShip: MASTER_CV, role: 'carrier' },
      { ownedShip: makeOwnedShip(2, MASTER_ZUIKAKU_K2.id), masterShip: MASTER_ZUIKAKU_K2, role: 'carrier' },
      { ownedShip: makeOwnedShip(3, MASTER_SENDAI_K2.id), masterShip: MASTER_SENDAI_K2, role: 'shelling' },
      { ownedShip: makeOwnedShip(4, MASTER_DD.id), masterShip: MASTER_DD, role: 'shelling' },
      { ownedShip: makeOwnedShip(5, MASTER_DD.id), masterShip: MASTER_DD, role: 'shelling' },
      { ownedShip: makeOwnedShip(6, MASTER_DD.id), masterShip: MASTER_DD, role: 'shelling' },
    ];

    const pool: OwnedEquipment[] = [
      makeOwnedEquip(1001, EQ_CARRIER_RECON.id),
      makeOwnedEquip(1002, EQ_CARRIER_RECON.id),
      makeOwnedEquip(1003, EQ_CARRIER_RECON.id),
      makeOwnedEquip(1004, EQ_CARRIER_RECON_II.id),
      makeOwnedEquip(1005, EQ_RECON_SEAPLANE_HI.id, 4),
      makeOwnedEquip(1006, EQ_SMALL_SURF_RADAR.id),
      makeOwnedEquip(1007, EQ_SMALL_SURF_RADAR.id),
      makeOwnedEquip(1008, EQ_SMALL_SURF_RADAR.id),
      makeOwnedEquip(1009, EQ_FIGHTER.id, 0, 7),
      makeOwnedEquip(1010, EQ_FIGHTER.id, 0, 7),
      makeOwnedEquip(1011, EQ_TORP_BOMBER.id, 0, 7),
      makeOwnedEquip(1012, EQ_TORP_BOMBER.id, 0, 7),
      makeOwnedEquip(1013, EQ_DIVE_BOMBER.id, 0, 7),
      makeOwnedEquip(1014, EQ_DIVE_BOMBER.id, 0, 7),
      makeOwnedEquip(1015, EQ_LIGHT_MED_GUN.id),
      makeOwnedEquip(1016, EQ_LIGHT_MED_GUN.id),
      makeOwnedEquip(1017, EQ_SMALL_GUN.id),
      makeOwnedEquip(1018, EQ_SMALL_GUN.id),
      makeOwnedEquip(1019, EQ_SMALL_GUN.id),
      makeOwnedEquip(1020, EQ_SMALL_GUN.id),
    ];

    const archetype: FleetArchetype = {
      id: '2-5-2cv-high-los',
      mapId: '2-5',
      label: '2CV 1CL 3DD',
      shipTypes: ['CV', 'CV', 'CL', 'DD', 'DD', 'DD'],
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
      targetAirPower: 100,
    });

    let totalSaiuns = 0;
    for (const s of plan.ships) {
      let carrierRecons = 0;
      s.slots.forEach((eq, idx) => {
        if (!eq) return;
        if (eq.masterId === EQ_CARRIER_RECON.id) {
          totalSaiuns += 1;
          carrierRecons += 1;
          // Shoukaku / Zuikaku K2 smallest slot is index 3 (size 12)
          expect(idx).toBe(3);
        } else if (eq.masterId === EQ_CARRIER_RECON_II.id) {
          carrierRecons += 1;
        }
      });
      expect(carrierRecons).toBeLessThanOrEqual(1);
    }
    expect(totalSaiuns).toBeLessThanOrEqual(1);
    expect(plan.equipmentMode).toBe('optimize');
    expect(validateEquipmentSetupRules(plan, TEST_CATALOG)).toEqual([]);
  });

  it('never equips 2 Main Guns + 1 Torpedo on shelling/AACI ships while giving night-ci ships 0 Guns + 2-3 Torpedoes', () => {
    const ships: SolveFleetShipInput[] = [
      { ownedShip: makeOwnedShip(1, MASTER_CA.id), masterShip: MASTER_CA, role: 'shelling' },
      { ownedShip: makeOwnedShip(2, MASTER_SENDAI_K2.id), masterShip: MASTER_SENDAI_K2, role: 'shelling' },
      { ownedShip: makeOwnedShip(3, MASTER_DD.id), masterShip: MASTER_DD, role: 'shelling' },
      { ownedShip: makeOwnedShip(4, MASTER_AKIZUKI.id), masterShip: MASTER_AKIZUKI, role: 'aaci' },
      { ownedShip: makeOwnedShip(5, MASTER_SHIGURE_K2.id), masterShip: MASTER_SHIGURE_K2, role: 'night-ci' },
    ];

    const pool: OwnedEquipment[] = [
      makeOwnedEquip(1101, EQ_MED_GUN.id, 4),
      makeOwnedEquip(1102, EQ_MED_GUN.id, 4),
      makeOwnedEquip(1103, EQ_LIGHT_MED_GUN.id, 4),
      makeOwnedEquip(1104, EQ_LIGHT_MED_GUN.id, 4),
      makeOwnedEquip(1105, EQ_SMALL_GUN.id, 4),
      makeOwnedEquip(1106, EQ_SMALL_GUN.id, 4),
      makeOwnedEquip(1107, EQ_HA_GUN_FD.id, 6),
      makeOwnedEquip(1108, EQ_HA_GUN_FD.id, 6),
      makeOwnedEquip(1109, EQ_SMALL_AIR_RADAR.id),
      // Abundant torpedoes that previously tempted the filler loop
      makeOwnedEquip(1110, EQ_TORPEDO.id, 6),
      makeOwnedEquip(1111, EQ_TORPEDO.id, 6),
      makeOwnedEquip(1112, EQ_TORPEDO.id, 6),
      makeOwnedEquip(1113, EQ_TORPEDO.id, 6),
      makeOwnedEquip(1114, EQ_TORPEDO.id, 6),
      makeOwnedEquip(1115, EQ_TORPEDO.id, 6),
      makeOwnedEquip(1116, EQ_RECON_SEAPLANE.id),
      makeOwnedEquip(1117, EQ_RECON_SEAPLANE.id),
      makeOwnedEquip(1118, EQ_STAR_SHELL.id),
    ];

    const archetype: FleetArchetype = {
      id: 'night-integrity',
      mapId: '2-3',
      label: '1CA 1CL 3DD',
      shipTypes: ['CA', 'CL', 'DD', 'DD', 'DD'],
      source: 'curated',
    };

    const plan = solveFleetEquipment({
      mapId: '2-3',
      archetype,
      ships,
      ownedEquipment: pool,
      catalog: TEST_CATALOG,
      hqLevel: 100,
      targetAirPower: 0,
    });

    // Ships 0..3 (DA / AACI) MUST have 0 torpedoes
    for (let i = 0; i < 4; i += 1) {
      const torpCount = plan.ships[i].slots.filter((e) => e?.masterId === EQ_TORPEDO.id).length;
      expect(torpCount).toBe(0);
    }

    // Ship 4 (Shigure K2 night-ci) MUST have 0 main guns and 2-3 torpedoes
    const shigureGuns = plan.ships[4].slots.filter(
      (e) =>
        e?.masterId === EQ_SMALL_GUN.id ||
        e?.masterId === EQ_HA_GUN_FD.id ||
        e?.masterId === EQ_LIGHT_MED_GUN.id,
    ).length;
    const shigureTorps = plan.ships[4].slots.filter((e) => e?.masterId === EQ_TORPEDO.id).length;
    expect(shigureGuns).toBe(0);
    expect(shigureTorps).toBeGreaterThanOrEqual(2);
    expect(shigureTorps).toBeLessThanOrEqual(3);
    expect(validateEquipmentSetupRules(plan, TEST_CATALOG)).toEqual([]);
  });

  it('enforces CLT & Midget Sub rules: Kitakami K2 equips Midget Sub + 2x 15.2cm/OTO and never 20.3cm', () => {
    const ships: SolveFleetShipInput[] = [
      { ownedShip: makeOwnedShip(1, MASTER_KITAKAMI_K2.id), masterShip: MASTER_KITAKAMI_K2, role: 'shelling' },
      { ownedShip: makeOwnedShip(2, MASTER_SENDAI_K2.id), masterShip: MASTER_SENDAI_K2, role: 'shelling' },
    ];

    const pool: OwnedEquipment[] = [
      makeOwnedEquip(1201, EQ_MIDGET_SUB.id),
      makeOwnedEquip(1202, EQ_MIDGET_SUB.id),
      makeOwnedEquip(1203, EQ_MED_GUN.id, 6), // 20.3cm (No.3) — forbidden on CLT!
      makeOwnedEquip(1204, EQ_MED_GUN.id, 6),
      makeOwnedEquip(1205, EQ_OTO_SEC_GUN.id, 4),
      makeOwnedEquip(1206, EQ_LIGHT_MED_GUN.id, 4),
      makeOwnedEquip(1207, EQ_LIGHT_MED_GUN.id, 4),
      makeOwnedEquip(1208, EQ_TORPEDO.id),
      makeOwnedEquip(1209, EQ_SPF.id),
    ];

    const archetype: FleetArchetype = {
      id: 'clt-cl-test',
      mapId: '2-2',
      label: '1CLT 1CL',
      shipTypes: ['CLT', 'CL'],
      source: 'curated',
    };

    const plan = solveFleetEquipment({
      mapId: '2-2',
      archetype,
      ships,
      ownedEquipment: pool,
      catalog: TEST_CATALOG,
      hqLevel: 100,
      targetAirPower: 0,
    });

    const kitakamiIds = plan.ships[0].slots.map((e) => e?.masterId ?? null);
    expect(kitakamiIds).toContain(EQ_MIDGET_SUB.id);
    expect(kitakamiIds).not.toContain(EQ_MED_GUN.id);
    expect(kitakamiIds).not.toContain(EQ_TORPEDO.id);
    const cltGunCount = kitakamiIds.filter(
      (id) => id === EQ_OTO_SEC_GUN.id || id === EQ_LIGHT_MED_GUN.id,
    ).length;
    expect(cltGunCount).toBe(2);

    const sendaiIds = plan.ships[1].slots.map((e) => e?.masterId ?? null);
    expect(sendaiIds).not.toContain(EQ_MIDGET_SUB.id);
    expect(sendaiIds).not.toContain(EQ_SPF.id);
    expect(validateEquipmentSetupRules(plan, TEST_CATALOG)).toEqual([]);
  });

  it('prioritizes 3-piece OASW synergy (Sonar + DCP + DC) on 1-5 for DD and DE', () => {
    const ships: SolveFleetShipInput[] = [
      { ownedShip: makeOwnedShip(1, MASTER_DD.id, { level: 99 }), masterShip: MASTER_DD, role: 'oasw' },
      { ownedShip: makeOwnedShip(2, MASTER_DE.id, { level: 99 }), masterShip: MASTER_DE, role: 'oasw' },
    ];

    const pool: OwnedEquipment[] = [
      makeOwnedEquip(1301, EQ_SONAR_HFDF.id), // +12
      makeOwnedEquip(1302, EQ_SONAR.id),      // +10
      makeOwnedEquip(1303, EQ_DEPTH_CHARGE.id), // id 45 (DCP, +8)
      makeOwnedEquip(1304, EQ_DEPTH_CHARGE.id), // id 45 (DCP, +8)
      makeOwnedEquip(1305, EQ_PURE_DC.id),      // id 226 (DC, +4)
      makeOwnedEquip(1306, EQ_PURE_DC.id),      // id 226 (DC, +4)
    ];

    const archetype: FleetArchetype = {
      id: '1-5-synergy',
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

    for (const shipPlan of plan.ships) {
      const ids = shipPlan.slots.map((e) => e?.masterId);
      expect(ids.some((id) => id === EQ_SONAR_HFDF.id || id === EQ_SONAR.id)).toBe(true);
      expect(ids).toContain(EQ_DEPTH_CHARGE.id);
      expect(ids).toContain(EQ_PURE_DC.id);
      expect(shipPlan.canOasw).toBe(true);
    }
    expect(validateEquipmentSetupRules(plan, TEST_CATALOG)).toEqual([]);
  });

  it('evaluateEquippedFleet preserves player gear, computes accurate stats/routing, and handles duplicate claims safely', () => {
    const ownedEquipment: OwnedEquipment[] = [
      makeOwnedEquip(2001, EQ_HA_GUN_FD.id, 6),
      makeOwnedEquip(2002, EQ_HA_GUN_FD.id, 6),
      makeOwnedEquip(2003, EQ_SMALL_AIR_RADAR.id, 0),
      makeOwnedEquip(2004, EQ_SONAR_HFDF.id, 0),
      makeOwnedEquip(2005, EQ_DEPTH_CHARGE.id, 0),
      makeOwnedEquip(2006, EQ_PURE_DC.id, 0),
      makeOwnedEquip(2007, EQ_TURBINE.id, 0),
    ];

    const ships: SolveFleetShipInput[] = [
      {
        ownedShip: makeOwnedShip(1, MASTER_AKIZUKI.id, {
          hasExSlot: true,
          slotInstanceIds: [2001, 2002, 2003],
          exSlotInstanceId: 2007,
        }),
        masterShip: MASTER_AKIZUKI,
        role: 'aaci',
      },
      {
        ownedShip: makeOwnedShip(2, MASTER_DD.id, {
          hasExSlot: false,
          // Deliberately includes duplicate 2001 to verify graceful warning + skip
          slotInstanceIds: [2004, 2005, 2006, 2001],
        }),
        masterShip: MASTER_DD,
        role: 'oasw',
      },
    ];

    const archetype: FleetArchetype = {
      id: 'user-default-test',
      mapId: '1-5',
      label: '2DD',
      shipTypes: ['DD', 'DD'],
      source: 'curated',
    };

    const plan = evaluateEquippedFleet({
      mapId: '1-5',
      archetype,
      ships,
      ownedEquipment,
      catalog: TEST_CATALOG,
      hqLevel: 100,
      targetAirPower: 0,
    });

    expect(plan.equipmentMode).toBe('keep-equipped');
    expect(plan.notes.some((n) => n.includes('User Default mode'))).toBe(true);
    expect(plan.ships[0].slots.map((e) => e?.instanceId)).toEqual([2001, 2002, 2003]);
    expect(plan.ships[0].exSlot?.instanceId).toBe(2007);
    expect(plan.ships[0].aaciTypes).toContain(1);
    // Ship 2 only has 3 main slots (slotCount=3), gets [2004, 2005, 2006]
    expect(plan.ships[1].slots.map((e) => e?.instanceId)).toEqual([2004, 2005, 2006]);
    expect(plan.ships[1].canOasw).toBe(true);
    expect(plan.ships[1].displayedAsw).toBe(78 + 12 + 8 + 4);
    expect(hasDuplicateEquipment(plan)).toBe(false);
    expect(validateEquipmentSetupRules(plan, TEST_CATALOG)).toEqual([]);
  });

  it('validateEquipmentSetupRules flags Saiun, Carrier Recon, mixed Gun+Torp, illegal slot, and 0-plane violations', () => {
    const saiun1 = makeOwnedEquip(3001, EQ_CARRIER_RECON.id);
    const saiun2 = makeOwnedEquip(3002, EQ_CARRIER_RECON.id);
    const gun1 = makeOwnedEquip(3003, EQ_SMALL_GUN.id);
    const gun2 = makeOwnedEquip(3004, EQ_SMALL_GUN.id);
    const torp1 = makeOwnedEquip(3005, EQ_TORPEDO.id);
    const spf1 = makeOwnedEquip(3006, EQ_SPF.id);
    const radarEx = makeOwnedEquip(3007, EQ_SMALL_SURF_RADAR.id);
    const reconInZeroSlot = makeOwnedEquip(3008, EQ_RECON_SEAPLANE.id);

    const badPlan: FleetCandidatePlan = {
      id: 'invalid-test',
      mapId: '2-5',
      archetypeId: 'test',
      archetypeLabel: 'test',
      ships: [
        {
          ownedShip: makeOwnedShip(1, MASTER_CV.id),
          masterShip: MASTER_CV,
          role: 'carrier',
          slots: [saiun1, saiun2, null, null],
          exSlot: null,
          fighterPower: 0,
          displayedAsw: 0,
          canOasw: false,
          aaciTypes: [],
          effectiveSpeed: 10,
        },
        {
          ownedShip: makeOwnedShip(2, MASTER_DD.id, { hasExSlot: true }),
          masterShip: MASTER_DD,
          role: 'shelling',
          slots: [gun1, gun2, torp1],
          exSlot: radarEx, // Yuudachi K2 cannot equip small radar in exSlot
          fighterPower: 0,
          displayedAsw: 78,
          canOasw: false,
          aaciTypes: [],
          effectiveSpeed: 10,
        },
        {
          ownedShip: makeOwnedShip(3, MASTER_SENDAI_K2.id),
          masterShip: MASTER_SENDAI_K2,
          role: 'shelling',
          slots: [spf1, null, null], // Sendai K2 cannot equip SPF
          exSlot: null,
          fighterPower: 0,
          displayedAsw: 80,
          canOasw: false,
          aaciTypes: [],
          effectiveSpeed: 10,
        },
        {
          ownedShip: makeOwnedShip(4, MASTER_KITAKAMI_K2.id),
          masterShip: MASTER_KITAKAMI_K2,
          role: 'shelling',
          slots: [reconInZeroSlot, null, null], // 0-plane slot + cannot equip recon
          exSlot: null,
          fighterPower: 0,
          displayedAsw: 68,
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
        mapId: '2-5',
        summary: {} as FleetCandidatePlan['routing']['summary'],
        bossReachProbability: 0,
        routes: [],
        guaranteedBoss: false,
      },
      nodeFormations: {},
      notes: [],
    };

    const violations = validateEquipmentSetupRules(badPlan, TEST_CATALOG);
    expect(violations.some((v) => v.includes('Saiun'))).toBe(true);
    expect(violations.some((v) => v.includes('Carrier Recons'))).toBe(true);
    expect(violations.some((v) => v.includes('Main Guns') && v.includes('Torpedoes'))).toBe(true);
    expect(violations.some((v) => v.includes('Reinforcement Expansion'))).toBe(true);
    expect(violations.some((v) => v.includes('cannot equip'))).toBe(true);
    expect(violations.some((v) => v.includes('0-plane slot'))).toBe(true);
  });
});

describe('Phase 8 — Smart Equipment Rules & Real Catalog Verification', () => {
  async function loadRealMasterCatalog() {
    const fsModuleId = 'node:fs/promises';
    const fs = (await import(/* @vite-ignore */ fsModuleId)) as {
      readFile: (path: URL, encoding: 'utf8') => Promise<string>;
    };
    const [ships, equipment] = await Promise.all([
      fs.readFile(new URL('../../../public/vendor/master-ships.json', import.meta.url), 'utf8').then(
        (raw) => JSON.parse(raw) as MasterShip[],
      ),
      fs.readFile(new URL('../../../public/vendor/master-equipment.json', import.meta.url), 'utf8').then(
        (raw) => JSON.parse(raw) as MasterEquipment[],
      ),
    ]);
    return createMasterCatalog(ships, equipment);
  }

  function reqShip(catalog: ReturnType<typeof createMasterCatalog>, id: number): MasterShip {
    const ship = catalog.shipsById.get(id);
    if (!ship) throw new Error(`Missing real master ship ${id}`);
    return ship;
  }

  function reqEquip(catalog: ReturnType<typeof createMasterCatalog>, id: number): MasterEquipment {
    const equip = catalog.equipmentById.get(id);
    if (!equip) throw new Error(`Missing real master equipment ${id}`);
    return equip;
  }

  it('enforces max 1 radar per ship across main slots and ExSlot on 4/5-slot ships', async () => {
    const catalog = await loadRealMasterCatalog();
    const akizukiK2 = reqShip(catalog, 963);
    const shigureK3 = reqShip(catalog, 961);
    const testeKai = reqShip(catalog, 372);
    const yuubariK2T = reqShip(catalog, 623);

    const ships: SolveFleetShipInput[] = [
      { ownedShip: makeOwnedShip(1, akizukiK2.id, { hasExSlot: true }), masterShip: akizukiK2, role: 'aaci' },
      { ownedShip: makeOwnedShip(2, shigureK3.id, { hasExSlot: true }), masterShip: shigureK3, role: 'shelling' },
      { ownedShip: makeOwnedShip(3, testeKai.id, { hasExSlot: true }), masterShip: testeKai, role: 'transport' },
      { ownedShip: makeOwnedShip(4, yuubariK2T.id, { hasExSlot: true }), masterShip: yuubariK2T, role: 'shelling' },
    ];

    const pool: OwnedEquipment[] = [
      // Flood of radars across small/large/air/surface categories
      makeOwnedEquip(101, 278, 5), // SK Radar
      makeOwnedEquip(102, 278, 5),
      makeOwnedEquip(103, 315, 0), // SG Radar (Initial Model)
      makeOwnedEquip(104, 315, 0),
      makeOwnedEquip(105, 106, 0), // Type 13 Air Radar Kai
      makeOwnedEquip(106, 106, 0),
      makeOwnedEquip(107, 29, 0),  // Type 33 Surface Radar
      makeOwnedEquip(108, 28, 4),  // Type 22 Surface Radar
      makeOwnedEquip(109, 28, 4),
      makeOwnedEquip(110, 31, 0),  // Type 32 Surface Radar
      makeOwnedEquip(111, 124, 0), // FuMO25
      makeOwnedEquip(112, 122, 4), // 10cm+AAFD
      makeOwnedEquip(113, 122, 4),
      makeOwnedEquip(114, 122, 4),
      makeOwnedEquip(115, 122, 4),
      makeOwnedEquip(116, 139, 0), // 15.2cm Kai
      makeOwnedEquip(117, 139, 0),
      makeOwnedEquip(118, 41, 0),  // Type A Kouhyouteki
      makeOwnedEquip(119, 131, 0), // 25mm CDMG
      makeOwnedEquip(120, 129, 0), // Skilled Lookouts
    ];

    const archetype: FleetArchetype = {
      id: 'radar-cap-test',
      mapId: '2-5',
      label: 'AV CL 2DD',
      shipTypes: ['DD', 'DD', 'AV', 'CL'],
      losRequirement: { cn: 1, minLos: 60 }, // Deliberately high to pressure Pass 4
      source: 'curated',
    };

    const plan = solveFleetEquipment({
      mapId: '2-5',
      archetype,
      ships,
      ownedEquipment: pool,
      catalog,
      hqLevel: 100,
      targetAirPower: 0,
    });

    const radarTypes = new Set([12, 13, 93, 51]);
    for (const s of plan.ships) {
      const allEq = [...s.slots, s.exSlot].filter((e): e is OwnedEquipment => e !== null);
      const radarCount = allEq.filter((e) => radarTypes.has(reqEquip(catalog, e.masterId).type)).length;
      expect(radarCount, `${s.masterShip.name} exceeded 1 radar`).toBeLessThanOrEqual(1);
    }
    expect(validateEquipmentSetupRules(plan, catalog)).toEqual([]);
  });

  it('activates authentic AACI on Akizuki K2, Maya K2, and Atlanta Kai using real master catalog', async () => {
    const catalog = await loadRealMasterCatalog();
    const akizukiK2 = reqShip(catalog, 963);
    const mayaK2 = reqShip(catalog, 428);
    const atlantaKai = reqShip(catalog, 696);

    const ships: SolveFleetShipInput[] = [
      { ownedShip: makeOwnedShip(1, akizukiK2.id, { hasExSlot: true }), masterShip: akizukiK2, role: 'aaci' },
      { ownedShip: makeOwnedShip(2, mayaK2.id, { hasExSlot: true }), masterShip: mayaK2, role: 'aaci' },
      { ownedShip: makeOwnedShip(3, atlantaKai.id, { hasExSlot: true }), masterShip: atlantaKai, role: 'aaci' },
    ];

    const pool: OwnedEquipment[] = [
      makeOwnedEquip(201, 122, 4), // 10cm+AAFD
      makeOwnedEquip(202, 122, 4),
      makeOwnedEquip(203, 50, 6),  // 20.3cm (No.3)
      makeOwnedEquip(204, 172, 0), // 5inch Twin Gun Mount Mk.28 mod.2 (HA built-in AAFD sec gun)
      makeOwnedEquip(205, 25, 0),  // Type 0 Recon Seaplane
      makeOwnedEquip(206, 131, 0), // 25mm CDMG
      makeOwnedEquip(207, 173, 0), // Bofors 40mm Quad
      makeOwnedEquip(208, 363, 0), // GFCS Mk.37 + 5inch DP CD
      makeOwnedEquip(209, 362, 0), // 5inch DP CD
      makeOwnedEquip(210, 278, 5), // SK Radar
      makeOwnedEquip(211, 315, 0), // SG Radar
      makeOwnedEquip(212, 106, 0), // Type 13 Air Radar Kai
    ];

    const archetype: FleetArchetype = {
      id: 'real-aaci-test',
      mapId: '4-5',
      label: 'AACI Specialists',
      shipTypes: ['DD', 'CA', 'CL'],
      source: 'curated',
    };

    const plan = solveFleetEquipment({
      mapId: '4-5',
      archetype,
      ships,
      ownedEquipment: pool,
      catalog,
      hqLevel: 100,
      targetAirPower: 150,
    });

    const radarTypes = new Set([12, 13, 93, 51]);
    // Akizuki K2: AACI #1 with <= 1 radar
    expect(plan.ships[0].aaciTypes).toContain(1);
    expect(
      [...plan.ships[0].slots, plan.ships[0].exSlot].filter(
        (e) => e && radarTypes.has(reqEquip(catalog, e.masterId).type),
      ).length,
    ).toBeLessThanOrEqual(1);

    // Maya K2: AACI #10, keeps main gun + recon + air radar + concentrated AA gun
    expect(plan.ships[1].aaciTypes).toContain(10);
    expect(plan.ships[1].slots.some((e) => e?.masterId === 50)).toBe(true);
    expect(plan.ships[1].slots.some((e) => e?.masterId === 25)).toBe(true);

    // Atlanta Kai: AACI #38, #40, or #41
    expect(plan.ships[2].aaciTypes.some((t) => [38, 40, 41].includes(t))).toBe(true);

    expect(validateEquipmentSetupRules(plan, catalog)).toEqual([]);
  });

  it('gives unconditional OASW ships full ASW trio on 1-5/7-1 and hybrid 1-sonar + 2 guns on 4-4', async () => {
    const catalog = await loadRealMasterCatalog();
    const johnstonKai = reqShip(catalog, 689);
    const samuelMk2 = reqShip(catalog, 920);
    const tatsutaK2 = reqShip(catalog, 478);

    const makeOaswPool = (): OwnedEquipment[] => [
      makeOwnedEquip(301, 47, 2),  // Type 3 Active Sonar
      makeOwnedEquip(302, 47, 2),
      makeOwnedEquip(303, 47, 2),
      makeOwnedEquip(304, 377, 0), // RUR-4A DCP
      makeOwnedEquip(305, 45, 2),  // Type 3 DCP
      makeOwnedEquip(306, 45, 2),
      makeOwnedEquip(307, 488, 0), // Type 2 DC Kai 2 (pure DC)
      makeOwnedEquip(308, 226, 0), // Type 95 DC (pure DC)
      makeOwnedEquip(309, 226, 0),
      makeOwnedEquip(310, 122, 4), // 10cm+AAFD
      makeOwnedEquip(311, 122, 4),
      makeOwnedEquip(312, 139, 2), // 15.2cm Kai
      makeOwnedEquip(313, 139, 2),
    ];

    for (const mapId of ['1-5', '7-1'] as const) {
      const plan = solveFleetEquipment({
        mapId,
        archetype: {
          id: `${mapId}-oasw-trio`,
          mapId,
          label: '1CL 2DD',
          shipTypes: ['CL', 'DD', 'DD'],
          source: 'curated',
        },
        ships: [
          { ownedShip: makeOwnedShip(1, tatsutaK2.id, { level: 99 }), masterShip: tatsutaK2, role: 'oasw' },
          { ownedShip: makeOwnedShip(2, johnstonKai.id, { level: 99 }), masterShip: johnstonKai, role: 'oasw' },
          { ownedShip: makeOwnedShip(3, samuelMk2.id, { level: 99 }), masterShip: samuelMk2, role: 'oasw' },
        ],
        ownedEquipment: makeOaswPool(),
        catalog,
        hqLevel: 100,
        targetAirPower: 0,
      });

      for (const s of plan.ships) {
        const eqs = s.slots.map((e) => (e ? reqEquip(catalog, e.masterId) : null));
        expect(eqs.some((m) => m?.type === 14)).toBe(true); // Small Sonar
        expect(eqs.some((m) => m?.isDCProjector === true)).toBe(true); // DCP
        expect(eqs.some((m) => m?.isDCOnly === true)).toBe(true); // Pure DC
        expect(s.canOasw).toBe(true);
      }
      expect(validateEquipmentSetupRules(plan, catalog)).toEqual([]);
    }

    // Surface map 4-4: hybrid Johnston Kai equips 1x Active Small Sonar + 2x Main Gun
    const plan44 = solveFleetEquipment({
      mapId: '4-4',
      archetype: {
        id: '4-4-hybrid',
        mapId: '4-4',
        label: '1DD Hybrid',
        shipTypes: ['DD'],
        source: 'curated',
      },
      ships: [
        { ownedShip: makeOwnedShip(1, johnstonKai.id, { level: 99 }), masterShip: johnstonKai, role: 'oasw' },
      ],
      ownedEquipment: makeOaswPool(),
      catalog,
      hqLevel: 100,
      targetAirPower: 0,
    });

    const johnstonEqs = plan44.ships[0].slots
      .filter((e): e is OwnedEquipment => e !== null)
      .map((e) => reqEquip(catalog, e.masterId));
    expect(johnstonEqs.filter((m) => m.type === 14).length).toBe(1);
    expect(johnstonEqs.filter((m) => m.type === 1).length).toBe(2);
    expect(johnstonEqs.filter((m) => m.type === 15).length).toBe(0);
    expect(validateEquipmentSetupRules(plan44, catalog)).toEqual([]);
  });

  it('enforces exact Midget Sub rules across special CL/CAV/AV/CLT remodels', async () => {
    const catalog = await loadRealMasterCatalog();
    const midgetSub = reqEquip(catalog, 41);
    const capableIds = [506, 668, 623, 348, 119]; // Mogami K2T, Yahagi K2B, Yuubari K2T, Mizuho Kai, Kitakami K2
    const excludedAvIds = [372, 450]; // Commandant Teste Kai, Akitsushima Kai

    for (const id of excludedAvIds) {
      const av = reqShip(catalog, id);
      expect(canShipEquipItem(av, midgetSub)).toBe(false);
    }

    const ships: SolveFleetShipInput[] = [
      ...capableIds.map((id, i) => ({
        ownedShip: makeOwnedShip(i + 1, id),
        masterShip: reqShip(catalog, id),
        role: 'shelling' as const,
      })),
      ...excludedAvIds.map((id, i) => ({
        ownedShip: makeOwnedShip(10 + i, id),
        masterShip: reqShip(catalog, id),
        role: 'transport' as const,
      })),
    ];

    const pool: OwnedEquipment[] = [
      // Give plenty of Midget Subs to verify strictly 1 per capable ship and 0 on excluded AVs
      ...Array.from({ length: 10 }, (_, i) => makeOwnedEquip(401 + i, 41, 0)),
      makeOwnedEquip(420, 50, 4),
      makeOwnedEquip(421, 50, 4),
      makeOwnedEquip(422, 139, 0),
      makeOwnedEquip(423, 139, 0),
      makeOwnedEquip(424, 139, 0),
      makeOwnedEquip(425, 139, 0),
      makeOwnedEquip(426, 25, 0),
      makeOwnedEquip(427, 25, 0),
    ];

    const plan = solveFleetEquipment({
      mapId: '2-2',
      archetype: {
        id: 'midget-sub-matrix',
        mapId: '2-2',
        label: 'Midget Sub Matrix',
        shipTypes: ships.map((s) => s.masterShip.type),
        source: 'curated',
      },
      ships,
      ownedEquipment: pool,
      catalog,
      hqLevel: 100,
      targetAirPower: 0,
    });

    for (let i = 0; i < capableIds.length; i += 1) {
      const count = plan.ships[i].slots.filter((e) => e?.masterId === 41).length;
      expect(count, `${plan.ships[i].masterShip.name} should equip exactly 1 Midget Sub`).toBe(1);
    }
    for (let i = capableIds.length; i < ships.length; i += 1) {
      const count = plan.ships[i].slots.filter((e) => e?.masterId === 41).length;
      expect(count, `${plan.ships[i].masterShip.name} must equip 0 Midget Subs`).toBe(0);
    }
    expect(validateEquipmentSetupRules(plan, catalog)).toEqual([]);
  });

  it('enforces Kai Ni+ exotic restrictions, preserves BB/CL main guns on carrier maps, CV ExSlot deck personnel, and LARGE_RADAR_II rules', async () => {
    const catalog = await loadRealMasterCatalog();
    const yuubariK2T = reqShip(catalog, 623);
    const iseK2 = reqShip(catalog, 553);
    const yamatoK2 = reqShip(catalog, 911);
    const yahagiK2B = reqShip(catalog, 668);
    const kagaK2 = reqShip(catalog, 698);
    const algerieKai = reqShip(catalog, 1056);
    const testeKai = reqShip(catalog, 372);
    const duplexRadar = reqEquip(catalog, 460); // type 93 LARGE_RADAR_II

    // LARGE_RADAR_II allowed on Yamato K2 main & ExSlot, forbidden on Algérie Kai (CA) and Commandant Teste Kai (AV)
    expect(canShipEquipItem(yamatoK2, duplexRadar, false)).toBe(true);
    expect(canShipEquipItem(yamatoK2, duplexRadar, true)).toBe(true);
    expect(canShipEquipItem(algerieKai, duplexRadar, false)).toBe(false);
    expect(canShipEquipItem(testeKai, duplexRadar, false)).toBe(false);

    // Solve combined fleet scenario on 4-5 with high air target
    const ships: SolveFleetShipInput[] = [
      { ownedShip: makeOwnedShip(1, yamatoK2.id, { hasExSlot: true }), masterShip: yamatoK2, role: 'shelling' },
      { ownedShip: makeOwnedShip(2, kagaK2.id, { hasExSlot: true }), masterShip: kagaK2, role: 'carrier' },
      { ownedShip: makeOwnedShip(3, iseK2.id), masterShip: iseK2, role: 'shelling' },
      { ownedShip: makeOwnedShip(4, yahagiK2B.id, { hasExSlot: true }), masterShip: yahagiK2B, role: 'shelling' },
      { ownedShip: makeOwnedShip(5, yuubariK2T.id), masterShip: yuubariK2T, role: 'shelling' },
    ];

    const pool: OwnedEquipment[] = [
      makeOwnedEquip(501, 9, 0),   // 46cm
      makeOwnedEquip(502, 9, 0),
      makeOwnedEquip(503, 9, 0),
      makeOwnedEquip(504, 9, 0),
      makeOwnedEquip(505, 9, 0),
      makeOwnedEquip(506, 139, 0), // 15.2cm Kai
      makeOwnedEquip(507, 139, 0),
      makeOwnedEquip(508, 139, 0),
      makeOwnedEquip(509, 139, 0),
      makeOwnedEquip(510, 50, 0),  // 20.3cm
      makeOwnedEquip(511, 50, 0),
      makeOwnedEquip(512, 41, 0),  // Midget Sub
      makeOwnedEquip(513, 41, 0),
      makeOwnedEquip(514, 165, 0, 7), // SPF
      makeOwnedEquip(515, 165, 0, 7),
      makeOwnedEquip(516, 165, 0, 7),
      makeOwnedEquip(517, 22, 0, 7),  // Prototype Reppuu Late Model
      makeOwnedEquip(518, 53, 0, 7),  // Reppuu Model 11
      makeOwnedEquip(519, 110, 0, 7), // Reppuu (601)
      makeOwnedEquip(520, 79, 0, 7),  // Zuiun (634)
      makeOwnedEquip(521, 26, 0, 7),  // Zuiun
      makeOwnedEquip(522, 52, 0, 7),  // Ryuusei Kai
      makeOwnedEquip(523, 57, 0, 7),  // Suisei Model 12A
      makeOwnedEquip(524, 54, 0),     // Saiun
      makeOwnedEquip(525, 478, 0),    // Skilled Deck Personnel + Aviation Maintenance Hands
      makeOwnedEquip(526, 460, 2),    // 15m Duplex Rangefinder
      makeOwnedEquip(527, 278, 0),    // SK Radar
      makeOwnedEquip(528, 315, 0),    // SG Radar
      makeOwnedEquip(529, 131, 0),    // 25mm CDMG
      makeOwnedEquip(530, 102, 0),    // Night Recon
    ];

    const plan = solveFleetEquipment({
      mapId: '4-5',
      archetype: {
        id: 'exotic-4-5',
        mapId: '4-5',
        label: 'Exotic K2 Test',
        shipTypes: ['FBB', 'CV', 'BBV', 'CL', 'CL'],
        losRequirement: { cn: 2, minLos: 40 },
        source: 'curated',
      },
      ships,
      ownedEquipment: pool,
      catalog,
      hqLevel: 100,
      targetAirPower: 280,
    });

    const yamatoPlan = plan.ships[0];
    const kagaPlan = plan.ships[1];
    const isePlan = plan.ships[2];
    const yahagiPlan = plan.ships[3];
    const yuubariPlan = plan.ships[4];

    // Yamato K2 and Yahagi K2B MUST keep 2 main guns despite high Air Power target
    expect(yamatoPlan.slots.filter((e) => e && reqEquip(catalog, e.masterId).type === 3).length).toBeGreaterThanOrEqual(2);
    expect(yahagiPlan.slots.filter((e) => e && reqEquip(catalog, e.masterId).type === 2).length).toBeGreaterThanOrEqual(2);

    // Kaga K2: zero radars in non-zero plane slots + Skilled Deck Personnel in ExSlot
    const radarTypes = new Set([12, 13, 93, 51]);
    kagaPlan.slots.forEach((e, idx) => {
      if (e && (kagaK2.slots[idx] ?? 0) > 0) {
        expect(radarTypes.has(reqEquip(catalog, e.masterId).type)).toBe(false);
      }
    });
    expect(kagaPlan.exSlot?.masterId).toBe(478);

    // Ise K2: no large main gun in slots 3-5 (indices 2..4); equips fighter or Zuiun in plane slots
    for (const idx of [2, 3, 4]) {
      const e = isePlan.slots[idx];
      if (e) {
        const m = reqEquip(catalog, e.masterId);
        expect([2, 3]).not.toContain(m.type);
      }
    }
    expect(
      isePlan.slots.some((e) => e && [6, 7, 11].includes(reqEquip(catalog, e.masterId).type)),
    ).toBe(true);

    // Yuubari K2T: slot 4 (index 3) excludes [1,2,5,22]; slot 5 (index 4) onlyEquip [12,21,43]
    const ySlot4 = yuubariPlan.slots[3];
    if (ySlot4) {
      expect([1, 2, 5, 22]).not.toContain(reqEquip(catalog, ySlot4.masterId).type);
    }
    const ySlot5 = yuubariPlan.slots[4];
    if (ySlot5) {
      expect([12, 21, 43]).toContain(reqEquip(catalog, ySlot5.masterId).type);
    }

    expect(validateEquipmentSetupRules(plan, catalog)).toEqual([]);

    // Deliberate rule violations flagged by validateEquipmentSetupRules
    const badPlan: FleetCandidatePlan = {
      ...plan,
      ships: [
        {
          ...yamatoPlan,
          slots: [
            makeOwnedEquip(901, 460), // LARGE_RADAR_II
            makeOwnedEquip(902, 278), // SK Radar (2nd radar violation!)
            makeOwnedEquip(903, 9),
            null,
            null,
          ],
          exSlot: null,
        },
        {
          ...yahagiPlan,
          slots: [
            makeOwnedEquip(904, 41), // Midget sub #1
            makeOwnedEquip(905, 41), // Midget sub #2 (violation!)
            null,
            null,
          ],
          exSlot: null,
        },
        {
          ...kagaPlan,
          slots: [
            makeOwnedEquip(906, 278), // Radar in non-zero plane slot [20] (violation!)
            null,
            null,
            null,
            null,
          ],
          exSlot: null,
        },
        {
          ...yuubariPlan,
          slots: [
            null,
            null,
            null,
            makeOwnedEquip(907, 50), // 20.3cm excluded in slot 4!
            makeOwnedEquip(908, 139), // 15.2cm forbidden in slot 5 (onlyEquip [12,21,43])!
          ],
          exSlot: null,
        },
      ],
    };

    const violations = validateEquipmentSetupRules(badPlan, catalog);
    expect(violations.some((v) => v.toLowerCase().includes('radars'))).toBe(true);
    expect(violations.some((v) => v.includes('Midget Sub'))).toBe(true);
    expect(violations.some((v) => v.toLowerCase().includes('radar') && v.includes('plane slot'))).toBe(true);
    expect(violations.filter((v) => v.includes('Yuubari Kai 2 Toku')).length).toBeGreaterThanOrEqual(2);
  });

  it('proactively equips anti-installation gear (WG42, Amphib Tank, Anti-Install DLC, Type 3 Shell) on 4-5 and 6-4', async () => {
    const catalog = await loadRealMasterCatalog();
    const mogamiK2T = reqShip(catalog, 506); // CAV
    const yuubariK2T = reqShip(catalog, 623); // CL (5 slots)
    const murasameK2 = reqShip(catalog, 498); // DD (DLC-capable)
    const shigureK3 = reqShip(catalog, 961); // DD

    const pool: OwnedEquipment[] = [
      makeOwnedEquip(3001, 50, 6),  // 20.3cm No.3
      makeOwnedEquip(3002, 50, 6),
      makeOwnedEquip(3003, 139, 6), // 15.2cm Kai
      makeOwnedEquip(3004, 139, 6),
      makeOwnedEquip(3005, 2, 6),   // 12.7cm Twin
      makeOwnedEquip(3006, 2, 6),
      makeOwnedEquip(3007, 2, 6),
      makeOwnedEquip(3008, 2, 6),
      makeOwnedEquip(3009, 35, 0),  // Type 3 Shell
      makeOwnedEquip(3010, 126, 0), // WG42
      makeOwnedEquip(3011, 167, 0), // Type 2 Amphibious Tank
      makeOwnedEquip(3012, 166, 0), // Daihatsu (Type 89)
      makeOwnedEquip(3013, 25, 0),  // Type 0 Recon
      makeOwnedEquip(3014, 41, 0),  // Midget Sub
    ];

    const ships: SolveFleetShipInput[] = [
      { ownedShip: makeOwnedShip(1, mogamiK2T.id), masterShip: mogamiK2T, role: 'shelling' },
      { ownedShip: makeOwnedShip(2, yuubariK2T.id), masterShip: yuubariK2T, role: 'shelling' },
      { ownedShip: makeOwnedShip(3, murasameK2.id), masterShip: murasameK2, role: 'shelling' },
      { ownedShip: makeOwnedShip(4, shigureK3.id), masterShip: shigureK3, role: 'shelling' },
    ];

    for (const mapId of ['4-5', '6-4'] as const) {
      const plan = solveFleetEquipment({
        mapId,
        archetype: {
          id: `anti-install-${mapId}`,
          mapId,
          label: 'Anti-Install Test',
          shipTypes: ['CAV', 'CL', 'DD', 'DD'],
          source: 'curated',
        },
        ships,
        ownedEquipment: pool,
        catalog,
        hqLevel: 120,
        targetAirPower: 0,
      });

      const equippedMasterIds = new Set(
        plan.ships.flatMap((s) =>
          [...s.slots, s.exSlot].filter((e): e is OwnedEquipment => e !== null).map((e) => e.masterId),
        ),
      );
      expect(equippedMasterIds.has(35), `${mapId} should equip Type 3 Shell`).toBe(true);
      expect(
        equippedMasterIds.has(126) || equippedMasterIds.has(167) || equippedMasterIds.has(166),
        `${mapId} should equip WG42 / Amphib Tank / Type 89 Daihatsu`,
      ).toBe(true);
      expect(validateEquipmentSetupRules(plan, catalog)).toEqual([]);
    }
  });

  it('equips Midget Sub on 4/5-slot CLs (Yuubari K2T, Yahagi K2B) even on 7-1 sub-boss map', async () => {
    const catalog = await loadRealMasterCatalog();
    const yuubariK2T = reqShip(catalog, 623);
    const yahagiK2B = reqShip(catalog, 668);

    const pool: OwnedEquipment[] = [
      makeOwnedEquip(3101, 41), // Midget Sub
      makeOwnedEquip(3102, 41), // Midget Sub
      makeOwnedEquip(3103, 47), // Sonar
      makeOwnedEquip(3104, 47),
      makeOwnedEquip(3105, 45), // DCP
      makeOwnedEquip(3106, 45),
      makeOwnedEquip(3107, 226), // DC
      makeOwnedEquip(3108, 226),
      makeOwnedEquip(3109, 139), // 15.2cm
      makeOwnedEquip(3110, 139),
    ];

    const plan = solveFleetEquipment({
      mapId: '7-1',
      archetype: {
        id: '7-1-cl-midget',
        mapId: '7-1',
        label: '7-1 CL Midget Sub',
        shipTypes: ['CL', 'CL'],
        preferredRoles: ['oasw', 'oasw'],
        source: 'curated',
      },
      ships: [
        { ownedShip: makeOwnedShip(1, yuubariK2T.id, { level: 99, aswMod: 4 }), masterShip: yuubariK2T, role: 'oasw' },
        { ownedShip: makeOwnedShip(2, yahagiK2B.id, { level: 99, aswMod: 4 }), masterShip: yahagiK2B, role: 'oasw' },
      ],
      ownedEquipment: pool,
      catalog,
      hqLevel: 120,
      targetAirPower: 0,
    });

    for (const s of plan.ships) {
      expect(
        s.slots.some((e) => e?.masterId === 41),
        `${s.masterShip.name} should equip Midget Sub on 7-1`,
      ).toBe(true);
    }
    expect(validateEquipmentSetupRules(plan, catalog)).toEqual([]);
  });

  it('proactively equips 1x Star Shell fleet-wide on night-battle-focus map 5-3', async () => {
    const catalog = await loadRealMasterCatalog();
    const yahagiK2B = reqShip(catalog, 668);
    const shigureK3 = reqShip(catalog, 961);
    const mogamiK2T = reqShip(catalog, 506);

    const pool: OwnedEquipment[] = [
      makeOwnedEquip(3201, 101), // Star Shell #1
      makeOwnedEquip(3202, 101), // Star Shell #2 (should only equip 1 fleet-wide)
      makeOwnedEquip(3203, 50),
      makeOwnedEquip(3204, 50),
      makeOwnedEquip(3205, 139),
      makeOwnedEquip(3206, 139),
      makeOwnedEquip(3207, 2),
      makeOwnedEquip(3208, 2),
      makeOwnedEquip(3209, 25),
      makeOwnedEquip(3210, 41),
    ];

    const plan = solveFleetEquipment({
      mapId: '5-3',
      archetype: {
        id: '5-3-night',
        mapId: '5-3',
        label: '5-3 Night Battle',
        shipTypes: ['CAV', 'CL', 'DD'],
        source: 'curated',
      },
      ships: [
        { ownedShip: makeOwnedShip(1, mogamiK2T.id), masterShip: mogamiK2T, role: 'shelling' },
        { ownedShip: makeOwnedShip(2, yahagiK2B.id), masterShip: yahagiK2B, role: 'shelling' },
        { ownedShip: makeOwnedShip(3, shigureK3.id), masterShip: shigureK3, role: 'shelling' },
      ],
      ownedEquipment: pool,
      catalog,
      hqLevel: 120,
      targetAirPower: 0,
    });

    const starShellCount = plan.ships.reduce(
      (sum, s) => sum + [...s.slots, s.exSlot].filter((e) => e?.masterId === 101).length,
      0,
    );
    expect(starShellCount).toBe(1);
    expect(validateEquipmentSetupRules(plan, catalog)).toEqual([]);
  });

  it('createSpecialTouchVariantPlan reorders Yamato+Musashi (Echelon 4) and Nelson (Double Line 2) and skips already-configured plans', async () => {
    const catalog = await loadRealMasterCatalog();
    const yamatoK2 = reqShip(catalog, 911);
    const musashiK2 = reqShip(catalog, 546);
    const nelsonKai = reqShip(catalog, 576);
    const mogamiK2T = reqShip(catalog, 506);
    const yahagiK2B = reqShip(catalog, 668);
    const shigureK3 = reqShip(catalog, 961);
    const murasameK2 = reqShip(catalog, 498);

    const yamatoBase = solveFleetEquipment({
      mapId: '5-5',
      archetype: {
        id: '5-5-yamato-test',
        mapId: '5-5',
        label: '5-5 Yamato Touch Test',
        shipTypes: ['DD', 'BB', 'FBB', 'CAV', 'CL', 'DD'],
        source: 'curated',
      },
      ships: [
        { ownedShip: makeOwnedShip(1, shigureK3.id), masterShip: shigureK3, role: 'shelling' },
        { ownedShip: makeOwnedShip(2, musashiK2.id), masterShip: musashiK2, role: 'shelling' },
        { ownedShip: makeOwnedShip(3, yamatoK2.id), masterShip: yamatoK2, role: 'shelling' },
        { ownedShip: makeOwnedShip(4, mogamiK2T.id), masterShip: mogamiK2T, role: 'shelling' },
        { ownedShip: makeOwnedShip(5, yahagiK2B.id), masterShip: yahagiK2B, role: 'shelling' },
        { ownedShip: makeOwnedShip(6, murasameK2.id), masterShip: murasameK2, role: 'shelling' },
      ],
      ownedEquipment: [],
      catalog,
      hqLevel: 120,
      targetAirPower: 0,
    });

    const yamatoTouch = createSpecialTouchVariantPlan(yamatoBase, '5-5', { catalog });
    expect(yamatoTouch).not.toBeNull();
    expect(yamatoTouch!.ships[0]!.masterShip.id).toBe(911); // Yamato K2 flagship
    expect(yamatoTouch!.ships[1]!.masterShip.id).toBe(546); // Musashi K2 slot 2
    expect(yamatoTouch!.nodeFormations.S).toBe(4); // Echelon at 5-5 boss S
    // Applying again when already configured returns null
    expect(createSpecialTouchVariantPlan(yamatoTouch!, '5-5', { catalog })).toBeNull();

    const nelsonBase = solveFleetEquipment({
      mapId: '6-5',
      archetype: {
        id: '6-5-nelson-test',
        mapId: '6-5',
        label: '6-5 Nelson Touch Test',
        shipTypes: ['DD', 'CAV', 'BB', 'CL', 'DD', 'DD'],
        source: 'curated',
      },
      ships: [
        { ownedShip: makeOwnedShip(10, shigureK3.id), masterShip: shigureK3, role: 'shelling' },
        { ownedShip: makeOwnedShip(11, mogamiK2T.id), masterShip: mogamiK2T, role: 'shelling' },
        { ownedShip: makeOwnedShip(12, nelsonKai.id), masterShip: nelsonKai, role: 'shelling' },
        { ownedShip: makeOwnedShip(13, yahagiK2B.id), masterShip: yahagiK2B, role: 'shelling' },
        { ownedShip: makeOwnedShip(14, murasameK2.id), masterShip: murasameK2, role: 'shelling' },
        { ownedShip: makeOwnedShip(15, 498), masterShip: murasameK2, role: 'shelling' },
      ],
      ownedEquipment: [],
      catalog,
      hqLevel: 120,
      targetAirPower: 0,
    });

    const nelsonTouch = createSpecialTouchVariantPlan(nelsonBase, '6-5', { catalog });
    expect(nelsonTouch).not.toBeNull();
    expect(nelsonTouch!.ships[0]!.masterShip.id).toBe(576); // Nelson Kai flagship
    expect(['CV', 'CVL', 'CVB', 'SS', 'SSV']).not.toContain(nelsonTouch!.ships[2]!.masterShip.type);
    expect(['CV', 'CVL', 'CVB', 'SS', 'SSV']).not.toContain(nelsonTouch!.ships[4]!.masterShip.type);
    expect(nelsonTouch!.nodeFormations.M).toBe(2); // Double Line at 6-5 boss M
  });
});



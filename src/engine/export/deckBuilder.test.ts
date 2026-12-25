import { describe, expect, it } from 'vitest';
import { createEnemyCompsCatalog } from '../../data/enemyComps';
import type { MasterShip } from '../../data/masterData';
import type { OwnedEquipment, OwnedShip } from '../../types/domain';
import type { EquippedShipPlan, FleetCandidatePlan } from '../optimizer/types';
import { exportToDeckBuilderJson, exportToSimulatorJson } from './deckBuilder';

function makeMasterShip(id: number, name: string, type: string, slotCount: number): MasterShip {
  return {
    id,
    name,
    nameJP: name,
    type,
    stypeId: 2,
    sclass: 1,
    isAbyssal: false,
    hp: 30,
    hpMax: 45,
    fp: 50,
    fpBase: 10,
    tp: 80,
    tpBase: 20,
    aa: 60,
    aaBase: 15,
    ar: 50,
    arBase: 15,
    ev: 80,
    evBase: 40,
    asw: 70,
    aswBase: 30,
    los: 40,
    losBase: 15,
    luck: 20,
    luckMax: 79,
    range: 1,
    speed: 10,
    slots: Array.from({ length: slotCount }, () => 0),
    slotCount,
    fuel: 15,
    ammo: 20,
    nextId: null,
    prevId: null,
    nextLevel: null,
  };
}

function makeEquip(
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

function makeShipPlan(
  index: number,
  masterId: number,
  level: number,
  luck: number,
  slots: Array<OwnedEquipment | null>,
  exSlot: OwnedEquipment | null = null,
): EquippedShipPlan {
  const slotInstanceIds = slots.map((eq) => (eq ? eq.instanceId : -1));
  const ownedShip: OwnedShip = {
    instanceId: 100 + index,
    masterId,
    level,
    luck,
    hpMod: 0,
    aswMod: 0,
    hasExSlot: exSlot !== null,
    slotInstanceIds,
    exSlotInstanceId: exSlot ? exSlot.instanceId : undefined,
    morale: 49,
  };

  return {
    ownedShip,
    masterShip: makeMasterShip(masterId, `Ship-${masterId}`, index === 0 ? 'CL' : 'DD', slots.length),
    role: 'shelling',
    slots,
    exSlot,
    fighterPower: 0,
    displayedAsw: 70,
    canOasw: false,
    aaciTypes: [],
    effectiveSpeed: 10,
  };
}

function makeCandidatePlan(): FleetCandidatePlan {
  const ships: EquippedShipPlan[] = [
    makeShipPlan(
      0,
      200, // Abukuma Kai Ni
      99,
      30,
      [
        makeEquip(1001, 50, 9, 0),  // 20.3cm No.3 Twin Gun (+9)
        makeEquip(1002, 22, 0, 7),  // Reppuu (proficiency 7)
        makeEquip(1003, 41, 4, 2),  // Type A Ko-hyoteki / seaplane (+4, ace 2)
        null,                       // Empty 4th slot
      ],
      makeEquip(1099, 43, 0, 0),    // Repair Goddess in exSlot
    ),
    makeShipPlan(1, 144, 98, 25, [
      makeEquip(1004, 2, 10, 0),
      makeEquip(1005, 2, 6, 0),
      makeEquip(1006, 28, 4, 0),
    ]),
    makeShipPlan(2, 145, 97, 52, [
      makeEquip(1007, 15, 7, 0),
      makeEquip(1008, 15, 5, 0),
      makeEquip(1009, 47, 8, 0),
    ]),
    makeShipPlan(3, 195, 95, 42, [
      makeEquip(1010, 2, 4, 0),
      makeEquip(1011, 15, 3, 0),
      makeEquip(1012, 45, 2, 0),
    ]),
    makeShipPlan(4, 426, 92, 18, [
      makeEquip(1013, 2, 1, 0),
      makeEquip(1014, 2, 0, 0),
      makeEquip(1015, 39, 0, 0),
    ]),
    makeShipPlan(
      5,
      50,
      90,
      15,
      [
        makeEquip(1016, 15, 6, 0),
        makeEquip(1017, 15, 6, 0),
        makeEquip(1018, 28, 0, 0),
      ],
      makeEquip(1098, 33, 0, 0),
    ),
  ];

  return {
    id: 'cand-1-1-test',
    mapId: '1-1',
    archetypeId: '1-1-cl-5dd',
    archetypeLabel: '1 CL + 5 DD',
    ships,
    totalFighterPower: 48,
    targetAirPower: 0,
    losByCn: { 1: 35, 2: 40, 3: 45, 4: 50 },
    fleetSpeed: 10,
    routing: {
      mapId: '1-1',
      summary: {
        shipCount: 6,
        speed: 10,
        isFast: true,
        isFastPlus: false,
        isFastest: false,
        flagshipType: 'CL',
        counts: { CL: 1, DD: 5 },
        totalDrums: 0,
        shipsWithDrums: 0,
        totalDaihatsu: 0,
        shipsWithRadar: 2,
        shipsWithSurfaceRadar: 2,
        bbClassCount: 0,
        cvClassCount: 0,
        heavyCarrierCount: 0,
        capitalShipCount: 0,
        caClassCount: 0,
        subCount: 0,
        escortCount: 5,
      },
      bossReachProbability: 0.5,
      guaranteedBoss: false,
      routes: [
        {
          path: ['START', 'A', 'C'],
          probability: 0.5,
          reachedBoss: true,
          battleCount: 2,
          notes: [],
        },
        {
          path: ['START', 'A', 'B'],
          probability: 0.5,
          reachedBoss: false,
          battleCount: 2,
          notes: [],
        },
      ],
    },
    nodeFormations: { A: 1, C: 1 },
    notes: [],
  };
}

describe('exportToDeckBuilderJson', () => {
  it('exports version 4 DeckBuilder JSON with s1..s6, i1..i4, ix exSlot, rf, and mas', () => {
    const candidate = makeCandidatePlan();
    const json = exportToDeckBuilderJson(candidate, 115);
    const parsed = JSON.parse(json) as {
      version: number;
      hqlv: number;
      f1: Record<
        string,
        {
          id: number;
          lv: number;
          luck: number;
          items: Record<string, { id: number; rf: number; mas: number }>;
        }
      >;
    };

    expect(parsed.version).toBe(4);
    expect(parsed.hqlv).toBe(115);
    expect(Object.keys(parsed.f1)).toEqual(['s1', 's2', 's3', 's4', 's5', 's6']);

    // Check s1 with main slots i1..i3 (i4 skipped because null) and ix exSlot
    expect(parsed.f1.s1.id).toBe(200);
    expect(parsed.f1.s1.lv).toBe(99);
    expect(parsed.f1.s1.luck).toBe(30);
    expect(parsed.f1.s1.items.i1).toEqual({ id: 50, rf: 9, mas: 0 });
    expect(parsed.f1.s1.items.i2).toEqual({ id: 22, rf: 0, mas: 7 });
    expect(parsed.f1.s1.items.i3).toEqual({ id: 41, rf: 4, mas: 2 });
    expect(parsed.f1.s1.items.i4).toBeUndefined();
    expect(parsed.f1.s1.items.ix).toEqual({ id: 43, rf: 0, mas: 0 });

    // Check s2 without exSlot
    expect(parsed.f1.s2.id).toBe(144);
    expect(parsed.f1.s2.items.i1).toEqual({ id: 2, rf: 10, mas: 0 });
    expect(parsed.f1.s2.items.ix).toBeUndefined();

    // Check s6 with exSlot
    expect(parsed.f1.s6.id).toBe(50);
    expect(parsed.f1.s6.items.ix).toEqual({ id: 33, rf: 0, mas: 0 });
  });

  it('defaults hqlv to 120 when hqLevel is omitted and supports populated i1..i4', () => {
    const candidate = makeCandidatePlan();
    const s1 = candidate.ships[0];
    const fourSlotCandidate: FleetCandidatePlan = {
      ...candidate,
      ships: [
        {
          ...s1,
          slots: [
            makeEquip(2001, 50, 10, 0),
            makeEquip(2002, 50, 9, 0),
            makeEquip(2003, 25, 3, 7),
            makeEquip(2004, 28, 4, 0),
          ],
        },
      ],
    };

    const parsed = JSON.parse(exportToDeckBuilderJson(fourSlotCandidate)) as {
      version: number;
      hqlv: number;
      f1: Record<
        string,
        {
          items: Record<string, { id: number; rf: number; mas: number }>;
        }
      >;
    };

    expect(parsed.version).toBe(4);
    expect(parsed.hqlv).toBe(120);
    expect(Object.keys(parsed.f1.s1.items)).toEqual(['i1', 'i2', 'i3', 'i4', 'ix']);
    expect(parsed.f1.s1.items.i4).toEqual({ id: 28, rf: 4, mas: 0 });
  });
});

describe('exportToSimulatorJson', () => {
  it('produces valid pretty-printed kancolle-replay JSON containing fleetF and nodes', () => {
    const candidate = makeCandidatePlan();
    const enemyCatalog = createEnemyCompsCatalog({
      '1-1': {
        A: [{ shipIds: [1501, 1501], formation: 1, weight: 1 }],
        C: [{ shipIds: [1503, 1501, 1501], formation: 1, weight: 1 }],
      },
    });

    const json = exportToSimulatorJson(candidate, enemyCatalog, 2500, {
      moraleMode: 'sparkled',
    });

    expect(json).toContain('\n');
    const parsed = JSON.parse(json) as {
      numSims: number;
      fleetF: {
        ships: Array<{
          masterId: number;
          LVL: number;
          morale: number;
          equips: Array<{ masterId: number; improve?: number; proficiency?: number }>;
          stats?: { LUK?: number };
        }>;
      };
      nodes: Array<{
        fleetEComps?: Array<{ fleet: { ships: Array<{ masterId: number }> }; weight: number }>;
        doNB?: boolean;
      }>;
    };

    expect(parsed.numSims).toBe(2500);
    expect(parsed.fleetF).toBeDefined();
    expect(parsed.fleetF.ships).toHaveLength(6);
    expect(parsed.fleetF.ships[0].masterId).toBe(200);
    expect(parsed.fleetF.ships[0].LVL).toBe(99);
    expect(parsed.fleetF.ships[0].morale).toBe(85);
    expect(parsed.fleetF.ships[0].stats?.LUK).toBe(30);
    // 3 main equips + 1 exSlot equip
    expect(parsed.fleetF.ships[0].equips).toHaveLength(4);
    expect(parsed.fleetF.ships[0].equips[3]).toEqual({
      masterId: 43,
      improve: 0,
      proficiency: 0,
    });

    expect(parsed.nodes).toHaveLength(2);
    expect(parsed.nodes[0].fleetEComps?.[0].fleet.ships).toEqual([
      { masterId: 1501 },
      { masterId: 1501 },
    ]);
    expect(parsed.nodes[1].doNB).toBe(true);
  });
});

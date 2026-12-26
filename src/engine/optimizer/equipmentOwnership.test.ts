import { describe, expect, it } from 'vitest';
import { createMasterCatalog } from '../../data/masterData';
import type { MasterDataCatalog, MasterShip } from '../../data/masterData';
import type { OwnedEquipment, OwnedShip, PlayerArsenal } from '../../types/domain';
import {
  buildEquipmentHolderMap,
  countPreEquippedShips,
  getEquipmentTransferHolder,
  getRequiredEquipmentTransfers,
} from './equipmentOwnership';
import type { EquippedShipPlan, FleetCandidatePlan } from './types';

function makeMasterShip(id: number, name: string, type: string, slotCount = 3): MasterShip {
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
    aa: 50,
    aaBase: 15,
    ar: 45,
    arBase: 12,
    ev: 85,
    evBase: 40,
    asw: 60,
    aswBase: 20,
    los: 40,
    losBase: 10,
    luck: 15,
    luckMax: 50,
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

function makeOwnedShip(
  instanceId: number,
  masterId: number,
  slotInstanceIds: number[],
  exSlotInstanceId?: number,
  level = 80,
): OwnedShip {
  return {
    instanceId,
    masterId,
    level,
    luck: 15,
    hpMod: 0,
    aswMod: 0,
    hasExSlot: exSlotInstanceId !== undefined,
    slotInstanceIds,
    exSlotInstanceId,
    morale: 49,
  };
}

function makeOwnedEq(instanceId: number, masterId = 122, stars = 4, ace = 0): OwnedEquipment {
  return {
    instanceId,
    masterId,
    stars,
    ace,
    locked: true,
  };
}

function makeArsenal(ships: OwnedShip[], equipment: OwnedEquipment[] = []): PlayerArsenal {
  return {
    hqLevel: 120,
    ships,
    equipment,
    sourceFormat: 'kc3-profile',
    importedAt: '2026-01-01T00:00:00.000Z',
  };
}

function makeEquippedPlan(
  ownedShip: OwnedShip,
  masterShip: MasterShip,
  slots: (OwnedEquipment | null)[],
  exSlot: OwnedEquipment | null = null,
): EquippedShipPlan {
  return {
    ownedShip,
    masterShip,
    role: 'shelling',
    slots,
    exSlot,
    fighterPower: 0,
    displayedAsw: masterShip.asw,
    canOasw: false,
    aaciTypes: [],
    effectiveSpeed: 10,
  };
}

function makeBaseCandidate(overrides: Partial<FleetCandidatePlan> = {}): FleetCandidatePlan {
  return {
    id: 'cand-1',
    mapId: '6-5',
    archetypeId: 'arch-1',
    archetypeLabel: 'Test Fleet',
    ships: [],
    totalFighterPower: 0,
    targetAirPower: 0,
    losByCn: { 1: 0, 2: 0, 3: 0, 4: 0 },
    fleetSpeed: 10,
    routing: {
      mapId: '6-5',
      summary: {
        shipCount: 1,
        speed: 10,
        isFast: true,
        isFastPlus: false,
        isFastest: false,
        flagshipType: 'DD',
        counts: { DD: 1 },
        totalDrums: 0,
        shipsWithDrums: 0,
        totalDaihatsu: 0,
        shipsWithRadar: 0,
        shipsWithSurfaceRadar: 0,
        bbClassCount: 0,
        cvClassCount: 0,
        heavyCarrierCount: 0,
        capitalShipCount: 0,
        caClassCount: 0,
        subCount: 0,
        escortCount: 1,
      },
      bossReachProbability: 1,
      routes: [],
      guaranteedBoss: true,
    },
    nodeFormations: {},
    notes: [],
    ...overrides,
  };
}

describe('equipmentOwnership', () => {
  const shipMaster1 = makeMasterShip(144, 'Yuudachi Kai Ni', 'DD');
  const shipMaster2 = makeMasterShip(469, 'Shigure Kai Ni', 'DD');
  const shipMaster3 = makeMasterShip(541, 'Nagato Kai Ni', 'BB', 4);
  const shipMaster4 = makeMasterShip(553, 'Ise Kai Ni', 'BBV', 5);
  const catalog: MasterDataCatalog = createMasterCatalog(
    [shipMaster1, shipMaster2, shipMaster3, shipMaster4],
    [],
  );

  describe('buildEquipmentHolderMap', () => {
    it('returns an empty map for null or empty arsenal', () => {
      expect(buildEquipmentHolderMap(null, catalog).size).toBe(0);
      expect(buildEquipmentHolderMap(makeArsenal([]), catalog).size).toBe(0);
    });

    it('records main-slot and exSlot holders while ignoring <= 0 IDs', () => {
      const s1 = makeOwnedShip(101, 144, [1001, -1, 1002], 1003, 99);
      const s2 = makeOwnedShip(102, 469, [0, -1, 0], 0, 75);
      const map = buildEquipmentHolderMap(makeArsenal([s1, s2]), catalog);

      expect(map.size).toBe(3);
      expect(map.get(1001)).toEqual({
        shipInstanceId: 101,
        shipMasterId: 144,
        shipName: 'Yuudachi Kai Ni',
        shipType: 'DD',
        shipLevel: 99,
        slotIndex: 0,
      });
      expect(map.get(1002)).toEqual({
        shipInstanceId: 101,
        shipMasterId: 144,
        shipName: 'Yuudachi Kai Ni',
        shipType: 'DD',
        shipLevel: 99,
        slotIndex: 2,
      });
      expect(map.get(1003)).toEqual({
        shipInstanceId: 101,
        shipMasterId: 144,
        shipName: 'Yuudachi Kai Ni',
        shipType: 'DD',
        shipLevel: 99,
        slotIndex: 'ex',
      });
      expect(map.has(0)).toBe(false);
      expect(map.has(-1)).toBe(false);
    });

    it('falls back to Ship #<masterId> and ? when catalog is null or ship is missing', () => {
      const s1 = makeOwnedShip(201, 9999, [2001], 2002, 55);
      const mapNullCatalog = buildEquipmentHolderMap(makeArsenal([s1]), null);
      const mapMissingShip = buildEquipmentHolderMap(makeArsenal([s1]), catalog);

      const expectedMain = {
        shipInstanceId: 201,
        shipMasterId: 9999,
        shipName: 'Ship #9999',
        shipType: '?',
        shipLevel: 55,
        slotIndex: 0,
      };
      const expectedEx = {
        ...expectedMain,
        slotIndex: 'ex' as const,
      };

      expect(mapNullCatalog.get(2001)).toEqual(expectedMain);
      expect(mapNullCatalog.get(2002)).toEqual(expectedEx);
      expect(mapMissingShip.get(2001)).toEqual(expectedMain);
      expect(mapMissingShip.get(2002)).toEqual(expectedEx);
    });
  });

  describe('countPreEquippedShips', () => {
    it('returns 0 for null or empty arsenal', () => {
      expect(countPreEquippedShips(null)).toBe(0);
      expect(countPreEquippedShips(makeArsenal([]))).toBe(0);
    });

    it('counts ships with at least one main slot > 0 or exSlotInstanceId > 0', () => {
      const emptyShip = makeOwnedShip(1, 144, [-1, 0, -1], 0);
      const noExShip = makeOwnedShip(2, 469, [-1, -1]);
      const mainSlotShip = makeOwnedShip(3, 144, [-1, 501, -1]);
      const exOnlyShip = makeOwnedShip(4, 469, [0, 0, 0], 502);
      const bothShip = makeOwnedShip(5, 541, [503, 504], 505);

      const arsenal = makeArsenal([emptyShip, noExShip, mainSlotShip, exOnlyShip, bothShip]);
      expect(countPreEquippedShips(arsenal)).toBe(3);
    });
  });

  describe('getEquipmentTransferHolder', () => {
    const holderShip = makeOwnedShip(101, 144, [1001], 1002, 92);
    const holderMap = buildEquipmentHolderMap(makeArsenal([holderShip]), catalog);

    it('returns null when holderMap is undefined or equipment is unheld', () => {
      expect(getEquipmentTransferHolder(1001, 102, undefined)).toBeNull();
      expect(getEquipmentTransferHolder(9999, 102, holderMap)).toBeNull();
    });

    it('returns null when equipment is already on the target ship', () => {
      expect(getEquipmentTransferHolder(1001, 101, holderMap)).toBeNull();
      expect(getEquipmentTransferHolder(1002, 101, holderMap)).toBeNull();
    });

    it('returns the exact holder when equipped on a different ship or target is null', () => {
      expect(getEquipmentTransferHolder(1001, 102, holderMap)).toEqual({
        shipInstanceId: 101,
        shipMasterId: 144,
        shipName: 'Yuudachi Kai Ni',
        shipType: 'DD',
        shipLevel: 92,
        slotIndex: 0,
      });
      expect(getEquipmentTransferHolder(1002, null, holderMap)).toEqual({
        shipInstanceId: 101,
        shipMasterId: 144,
        shipName: 'Yuudachi Kai Ni',
        shipType: 'DD',
        shipLevel: 92,
        slotIndex: 'ex',
      });
    });
  });

  describe('getRequiredEquipmentTransfers', () => {
    it('returns empty array when holderMap is undefined or empty', () => {
      const targetShip = makeOwnedShip(101, 144, []);
      const candidate = makeBaseCandidate({
        ships: [makeEquippedPlan(targetShip, shipMaster1, [makeOwnedEq(1001)])],
      });

      expect(getRequiredEquipmentTransfers(candidate, undefined)).toEqual([]);
      expect(getRequiredEquipmentTransfers(candidate, new Map())).toEqual([]);
    });

    it('collects transfers across main fleet (main + exSlot), LBAS, and Node/Boss support', () => {
      // Arsenal holders
      const yuudachi = makeOwnedShip(101, 144, [1001, 1002], 1003, 98);
      const shigure = makeOwnedShip(102, 469, [2001, -1], 2002, 95);
      const nagato = makeOwnedShip(103, 541, [3001, 3002], undefined, 90);
      const ise = makeOwnedShip(104, 553, [4001], 4002, 91);

      const holderMap = buildEquipmentHolderMap(
        makeArsenal([yuudachi, shigure, nagato, ise]),
        catalog,
      );

      const eq1001 = makeOwnedEq(1001); // already on yuudachi (101)
      const eq2001 = makeOwnedEq(2001); // on shigure (102) -> moved to yuudachi (101)
      const eq2002 = makeOwnedEq(2002); // on shigure ex (102) -> moved to yuudachi ex (101)
      const eqFree = makeOwnedEq(9001); // unheld
      const eq1002 = makeOwnedEq(1002, 187, 0, 7); // on yuudachi (101) -> moved to LBAS Base 1
      const eq1003 = makeOwnedEq(1003, 224, 0, 7); // on yuudachi ex (101) -> moved to LBAS Base 2
      const eq3001 = makeOwnedEq(3001); // already on nagato (103) in Node Support
      const eq4001 = makeOwnedEq(4001); // on ise (104) -> moved to nagato (103) in Node Support
      const eq3002 = makeOwnedEq(3002); // on nagato (103) -> moved to ise (104) in Boss Support
      const eq4002 = makeOwnedEq(4002); // already on ise ex (104) in Boss Support

      const candidate = makeBaseCandidate({
        ships: [
          makeEquippedPlan(yuudachi, shipMaster1, [eq1001, eq2001, eqFree, null], eq2002),
        ],
        lbasPlan: {
          mapId: '6-5',
          squadrons: [
            {
              baseIndex: 1,
              equipment: [eq1002, eqFree],
              slots: [18, 18],
              fighterPower: 50,
              radius: 9,
              targetNodes: ['M'],
              mode: 'sortie',
            },
            {
              baseIndex: 2,
              equipment: [eq1003],
              slots: [18],
              fighterPower: 25,
              radius: 5,
              targetNodes: ['M'],
              mode: 'sortie',
            },
          ],
          lbas: [],
          nodeAssignments: { M: [1, 1, 2, 2] },
          usedEquipmentIds: [1002, 9001, 1003],
          notes: [],
        },
        supportPlans: {
          fleetSupportN: {
            kind: 'node',
            ships: [
              {
                ownedShip: nagato,
                masterShip: shipMaster3,
                equipment: [eq3001, eq4001],
              },
            ],
            fleet: { ships: [] },
            notes: [],
          },
          fleetSupportB: {
            kind: 'boss',
            ships: [
              {
                ownedShip: ise,
                masterShip: shipMaster4,
                equipment: [eq3002, eq4002],
              },
            ],
            fleet: { ships: [] },
            notes: [],
          },
          usedShipInstanceIds: [103, 104],
          usedEquipmentIds: [3001, 4001, 3002, 4002],
          notes: [],
        },
      });

      const transfers = getRequiredEquipmentTransfers(candidate, holderMap);

      expect(transfers).toEqual([
        {
          equipment: eq2001,
          targetShipInstanceId: 101,
          targetLabel: 'Yuudachi Kai Ni',
          fromHolder: {
            shipInstanceId: 102,
            shipMasterId: 469,
            shipName: 'Shigure Kai Ni',
            shipType: 'DD',
            shipLevel: 95,
            slotIndex: 0,
          },
        },
        {
          equipment: eq2002,
          targetShipInstanceId: 101,
          targetLabel: 'Yuudachi Kai Ni',
          fromHolder: {
            shipInstanceId: 102,
            shipMasterId: 469,
            shipName: 'Shigure Kai Ni',
            shipType: 'DD',
            shipLevel: 95,
            slotIndex: 'ex',
          },
        },
        {
          equipment: eq1002,
          targetShipInstanceId: null,
          targetLabel: 'LBAS Base 1',
          fromHolder: {
            shipInstanceId: 101,
            shipMasterId: 144,
            shipName: 'Yuudachi Kai Ni',
            shipType: 'DD',
            shipLevel: 98,
            slotIndex: 1,
          },
        },
        {
          equipment: eq1003,
          targetShipInstanceId: null,
          targetLabel: 'LBAS Base 2',
          fromHolder: {
            shipInstanceId: 101,
            shipMasterId: 144,
            shipName: 'Yuudachi Kai Ni',
            shipType: 'DD',
            shipLevel: 98,
            slotIndex: 'ex',
          },
        },
        {
          equipment: eq4001,
          targetShipInstanceId: 103,
          targetLabel: 'Node Support: Nagato Kai Ni',
          fromHolder: {
            shipInstanceId: 104,
            shipMasterId: 553,
            shipName: 'Ise Kai Ni',
            shipType: 'BBV',
            shipLevel: 91,
            slotIndex: 0,
          },
        },
        {
          equipment: eq3002,
          targetShipInstanceId: 104,
          targetLabel: 'Boss Support: Ise Kai Ni',
          fromHolder: {
            shipInstanceId: 103,
            shipMasterId: 541,
            shipName: 'Nagato Kai Ni',
            shipType: 'BB',
            shipLevel: 90,
            slotIndex: 1,
          },
        },
      ]);
    });
  });
});

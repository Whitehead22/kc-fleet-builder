import { beforeAll, describe, expect, it } from 'vitest';

import compiledEnemyComps from '../../public/vendor/master-enemy-comps.json';
import compiledEquipment from '../../public/vendor/master-equipment.json';
import compiledShips from '../../public/vendor/master-ships.json';
import { getMapRouting } from '../engine/routing/index.ts';
import { buildKancolleReplayInput } from '../engine/simulator/payloadBuilder.ts';
import type { MapId } from '../types/domain.ts';
import {
  buildSimNodesForRoute,
  createEnemyCompsCatalog,
  DEFAULT_MASTER_ENEMY_COMPS_URL,
  estimateEnemyCompAirPower,
  FALLBACK_WORLD7_ENEMY_COMPS,
  getNodePeakAirPower,
  getRouteTargetAirPower,
  loadEnemyCompsFromUrl,
  type EnemyCompEntry,
  type MapEnemyCompsCatalog,
} from './enemyComps.ts';
import {
  createMasterCatalog,
  type MasterDataCatalog,
  type MasterEquipment,
  type MasterShip,
} from './masterData.ts';

const ALL_36_MAP_IDS: readonly MapId[] = [
  '1-1', '1-2', '1-3', '1-4', '1-5', '1-6',
  '2-1', '2-2', '2-3', '2-4', '2-5',
  '3-1', '3-2', '3-3', '3-4', '3-5',
  '4-1', '4-2', '4-3', '4-4', '4-5',
  '5-1', '5-2', '5-3', '5-4', '5-5',
  '6-1', '6-2', '6-3', '6-4', '6-5',
  '7-1', '7-2', '7-3', '7-4', '7-5',
];

describe('enemyComps', () => {
  const rawEnemyComps = compiledEnemyComps as unknown as Partial<
    Record<MapId, Record<string, EnemyCompEntry[]>>
  >;
  const rawShips = compiledShips as unknown as MasterShip[];
  const rawEquipment = compiledEquipment as unknown as MasterEquipment[];

  let masterCatalog: MasterDataCatalog;
  let enemyCatalog: MapEnemyCompsCatalog;

  beforeAll(() => {
    masterCatalog = createMasterCatalog(rawShips, rawEquipment);
    enemyCatalog = createEnemyCompsCatalog(rawEnemyComps);
  });

  it('covers all 36 normal maps (1-1 through 7-5) with valid compiled and fallback entries', () => {
    expect(DEFAULT_MASTER_ENEMY_COMPS_URL).toBe('/vendor/master-enemy-comps.json');

    for (const mapId of ALL_36_MAP_IDS) {
      const nodes = enemyCatalog[mapId];
      expect(nodes, `Expected enemy comps for map ${mapId}`).toBeDefined();
      const nodeIds = Object.keys(nodes);
      expect(nodeIds.length, `Expected at least one node for map ${mapId}`).toBeGreaterThan(0);

      for (const nodeId of nodeIds) {
        const comps = nodes[nodeId];
        expect(comps.length).toBeGreaterThan(0);
        for (const comp of comps) {
          expect(comp.shipIds.length).toBeGreaterThan(0);
          expect(comp.weight).toBeGreaterThan(0);
          expect([1, 2, 3, 4, 5, 6, 11, 12, 13, 14]).toContain(comp.formation);
        }
      }
    }

    // Verify combined enemy fleet preservation on 6-5 boss M
    const boss65 = enemyCatalog['6-5'].M;
    expect(boss65).toBeDefined();
    expect(boss65.length).toBeGreaterThan(0);
    expect(boss65[0]?.escortShipIds?.length).toBeGreaterThan(0);
    expect(boss65[0]?.formation).toBe(13);

    // Verify 3-5 legacy Phase 1 key A -> B remapping
    expect(enemyCatalog['3-5'].B).toBeDefined();
    expect(enemyCatalog['3-5'].B.length).toBeGreaterThan(0);
    expect(enemyCatalog['3-5'].A).toBeUndefined();
  });

  it('remaps 3-5.A to 3-5.B without mutating caller input objects', () => {
    const callerInput: Partial<Record<MapId, Record<string, EnemyCompEntry[]>>> = {
      '3-5': {
        A: [{ shipIds: [1522, 1516, 1515], formation: 1, weight: 1 }],
        D: [{ shipIds: [1527, 1522, 1516], formation: 1, weight: 1 }],
      },
    };
    const merged = createEnemyCompsCatalog(callerInput);
    expect(merged['3-5'].B).toHaveLength(1);
    expect(merged['3-5'].A).toBeUndefined();
    expect(callerInput['3-5']?.A).toHaveLength(1);
    expect(callerInput['3-5']?.B).toBeUndefined();

    // If 3-5.B already exists, keep B and still delete A
    const callerWithBoth: Partial<Record<MapId, Record<string, EnemyCompEntry[]>>> = {
      '3-5': {
        A: [{ shipIds: [1501], formation: 1, weight: 1 }],
        B: [{ shipIds: [1522], formation: 2, weight: 1 }],
      },
    };
    const mergedBoth = createEnemyCompsCatalog(callerWithBoth);
    expect(mergedBoth['3-5'].B[0]?.shipIds).toEqual([1522]);
    expect(mergedBoth['3-5'].A).toBeUndefined();
    expect(callerWithBoth['3-5']?.A).toHaveLength(1);
  });

  it('uses valid Abyssal ship IDs present in master-ships.json for 7-3, 7-4, and 7-5 fallbacks', () => {
    const world7FallbackIds: Array<'7-3' | '7-4' | '7-5'> = ['7-3', '7-4', '7-5'];
    const combatKinds = new Set(['battle', 'boss', 'air-raid', 'air-battle', 'night', 'sub']);

    for (const mapId of world7FallbackIds) {
      const fallbackNodes = FALLBACK_WORLD7_ENEMY_COMPS[mapId];
      const routingDef = getMapRouting(mapId);

      // Every combat node in the routing graph must have fallback enemy comps
      for (const [nodeId, nodeDef] of Object.entries(routingDef.nodes)) {
        if (combatKinds.has(nodeDef.kind)) {
          expect(
            fallbackNodes[nodeId]?.length ?? 0,
            `Expected fallback enemy comps for ${mapId} combat node ${nodeId}`,
          ).toBeGreaterThan(0);
        }
      }

      // Every ship ID must exist in master-ships.json and be an Abyssal ship
      for (const [nodeId, comps] of Object.entries(fallbackNodes)) {
        for (const comp of comps) {
          const allIds = [...comp.shipIds, ...(comp.escortShipIds ?? [])];
          for (const shipId of allIds) {
            const ship = masterCatalog.shipsById.get(shipId);
            expect(
              ship,
              `Fallback ship ID ${shipId} in ${mapId} node ${nodeId} must exist in master-ships.json`,
            ).toBeDefined();
            expect(ship?.isAbyssal).toBe(true);
          }
        }
      }
    }
  });

  it('computes accurate positive air power targets for carrier maps and 0 for sub/surface-only maps', () => {
    // Sub-only route on 1-5: A -> D -> F -> J
    const target15 = getRouteTargetAirPower('1-5', ['A', 'D', 'F', 'J'], enemyCatalog, masterCatalog);
    expect(target15).toEqual({
      peakEnemyAir: 0,
      asTarget: 0,
      asPlusTarget: 0,
      apTarget: 0,
    });

    // Early surface-only map 1-1
    const target11 = getRouteTargetAirPower('1-1', ['A', 'B', 'C'], enemyCatalog, masterCatalog);
    expect(target11.peakEnemyAir).toBe(0);

    // Carrier maps: 2-4, 3-4, 4-4, 5-5
    const carrierRoutes: Array<{ mapId: MapId; nodes: string[]; minPeak: number }> = [
      { mapId: '2-4', nodes: Object.keys(enemyCatalog['2-4']), minPeak: 50 },
      { mapId: '3-4', nodes: Object.keys(enemyCatalog['3-4']), minPeak: 50 },
      { mapId: '4-4', nodes: Object.keys(enemyCatalog['4-4']), minPeak: 50 },
      { mapId: '5-5', nodes: Object.keys(enemyCatalog['5-5']), minPeak: 150 },
      { mapId: '7-4', nodes: ['B', 'D', 'E', 'J', 'M', 'P'], minPeak: 100 },
      { mapId: '7-5', nodes: ['A', 'B', 'C', 'M', 'R', 'T'], minPeak: 80 },
    ];

    for (const { mapId, nodes, minPeak } of carrierRoutes) {
      const target = getRouteTargetAirPower(mapId, nodes, enemyCatalog, masterCatalog);
      expect(target.peakEnemyAir, `Expected peakEnemyAir >= ${minPeak} on ${mapId}`).toBeGreaterThanOrEqual(
        minPeak,
      );
      expect(target.asTarget).toBe(Math.ceil(target.peakEnemyAir * 1.5));
      expect(target.asPlusTarget).toBe(Math.ceil(target.peakEnemyAir * 3));
      expect(target.apTarget).toBe(Math.ceil((target.peakEnemyAir * 2) / 3));
    }

    // Direct node peak air power check on 5-5 boss S
    expect(getNodePeakAirPower('5-5', 'S', enemyCatalog, masterCatalog)).toBeGreaterThan(150);
    expect(getNodePeakAirPower('5-5', 'NON_EXISTENT', enemyCatalog, masterCatalog)).toBe(0);
  });

  it('supports equipment-based and fallback air power estimation on synthetic MasterShip entries', () => {
    const carrierWithEquips: MasterShip & { equips: number[] } = {
      id: 999001,
      name: 'Synthetic Abyssal CV',
      nameJP: 'テスト空母',
      type: 'CV',
      stypeId: 11,
      sclass: null,
      isAbyssal: true,
      hp: 150,
      hpMax: 150,
      fp: 40,
      fpBase: 40,
      tp: 0,
      tpBase: 0,
      aa: 80,
      aaBase: 80,
      ar: 80,
      arBase: 80,
      ev: 40,
      evBase: 40,
      asw: 0,
      aswBase: 0,
      los: 50,
      losBase: 50,
      luck: 20,
      luckMax: 20,
      range: 1,
      speed: 10,
      slots: [36, 25, 0],
      slotCount: 3,
      fuel: 0,
      ammo: 0,
      nextId: null,
      prevId: null,
      nextLevel: null,
      equips: [22, 1, 0], // Reppuu (type 6, AA 10) in 36-slot -> sqrt(36)*10 = 60; 12cm gun (type 1) ignored
    };

    const fallbackCarrier: MasterShip = {
      ...carrierWithEquips,
      id: 999002,
    };
    delete (fallbackCarrier as Partial<{ equips: number[] }>).equips;

    const syntheticCatalog = createMasterCatalog(
      [carrierWithEquips, fallbackCarrier],
      rawEquipment,
    );

    expect(estimateEnemyCompAirPower([999001], syntheticCatalog)).toBe(60);
    expect(estimateEnemyCompAirPower([999002], syntheticCatalog)).toBeGreaterThan(0);
    expect(estimateEnemyCompAirPower([888888], syntheticCatalog)).toBe(0);
  });

  it('builds valid SimNodeInput[] for routes and integrates cleanly with buildKancolleReplayInput', () => {
    // 1-5 sub route (includes START which should be skipped)
    const map15 = getMapRouting('1-5');
    const nodes15 = buildSimNodesForRoute('1-5', ['START', 'A', 'D', 'F', 'J'], map15, enemyCatalog);
    expect(nodes15).toHaveLength(4);
    expect(nodes15[0]?.label).toBe('A');
    expect(nodes15[0]?.noAmmo).toBe(true);
    expect(nodes15[0]?.formationOverride).toBe(5);
    expect(nodes15[3]?.label).toBe('J (Boss)');
    expect(nodes15[3]?.doNB).toBe(true);

    // 6-5 south route includes sub (B), surface (F, I), night-only (J), and combined boss (M)
    const map65 = getMapRouting('6-5');
    const nodes65 = buildSimNodesForRoute(
      '6-5',
      ['START', 'B', 'F', 'I', 'J', 'M'],
      map65,
      enemyCatalog,
      { I: 2 },
    );
    expect(nodes65).toHaveLength(5);
    expect(nodes65[0]?.noAmmo).toBe(true);
    expect(nodes65[2]?.formationOverride).toBe(2);
    expect(nodes65[3]?.nbOnly).toBe(true);
    expect(nodes65[4]?.label).toBe('M (Boss)');
    expect(nodes65[4]?.doNB).toBe(true);
    expect(nodes65[4]?.fleetEComps?.[0]?.fleet.shipsC?.length).toBeGreaterThan(0);
    expect(nodes65[4]?.fleetEComps?.[0]?.fleet.combineType).toBe(1);

    // 7-4 Phase 2 route includes air-raid nodes E, M and sub nodes B, G
    const map74 = getMapRouting('7-4');
    const nodes74 = buildSimNodesForRoute(
      '7-4',
      ['START', 'B', 'E', 'G', 'J', 'M', 'P'],
      map74,
      enemyCatalog,
    );
    expect(nodes74).toHaveLength(6);
    const airRaidNode = nodes74.find((n) => n.label === 'M');
    expect(airRaidNode?.airRaid).toBe(true);
    expect(airRaidNode?.formationOverride).toBe(3);

    // End-to-end payload validation against simulator payloadBuilder
    const payload = buildKancolleReplayInput({
      runs: 100,
      fleetF: {
        ships: [{ masterId: 1, level: 99, equips: [{ masterId: 47 }] }],
        formation: 1,
      },
      nodes: nodes74,
    });
    expect(payload.dataInput.nodes).toHaveLength(6);
    expect(payload.dataInput.nodes[4]?.airRaid).toBe(true);
    expect(payload.dataInput.nodes[5]?.doNB).toBe(true);
  });

  it('loads enemy comps from URL and handles HTTP/payload errors cleanly', async () => {
    const samplePayload = { '1-1': rawEnemyComps['1-1'] };
    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/test/enemy-comps.json') {
        return new Response(JSON.stringify(samplePayload), { status: 200 });
      }
      if (url === '/test/bad.json') {
        return new Response(JSON.stringify([1, 2, 3]), { status: 200 });
      }
      return new Response('Not Found', { status: 404 });
    };

    const loaded = await loadEnemyCompsFromUrl('/test/enemy-comps.json', mockFetch);
    expect(Object.keys(loaded['1-1']).length).toBeGreaterThan(0);
    expect(Object.keys(loaded['7-3']).length).toBeGreaterThan(0);
    expect(Object.keys(loaded['7-4']).length).toBeGreaterThan(0);
    expect(Object.keys(loaded['7-5']).length).toBeGreaterThan(0);

    await expect(loadEnemyCompsFromUrl('/test/missing.json', mockFetch)).rejects.toThrow('HTTP 404');
    await expect(loadEnemyCompsFromUrl('/test/bad.json', mockFetch)).rejects.toThrow(
      'expected a JSON object',
    );
  });
});

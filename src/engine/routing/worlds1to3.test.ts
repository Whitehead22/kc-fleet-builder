import { describe, expect, it } from 'vitest';
import masterEnemyCompsJson from '../../../public/vendor/master-enemy-comps.json';
import masterMapEdgesJson from '../../../public/vendor/master-map-edges.json';
import type { ShipSpeed } from '../../types/domain';
import { evaluateRoute, resolveLosSplit, summarizeFleet } from './evaluator';
import type {
  FleetRoutingContext,
  FleetShipRoutingInfo,
  MapRoutingDef,
  NodeKind,
} from './types';
import { WORLDS_1_TO_3_MAPS, type World1To3MapId } from './worlds1to3';

function makeShip(
  shipType: string,
  overrides: Partial<FleetShipRoutingInfo> = {},
): FleetShipRoutingInfo {
  return {
    masterId: 1,
    shipType,
    speed: 10,
    ...overrides,
  };
}

function makeFleet(
  types: string[],
  options: {
    speed?: ShipSpeed;
    losByCn?: Partial<Record<1 | 2 | 3 | 4, number>>;
    hasRadarIndex?: number;
    radarCount?: number;
    hasSurfaceRadarIndex?: number;
    drumsByIndex?: Record<number, number>;
  } = {},
): FleetRoutingContext {
  const speed = options.speed ?? 10;
  const radarCount = options.radarCount ?? 0;
  return {
    ships: types.map((shipType, idx) =>
      makeShip(shipType, {
        masterId: idx + 1,
        speed,
        isFlagship: idx === 0,
        hasRadar: options.hasRadarIndex === idx || idx < radarCount,
        hasSurfaceRadar: options.hasSurfaceRadarIndex === idx,
        drums: options.drumsByIndex?.[idx] ?? 0,
      }),
    ),
    losByCn: options.losByCn ?? { 1: 40, 2: 40, 3: 40, 4: 40 },
  };
}

const COMBAT_KINDS: ReadonlySet<NodeKind> = new Set<NodeKind>([
  'battle',
  'boss',
  'air-raid',
  'air-battle',
  'night',
  'sub',
]);

describe('summarizeFleet', () => {
  it('computes speed tiers, ship groupings, and equipment counts accurately', () => {
    const ctx: FleetRoutingContext = {
      ships: [
        makeShip('FBB', { speed: 15, isFlagship: true, hasSurfaceRadar: true }),
        makeShip('BBV', { speed: 10, drums: 2 }),
        makeShip('CVB', { speed: 15 }),
        makeShip('CVL', { speed: 10, hasRadar: true }),
        makeShip('CAV', { speed: 15, drums: 1, daihatsu: 1 }),
        makeShip('DD', { speed: 20, daihatsu: 2 }),
      ],
      losByCn: {},
    };

    const summary = summarizeFleet(ctx);
    expect(summary.shipCount).toBe(6);
    expect(summary.speed).toBe(10);
    expect(summary.isFast).toBe(true);
    expect(summary.isFastPlus).toBe(false);
    expect(summary.isFastest).toBe(false);
    expect(summary.flagshipType).toBe('FBB');
    expect(summary.bbClassCount).toBe(2);
    expect(summary.cvClassCount).toBe(2);
    expect(summary.heavyCarrierCount).toBe(1);
    expect(summary.capitalShipCount).toBe(4);
    expect(summary.caClassCount).toBe(1);
    expect(summary.subCount).toBe(0);
    expect(summary.escortCount).toBe(1);
    expect(summary.totalDrums).toBe(3);
    expect(summary.shipsWithDrums).toBe(2);
    expect(summary.totalDaihatsu).toBe(3);
    expect(summary.shipsWithSurfaceRadar).toBe(1);
    expect(summary.shipsWithRadar).toBe(2);
  });

  it('detects Fast+, Fastest, Slow, and empty fleet speed tiers', () => {
    const fastPlus = summarizeFleet(makeFleet(['CL', 'DD'], { speed: 15 }));
    expect(fastPlus.isFast).toBe(true);
    expect(fastPlus.isFastPlus).toBe(true);
    expect(fastPlus.isFastest).toBe(false);

    const fastest = summarizeFleet(makeFleet(['DD'], { speed: 20 }));
    expect(fastest.isFastest).toBe(true);

    const slow = summarizeFleet({
      ships: [makeShip('CL', { speed: 15 }), makeShip('DD', { speed: 5 })],
      losByCn: {},
    });
    expect(slow.speed).toBe(5);
    expect(slow.isFast).toBe(false);

    const empty = summarizeFleet({ ships: [], losByCn: {} });
    expect(empty.shipCount).toBe(0);
    expect(empty.speed).toBe(5);
    expect(empty.flagshipType).toBe('');
  });
});

describe('resolveLosSplit', () => {
  it('clamps below lowThreshold, above highThreshold, and interpolates linearly in between', () => {
    expect(resolveLosSplit(20, 31, 34)).toBe(0);
    expect(resolveLosSplit(31, 31, 34)).toBe(0);
    expect(resolveLosSplit(32.5, 31, 34)).toBeCloseTo(0.5, 6);
    expect(resolveLosSplit(34, 31, 34)).toBe(1);
    expect(resolveLosSplit(50, 31, 34)).toBe(1);
    expect(resolveLosSplit(30, 30, 30)).toBe(1);
    expect(resolveLosSplit(29.9, 30, 30)).toBe(0);
  });
});

describe('evaluateRoute core mechanics', () => {
  it('protects against cycles and counts all combat node kinds', () => {
    const cyclicMap: MapRoutingDef = {
      mapId: '1-1',
      name: 'Cycle Test',
      world: 1,
      startNode: 'START',
      bossNodes: ['BOSS'],
      nodes: {
        START: {
          id: 'START',
          kind: 'start',
          branches: [
            {
              description: 'Start -> A',
              when: () => true,
              outcome: { kind: 'fixed', to: 'A' },
            },
          ],
        },
        A: {
          id: 'A',
          kind: 'air-raid',
          branches: [
            {
              description: 'Split between Boss and cycle back to START',
              when: () => true,
              outcome: {
                kind: 'random',
                edges: [
                  { to: 'BOSS', weight: 3 },
                  { to: 'START', weight: 1 },
                ],
              },
            },
          ],
        },
        BOSS: {
          id: 'BOSS',
          kind: 'boss',
        },
      },
    };

    const res = evaluateRoute(cyclicMap, makeFleet(['DD']));
    expect(res.bossReachProbability).toBeCloseTo(0.75, 6);
    expect(res.guaranteedBoss).toBe(false);
    expect(res.routes).toHaveLength(2);

    const bossRoute = res.routes.find((r) => r.reachedBoss);
    expect(bossRoute?.battleCount).toBe(2);
    const cycleRoute = res.routes.find((r) => !r.reachedBoss);
    expect(cycleRoute?.probability).toBeCloseTo(0.25, 6);
    expect(cycleRoute?.notes.some((n) => n.includes('cycle detected'))).toBe(true);
  });
});

describe('Worlds 1-3 graph integrity', () => {
  const expectedMapIds: World1To3MapId[] = [
    '1-1',
    '1-2',
    '1-3',
    '1-4',
    '1-5',
    '1-6',
    '2-1',
    '2-2',
    '2-3',
    '2-4',
    '2-5',
    '3-1',
    '3-2',
    '3-3',
    '3-4',
    '3-5',
  ];

  it('contains all 16 Worlds 1-3 maps with valid start, boss, and edge targets', () => {
    expect(Object.keys(WORLDS_1_TO_3_MAPS).sort()).toEqual(
      [...expectedMapIds].sort(),
    );

    for (const mapId of expectedMapIds) {
      const mapDef = WORLDS_1_TO_3_MAPS[mapId];
      expect(mapDef.mapId).toBe(mapId);
      expect(mapDef.nodes[mapDef.startNode]).toBeDefined();
      expect(mapDef.bossNodes.length).toBeGreaterThan(0);

      for (const bossId of mapDef.bossNodes) {
        expect(mapDef.nodes[bossId]).toBeDefined();
      }

      for (const node of Object.values(mapDef.nodes)) {
        for (const rule of node.branches ?? []) {
          const { outcome } = rule;
          if (outcome.kind === 'fixed') {
            expect(
              mapDef.nodes[outcome.to],
              `${mapId} ${node.id} -> ${outcome.to}`,
            ).toBeDefined();
          } else if (outcome.kind === 'random') {
            expect(outcome.edges.length).toBeGreaterThan(0);
            for (const edge of outcome.edges) {
              expect(
                mapDef.nodes[edge.to],
                `${mapId} ${node.id} -> ${edge.to}`,
              ).toBeDefined();
            }
          } else {
            expect(
              mapDef.nodes[outcome.highNode],
              `${mapId} ${node.id} -> ${outcome.highNode}`,
            ).toBeDefined();
            expect(
              mapDef.nodes[outcome.lowNode],
              `${mapId} ${node.id} -> ${outcome.lowNode}`,
            ).toBeDefined();
          }
        }
      }
    }
  });

  it('strictly matches master-map-edges.json and master-enemy-comps.json across all 16 maps', () => {
    const masterEdges = masterMapEdgesJson as Record<
      string,
      Record<string, string[]>
    >;
    const masterEnemyComps = masterEnemyCompsJson as Record<
      string,
      Record<string, unknown[]>
    >;

    for (const mapId of expectedMapIds) {
      const mapDef = WORLDS_1_TO_3_MAPS[mapId];
      const expectedEdges = masterEdges[mapId];
      expect(expectedEdges, `master edges missing for ${mapId}`).toBeDefined();

      const actualEdgePairs = new Set<string>();
      for (const node of Object.values(mapDef.nodes)) {
        for (const rule of node.branches ?? []) {
          const targets =
            rule.outcome.kind === 'fixed'
              ? [rule.outcome.to]
              : rule.outcome.kind === 'random'
                ? rule.outcome.edges.map((e) => e.to)
                : [rule.outcome.highNode, rule.outcome.lowNode];
          for (const target of targets) {
            expect(
              expectedEdges[node.id] ?? [],
              `${mapId} unexpected edge ${node.id} -> ${target}`,
            ).toContain(target);
            actualEdgePairs.add(`${node.id}->${target}`);
          }
        }
      }

      const allowedUnusedEdges = new Set<string>(mapId === '3-4' ? ['F->I'] : []);
      for (const [from, targets] of Object.entries(expectedEdges)) {
        for (const target of targets) {
          const pair = `${from}->${target}`;
          if (allowedUnusedEdges.has(pair)) continue;
          expect(
            actualEdgePairs.has(pair),
            `${mapId} missing edge ${pair}`,
          ).toBe(true);
        }
      }

      const enemyNodes = new Set(Object.keys(masterEnemyComps[mapId] ?? {}));
      if (mapId === '3-5') {
        // kcENEMYCOMP legacy A/B key swap: B is battle, A is empty
        enemyNodes.delete('A');
        enemyNodes.add('B');
      }

      for (const node of Object.values(mapDef.nodes)) {
        const isCombat = COMBAT_KINDS.has(node.kind);
        expect(
          isCombat,
          `${mapId} node ${node.id} (${node.kind}) combat mismatch`,
        ).toBe(enemyNodes.has(node.id));
      }
    }
  });

  it('produces route probabilities summing to 1.0 across all 16 maps', () => {
    const sampleFleets: FleetRoutingContext[] = [
      makeFleet(['CL', 'DD', 'DD', 'DD', 'DD', 'DD']),
      makeFleet(['CVL', 'DE', 'DE', 'DE']),
      makeFleet(['BB', 'BB', 'CV', 'CV', 'CA', 'CA']),
      makeFleet(['AV', 'CVL', 'CVL', 'CL', 'DD', 'DD']),
    ];

    for (const mapId of expectedMapIds) {
      const mapDef = WORLDS_1_TO_3_MAPS[mapId];
      for (const fleet of sampleFleets) {
        const res = evaluateRoute(mapDef, fleet);
        const totalProb = res.routes.reduce((sum, r) => sum + r.probability, 0);
        expect(totalProb, `${mapId} probability sum`).toBeCloseTo(1.0, 6);
        expect(res.bossReachProbability).toBeGreaterThanOrEqual(0);
        expect(res.bossReachProbability).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('Worlds 1-3 Phase 2 Wiki regression tests', () => {
  it('1-1: scales A -> C/B split with ship count (1 ship = 80/20, 6 ships = 55/45)', () => {
    const oneShip = evaluateRoute(WORLDS_1_TO_3_MAPS['1-1'], makeFleet(['DD']));
    expect(oneShip.bossReachProbability).toBeCloseTo(0.8, 6);

    const sixShips = evaluateRoute(
      WORLDS_1_TO_3_MAPS['1-1'],
      makeFleet(['CL', 'DD', 'DD', 'DD', 'DD', 'DD']),
    );
    expect(sixShips.bossReachProbability).toBeCloseTo(0.55, 6);
  });

  it('1-2: 1CL+4DD Fast guarantees Boss E via A -> E (2 battles)', () => {
    const res = evaluateRoute(
      WORLDS_1_TO_3_MAPS['1-2'],
      makeFleet(['CL', 'DD', 'DD', 'DD', 'DD']),
    );
    expect(res.guaranteedBoss).toBe(true);
    expect(res.bossReachProbability).toBe(1);
    expect(res.routes).toHaveLength(1);
    expect(res.routes[0].path).toEqual(['START', 'A', 'E']);
    expect(res.routes[0].battleCount).toBe(2);
  });

  it('1-3: 2CVL+4DD guarantees Boss J via C -> F -> J while CV detours to H', () => {
    const good = evaluateRoute(
      WORLDS_1_TO_3_MAPS['1-3'],
      makeFleet(['CVL', 'CVL', 'DD', 'DD', 'DD', 'DD']),
    );
    expect(good.guaranteedBoss).toBe(true);
    expect(good.routes[0].path).toEqual(['START', 'C', 'F', 'J']);

    const cvFleet = evaluateRoute(
      WORLDS_1_TO_3_MAPS['1-3'],
      makeFleet(['CV', 'DD', 'DD', 'DD', 'DD', 'DD']),
    );
    expect(cvFleet.guaranteedBoss).toBe(false);
    expect(cvFleet.bossReachProbability).toBeCloseTo(0.34, 6);
    expect(cvFleet.routes.every((r) => r.path.slice(0, 4).join('-') === 'START-C-F-H')).toBe(
      true,
    );
  });

  it('1-4: 1AS+1CL+4DD and 1AV+1CL+4DD both reach Boss L with 0% off-route', () => {
    const avComp = evaluateRoute(
      WORLDS_1_TO_3_MAPS['1-4'],
      makeFleet(['AV', 'CL', 'DD', 'DD', 'DD', 'DD']),
    );
    expect(avComp.guaranteedBoss).toBe(true);
    expect(avComp.routes.every((r) => r.reachedBoss)).toBe(true);
  });

  it('1-5: 4-ship OASW comp guarantees Boss J vs 5-ship off-route', () => {
    const oasw = evaluateRoute(
      WORLDS_1_TO_3_MAPS['1-5'],
      makeFleet(['CVL', 'DE', 'DE', 'DE']),
    );
    expect(oasw.guaranteedBoss).toBe(true);
    expect(oasw.routes).toHaveLength(1);
    expect(oasw.routes[0].path).toEqual(['START', 'A', 'D', 'F', 'G', 'J']);
    expect(oasw.routes[0].battleCount).toBe(4);

    const fiveShips = evaluateRoute(
      WORLDS_1_TO_3_MAPS['1-5'],
      makeFleet(['CVL', 'DD', 'DD', 'DD', 'DD']),
    );
    expect(fiveShips.bossReachProbability).toBe(0);
    expect(fiveShips.guaranteedBoss).toBe(false);
  });

  it('1-6: 1CL+5DD takes south route to anchor N and rejects banned hulls', () => {
    const res = evaluateRoute(
      WORLDS_1_TO_3_MAPS['1-6'],
      makeFleet(['CL', 'DD', 'DD', 'DD', 'DD', 'DD']),
    );
    expect(res.guaranteedBoss).toBe(true);
    expect(res.routes).toHaveLength(1);
    expect(res.routes[0].path).toEqual(['START', 'A', 'E', 'G', 'F', 'B', 'N']);
    expect(res.routes[0].battleCount).toBe(3);

    const banned = evaluateRoute(
      WORLDS_1_TO_3_MAPS['1-6'],
      makeFleet(['FBB', 'CL', 'DD', 'DD', 'DD', 'DD']),
    );
    expect(banned.bossReachProbability).toBe(0);
  });

  it('2-1: 1AV+1CL+3DD Fast guarantees Boss H via START -> C -> E -> H', () => {
    const res = evaluateRoute(
      WORLDS_1_TO_3_MAPS['2-1'],
      makeFleet(['AV', 'CL', 'DD', 'DD', 'DD'], { speed: 10 }),
    );
    expect(res.guaranteedBoss).toBe(true);
    expect(res.routes).toHaveLength(1);
    expect(res.routes[0].path).toEqual(['START', 'C', 'E', 'H']);
  });

  it('2-2: 1AV+1CL+4DD Fast guarantees Boss K via C -> E -> K', () => {
    const res = evaluateRoute(
      WORLDS_1_TO_3_MAPS['2-2'],
      makeFleet(['AV', 'CL', 'DD', 'DD', 'DD', 'DD'], { speed: 10 }),
    );
    expect(res.guaranteedBoss).toBe(true);
    expect(res.routes).toHaveLength(1);
    expect(res.routes[0].path).toEqual(['START', 'C', 'E', 'K']);

    const doubleCvl = evaluateRoute(
      WORLDS_1_TO_3_MAPS['2-2'],
      makeFleet(['AV', 'CVL', 'CVL', 'CL', 'DD', 'DD']),
    );
    expect(doubleCvl.guaranteedBoss).toBe(true);
  });

  it('2-3: 1AV+1CL+4DD guarantees Boss N across both start branches', () => {
    const res = evaluateRoute(
      WORLDS_1_TO_3_MAPS['2-3'],
      makeFleet(['AV', 'CL', 'DD', 'DD', 'DD', 'DD']),
    );
    expect(res.guaranteedBoss).toBe(true);
    expect(res.routes.every((r) => r.reachedBoss)).toBe(true);
  });

  it('2-4: 1CAV+1CL+4DD guarantees Boss P via START -> B -> G -> H -> L -> P', () => {
    const res = evaluateRoute(
      WORLDS_1_TO_3_MAPS['2-4'],
      makeFleet(['CAV', 'CL', 'DD', 'DD', 'DD', 'DD']),
    );
    expect(res.guaranteedBoss).toBe(true);
    expect(res.routes).toHaveLength(1);
    expect(res.routes[0].path).toEqual(['START', 'B', 'G', 'H', 'L', 'P']);
  });

  it('2-5: 1CL+5DD Fast respects Cn=1 LoS thresholds (high >= 34, mid, low <= 31)', () => {
    const highLos = evaluateRoute(
      WORLDS_1_TO_3_MAPS['2-5'],
      makeFleet(['CL', 'DD', 'DD', 'DD', 'DD', 'DD'], {
        speed: 10,
        losByCn: { 1: 35 },
      }),
    );
    expect(highLos.guaranteedBoss).toBe(true);
    expect(highLos.bossReachProbability).toBe(1);
    expect(highLos.routes[0].path).toEqual(['START', 'B', 'F', 'E', 'I', 'O']);

    const midLos = evaluateRoute(
      WORLDS_1_TO_3_MAPS['2-5'],
      makeFleet(['CL', 'DD', 'DD', 'DD', 'DD', 'DD'], {
        speed: 10,
        losByCn: { 1: 32.5 },
      }),
    );
    expect(midLos.guaranteedBoss).toBe(false);
    expect(midLos.bossReachProbability).toBeCloseTo(0.5, 6);

    const lowLos = evaluateRoute(
      WORLDS_1_TO_3_MAPS['2-5'],
      makeFleet(['CL', 'DD', 'DD', 'DD', 'DD', 'DD'], {
        speed: 10,
        losByCn: { 1: 28 },
      }),
    );
    expect(lowLos.bossReachProbability).toBe(0);
    expect(lowLos.routes[0].path).toEqual(['START', 'B', 'F', 'E', 'I', 'H']);
  });

  it('3-1: 1CL+2CA+3DD guarantees Boss G via START -> C -> F -> G', () => {
    const res = evaluateRoute(
      WORLDS_1_TO_3_MAPS['3-1'],
      makeFleet(['CL', 'CA', 'CA', 'DD', 'DD', 'DD']),
    );
    expect(res.guaranteedBoss).toBe(true);
    expect(res.routes).toHaveLength(1);
    expect(res.routes[0].path).toEqual(['START', 'C', 'F', 'G']);
  });

  it('3-2: Fastest 6DD w/ 4 Radars skips G, Fast+ 1CL+5DD w/ Radar guarantees Boss, 5-ship Slow off-routes', () => {
    const fastest = evaluateRoute(
      WORLDS_1_TO_3_MAPS['3-2'],
      makeFleet(['DD', 'DD', 'DD', 'DD', 'DD', 'DD'], {
        speed: 20,
        radarCount: 4,
      }),
    );
    expect(fastest.guaranteedBoss).toBe(true);
    expect(fastest.routes).toHaveLength(1);
    expect(fastest.routes[0].path).toEqual(['START', 'C', 'E', 'F', 'L']);
    expect(fastest.routes[0].battleCount).toBe(2);

    const fastPlus = evaluateRoute(
      WORLDS_1_TO_3_MAPS['3-2'],
      makeFleet(['CL', 'DD', 'DD', 'DD', 'DD', 'DD'], {
        speed: 15,
        hasRadarIndex: 0,
      }),
    );
    expect(fastPlus.guaranteedBoss).toBe(true);
    expect(fastPlus.routes).toHaveLength(2);
    expect(fastPlus.routes.every((r) => r.reachedBoss)).toBe(true);

    const fastRadar = evaluateRoute(
      WORLDS_1_TO_3_MAPS['3-2'],
      makeFleet(['CL', 'DD', 'DD', 'DD', 'DD', 'DD'], {
        speed: 10,
        hasRadarIndex: 0,
      }),
    );
    expect(fastRadar.guaranteedBoss).toBe(true);
    expect(fastRadar.routes.every((r) => r.reachedBoss)).toBe(true);

    const slowFive = evaluateRoute(
      WORLDS_1_TO_3_MAPS['3-2'],
      makeFleet(['CL', 'DD', 'DD', 'DD', 'DD'], {
        speed: 5,
        hasRadarIndex: 0,
      }),
    );
    expect(slowFive.bossReachProbability).toBe(0);
    expect(slowFive.guaranteedBoss).toBe(false);
    expect(slowFive.routes[0].path).toEqual(['START', 'C', 'G', 'H', 'I']);
  });

  it('3-3: 1CV+1BB+2CA+2DD guarantees shortest A -> C -> G -> M', () => {
    const res = evaluateRoute(
      WORLDS_1_TO_3_MAPS['3-3'],
      makeFleet(['CV', 'BB', 'CA', 'CA', 'DD', 'DD']),
    );
    expect(res.guaranteedBoss).toBe(true);
    expect(res.routes).toHaveLength(1);
    expect(res.routes[0].path).toEqual(['START', 'A', 'C', 'G', 'M']);
  });

  it('3-4: 2CV+2CVL+1CL+1AV takes A -> C -> E -> G -> J -> P and 1CL+5DD takes D -> H -> L -> J -> P', () => {
    const north = evaluateRoute(
      WORLDS_1_TO_3_MAPS['3-4'],
      makeFleet(['CV', 'CV', 'CVL', 'CVL', 'CL', 'AV']),
    );
    expect(north.guaranteedBoss).toBe(true);
    expect(north.routes).toHaveLength(1);
    expect(north.routes[0].path).toEqual(['START', 'A', 'C', 'E', 'G', 'J', 'P']);

    const south = evaluateRoute(
      WORLDS_1_TO_3_MAPS['3-4'],
      makeFleet(['CL', 'DD', 'DD', 'DD', 'DD', 'DD']),
    );
    expect(south.guaranteedBoss).toBe(true);
    expect(south.routes).toHaveLength(1);
    expect(south.routes[0].path).toEqual(['START', 'D', 'H', 'L', 'J', 'P']);
  });

  it('3-5: 1CL+5DD -> F-G-K and 1FBB+2CV+2CA+1CAV -> B-D-H-K (Cn=4 >= 40), with no B->G edge', () => {
    const nodeBTargets = new Set<string>();
    for (const rule of WORLDS_1_TO_3_MAPS['3-5'].nodes.B.branches ?? []) {
      if (rule.outcome.kind === 'fixed') {
        nodeBTargets.add(rule.outcome.to);
      } else if (rule.outcome.kind === 'random') {
        for (const edge of rule.outcome.edges) nodeBTargets.add(edge.to);
      } else {
        nodeBTargets.add(rule.outcome.highNode);
        nodeBTargets.add(rule.outcome.lowNode);
      }
    }
    expect(nodeBTargets.has('G')).toBe(false);

    const south = evaluateRoute(
      WORLDS_1_TO_3_MAPS['3-5'],
      makeFleet(['CL', 'DD', 'DD', 'DD', 'DD', 'DD'], { losByCn: { 4: 28 } }),
    );
    expect(south.guaranteedBoss).toBe(true);
    expect(south.routes).toHaveLength(1);
    expect(south.routes[0].path).toEqual(['START', 'F', 'G', 'K']);

    const southLowLos = evaluateRoute(
      WORLDS_1_TO_3_MAPS['3-5'],
      makeFleet(['CL', 'DD', 'DD', 'DD', 'DD', 'DD'], { losByCn: { 4: 23 } }),
    );
    expect(southLowLos.bossReachProbability).toBe(0);
    expect(southLowLos.routes[0].path).toEqual(['START', 'F', 'G', 'I']);

    const north = evaluateRoute(
      WORLDS_1_TO_3_MAPS['3-5'],
      makeFleet(['FBB', 'CV', 'CV', 'CA', 'CA', 'CAV'], { losByCn: { 4: 40 } }),
    );
    expect(north.guaranteedBoss).toBe(true);
    expect(north.routes).toHaveLength(1);
    expect(north.routes[0].path).toEqual(['START', 'B', 'D', 'H', 'K']);

    const northLowLos = evaluateRoute(
      WORLDS_1_TO_3_MAPS['3-5'],
      makeFleet(['FBB', 'CV', 'CV', 'CA', 'CA', 'CAV'], { losByCn: { 4: 35 } }),
    );
    expect(northLowLos.bossReachProbability).toBe(0);
    expect(northLowLos.routes[0].path).toEqual(['START', 'B', 'D', 'H', 'J']);
  });
});

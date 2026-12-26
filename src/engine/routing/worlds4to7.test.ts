import { describe, expect, it } from 'vitest';
import masterEnemyComps from '../../../public/vendor/master-enemy-comps.json';
import masterMapEdges from '../../../public/vendor/master-map-edges.json';
import type { ShipSpeed } from '../../types/domain';
import { evaluateRoute } from './evaluator';
import type {
  FleetRoutingContext,
  FleetShipRoutingInfo,
  MapRoutingDef,
} from './types';
import {
  AKITSU_MARU,
  AKITSUSHIMA,
  ASHIGARA,
  HAGURO,
  KAMIKAZE,
  KISARAGI,
  MUTSU_K2,
  MYOUKOU,
  NAGATO_K2,
  SHOUHOU,
  SHOUKAKU,
  TAIYOU_CLASS,
  TAKAO,
  WORLDS_4_TO_7_MAPS,
  YUUBARI,
  ZUIKAKU,
  hasAnyMasterId,
  type World4To7MapId,
} from './worlds4to7';

type ShipSpec = string | ({ shipType: string } & Partial<FleetShipRoutingInfo>);

function makeFleet(
  specs: ShipSpec[],
  opts?: {
    speed?: ShipSpeed;
    losByCn?: Partial<Record<1 | 2 | 3 | 4, number>>;
    phase?: number;
    hqLevel?: number;
  },
): FleetRoutingContext {
  const defaultSpeed = opts?.speed ?? 10;
  const ships: FleetShipRoutingInfo[] = specs.map((spec, idx) => {
    if (typeof spec === 'string') {
      return {
        masterId: 9000 + idx,
        shipType: spec,
        speed: defaultSpeed,
        isFlagship: idx === 0,
      };
    }
    return {
      masterId: spec.masterId ?? 9000 + idx,
      speed: spec.speed ?? defaultSpeed,
      isFlagship: spec.isFlagship ?? idx === 0,
      drums: spec.drums,
      daihatsu: spec.daihatsu,
      hasRadar: spec.hasRadar,
      hasSurfaceRadar: spec.hasSurfaceRadar,
      hasSeaplane: spec.hasSeaplane,
      shipType: spec.shipType,
    };
  });
  return {
    ships,
    losByCn: opts?.losByCn ?? {},
    phase: opts?.phase,
    hqLevel: opts?.hqLevel ?? 120,
  };
}

function collectMapEdges(mapDef: MapRoutingDef): Array<[string, string]> {
  const pairs: Array<[string, string]> = [];
  for (const [from, node] of Object.entries(mapDef.nodes)) {
    for (const rule of node.branches ?? []) {
      if (rule.outcome.kind === 'fixed') {
        pairs.push([from, rule.outcome.to]);
      } else if (rule.outcome.kind === 'random') {
        for (const edge of rule.outcome.edges) {
          pairs.push([from, edge.to]);
        }
      } else {
        pairs.push([from, rule.outcome.highNode]);
        pairs.push([from, rule.outcome.lowNode]);
      }
    }
  }
  return pairs;
}

const EXPECTED_MAP_IDS: World4To7MapId[] = [
  '4-1', '4-2', '4-3', '4-4', '4-5',
  '5-1', '5-2', '5-3', '5-4', '5-5',
  '6-1', '6-2', '6-3', '6-4', '6-5',
  '7-1', '7-2', '7-3', '7-4', '7-5',
];

const COMBAT_KINDS = new Set(['battle', 'boss', 'air-raid', 'air-battle', 'night', 'sub']);

describe('hasAnyMasterId and remodel-chain constants', () => {
  it('matches ships by remodel chain master IDs', () => {
    const fleet = makeFleet([
      { shipType: 'CVB', masterId: SHOUKAKU[2] },
      { shipType: 'CVB', masterId: ZUIKAKU[3] },
      { shipType: 'DD', masterId: KAMIKAZE[1] },
    ]);
    expect(hasAnyMasterId(fleet, SHOUKAKU)).toBe(true);
    expect(hasAnyMasterId(fleet, ZUIKAKU)).toBe(true);
    expect(hasAnyMasterId(fleet, KAMIKAZE)).toBe(true);
    expect(hasAnyMasterId(fleet, SHOUHOU)).toBe(false);
    expect(hasAnyMasterId(fleet, YUUBARI)).toBe(false);
    expect(hasAnyMasterId(fleet, NAGATO_K2)).toBe(false);
    expect(hasAnyMasterId(fleet, MUTSU_K2)).toBe(false);
    expect(hasAnyMasterId(fleet, AKITSUSHIMA)).toBe(false);
    expect(hasAnyMasterId(fleet, KISARAGI)).toBe(false);
    expect(hasAnyMasterId(fleet, HAGURO)).toBe(false);
    expect(hasAnyMasterId(fleet, ASHIGARA)).toBe(false);
    expect(hasAnyMasterId(fleet, MYOUKOU)).toBe(false);
    expect(hasAnyMasterId(fleet, TAKAO)).toBe(false);
    expect(hasAnyMasterId(fleet, AKITSU_MARU)).toBe(false);
    expect(hasAnyMasterId(fleet, TAIYOU_CLASS)).toBe(false);
  });
});

describe('WORLDS_4_TO_7_MAPS graph integrity & vendor alignment', () => {
  it('defines all 20 maps across Worlds 4-7', () => {
    expect(Object.keys(WORLDS_4_TO_7_MAPS).sort()).toEqual([...EXPECTED_MAP_IDS].sort());
  });

  it.each(EXPECTED_MAP_IDS)(
    'map %s strictly uses only edges present in master-map-edges.json and valid thresholds/weights',
    (mapId) => {
      const mapDef = WORLDS_4_TO_7_MAPS[mapId];
      const vendorEdges = masterMapEdges[mapId] as Record<string, string[]>;
      expect(vendorEdges).toBeDefined();
      expect(mapDef.mapId).toBe(mapId);
      expect(mapDef.world).toBe(Number(mapId.split('-')[0]));
      expect(mapDef.nodes[mapDef.startNode]).toBeDefined();
      expect(mapDef.nodes[mapDef.startNode].kind).toBe('start');
      expect(mapDef.bossNodes.length).toBeGreaterThan(0);

      for (const bossId of mapDef.bossNodes) {
        expect(mapDef.nodes[bossId]).toBeDefined();
        expect(mapDef.nodes[bossId].kind).toBe('boss');
      }

      for (const [nodeKey, node] of Object.entries(mapDef.nodes)) {
        expect(node.id).toBe(nodeKey);
        if (!node.branches) continue;
        for (const rule of node.branches) {
          expect(rule.description.length).toBeGreaterThan(0);
          if (rule.outcome.kind === 'fixed') {
            expect(mapDef.nodes[rule.outcome.to]).toBeDefined();
          } else if (rule.outcome.kind === 'random') {
            expect(rule.outcome.edges.length).toBeGreaterThan(0);
            for (const edge of rule.outcome.edges) {
              expect(mapDef.nodes[edge.to]).toBeDefined();
              expect(edge.weight).toBeGreaterThan(0);
            }
          } else {
            expect(mapDef.nodes[rule.outcome.highNode]).toBeDefined();
            expect(mapDef.nodes[rule.outcome.lowNode]).toBeDefined();
            expect(rule.outcome.highThreshold).toBeGreaterThan(rule.outcome.lowThreshold);
          }
        }
      }

      for (const [from, to] of collectMapEdges(mapDef)) {
        const allowed = vendorEdges[from] ?? [];
        expect(allowed, `Edge ${from}->${to} in ${mapId} missing from master-map-edges.json`).toContain(to);
      }
    },
  );

  it.each(EXPECTED_MAP_IDS.filter((id) => id <= '7-2'))(
    'map %s combat node kinds match master-enemy-comps.json',
    (mapId) => {
      const mapDef = WORLDS_4_TO_7_MAPS[mapId];
      const enemyNodes = new Set(Object.keys((masterEnemyComps as Record<string, Record<string, unknown>>)[mapId] ?? {}));
      const combatNodes = new Set(
        Object.values(mapDef.nodes)
          .filter((n) => COMBAT_KINDS.has(n.kind))
          .map((n) => n.id),
      );
      expect([...combatNodes].sort()).toEqual([...enemyNodes].sort());
    },
  );
});

describe('World 4 routing regression tests', () => {
  it('4-1: 2CVL + 1CL + 3DD guarantees boss J via A-B-D-G-J or C-F-D-G-J', () => {
    const res = evaluateRoute(WORLDS_4_TO_7_MAPS['4-1'], makeFleet(['CVL', 'CVL', 'CL', 'DD', 'DD', 'DD']));
    expect(res.guaranteedBoss).toBe(true);
    expect(res.bossReachProbability).toBeCloseTo(1, 5);
    expect(res.routes.map((r) => r.path)).toContainEqual(['START', 'A', 'B', 'D', 'G', 'J']);
    expect(res.routes.map((r) => r.path)).toContainEqual(['START', 'C', 'F', 'D', 'G', 'J']);
  });

  it('4-2: 2CV + 1CL + 3DD guarantees boss L via A-C-L and B-D-C-L', () => {
    const res = evaluateRoute(WORLDS_4_TO_7_MAPS['4-2'], makeFleet(['CV', 'CV', 'CL', 'DD', 'DD', 'DD']));
    expect(res.guaranteedBoss).toBe(true);
    expect(res.routes[0].path).toEqual(['START', 'A', 'C', 'L']);
    expect(res.routes[1].path).toEqual(['START', 'B', 'D', 'C', 'L']);
  });

  it('4-3: 1BB + 2CV + 1CA + 2DD reaches boss N via C-F-K-L-N / C-F-K-N', () => {
    const res = evaluateRoute(WORLDS_4_TO_7_MAPS['4-3'], makeFleet(['BB', 'CV', 'CV', 'CA', 'DD', 'DD']));
    expect(res.bossReachProbability).toBeGreaterThan(0);
    expect(res.routes.some((r) => r.reachedBoss && r.path[1] === 'C')).toBe(true);
  });

  it('4-4: 2DD + 1CL + 2CV + 1BB/1CA guarantees boss K via A-E-I-K', () => {
    const withBb = evaluateRoute(WORLDS_4_TO_7_MAPS['4-4'], makeFleet(['BB', 'CV', 'CV', 'CL', 'DD', 'DD']));
    expect(withBb.guaranteedBoss).toBe(true);
    expect(withBb.routes[0].path).toEqual(['START', 'A', 'E', 'I', 'K']);

    const withCa = evaluateRoute(WORLDS_4_TO_7_MAPS['4-4'], makeFleet(['CA', 'CV', 'CV', 'CL', 'DD', 'DD']));
    expect(withCa.guaranteedBoss).toBe(true);
    expect(withCa.routes[0].path).toEqual(['START', 'A', 'E', 'I', 'K']);
  });

  it('4-5: explicitly has zero D->E, E->H, H->M, M->T edges and routes Fast+ and standard comps cleanly', () => {
    const map45 = WORLDS_4_TO_7_MAPS['4-5'];
    const edges = collectMapEdges(map45).map(([u, v]) => `${u}->${v}`);
    expect(edges).not.toContain('D->E');
    expect(edges).not.toContain('E->H');
    expect(edges).not.toContain('H->M');
    expect(edges).not.toContain('M->T');
    expect(map45.nodes.A.isActiveBranch).toBe(true);
    expect(map45.nodes.C.isActiveBranch).toBe(true);
    expect(map45.nodes.I.isActiveBranch).toBe(true);

    const fastPlus = evaluateRoute(map45, makeFleet(['FBB', 'FBB', 'CVB', 'CV', 'CA', 'CA'], { speed: 15 }));
    expect(fastPlus.guaranteedBoss).toBe(true);
    expect(fastPlus.routes.map((r) => r.path)).toEqual([
      ['START', 'A', 'D', 'H', 'T'],
      ['START', 'C', 'D', 'H', 'T'],
    ]);

    const standard = evaluateRoute(
      map45,
      makeFleet(['BB', 'CVB', 'CVB', 'CA', 'CL', 'DD'], { speed: 5, losByCn: { 2: 75 } }),
    );
    expect(standard.guaranteedBoss).toBe(true);
    expect(standard.routes.map((r) => r.path)).toEqual([
      ['START', 'A', 'D', 'H', 'K', 'T'],
      ['START', 'C', 'D', 'H', 'K', 'T'],
    ]);

    const standardLowLos = evaluateRoute(
      map45,
      makeFleet(['BB', 'CVB', 'CVB', 'CA', 'CL', 'DD'], { speed: 5, losByCn: { 2: 50 } }),
    );
    expect(standardLowLos.bossReachProbability).toBe(0);
    expect(standardLowLos.routes.every((r) => r.path.at(-1) === 'L')).toBe(true);
  });
});

describe('World 5 routing regression tests', () => {
  it('5-1: 1BB + 1CVL + 1CA + 1CL + 2DD guarantees boss J via B-C-F-J', () => {
    const res = evaluateRoute(WORLDS_4_TO_7_MAPS['5-1'], makeFleet(['BB', 'CVL', 'CA', 'CL', 'DD', 'DD']));
    expect(res.guaranteedBoss).toBe(true);
    expect(res.routes[0].path).toEqual(['START', 'B', 'C', 'F', 'J']);
  });

  it('5-2: Shoukaku + Zuikaku + 2CA + 2DD with Cn=2 LoS >= 70 guarantees boss O via B-C-D-F-O; low LoS goes to H', () => {
    const fleet = [
      { shipType: 'CVB', masterId: SHOUKAKU[2] },
      { shipType: 'CVB', masterId: ZUIKAKU[2] },
      'CA',
      'CA',
      'DD',
      'DD',
    ];
    const pass = evaluateRoute(WORLDS_4_TO_7_MAPS['5-2'], makeFleet(fleet, { speed: 10, losByCn: { 2: 75 } }));
    expect(pass.guaranteedBoss).toBe(true);
    expect(pass.routes[0].path).toEqual(['START', 'B', 'C', 'D', 'F', 'O']);

    const fail = evaluateRoute(WORLDS_4_TO_7_MAPS['5-2'], makeFleet(fleet, { speed: 10, losByCn: { 2: 50 } }));
    expect(fail.bossReachProbability).toBe(0);
    expect(fail.routes[0].path).toEqual(['START', 'B', 'C', 'D', 'F', 'H']);
  });

  it('5-2: Shouhou + Yuubari + 2CA + 2DD branches through D-G and L->K->O when Fast+', () => {
    const fleet = [
      { shipType: 'CL', masterId: YUUBARI[4] },
      { shipType: 'CVL', masterId: SHOUHOU[1] },
      'CA',
      'CA',
      'DD',
      'DD',
    ];
    const res = evaluateRoute(WORLDS_4_TO_7_MAPS['5-2'], makeFleet(fleet, { speed: 15, losByCn: { 2: 70 } }));
    expect(res.guaranteedBoss).toBe(true);
    expect(res.routes.map((r) => r.path)).toEqual([
      ['START', 'B', 'C', 'D', 'G', 'J', 'L', 'K', 'O'],
      ['START', 'B', 'C', 'D', 'G', 'L', 'K', 'O'],
    ]);
  });

  it('5-3: Fast 1CL + 2DD + 3CA night route reaches boss Q via D-G-I-O-K-E-Q', () => {
    const map53 = WORLDS_4_TO_7_MAPS['5-3'];
    expect(map53.nodes.O.isActiveBranch).toBe(true);
    const res = evaluateRoute(map53, makeFleet(['CL', 'CA', 'CA', 'CAV', 'DD', 'DD'], { speed: 10 }));
    expect(res.guaranteedBoss).toBe(true);
    expect(res.routes[0].path).toEqual(['START', 'D', 'G', 'I', 'O', 'K', 'E', 'Q']);
  });

  it('5-4: Fast middle/south route vs north route with Cn=2 LoS', () => {
    const middle = evaluateRoute(
      WORLDS_4_TO_7_MAPS['5-4'],
      makeFleet(['FBB', 'CA', 'CL', 'DD', 'DD', 'DD'], { speed: 10, losByCn: { 2: 50 } }),
    );
    expect(middle.guaranteedBoss).toBe(true);
    expect(middle.routes[0].path).toEqual(['START', 'B', 'E', 'H', 'I', 'J', 'M', 'P']);

    const north = evaluateRoute(
      WORLDS_4_TO_7_MAPS['5-4'],
      makeFleet(['BB', 'BB', 'CV', 'CV', 'CA', 'CA'], { speed: 5, losByCn: { 2: 65 } }),
    );
    expect(north.guaranteedBoss).toBe(true);
    expect(north.routes[0].path).toEqual(['START', 'B', 'C', 'G', 'L', 'P']);
  });

  it('5-5: central, south, north, and visited-node (N->M->O) routing with Cn=2 LoS', () => {
    const map55 = WORLDS_4_TO_7_MAPS['5-5'];
    expect(map55.nodes.F.isActiveBranch).toBe(true);

    // Central route (1FBB+1CVL+1CA+1CL+2DD) -> B-F-D-H-N-O-S
    const central = evaluateRoute(
      map55,
      makeFleet(['FBB', 'CVL', 'CA', 'CL', 'DD', 'DD'], { speed: 10, losByCn: { 2: 70 } }),
    );
    expect(central.guaranteedBoss).toBe(true);
    expect(central.routes[0].path).toEqual(['START', 'B', 'F', 'D', 'H', 'N', 'O', 'S']);

    const centralFail = evaluateRoute(
      map55,
      makeFleet(['FBB', 'CVL', 'CA', 'CL', 'DD', 'DD'], { speed: 10, losByCn: { 2: 50 } }),
    );
    expect(centralFail.bossReachProbability).toBe(0);
    expect(centralFail.routes[0].path.at(-1)).toBe('R');

    // Drum-equipped fleet tests visited?.has('N') cycle guard: A-C-E-G-I-L-N-M-O-S
    const drumVisited = evaluateRoute(
      map55,
      makeFleet(
        [
          { shipType: 'FBB', drums: 1 },
          { shipType: 'CVL', drums: 1 },
          { shipType: 'CVL', drums: 1 },
          { shipType: 'CL', drums: 1 },
          'DD',
          'DD',
        ],
        { speed: 10, losByCn: { 2: 70 } },
      ),
    );
    expect(drumVisited.guaranteedBoss).toBe(true);
    expect(drumVisited.routes[0].path).toEqual(['START', 'A', 'C', 'E', 'G', 'I', 'L', 'N', 'M', 'O', 'S']);

    // South route (Fast+ 1FBB+1CL+4DD) -> A-C-E-H-N-O-S
    const south = evaluateRoute(
      map55,
      makeFleet(['FBB', 'CL', 'DD', 'DD', 'DD', 'DD'], { speed: 15, losByCn: { 2: 70 } }),
    );
    expect(south.guaranteedBoss).toBe(true);
    expect(south.routes[0].path).toEqual(['START', 'A', 'C', 'E', 'H', 'N', 'O', 'S']);

    // North route (heavy fleet) -> B-K-P-S with Cn=2 LoS >= 80
    const north = evaluateRoute(
      map55,
      makeFleet(['BB', 'BB', 'CVB', 'CV', 'CA', 'CA'], { speed: 5, losByCn: { 2: 82 } }),
    );
    expect(north.guaranteedBoss).toBe(true);
    expect(north.routes[0].path).toEqual(['START', 'B', 'K', 'P', 'S']);
  });
});

describe('World 6 routing regression tests', () => {
  it('6-1: Taigei/AS + 3SS + 2DD with Cn=4 LoS >= 25 reaches boss K via A-F-G-H-K', () => {
    const res = evaluateRoute(
      WORLDS_4_TO_7_MAPS['6-1'],
      makeFleet(['AS', 'SS', 'SSV', 'SSV', 'DD', 'DD'], { speed: 5, losByCn: { 4: 28 } }),
    );
    expect(res.guaranteedBoss).toBe(true);
    expect(res.routes[0].path).toEqual(['START', 'A', 'F', 'G', 'H', 'K']);
  });

  it('6-1: 1CV + 1CL + 1CLT + 3SS with Cn=4 LoS >= 36 reaches boss K via C-F-G-H-K (85%)', () => {
    const res = evaluateRoute(
      WORLDS_4_TO_7_MAPS['6-1'],
      makeFleet(['CV', 'CL', 'CLT', 'SS', 'SSV', 'SSV'], { speed: 5, losByCn: { 4: 40 } }),
    );
    expect(res.bossReachProbability).toBeCloseTo(0.85, 5);
    expect(res.routes[0].path).toEqual(['START', 'C', 'F', 'G', 'H', 'K']);
  });

  it('6-2: 1BB + 1CV + 2CA + 2DD reaches boss K via C-E-I-K with Cn=3 LoS >= 40', () => {
    const res = evaluateRoute(
      WORLDS_4_TO_7_MAPS['6-2'],
      makeFleet(['BB', 'CV', 'CA', 'CA', 'DD', 'DD'], { losByCn: { 3: 41 } }),
    );
    expect(res.guaranteedBoss).toBe(true);
    expect(res.routes[0].path).toEqual(['START', 'C', 'E', 'I', 'K']);
  });

  it('6-3: enforces canSortie and routes 1AV+1CL+4DD (G) vs 1AV+2CL+3DD (F/G)', () => {
    const map63 = WORLDS_4_TO_7_MAPS['6-3'];
    expect(map63.nodes.A.isActiveBranch).toBe(true);

    const invalid = evaluateRoute(map63, makeFleet(['BB', 'AV', 'CL', 'DD', 'DD', 'DD']));
    expect(invalid.bossReachProbability).toBe(0);

    const fourDd = evaluateRoute(map63, makeFleet(['AV', 'CL', 'DD', 'DD', 'DD', 'DD'], { losByCn: { 3: 42 } }));
    expect(fourDd.guaranteedBoss).toBe(true);
    expect(fourDd.routes[0].path).toEqual(['START', 'A', 'C', 'E', 'G', 'H', 'J']);

    const twoCl = evaluateRoute(map63, makeFleet(['AV', 'CL', 'CL', 'DD', 'DD', 'DD'], { losByCn: { 3: 42 } }));
    expect(twoCl.guaranteedBoss).toBe(true);
    expect(twoCl.routes.map((r) => r.path)).toEqual([
      ['START', 'A', 'C', 'E', 'F', 'H', 'J'],
      ['START', 'A', 'C', 'E', 'G', 'H', 'J'],
    ]);
  });

  it('6-4: enforces canSortie and routes Nagato K2 + Mutsu K2 + Akitsushima left start vs right start', () => {
    const map64 = WORLDS_4_TO_7_MAPS['6-4'];

    const invalid = evaluateRoute(map64, makeFleet(['BB', 'BB', 'BB', 'CL', 'DD', 'DD']));
    expect(invalid.bossReachProbability).toBe(0);

    const leftNagatoMutsu = evaluateRoute(
      map64,
      makeFleet(
        [
          { shipType: 'BB', masterId: NAGATO_K2[0] },
          { shipType: 'BB', masterId: MUTSU_K2[0] },
          { shipType: 'AV', masterId: AKITSUSHIMA[1] },
          'CL',
          'DD',
          'DD',
        ],
        { speed: 5 },
      ),
    );
    expect(leftNagatoMutsu.guaranteedBoss).toBe(true);
    expect(leftNagatoMutsu.routes[0].path).toEqual(['START', 'A', 'D', 'C', 'F', 'N']);

    const leftFastCl = evaluateRoute(map64, makeFleet(['CL', 'CA', 'AV', 'DD', 'DD', 'DD'], { speed: 10 }));
    expect(leftFastCl.guaranteedBoss).toBe(true);
    expect(leftFastCl.routes[0].path).toEqual(['START', 'B', 'D', 'C', 'F', 'N']);

    const right = evaluateRoute(map64, makeFleet(['FBB', 'CA', 'CV', 'CL', 'DD', 'DD'], { speed: 10 }));
    expect(right.guaranteedBoss).toBe(true);
    expect(right.routes[0].path).toEqual(['START', 'M', 'K', 'J', 'I', 'N']);

    const rightHeavy = evaluateRoute(map64, makeFleet(['BB', 'BB', 'CV', 'CL', 'DD', 'DD'], { speed: 10 }));
    expect(rightHeavy.guaranteedBoss).toBe(true);
    expect(rightHeavy.routes[0].path).toEqual(['START', 'M', 'K', 'H', 'J', 'I', 'N']);
  });

  it('6-5: north (1BB+2CV+1CA+1CL+1DD) vs south (1BB+1CAV+1CA+1CL+2DD) with Cn=3 LoS', () => {
    const north = evaluateRoute(
      WORLDS_4_TO_7_MAPS['6-5'],
      makeFleet(['BB', 'CVB', 'CV', 'CA', 'CL', 'DD'], { losByCn: { 3: 55 } }),
    );
    expect(north.guaranteedBoss).toBe(true);
    expect(north.routes[0].path).toEqual(['START', 'A', 'C', 'D', 'G', 'M']);

    const northClt = evaluateRoute(
      WORLDS_4_TO_7_MAPS['6-5'],
      makeFleet(['BB', 'CAV', 'CLT', 'CL', 'DD', 'DD'], { losByCn: { 3: 55 } }),
    );
    expect(northClt.guaranteedBoss).toBe(true);
    expect(northClt.routes[0].path).toEqual(['START', 'A', 'C', 'D', 'G', 'M']);

    const pureSouth = evaluateRoute(
      WORLDS_4_TO_7_MAPS['6-5'],
      makeFleet(['BB', 'CAV', 'CA', 'CL', 'DD', 'DD'], { losByCn: { 3: 40 } }),
    );
    expect(pureSouth.guaranteedBoss).toBe(true);
    expect(pureSouth.routes[0].path).toEqual(['START', 'B', 'F', 'I', 'J', 'M']);
  });
});

describe('World 7 routing regression tests', () => {
  it('7-1: 1CL + 4DD guarantees boss K via D-E-G-H-K, while heavy 6-ship off-routes', () => {
    const boss = evaluateRoute(WORLDS_4_TO_7_MAPS['7-1'], makeFleet(['CL', 'DD', 'DD', 'DD', 'DD']));
    expect(boss.guaranteedBoss).toBe(true);
    expect(boss.routes[0].path).toEqual(['START', 'D', 'E', 'G', 'H', 'K']);

    const heavySix = evaluateRoute(
      WORLDS_4_TO_7_MAPS['7-1'],
      makeFleet(['BB', 'CV', 'CA', 'CL', 'DD', 'DD']),
    );
    expect(heavySix.bossReachProbability).toBe(0);
    expect(heavySix.routes[0].path).toEqual(['START', 'B', 'A', 'C', 'E', 'G', 'H', 'J']);
  });

  it('7-2: Phase 1 (boss G) vs Phase 2 (boss M) using bossNodesByPhase', () => {
    const map72 = WORLDS_4_TO_7_MAPS['7-2'];
    expect(map72.bossNodesByPhase).toEqual({ 1: ['G'], 2: ['M'] });

    const p1 = evaluateRoute(map72, makeFleet(['CVL', 'CL', 'DE', 'DE', 'DE'], { speed: 5, phase: 1 }));
    expect(p1.guaranteedBoss).toBe(true);
    expect(p1.routes[0].path).toEqual(['START', 'C', 'E', 'G']);

    const p2 = evaluateRoute(
      map72,
      makeFleet(['FBB', 'CVL', 'CVL', 'CL', 'DD', 'DD'], { speed: 10, phase: 2, losByCn: { 4: 72 } }),
    );
    expect(p2.guaranteedBoss).toBe(true);
    expect(p2.routes[0].path).toEqual(['START', 'B', 'C', 'D', 'I', 'M']);
  });

  it('7-3: Phase 1 (boss E) vs Phase 2 (boss P with Haguro + Kamikaze + Ashigara)', () => {
    const map73 = WORLDS_4_TO_7_MAPS['7-3'];
    expect(map73.bossNodesByPhase).toEqual({ 1: ['E'], 2: ['P'] });

    const p1 = evaluateRoute(map73, makeFleet(['CA', 'CL', 'DD', 'DD', 'DD'], { speed: 10, phase: 1 }));
    expect(p1.guaranteedBoss).toBe(true);
    expect(p1.routes[0].path).toEqual(['START', 'A', 'B', 'C', 'D', 'E']);

    const p2 = evaluateRoute(
      map73,
      makeFleet(
        [
          { shipType: 'CA', masterId: HAGURO[2] },
          { shipType: 'CA', masterId: ASHIGARA[2] },
          { shipType: 'DD', masterId: KAMIKAZE[1] },
          'CL',
          'DD',
          'DD',
        ],
        { speed: 10, phase: 2 },
      ),
    );
    expect(p2.guaranteedBoss).toBe(true);
    expect(p2.routes[0].path).toEqual(['START', 'A', 'C', 'D', 'G', 'P']);
  });

  it('7-4: standard 1BBV+1CVL+1CL+1DD+2DE takes A-B-E-J-L-P; 5-ship CT+3DE+Taiyou skips L via J-P', () => {
    const map74 = WORLDS_4_TO_7_MAPS['7-4'];
    expect(map74.nodes.F.isActiveBranch).toBe(true);

    const standard = evaluateRoute(
      map74,
      makeFleet(['BBV', 'CVL', 'CL', 'DD', 'DE', 'DE'], { speed: 5, losByCn: { 4: 42 } }),
    );
    expect(standard.guaranteedBoss).toBe(true);
    expect(standard.routes[0].path).toEqual(['START', 'A', 'B', 'E', 'J', 'L', 'P']);

    const taiyouShortcut = evaluateRoute(
      map74,
      makeFleet(
        ['CT', 'DE', 'DE', 'DE', { shipType: 'CVL', masterId: TAIYOU_CLASS[2] }],
        { speed: 5, losByCn: { 4: 42 } },
      ),
    );
    expect(taiyouShortcut.guaranteedBoss).toBe(true);
    expect(taiyouShortcut.routes[0].path).toEqual(['START', 'A', 'B', 'E', 'J', 'P']);
  });

  it('7-5: supports Phase 1 (K), Phase 2 (Q), and Phase 3 (T with Cn=4 LoS >= 63 / < 58 off-route S)', () => {
    const map75 = WORLDS_4_TO_7_MAPS['7-5'];
    expect(map75.bossNodesByPhase).toEqual({ 1: ['K'], 2: ['Q'], 3: ['T'] });
    expect(map75.nodes.F.isActiveBranch).toBe(true);
    expect(map75.nodes.H.isActiveBranch).toBe(true);
    expect(map75.nodes.O.isActiveBranch).toBe(true);

    const fleet = ['FBB', 'CVL', 'CAV', 'CL', 'DD', 'DD'];

    const p1 = evaluateRoute(map75, makeFleet(fleet, { speed: 10, phase: 1 }));
    expect(p1.guaranteedBoss).toBe(true);
    expect(p1.routes[0].path).toEqual(['START', 'A', 'B', 'D', 'F', 'G', 'H', 'K']);

    const p2 = evaluateRoute(map75, makeFleet(fleet, { speed: 10, phase: 2 }));
    expect(p2.guaranteedBoss).toBe(true);
    expect(p2.routes[0].path).toEqual(['START', 'A', 'B', 'D', 'F', 'J', 'O', 'Q']);

    const p3 = evaluateRoute(map75, makeFleet(fleet, { speed: 10, phase: 3, losByCn: { 4: 66 } }));
    expect(p3.guaranteedBoss).toBe(true);
    expect(p3.routes[0].path).toEqual(['START', 'A', 'B', 'D', 'F', 'J', 'O', 'P', 'R', 'T']);

    const p3Shortcut = evaluateRoute(
      map75,
      makeFleet(['FBB', 'CAV', 'CL', 'DD', 'DD', 'DD'], { speed: 10, phase: 3, losByCn: { 4: 66 } }),
    );
    expect(p3Shortcut.guaranteedBoss).toBe(true);
    expect(p3Shortcut.routes[0].path).toEqual(['START', 'A', 'B', 'D', 'F', 'J', 'O', 'P', 'T']);

    const p3LowLos = evaluateRoute(map75, makeFleet(fleet, { speed: 10, phase: 3, losByCn: { 4: 40 } }));
    expect(p3LowLos.bossReachProbability).toBe(0);
    expect(p3LowLos.routes[0].path.at(-1)).toBe('S');
  });
});

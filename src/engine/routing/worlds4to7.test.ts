import { describe, expect, it } from 'vitest';
import type { ShipSpeed } from '../../types/domain';
import type {
  FleetCompositionSummary,
  FleetRoutingContext,
  FleetShipRoutingInfo,
  MapRoutingDef,
} from './types';
import { WORLDS_4_TO_7_MAPS, type World4To7MapId } from './worlds4to7';

function summarizeFleet(ships: FleetShipRoutingInfo[]): FleetCompositionSummary {
  const counts: Record<string, number> = {};
  let minSpeed: ShipSpeed = 20;
  let totalDrums = 0;
  let shipsWithDrums = 0;
  let totalDaihatsu = 0;
  let shipsWithRadar = 0;
  let shipsWithSurfaceRadar = 0;

  for (const ship of ships) {
    counts[ship.shipType] = (counts[ship.shipType] ?? 0) + 1;
    if (ship.speed < minSpeed) minSpeed = ship.speed;
    if (ship.drums && ship.drums > 0) {
      totalDrums += ship.drums;
      shipsWithDrums += 1;
    }
    if (ship.daihatsu && ship.daihatsu > 0) {
      totalDaihatsu += ship.daihatsu;
    }
    if (ship.hasRadar) shipsWithRadar += 1;
    if (ship.hasSurfaceRadar) shipsWithSurfaceRadar += 1;
  }

  const speed: ShipSpeed = ships.length === 0 ? 5 : minSpeed;
  const bbClassCount = (counts.FBB ?? 0) + (counts.BB ?? 0) + (counts.BBV ?? 0);
  const heavyCarrierCount = (counts.CV ?? 0) + (counts.CVB ?? 0);
  const cvClassCount = (counts.CVL ?? 0) + heavyCarrierCount;
  const caClassCount = (counts.CA ?? 0) + (counts.CAV ?? 0);
  const subCount = (counts.SS ?? 0) + (counts.SSV ?? 0);
  const escortCount = (counts.DD ?? 0) + (counts.DE ?? 0);

  return {
    shipCount: ships.length,
    speed,
    isFast: speed >= 10,
    isFastPlus: speed >= 15,
    isFastest: speed >= 20,
    flagshipType: ships[0]?.shipType ?? '',
    counts,
    totalDrums,
    shipsWithDrums,
    totalDaihatsu,
    shipsWithRadar,
    shipsWithSurfaceRadar,
    bbClassCount,
    cvClassCount,
    heavyCarrierCount,
    capitalShipCount: bbClassCount + cvClassCount,
    caClassCount,
    subCount,
    escortCount,
  };
}

interface WalkOutcome {
  path: string[];
  probability: number;
  reachedBoss: boolean;
  terminalNode: string;
}

function walkMap(mapDef: MapRoutingDef, ctx: FleetRoutingContext): WalkOutcome[] {
  const summary = summarizeFleet(ctx.ships);
  const results: WalkOutcome[] = [];

  function dfs(nodeId: string, path: string[], prob: number): void {
    const node = mapDef.nodes[nodeId];
    if (!node) {
      throw new Error(`Missing node ${nodeId} in map ${mapDef.mapId}`);
    }
    if (path.includes(nodeId)) {
      throw new Error(`Cycle detected at ${nodeId} in map ${mapDef.mapId}: ${path.join('->')}`);
    }
    const nextPath = [...path, nodeId];
    if (!node.branches || node.branches.length === 0 || mapDef.bossNodes.includes(nodeId)) {
      results.push({
        path: nextPath,
        probability: prob,
        reachedBoss: mapDef.bossNodes.includes(nodeId),
        terminalNode: nodeId,
      });
      return;
    }

    const matched = node.branches.find((rule) => rule.when(summary, ctx));
    if (!matched) {
      results.push({
        path: nextPath,
        probability: prob,
        reachedBoss: false,
        terminalNode: nodeId,
      });
      return;
    }

    const { outcome } = matched;
    if (outcome.kind === 'fixed') {
      dfs(outcome.to, nextPath, prob);
    } else if (outcome.kind === 'random') {
      const totalWeight = outcome.edges.reduce((acc, e) => acc + e.weight, 0);
      for (const edge of outcome.edges) {
        dfs(edge.to, nextPath, prob * (edge.weight / totalWeight));
      }
    } else {
      const losVal = ctx.losByCn[outcome.cn] ?? 0;
      if (losVal >= outcome.highThreshold) {
        dfs(outcome.highNode, nextPath, prob);
      } else if (losVal < outcome.lowThreshold) {
        dfs(outcome.lowNode, nextPath, prob);
      } else {
        const ratio = (losVal - outcome.lowThreshold) / (outcome.highThreshold - outcome.lowThreshold);
        dfs(outcome.highNode, nextPath, prob * ratio);
        dfs(outcome.lowNode, nextPath, prob * (1 - ratio));
      }
    }
  }

  dfs(mapDef.startNode, [], 1);
  return results;
}

function makeFleet(
  types: string[],
  opts?: {
    speed?: ShipSpeed;
    losByCn?: Partial<Record<1 | 2 | 3 | 4, number>>;
    phase?: number;
  },
): FleetRoutingContext {
  const defaultSpeed = opts?.speed ?? 10;
  const ships: FleetShipRoutingInfo[] = types.map((shipType, idx) => ({
    masterId: 100 + idx,
    shipType,
    speed: defaultSpeed,
    isFlagship: idx === 0,
  }));
  return {
    ships,
    losByCn: opts?.losByCn ?? {},
    phase: opts?.phase,
  };
}

const EXPECTED_MAP_IDS: World4To7MapId[] = [
  '4-1', '4-2', '4-3', '4-4', '4-5',
  '5-1', '5-2', '5-3', '5-4', '5-5',
  '6-1', '6-2', '6-3', '6-4', '6-5',
  '7-1', '7-2', '7-3', '7-4', '7-5',
];

describe('WORLDS_4_TO_7_MAPS graph integrity', () => {
  it('defines all 20 maps across Worlds 4-7', () => {
    expect(Object.keys(WORLDS_4_TO_7_MAPS).sort()).toEqual([...EXPECTED_MAP_IDS].sort());
  });

  it.each(EXPECTED_MAP_IDS)('map %s has valid nodes, bossNodes, edges, and positive random weights', (mapId) => {
    const mapDef = WORLDS_4_TO_7_MAPS[mapId];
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
  });
});

describe('World 4 routing regression tests', () => {
  it('4-1: 2CVL + 1CL + 3DD guarantees boss J', () => {
    const outcomes = walkMap(WORLDS_4_TO_7_MAPS['4-1'], makeFleet(['CVL', 'CVL', 'CL', 'DD', 'DD', 'DD']));
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0].reachedBoss).toBe(true);
    expect(outcomes[0].path).toEqual(['START', 'A', 'C', 'D', 'H', 'J']);
  });

  it('4-2: 2CV + 1CL + 3DD takes shortest A-C-L boss route', () => {
    const outcomes = walkMap(WORLDS_4_TO_7_MAPS['4-2'], makeFleet(['CV', 'CV', 'CL', 'DD', 'DD', 'DD']));
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0].reachedBoss).toBe(true);
    expect(outcomes[0].path).toEqual(['START', 'A', 'C', 'L']);
  });

  it('4-3: 1BB + 2CV + 1CA + 2DD guarantees boss N via C-F-H-N', () => {
    const outcomes = walkMap(WORLDS_4_TO_7_MAPS['4-3'], makeFleet(['BB', 'CV', 'CV', 'CA', 'DD', 'DD']));
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0].reachedBoss).toBe(true);
    expect(outcomes[0].path).toEqual(['START', 'C', 'F', 'H', 'N']);
  });

  it('4-4: 2DD + 1CL + 2CV + 1BB guarantees boss K via A-E-I-K', () => {
    const outcomes = walkMap(WORLDS_4_TO_7_MAPS['4-4'], makeFleet(['BB', 'CV', 'CV', 'CL', 'DD', 'DD']));
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0].reachedBoss).toBe(true);
    expect(outcomes[0].path).toEqual(['START', 'A', 'E', 'I', 'K']);
  });

  it('4-4: 2DD + 1CL + 2CV + 1CA guarantees boss K via A-E-I-K', () => {
    const outcomes = walkMap(WORLDS_4_TO_7_MAPS['4-4'], makeFleet(['CA', 'CV', 'CV', 'CL', 'DD', 'DD']));
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0].reachedBoss).toBe(true);
    expect(outcomes[0].path).toEqual(['START', 'A', 'E', 'I', 'K']);
  });

  it('4-5: Fast+ fleet takes shortest C-D-H-T boss route', () => {
    const outcomes = walkMap(
      WORLDS_4_TO_7_MAPS['4-5'],
      makeFleet(['FBB', 'FBB', 'CVB', 'CV', 'CA', 'CA'], { speed: 15 }),
    );
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0].reachedBoss).toBe(true);
    expect(outcomes[0].path).toEqual(['START', 'C', 'D', 'H', 'T']);
  });

  it('4-5: standard 1BB + 2CVB + CA + CL + DD takes A-D-E-H-T boss route', () => {
    const outcomes = walkMap(
      WORLDS_4_TO_7_MAPS['4-5'],
      makeFleet(['BB', 'CVB', 'CVB', 'CA', 'CL', 'DD'], { speed: 5 }),
    );
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0].reachedBoss).toBe(true);
    expect(outcomes[0].path).toEqual(['START', 'A', 'D', 'E', 'H', 'T']);
  });
});

describe('World 5 routing regression tests', () => {
  it('5-1: 1BB + 1CVL + 2CA + 2DD guarantees boss J via B-C-F-J', () => {
    const outcomes = walkMap(WORLDS_4_TO_7_MAPS['5-1'], makeFleet(['BB', 'CVL', 'CA', 'CA', 'DD', 'DD']));
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0].reachedBoss).toBe(true);
    expect(outcomes[0].path).toEqual(['START', 'B', 'C', 'F', 'J']);
  });

  it('5-2: Fast 2CV + 1CVL + 1FBB + 2DD with Cn=2 LoS >= 70 reaches boss O', () => {
    const outcomes = walkMap(
      WORLDS_4_TO_7_MAPS['5-2'],
      makeFleet(['CVB', 'CV', 'CVL', 'FBB', 'DD', 'DD'], { speed: 10, losByCn: { 2: 75 } }),
    );
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0].reachedBoss).toBe(true);
    expect(outcomes[0].path).toEqual(['START', 'B', 'C', 'D', 'F', 'O']);
  });

  it('5-2: low Cn=2 LoS off-routes to M', () => {
    const outcomes = walkMap(
      WORLDS_4_TO_7_MAPS['5-2'],
      makeFleet(['CVB', 'CV', 'CVL', 'FBB', 'DD', 'DD'], { speed: 10, losByCn: { 2: 50 } }),
    );
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0].reachedBoss).toBe(false);
    expect(outcomes[0].terminalNode).toBe('M');
  });

  it('5-3: Fast 1CL + 2DD + 3CA night route with Cn=1 LoS >= 14 reaches boss Q', () => {
    const outcomes = walkMap(
      WORLDS_4_TO_7_MAPS['5-3'],
      makeFleet(['CL', 'CA', 'CA', 'CAV', 'DD', 'DD'], { speed: 10, losByCn: { 1: 18 } }),
    );
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0].reachedBoss).toBe(true);
    expect(outcomes[0].path).toEqual(['START', 'C', 'I', 'O', 'K', 'E', 'Q']);
  });

  it('5-4: Fast middle/south route vs north surface route with Cn=2 LoS', () => {
    const middle = walkMap(
      WORLDS_4_TO_7_MAPS['5-4'],
      makeFleet(['FBB', 'CA', 'CL', 'DD', 'DD', 'DD'], { speed: 10, losByCn: { 2: 50 } }),
    );
    expect(middle).toHaveLength(1);
    expect(middle[0].reachedBoss).toBe(true);
    expect(middle[0].path).toEqual(['START', 'A', 'D', 'E', 'H', 'J', 'M', 'P']);

    const north = walkMap(
      WORLDS_4_TO_7_MAPS['5-4'],
      makeFleet(['BB', 'BB', 'CV', 'CV', 'CA', 'CA'], { speed: 5, losByCn: { 2: 65 } }),
    );
    expect(north).toHaveLength(1);
    expect(north[0].reachedBoss).toBe(true);
    expect(north[0].path).toEqual(['START', 'B', 'F', 'G', 'L', 'P']);
  });

  it('5-5: central, south, and north routes all check Cn=2 LoS >= 66', () => {
    const central = walkMap(
      WORLDS_4_TO_7_MAPS['5-5'],
      makeFleet(['FBB', 'CVB', 'CV', 'CL', 'DD', 'DD'], { speed: 10, losByCn: { 2: 70 } }),
    );
    expect(central[0].reachedBoss).toBe(true);
    expect(central[0].path).toEqual(['START', 'B', 'F', 'D', 'H', 'N', 'O', 'S']);

    const centralFail = walkMap(
      WORLDS_4_TO_7_MAPS['5-5'],
      makeFleet(['FBB', 'CVB', 'CV', 'CL', 'DD', 'DD'], { speed: 10, losByCn: { 2: 50 } }),
    );
    expect(centralFail[0].reachedBoss).toBe(false);
    expect(centralFail[0].terminalNode).toBe('M');

    const south = walkMap(
      WORLDS_4_TO_7_MAPS['5-5'],
      makeFleet(['FBB', 'CL', 'DD', 'DD', 'DD', 'DD'], { speed: 10, losByCn: { 2: 70 } }),
    );
    expect(south[0].reachedBoss).toBe(true);
    expect(south[0].path).toEqual(['START', 'B', 'F', 'J', 'N', 'O', 'S']);

    const north = walkMap(
      WORLDS_4_TO_7_MAPS['5-5'],
      makeFleet(['BB', 'BB', 'CVB', 'CV', 'CA', 'CA'], { speed: 5, losByCn: { 2: 70 } }),
    );
    expect(north[0].reachedBoss).toBe(true);
    expect(north[0].path).toEqual(['START', 'A', 'C', 'G', 'K', 'P', 'S']);
  });
});

describe('World 6 routing regression tests', () => {
  it('6-1: Taigei/AS + 3SS + CL + DD with Cn=4 LoS >= 36 reaches boss K', () => {
    const outcomes = walkMap(
      WORLDS_4_TO_7_MAPS['6-1'],
      makeFleet(['AS', 'SS', 'SSV', 'SSV', 'CL', 'DD'], { speed: 5, losByCn: { 4: 40 } }),
    );
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0].reachedBoss).toBe(true);
    expect(outcomes[0].path).toEqual(['START', 'C', 'F', 'G', 'H', 'K']);
  });

  it('6-2: <=2 BB+CV + 2DD takes 3-battle B-F-I-K route with Cn=3 LoS >= 32', () => {
    const outcomes = walkMap(
      WORLDS_4_TO_7_MAPS['6-2'],
      makeFleet(['BB', 'CV', 'CA', 'CA', 'DD', 'DD'], { losByCn: { 3: 35 } }),
    );
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0].reachedBoss).toBe(true);
    expect(outcomes[0].path).toEqual(['START', 'B', 'F', 'I', 'K']);
  });

  it('6-3: 1AV + 1CL + 4DD skips F while 1AV + 2CL + 3DD passes through F (Cn=3 LoS >= 38)', () => {
    const fourDd = walkMap(
      WORLDS_4_TO_7_MAPS['6-3'],
      makeFleet(['AV', 'CL', 'DD', 'DD', 'DD', 'DD'], { losByCn: { 3: 42 } }),
    );
    expect(fourDd[0].reachedBoss).toBe(true);
    expect(fourDd[0].path).toEqual(['START', 'A', 'C', 'E', 'G', 'H', 'J']);

    const twoCl = walkMap(
      WORLDS_4_TO_7_MAPS['6-3'],
      makeFleet(['AV', 'CL', 'CL', 'DD', 'DD', 'DD'], { losByCn: { 3: 42 } }),
    );
    expect(twoCl[0].reachedBoss).toBe(true);
    expect(twoCl[0].path).toEqual(['START', 'A', 'C', 'E', 'F', 'G', 'H', 'J']);
  });

  it('6-4: left start (Nagato/Mutsu + CA + CL + 2DD + Akitsushima/AV) vs right start', () => {
    const left = walkMap(
      WORLDS_4_TO_7_MAPS['6-4'],
      makeFleet(['BB', 'CA', 'CL', 'DD', 'DD', 'AV'], { speed: 5 }),
    );
    expect(left[0].reachedBoss).toBe(true);
    expect(left[0].path).toEqual(['START', 'A', 'D', 'C', 'F', 'N']);

    const right = walkMap(
      WORLDS_4_TO_7_MAPS['6-4'],
      makeFleet(['BB', 'BB', 'CV', 'CL', 'DD', 'DD'], { speed: 10 }),
    );
    expect(right[0].reachedBoss).toBe(true);
    expect(right[0].path).toEqual(['START', 'M', 'K', 'J', 'I', 'N']);
  });

  it('6-5: north (1BB+2CV+1CA+1CL+1DD) vs south (1BB+1CAV+1CLT+1CL+2DD)', () => {
    const north = walkMap(
      WORLDS_4_TO_7_MAPS['6-5'],
      makeFleet(['BB', 'CVB', 'CV', 'CA', 'CL', 'DD']),
    );
    expect(north[0].reachedBoss).toBe(true);
    expect(north[0].path).toEqual(['START', 'A', 'C', 'D', 'G', 'M']);

    const south = walkMap(
      WORLDS_4_TO_7_MAPS['6-5'],
      makeFleet(['BB', 'CAV', 'CLT', 'CL', 'DD', 'DD']),
    );
    expect(south[0].reachedBoss).toBe(true);
    expect(south[0].path).toEqual(['START', 'B', 'F', 'I', 'J', 'M']);
  });
});

describe('World 7 routing regression tests', () => {
  it('7-1: 1CL + 4DD guarantees boss K, while 6-ship fleet off-routes', () => {
    const boss = walkMap(WORLDS_4_TO_7_MAPS['7-1'], makeFleet(['CL', 'DD', 'DD', 'DD', 'DD']));
    expect(boss).toHaveLength(1);
    expect(boss[0].reachedBoss).toBe(true);
    expect(boss[0].path).toEqual(['START', 'D', 'E', 'G', 'H', 'K']);

    const sixShips = walkMap(WORLDS_4_TO_7_MAPS['7-1'], makeFleet(['CL', 'DD', 'DD', 'DD', 'DD', 'DD']));
    expect(sixShips[0].reachedBoss).toBe(false);
    expect(sixShips[0].terminalNode).toBe('F');
  });

  it('7-2: Phase 1 5-ship ASW reaches boss G; Phase 2 Fast 1BB+2CVL+1CL+2DD reaches boss M', () => {
    const p1 = walkMap(
      WORLDS_4_TO_7_MAPS['7-2'],
      makeFleet(['CVL', 'CL', 'DD', 'DD', 'DE'], { speed: 5, phase: 1 }),
    );
    expect(p1[0].reachedBoss).toBe(true);
    expect(p1[0].path).toEqual(['START', 'C', 'E', 'G']);

    const p2 = walkMap(
      WORLDS_4_TO_7_MAPS['7-2'],
      makeFleet(['FBB', 'CVL', 'CVL', 'CL', 'DD', 'DD'], { speed: 10, phase: 2, losByCn: { 4: 72 } }),
    );
    expect(p2[0].reachedBoss).toBe(true);
    expect(p2[0].path).toEqual(['START', 'B', 'C', 'D', 'I', 'M']);
  });

  it('7-3: Phase 1 Fast reaches boss E; Phase 2 Fast reaches boss P', () => {
    const p1 = walkMap(
      WORLDS_4_TO_7_MAPS['7-3'],
      makeFleet(['CA', 'CL', 'DD', 'DD', 'DD'], { speed: 10, phase: 1 }),
    );
    expect(p1[0].reachedBoss).toBe(true);
    expect(p1[0].path).toEqual(['START', 'A', 'C', 'D', 'E']);

    const p2 = walkMap(
      WORLDS_4_TO_7_MAPS['7-3'],
      makeFleet(['FBB', 'CA', 'CAV', 'CL', 'DD', 'DD'], { speed: 10, phase: 2 }),
    );
    expect(p2[0].reachedBoss).toBe(true);
    expect(p2[0].path).toEqual(['START', 'A', 'C', 'D', 'G', 'J', 'P']);
  });

  it('7-4: 1BBV + 1CVL + 1CL + 1DD + 2DE with Cn=4 LoS >= 37 reaches boss P', () => {
    const outcomes = walkMap(
      WORLDS_4_TO_7_MAPS['7-4'],
      makeFleet(['BBV', 'CVL', 'CL', 'DD', 'DE', 'DE'], { speed: 5, losByCn: { 4: 42 } }),
    );
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0].reachedBoss).toBe(true);
    expect(outcomes[0].path).toEqual(['START', 'A', 'B', 'E', 'J', 'L', 'P']);
  });

  it('7-5: supports Phase 1 (K), Phase 2 (Q), and Phase 3 (T with Cn=2 LoS >= 40)', () => {
    const fleet = ['FBB', 'CV', 'CAV', 'CL', 'DD', 'DD'];

    const p1 = walkMap(WORLDS_4_TO_7_MAPS['7-5'], makeFleet(fleet, { speed: 10, phase: 1 }));
    expect(p1[0].reachedBoss).toBe(true);
    expect(p1[0].path).toEqual(['START', 'A', 'B', 'C', 'F', 'K']);

    const p2 = walkMap(WORLDS_4_TO_7_MAPS['7-5'], makeFleet(fleet, { speed: 10, phase: 2 }));
    expect(p2[0].reachedBoss).toBe(true);
    expect(p2[0].path).toEqual(['START', 'A', 'B', 'C', 'F', 'M', 'Q']);

    const p3 = walkMap(
      WORLDS_4_TO_7_MAPS['7-5'],
      makeFleet(fleet, { speed: 10, phase: 3, losByCn: { 2: 45 } }),
    );
    expect(p3[0].reachedBoss).toBe(true);
    expect(p3[0].path).toEqual(['START', 'A', 'B', 'C', 'F', 'M', 'R', 'T']);

    const p3LowLos = walkMap(
      WORLDS_4_TO_7_MAPS['7-5'],
      makeFleet(fleet, { speed: 10, phase: 3, losByCn: { 2: 20 } }),
    );
    expect(p3LowLos[0].reachedBoss).toBe(false);
    expect(p3LowLos[0].terminalNode).toBe('S');
  });
});

import { describe, expect, it } from 'vitest';
import { createEnemyCompsCatalog } from '../../data/enemyComps';
import type { EnemyCompEntry } from '../../data/enemyComps';
import type { MapId } from '../../types/domain';
import { NORMAL_MAPS } from '../index';
import { CURATED_ARCHETYPES } from '../optimizer/archetypes';
import { ALL_MAP_ROUTING, evaluateMapRoute } from './index';
import type { BranchOutcome, FleetRoutingContext, NodeKind } from './types';

const COMBAT_NODE_KINDS: ReadonlySet<NodeKind> = new Set<NodeKind>([
  'battle',
  'boss',
  'air-raid',
  'air-battle',
  'night',
  'sub',
]);

async function readJsonRelative<T>(relativePath: string): Promise<T> {
  const fsModuleId = 'node:fs/promises';
  const fs = (await import(/* @vite-ignore */ fsModuleId)) as {
    readFile: (path: URL, encoding: 'utf8') => Promise<string>;
  };
  const fileUrl = new URL(relativePath, import.meta.url);
  return JSON.parse(await fs.readFile(fileUrl, 'utf8')) as T;
}

function collectOutcomeTargets(outcome: BranchOutcome): string[] {
  if (outcome.kind === 'fixed') return [outcome.to];
  if (outcome.kind === 'random') return outcome.edges.map((e) => e.to);
  return [outcome.highNode, outcome.lowNode];
}

describe('Unified Worlds 1-7 routing registry', () => {
  it('registers all 36 normal maps from NORMAL_MAPS', () => {
    expect(Object.keys(ALL_MAP_ROUTING)).toHaveLength(36);
    for (const mapId of NORMAL_MAPS) {
      const def = ALL_MAP_ROUTING[mapId];
      expect(def, `Missing routing definition for ${mapId}`).toBeDefined();
      expect(def.mapId).toBe(mapId);
      expect(def.nodes[def.startNode]).toBeDefined();
      for (const boss of def.bossNodes) {
        expect(def.nodes[boss]).toBeDefined();
      }
    }
  });

  it('evaluates representative Worlds 1-7 fleets through the shared evaluator with valid probabilities', () => {
    const sampleFleet: FleetRoutingContext = {
      ships: [
        { masterId: 194, shipType: 'CL', speed: 10, isFlagship: true, hasSurfaceRadar: true },
        { masterId: 144, shipType: 'DD', speed: 10 },
        { masterId: 145, shipType: 'DD', speed: 10 },
        { masterId: 146, shipType: 'DD', speed: 10 },
        { masterId: 147, shipType: 'DD', speed: 10 },
        { masterId: 148, shipType: 'DD', speed: 10 },
      ],
      losByCn: { 1: 45, 2: 80, 3: 80, 4: 80 },
      hqLevel: 120,
      phase: 1,
    };

    for (const mapId of NORMAL_MAPS) {
      const result = evaluateMapRoute(mapId, sampleFleet);
      const totalProb = result.routes.reduce((sum, r) => sum + r.probability, 0);
      expect(totalProb).toBeCloseTo(1, 5);
      expect(result.bossReachProbability).toBeGreaterThanOrEqual(0);
      expect(result.bossReachProbability).toBeLessThanOrEqual(1.0001);
    }

    // Spot-check classic 1CL+5DD guaranteed boss on 2-5 and 3-5
    expect(evaluateMapRoute('2-5', sampleFleet).guaranteedBoss).toBe(true);
    expect(evaluateMapRoute('3-5', sampleFleet).guaranteedBoss).toBe(true);
  });

  it('evaluates 7-1 (1CL+4DD) and 4-4 (2DD+1CL+2CV+1BB) through the shared evaluator', () => {
    const fleet71: FleetRoutingContext = {
      ships: [
        { masterId: 194, shipType: 'CL', speed: 10, isFlagship: true },
        { masterId: 144, shipType: 'DD', speed: 10 },
        { masterId: 145, shipType: 'DD', speed: 10 },
        { masterId: 146, shipType: 'DD', speed: 10 },
        { masterId: 147, shipType: 'DD', speed: 10 },
      ],
      losByCn: { 1: 20 },
      hqLevel: 120,
    };
    expect(evaluateMapRoute('7-1', fleet71).guaranteedBoss).toBe(true);

    const fleet44: FleetRoutingContext = {
      ships: [
        { masterId: 78, shipType: 'FBB', speed: 10, isFlagship: true },
        { masterId: 83, shipType: 'CV', speed: 10 },
        { masterId: 84, shipType: 'CV', speed: 10 },
        { masterId: 194, shipType: 'CL', speed: 10 },
        { masterId: 144, shipType: 'DD', speed: 10 },
        { masterId: 145, shipType: 'DD', speed: 10 },
      ],
      losByCn: { 1: 40, 2: 60 },
      hqLevel: 120,
    };
    expect(evaluateMapRoute('4-4', fleet44).guaranteedBoss).toBe(true);
  });

  it('Invariant 1: every branch target across all 36 maps exists in master-map-edges.json', async () => {
    const mapEdges = await readJsonRelative<Record<MapId, Record<string, string[]>>>(
      '../../../public/vendor/master-map-edges.json',
    );

    const violations: string[] = [];
    for (const mapId of NORMAL_MAPS) {
      const def = ALL_MAP_ROUTING[mapId];
      const edges = mapEdges[mapId];
      expect(edges, `Missing edge graph for ${mapId}`).toBeDefined();

      for (const [nodeId, nodeDef] of Object.entries(def.nodes)) {
        for (const rule of nodeDef.branches ?? []) {
          const allowedTargets = new Set(edges[nodeId] ?? []);
          for (const target of collectOutcomeTargets(rule.outcome)) {
            if (!allowedTargets.has(target)) {
              violations.push(`${mapId}: ${nodeId} -> ${target} (${rule.description})`);
            }
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('Invariant 2: combat node kinds match master-enemy-comps.json across all 36 maps', async () => {
    const rawEnemyComps = await readJsonRelative<
      Partial<Record<MapId, Record<string, EnemyCompEntry[]>>>
    >('../../../public/vendor/master-enemy-comps.json');
    const enemyCatalog = createEnemyCompsCatalog(rawEnemyComps);

    const violations: string[] = [];
    for (const mapId of NORMAL_MAPS) {
      const def = ALL_MAP_ROUTING[mapId];
      const mapEnemies = enemyCatalog[mapId] ?? {};

      for (const [nodeId, nodeDef] of Object.entries(def.nodes)) {
        const isCombat = COMBAT_NODE_KINDS.has(nodeDef.kind);
        const comps = mapEnemies[nodeId];
        const hasComps = Array.isArray(comps) && comps.length > 0;
        if (isCombat && !hasComps) {
          violations.push(`${mapId}.${nodeId}: combat (${nodeDef.kind}) has no enemy comps`);
        }
        if (!isCombat && hasComps) {
          violations.push(`${mapId}.${nodeId}: non-combat (${nodeDef.kind}) has enemy comps`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('Invariant 3: every curated archetype reaches the boss via valid master-map-edges hops', async () => {
    const mapEdges = await readJsonRelative<Record<MapId, Record<string, string[]>>>(
      '../../../public/vendor/master-map-edges.json',
    );

    const violations: string[] = [];
    for (const mapId of NORMAL_MAPS) {
      const edges = mapEdges[mapId];
      const archetypes = CURATED_ARCHETYPES[mapId] ?? [];
      expect(archetypes.length, `Missing curated archetypes for ${mapId}`).toBeGreaterThan(0);

      for (const arch of archetypes) {
        const speed = arch.requiresFastPlus ? 15 : 10;
        const losByCn: Partial<Record<1 | 2 | 3 | 4, number>> = { 1: 45, 2: 80, 3: 80, 4: 80 };
        if (arch.losRequirement) {
          losByCn[arch.losRequirement.cn] = Math.max(
            losByCn[arch.losRequirement.cn] ?? 0,
            arch.losRequirement.minLos,
          );
        }

        const evalResult = evaluateMapRoute(mapId, {
          ships: arch.shipTypes.map((shipType, idx) => ({
            masterId: idx + 1,
            shipType,
            speed,
            isFlagship: idx === 0,
            drums: idx < (arch.minDrums ?? 0) ? 1 : 0,
            hasRadar: (arch.minSurfaceRadars ?? 0) > 0,
            hasSurfaceRadar: (arch.minSurfaceRadars ?? 0) > 0,
          })),
          losByCn,
          hqLevel: 120,
          phase: arch.phase,
        });

        const minReach = mapId === '1-1' ? 0.65 : 0.85;
        if (evalResult.bossReachProbability < 0.5 || evalResult.bossReachProbability < minReach) {
          violations.push(
            `${mapId}/${arch.id}: bossReach=${evalResult.bossReachProbability.toFixed(3)} < ${minReach}`,
          );
        }

        for (const trace of evalResult.routes) {
          for (let i = 0; i < trace.path.length - 1; i += 1) {
            const from = trace.path[i];
            const to = trace.path[i + 1];
            const allowed = edges[from] ?? [];
            if (!allowed.includes(to)) {
              violations.push(`${mapId}/${arch.id}: illegal hop ${from} -> ${to}`);
            }
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('Invariant 4: explicit regression checks for 3-5 and 4-5 paths and removed impossible edges', () => {
    // 3-5: no B->G edge exists
    const map35 = ALL_MAP_ROUTING['3-5'];
    for (const rule of map35.nodes.B?.branches ?? []) {
      expect(collectOutcomeTargets(rule.outcome)).not.toContain('G');
    }

    const south35 = evaluateMapRoute('3-5', {
      ships: [
        { masterId: 194, shipType: 'CL', speed: 10, isFlagship: true },
        { masterId: 144, shipType: 'DD', speed: 10 },
        { masterId: 145, shipType: 'DD', speed: 10 },
        { masterId: 146, shipType: 'DD', speed: 10 },
        { masterId: 147, shipType: 'DD', speed: 10 },
        { masterId: 148, shipType: 'DD', speed: 10 },
      ],
      losByCn: { 4: 30 },
      hqLevel: 120,
    });
    expect(south35.guaranteedBoss).toBe(true);
    expect(south35.routes.map((r) => r.path.join('->'))).toEqual(['START->F->G->K']);

    const north35 = evaluateMapRoute('3-5', {
      ships: [
        { masterId: 78, shipType: 'FBB', speed: 10, isFlagship: true },
        { masterId: 83, shipType: 'CV', speed: 10 },
        { masterId: 84, shipType: 'CV', speed: 10 },
        { masterId: 62, shipType: 'CA', speed: 10 },
        { masterId: 65, shipType: 'CA', speed: 10 },
        { masterId: 129, shipType: 'CAV', speed: 10 },
      ],
      losByCn: { 4: 40 },
      hqLevel: 120,
    });
    expect(north35.guaranteedBoss).toBe(true);
    expect(north35.routes.map((r) => r.path.join('->'))).toEqual(['START->B->D->H->K']);

    // 4-5: no D->E, E->H, H->M, or M->T edges exist
    const map45 = ALL_MAP_ROUTING['4-5'];
    for (const [from, forbidden] of [
      ['D', 'E'],
      ['E', 'H'],
      ['H', 'M'],
      ['M', 'T'],
    ] as const) {
      for (const rule of map45.nodes[from]?.branches ?? []) {
        expect(collectOutcomeTargets(rule.outcome)).not.toContain(forbidden);
      }
    }

    const fastPlus45 = evaluateMapRoute('4-5', {
      ships: [
        { masterId: 78, shipType: 'FBB', speed: 15, isFlagship: true },
        { masterId: 79, shipType: 'FBB', speed: 15 },
        { masterId: 83, shipType: 'CV', speed: 15 },
        { masterId: 84, shipType: 'CV', speed: 15 },
        { masterId: 62, shipType: 'CA', speed: 15 },
        { masterId: 65, shipType: 'CA', speed: 15 },
      ],
      losByCn: { 2: 70 },
      hqLevel: 120,
    });
    expect(fastPlus45.guaranteedBoss).toBe(true);
    expect(fastPlus45.routes.map((r) => r.path.join('->')).sort()).toEqual([
      'START->A->D->H->T',
      'START->C->D->H->T',
    ]);

    const standard45 = evaluateMapRoute('4-5', {
      ships: [
        { masterId: 78, shipType: 'FBB', speed: 10, isFlagship: true },
        { masterId: 83, shipType: 'CV', speed: 10 },
        { masterId: 84, shipType: 'CV', speed: 10 },
        { masterId: 62, shipType: 'CA', speed: 10 },
        { masterId: 65, shipType: 'CA', speed: 10 },
        { masterId: 144, shipType: 'DD', speed: 10 },
      ],
      losByCn: { 2: 70 },
      hqLevel: 120,
    });
    expect(standard45.guaranteedBoss).toBe(true);
    expect(standard45.routes.map((r) => r.path.join('->')).sort()).toEqual([
      'START->A->D->H->K->T',
      'START->C->D->H->K->T',
    ]);

    const fast45 = evaluateMapRoute('4-5', {
      ships: [
        { masterId: 78, shipType: 'FBB', speed: 10, isFlagship: true },
        { masterId: 83, shipType: 'CV', speed: 10 },
        { masterId: 194, shipType: 'CL', speed: 10 },
        { masterId: 144, shipType: 'DD', speed: 10 },
        { masterId: 145, shipType: 'DD', speed: 10 },
      ],
      losByCn: { 2: 70 },
      hqLevel: 120,
    });
    expect(fast45.guaranteedBoss).toBe(true);
    expect(fast45.routes.map((r) => r.path.join('->')).sort()).toEqual([
      'START->A->B->E->M->R->N->T',
      'START->C->F->I->J->H->T',
    ]);
  });
});

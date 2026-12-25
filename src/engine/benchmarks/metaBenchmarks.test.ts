import { describe, expect, it } from 'vitest';
import { createEnemyCompsCatalog } from '../../data/enemyComps';
import type { EnemyCompEntry } from '../../data/enemyComps';
import { createMasterCatalog } from '../../data/masterData';
import type { MasterEquipment, MasterShip } from '../../data/masterData';
import type { MapId, SimulationSummary } from '../../types/domain';
import { createDemoArsenal } from '../../ui/demoArsenal';
import type { SimRunner } from '../optimizer/types';
import { runHeadlessNodeSimulation } from '../simulator/workerBridge';
import {
  META_BENCHMARK_MAPS,
  evaluateCandidateCompliance,
  evaluateSimulationViability,
  runMetaBenchmarks,
  summarizeBenchmarks,
} from './metaBenchmarks';

async function readJsonRelative<T>(relativePath: string): Promise<T> {
  const fsModuleId = 'node:fs/promises';
  const fs = (await import(/* @vite-ignore */ fsModuleId)) as {
    readFile: (path: URL, encoding: 'utf8') => Promise<string>;
  };
  const fileUrl = new URL(relativePath, import.meta.url);
  return JSON.parse(await fs.readFile(fileUrl, 'utf8')) as T;
}

async function loadRealCatalogs() {
  const [ships, equipment, enemyRaw] = await Promise.all([
    readJsonRelative<MasterShip[]>('../../../public/vendor/master-ships.json'),
    readJsonRelative<MasterEquipment[]>('../../../public/vendor/master-equipment.json'),
    readJsonRelative<Partial<Record<MapId, Record<string, EnemyCompEntry[]>>>>(
      '../../../public/vendor/master-enemy-comps.json',
    ),
  ]);

  return {
    catalog: createMasterCatalog(ships, equipment),
    enemyComps: createEnemyCompsCatalog(enemyRaw),
  };
}

const deterministicStubSimRunner: SimRunner = async (config) => {
  const shipCount = Math.max(1, config.fleetF.ships.length);
  const nodeCount = Math.max(1, config.nodes.length);

  const reachRate = Math.min(
    0.98,
    Math.max(0.55, 0.96 - (nodeCount - 1) * 0.04 + Math.min(shipCount, 6) * 0.005),
  );
  const clearRate = Math.min(reachRate, Math.max(0.5, reachRate * 0.88));
  const sRankRate = Math.min(clearRate, Math.max(0.35, clearRate * 0.78));
  const retreatRate = Math.max(0, 1 - reachRate);

  const summary: SimulationSummary = {
    runs: config.runs,
    bossReachRate: Number(reachRate.toFixed(4)),
    bossClearRate: Number(clearRate.toFixed(4)),
    bossSRankRate: Number(sRankRate.toFixed(4)),
    retreatRate: Number(retreatRate.toFixed(4)),
    avgFuel: shipCount * nodeCount * 12,
    avgAmmo: shipCount * nodeCount * 14,
    avgBauxite: shipCount * 10,
    avgBuckets: Number((retreatRate * 2 + 0.3).toFixed(2)),
  };

  return summary;
};

describe('metaBenchmarks', () => {
  it('passes all compliance and viability checks across all 6 META_BENCHMARK_MAPS with createDemoArsenal', async () => {
    const { catalog, enemyComps } = await loadRealCatalogs();
    const arsenal = createDemoArsenal();

    const results = await runMetaBenchmarks({
      arsenal,
      catalog,
      enemyComps,
      simRunner: deterministicStubSimRunner,
      maps: META_BENCHMARK_MAPS,
      budget: {
        stage1Candidates: 3,
        stage1Runs: 10,
        stage2TopN: 1,
        stage2Runs: 20,
        maxLocalSwaps: 1,
      },
    });

    const summary = summarizeBenchmarks(results);
    // Emit benchmark table for visibility in test logs
    console.info(`\nMeta Benchmark Summary (${summary.passed}/${results.length} passed):\n${summary.table}`);
    for (const result of results) {
      const failedChecks = result.checks.filter((c) => !c.passed);
      if (failedChecks.length > 0) {
        console.error(`Failed checks for ${result.mapId}:`, failedChecks);
      }
    }

    expect(results).toHaveLength(META_BENCHMARK_MAPS.length);
    expect(summary.failed).toBe(0);
    expect(summary.passed).toBe(META_BENCHMARK_MAPS.length);

    for (const result of results) {
      const failedChecks = result.checks.filter((c) => !c.passed);
      expect(failedChecks, `${result.mapId} failed checks: ${JSON.stringify(failedChecks)}`).toEqual([]);
      expect(result.passed).toBe(true);
      expect(result.candidatesEvaluated).toBeGreaterThan(0);
      expect(result.bestSRankRate).not.toBeNull();
      expect(result.bestClearRate).not.toBeNull();
      expect(result.bossReachRate).not.toBeNull();
    }
  });

  it('passes real-engine headless simulation smoke test on 1-5', async () => {
    const { catalog, enemyComps } = await loadRealCatalogs();
    const arsenal = createDemoArsenal();

    const results = await runMetaBenchmarks({
      arsenal,
      catalog,
      enemyComps,
      simRunner: (config) => runHeadlessNodeSimulation(config),
      maps: ['1-5'],
      budget: {
        stage1Candidates: 2,
        stage1Runs: 6,
        stage2TopN: 1,
        stage2Runs: 8,
        maxLocalSwaps: 0,
      },
    });

    expect(results).toHaveLength(1);
    const [res] = results;
    expect(res.mapId).toBe('1-5');
    const failedChecks = res.checks.filter((c) => !c.passed);
    expect(failedChecks, `1-5 real-engine failed checks: ${JSON.stringify(failedChecks)}`).toEqual([]);
    expect(res.passed).toBe(true);
    expect(res.bestSRankRate).not.toBeNull();
    expect(res.bestClearRate).not.toBeNull();
    expect(res.bossReachRate).not.toBeNull();
  });

  it('evaluateSimulationViability detects invalid runs, out-of-bounds rates, non-monotonic rates, and negative resources', () => {
    const badSim: SimulationSummary = {
      runs: 0,
      bossReachRate: 0.5,
      bossClearRate: 0.7,
      bossSRankRate: 1.2,
      retreatRate: -0.1,
      avgFuel: -5,
      avgAmmo: 10,
      avgBauxite: 0,
      avgBuckets: Number.NaN,
    };

    const checks = evaluateSimulationViability(badSim);
    const byName = new Map(checks.map((c) => [c.name, c]));

    expect(byName.get('runs-positive')?.passed).toBe(false);
    expect(byName.get('rates-in-bounds')?.passed).toBe(false);
    expect(byName.get('rate-monotonicity')?.passed).toBe(false);
    expect(byName.get('resources-non-negative')?.passed).toBe(false);
  });

  it('evaluateCandidateCompliance flags duplicate equipment, duplicate base ships, zero boss reach, and low carrier air power', async () => {
    const { catalog } = await loadRealCatalogs();
    const yuudachi = catalog.shipsById.get(144)!;
    const yuudachiBase = catalog.shipsById.get(yuudachi.prevId!)!;
    const akagi = catalog.shipsById.get(277)!;
    const equip = { instanceId: 9001, masterId: 2, stars: 0, ace: 0, locked: true };

    const checks = evaluateCandidateCompliance(
      {
        id: 'bad-plan',
        mapId: '2-5',
        archetypeId: 'bad',
        archetypeLabel: 'Bad Plan',
        ships: [
          {
            ownedShip: {
              instanceId: 1,
              masterId: yuudachi.id,
              level: 90,
              luck: 20,
              hpMod: 0,
              aswMod: 0,
              hasExSlot: false,
              slotInstanceIds: [9001],
              morale: 49,
            },
            masterShip: yuudachi,
            role: 'shelling',
            slots: [equip],
            exSlot: null,
            fighterPower: 0,
            displayedAsw: 50,
            canOasw: false,
            aaciTypes: [],
            effectiveSpeed: 10,
          },
          {
            ownedShip: {
              instanceId: 2,
              masterId: yuudachiBase.id,
              level: 50,
              luck: 15,
              hpMod: 0,
              aswMod: 0,
              hasExSlot: false,
              slotInstanceIds: [9001],
              morale: 49,
            },
            masterShip: yuudachiBase,
            role: 'shelling',
            slots: [equip],
            exSlot: null,
            fighterPower: 0,
            displayedAsw: 40,
            canOasw: false,
            aaciTypes: [],
            effectiveSpeed: 10,
          },
          {
            ownedShip: {
              instanceId: 3,
              masterId: akagi.id,
              level: 90,
              luck: 12,
              hpMod: 0,
              aswMod: 0,
              hasExSlot: false,
              slotInstanceIds: [],
              morale: 49,
            },
            masterShip: akagi,
            role: 'carrier',
            slots: [],
            exSlot: null,
            fighterPower: 10,
            displayedAsw: 0,
            canOasw: false,
            aaciTypes: [],
            effectiveSpeed: 10,
          },
        ],
        totalFighterPower: 10,
        targetAirPower: 100,
        losByCn: { 1: Number.NaN, 2: 0, 3: 10, 4: 20 },
        fleetSpeed: 10,
        routing: {
          mapId: '2-5',
          summary: {
            shipCount: 3,
            speed: 10,
            isFast: true,
            isFastPlus: false,
            isFastest: false,
            flagshipType: 'DD',
            counts: { DD: 2, CV: 1 },
            totalDrums: 0,
            shipsWithDrums: 0,
            totalDaihatsu: 0,
            shipsWithRadar: 0,
            shipsWithSurfaceRadar: 0,
            bbClassCount: 0,
            cvClassCount: 1,
            heavyCarrierCount: 1,
            capitalShipCount: 1,
            caClassCount: 0,
            subCount: 0,
            escortCount: 2,
          },
          bossReachProbability: 0,
          routes: [],
          guaranteedBoss: false,
        },
        nodeFormations: {},
        notes: [],
      },
      catalog,
    );

    const byName = new Map(checks.map((c) => [c.name, c]));
    expect(byName.get('route-reaches-boss')?.passed).toBe(false);
    expect(byName.get('air-power-compliance')?.passed).toBe(false);
    expect(byName.get('los-values-valid')?.passed).toBe(false);
    expect(byName.get('unique-equipment')?.passed).toBe(false);
    expect(byName.get('unique-base-ships')?.passed).toBe(false);
    expect(byName.get('fleet-size-valid')?.passed).toBe(true);

    const summary = summarizeBenchmarks([
      {
        mapId: '2-5',
        passed: false,
        checks,
        bestSRankRate: 0.4,
        bestClearRate: 0.6,
        bossReachRate: 0.8,
        candidatesEvaluated: 1,
        durationMs: 12,
      },
    ]);
    expect(summary.passed).toBe(0);
    expect(summary.failed).toBe(1);
    expect(summary.table).toContain('2-5');
    expect(summary.table).toContain('FAIL');
  });
});

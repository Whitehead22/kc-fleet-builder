import { describe, expect, it } from 'vitest';
import {
  buildKancolleReplayInput,
  mergeSimulationSummaries,
  parseKancolleReplayStats,
} from './payloadBuilder';
import type {
  SimSortieConfig,
  SimWorkerErrorEvent,
  SimWorkerLike,
  SimWorkerMessageEvent,
  SimWorkerProgress,
} from './types';
import { SimulatorPool, runHeadlessNodeSimulation } from './workerBridge';

function createSampleConfig(runs = 100): SimSortieConfig {
  return {
    runs,
    fleetF: {
      formation: 1,
      ships: [
        {
          masterId: 144, // Yuudachi Kai Ni
          level: 85,
          morale: 49,
          equips: [
            { masterId: 2, improve: 6, proficiency: 0 }, // 12.7cm Twin Gun Mount
            { masterId: 2, improve: 6, proficiency: 0 },
          ],
        },
        {
          masterId: 11, // Fubuki
          level: 50,
          equips: [{ masterId: 2 }],
        },
      ],
    },
    nodes: [
      {
        label: 'A',
        formationOverride: 1,
        doNB: false,
        fleetE: {
          formation: 1,
          ships: [
            { masterId: 1501 }, // Destroyer I-Class
            { masterId: 1501 },
          ],
        },
      },
      {
        label: 'Boss',
        formationOverride: 1,
        doNB: true,
        fleetE: {
          formation: 1,
          ships: [
            { masterId: 1502 }, // Destroyer Ro-Class
            { masterId: 1501 },
            { masterId: 1501 },
          ],
        },
      },
    ],
  };
}

describe('payloadBuilder', () => {
  it('builds a valid kancolle-replay payload with exact field mappings', () => {
    const config = createSampleConfig(250);
    config.continueOnTaiha = false;
    config.bucketHPPercent = 50;
    config.bucketTime = 1;
    config.nodes[0].nbOnly = false;
    config.nodes[0].noAmmo = false;

    const payload = buildKancolleReplayInput(config);

    expect(payload.numSim).toBe(250);
    expect(payload.dataReplay).toBeNull();
    expect(payload.dataInput.numSims).toBe(250);
    expect(payload.dataInput.numSimThread).toBe(1);
    expect(payload.dataInput.includeTimeStats).toBe(false);
    expect(payload.dataInput.bucketHPPercent).toBe(50);
    expect(payload.dataInput.bucketTime).toBe(1);

    // Player ships get LVL and always have equips array
    expect(payload.dataInput.fleetF.formation).toBe(1);
    expect(payload.dataInput.fleetF.ships[0]).toMatchObject({
      masterId: 144,
      LVL: 85,
      morale: 49,
      equips: [
        { masterId: 2, improve: 6, proficiency: 0 },
        { masterId: 2, improve: 6, proficiency: 0 },
      ],
    });

    // Enemy ships without explicit equips keep equips undefined so SHIPDATA default equips load
    expect(payload.dataInput.nodes).toHaveLength(2);
    expect(payload.dataInput.nodes[0].NBOnly).toBe(false);
    expect(payload.dataInput.nodes[0].fleetE?.ships[0].equips).toBeUndefined();
    expect(payload.dataInput.nodes[1].doNB).toBe(true);
  });

  it('defaults player ship equips to [] when omitted', () => {
    const config = createSampleConfig(10);
    config.fleetF.ships = [{ masterId: 11, level: 30 }];

    const payload = buildKancolleReplayInput(config);
    expect(payload.dataInput.fleetF.ships[0].equips).toEqual([]);
  });

  it('throws on invalid configs (zero runs, empty fleet, or empty nodes)', () => {
    expect(() => buildKancolleReplayInput(createSampleConfig(0))).toThrow();

    const noShips = createSampleConfig(10);
    noShips.fleetF.ships = [];
    expect(() => buildKancolleReplayInput(noShips)).toThrow();

    const noNodes = createSampleConfig(10);
    noNodes.nodes = [];
    expect(() => buildKancolleReplayInput(noNodes)).toThrow();
  });

  it('parses raw kancolle-replay stats into SimulationSummary accurately', () => {
    const rawResults = {
      totalnum: 200,
      totalFuelS: 4000,
      totalFuelR: 1000,
      totalAmmoS: 3000,
      totalBauxS: 500,
      totalBuckets: 40,
      nodes: [
        {
          num: 200,
          flagsunk: 190,
          ranks: { S: 180, A: 15, B: 5, C: 0, D: 0, E: 0 },
        },
        {
          num: 160,
          flagsunk: 140,
          ranks: { S: 120, A: 30, B: 10, C: 0, D: 0, E: 0 },
        },
      ],
    };

    const summary = parseKancolleReplayStats(rawResults, 200);
    expect(summary.runs).toBe(200);
    expect(summary.bossReachRate).toBeCloseTo(0.8, 6);
    expect(summary.bossClearRate).toBeCloseTo(0.7, 6);
    expect(summary.bossSRankRate).toBeCloseTo(0.6, 6);
    expect(summary.retreatRate).toBeCloseTo(0.2, 6);
    expect(summary.avgFuel).toBeCloseTo(25, 6); // (4000 + 1000) / 200
    expect(summary.avgAmmo).toBeCloseTo(15, 6); // 3000 / 200
    expect(summary.avgBauxite).toBeCloseTo(2.5, 6); // 500 / 200
    expect(summary.avgBuckets).toBeCloseTo(0.2, 6); // 40 / 200
  });

  it('merges partial SimulationSummary shards weighted by runs', () => {
    const merged = mergeSimulationSummaries([
      {
        runs: 100,
        bossReachRate: 0.9,
        bossClearRate: 0.8,
        bossSRankRate: 0.7,
        retreatRate: 0.1,
        avgFuel: 20,
        avgAmmo: 30,
        avgBauxite: 10,
        avgBuckets: 0.5,
      },
      {
        runs: 300,
        bossReachRate: 0.5,
        bossClearRate: 0.4,
        bossSRankRate: 0.3,
        retreatRate: 0.5,
        avgFuel: 40,
        avgAmmo: 50,
        avgBauxite: 30,
        avgBuckets: 1.5,
      },
    ]);

    expect(merged.runs).toBe(400);
    expect(merged.bossReachRate).toBeCloseTo(0.6, 6);
    expect(merged.bossClearRate).toBeCloseTo(0.5, 6);
    expect(merged.bossSRankRate).toBeCloseTo(0.4, 6);
    expect(merged.retreatRate).toBeCloseTo(0.4, 6);
    expect(merged.avgFuel).toBeCloseTo(35, 6);
    expect(merged.avgAmmo).toBeCloseTo(45, 6);
    expect(merged.avgBauxite).toBeCloseTo(25, 6);
    expect(merged.avgBuckets).toBeCloseTo(1.25, 6);
  });
});

class MockSimWorker implements SimWorkerLike {
  public onmessage: ((event: SimWorkerMessageEvent) => void) | null = null;
  public onerror: ((event: SimWorkerErrorEvent) => void) | null = null;
  public postedMessages: unknown[] = [];
  public terminated = false;
  private readonly mode: 'normal' | 'manual';
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor(mode: 'normal' | 'manual' = 'normal') {
    this.mode = mode;
  }

  postMessage(message: unknown): void {
    this.postedMessages.push(message);
    if (this.mode === 'manual') return;

    const msg = message as { type?: string; numSim?: number };
    if (msg.type === 'init' && typeof msg.numSim === 'number') {
      const numSim = msg.numSim;
      const half = Math.floor(numSim / 2);
      const rest = numSim - half;

      const t1 = setTimeout(() => {
        if (this.terminated) return;
        this.onmessage?.({
          data: { type: 'progress', numDone: half },
        });
      }, 5);

      const t2 = setTimeout(() => {
        if (this.terminated) return;
        this.onmessage?.({
          data: {
            type: 'progress',
            numDone: rest,
            result: {
              totalnum: numSim,
              totalFuelS: numSim * 20,
              totalFuelR: numSim * 5,
              totalAmmoS: numSim * 15,
              totalBauxS: numSim * 2,
              totalBuckets: numSim * 0.25,
              nodes: [
                {
                  num: numSim,
                  flagsunk: numSim,
                  ranks: { S: numSim, A: 0, B: 0, C: 0, D: 0, E: 0 },
                },
                {
                  num: Math.round(numSim * 0.8),
                  flagsunk: Math.round(numSim * 0.6),
                  ranks: { S: Math.round(numSim * 0.5), A: 0, B: 0, C: 0, D: 0, E: 0 },
                },
              ],
            },
          },
        });
      }, 15);

      this.timers.push(t1, t2);
    }
  }

  terminate(): void {
    this.terminated = true;
    for (const timer of this.timers) {
      clearTimeout(timer);
    }
    this.timers = [];
  }
}

describe('SimulatorPool', () => {
  it('shards runs across workers, reports aggregated progress, and merges results', async () => {
    const createdWorkers: MockSimWorker[] = [];
    const pool = new SimulatorPool(() => {
      const worker = new MockSimWorker('normal');
      createdWorkers.push(worker);
      return worker;
    }, 4);

    const progressUpdates: SimWorkerProgress[] = [];
    const handle = pool.run(createSampleConfig(100), (progress) => {
      progressUpdates.push(progress);
    });

    const summary = await handle.promise;

    expect(createdWorkers).toHaveLength(4);
    for (const worker of createdWorkers) {
      expect(worker.terminated).toBe(true);
      const initMsg = worker.postedMessages[0] as { type: string; numSim: number };
      expect(initMsg.type).toBe('init');
      expect(initMsg.numSim).toBe(25);
    }

    expect(progressUpdates.length).toBeGreaterThanOrEqual(4);
    const lastProgress = progressUpdates[progressUpdates.length - 1];
    expect(lastProgress.completedRuns).toBe(100);
    expect(lastProgress.totalRuns).toBe(100);
    expect(lastProgress.fraction).toBeCloseTo(1, 6);

    expect(summary.runs).toBe(100);
    expect(summary.bossReachRate).toBeCloseTo(0.8, 6);
    expect(summary.bossClearRate).toBeCloseTo(0.6, 6);
    expect(summary.bossSRankRate).toBeCloseTo(0.52, 2); // Math.round(25 * 0.5) = 13 -> 52/100
    expect(summary.retreatRate).toBeCloseTo(0.2, 6);
    expect(summary.avgFuel).toBeCloseTo(25, 6);
    expect(summary.avgAmmo).toBeCloseTo(15, 6);
    expect(summary.avgBauxite).toBeCloseTo(2, 6);
    expect(summary.avgBuckets).toBeCloseTo(0.25, 6);
  });

  it('cancels active workers and rejects the simulation promise on cancel()', async () => {
    const createdWorkers: MockSimWorker[] = [];
    const pool = new SimulatorPool(() => {
      const worker = new MockSimWorker('manual');
      createdWorkers.push(worker);
      return worker;
    }, 3);

    const handle = pool.run(createSampleConfig(60));
    expect(createdWorkers).toHaveLength(3);

    handle.cancel();

    await expect(handle.promise).rejects.toThrow('Simulation cancelled');
    for (const worker of createdWorkers) {
      expect(worker.terminated).toBe(true);
      expect(worker.postedMessages).toContainEqual({ type: 'cancel' });
    }
  });

  it('reuses warm workers across sequential runs and terminates them on dispose()', async () => {
    const createdWorkers: MockSimWorker[] = [];
    const pool = new SimulatorPool(
      () => {
        const worker = new MockSimWorker('normal');
        createdWorkers.push(worker);
        return worker;
      },
      4,
      { reuseWorkers: true },
    );

    for (let i = 0; i < 3; i += 1) {
      const summary = await pool.run(createSampleConfig(100)).promise;
      expect(summary.runs).toBe(100);
      expect(summary.bossReachRate).toBeCloseTo(0.8, 6);
      expect(summary.bossClearRate).toBeCloseTo(0.6, 6);
    }

    expect(createdWorkers).toHaveLength(4);
    for (const worker of createdWorkers) {
      expect(worker.terminated).toBe(false);
      expect(worker.postedMessages).toHaveLength(3);
    }

    pool.dispose();
    for (const worker of createdWorkers) {
      expect(worker.terminated).toBe(true);
    }
  });
});

describe('runHeadlessNodeSimulation (kancolle-replay end-to-end)', () => {
  it('runs a real 20-sortie battle simulation against vendor/kancolle-replay', async () => {
    const config = createSampleConfig(20);
    const summary = await runHeadlessNodeSimulation(config);

    expect(summary.runs).toBe(20);
    expect(summary.bossReachRate).toBeGreaterThanOrEqual(0);
    expect(summary.bossReachRate).toBeLessThanOrEqual(1);
    expect(summary.bossClearRate).toBeGreaterThanOrEqual(0);
    expect(summary.bossClearRate).toBeLessThanOrEqual(1);
    expect(summary.bossSRankRate).toBeGreaterThanOrEqual(0);
    expect(summary.bossSRankRate).toBeLessThanOrEqual(1);
    expect(summary.retreatRate).toBeGreaterThanOrEqual(0);
    expect(summary.retreatRate).toBeLessThanOrEqual(1);
    expect(summary.bossReachRate + summary.retreatRate).toBeCloseTo(1, 6);

    expect(summary.avgFuel).toBeGreaterThan(0);
    expect(summary.avgAmmo).toBeGreaterThan(0);
    expect(summary.avgBauxite).toBeGreaterThanOrEqual(0);
    expect(summary.avgBuckets).toBeGreaterThanOrEqual(0);
  });
});

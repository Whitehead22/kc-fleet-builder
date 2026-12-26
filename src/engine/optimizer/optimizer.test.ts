import { describe, expect, it } from 'vitest';
import type { MasterShip } from '../../data/masterData';
import type {
  MapId,
  OwnedEquipment,
  OwnedShip,
  SimulationSummary,
} from '../../types/domain';
import type { RoutingEvaluation } from '../routing/types';
import type { SimFormation, SimSortieConfig } from '../simulator/types';
import { runHeadlessNodeSimulation } from '../simulator/workerBridge';
import {
  computeResourceCost,
  dominates,
  rankParetoCandidates,
} from './ranker';
import {
  generateDefaultOrderAndFormationMutations,
  runTwoStageTournament,
  type TournamentMutation,
} from './tournament';
import type {
  EquippedShipPlan,
  FleetCandidatePlan,
  OptimizerProgress,
  ShipRole,
  SimRunner,
  VerifiedFleetCandidate,
} from './types';

function makeMasterShip(overrides: Partial<MasterShip> & { id: number; name: string; type: string }): MasterShip {
  return {
    nameJP: overrides.name,
    stypeId: 2,
    sclass: 1,
    isAbyssal: false,
    hp: 32,
    hpMax: 49,
    fp: 60,
    fpBase: 20,
    tp: 80,
    tpBase: 30,
    aa: 60,
    aaBase: 20,
    ar: 49,
    arBase: 15,
    ev: 85,
    evBase: 40,
    asw: 70,
    aswBase: 30,
    los: 40,
    losBase: 10,
    luck: 20,
    luckMax: 79,
    range: 1,
    speed: 10,
    slots: [0, 0, 0],
    slotCount: 3,
    fuel: 15,
    ammo: 20,
    nextId: null,
    prevId: null,
    nextLevel: null,
    ...overrides,
  };
}

function makeEquippedShip(params: {
  instanceId: number;
  masterId: number;
  name: string;
  type: string;
  role: ShipRole;
  hp?: number;
  ar?: number;
  fp?: number;
  tp?: number;
  luck?: number;
  slots?: (OwnedEquipment | null)[];
}): EquippedShipPlan {
  const masterShip = makeMasterShip({
    id: params.masterId,
    name: params.name,
    type: params.type,
    hp: params.hp ?? 32,
    ar: params.ar ?? 49,
    fp: params.fp ?? 60,
    tp: params.tp ?? 80,
    luck: params.luck ?? 20,
  });

  const ownedShip: OwnedShip = {
    instanceId: params.instanceId,
    masterId: params.masterId,
    level: 85,
    luck: params.luck ?? 20,
    hpMod: 0,
    aswMod: 0,
    hasExSlot: false,
    slotInstanceIds: [],
    morale: 49,
  };

  return {
    ownedShip,
    masterShip,
    role: params.role,
    slots: params.slots ?? [null, null, null],
    exSlot: null,
    fighterPower: 0,
    displayedAsw: 70,
    canOasw: false,
    aaciTypes: [],
    effectiveSpeed: 10,
  };
}

function makeRouting(mapId: MapId = '2-4'): RoutingEvaluation {
  return {
    mapId,
    summary: {
      shipCount: 3,
      speed: 10,
      isFast: true,
      isFastPlus: false,
      isFastest: false,
      flagshipType: 'CL',
      counts: { CL: 1, DD: 2 },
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
      escortCount: 2,
    },
    bossReachProbability: 1,
    routes: [
      {
        path: ['START', 'A', 'B', 'Boss'],
        probability: 1,
        reachedBoss: true,
        battleCount: 3,
        notes: [],
      },
    ],
    guaranteedBoss: true,
  };
}

function makeCandidate(
  id: string,
  options?: {
    mapId?: MapId;
    ships?: EquippedShipPlan[];
    nodeFormations?: Record<string, SimFormation>;
    archetypeLabel?: string;
  },
): FleetCandidatePlan {
  const mapId = options?.mapId ?? '2-4';
  const defaultShips: EquippedShipPlan[] = [
    makeEquippedShip({
      instanceId: 101,
      masterId: 144,
      name: 'Yuudachi Kai Ni',
      type: 'DD',
      role: 'night-ci',
      hp: 31,
      ar: 52,
      fp: 73,
      tp: 93,
      luck: 50,
    }),
    makeEquippedShip({
      instanceId: 102,
      masterId: 200,
      name: 'Abukuma Kai Ni',
      type: 'CL',
      role: 'torpedo',
      hp: 45,
      ar: 68,
      fp: 56,
      tp: 94,
      luck: 20,
    }),
    makeEquippedShip({
      instanceId: 103,
      masterId: 11,
      name: 'Fubuki',
      type: 'DD',
      role: 'shelling',
      hp: 24,
      ar: 39,
      fp: 49,
      tp: 79,
      luck: 12,
    }),
  ];

  return {
    id,
    mapId,
    archetypeId: `arch-${id}`,
    archetypeLabel: options?.archetypeLabel ?? `Fleet ${id}`,
    ships: options?.ships ?? defaultShips,
    totalFighterPower: 0,
    targetAirPower: 0,
    losByCn: { 1: 30, 2: 40, 3: 50, 4: 60 },
    fleetSpeed: 10,
    routing: makeRouting(mapId),
    nodeFormations: options?.nodeFormations ?? { A: 1, B: 1, Boss: 1 },
    notes: [],
  };
}

function makeSimSummary(overrides: Partial<SimulationSummary>): SimulationSummary {
  return {
    runs: 200,
    bossReachRate: 0.9,
    bossClearRate: 0.8,
    bossSRankRate: 0.7,
    retreatRate: 0.1,
    avgFuel: 100,
    avgAmmo: 120,
    avgBauxite: 20,
    avgBuckets: 0.5,
    ...overrides,
  };
}

function makeVerified(
  id: string,
  simOverrides: Partial<SimulationSummary>,
): VerifiedFleetCandidate {
  return {
    candidate: makeCandidate(id),
    simulation: makeSimSummary(simOverrides),
    stage: 'verified',
    paretoTags: [],
  };
}

describe('ranker', () => {
  it('computes resource cost accurately and penalizes low clear rate fleets', () => {
    const viable = makeSimSummary({
      bossClearRate: 0.8,
      avgFuel: 100,
      avgAmmo: 120,
      avgBauxite: 50,
      avgBuckets: 1,
    });
    // 100 + 120 + 50*3 + 1*150 = 520
    expect(computeResourceCost(viable)).toBe(520);

    const lowClear = makeSimSummary({
      bossClearRate: 0.1,
      avgFuel: 40,
      avgAmmo: 40,
      avgBauxite: 0,
      avgBuckets: 0.2,
    });
    // Base is 110, plus penalty (0.5 - 0.1) * 4000 = 1600 -> 1710
    expect(computeResourceCost(lowClear)).toBeGreaterThan(computeResourceCost(viable));
  });

  it('checks 3-objective Pareto dominance with epsilon handling', () => {
    const strong = makeVerified('strong', {
      bossSRankRate: 0.85,
      bossClearRate: 0.92,
      avgFuel: 100,
      avgAmmo: 100,
      avgBauxite: 0,
      avgBuckets: 0.5,
    });
    const weak = makeVerified('weak', {
      bossSRankRate: 0.75,
      bossClearRate: 0.85,
      avgFuel: 150,
      avgAmmo: 150,
      avgBauxite: 20,
      avgBuckets: 1.0,
    });
    const cheapTradeoff = makeVerified('cheap', {
      bossSRankRate: 0.65,
      bossClearRate: 0.75,
      avgFuel: 40,
      avgAmmo: 50,
      avgBauxite: 0,
      avgBuckets: 0.1,
    });

    expect(dominates(strong, weak)).toBe(true);
    expect(dominates(weak, strong)).toBe(false);
    expect(dominates(strong, strong)).toBe(false);
    expect(dominates(strong, cheapTradeoff)).toBe(false);
    expect(dominates(cheapTradeoff, strong)).toBe(false);
  });

  it('ranks Pareto frontier and assigns distinct bestSRank, bestClear, and mostEfficient tags', () => {
    // Fleet A: Highest S-rank (0.90), slightly lower clear (0.91), expensive
    const fleetA = makeVerified('A-srank', {
      bossSRankRate: 0.9,
      bossClearRate: 0.91,
      avgFuel: 300,
      avgAmmo: 320,
      avgBauxite: 120,
      avgBuckets: 1.5,
    });

    // Fleet B: Highest Clear (0.97), lower S-rank (0.82), medium cost
    const fleetB = makeVerified('B-clear', {
      bossSRankRate: 0.82,
      bossClearRate: 0.97,
      avgFuel: 220,
      avgAmmo: 240,
      avgBauxite: 60,
      avgBuckets: 1.0,
    });

    // Fleet C: Cheapest viable fleet (clear 0.72 >= 0.5), lowest cost
    const fleetC = makeVerified('C-efficient', {
      bossSRankRate: 0.65,
      bossClearRate: 0.72,
      avgFuel: 70,
      avgAmmo: 80,
      avgBauxite: 0,
      avgBuckets: 0.2,
    });

    // Fleet D: Strictly dominated by Fleet B
    const fleetD = makeVerified('D-dominated', {
      bossSRankRate: 0.75,
      bossClearRate: 0.88,
      avgFuel: 250,
      avgAmmo: 260,
      avgBauxite: 80,
      avgBuckets: 1.2,
    });

    // Fleet E: Low clear rate (0.15) early-retreat fleet -> penalized & dominated
    const fleetE = makeVerified('E-early-retreat', {
      bossSRankRate: 0.1,
      bossClearRate: 0.15,
      avgFuel: 30,
      avgAmmo: 30,
      avgBauxite: 0,
      avgBuckets: 0.1,
    });

    const result = rankParetoCandidates(
      '2-4',
      [fleetD, fleetC, fleetE, fleetA, fleetB],
      { candidatesEvaluated: 12, totalSimRuns: 5400 },
    );

    expect(result.mapId).toBe('2-4');
    expect(result.candidatesEvaluated).toBe(12);
    expect(result.totalSimRuns).toBe(5400);

    expect(result.bestSRank?.candidate.id).toBe('A-srank');
    expect(result.bestSRank?.paretoTags).toEqual(['best-s-rank']);

    expect(result.bestClear?.candidate.id).toBe('B-clear');
    expect(result.bestClear?.paretoTags).toEqual(['best-clear']);

    expect(result.mostEfficient?.candidate.id).toBe('C-efficient');
    expect(result.mostEfficient?.paretoTags).toEqual(['most-efficient']);

    const frontierIds = result.paretoFrontier.map((entry) => entry.candidate.id);
    expect(frontierIds).toEqual(['A-srank', 'B-clear', 'C-efficient']);
    expect(frontierIds).not.toContain('D-dominated');
    expect(frontierIds).not.toContain('E-early-retreat');
    expect(result.allVerified).toHaveLength(5);
  });

  it('handles empty candidate list gracefully', () => {
    const result = rankParetoCandidates('1-5', [], {
      candidatesEvaluated: 0,
      totalSimRuns: 0,
    });
    expect(result.bestSRank).toBeNull();
    expect(result.bestClear).toBeNull();
    expect(result.mostEfficient).toBeNull();
    expect(result.paretoFrontier).toEqual([]);
    expect(result.allVerified).toEqual([]);
  });
});

describe('generateDefaultOrderAndFormationMutations', () => {
  it('generates ship-order swaps and pre-boss formation toggles while preserving boss and sub nodes', () => {
    const base = makeCandidate('base', {
      ships: [
        makeEquippedShip({
          instanceId: 102,
          masterId: 200,
          name: 'Abukuma Kai Ni',
          type: 'CL',
          role: 'torpedo',
          hp: 45,
          ar: 68,
          fp: 56,
          tp: 94,
          luck: 20,
        }),
        makeEquippedShip({
          instanceId: 101,
          masterId: 144,
          name: 'Yuudachi Kai Ni',
          type: 'DD',
          role: 'night-ci',
          hp: 31,
          ar: 52,
          fp: 73,
          tp: 93,
          luck: 50,
        }),
        makeEquippedShip({
          instanceId: 103,
          masterId: 11,
          name: 'Fubuki',
          type: 'DD',
          role: 'shelling',
          hp: 24,
          ar: 39,
          fp: 49,
          tp: 79,
          luck: 12,
        }),
      ],
      nodeFormations: { A: 1, B: 5, C: 1, Boss: 1 },
    });

    const mutations = generateDefaultOrderAndFormationMutations(base);

    const orderMutations = mutations.filter((m) => m.kind === 'ship-order');
    expect(orderMutations.length).toBeGreaterThanOrEqual(2);

    // Finisher (Yuudachi, night-ci, originally slot 1) moved to last slot (index 2)
    const finisherMut = orderMutations.find((m) =>
      m.candidate.id.endsWith('#order-finisher'),
    );
    expect(finisherMut).toBeDefined();
    expect(finisherMut!.candidate.ships[2]!.masterShip.name).toBe('Yuudachi Kai Ni');

    // Most fragile ship (Fubuki, HP 24, originally slot 2) moved to flagship (index 0)
    const flagshipMut = orderMutations.find((m) =>
      m.candidate.id.endsWith('#order-flagship'),
    );
    expect(flagshipMut).toBeDefined();
    expect(flagshipMut!.candidate.ships[0]!.masterShip.name).toBe('Fubuki');

    // Formation mutations toggle A and C (surface pre-boss) to Vanguard (6) and Double Line (2)
    // while leaving B (Line Abreast 5) and Boss (1) unchanged
    const formMutations = mutations.filter((m) => m.kind === 'preboss-formation');
    expect(formMutations).toHaveLength(2);

    const vanguardMut = formMutations.find((m) => m.candidate.nodeFormations.A === 6);
    expect(vanguardMut).toBeDefined();
    expect(vanguardMut!.candidate.nodeFormations).toEqual({
      A: 6,
      B: 5,
      C: 6,
      Boss: 1,
    });

    const doubleLineMut = formMutations.find((m) => m.candidate.nodeFormations.A === 2);
    expect(doubleLineMut).toBeDefined();
    expect(doubleLineMut!.candidate.nodeFormations).toEqual({
      A: 2,
      B: 5,
      C: 2,
      Boss: 1,
    });
  });
});

describe('runTwoStageTournament', () => {
  it('prunes in Stage 1, promotes better mutations in Stage 2a, deep-verifies in Stage 2b, and reports progress', async () => {
    // Create 6 distinct initial candidates (stage1Candidates = 5 will prune the 6th)
    const candidates: FleetCandidatePlan[] = [
      makeCandidate('cand-heavy', {
        ships: [
          makeEquippedShip({ instanceId: 1, masterId: 144, name: 'Yuudachi', type: 'DD', role: 'night-ci', hp: 31 }),
          makeEquippedShip({ instanceId: 2, masterId: 11, name: 'Fubuki', type: 'DD', role: 'shelling', hp: 24 }),
        ],
        nodeFormations: { A: 1, Boss: 1 },
      }),
      makeCandidate('cand-clear', {
        ships: [
          makeEquippedShip({ instanceId: 3, masterId: 200, name: 'Abukuma', type: 'CL', role: 'torpedo', hp: 45 }),
          makeEquippedShip({ instanceId: 4, masterId: 12, name: 'Shirayuki', type: 'DD', role: 'shelling', hp: 24 }),
        ],
        nodeFormations: { A: 1, Boss: 1 },
      }),
      makeCandidate('cand-cheap', {
        ships: [
          makeEquippedShip({ instanceId: 5, masterId: 13, name: 'Hatsuyuki', type: 'DD', role: 'shelling', hp: 24 }),
          makeEquippedShip({ instanceId: 6, masterId: 14, name: 'Miyuki', type: 'DD', role: 'shelling', hp: 24 }),
        ],
        nodeFormations: { A: 1, Boss: 1 },
      }),
      makeCandidate('cand-mid', {
        ships: [
          makeEquippedShip({ instanceId: 7, masterId: 15, name: 'Murakumo', type: 'DD', role: 'shelling', hp: 25 }),
          makeEquippedShip({ instanceId: 8, masterId: 16, name: 'Ayanami', type: 'DD', role: 'night-ci', hp: 31 }),
        ],
        nodeFormations: { A: 1, Boss: 1 },
      }),
      makeCandidate('cand-weak', {
        ships: [
          makeEquippedShip({ instanceId: 9, masterId: 17, name: 'Shikinami', type: 'DD', role: 'shelling', hp: 24 }),
          makeEquippedShip({ instanceId: 10, masterId: 18, name: 'Isonami', type: 'DD', role: 'shelling', hp: 24 }),
        ],
        nodeFormations: { A: 1, Boss: 1 },
      }),
      makeCandidate('cand-pruned-by-cap', {
        ships: [
          makeEquippedShip({ instanceId: 11, masterId: 19, name: 'Uranami', type: 'DD', role: 'shelling', hp: 24 }),
          makeEquippedShip({ instanceId: 12, masterId: 20, name: 'Amagiri', type: 'DD', role: 'shelling', hp: 24 }),
        ],
        nodeFormations: { A: 1, Boss: 1 },
      }),
    ];

    const runLog: Array<{ label: string; runs: number; formationA: SimFormation | undefined }> = [];

    const buildSortieConfig = (
      candidate: FleetCandidatePlan,
      runs: number,
    ): SimSortieConfig => ({
      runs,
      fleetF: {
        formation: 1,
        ships: candidate.ships.map((s) => ({
          masterId: s.masterShip.id,
          level: s.ownedShip.level,
          equips: s.slots
            .filter((item): item is OwnedEquipment => item !== null)
            .map((item) => ({ masterId: item.masterId, improve: item.stars, proficiency: item.ace })),
        })),
      },
      nodes: [
        {
          label: candidate.id,
          formationOverride: candidate.nodeFormations.A ?? 1,
          fleetE: { formation: 1, ships: [{ masterId: 1501 }] },
        },
      ],
    });

    const simRunner: SimRunner = async (config) => {
      const id = config.nodes[0]?.label ?? '';
      const formationA = config.nodes[0]?.formationOverride;
      runLog.push({ label: id, runs: config.runs, formationA });

      // Base stats by candidate family
      if (id.startsWith('cand-heavy')) {
        // Custom gear-swap mutation boosts S-rank from 0.80 -> 0.94!
        const hasGearBoost = id.includes('#custom-gear');
        return makeSimSummary({
          runs: config.runs,
          bossSRankRate: hasGearBoost ? 0.94 : 0.8,
          bossClearRate: hasGearBoost ? 0.95 : 0.84,
          avgFuel: 280,
          avgAmmo: 300,
          avgBauxite: 80,
          avgBuckets: 1.2,
        });
      }
      if (id.startsWith('cand-clear')) {
        // Vanguard pre-boss formation mutation boosts clear rate from 0.88 -> 0.96!
        const isVanguard = formationA === 6;
        return makeSimSummary({
          runs: config.runs,
          bossSRankRate: isVanguard ? 0.78 : 0.72,
          bossClearRate: isVanguard ? 0.96 : 0.88,
          avgFuel: 190,
          avgAmmo: 200,
          avgBauxite: 20,
          avgBuckets: isVanguard ? 0.6 : 1.0,
        });
      }
      if (id.startsWith('cand-cheap')) {
        return makeSimSummary({
          runs: config.runs,
          bossSRankRate: 0.62,
          bossClearRate: 0.72,
          avgFuel: 60,
          avgAmmo: 70,
          avgBauxite: 0,
          avgBuckets: 0.2,
        });
      }
      if (id.startsWith('cand-mid')) {
        return makeSimSummary({
          runs: config.runs,
          bossSRankRate: 0.68,
          bossClearRate: 0.78,
          avgFuel: 180,
          avgAmmo: 190,
          avgBauxite: 40,
          avgBuckets: 0.9,
        });
      }
      return makeSimSummary({
        runs: config.runs,
        bossSRankRate: 0.45,
        bossClearRate: 0.55,
        avgFuel: 200,
        avgAmmo: 200,
        avgBauxite: 50,
        avgBuckets: 1.5,
      });
    };

    const generateCustomMutations = (
      candidate: FleetCandidatePlan,
    ): TournamentMutation[] => {
      if (candidate.id !== 'cand-heavy') return [];
      const boostedShip: EquippedShipPlan = {
        ...candidate.ships[0]!,
        slots: [
          { instanceId: 901, masterId: 2, stars: 10, ace: 0, locked: true },
          null,
          null,
        ],
      };
      return [
        {
          kind: 'gear-swap',
          description: 'Equip upgraded main gun for night DA',
          candidate: {
            ...candidate,
            id: `${candidate.id}#custom-gear`,
            ships: [boostedShip, ...candidate.ships.slice(1)],
          },
        },
      ];
    };

    const progressEvents: OptimizerProgress[] = [];

    const result = await runTwoStageTournament({
      mapId: '2-4',
      initialCandidates: candidates,
      buildSortieConfig,
      simRunner,
      generateCustomMutations,
      budget: {
        stage1Candidates: 5,
        stage1Runs: 100,
        stage2TopN: 3,
        stage2Runs: 800,
        maxLocalSwaps: 4,
      },
      onProgress: (p) => progressEvents.push(p),
    });

    // 6th candidate should have been pruned by stage1Candidates: 5
    expect(runLog.some((r) => r.label.startsWith('cand-pruned-by-cap'))).toBe(false);

    // Stage 2a promoted the custom gear-swap mutation for cand-heavy and Vanguard mutation for cand-clear!
    expect(result.bestSRank?.candidate.id).toBe('cand-heavy#custom-gear');
    expect(result.bestSRank?.simulation.bossSRankRate).toBe(0.94);
    expect(result.bestSRank?.stage).toBe('verified');

    expect(result.bestClear?.candidate.id).toBe('cand-clear#form-6');
    expect(result.bestClear?.candidate.nodeFormations.A).toBe(6);
    expect(result.bestClear?.simulation.bossClearRate).toBe(0.96);

    expect(result.mostEfficient?.candidate.id).toBe('cand-cheap');

    // Stage 2b ran exactly 3 fleets at 800 runs each
    const stage2bCalls = runLog.filter((r) => r.runs === 800);
    expect(stage2bCalls).toHaveLength(3);

    // Total sim runs matches sum of all logged simulation calls
    const expectedTotalRuns = runLog.reduce((sum, entry) => sum + entry.runs, 0);
    expect(result.totalSimRuns).toBe(expectedTotalRuns);
    expect(result.candidatesEvaluated).toBe(runLog.length - stage2bCalls.length);

    // Progress phases fired in order
    const phases = progressEvents.map((e) => e.phase);
    expect(phases).toContain('stage1-screen');
    expect(phases).toContain('stage2-refine');
    expect(phases).toContain('stage2-verify');
    expect(phases[phases.length - 1]).toBe('done');
  });

  it('runs end-to-end with real headless kancolle-replay simulation', async () => {
    const gunA: OwnedEquipment = {
      instanceId: 501,
      masterId: 2, // 12.7cm Twin Gun Mount
      stars: 6,
      ace: 0,
      locked: true,
    };
    const gunB: OwnedEquipment = {
      instanceId: 502,
      masterId: 2,
      stars: 6,
      ace: 0,
      locked: true,
    };

    const fleet1 = makeCandidate('real-1-1-a', {
      mapId: '1-1',
      ships: [
        makeEquippedShip({
          instanceId: 1001,
          masterId: 144, // Yuudachi Kai Ni
          name: 'Yuudachi Kai Ni',
          type: 'DD',
          role: 'night-ci',
          hp: 31,
          slots: [gunA, gunB, null],
        }),
        makeEquippedShip({
          instanceId: 1002,
          masterId: 11, // Fubuki
          name: 'Fubuki',
          type: 'DD',
          role: 'shelling',
          hp: 24,
          slots: [gunA, null, null],
        }),
      ],
      nodeFormations: { A: 1, Boss: 1 },
    });

    const fleet2 = makeCandidate('real-1-1-b', {
      mapId: '1-1',
      ships: [
        makeEquippedShip({
          instanceId: 1002,
          masterId: 11,
          name: 'Fubuki',
          type: 'DD',
          role: 'shelling',
          hp: 24,
          slots: [gunA, null, null],
        }),
      ],
      nodeFormations: { A: 1, Boss: 1 },
    });

    const buildRealConfig = (
      candidate: FleetCandidatePlan,
      runs: number,
    ): SimSortieConfig => ({
      runs,
      fleetF: {
        formation: 1,
        ships: candidate.ships.map((s) => ({
          masterId: s.masterShip.id,
          level: s.ownedShip.level,
          morale: s.ownedShip.morale,
          equips: s.slots
            .filter((item): item is OwnedEquipment => item !== null)
            .map((item) => ({
              masterId: item.masterId,
              improve: item.stars,
              proficiency: item.ace,
            })),
        })),
      },
      nodes: [
        {
          label: 'A',
          formationOverride: candidate.nodeFormations.A ?? 1,
          doNB: false,
          fleetE: {
            formation: 1,
            ships: [{ masterId: 1501 }, { masterId: 1501 }],
          },
        },
        {
          label: 'Boss',
          formationOverride: candidate.nodeFormations.Boss ?? 1,
          doNB: true,
          fleetE: {
            formation: 1,
            ships: [{ masterId: 1502 }, { masterId: 1501 }],
          },
        },
      ],
    });

    const result = await runTwoStageTournament({
      mapId: '1-1',
      initialCandidates: [fleet1, fleet2],
      buildSortieConfig: buildRealConfig,
      simRunner: (cfg) => runHeadlessNodeSimulation(cfg),
      budget: {
        stage1Candidates: 2,
        stage1Runs: 10,
        stage2TopN: 1,
        stage2Runs: 15,
        maxLocalSwaps: 1,
      },
    });

    expect(result.mapId).toBe('1-1');
    expect(result.bestSRank).not.toBeNull();
    expect(result.paretoFrontier.length).toBeGreaterThanOrEqual(1);
    expect(result.bestSRank!.simulation.runs).toBe(15);
    expect(result.bestSRank!.simulation.bossReachRate).toBeGreaterThanOrEqual(0);
    expect(result.bestSRank!.simulation.bossReachRate).toBeLessThanOrEqual(1);
    expect(result.bestSRank!.simulation.bossClearRate).toBeGreaterThanOrEqual(0);
    expect(result.bestSRank!.simulation.bossSRankRate).toBeGreaterThanOrEqual(0);
    expect(result.totalSimRuns).toBeGreaterThanOrEqual(35); // 2*10 + 1*10 + 1*15 = 45 (or 35 if 0 mutations)
  }, 30000);

  it('performs 2-round greedy hill-climbing when Round 1 improves a seed', async () => {
    const base = makeCandidate('hc-seed', {
      mapId: '2-4',
      ships: [
        makeEquippedShip({ instanceId: 1, masterId: 144, name: 'Yuudachi', type: 'DD', role: 'night-ci', hp: 31 }),
        makeEquippedShip({ instanceId: 2, masterId: 11, name: 'Fubuki', type: 'DD', role: 'shelling', hp: 24 }),
      ],
      nodeFormations: { A: 1, Boss: 1 },
    });

    const simRunner: SimRunner = async (config) => {
      const id = config.nodes[0]?.label ?? '';
      const sRank = id.endsWith('#r1#r2') ? 0.96 : id.endsWith('#r1') ? 0.85 : 0.7;
      return makeSimSummary({
        runs: config.runs,
        bossSRankRate: sRank,
        bossClearRate: sRank,
        avgFuel: 100,
        avgAmmo: 100,
        avgBauxite: 0,
        avgBuckets: 0.5,
      });
    };

    const generateCustomMutations = (candidate: FleetCandidatePlan): TournamentMutation[] => {
      if (candidate.id === 'hc-seed') {
        const tweaked = makeEquippedShip({
          instanceId: 1,
          masterId: 144,
          name: 'Yuudachi',
          type: 'DD',
          role: 'night-ci',
          hp: 31,
          slots: [{ instanceId: 801, masterId: 2, stars: 6, ace: 0, locked: true }, null, null],
        });
        return [
          {
            kind: 'gear-swap',
            description: 'Round 1 upgrade',
            candidate: {
              ...candidate,
              id: 'hc-seed#r1',
              ships: [tweaked, candidate.ships[1]!],
            },
          },
        ];
      }
      if (candidate.id === 'hc-seed#r1') {
        const tweaked2 = makeEquippedShip({
          instanceId: 1,
          masterId: 144,
          name: 'Yuudachi',
          type: 'DD',
          role: 'night-ci',
          hp: 31,
          slots: [
            { instanceId: 801, masterId: 2, stars: 10, ace: 0, locked: true },
            { instanceId: 802, masterId: 2, stars: 10, ace: 0, locked: true },
            null,
          ],
        });
        return [
          {
            kind: 'gear-swap',
            description: 'Round 2 upgrade',
            candidate: {
              ...candidate,
              id: 'hc-seed#r1#r2',
              ships: [tweaked2, candidate.ships[1]!],
            },
          },
        ];
      }
      return [];
    };

    const result = await runTwoStageTournament({
      mapId: '2-4',
      initialCandidates: [base],
      buildSortieConfig: (candidate, runs) => ({
        runs,
        fleetF: {
          formation: 1,
          ships: candidate.ships.map((s) => ({
            masterId: s.masterShip.id,
            level: s.ownedShip.level,
            equips: [],
          })),
        },
        nodes: [{ label: candidate.id, fleetE: { formation: 1, ships: [{ masterId: 1501 }] } }],
      }),
      simRunner,
      generateCustomMutations,
      budget: {
        stage1Candidates: 2,
        stage1Runs: 20,
        stage2TopN: 1,
        stage2Runs: 40,
        maxLocalSwaps: 8,
      },
    });

    expect(result.bestSRank?.candidate.id).toBe('hc-seed#r1#r2');
    expect(result.bestSRank?.simulation.bossSRankRate).toBe(0.96);
  });

  it('expands Stage 1 beyond base curated archetypes via tactical diversity variants', async () => {
    const { createMasterCatalog } = await import('../../data/masterData');
    const { createEnemyCompsCatalog } = await import('../../data/enemyComps');
    const { createDemoArsenal } = await import('../../ui/demoArsenal');
    const { optimizeFleetForMap } = await import('./index');

    const fsModuleId = 'node:fs/promises';
    const fs = (await import(/* @vite-ignore */ fsModuleId)) as {
      readFile: (path: URL, encoding: 'utf8') => Promise<string>;
    };
    const [shipsRaw, equipRaw, enemyRaw] = await Promise.all([
      fs.readFile(new URL('../../../public/vendor/master-ships.json', import.meta.url), 'utf8'),
      fs.readFile(new URL('../../../public/vendor/master-equipment.json', import.meta.url), 'utf8'),
      fs.readFile(new URL('../../../public/vendor/master-enemy-comps.json', import.meta.url), 'utf8'),
    ]);
    const masterCatalog = createMasterCatalog(JSON.parse(shipsRaw), JSON.parse(equipRaw));
    const enemyCatalog = createEnemyCompsCatalog(JSON.parse(enemyRaw));
    const arsenal = createDemoArsenal();

    const screenedIds: string[] = [];
    const result = await optimizeFleetForMap({
      mapId: '4-5',
      arsenal,
      masterCatalog,
      enemyCatalog,
      simRunner: async (cfg) => {
        screenedIds.push(cfg.nodes.map((n) => n.label).join('>'));
        return makeSimSummary({
          runs: cfg.runs,
          bossSRankRate: 0.75,
          bossClearRate: 0.85,
          avgFuel: 180,
          avgAmmo: 200,
          avgBauxite: 40,
          avgBuckets: 1.0,
        });
      },
      budget: {
        stage1Candidates: 16,
        stage1Runs: 10,
        stage2TopN: 2,
        stage2Runs: 20,
        maxLocalSwaps: 0,
      },
    });

    expect(result.candidatesEvaluated).toBeGreaterThan(8);
    expect(screenedIds.length).toBe(result.candidatesEvaluated + 2);
  });
});

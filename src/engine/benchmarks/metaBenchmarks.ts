import type { MapEnemyCompsCatalog } from '../../data/enemyComps';
import type { MasterDataCatalog } from '../../data/masterData';
import type { MapId, PlayerArsenal, SimulationSummary } from '../../types/domain';
import {
  assertNoDuplicateSortieAssets,
  getBaseShipRootId,
  hasDuplicateEquipment,
  optimizeFleetForMap,
  validateEquipmentSetupRules,
} from '../optimizer';
import type {
  FleetCandidatePlan,
  OptimizerBudget,
  SimRunner,
  VerifiedFleetCandidate,
} from '../optimizer/types';

export const META_BENCHMARK_MAPS: readonly MapId[] = [
  '1-5',
  '2-5',
  '3-2',
  '3-5',
  '4-4',
  '4-5',
  '6-5',
  '7-1',
];

export interface BenchmarkCheck {
  readonly name: string;
  readonly passed: boolean;
  readonly detail: string;
}

export interface MapBenchmarkResult {
  readonly mapId: MapId;
  readonly passed: boolean;
  readonly checks: readonly BenchmarkCheck[];
  readonly bestSRankRate: number | null;
  readonly bestClearRate: number | null;
  readonly bossReachRate: number | null;
  readonly candidatesEvaluated: number;
  readonly durationMs: number;
}

export interface RunMetaBenchmarksParams {
  readonly arsenal: PlayerArsenal;
  readonly catalog: MasterDataCatalog;
  readonly enemyComps: MapEnemyCompsCatalog;
  readonly simRunner: SimRunner;
  readonly maps?: readonly MapId[];
  readonly budget?: OptimizerBudget;
  readonly now?: () => number;
}

const CARRIER_TYPES = new Set<string>(['CV', 'CVB', 'CVL']);
const RATE_EPSILON = 1e-6;

function isUnitIntervalFinite(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

function isNonNegativeFinite(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

export function evaluateCandidateCompliance(
  candidate: FleetCandidatePlan,
  catalog: MasterDataCatalog,
): BenchmarkCheck[] {
  const bossReach = candidate.routing.bossReachProbability;
  const routeReachesBoss = Number.isFinite(bossReach) && bossReach > 0;

  const hasCarrier = candidate.ships.some((s) =>
    CARRIER_TYPES.has(s.masterShip.type.toUpperCase()),
  );
  const targetAir = candidate.targetAirPower;
  const actualAir = candidate.totalFighterPower;
  const relaxedFloor = Math.floor(targetAir * 0.45);
  const airRatio = targetAir > 0 ? actualAir / targetAir : 1;
  const airPowerOk =
    targetAir === 0 ||
    actualAir >= targetAir ||
    (!hasCarrier && actualAir >= 0) ||
    actualAir >= relaxedFloor;

  const airDetail =
    targetAir === 0
      ? `fighterPower=${actualAir} (target=0)`
      : `fighterPower=${actualAir}/${targetAir} (ratio=${airRatio.toFixed(3)}, minRelaxed=${relaxedFloor}, hasCarrier=${hasCarrier})`;

  const cnFactors: readonly (1 | 2 | 3 | 4)[] = [1, 2, 3, 4];
  const losEntries = cnFactors.map((cn) => candidate.losByCn[cn]);
  const losAllFinite = losEntries.every((v) => Number.isFinite(v));
  const losValid = losAllFinite && routeReachesBoss;
  const losDetail = `cn=[${losEntries.map((v) => (Number.isFinite(v) ? v.toFixed(1) : String(v))).join(', ')}], bossReach=${bossReach.toFixed(3)}`;

  let noDuplicateEquip = !hasDuplicateEquipment(candidate);
  let duplicateDetail = noDuplicateEquip
    ? 'No duplicate equipment instanceIds'
    : 'Duplicate equipment instanceId detected';
  if (noDuplicateEquip && (candidate.lbasPlan || candidate.supportPlans)) {
    try {
      assertNoDuplicateSortieAssets(
        {
          ships: candidate.ships,
          lbasPlan: candidate.lbasPlan,
          supportPlans: candidate.supportPlans,
        },
        catalog,
      );
      duplicateDetail = 'No duplicate ships, base roots, or equipment across main + LBAS + support';
    } catch (err) {
      noDuplicateEquip = false;
      duplicateDetail = err instanceof Error ? err.message : 'Duplicate sortie asset detected';
    }
  }

  const rootIds = candidate.ships.map((s) =>
    getBaseShipRootId(s.masterShip.id, catalog),
  );
  const uniqueRootIds = new Set(rootIds);
  const allBaseShipsUnique = uniqueRootIds.size === rootIds.length;

  const fleetSize = candidate.ships.length;
  const fleetSizeValid = fleetSize >= 1 && fleetSize <= 7;

  const setupViolations = validateEquipmentSetupRules(candidate, catalog);
  const setupRulesValid = setupViolations.length === 0;

  return [
    {
      name: 'route-reaches-boss',
      passed: routeReachesBoss,
      detail: `bossReachProbability=${bossReach.toFixed(3)}`,
    },
    {
      name: 'air-power-compliance',
      passed: airPowerOk,
      detail: airDetail,
    },
    {
      name: 'los-values-valid',
      passed: losValid,
      detail: losDetail,
    },
    {
      name: 'unique-equipment',
      passed: noDuplicateEquip,
      detail: duplicateDetail,
    },
    {
      name: 'unique-base-ships',
      passed: allBaseShipsUnique,
      detail: allBaseShipsUnique
        ? `${uniqueRootIds.size}/${fleetSize} distinct base ship roots`
        : `Duplicate base ship roots (${uniqueRootIds.size}/${fleetSize} unique)`,
    },
    {
      name: 'fleet-size-valid',
      passed: fleetSizeValid,
      detail: `ships=${fleetSize} (expected 1..7)`,
    },
    {
      name: 'equipment-setup-rules',
      passed: setupRulesValid,
      detail: setupRulesValid
        ? 'All KanColle Equipment Setup rules satisfied'
        : setupViolations.join('; '),
    },
  ];
}

export function evaluateSimulationViability(
  sim: SimulationSummary,
): BenchmarkCheck[] {
  const runsPositive = Number.isFinite(sim.runs) && sim.runs > 0;

  const ratesInBounds =
    isUnitIntervalFinite(sim.bossReachRate) &&
    isUnitIntervalFinite(sim.bossClearRate) &&
    isUnitIntervalFinite(sim.bossSRankRate) &&
    isUnitIntervalFinite(sim.retreatRate);

  const rateMonotonicity =
    sim.bossSRankRate <= sim.bossClearRate + RATE_EPSILON &&
    sim.bossClearRate <= sim.bossReachRate + RATE_EPSILON;

  const resourcesNonNegative =
    isNonNegativeFinite(sim.avgFuel) &&
    isNonNegativeFinite(sim.avgAmmo) &&
    isNonNegativeFinite(sim.avgBauxite) &&
    isNonNegativeFinite(sim.avgBuckets);

  return [
    {
      name: 'runs-positive',
      passed: runsPositive,
      detail: `runs=${sim.runs}`,
    },
    {
      name: 'rates-in-bounds',
      passed: ratesInBounds,
      detail: `reach=${sim.bossReachRate.toFixed(3)}, clear=${sim.bossClearRate.toFixed(3)}, sRank=${sim.bossSRankRate.toFixed(3)}, retreat=${sim.retreatRate.toFixed(3)}`,
    },
    {
      name: 'rate-monotonicity',
      passed: rateMonotonicity,
      detail: `sRank(${sim.bossSRankRate.toFixed(3)}) <= clear(${sim.bossClearRate.toFixed(3)}) <= reach(${sim.bossReachRate.toFixed(3)})`,
    },
    {
      name: 'resources-non-negative',
      passed: resourcesNonNegative,
      detail: `fuel=${sim.avgFuel.toFixed(1)}, ammo=${sim.avgAmmo.toFixed(1)}, bauxite=${sim.avgBauxite.toFixed(1)}, buckets=${sim.avgBuckets.toFixed(2)}`,
    },
  ];
}

function collectChecksForVerifiedPool(
  primary: VerifiedFleetCandidate,
  pool: readonly VerifiedFleetCandidate[],
  catalog: MasterDataCatalog,
): BenchmarkCheck[] {
  const primaryChecks = [
    ...evaluateCandidateCompliance(primary.candidate, catalog),
    ...evaluateSimulationViability(primary.simulation),
  ];

  const others = pool.filter((entry) => entry.candidate.id !== primary.candidate.id);
  if (others.length === 0) {
    return primaryChecks;
  }

  const failuresByName = new Map<string, string[]>();
  for (const entry of others) {
    const entryChecks = [
      ...evaluateCandidateCompliance(entry.candidate, catalog),
      ...evaluateSimulationViability(entry.simulation),
    ];
    for (const check of entryChecks) {
      if (!check.passed) {
        const list = failuresByName.get(check.name) ?? [];
        list.push(`${entry.candidate.archetypeId}: ${check.detail}`);
        failuresByName.set(check.name, list);
      }
    }
  }

  return primaryChecks.map((check) => {
    const otherFailures = failuresByName.get(check.name);
    if (!otherFailures || otherFailures.length === 0) {
      return check;
    }
    return {
      name: check.name,
      passed: false,
      detail: check.passed
        ? `Primary passed (${check.detail}); other verified candidate(s) failed: ${otherFailures.join('; ')}`
        : `${check.detail}; also failed in: ${otherFailures.join('; ')}`,
    };
  });
}

export async function runMetaBenchmarks(
  params: RunMetaBenchmarksParams,
): Promise<MapBenchmarkResult[]> {
  const maps = params.maps ?? META_BENCHMARK_MAPS;
  const now = params.now ?? (() => Date.now());
  const results: MapBenchmarkResult[] = [];

  for (const mapId of maps) {
    const startMs = now();
    const optimization = await optimizeFleetForMap({
      mapId,
      arsenal: params.arsenal,
      masterCatalog: params.catalog,
      enemyCatalog: params.enemyComps,
      simRunner: params.simRunner,
      budget: params.budget,
    });
    const durationMs = Math.max(0, now() - startMs);

    const primary = optimization.bestSRank ?? optimization.bestClear ?? optimization.mostEfficient;
    if (!primary) {
      results.push({
        mapId,
        passed: false,
        checks: [
          {
            name: 'has-verified-candidate',
            passed: false,
            detail: `No verified candidates generated for ${mapId}`,
          },
        ],
        bestSRankRate: null,
        bestClearRate: null,
        bossReachRate: null,
        candidatesEvaluated: optimization.candidatesEvaluated,
        durationMs,
      });
      continue;
    }

    const checks = collectChecksForVerifiedPool(
      primary,
      optimization.allVerified,
      params.catalog,
    );
    const passed = checks.every((c) => c.passed);

    results.push({
      mapId,
      passed,
      checks,
      bestSRankRate: optimization.bestSRank?.simulation.bossSRankRate ?? null,
      bestClearRate: optimization.bestClear?.simulation.bossClearRate ?? null,
      bossReachRate: primary.simulation.bossReachRate,
      candidatesEvaluated: optimization.candidatesEvaluated,
      durationMs,
    });
  }

  return results;
}

function formatRate(rate: number | null): string {
  if (rate === null || !Number.isFinite(rate)) return 'N/A';
  return `${(rate * 100).toFixed(1)}%`;
}

export function summarizeBenchmarks(results: readonly MapBenchmarkResult[]): {
  passed: number;
  failed: number;
  table: string;
} {
  let passed = 0;
  let failed = 0;
  for (const r of results) {
    if (r.passed) passed += 1;
    else failed += 1;
  }

  const header =
    '| Map | Status | Best S-Rank | Best Clear | Boss Reach | Candidates | Duration (ms) | Failed Checks |';
  const separator =
    '| --- | --- | --- | --- | --- | --- | --- | --- |';
  const rows = results.map((r) => {
    const status = r.passed ? 'PASS' : 'FAIL';
    const failedNames = r.checks
      .filter((c) => !c.passed)
      .map((c) => c.name)
      .join(', ');
    return `| ${r.mapId} | ${status} | ${formatRate(r.bestSRankRate)} | ${formatRate(r.bestClearRate)} | ${formatRate(r.bossReachRate)} | ${r.candidatesEvaluated} | ${Math.round(r.durationMs)} | ${failedNames || 'none'} |`;
  });

  return {
    passed,
    failed,
    table: [header, separator, ...rows].join('\n'),
  };
}

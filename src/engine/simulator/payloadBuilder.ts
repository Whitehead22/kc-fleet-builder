import type { SimulationSummary } from '../../types/domain';
import type {
  SimCombineType,
  SimEquipInput,
  SimFleetInput,
  SimFormation,
  SimLBASInput,
  SimNodeInput,
  SimShipInput,
  SimShipStatsOverride,
  SimSortieConfig,
} from './types';

export interface KancolleReplayEquip {
  masterId: number;
  improve?: number;
  proficiency?: number;
}

export interface KancolleReplayShip {
  masterId: number;
  LVL?: number;
  morale?: number;
  HPInit?: number;
  fuelInit?: number;
  ammoInit?: number;
  equips?: KancolleReplayEquip[];
  stats?: SimShipStatsOverride;
  includesEquipStats?: boolean;
  retreatOnChuuha?: boolean;
  noRetreatOnTaiha?: boolean;
  neverFCF?: boolean;
  bucketPercent?: number;
  bucketTime?: number;
  bucketNoCount?: boolean;
}

export interface KancolleReplayFleet {
  ships: KancolleReplayShip[];
  shipsC?: KancolleReplayShip[];
  formation: SimFormation;
  combineType?: SimCombineType;
}

export interface KancolleReplayNode {
  fleetE?: KancolleReplayFleet;
  fleetEComps?: Array<{ fleet: KancolleReplayFleet; weight: number }>;
  formationOverride?: SimFormation;
  doNB?: boolean;
  doNBCond?: 'A' | 'B' | 'flagsunk';
  NBOnly?: boolean;
  airOnly?: boolean;
  airRaid?: boolean;
  noAmmo?: boolean;
  lbas?: number[];
  offrouteRate?: number;
  addCostFuel?: number;
  addCostAmmo?: number;
  addCostMax?: number;
  useNormalSupport?: boolean;
  useSmoke?: boolean;
  useBalloon?: boolean;
  useAtoll?: boolean;
  useAnchorageRepair?: boolean;
  forceEngagement?: 1 | 2 | 3 | 4;
}

export interface KancolleReplayLBAS {
  equips: KancolleReplayEquip[];
  slots?: number[];
}

export interface KancolleReplayDataInput {
  numSims: number;
  numSimThread: number;
  fleetF: KancolleReplayFleet;
  nodes: KancolleReplayNode[];
  fleetSupportN?: KancolleReplayFleet;
  fleetSupportB?: KancolleReplayFleet;
  fleetFriend?: KancolleReplayFleet;
  lbas?: Array<KancolleReplayLBAS | null>;
  continueOnTaiha?: boolean;
  carryOverHP?: boolean;
  carryOverMorale?: boolean;
  bucketHPPercent?: number;
  bucketTime?: number;
  bucketTimeIgnore?: number;
  allowAnyFormation?: boolean;
  includeTimeStats: boolean;
  mechanics?: Record<string, boolean | number>;
  consts?: Record<string, unknown>;
}

export interface KancolleReplayWorkerPayload {
  dataInput: KancolleReplayDataInput;
  dataReplay: null;
  numSim: number;
}

function mapEquip(equip: SimEquipInput): KancolleReplayEquip {
  const mapped: KancolleReplayEquip = {
    masterId: equip.masterId,
  };
  if (equip.improve !== undefined) mapped.improve = equip.improve;
  if (equip.proficiency !== undefined) mapped.proficiency = equip.proficiency;
  return mapped;
}

function mapShip(ship: SimShipInput, ensureEquipsArray: boolean): KancolleReplayShip {
  const mapped: KancolleReplayShip = {
    masterId: ship.masterId,
  };

  if (ship.level !== undefined) mapped.LVL = ship.level;
  if (ship.morale !== undefined) mapped.morale = ship.morale;
  if (ship.hpInit !== undefined) mapped.HPInit = ship.hpInit;
  if (ship.fuelInit !== undefined) mapped.fuelInit = ship.fuelInit;
  if (ship.ammoInit !== undefined) mapped.ammoInit = ship.ammoInit;

  if (ship.equips !== undefined) {
    mapped.equips = ship.equips.map(mapEquip);
  } else if (ensureEquipsArray) {
    // sim-interface.js checks `ship.equips.find(...)` on player fleet ships during _load()
    mapped.equips = [];
  }

  if (ship.stats !== undefined) mapped.stats = { ...ship.stats };
  if (ship.includesEquipStats !== undefined) mapped.includesEquipStats = ship.includesEquipStats;
  if (ship.retreatOnChuuha !== undefined) mapped.retreatOnChuuha = ship.retreatOnChuuha;
  if (ship.noRetreatOnTaiha !== undefined) mapped.noRetreatOnTaiha = ship.noRetreatOnTaiha;
  if (ship.neverFCF !== undefined) mapped.neverFCF = ship.neverFCF;
  if (ship.bucketPercent !== undefined) mapped.bucketPercent = ship.bucketPercent;
  if (ship.bucketTime !== undefined) mapped.bucketTime = ship.bucketTime;
  if (ship.bucketNoCount !== undefined) mapped.bucketNoCount = ship.bucketNoCount;

  return mapped;
}

function mapFleet(fleet: SimFleetInput, ensureEquipsArray: boolean): KancolleReplayFleet {
  const hasEscort = Array.isArray(fleet.shipsC) && fleet.shipsC.length > 0;
  const defaultFormation: SimFormation = hasEscort ? 14 : 1;

  const mapped: KancolleReplayFleet = {
    ships: fleet.ships.map((ship) => mapShip(ship, ensureEquipsArray)),
    formation: fleet.formation ?? defaultFormation,
  };

  if (hasEscort && fleet.shipsC) {
    mapped.shipsC = fleet.shipsC.map((ship) => mapShip(ship, ensureEquipsArray));
    mapped.combineType = fleet.combineType ?? 1;
  } else if (fleet.combineType !== undefined) {
    mapped.combineType = fleet.combineType;
  }

  return mapped;
}

function mapNode(node: SimNodeInput, index: number): KancolleReplayNode {
  const hasWeighted = Array.isArray(node.fleetEComps) && node.fleetEComps.length > 0;
  if (!hasWeighted && (!node.fleetE || node.fleetE.ships.length === 0)) {
    throw new Error(`Node ${index + 1} must define either fleetE or fleetEComps with at least one ship.`);
  }

  const mapped: KancolleReplayNode = {};

  if (hasWeighted && node.fleetEComps) {
    mapped.fleetEComps = node.fleetEComps.map((comp) => ({
      fleet: mapFleet(comp.fleet, false),
      weight: comp.weight,
    }));
  } else if (node.fleetE) {
    mapped.fleetE = mapFleet(node.fleetE, false);
  }

  if (node.formationOverride !== undefined) mapped.formationOverride = node.formationOverride;
  if (node.doNB !== undefined) mapped.doNB = node.doNB;
  if (node.doNBCond !== undefined) mapped.doNBCond = node.doNBCond;
  if (node.nbOnly !== undefined) mapped.NBOnly = node.nbOnly;
  if (node.airOnly !== undefined) mapped.airOnly = node.airOnly;
  if (node.airRaid !== undefined) mapped.airRaid = node.airRaid;
  if (node.noAmmo !== undefined) mapped.noAmmo = node.noAmmo;
  if (node.lbas !== undefined) mapped.lbas = [...node.lbas];
  if (node.offrouteRate !== undefined) mapped.offrouteRate = node.offrouteRate;
  if (node.addCostFuel !== undefined) mapped.addCostFuel = node.addCostFuel;
  if (node.addCostAmmo !== undefined) mapped.addCostAmmo = node.addCostAmmo;
  if (node.addCostMax !== undefined) mapped.addCostMax = node.addCostMax;
  if (node.useNormalSupport !== undefined) mapped.useNormalSupport = node.useNormalSupport;
  if (node.useSmoke !== undefined) mapped.useSmoke = node.useSmoke;
  if (node.useBalloon !== undefined) mapped.useBalloon = node.useBalloon;
  if (node.useAtoll !== undefined) mapped.useAtoll = node.useAtoll;
  if (node.useAnchorageRepair !== undefined) mapped.useAnchorageRepair = node.useAnchorageRepair;
  if (node.forceEngagement !== undefined) mapped.forceEngagement = node.forceEngagement;

  return mapped;
}

function mapLBAS(base: SimLBASInput | null): KancolleReplayLBAS | null {
  if (!base) return null;
  const mapped: KancolleReplayLBAS = {
    equips: base.equips.map(mapEquip),
  };
  if (base.slots !== undefined) {
    mapped.slots = [...base.slots];
  }
  return mapped;
}

/**
 * Converts a typed `SimSortieConfig` into the exact `dataInput` / `dataReplay`
 * payload expected by `kancolle-replay`'s `SIM.runStatsWorker` and `SIM.runStats`.
 */
export function buildKancolleReplayInput(config: SimSortieConfig): KancolleReplayWorkerPayload {
  const numSim = Math.floor(config.runs);
  if (!Number.isFinite(numSim) || numSim < 1) {
    throw new Error('Simulation runs must be a positive integer.');
  }
  if (!config.fleetF || config.fleetF.ships.length === 0) {
    throw new Error('Player fleet (fleetF) must contain at least one ship.');
  }
  if (!config.nodes || config.nodes.length === 0) {
    throw new Error('Sortie config must contain at least one battle node.');
  }

  const dataInput: KancolleReplayDataInput = {
    numSims: numSim,
    numSimThread: 1,
    fleetF: mapFleet(config.fleetF, true),
    nodes: config.nodes.map((node, index) => mapNode(node, index)),
    includeTimeStats: config.includeTimeStats ?? false,
  };

  if (config.fleetSupportN && config.fleetSupportN.ships.length > 0) {
    dataInput.fleetSupportN = mapFleet(config.fleetSupportN, true);
  }
  if (config.fleetSupportB && config.fleetSupportB.ships.length > 0) {
    dataInput.fleetSupportB = mapFleet(config.fleetSupportB, true);
  }
  if (config.fleetFriend && config.fleetFriend.ships.length > 0) {
    dataInput.fleetFriend = mapFleet(config.fleetFriend, true);
  }
  if (config.lbas && config.lbas.length > 0) {
    dataInput.lbas = config.lbas.map(mapLBAS);
  }

  if (config.continueOnTaiha !== undefined) dataInput.continueOnTaiha = config.continueOnTaiha;
  if (config.carryOverHP !== undefined) dataInput.carryOverHP = config.carryOverHP;
  if (config.carryOverMorale !== undefined) dataInput.carryOverMorale = config.carryOverMorale;
  if (config.bucketHPPercent !== undefined) dataInput.bucketHPPercent = config.bucketHPPercent;
  if (config.bucketTime !== undefined) dataInput.bucketTime = config.bucketTime;
  if (config.bucketTimeIgnore !== undefined) dataInput.bucketTimeIgnore = config.bucketTimeIgnore;
  if (config.allowAnyFormation !== undefined) dataInput.allowAnyFormation = config.allowAnyFormation;
  if (config.mechanics !== undefined) dataInput.mechanics = { ...config.mechanics };
  if (config.consts !== undefined) dataInput.consts = { ...config.consts };

  return {
    dataInput,
    dataReplay: null,
    numSim,
  };
}

interface RawNodeResult {
  num?: unknown;
  flagsunk?: unknown;
  ranks?: {
    S?: unknown;
    A?: unknown;
    B?: unknown;
  };
}

interface RawKancolleReplayStats {
  totalnum?: unknown;
  totalFuelS?: unknown;
  totalAmmoS?: unknown;
  totalBauxS?: unknown;
  totalFuelR?: unknown;
  totalBuckets?: unknown;
  nodes?: unknown;
}

function asNonNegativeNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function emptySummary(): SimulationSummary {
  return {
    runs: 0,
    bossReachRate: 0,
    bossClearRate: 0,
    bossSRankRate: 0,
    retreatRate: 0,
    avgFuel: 0,
    avgAmmo: 0,
    avgBauxite: 0,
    avgBuckets: 0,
  };
}

/**
 * Converts raw `kancolle-replay` `_results` into a normalized `SimulationSummary`.
 */
export function parseKancolleReplayStats(rawResults: unknown, runs: number): SimulationSummary {
  if (!rawResults || typeof rawResults !== 'object') {
    return emptySummary();
  }

  const raw = rawResults as RawKancolleReplayStats;
  const reportedRuns = asNonNegativeNumber(raw.totalnum);
  const totalRuns = reportedRuns > 0 ? reportedRuns : asNonNegativeNumber(runs);

  if (totalRuns <= 0) {
    return emptySummary();
  }

  const rawNodes = Array.isArray(raw.nodes) ? (raw.nodes as RawNodeResult[]) : [];
  const bossNode = rawNodes.length > 0 ? rawNodes[rawNodes.length - 1] : undefined;

  const bossReached = bossNode ? asNonNegativeNumber(bossNode.num) : 0;
  const bossSRanks = bossNode?.ranks ? asNonNegativeNumber(bossNode.ranks.S) : 0;
  const bossFlagSunk =
    bossNode && typeof bossNode.flagsunk === 'number'
      ? asNonNegativeNumber(bossNode.flagsunk)
      : bossNode?.ranks
        ? asNonNegativeNumber(bossNode.ranks.S) +
          asNonNegativeNumber(bossNode.ranks.A) +
          asNonNegativeNumber(bossNode.ranks.B)
        : 0;

  const bossReachRate = bossNode ? clamp01(bossReached / totalRuns) : 0;
  const bossClearRate = bossNode ? clamp01(bossFlagSunk / totalRuns) : 0;
  const bossSRankRate = bossNode ? clamp01(bossSRanks / totalRuns) : 0;
  const retreatRate = bossNode ? clamp01((totalRuns - bossReached) / totalRuns) : 0;

  const totalFuel = asNonNegativeNumber(raw.totalFuelS) + asNonNegativeNumber(raw.totalFuelR);
  const totalAmmo = asNonNegativeNumber(raw.totalAmmoS);
  const totalBauxite = asNonNegativeNumber(raw.totalBauxS);
  const totalBuckets = asNonNegativeNumber(raw.totalBuckets);

  return {
    runs: totalRuns,
    bossReachRate,
    bossClearRate,
    bossSRankRate,
    retreatRate,
    avgFuel: totalFuel / totalRuns,
    avgAmmo: totalAmmo / totalRuns,
    avgBauxite: totalBauxite / totalRuns,
    avgBuckets: totalBuckets / totalRuns,
  };
}

/**
 * Merges multiple `SimulationSummary` shards from parallel workers into a single
 * combined summary weighted accurately by each shard's `runs`.
 */
export function mergeSimulationSummaries(parts: SimulationSummary[]): SimulationSummary {
  const validParts = parts.filter((part) => Number.isFinite(part.runs) && part.runs > 0);
  if (validParts.length === 0) {
    return emptySummary();
  }

  let totalRuns = 0;
  let weightedBossReach = 0;
  let weightedBossClear = 0;
  let weightedBossSRank = 0;
  let weightedRetreat = 0;
  let weightedFuel = 0;
  let weightedAmmo = 0;
  let weightedBauxite = 0;
  let weightedBuckets = 0;

  for (const part of validParts) {
    totalRuns += part.runs;
    weightedBossReach += part.bossReachRate * part.runs;
    weightedBossClear += part.bossClearRate * part.runs;
    weightedBossSRank += part.bossSRankRate * part.runs;
    weightedRetreat += part.retreatRate * part.runs;
    weightedFuel += part.avgFuel * part.runs;
    weightedAmmo += part.avgAmmo * part.runs;
    weightedBauxite += part.avgBauxite * part.runs;
    weightedBuckets += part.avgBuckets * part.runs;
  }

  return {
    runs: totalRuns,
    bossReachRate: clamp01(weightedBossReach / totalRuns),
    bossClearRate: clamp01(weightedBossClear / totalRuns),
    bossSRankRate: clamp01(weightedBossSRank / totalRuns),
    retreatRate: clamp01(weightedRetreat / totalRuns),
    avgFuel: weightedFuel / totalRuns,
    avgAmmo: weightedAmmo / totalRuns,
    avgBauxite: weightedBauxite / totalRuns,
    avgBuckets: weightedBuckets / totalRuns,
  };
}

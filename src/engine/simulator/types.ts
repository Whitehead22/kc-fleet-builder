import type { SimulationSummary } from '../../types/domain';

/**
 * KanColle fleet formation IDs used by kancolle-replay:
 * Single fleet: 1=Line Ahead, 2=Double Line, 3=Diamond, 4=Echelon, 5=Line Abreast, 6=Vanguard
 * Combined fleet: 11=Cruising 1 (ASW), 12=Cruising 2 (Forward), 13=Cruising 3 (Ring), 14=Cruising 4 (Battle)
 */
export type SimFormation = 1 | 2 | 3 | 4 | 5 | 6 | 11 | 12 | 13 | 14;

/**
 * Combined fleet type:
 * 1 = Carrier Task Force (CTF)
 * 2 = Surface Task Force (STF)
 * 3 = Transport Escort Force (TCF)
 */
export type SimCombineType = 1 | 2 | 3;

export interface SimEquipInput {
  /** Master slotitem ID (api_slotitem_id) */
  masterId: number;
  /** Akashi improvement level (0-10) */
  improve?: number;
  /** Aircraft proficiency rank (0-7) */
  proficiency?: number;
}

export interface SimShipStatsOverride {
  HP?: number;
  FP?: number;
  TP?: number;
  AA?: number;
  AR?: number;
  LUK?: number;
  EV?: number;
  ASW?: number;
  LOS?: number;
  RNG?: number;
  SPD?: number;
  TACC?: number | null;
  SLOTS?: number[];
  type?: string | number;
}

export interface SimShipInput {
  /** Master ship ID (api_ship_id) */
  masterId: number;
  /** Ship level (defaults to 99 for player ships, 1 for abyssals in kancolle-replay) */
  level?: number;
  /** Starting morale (0-100, default 49) */
  morale?: number;
  /** Starting HP if damaged before sortie */
  hpInit?: number;
  /** Initial fuel ratio (0-1) */
  fuelInit?: number;
  /** Initial ammo ratio (0-1) */
  ammoInit?: number;
  /**
   * Equipped items.
   * For player ships, defaults to an empty array if omitted.
   * For enemy ships, omitting `equips` lets kancolle-replay load default abyssal `SHIPDATA[id].EQUIPS`.
   */
  equips?: SimEquipInput[];
  /** Optional explicit stat overrides (e.g. HP/ASW/Luck modernization) */
  stats?: SimShipStatsOverride;
  /** Set true if `stats` already includes equipment bonuses */
  includesEquipStats?: boolean;
  /** Retreat if this ship reaches chuuha (<= 50% HP) */
  retreatOnChuuha?: boolean;
  /** Ignore taiha retreat for this ship */
  noRetreatOnTaiha?: boolean;
  /** Prevent FCF retreat for this ship */
  neverFCF?: boolean;
  /** Per-ship bucket HP threshold (0-1) */
  bucketPercent?: number;
  /** Per-ship bucket repair time threshold (seconds) */
  bucketTime?: number;
  /** Exclude this ship from bucket usage counts */
  bucketNoCount?: boolean;
}

export interface SimFleetInput {
  /** Main fleet ships (1-6, or 1-7 for Striking Force) */
  ships: SimShipInput[];
  /** Optional escort fleet ships for combined fleets */
  shipsC?: SimShipInput[];
  /** Default fleet formation */
  formation?: SimFormation;
  /** Combined fleet type (required when `shipsC` is provided) */
  combineType?: SimCombineType;
}

export interface SimEnemyCompWeighted {
  fleet: SimFleetInput;
  weight: number;
}

export interface SimNodeInput {
  /** Optional human-readable node label (e.g. 'A', 'C', 'Boss') */
  label?: string;
  /** Single fixed enemy fleet composition */
  fleetE?: SimFleetInput;
  /** Weighted enemy fleet compositions (takes precedence over `fleetE`) */
  fleetEComps?: SimEnemyCompWeighted[];
  /** Player formation override for this node */
  formationOverride?: SimFormation;
  /** Enter night battle after day battle */
  doNB?: boolean;
  /** Conditional night battle trigger */
  doNBCond?: 'A' | 'B' | 'flagsunk';
  /** Night-battle-only node */
  nbOnly?: boolean;
  /** Air battle node (aerial exchange only) */
  airOnly?: boolean;
  /** Enemy air raid node */
  airRaid?: boolean;
  /** Sub-only / zero ammo consumption node */
  noAmmo?: boolean;
  /** 1-indexed LBAS squadron numbers sent to this node (e.g. [1, 1, 2, 2]) */
  lbas?: number[];
  /** Probability [0, 1] of routing off-course before this node */
  offrouteRate?: number;
  /** Extra fuel cost ratio (e.g. maelstrom) */
  addCostFuel?: number;
  /** Extra ammo cost ratio (e.g. maelstrom) */
  addCostAmmo?: number;
  /** Maximum extra resource loss from maelstrom */
  addCostMax?: number;
  /** Use node support instead of boss support on final node */
  useNormalSupport?: boolean;
  /** Activate smokescreen on this node */
  useSmoke?: boolean;
  /** Enable barrage balloon mechanics on this node */
  useBalloon?: boolean;
  /** Enable atoll mechanics on this node */
  useAtoll?: boolean;
  /** Perform Akashi/Asahi anchorage repair before this node */
  useAnchorageRepair?: boolean;
  /** Force engagement form (1=Parallel, 2=Head-On, 3=Green T, 4=Red T) */
  forceEngagement?: 1 | 2 | 3 | 4;
}

export interface SimLBASInput {
  equips: SimEquipInput[];
  slots?: number[];
}

export interface SimSortieConfig {
  /** Number of Monte Carlo sortie runs */
  runs: number;
  /** Player fleet */
  fleetF: SimFleetInput;
  /** Ordered sequence of battle nodes (final node is treated as the boss node) */
  nodes: SimNodeInput[];
  /** Optional pre-boss node support expedition fleet */
  fleetSupportN?: SimFleetInput;
  /** Optional boss support expedition fleet */
  fleetSupportB?: SimFleetInput;
  /** Optional friend fleet */
  fleetFriend?: SimFleetInput;
  /** Optional Land-Based Air Squadrons */
  lbas?: (SimLBASInput | null)[];
  /** If true, do not retreat on taiha */
  continueOnTaiha?: boolean;
  /** Carry over HP between runs */
  carryOverHP?: boolean;
  /** Carry over morale between runs */
  carryOverMorale?: boolean;
  /** Bucket HP threshold percentage (0-100) */
  bucketHPPercent?: number;
  /** Bucket repair time threshold (hours) */
  bucketTime?: number;
  /** Ignore repairs shorter than this many seconds when counting buckets */
  bucketTimeIgnore?: number;
  /** Allow any formation regardless of surviving ship count */
  allowAnyFormation?: boolean;
  /** Record animation time statistics */
  includeTimeStats?: boolean;
  /** Optional overrides for kancolle-replay MECHANICS flags */
  mechanics?: Record<string, boolean | number>;
  /** Optional overrides for kancolle-replay SIMCONSTS */
  consts?: Record<string, unknown>;
}

export interface SimWorkerProgress {
  completedRuns: number;
  totalRuns: number;
  fraction: number;
}

export interface SimWorkerHandle {
  promise: Promise<SimulationSummary>;
  cancel: () => void;
}

export interface SimWorkerMessageEvent {
  readonly data: unknown;
}

export interface SimWorkerErrorEvent {
  readonly message?: string;
  readonly filename?: string;
  readonly lineno?: number;
  readonly error?: unknown;
}

/**
 * Minimal Web Worker contract compatible with browser `Worker` instances
 * and deterministic mock workers in unit tests.
 */
export interface SimWorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  onmessage: ((event: SimWorkerMessageEvent) => void) | null;
  onerror: ((event: SimWorkerErrorEvent) => void) | null;
}

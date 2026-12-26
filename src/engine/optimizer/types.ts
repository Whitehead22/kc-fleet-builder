import type { MasterShip } from '../../data/masterData';
import type { MapId, OwnedEquipment, OwnedShip, ShipSpeed, SimulationSummary } from '../../types/domain';
import type { QuestComplianceSummary } from '../quests/presets';
import type { RoutingEvaluation } from '../routing/types';
import type { SimFormation, SimSortieConfig } from '../simulator/types';
import type { LbasPlan, SupportPlans } from './lbasAndSupport';

export type MoraleMode = 'normal' | 'sparkled';

export type EquipmentMode = 'optimize' | 'keep-equipped';

export type ShipRole =
  | 'shelling'
  | 'carrier'
  | 'oasw'
  | 'aaci'
  | 'torpedo'
  | 'night-ci'
  | 'transport'
  | 'speed-boost';

export interface FleetArchetype {
  readonly id: string;
  readonly mapId: MapId;
  readonly label: string;
  /** Ordered ship type slots (e.g. ['CL', 'DD', 'DD', 'DD', 'DD', 'DD']) */
  readonly shipTypes: readonly string[];
  readonly preferredRoles?: readonly ShipRole[];
  readonly requiresFast?: boolean;
  readonly requiresFastPlus?: boolean;
  readonly minDrums?: number;
  readonly minSurfaceRadars?: number;
  readonly losRequirement?: {
    readonly cn: 1 | 2 | 3 | 4;
    readonly minLos: number;
  };
  readonly phase?: number;
  readonly kcnavSharePct?: number;
  readonly metaTags?: readonly string[];
  readonly source: 'curated' | 'dynamic';
}

export interface OptimizerConstraints {
  readonly excludedShipInstanceIds?: readonly number[];
  /**
   * Optional ship instance IDs to include:
   * - When count <= fleet size: all listed ships MUST be placed in the fleet.
   * - When count > fleet size: fleet ships are picked exclusively from this pool.
   */
  readonly includedShipInstanceIds?: readonly number[];
  readonly moraleMode?: MoraleMode;
  readonly equipmentMode?: EquipmentMode;
  readonly phase?: number;
  readonly maxFleetSize?: number;
  readonly questPresetId?: string;
  readonly enableLbas?: boolean;
  readonly enableNodeSupport?: boolean;
  readonly enableBossSupport?: boolean;
}

export interface OptimizerBudget {
  /** Number of heuristic candidates screened in Stage 1 (default 10) */
  readonly stage1Candidates?: number;
  /** Simulation runs per candidate in Stage 1 screening (default 200) */
  readonly stage1Runs?: number;
  /** Top N candidates carried into Stage 2 local refinement + deep verify (default 4) */
  readonly stage2TopN?: number;
  /** Simulation runs per final candidate in Stage 2 verification (default 1500) */
  readonly stage2Runs?: number;
  /** Max local swap mutations attempted per Stage 2 candidate (default 6) */
  readonly maxLocalSwaps?: number;
}

export interface EquippedShipPlan {
  readonly ownedShip: OwnedShip;
  readonly masterShip: MasterShip;
  readonly role: ShipRole;
  /** Main equipment slots (length === masterShip.slotCount) */
  readonly slots: readonly (OwnedEquipment | null)[];
  /** Reinforcement Expansion slot item if ship hasExSlot */
  readonly exSlot: OwnedEquipment | null;
  readonly fighterPower: number;
  readonly displayedAsw: number;
  readonly canOasw: boolean;
  readonly aaciTypes: readonly number[];
  readonly effectiveSpeed: ShipSpeed;
}

export interface FleetCandidatePlan {
  readonly id: string;
  readonly mapId: MapId;
  readonly archetypeId: string;
  readonly archetypeLabel: string;
  readonly ships: readonly EquippedShipPlan[];
  readonly totalFighterPower: number;
  readonly targetAirPower: number;
  readonly losByCn: Record<1 | 2 | 3 | 4, number>;
  readonly fleetSpeed: ShipSpeed;
  readonly routing: RoutingEvaluation;
  /** Per-node formation override (e.g. Vanguard=6 or Line Ahead=1 on pre-boss nodes) */
  readonly nodeFormations: Readonly<Record<string, SimFormation>>;
  readonly notes: readonly string[];
  readonly equipmentMode?: EquipmentMode;
  readonly lbasPlan?: LbasPlan | null;
  readonly supportPlans?: SupportPlans | null;
  readonly questCompliance?: QuestComplianceSummary | null;
}

export type ParetoTag = 'best-s-rank' | 'best-clear' | 'most-efficient';

export interface VerifiedFleetCandidate {
  readonly candidate: FleetCandidatePlan;
  readonly simulation: SimulationSummary;
  readonly stage: 'screened' | 'refined' | 'verified';
  readonly paretoTags: readonly ParetoTag[];
}

export interface ParetoOptimizationResult {
  readonly mapId: MapId;
  readonly bestSRank: VerifiedFleetCandidate | null;
  readonly bestClear: VerifiedFleetCandidate | null;
  readonly mostEfficient: VerifiedFleetCandidate | null;
  readonly paretoFrontier: readonly VerifiedFleetCandidate[];
  readonly allVerified: readonly VerifiedFleetCandidate[];
  readonly candidatesEvaluated: number;
  readonly totalSimRuns: number;
}

export type SimRunner = (config: SimSortieConfig) => Promise<SimulationSummary>;

export interface OptimizerProgress {
  readonly phase:
    | 'generating'
    | 'stage1-screen'
    | 'stage2-refine'
    | 'stage2-verify'
    | 'done';
  readonly completedSteps: number;
  readonly totalSteps: number;
  readonly message: string;
}

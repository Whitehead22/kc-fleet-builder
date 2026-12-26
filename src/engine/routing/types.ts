import type { MapId, ShipSpeed } from '../../types/domain';

export type NodeKind =
  | 'start'
  | 'battle'
  | 'boss'
  | 'air-raid'
  | 'air-battle'
  | 'night'
  | 'sub'
  | 'resource'
  | 'maelstrom'
  | 'empty'
  | 'anchor';

export interface FleetShipRoutingInfo {
  /** Master ship ID */
  masterId: number;
  /** Ship type abbreviation: DD, CL, CLT, CA, CAV, CVL, CV, CVB, FBB, BB, BBV, DE, AV, SS, SSV, LHA, AO, AR, AS, CT */
  shipType: string;
  /** Ship speed (5=Slow, 10=Fast, 15=Fast+, 20=Fastest) */
  speed: ShipSpeed;
  /** Whether ship is flagship (position 0) */
  isFlagship?: boolean;
  /** Count of Drum Canisters (Transport Use) equipped */
  drums?: number;
  /** Count of Daihatsu / Landing Craft equipped */
  daihatsu?: number;
  /** Whether ship carries a Surface/Air Radar */
  hasRadar?: boolean;
  /** Whether ship carries a Surface Radar (LOS >= 5) */
  hasSurfaceRadar?: boolean;
  /** Whether ship carries a Seaplane Bomber or Fighter */
  hasSeaplane?: boolean;
  /** Whether ship is a Submarine Tender / Light Cruiser / etc. special tag */
  isFast?: boolean;
}

export interface FleetRoutingContext {
  ships: FleetShipRoutingInfo[];
  /** Fleet-level e33 LoS values keyed by node factor Cn (1, 2, 3, 4) */
  losByCn: Partial<Record<1 | 2 | 3 | 4, number>>;
  /** Optional HQ level for maps with HQ-dependent checks */
  hqLevel?: number;
  /** Optional map phase/gauge index (e.g. 7-2 phase 1/2, 7-3 phase 1/2, 7-5 phase 1/2/3) */
  phase?: number;
}

export interface FleetCompositionSummary {
  shipCount: number;
  speed: ShipSpeed;
  isFast: boolean;
  isFastPlus: boolean;
  isFastest: boolean;
  flagshipType: string;
  counts: Record<string, number>;
  /** Total Drum Canisters across fleet */
  totalDrums: number;
  /** Number of ships carrying at least 1 Drum Canister */
  shipsWithDrums: number;
  /** Total Daihatsu / Landing Craft across fleet */
  totalDaihatsu: number;
  /** Number of ships carrying at least 1 Daihatsu / Landing Craft */
  shipsWithDaihatsu?: number;
  /** Number of ships carrying at least 1 Radar */
  shipsWithRadar: number;
  /** Number of ships carrying at least 1 Surface Radar */
  shipsWithSurfaceRadar: number;
  /** Helper counts for common KanColle routing groupings */
  bbClassCount: number; // FBB + BB + BBV
  cvClassCount: number; // CVL + CV + CVB
  heavyCarrierCount: number; // CV + CVB
  capitalShipCount: number; // FBB + BB + BBV + CVL + CV + CVB
  caClassCount: number; // CA + CAV
  subCount: number; // SS + SSV
  escortCount: number; // DD + DE
}

export type BranchOutcome =
  | { kind: 'fixed'; to: string }
  | { kind: 'random'; edges: ReadonlyArray<{ to: string; weight: number }> }
  | {
      kind: 'los';
      cn: 1 | 2 | 3 | 4;
      highThreshold: number;
      lowThreshold: number;
      highNode: string;
      lowNode: string;
    };

export interface RoutingEdgeRule {
  /** Human-readable explanation of this branching condition (from Wiki/TsunKit) */
  description: string;
  /** Predicate returning true if this rule fires (evaluated top-to-bottom, first match wins) */
  when: (
    summary: FleetCompositionSummary,
    ctx: FleetRoutingContext,
    visited?: ReadonlySet<string>,
  ) => boolean;
  outcome: BranchOutcome;
}

export interface MapNodeDef {
  id: string;
  kind: NodeKind;
  /** Default formation recommendation (1=Line Ahead, 2=Double Line, 3=Diamond, 4=Echelon, 5=Line Abreast, 6=Vanguard) */
  defaultFormation?: 1 | 2 | 3 | 4 | 5 | 6;
  /** Whether this node is an active branching node (player selects next node) */
  isActiveBranch?: boolean;
  /** Ordered branching rules evaluated top-to-bottom. Omit for terminal/boss nodes. */
  branches?: RoutingEdgeRule[];
}

export interface MapRoutingDef {
  mapId: MapId;
  name: string;
  world: number;
  /** Start node ID (usually 'START' or 'START1'/'START2' for multi-start maps) */
  startNode: string;
  /** Boss / goal node IDs */
  bossNodes: string[];
  /** Optional phase-specific boss node IDs for multi-gauge maps (e.g. 7-2, 7-3, 7-5) */
  bossNodesByPhase?: Readonly<Record<number, readonly string[]>>;
  /** Optional map sortie ship-type restriction check */
  canSortie?: (summary: FleetCompositionSummary, ctx: FleetRoutingContext) => boolean;
  /** Whether map supports Striking Force (7 ships) or Combined Fleet */
  maxShips?: number;
  /** Optional default phase notes */
  notes?: string;
  nodes: Record<string, MapNodeDef>;
}

export interface RouteTrace {
  path: string[];
  probability: number;
  reachedBoss: boolean;
  battleCount: number;
  notes: string[];
}

export interface RoutingEvaluation {
  mapId: MapId;
  summary: FleetCompositionSummary;
  bossReachProbability: number;
  routes: RouteTrace[];
  guaranteedBoss: boolean;
}

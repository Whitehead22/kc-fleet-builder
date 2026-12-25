/**
 * Core domain types for KC Fleet Builder.
 * Designed around KC3Kai (.kc3 / FleetAnalysis) arsenal exports,
 * kancolle-replay master data, and Worlds 1-7 sortie simulation.
 */

export type ShipSpeed = 5 | 10 | 15 | 20;

export interface OwnedShip {
  /** Player-unique ship instance ID */
  instanceId: number;
  /** Master ship ID (api_ship_id) */
  masterId: number;
  level: number;
  /** Current luck including modernization */
  luck: number;
  /** Extra HP modernization (+1 or +2) */
  hpMod: number;
  /** Extra ASW modernization */
  aswMod: number;
  /** Whether Reinforcement Expansion slot is unlocked */
  hasExSlot: boolean;
  /** Equipped item instance IDs (0 or -1 for empty) */
  slotInstanceIds: number[];
  /** Reinforcement Expansion item instance ID */
  exSlotInstanceId?: number;
  /** Current morale (0-100, default 49) */
  morale: number;
  /** Optional shiplock / fleet lock tag */
  sallyArea?: number;
}

export interface OwnedEquipment {
  /** Player-unique equipment instance ID */
  instanceId: number;
  /** Master slotitem ID (api_slotitem_id) */
  masterId: number;
  /** Akashi improvement stars (0-10) */
  stars: number;
  /** Aircraft proficiency rank (0-7) */
  ace: number;
  locked: boolean;
}

export interface PlayerArsenal {
  hqLevel: number;
  ships: OwnedShip[];
  equipment: OwnedEquipment[];
  sourceFormat: 'kc3-profile' | 'fleet-analysis' | 'deckbuilder';
  importedAt: string;
}

export type MapId =
  | '1-1' | '1-2' | '1-3' | '1-4' | '1-5' | '1-6'
  | '2-1' | '2-2' | '2-3' | '2-4' | '2-5'
  | '3-1' | '3-2' | '3-3' | '3-4' | '3-5'
  | '4-1' | '4-2' | '4-3' | '4-4' | '4-5'
  | '5-1' | '5-2' | '5-3' | '5-4' | '5-5'
  | '6-1' | '6-2' | '6-3' | '6-4' | '6-5'
  | '7-1' | '7-2' | '7-3' | '7-4' | '7-5';

export type OptimizationObjective =
  | 'boss-s-rank'
  | 'boss-clear'
  | 'resource-efficient';

export interface SimulationSummary {
  runs: number;
  bossReachRate: number;
  bossClearRate: number;
  bossSRankRate: number;
  retreatRate: number;
  avgFuel: number;
  avgAmmo: number;
  avgBauxite: number;
  avgBuckets: number;
}

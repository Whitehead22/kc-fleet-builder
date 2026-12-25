import type { MapEnemyCompsCatalog } from '../../data/enemyComps';
import { buildSortieConfigForCandidate } from '../optimizer';
import type { FleetCandidatePlan, OptimizerConstraints } from '../optimizer/types';
import { buildKancolleReplayInput } from '../simulator/payloadBuilder';

export interface DeckBuilderItem {
  id: number;
  rf: number;
  mas: number;
}

export interface DeckBuilderShipItems {
  [slotKey: string]: DeckBuilderItem | undefined;
  ix?: DeckBuilderItem;
}

export interface DeckBuilderShip {
  id: number;
  lv: number;
  luck: number;
  items: DeckBuilderShipItems;
}

export interface DeckBuilderFleet {
  [shipSlotKey: string]: DeckBuilderShip;
}

export interface DeckBuilderExport {
  version: 4;
  hqlv: number;
  f1: DeckBuilderFleet;
}

const DEFAULT_HQ_LEVEL = 120;
const DEFAULT_SIM_RUNS = 1000;

function resolveHqLevel(hqLevel?: number): number {
  if (typeof hqLevel !== 'number' || !Number.isFinite(hqLevel)) {
    return DEFAULT_HQ_LEVEL;
  }
  return Math.min(120, Math.max(1, Math.trunc(hqLevel)));
}

/**
 * Exports a `FleetCandidatePlan` as a DeckBuilder v4 JSON string (`f1` with `s1..s6`,
 * main equipment slots `i1..iN`, improvement `rf`, proficiency `mas`, and optional `ix`).
 */
export function exportToDeckBuilderJson(
  candidate: FleetCandidatePlan,
  hqLevel?: number,
): string {
  const f1: DeckBuilderFleet = {};

  candidate.ships.forEach((shipPlan, shipIndex) => {
    const items: DeckBuilderShipItems = {};

    shipPlan.slots.forEach((equip, slotIndex) => {
      if (equip) {
        items[`i${slotIndex + 1}`] = {
          id: equip.masterId,
          rf: equip.stars,
          mas: equip.ace,
        };
      }
    });

    if (shipPlan.exSlot) {
      items.ix = {
        id: shipPlan.exSlot.masterId,
        rf: shipPlan.exSlot.stars,
        mas: shipPlan.exSlot.ace,
      };
    }

    f1[`s${shipIndex + 1}`] = {
      id: shipPlan.ownedShip.masterId,
      lv: shipPlan.ownedShip.level,
      luck: shipPlan.ownedShip.luck,
      items,
    };
  });

  const payload: DeckBuilderExport = {
    version: 4,
    hqlv: resolveHqLevel(hqLevel),
    f1,
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Exports a `FleetCandidatePlan` as a pretty-printed KanColle-Replay Simulator
 * input JSON (`dataInput` containing `fleetF`, `nodes`, `numSims`, etc.).
 */
export function exportToSimulatorJson(
  candidate: FleetCandidatePlan,
  enemyCatalog: MapEnemyCompsCatalog,
  runs = DEFAULT_SIM_RUNS,
  constraints?: OptimizerConstraints,
): string {
  const resolvedRuns =
    typeof runs === 'number' && Number.isFinite(runs) && runs >= 1
      ? Math.floor(runs)
      : DEFAULT_SIM_RUNS;

  const sortieConfig = buildSortieConfigForCandidate(
    candidate,
    enemyCatalog,
    resolvedRuns,
    constraints,
  );
  const replayPayload = buildKancolleReplayInput(sortieConfig);

  return JSON.stringify(replayPayload.dataInput, null, 2);
}

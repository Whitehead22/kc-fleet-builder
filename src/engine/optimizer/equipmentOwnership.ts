import type { MasterDataCatalog } from '../../data/masterData';
import type { OwnedEquipment, PlayerArsenal } from '../../types/domain';
import type { SupportFleetPlan } from './lbasAndSupport';
import type { FleetCandidatePlan } from './types';

export interface EquipmentHolderInfo {
  readonly shipInstanceId: number;
  readonly shipMasterId: number;
  readonly shipName: string;
  readonly shipType: string;
  readonly shipLevel: number;
  readonly slotIndex: number | 'ex';
}

export interface EquipmentTransferItem {
  readonly equipment: OwnedEquipment;
  readonly targetShipInstanceId: number | null;
  readonly targetLabel: string;
  readonly fromHolder: EquipmentHolderInfo;
}

/**
 * Indexes all equipment instance IDs currently equipped on ships in the player's
 * arsenal (including reinforcement expansion slots) by equipment instance ID.
 */
export function buildEquipmentHolderMap(
  arsenal: PlayerArsenal | null,
  catalog: MasterDataCatalog | null,
): ReadonlyMap<number, EquipmentHolderInfo> {
  const map = new Map<number, EquipmentHolderInfo>();
  if (!arsenal) {
    return map;
  }

  for (const ship of arsenal.ships) {
    const master = catalog?.shipsById.get(ship.masterId);
    const shipName = master ? master.name : `Ship #${ship.masterId}`;
    const shipType = master ? master.type : '?';

    for (let idx = 0; idx < ship.slotInstanceIds.length; idx++) {
      const equipId = ship.slotInstanceIds[idx]!;
      if (equipId > 0) {
        map.set(equipId, {
          shipInstanceId: ship.instanceId,
          shipMasterId: ship.masterId,
          shipName,
          shipType,
          shipLevel: ship.level,
          slotIndex: idx,
        });
      }
    }

    const exId = ship.exSlotInstanceId ?? 0;
    if (exId > 0) {
      map.set(exId, {
        shipInstanceId: ship.instanceId,
        shipMasterId: ship.masterId,
        shipName,
        shipType,
        shipLevel: ship.level,
        slotIndex: 'ex',
      });
    }
  }

  return map;
}

/**
 * Counts how many ships in the player's arsenal currently carry at least one
 * equipped main-slot or reinforcement-expansion item.
 */
export function countPreEquippedShips(arsenal: PlayerArsenal | null): number {
  if (!arsenal) {
    return 0;
  }

  let count = 0;
  for (const ship of arsenal.ships) {
    const hasMainSlot = ship.slotInstanceIds.some((id) => id > 0);
    const hasExSlot = (ship.exSlotInstanceId ?? 0) > 0;
    if (hasMainSlot || hasExSlot) {
      count++;
    }
  }
  return count;
}

/**
 * Returns the current holder of an equipment instance if equipping it onto
 * `targetShipInstanceId` (or `null` for non-ship targets like LBAS) requires
 * transferring it away from another ship; otherwise returns `null`.
 */
export function getEquipmentTransferHolder(
  equipInstanceId: number,
  targetShipInstanceId: number | null,
  holderMap: ReadonlyMap<number, EquipmentHolderInfo> | undefined,
): EquipmentHolderInfo | null {
  if (!holderMap) {
    return null;
  }

  const holder = holderMap.get(equipInstanceId);
  if (!holder) {
    return null;
  }

  if (targetShipInstanceId !== null && holder.shipInstanceId === targetShipInstanceId) {
    return null;
  }

  return holder;
}

function collectSupportTransfers(
  plan: SupportFleetPlan | undefined,
  holderMap: ReadonlyMap<number, EquipmentHolderInfo>,
  transfers: EquipmentTransferItem[],
): void {
  if (!plan) {
    return;
  }

  const prefix = plan.kind === 'boss' ? 'Boss' : 'Node';
  for (const sp of plan.ships) {
    const targetShipInstanceId = sp.ownedShip.instanceId;
    const targetLabel = `${prefix} Support: ${sp.masterShip.name}`;
    for (const eq of sp.equipment) {
      const fromHolder = getEquipmentTransferHolder(eq.instanceId, targetShipInstanceId, holderMap);
      if (fromHolder !== null) {
        transfers.push({
          equipment: eq,
          targetShipInstanceId,
          targetLabel,
          fromHolder,
        });
      }
    }
  }
}

/**
 * Walks main fleet ships (main slots + exSlot), LBAS squadrons, and node/boss
 * support fleets in `candidate` and returns every equipment assignment that must
 * be transferred from another ship in the player's arsenal.
 */
export function getRequiredEquipmentTransfers(
  candidate: FleetCandidatePlan,
  holderMap: ReadonlyMap<number, EquipmentHolderInfo> | undefined,
): EquipmentTransferItem[] {
  if (!holderMap || holderMap.size === 0) {
    return [];
  }

  const transfers: EquipmentTransferItem[] = [];

  for (const ship of candidate.ships) {
    const targetShipInstanceId = ship.ownedShip.instanceId;
    const targetLabel = ship.masterShip.name;

    for (const eq of ship.slots) {
      if (!eq) {
        continue;
      }
      const fromHolder = getEquipmentTransferHolder(eq.instanceId, targetShipInstanceId, holderMap);
      if (fromHolder !== null) {
        transfers.push({
          equipment: eq,
          targetShipInstanceId,
          targetLabel,
          fromHolder,
        });
      }
    }

    if (ship.exSlot) {
      const fromHolder = getEquipmentTransferHolder(
        ship.exSlot.instanceId,
        targetShipInstanceId,
        holderMap,
      );
      if (fromHolder !== null) {
        transfers.push({
          equipment: ship.exSlot,
          targetShipInstanceId,
          targetLabel,
          fromHolder,
        });
      }
    }
  }

  if (candidate.lbasPlan) {
    for (const sq of candidate.lbasPlan.squadrons) {
      const targetLabel = `LBAS Base ${sq.baseIndex}`;
      for (const eq of sq.equipment) {
        const fromHolder = getEquipmentTransferHolder(eq.instanceId, null, holderMap);
        if (fromHolder !== null) {
          transfers.push({
            equipment: eq,
            targetShipInstanceId: null,
            targetLabel,
            fromHolder,
          });
        }
      }
    }
  }

  if (candidate.supportPlans) {
    collectSupportTransfers(candidate.supportPlans.fleetSupportN, holderMap, transfers);
    collectSupportTransfers(candidate.supportPlans.fleetSupportB, holderMap, transfers);
  }

  return transfers;
}

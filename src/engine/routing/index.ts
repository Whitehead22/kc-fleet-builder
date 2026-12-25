import type { MapId } from '../../types/domain';
import { evaluateRoute } from './evaluator';
import type { FleetRoutingContext, MapRoutingDef, RoutingEvaluation } from './types';
import { WORLDS_1_TO_3_MAPS } from './worlds1to3';
import { WORLDS_4_TO_7_MAPS } from './worlds4to7';

export const ALL_MAP_ROUTING: Record<MapId, MapRoutingDef> = {
  ...WORLDS_1_TO_3_MAPS,
  ...WORLDS_4_TO_7_MAPS,
};

export function getMapRouting(mapId: MapId): MapRoutingDef {
  return ALL_MAP_ROUTING[mapId];
}

export function evaluateMapRoute(
  mapId: MapId,
  ctx: FleetRoutingContext,
): RoutingEvaluation {
  return evaluateRoute(ALL_MAP_ROUTING[mapId], ctx);
}

export * from './types';
export * from './evaluator';
export * from './worlds1to3';
export * from './worlds4to7';

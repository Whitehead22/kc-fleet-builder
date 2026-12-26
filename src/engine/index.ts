import type { MapId } from '../types/domain';

export const NORMAL_MAPS: readonly MapId[] = [
  '1-1', '1-2', '1-3', '1-4', '1-5', '1-6',
  '2-1', '2-2', '2-3', '2-4', '2-5',
  '3-1', '3-2', '3-3', '3-4', '3-5',
  '4-1', '4-2', '4-3', '4-4', '4-5',
  '5-1', '5-2', '5-3', '5-4', '5-5',
  '6-1', '6-2', '6-3', '6-4', '6-5',
  '7-1', '7-2', '7-3', '7-4', '7-5',
] as const;

export function getWorldNumber(mapId: MapId): number {
  return Number(mapId.split('-')[0]);
}

export function isExtraOperation(mapId: MapId): boolean {
  const [, area] = mapId.split('-').map(Number);
  return area >= 5;
}

export * from './calculators';
export * from './routing';
export * from './simulator';
export * from './optimizer';
export * from '../data/kcnavMeta';
export * from './quests/presets';
export * from './benchmarks/metaBenchmarks';

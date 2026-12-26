import type { MapId } from '../../types/domain';
import type {
  FleetCompositionSummary,
  FleetRoutingContext,
  MapRoutingDef,
  RoutingEdgeRule,
} from './types';

export type World4To7MapId = Extract<
  MapId,
  | '4-1' | '4-2' | '4-3' | '4-4' | '4-5'
  | '5-1' | '5-2' | '5-3' | '5-4' | '5-5'
  | '6-1' | '6-2' | '6-3' | '6-4' | '6-5'
  | '7-1' | '7-2' | '7-3' | '7-4' | '7-5'
>;

export const SHOUKAKU = [110, 288, 461, 466] as const;
export const ZUIKAKU = [111, 112, 462, 467] as const;
export const SHOUHOU = [74, 282] as const;
export const YUUBARI = [115, 293, 622, 623, 624] as const;
export const NAGATO_K2 = [541] as const;
export const MUTSU_K2 = [573] as const;
export const AKITSUSHIMA = [445, 450] as const;
export const KISARAGI = [2, 255, 435] as const;
export const HAGURO = [65, 194, 268] as const;
export const ASHIGARA = [64, 193, 267] as const;
export const MYOUKOU = [62, 265, 319] as const;
export const TAKAO = [66, 269] as const;
export const KAMIKAZE = [471, 476] as const;
export const AKITSU_MARU = [161, 166] as const;
export const TAIYOU_CLASS = [380, 521, 526, 529, 381, 534, 536, 382, 522, 884, 889] as const;

export function hasAnyMasterId(ctx: FleetRoutingContext, ids: readonly number[]): boolean {
  return ctx.ships.some((ship) => ids.includes(ship.masterId));
}

type Predicate = (
  summary: FleetCompositionSummary,
  ctx: FleetRoutingContext,
  visited?: ReadonlySet<string>,
) => boolean;

const cnt = (s: FleetCompositionSummary, type: string): number => s.counts[type] ?? 0;

const fixed = (to: string, description: string, when: Predicate): RoutingEdgeRule => ({
  description,
  when,
  outcome: { kind: 'fixed', to },
});

const always = (to: string, description = 'Fixed route'): RoutingEdgeRule => ({
  description,
  when: () => true,
  outcome: { kind: 'fixed', to },
});

const random = (
  edges: ReadonlyArray<{ to: string; weight: number }>,
  description: string,
  when: Predicate = () => true,
): RoutingEdgeRule => ({
  description,
  when,
  outcome: { kind: 'random', edges },
});

const los = (
  cn: 1 | 2 | 3 | 4,
  lowThreshold: number,
  highThreshold: number,
  highNode: string,
  lowNode: string,
  description: string,
  when: Predicate = () => true,
): RoutingEdgeRule => ({
  description,
  when,
  outcome: {
    kind: 'los',
    cn,
    highThreshold,
    lowThreshold,
    highNode,
    lowNode,
  },
});

const MAP_4_1: MapRoutingDef = {
  mapId: '4-1',
  name: 'Jam Island Operation',
  world: 4,
  startNode: 'START',
  bossNodes: ['J'],
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [random([{ to: 'A', weight: 50 }, { to: 'C', weight: 50 }], '50/50 split between A and C')],
    },
    A: {
      id: 'A',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('B')],
    },
    B: {
      id: 'B',
      kind: 'resource',
      branches: [always('D')],
    },
    C: {
      id: 'C',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('E', 'Capital >= 5 routes to dead-end E', (s) => s.capitalShipCount >= 5),
        random([{ to: 'E', weight: 70 }, { to: 'F', weight: 30 }], 'Capital == 4 routes 70% E / 30% F', (s) => s.capitalShipCount === 4),
        random([{ to: 'E', weight: 50 }, { to: 'F', weight: 50 }], 'Capital == 3 routes 50% E / 50% F', (s) => s.capitalShipCount === 3),
        always('F', 'Otherwise routes to F'),
      ],
    },
    D: {
      id: 'D',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed('H', 'Capital >= 5 routes to H', (s) => s.capitalShipCount >= 5),
        random([{ to: 'H', weight: 70 }, { to: 'G', weight: 30 }], 'Submarine >= 1 routes 70% H / 30% G', (s) => s.subCount >= 1),
        fixed('G', 'Capital == 4 or DD+DE <= 1 routes to G', (s) => s.capitalShipCount === 4 || s.escortCount <= 1),
        fixed('H', 'Capital == 0 or DD+DE >= 4 routes to H', (s) => s.capitalShipCount === 0 || s.escortCount >= 4),
        fixed('G', 'DD+DE == 3 or CL == 0 routes to G', (s) => s.escortCount === 3 || cnt(s, 'CL') === 0),
        fixed(
          'H',
          'CA(V) >= 1 and CA(V)+CL+CT == 3 routes to H',
          (s) => s.caClassCount >= 1 && s.caClassCount + cnt(s, 'CL') + cnt(s, 'CT') === 3,
        ),
        random([{ to: 'G', weight: 50 }, { to: 'H', weight: 50 }], 'Otherwise random G/H'),
      ],
    },
    E: { id: 'E', kind: 'battle', defaultFormation: 1 },
    F: {
      id: 'F',
      kind: 'empty',
      branches: [
        fixed('D', 'Capital >= 1 or DD+DE <= 3 routes to D', (s) => s.capitalShipCount >= 1 || s.escortCount <= 3),
        fixed('H', 'CL+CT >= 1 or CA(V) == 0 routes to H', (s) => cnt(s, 'CL') + cnt(s, 'CT') >= 1 || s.caClassCount === 0),
        always('D', 'Otherwise routes to D'),
      ],
    },
    G: {
      id: 'G',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('J')],
    },
    H: {
      id: 'H',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('I', 'Submarine >= 2 off-routes to I', (s) => s.subCount >= 2),
        random([{ to: 'I', weight: 50 }, { to: 'J', weight: 50 }], 'Submarine == 1 routes 50% I / 50% J', (s) => s.subCount === 1),
        fixed('I', 'Capital >= 5 off-routes to I', (s) => s.capitalShipCount >= 5),
        fixed('J', 'Capital <= 1 guarantees boss J', (s) => s.capitalShipCount <= 1),
        random([{ to: 'I', weight: 50 }, { to: 'J', weight: 50 }], 'Otherwise random I/J'),
      ],
    },
    I: { id: 'I', kind: 'empty' },
    J: { id: 'J', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_4_2: MapRoutingDef = {
  mapId: '4-2',
  name: 'Curry Ocean Suppression',
  world: 4,
  startNode: 'START',
  bossNodes: ['L'],
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        random([{ to: 'A', weight: 10 }, { to: 'B', weight: 90 }], 'DD+DE == 0: 10% A / 90% B', (s) => s.escortCount === 0),
        random([{ to: 'A', weight: 20 }, { to: 'B', weight: 80 }], 'DD+DE == 1: 20% A / 80% B', (s) => s.escortCount === 1),
        random(
          [{ to: 'A', weight: 55 }, { to: 'B', weight: 45 }],
          'DD+DE == 2, CV(B) >= 2: 55% A / 45% B',
          (s) => s.escortCount === 2 && s.heavyCarrierCount >= 2,
        ),
        random(
          [{ to: 'A', weight: 60 }, { to: 'B', weight: 40 }],
          'DD+DE == 2, CV+CVL >= 2: 60% A / 40% B',
          (s) => s.escortCount === 2 && s.cvClassCount >= 2,
        ),
        random(
          [{ to: 'A', weight: 65 }, { to: 'B', weight: 35 }],
          'DD+DE == 2, CV+CVL == 1: 65% A / 35% B',
          (s) => s.escortCount === 2 && s.cvClassCount === 1,
        ),
        random([{ to: 'A', weight: 72 }, { to: 'B', weight: 28 }], 'DD+DE == 2: 72% A / 28% B', (s) => s.escortCount === 2),
        random(
          [{ to: 'A', weight: 72 }, { to: 'B', weight: 28 }],
          'DD+DE == 3, CV+CVL >= 2: 72% A / 28% B',
          (s) => s.escortCount === 3 && s.cvClassCount >= 2,
        ),
        random([{ to: 'A', weight: 78 }, { to: 'B', weight: 22 }], 'DD+DE == 3: 78% A / 22% B', (s) => s.escortCount === 3),
        random([{ to: 'A', weight: 85 }, { to: 'B', weight: 15 }], 'DD+DE == 4: 85% A / 15% B', (s) => s.escortCount === 4),
        random([{ to: 'A', weight: 90 }, { to: 'B', weight: 10 }], 'DD+DE >= 5: 90% A / 10% B'),
      ],
    },
    A: {
      id: 'A',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('E', 'DD+DE <= 1 routes to E', (s) => s.escortCount <= 1),
        random([{ to: 'C', weight: 50 }, { to: 'E', weight: 50 }], 'Submarine >= 1: 50% C / 50% E', (s) => s.subCount >= 1),
        fixed(
          'C',
          'DD+DE >= 4 or (CL >= 1 and DD+DE >= 3) routes to C',
          (s) => s.escortCount >= 4 || (cnt(s, 'CL') >= 1 && s.escortCount >= 3),
        ),
        random(
          [{ to: 'C', weight: 85 }, { to: 'E', weight: 15 }],
          'DD+DE == 3 or (CL >= 1 and DD+DE == 2): 85% C / 15% E',
          (s) => s.escortCount === 3 || (cnt(s, 'CL') >= 1 && s.escortCount === 2),
        ),
        random([{ to: 'C', weight: 55 }, { to: 'E', weight: 45 }], 'Otherwise 55% C / 45% E'),
      ],
    },
    B: {
      id: 'B',
      kind: 'sub',
      defaultFormation: 5,
      branches: [always('D')],
    },
    C: {
      id: 'C',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('G', 'DD+DE <= 1 or Capital >= 4 routes to G', (s) => s.escortCount <= 1 || s.capitalShipCount >= 4),
        random(
          [{ to: 'G', weight: 85 }, { to: 'L', weight: 15 }],
          'Capital == 3 and CL == 0: 85% G / 15% L',
          (s) => s.capitalShipCount === 3 && cnt(s, 'CL') === 0,
        ),
        random(
          [{ to: 'G', weight: 65 }, { to: 'L', weight: 35 }],
          'Capital == 3: 65% G / 35% L',
          (s) => s.capitalShipCount === 3,
        ),
        fixed('L', 'CL >= 1 or DD+DE >= 4 routes to boss L', (s) => cnt(s, 'CL') >= 1 || s.escortCount >= 4),
        random([{ to: 'G', weight: 65 }, { to: 'L', weight: 35 }], 'Otherwise 65% G / 35% L'),
      ],
    },
    D: {
      id: 'D',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('H', 'Capital >= 6 routes to sub node H', (s) => s.capitalShipCount >= 6),
        fixed('C', 'Capital <= 2 and DD+DE >= 2 routes to C', (s) => s.capitalShipCount <= 2 && s.escortCount >= 2),
        random([{ to: 'H', weight: 60 }, { to: 'C', weight: 40 }], 'Capital <= 2: 60% H / 40% C', (s) => s.capitalShipCount <= 2),
        random([{ to: 'H', weight: 85 }, { to: 'C', weight: 15 }], 'DD+DE <= 1: 85% H / 15% C', (s) => s.escortCount <= 1),
        random([{ to: 'H', weight: 70 }, { to: 'C', weight: 30 }], 'BB class == 4: 70% H / 30% C', (s) => s.bbClassCount === 4),
        random([{ to: 'C', weight: 50 }, { to: 'H', weight: 50 }], 'Otherwise 50% C / 50% H'),
      ],
    },
    E: {
      id: 'E',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('G')],
    },
    F: {
      id: 'F',
      kind: 'empty',
      branches: [always('J')],
    },
    G: {
      id: 'G',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('L', 'DD+DE >= 3 routes to boss L', (s) => s.escortCount >= 3),
        fixed(
          'L',
          'DD+DE == 2 with (CL+CAV+AV >= 1 or BB == 4) routes to boss L',
          (s) => s.escortCount === 2 && (cnt(s, 'CL') + cnt(s, 'CAV') + cnt(s, 'AV') >= 1 || s.bbClassCount === 4),
        ),
        random([{ to: 'L', weight: 65 }, { to: 'F', weight: 35 }], 'DD+DE == 2: 65% L / 35% F', (s) => s.escortCount === 2),
        random([{ to: 'F', weight: 70 }, { to: 'L', weight: 30 }], 'Submarine >= 1: 70% F / 30% L', (s) => s.subCount >= 1),
        random([{ to: 'I', weight: 70 }, { to: 'L', weight: 30 }], 'Capital >= 5: 70% I / 30% L', (s) => s.capitalShipCount >= 5),
        random([{ to: 'L', weight: 85 }, { to: 'F', weight: 15 }], 'Capital <= 1: 85% L / 15% F', (s) => s.capitalShipCount <= 1),
        random([{ to: 'L', weight: 65 }, { to: 'F', weight: 35 }], 'Otherwise 65% L / 35% F'),
      ],
    },
    H: {
      id: 'H',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed('G', 'DD >= 2 routes to G', (s) => cnt(s, 'DD') >= 2),
        random([{ to: 'G', weight: 80 }, { to: 'K', weight: 20 }], 'DD+DE >= 2: 80% G / 20% K', (s) => s.escortCount >= 2),
        random([{ to: 'K', weight: 80 }, { to: 'G', weight: 20 }], 'Capital >= 5: 80% K / 20% G', (s) => s.capitalShipCount >= 5),
        random([{ to: 'G', weight: 50 }, { to: 'K', weight: 50 }], 'Otherwise 50% G / 50% K'),
      ],
    },
    I: { id: 'I', kind: 'empty' },
    J: { id: 'J', kind: 'resource' },
    K: { id: 'K', kind: 'resource' },
    L: { id: 'L', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_4_3: MapRoutingDef = {
  mapId: '4-3',
  name: 'Ri Lanka Island Air Raid',
  world: 4,
  startNode: 'START',
  bossNodes: ['N'],
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        fixed('C', 'CV(B) >= 1 routes to sub node C', (s) => s.heavyCarrierCount >= 1),
        fixed(
          'D',
          'DD+DE >= 4 and (Fast or BB+CVL == 0) routes to D',
          (s) => s.escortCount >= 4 && (s.isFast || s.bbClassCount + cnt(s, 'CVL') === 0),
        ),
        fixed('D', 'DD+DE >= 3 and CL >= 1 routes to D', (s) => s.escortCount >= 3 && cnt(s, 'CL') >= 1),
        fixed('A', 'DD+DE >= 2 and CL+AO >= 1 routes to sub node A', (s) => s.escortCount >= 2 && cnt(s, 'CL') + cnt(s, 'AO') >= 1),
        random([{ to: 'A', weight: 50 }, { to: 'C', weight: 50 }], 'Otherwise 50% A / 50% C'),
      ],
    },
    A: {
      id: 'A',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed('B', 'AV+AO+BBV >= 1 routes to B', (s) => cnt(s, 'AV') + cnt(s, 'AO') + cnt(s, 'BBV') >= 1),
        fixed('D', 'CA >= 2 and DD+DE >= 2 routes to D', (s) => cnt(s, 'CA') >= 2 && s.escortCount >= 2),
        fixed('B', 'CVL >= 1 routes to B', (s) => cnt(s, 'CVL') >= 1),
        random([{ to: 'B', weight: 50 }, { to: 'D', weight: 50 }], 'Otherwise 50% B / 50% D'),
      ],
    },
    B: {
      id: 'B',
      kind: 'resource',
      branches: [
        fixed('E', 'DD+DE <= 1 or BB+CVL >= 3 routes to maelstrom E', (s) => s.escortCount <= 1 || s.bbClassCount + cnt(s, 'CVL') >= 3),
        fixed('G', 'Fast fleet routes to G', (s) => s.isFast),
        random([{ to: 'E', weight: 65 }, { to: 'G', weight: 35 }], 'Otherwise 65% E / 35% G'),
      ],
    },
    C: {
      id: 'C',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed('F', 'Capital >= 4 routes to F', (s) => s.capitalShipCount >= 4),
        fixed('D', 'No SS, CL == 1, and DD+DE >= 2 routes to D', (s) => s.subCount === 0 && cnt(s, 'CL') === 1 && s.escortCount >= 2),
        random([{ to: 'F', weight: 80 }, { to: 'D', weight: 20 }], 'Otherwise 80% F / 20% D'),
      ],
    },
    D: {
      id: 'D',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('H')],
    },
    E: {
      id: 'E',
      kind: 'maelstrom',
      branches: [always('G')],
    },
    F: {
      id: 'F',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('K', 'Sub >= 1, DD == 0, or CV+CVL == 0 routes to maelstrom K', (s) => s.subCount >= 1 || cnt(s, 'DD') === 0 || s.cvClassCount === 0),
        fixed('H', 'Fast with Capital <= 2 and DD >= 2 routes to H', (s) => s.isFast && s.capitalShipCount <= 2 && cnt(s, 'DD') >= 2),
        random([{ to: 'K', weight: 75 }, { to: 'H', weight: 25 }], 'Otherwise 75% K / 25% H'),
      ],
    },
    G: {
      id: 'G',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('J', 'CVL == 0 off-routes to resource node J', (s) => cnt(s, 'CVL') === 0),
        random([{ to: 'H', weight: 65 }, { to: 'I', weight: 35 }], 'Otherwise 65% H / 35% I'),
      ],
    },
    H: {
      id: 'H',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        random([{ to: 'N', weight: 90 }, { to: 'I', weight: 10 }], 'CV+CVL == 2: 90% N / 10% I', (s) => s.cvClassCount === 2),
        random(
          [{ to: 'N', weight: 80 }, { to: 'I', weight: 20 }],
          'CV+CVL == 0 and CA == 2: 80% N / 20% I',
          (s) => s.cvClassCount === 0 && cnt(s, 'CA') === 2,
        ),
        random([{ to: 'N', weight: 70 }, { to: 'I', weight: 30 }], 'Otherwise 70% N / 30% I'),
      ],
    },
    I: { id: 'I', kind: 'battle', defaultFormation: 1 },
    J: { id: 'J', kind: 'resource' },
    K: {
      id: 'K',
      kind: 'maelstrom',
      branches: [
        fixed(
          'L',
          'Sub >= 1, CV+CVL >= 3, CV+CVL == 0, or DD+DE <= 1 routes to L',
          (s) => s.subCount >= 1 || s.cvClassCount >= 3 || s.cvClassCount === 0 || s.escortCount <= 1,
        ),
        random(
          [{ to: 'L', weight: 55 }, { to: 'N', weight: 45 }],
          'CV(B) == 1 and AV+CVL == 1: 55% L / 45% N',
          (s) => s.heavyCarrierCount === 1 && cnt(s, 'AV') + cnt(s, 'CVL') === 1,
        ),
        random([{ to: 'L', weight: 68 }, { to: 'N', weight: 32 }], 'CV+CVL == 2: 68% L / 32% N', (s) => s.cvClassCount === 2),
        random([{ to: 'L', weight: 85 }, { to: 'N', weight: 15 }], 'Otherwise 85% L / 15% N'),
      ],
    },
    L: {
      id: 'L',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed(
          'M',
          'CL+DD+DE == 0, Capital >= 5, CV+CVL == 0, or CV(B) >= 3 off-routes to M',
          (s) => cnt(s, 'CL') + s.escortCount === 0 || s.capitalShipCount >= 5 || s.cvClassCount === 0 || s.heavyCarrierCount >= 3,
        ),
        fixed('N', 'CA >= 2 routes to boss N', (s) => cnt(s, 'CA') >= 2),
        random([{ to: 'M', weight: 50 }, { to: 'N', weight: 50 }], 'Submarine >= 1: 50% M / 50% N', (s) => s.subCount >= 1),
        fixed('N', 'Capital <= 2 routes to boss N', (s) => s.capitalShipCount <= 2),
        random([{ to: 'M', weight: 50 }, { to: 'N', weight: 50 }], 'Otherwise 50% M / 50% N'),
      ],
    },
    M: { id: 'M', kind: 'empty' },
    N: { id: 'N', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_4_4: MapRoutingDef = {
  mapId: '4-4',
  name: 'Casgadama Naval Battle',
  world: 4,
  startNode: 'START',
  bossNodes: ['K'],
  notes: '2DD + 1CL/CA(V) + 2CV + 1BB/CA guarantees shortest boss route A-E-I-K.',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        fixed('A', 'DD+DE >= 2 routes to A', (s) => s.escortCount >= 2),
        random([{ to: 'A', weight: 50 }, { to: 'B', weight: 50 }], 'Otherwise 50% A / 50% B'),
      ],
    },
    A: {
      id: 'A',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('E')],
    },
    B: {
      id: 'B',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('A', 'Capital >= 4 routes to A', (s) => s.capitalShipCount >= 4),
        random([{ to: 'D', weight: 70 }, { to: 'F', weight: 30 }], 'CA(V) >= 1: 70% D / 30% F', (s) => s.caClassCount >= 1),
        always('D', 'Otherwise routes to maelstrom D'),
      ],
    },
    C: { id: 'C', kind: 'resource' },
    D: {
      id: 'D',
      kind: 'maelstrom',
      branches: [always('E')],
    },
    E: {
      id: 'E',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed('G', 'BB+CV(B) >= 4 routes to G', (s) => s.bbClassCount + s.heavyCarrierCount >= 4),
        fixed('I', 'CA(V)+CL >= 1 and DD+DE >= 2 routes to I', (s) => s.caClassCount + cnt(s, 'CL') >= 1 && s.escortCount >= 2),
        fixed(
          'C',
          'DE >= 3 or (DE >= 2 and AO+AS >= 1) routes to resource C',
          (s) => cnt(s, 'DE') >= 3 || (cnt(s, 'DE') >= 2 && cnt(s, 'AO') + cnt(s, 'AS') >= 1),
        ),
        random(
          [{ to: 'G', weight: 80 }, { to: 'I', weight: 20 }],
          'DD+DE >= 2 and Capital >= 4: 80% G / 20% I',
          (s) => s.escortCount >= 2 && s.capitalShipCount >= 4,
        ),
        random(
          [{ to: 'I', weight: 65 }, { to: 'G', weight: 35 }],
          'DD+DE >= 2 and Capital <= 3: 65% I / 35% G',
          (s) => s.escortCount >= 2 && s.capitalShipCount <= 3,
        ),
        fixed('G', 'Submarine >= 4 routes to G', (s) => s.subCount >= 4),
        random([{ to: 'G', weight: 50 }, { to: 'I', weight: 50 }], 'Otherwise 50% G / 50% I'),
      ],
    },
    F: {
      id: 'F',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('H', 'Capital >= 3 routes to H', (s) => s.capitalShipCount >= 3),
        always('I', 'Otherwise routes to I'),
      ],
    },
    G: {
      id: 'G',
      kind: 'battle',
      defaultFormation: 1,
      branches: [random([{ to: 'C', weight: 25 }, { to: 'I', weight: 50 }, { to: 'J', weight: 25 }], '25% C / 50% I / 25% J')],
    },
    H: { id: 'H', kind: 'battle', defaultFormation: 1 },
    I: {
      id: 'I',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed(
          'K',
          'DD+DE >= 2 with (CV(B)==2 or CA(V)==2 or (CV(B)==0 and CL>=1)) guarantees boss K',
          (s) =>
            s.escortCount >= 2 &&
            (s.heavyCarrierCount === 2 || s.caClassCount === 2 || (s.heavyCarrierCount === 0 && cnt(s, 'CL') >= 1)),
        ),
        random([{ to: 'K', weight: 75 }, { to: 'H', weight: 25 }], 'DD+DE >= 2: 75% K / 25% H', (s) => s.escortCount >= 2),
        random([{ to: 'K', weight: 50 }, { to: 'H', weight: 50 }], 'Otherwise 50% K / 50% H'),
      ],
    },
    J: { id: 'J', kind: 'resource' },
    K: { id: 'K', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_4_5: MapRoutingDef = {
  mapId: '4-5',
  name: 'Curry Ocean Ri Lanka Island Offing',
  world: 4,
  startNode: 'START',
  bossNodes: ['T'],
  notes: 'Fast+ fleet with BB+CV <= 4 takes shortest C/A-D-H-T route; standard 1BB+2CVB+CA+CL+DD takes A/C-D-H-K-T with Cn=2 LoS >= 70.',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [random([{ to: 'A', weight: 50 }, { to: 'C', weight: 50 }], '50/50 split between A and C')],
    },
    A: {
      id: 'A',
      kind: 'empty',
      isActiveBranch: true,
      branches: [
        fixed(
          'D',
          '(Fast+ and Capital <= 4) or (CL == 1 and DD+DE >= 3) chooses D',
          (s) => (s.isFastPlus && s.capitalShipCount <= 4) || (cnt(s, 'CL') === 1 && s.escortCount >= 3),
        ),
        fixed(
          'B',
          'Fast with CL == 1, DD+DE == 2, and Capital <= 3 chooses B',
          (s) => s.isFast && cnt(s, 'CL') === 1 && s.escortCount === 2 && s.capitalShipCount <= 3,
        ),
        fixed('D', 'Capital <= 4 and BB+CV(B) <= 3 chooses D', (s) => s.capitalShipCount <= 4 && s.bbClassCount + s.heavyCarrierCount <= 3),
        always('B', 'Otherwise chooses B'),
      ],
    },
    B: {
      id: 'B',
      kind: 'sub',
      defaultFormation: 5,
      branches: [always('E')],
    },
    C: {
      id: 'C',
      kind: 'empty',
      isActiveBranch: true,
      branches: [
        fixed(
          'D',
          '(Fast+ and Capital <= 4) or (CL == 1 and DD+DE >= 3) chooses D',
          (s) => (s.isFastPlus && s.capitalShipCount <= 4) || (cnt(s, 'CL') === 1 && s.escortCount >= 3),
        ),
        fixed(
          'F',
          'Fast with CL == 1, DD+DE == 2, and Capital <= 3 chooses F',
          (s) => s.isFast && cnt(s, 'CL') === 1 && s.escortCount === 2 && s.capitalShipCount <= 3,
        ),
        always('D', 'Otherwise chooses D'),
      ],
    },
    D: {
      id: 'D',
      kind: 'sub',
      defaultFormation: 5,
      branches: [always('H')],
    },
    E: {
      id: 'E',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed(
          'M',
          'Fast+, AO >= 1, Capital >= 3, or (CL >= 1 and DD+DE >= 2) routes to M',
          (s) => s.isFastPlus || cnt(s, 'AO') >= 1 || s.capitalShipCount >= 3 || (cnt(s, 'CL') >= 1 && s.escortCount >= 2),
        ),
        always('K', 'Otherwise routes to K'),
      ],
    },
    F: {
      id: 'F',
      kind: 'sub',
      defaultFormation: 5,
      branches: [always('I')],
    },
    G: {
      id: 'G',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('H', 'CL >= 1 and DD+DE >= 2 routes to H', (s) => cnt(s, 'CL') >= 1 && s.escortCount >= 2),
        random([{ to: 'D', weight: 50 }, { to: 'H', weight: 50 }], 'Otherwise 50% D / 50% H'),
      ],
    },
    H: {
      id: 'H',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('T', 'Fast+ with Capital <= 4 routes directly to boss T', (s) => s.isFastPlus && s.capitalShipCount <= 4),
        fixed('T', 'CL == 1 and DD+DE >= 3 routes directly to boss T', (s) => cnt(s, 'CL') === 1 && s.escortCount >= 3),
        fixed(
          'T',
          'Without visiting D, CL == 1 and DD+DE >= 2 routes directly to boss T',
          (s, _ctx, visited) => !visited?.has('D') && cnt(s, 'CL') === 1 && s.escortCount >= 2,
        ),
        always('K', 'Otherwise routes to K'),
      ],
    },
    I: {
      id: 'I',
      kind: 'empty',
      isActiveBranch: true,
      branches: [always('J', 'Active branch chooses J')],
    },
    J: {
      id: 'J',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('H')],
    },
    K: {
      id: 'K',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed(
          'M',
          'Visited E, BB+CV(B) >= 4, Capital >= 5, or AO >= 1 detours to M',
          (s, _ctx, visited) =>
            Boolean(visited?.has('E')) || s.bbClassCount + s.heavyCarrierCount >= 4 || s.capitalShipCount >= 5 || cnt(s, 'AO') >= 1,
        ),
        fixed(
          'L',
          'Submarine >= 1 and Cn=2 LoS < 63 off-routes to L',
          (s, ctx) => s.subCount >= 1 && (ctx.losByCn[2] ?? 0) < 63,
        ),
        random(
          [{ to: 'L', weight: 34 }, { to: 'M', weight: 33 }, { to: 'T', weight: 33 }],
          'Submarine >= 1 and Cn=2 LoS in [63, 70): 34% L / 33% M / 33% T',
          (s, ctx) => s.subCount >= 1 && (ctx.losByCn[2] ?? 0) < 70,
        ),
        random(
          [{ to: 'M', weight: 50 }, { to: 'T', weight: 50 }],
          'Submarine >= 1 and Cn=2 LoS >= 70: 50% M / 50% T',
          (s) => s.subCount >= 1,
        ),
        los(2, 63, 70, 'T', 'L', 'Cn=2 LoS >= 70 routes to boss T (< 63 off-routes to L)'),
      ],
    },
    L: { id: 'L', kind: 'empty' },
    M: {
      id: 'M',
      kind: 'empty',
      branches: [
        fixed('N', 'Fastest fleet routes to N', (s) => s.isFastest),
        fixed('R', 'DD <= 1 routes to maelstrom R', (s) => cnt(s, 'DD') <= 1),
        fixed('N', 'Fast+ fleet routes to N', (s) => s.isFastPlus),
        fixed('R', 'Slow fleet routes to maelstrom R', (s) => !s.isFast),
        fixed('N', 'BB+CV(B) <= 1 routes to N', (s) => s.bbClassCount + s.heavyCarrierCount <= 1),
        always('R', 'Otherwise routes to maelstrom R'),
      ],
    },
    N: {
      id: 'N',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('T')],
    },
    O: {
      id: 'O',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed('N', 'Capital >= 5 routes to N', (s) => s.capitalShipCount >= 5),
        random([{ to: 'N', weight: 50 }, { to: 'T', weight: 50 }], 'Otherwise 50% N / 50% T'),
      ],
    },
    P: { id: 'P', kind: 'empty' },
    Q: {
      id: 'Q',
      kind: 'empty',
      branches: [
        los(
          2,
          55,
          59,
          'O',
          'P',
          'Capital >= 5 or DD == 0: Cn=2 LoS >= 59 routes to O (< 55 off-routes to P)',
          (s) => s.capitalShipCount >= 5 || cnt(s, 'DD') === 0,
        ),
        los(2, 55, 59, 'N', 'P', 'Cn=2 LoS >= 59 routes to N (< 55 off-routes to P)'),
      ],
    },
    R: {
      id: 'R',
      kind: 'maelstrom',
      branches: [
        fixed(
          'N',
          'Fast+ or (Fast with CL+CAV >= 1 and DD >= 2) routes to N',
          (s) => s.isFastPlus || (s.isFast && cnt(s, 'CL') + cnt(s, 'CAV') >= 1 && cnt(s, 'DD') >= 2),
        ),
        always('S', 'Otherwise routes to S'),
      ],
    },
    S: {
      id: 'S',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('Q')],
    },
    T: { id: 'T', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_5_1: MapRoutingDef = {
  mapId: '5-1',
  name: 'Southern Sea Front',
  world: 5,
  startNode: 'START',
  bossNodes: ['J'],
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        fixed('A', 'Capital >= 5 routes to maelstrom A', (s) => s.capitalShipCount >= 5),
        fixed(
          'B',
          '(Capital <= 2 and DD >= 2), (CA(V) >= 4 and CL >= 1), or (CA(V) >= 2 and CL == 1) routes to B',
          (s) =>
            (s.capitalShipCount <= 2 && cnt(s, 'DD') >= 2) ||
            (s.caClassCount >= 4 && cnt(s, 'CL') >= 1) ||
            (s.caClassCount >= 2 && cnt(s, 'CL') === 1),
        ),
        random(
          [{ to: 'B', weight: 75 }, { to: 'A', weight: 25 }],
          'BB == 3, CL == 1, DD == 2: 75% B / 25% A',
          (s) => s.bbClassCount === 3 && cnt(s, 'CL') === 1 && cnt(s, 'DD') === 2,
        ),
        random([{ to: 'A', weight: 50 }, { to: 'B', weight: 50 }], 'Otherwise 50% A / 50% B'),
      ],
    },
    A: {
      id: 'A',
      kind: 'maelstrom',
      branches: [always('D')],
    },
    B: {
      id: 'B',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('E', 'CV(B) >= 1 or CVL >= 2 routes to sub node E', (s) => s.heavyCarrierCount >= 1 || cnt(s, 'CVL') >= 2),
        fixed('C', 'BB <= 2 routes to resource C', (s) => s.bbClassCount <= 2),
        fixed('E', 'CL == 1 routes to sub node E', (s) => cnt(s, 'CL') === 1),
        fixed('C', 'DD >= 2 routes to resource C', (s) => cnt(s, 'DD') >= 2),
        random([{ to: 'C', weight: 50 }, { to: 'E', weight: 50 }], 'Otherwise 50% C / 50% E'),
      ],
    },
    C: {
      id: 'C',
      kind: 'resource',
      branches: [always('F')],
    },
    D: {
      id: 'D',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('E')],
    },
    E: {
      id: 'E',
      kind: 'sub',
      defaultFormation: 5,
      branches: [always('G')],
    },
    F: {
      id: 'F',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('H', 'CL+DD == 0 or BB+CVL >= 4 off-routes to H', (s) => cnt(s, 'CL') + cnt(s, 'DD') === 0 || s.bbClassCount + cnt(s, 'CVL') >= 4),
        random(
          [{ to: 'G', weight: 34 }, { to: 'H', weight: 33 }, { to: 'J', weight: 33 }],
          'BB+CVL == 3: 34% G / 33% H / 33% J',
          (s) => s.bbClassCount + cnt(s, 'CVL') === 3,
        ),
        fixed('J', 'Fastest fleet guarantees boss J', (s) => s.isFastest),
        fixed('J', 'CL >= 1 and DD >= 2 guarantees boss J', (s) => cnt(s, 'CL') >= 1 && cnt(s, 'DD') >= 2),
        fixed('G', 'CL >= 1 routes to G', (s) => cnt(s, 'CL') >= 1),
        fixed('J', 'DD >= 4 guarantees boss J', (s) => cnt(s, 'DD') >= 4),
        random([{ to: 'J', weight: 70 }, { to: 'G', weight: 30 }], 'DD == 3: 70% J / 30% G', (s) => cnt(s, 'DD') === 3),
        random([{ to: 'J', weight: 35 }, { to: 'G', weight: 65 }], 'DD == 2: 35% J / 65% G', (s) => cnt(s, 'DD') === 2),
        always('G', 'Otherwise routes to G'),
      ],
    },
    G: {
      id: 'G',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('I', 'Capital >= 5 off-routes to I', (s) => s.capitalShipCount >= 5),
        random(
          [{ to: 'I', weight: 50 }, { to: 'J', weight: 50 }],
          '(CV+CVL >= 1 and Capital >= 3) or Sub >= 1: 50% I / 50% J',
          (s) => (s.cvClassCount >= 1 && s.capitalShipCount >= 3) || s.subCount >= 1,
        ),
        fixed('J', 'Fast+ guarantees boss J', (s) => s.isFastPlus),
        fixed('J', 'CA(V) >= 4 and Capital+CLT == 0 guarantees boss J', (s) => s.caClassCount >= 4 && s.capitalShipCount + cnt(s, 'CLT') === 0),
        random([{ to: 'J', weight: 75 }, { to: 'I', weight: 25 }], 'CA(V) >= 4: 75% J / 25% I', (s) => s.caClassCount >= 4),
        random([{ to: 'J', weight: 30 }, { to: 'I', weight: 70 }], 'CV(B) >= 1: 30% J / 70% I', (s) => s.heavyCarrierCount >= 1),
        fixed(
          'J',
          'DD >= 4 or (CA(V) >= 2 and DD >= 2) or (CL >= 1 and DD >= 2) guarantees boss J',
          (s) => cnt(s, 'DD') >= 4 || (s.caClassCount >= 2 && cnt(s, 'DD') >= 2) || (cnt(s, 'CL') >= 1 && cnt(s, 'DD') >= 2),
        ),
        random(
          [{ to: 'J', weight: 85 }, { to: 'I', weight: 15 }],
          'BB == 3, CL == 1, CA(V) == 2: 85% J / 15% I',
          (s) => s.bbClassCount === 3 && cnt(s, 'CL') === 1 && s.caClassCount === 2,
        ),
        random([{ to: 'J', weight: 30 }, { to: 'I', weight: 70 }], 'Otherwise 30% J / 70% I'),
      ],
    },
    H: { id: 'H', kind: 'resource' },
    I: { id: 'I', kind: 'empty' },
    J: { id: 'J', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_5_2: MapRoutingDef = {
  mapId: '5-2',
  name: 'Coral Islands Offing',
  world: 5,
  startNode: 'START',
  bossNodes: ['O'],
  notes: 'Fast Shoukaku + Zuikaku + 2CA(V) + 2DD (or 1FBB+2CV+2DD+CL) takes B-C-D-F-O with Cn=2 LoS >= 70.',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        random(
          [{ to: 'A', weight: 50 }, { to: 'B', weight: 50 }],
          'Capital >= 5, BB >= 4, CV(B) >= 3, or Sub >= 1: 50% A / 50% B',
          (s) => s.capitalShipCount >= 5 || s.bbClassCount >= 4 || s.heavyCarrierCount >= 3 || s.subCount >= 1,
        ),
        always('B', 'Standard fleet routes to B'),
      ],
    },
    A: {
      id: 'A',
      kind: 'maelstrom',
      branches: [always('B')],
    },
    B: {
      id: 'B',
      kind: 'empty',
      branches: [always('C')],
    },
    C: {
      id: 'C',
      kind: 'air-raid',
      defaultFormation: 3,
      branches: [
        fixed('D', '2CV(L) + 2CA(V) + 2DD routes to D', (s) => s.cvClassCount === 2 && s.caClassCount === 2 && cnt(s, 'DD') === 2),
        fixed(
          'D',
          'Yuubari + 5 of (CVL+CA(V)+DD+AO) in 6-ship fleet routes to D',
          (s, ctx) =>
            hasAnyMasterId(ctx, YUUBARI) &&
            cnt(s, 'CVL') + s.caClassCount + cnt(s, 'DD') + cnt(s, 'AO') === 5 &&
            s.shipCount === 6,
        ),
        fixed(
          'D',
          'Shouhou + 5 of (CA(V)+CL+CT+DD+AO) in 6-ship fleet routes to D',
          (s, ctx) =>
            hasAnyMasterId(ctx, SHOUHOU) &&
            s.caClassCount + cnt(s, 'CL') + cnt(s, 'CT') + cnt(s, 'DD') + cnt(s, 'AO') === 5 &&
            s.shipCount === 6,
        ),
        fixed('E', 'Slow fleet routes to E', (s) => !s.isFast),
        fixed(
          'D',
          'Shoukaku + Zuikaku + DD >= 2 routes to D',
          (s, ctx) => hasAnyMasterId(ctx, SHOUKAKU) && hasAnyMasterId(ctx, ZUIKAKU) && cnt(s, 'DD') >= 2,
        ),
        fixed('E', 'BB >= 1 or CV(B) >= 1 routes to E', (s) => s.bbClassCount >= 1 || s.heavyCarrierCount >= 1),
        fixed('D', '2CVL + DD >= 2 routes to D', (s) => cnt(s, 'CVL') === 2 && cnt(s, 'DD') >= 2),
        fixed('D', '1CVL + CA(V) >= 1 + DD >= 2 routes to D', (s) => cnt(s, 'CVL') === 1 && s.caClassCount >= 1 && cnt(s, 'DD') >= 2),
        always('E', 'Otherwise routes to E'),
      ],
    },
    D: {
      id: 'D',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed(
          'G',
          'Shouhou + Yuubari + 2DD + (2CA or 2AO) routes to resource G',
          (s, ctx) =>
            hasAnyMasterId(ctx, SHOUHOU) &&
            hasAnyMasterId(ctx, YUUBARI) &&
            cnt(s, 'DD') === 2 &&
            (cnt(s, 'CA') === 2 || cnt(s, 'AO') === 2),
        ),
        fixed(
          'G',
          'Shouhou + 3DD + (1CA+1(CL+AO) or 2AO) routes to resource G',
          (s, ctx) =>
            hasAnyMasterId(ctx, SHOUHOU) &&
            cnt(s, 'DD') === 3 &&
            ((cnt(s, 'CA') === 1 && cnt(s, 'CL') + cnt(s, 'AO') === 1) || cnt(s, 'AO') === 2),
        ),
        fixed(
          'G',
          'Yuubari special light comp routes to resource G',
          (s, ctx) =>
            hasAnyMasterId(ctx, YUUBARI) &&
            (cnt(s, 'DD') === 5 ||
              (cnt(s, 'DD') === 4 && cnt(s, 'AO') === 1) ||
              (cnt(s, 'DD') === 3 && cnt(s, 'AO') === 2) ||
              (cnt(s, 'DD') === 2 && cnt(s, 'AO') === 2 && cnt(s, 'CA') === 1) ||
              (cnt(s, 'DD') === 2 && cnt(s, 'AO') === 1 && cnt(s, 'CA') === 2)),
        ),
        always('F', 'Otherwise routes to F'),
      ],
    },
    E: {
      id: 'E',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('F')],
    },
    F: {
      id: 'F',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        los(
          2,
          63,
          70,
          'I',
          'H',
          'BB+CV(B) >= 5: Cn=2 LoS >= 70 routes to air-battle I (< 63 off-routes to H)',
          (s) => s.bbClassCount + s.heavyCarrierCount >= 5,
        ),
        fixed(
          'H',
          'BB >= 3 or CV+CVL >= 3 with Cn=2 LoS < 63 off-routes to H',
          (s, ctx) => (s.bbClassCount >= 3 || s.cvClassCount >= 3) && (ctx.losByCn[2] ?? 0) < 63,
        ),
        random(
          [{ to: 'H', weight: 34 }, { to: 'I', weight: 33 }, { to: 'O', weight: 33 }],
          'BB >= 3 or CV+CVL >= 3 with Cn=2 LoS in [63, 70): 34% H / 33% I / 33% O',
          (s, ctx) => (s.bbClassCount >= 3 || s.cvClassCount >= 3) && (ctx.losByCn[2] ?? 0) < 70,
        ),
        random(
          [{ to: 'I', weight: 65 }, { to: 'O', weight: 35 }],
          'BB >= 3 or CV+CVL >= 3 with Cn=2 LoS >= 70: 65% I / 35% O',
          (s) => s.bbClassCount >= 3 || s.cvClassCount >= 3,
        ),
        los(2, 63, 70, 'O', 'H', 'Cn=2 LoS >= 70 routes to boss O (< 63 off-routes to H)'),
      ],
    },
    G: {
      id: 'G',
      kind: 'resource',
      branches: [
        random(
          [{ to: 'J', weight: 55 }, { to: 'L', weight: 45 }],
          'Shouhou + Yuubari: 55% J / 45% L',
          (_s, ctx) => hasAnyMasterId(ctx, SHOUHOU) && hasAnyMasterId(ctx, YUUBARI),
        ),
        random([{ to: 'J', weight: 85 }, { to: 'L', weight: 15 }], 'Otherwise 85% J / 15% L'),
      ],
    },
    H: { id: 'H', kind: 'empty' },
    I: {
      id: 'I',
      kind: 'air-battle',
      defaultFormation: 3,
      branches: [always('O')],
    },
    J: {
      id: 'J',
      kind: 'resource',
      branches: [always('L')],
    },
    K: {
      id: 'K',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('O')],
    },
    L: {
      id: 'L',
      kind: 'air-raid',
      defaultFormation: 3,
      branches: [
        random(
          [{ to: 'K', weight: 50 }, { to: 'N', weight: 50 }],
          'No Shouhou/Yuubari and Fast+: 50% K / 50% N',
          (s, ctx) => !hasAnyMasterId(ctx, SHOUHOU) && !hasAnyMasterId(ctx, YUUBARI) && s.isFastPlus,
        ),
        random(
          [{ to: 'M', weight: 50 }, { to: 'N', weight: 50 }],
          'No Shouhou/Yuubari and Cn=2 LoS < 60: 50% M / 50% N',
          (_s, ctx) => !hasAnyMasterId(ctx, SHOUHOU) && !hasAnyMasterId(ctx, YUUBARI) && (ctx.losByCn[2] ?? 0) < 60,
        ),
        random(
          [{ to: 'K', weight: 34 }, { to: 'M', weight: 33 }, { to: 'N', weight: 33 }],
          'No Shouhou/Yuubari and Cn=2 LoS in [60, 62): 34% K / 33% M / 33% N',
          (_s, ctx) => !hasAnyMasterId(ctx, SHOUHOU) && !hasAnyMasterId(ctx, YUUBARI) && (ctx.losByCn[2] ?? 0) < 62,
        ),
        random(
          [{ to: 'K', weight: 50 }, { to: 'N', weight: 50 }],
          'No Shouhou/Yuubari and Cn=2 LoS >= 62: 50% K / 50% N',
          (_s, ctx) => !hasAnyMasterId(ctx, SHOUHOU) && !hasAnyMasterId(ctx, YUUBARI),
        ),
        fixed('K', 'Fast+ with Shouhou or Yuubari routes to K', (s) => s.isFastPlus),
        los(2, 60, 62, 'K', 'M', 'Shouhou/Yuubari Cn=2 LoS >= 62 routes to K (< 60 to M)'),
      ],
    },
    M: {
      id: 'M',
      kind: 'maelstrom',
      branches: [always('K')],
    },
    N: { id: 'N', kind: 'empty' },
    O: { id: 'O', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_5_3: MapRoutingDef = {
  mapId: '5-3',
  name: 'Savo Island Offing',
  world: 5,
  startNode: 'START',
  bossNodes: ['Q'],
  notes: 'Fast 1CL + 2DD + 3CA(V) (or Fast+ fleet) routes D-G-I-O-K-E-Q.',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        fixed('D', 'Fast+ fleet routes directly to D', (s) => s.isFastPlus),
        fixed('C', 'Capital >= 3 or (Capital == 2 and Slow) routes to C', (s) => s.capitalShipCount >= 3 || (s.capitalShipCount === 2 && !s.isFast)),
        random([{ to: 'D', weight: 60 }, { to: 'C', weight: 40 }], 'Submarine >= 1: 60% D / 40% C', (s) => s.subCount >= 1),
        always('D', 'Otherwise routes to D'),
      ],
    },
    A: { id: 'A', kind: 'empty' },
    B: {
      id: 'B',
      kind: 'empty',
      branches: [random([{ to: 'A', weight: 65 }, { to: 'F', weight: 35 }], '65% A / 35% F')],
    },
    C: {
      id: 'C',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('D')],
    },
    D: {
      id: 'D',
      kind: 'empty',
      branches: [always('G')],
    },
    E: {
      id: 'E',
      kind: 'empty',
      branches: [
        random(
          [{ to: 'B', weight: 50 }, { to: 'Q', weight: 50 }],
          'Submarine >= 1 or (Capital >= 1 and DD <= 1): 50% B / 50% Q',
          (s) => s.subCount >= 1 || (s.capitalShipCount >= 1 && cnt(s, 'DD') <= 1),
        ),
        fixed('Q', 'CL >= 1, CA(V) >= 4, or DD >= 4 routes to boss Q', (s) => cnt(s, 'CL') >= 1 || s.caClassCount >= 4 || cnt(s, 'DD') >= 4),
        random([{ to: 'B', weight: 50 }, { to: 'Q', weight: 50 }], 'Otherwise 50% B / 50% Q'),
      ],
    },
    F: { id: 'F', kind: 'resource' },
    G: {
      id: 'G',
      kind: 'empty',
      branches: [
        fixed('J', 'BBV >= 1, CV(B) >= 1, or Sub >= 1 routes to night node J', (s) => cnt(s, 'BBV') >= 1 || s.heavyCarrierCount >= 1 || s.subCount >= 1),
        fixed('I', 'DD == 0 or CVL >= 2 routes to night node I', (s) => cnt(s, 'DD') === 0 || cnt(s, 'CVL') >= 2),
        fixed('J', 'CVL == 1 routes to night node J', (s) => cnt(s, 'CVL') === 1),
        fixed('I', 'DD == 1 routes to night node I', (s) => cnt(s, 'DD') === 1),
        fixed('J', 'BB >= 2 routes to night node J', (s) => cnt(s, 'BB') >= 2),
        always('I', 'Otherwise routes to night node I'),
      ],
    },
    H: {
      id: 'H',
      kind: 'resource',
      branches: [always('E')],
    },
    I: {
      id: 'I',
      kind: 'night',
      defaultFormation: 6,
      branches: [
        fixed('J', 'CVL >= 1 or BB >= 3 routes to J', (s) => cnt(s, 'CVL') >= 1 || s.bbClassCount >= 3),
        fixed('O', 'DD >= 3 or (CL >= 1 and DD >= 2) routes to O', (s) => cnt(s, 'DD') >= 3 || (cnt(s, 'CL') >= 1 && cnt(s, 'DD') >= 2)),
        fixed('J', 'BB >= 2 routes to J', (s) => s.bbClassCount >= 2),
        fixed('O', 'DD >= 2 routes to O', (s) => cnt(s, 'DD') >= 2),
        fixed(
          'O',
          '1CL + 4CA(V) + (CL+CA+DD==6) routes to O',
          (s) => cnt(s, 'CL') >= 1 && s.caClassCount >= 4 && s.caClassCount + cnt(s, 'CL') + cnt(s, 'DD') === 6,
        ),
        random([{ to: 'O', weight: 50 }, { to: 'J', weight: 50 }], 'Otherwise 50% O / 50% J'),
      ],
    },
    J: {
      id: 'J',
      kind: 'night',
      defaultFormation: 6,
      branches: [
        random([{ to: 'L', weight: 34 }, { to: 'M', weight: 33 }, { to: 'N', weight: 33 }], 'Submarine >= 1: 34% L / 33% M / 33% N', (s) => s.subCount >= 1),
        fixed('M', 'Capital >= 4, CV(B) >= 1, or CVL >= 2 routes to M', (s) => s.capitalShipCount >= 4 || s.heavyCarrierCount >= 1 || cnt(s, 'CVL') >= 2),
        fixed('N', 'CVL == 1 and BB >= 2 routes to N', (s) => cnt(s, 'CVL') === 1 && cnt(s, 'BB') >= 2),
        random([{ to: 'L', weight: 50 }, { to: 'N', weight: 50 }], 'CVL == 1 and BBV >= 1: 50% L / 50% N', (s) => cnt(s, 'CVL') === 1 && cnt(s, 'BBV') >= 1),
        fixed(
          'L',
          'CVL == 1 and (DD >= 3 or (CL >= 1 and DD >= 2) or (CA(V) == 3 and DD == 2)) routes to L',
          (s) =>
            cnt(s, 'CVL') === 1 &&
            (cnt(s, 'DD') >= 3 || (cnt(s, 'CL') >= 1 && cnt(s, 'DD') >= 2) || (s.caClassCount === 3 && cnt(s, 'DD') === 2)),
        ),
        random([{ to: 'L', weight: 50 }, { to: 'N', weight: 50 }], 'Otherwise 50% L / 50% N'),
      ],
    },
    K: {
      id: 'K',
      kind: 'night',
      defaultFormation: 6,
      branches: [
        fixed(
          'H',
          'High escort/support comp detours through resource H',
          (s) =>
            cnt(s, 'DD') >= 4 ||
            (cnt(s, 'DD') === 3 && cnt(s, 'CL') === 1) ||
            (cnt(s, 'DD') >= 2 &&
              (s.isFastPlus ||
                cnt(s, 'BBV') >= 1 ||
                cnt(s, 'AO') >= 1 ||
                cnt(s, 'AS') >= 1 ||
                s.shipsWithDrums >= 2 ||
                (s.shipsWithDaihatsu ?? 0) >= 2)),
        ),
        always('E', 'Otherwise routes directly to E'),
      ],
    },
    L: {
      id: 'L',
      kind: 'maelstrom',
      branches: [always('O')],
    },
    M: { id: 'M', kind: 'battle', defaultFormation: 1 },
    N: {
      id: 'N',
      kind: 'night',
      defaultFormation: 6,
      branches: [always('O')],
    },
    O: {
      id: 'O',
      kind: 'empty',
      isActiveBranch: true,
      branches: [always('K', 'Active branch chooses K')],
    },
    P: {
      id: 'P',
      kind: 'night',
      defaultFormation: 6,
      branches: [always('K')],
    },
    Q: { id: 'Q', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_5_4: MapRoutingDef = {
  mapId: '5-4',
  name: 'Salmon Sea Area',
  world: 5,
  startNode: 'START',
  bossNodes: ['P'],
  notes: 'Fast middle/south route A-F-H-I-J-M-P uses Cn=2 LoS >= 45; north route B-C-G-L-P uses Cn=2 LoS >= 60.',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        fixed('B', 'CV+CVL >= 1 routes north to B', (s) => s.cvClassCount >= 1),
        fixed('A', 'BB >= 3 or CA(V) >= 5 routes south to A', (s) => s.bbClassCount >= 3 || s.caClassCount >= 5),
        fixed(
          'B',
          'Drum+Daihatsu ships >= 5, DD >= 4, or (CL == 1 and DD >= 3) routes to B',
          (s) => s.shipsWithDrums + (s.shipsWithDaihatsu ?? 0) >= 5 || cnt(s, 'DD') >= 4 || (cnt(s, 'CL') === 1 && cnt(s, 'DD') >= 3),
        ),
        always('A', 'Otherwise routes to A'),
      ],
    },
    A: {
      id: 'A',
      kind: 'empty',
      branches: [
        fixed(
          'D',
          'Sub >= 1, BB >= 5, DD >= 2, or CA(V) >= 3 routes to maelstrom D',
          (s) => s.subCount >= 1 || s.bbClassCount >= 5 || cnt(s, 'DD') >= 2 || s.caClassCount >= 3,
        ),
        always('F', 'Otherwise routes to night node F'),
      ],
    },
    B: {
      id: 'B',
      kind: 'empty',
      branches: [
        fixed('C', 'CV+CVL >= 1 or Sub >= 1 routes to C', (s) => s.cvClassCount >= 1 || s.subCount >= 1),
        fixed('D', 'Slow fleet with BB >= 1 routes to D', (s) => s.bbClassCount >= 1 && !s.isFast),
        fixed('D', 'BBV+BB >= 2 routes to D', (s) => cnt(s, 'BBV') + cnt(s, 'BB') >= 2),
        fixed('E', 'Fast+, (CL == 1 and DD >= 3), or DD >= 4 routes to E', (s) => s.isFastPlus || (cnt(s, 'CL') === 1 && cnt(s, 'DD') >= 3) || cnt(s, 'DD') >= 4),
        fixed('D', 'DD == 0 routes to D', (s) => cnt(s, 'DD') === 0),
        random([{ to: 'D', weight: 50 }, { to: 'E', weight: 50 }], 'Otherwise 50% D / 50% E'),
      ],
    },
    C: {
      id: 'C',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('G')],
    },
    D: {
      id: 'D',
      kind: 'maelstrom',
      branches: [
        fixed('F', 'Sub >= 1, BB >= 2, or BB class >= 3 routes to F', (s) => s.subCount >= 1 || cnt(s, 'BB') >= 2 || s.bbClassCount >= 3),
        fixed('E', 'DD >= 2 routes to E', (s) => cnt(s, 'DD') >= 2),
        always('F', 'Otherwise routes to F'),
      ],
    },
    E: {
      id: 'E',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('H')],
    },
    F: {
      id: 'F',
      kind: 'night',
      defaultFormation: 6,
      branches: [always('H')],
    },
    G: {
      id: 'G',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('K', 'Sub >= 1 or BB >= 4 routes to maelstrom K', (s) => s.subCount >= 1 || s.bbClassCount >= 4),
        fixed('L', 'CV(B) <= 2 routes to L', (s) => s.heavyCarrierCount <= 2),
        random([{ to: 'K', weight: 70 }, { to: 'L', weight: 30 }], 'Otherwise 70% K / 30% L'),
      ],
    },
    H: {
      id: 'H',
      kind: 'night',
      defaultFormation: 6,
      branches: [always('I')],
    },
    I: {
      id: 'I',
      kind: 'resource',
      branches: [always('J')],
    },
    J: {
      id: 'J',
      kind: 'night',
      defaultFormation: 6,
      branches: [always('M')],
    },
    K: {
      id: 'K',
      kind: 'maelstrom',
      branches: [always('L')],
    },
    L: {
      id: 'L',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('P', 'Fast+ fleet routes directly to boss P', (s) => s.isFastPlus),
        fixed(
          'N',
          'BB+CV(B) >= 5 and Cn=2 LoS < 56 off-routes to N',
          (s, ctx) => s.bbClassCount + s.heavyCarrierCount >= 5 && (ctx.losByCn[2] ?? 0) < 56,
        ),
        random(
          [{ to: 'N', weight: 50 }, { to: 'P', weight: 50 }],
          'BB+CV(B) >= 5 and Cn=2 LoS >= 56: 50% N / 50% P',
          (s) => s.bbClassCount + s.heavyCarrierCount >= 5,
        ),
        los(2, 56, 60, 'P', 'N', 'Cn=2 LoS >= 60 routes to boss P (< 56 off-routes to N)'),
      ],
    },
    M: {
      id: 'M',
      kind: 'empty',
      branches: [
        fixed('P', 'Fast+ fleet routes directly to boss P', (s) => s.isFastPlus),
        fixed('O', 'Submarine >= 1 and Cn=2 LoS < 41 off-routes to O', (s, ctx) => s.subCount >= 1 && (ctx.losByCn[2] ?? 0) < 41),
        random(
          [{ to: 'O', weight: 65 }, { to: 'P', weight: 35 }],
          'Submarine >= 1 and Cn=2 LoS in [41, 45): 65% O / 35% P',
          (s, ctx) => s.subCount >= 1 && (ctx.losByCn[2] ?? 0) < 45,
        ),
        random(
          [{ to: 'P', weight: 70 }, { to: 'O', weight: 30 }],
          'Submarine >= 1 and Cn=2 LoS >= 45: 70% P / 30% O',
          (s) => s.subCount >= 1,
        ),
        los(2, 41, 45, 'P', 'O', 'Cn=2 LoS >= 45 routes to boss P (< 41 off-routes to O)'),
      ],
    },
    N: { id: 'N', kind: 'empty' },
    O: { id: 'O', kind: 'empty' },
    P: { id: 'P', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_5_5: MapRoutingDef = {
  mapId: '5-5',
  name: 'Salmon Sea Area Northern Offing',
  world: 5,
  startNode: 'START',
  bossNodes: ['S'],
  notes: 'Central (B-F-D-H-N-O-S) uses Cn=2 LoS >= 66; South (B-F-J-P-S) and North (B-K-P-S) use Cn=2 LoS >= 80.',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        fixed(
          'A',
          'DD >= 4, Drum ships >= 4, or Daihatsu ships >= 4 routes north to A',
          (s) => cnt(s, 'DD') >= 4 || s.shipsWithDrums >= 4 || (s.shipsWithDaihatsu ?? 0) >= 4,
        ),
        always('B', 'Otherwise routes to sub node B'),
      ],
    },
    A: {
      id: 'A',
      kind: 'empty',
      branches: [always('C')],
    },
    B: {
      id: 'B',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed(
          'K',
          'CV(B) >= 3, BB+CLT >= 4, CLT >= 3, or DD <= 1 routes to K',
          (s) => s.heavyCarrierCount >= 3 || s.bbClassCount + cnt(s, 'CLT') >= 4 || cnt(s, 'CLT') >= 3 || cnt(s, 'DD') <= 1,
        ),
        always('F', 'Otherwise routes to active branch F'),
      ],
    },
    C: {
      id: 'C',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('E')],
    },
    D: {
      id: 'D',
      kind: 'maelstrom',
      branches: [always('H')],
    },
    E: {
      id: 'E',
      kind: 'resource',
      branches: [
        fixed('H', 'Fastest or (Fast+ and DD >= 2) routes to H', (s) => s.isFastest || (s.isFastPlus && cnt(s, 'DD') >= 2)),
        always('G', 'Otherwise routes to night node G'),
      ],
    },
    F: {
      id: 'F',
      kind: 'empty',
      isActiveBranch: true,
      branches: [
        fixed(
          'D',
          'No CV(B), BB+CVL <= 2, and DD >= 2 chooses maelstrom D',
          (s) => s.heavyCarrierCount === 0 && s.bbClassCount + cnt(s, 'CVL') <= 2 && cnt(s, 'DD') >= 2,
        ),
        always('J', 'Otherwise chooses J'),
      ],
    },
    G: {
      id: 'G',
      kind: 'night',
      defaultFormation: 6,
      branches: [always('I')],
    },
    H: {
      id: 'H',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('N', 'Fastest fleet routes to N', (s) => s.isFastest),
        fixed('P', 'Capital >= 4 routes to P', (s) => s.capitalShipCount >= 4),
        fixed('L', 'DD <= 1 routes to maelstrom L', (s) => cnt(s, 'DD') <= 1),
        always('N', 'Otherwise routes to N'),
      ],
    },
    I: {
      id: 'I',
      kind: 'empty',
      branches: [
        fixed('L', 'Capital == 3 and DD >= 2 routes to maelstrom L', (s) => s.capitalShipCount === 3 && cnt(s, 'DD') >= 2),
        always('M', 'Otherwise routes to night node M'),
      ],
    },
    J: {
      id: 'J',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('P')],
    },
    K: {
      id: 'K',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('P')],
    },
    L: {
      id: 'L',
      kind: 'maelstrom',
      branches: [always('N')],
    },
    M: {
      id: 'M',
      kind: 'night',
      defaultFormation: 6,
      branches: [
        fixed('O', 'Visited N routes directly to O', (_s, _ctx, visited) => Boolean(visited?.has('N'))),
        fixed('L', 'Capital >= 4 or DD <= 1 routes to maelstrom L', (s) => s.capitalShipCount >= 4 || cnt(s, 'DD') <= 1),
        always('O', 'Otherwise routes to O'),
      ],
    },
    N: {
      id: 'N',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed(
          'O',
          'Visited M, Fast+, or AO >= 1 routes to O',
          (s, _ctx, visited) => Boolean(visited?.has('M')) || s.isFastPlus || cnt(s, 'AO') >= 1,
        ),
        fixed(
          'M',
          'CV(B) >= 1, BB+CVL >= 3, or DD <= 1 routes to night node M',
          (s) => s.heavyCarrierCount >= 1 || s.bbClassCount + cnt(s, 'CVL') >= 3 || cnt(s, 'DD') <= 1,
        ),
        always('O', 'Otherwise routes to O'),
      ],
    },
    O: {
      id: 'O',
      kind: 'empty',
      branches: [
        fixed('S', 'Fast+ fleet routes directly to boss S', (s) => s.isFastPlus),
        fixed('R', 'Submarine >= 1 and Cn=2 LoS < 63 off-routes to R', (s, ctx) => s.subCount >= 1 && (ctx.losByCn[2] ?? 0) < 63),
        random(
          [{ to: 'R', weight: 50 }, { to: 'S', weight: 50 }],
          'Submarine >= 1 and Cn=2 LoS >= 63: 50% R / 50% S',
          (s) => s.subCount >= 1,
        ),
        los(2, 63, 66, 'S', 'R', 'Cn=2 LoS >= 66 routes to boss S (< 63 off-routes to R)'),
      ],
    },
    P: {
      id: 'P',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('S', 'Fastest fleet routes directly to boss S', (s) => s.isFastest),
        random(
          [{ to: 'Q', weight: 50 }, { to: 'S', weight: 50 }],
          'Fast+ with Sub >= 1 or Capital >= 6: 50% Q / 50% S',
          (s) => s.isFastPlus && (s.subCount >= 1 || s.capitalShipCount >= 6),
        ),
        fixed('S', 'Fast+ routes directly to boss S', (s) => s.isFastPlus),
        fixed(
          'Q',
          '(Sub >= 1 or Capital >= 5) and Cn=2 LoS < 73 off-routes to Q',
          (s, ctx) => (s.subCount >= 1 || s.capitalShipCount >= 5) && (ctx.losByCn[2] ?? 0) < 73,
        ),
        random(
          [{ to: 'Q', weight: 35 }, { to: 'S', weight: 65 }],
          '(Sub >= 1 or Capital >= 5) and Cn=2 LoS >= 73: 65% S / 35% Q',
          (s) => s.subCount >= 1 || s.capitalShipCount >= 5,
        ),
        los(2, 73, 80, 'S', 'Q', 'Cn=2 LoS >= 80 routes to boss S (< 73 off-routes to Q)'),
      ],
    },
    Q: { id: 'Q', kind: 'empty' },
    R: { id: 'R', kind: 'empty' },
    S: { id: 'S', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_6_1: MapRoutingDef = {
  mapId: '6-1',
  name: 'Central Sea Patrol',
  world: 6,
  startNode: 'START',
  bossNodes: ['K'],
  notes: 'Taigei/AS + 3SS(V) + CL + DD (or 6SS / AS+5SS) takes C/A-F-G-H-K with Cn=4 LoS >= 36 (or >= 25 with AS).',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        fixed('B', 'Capital+CA(V) >= 3 or BB >= 2 off-routes to B', (s) => s.capitalShipCount + s.caClassCount >= 3 || s.bbClassCount >= 2),
        fixed('A', 'Pure submarine fleet (Sub >= 3) routes to A', (s) => s.subCount >= 3 && s.subCount === s.shipCount),
        fixed('A', 'AS + Sub >= 3 only routes to A', (s) => cnt(s, 'AS') === 1 && s.subCount >= 3 && cnt(s, 'AS') + s.subCount === s.shipCount),
        fixed(
          'A',
          'AS + 3SS + 2DD (6 ships) routes to A',
          (s) => cnt(s, 'AS') === 1 && s.subCount === 3 && cnt(s, 'DD') === 2 && s.shipCount === 6,
        ),
        fixed(
          'A',
          'AS + 4SS + 1(CL+DD) (6 ships) routes to A',
          (s) => cnt(s, 'AS') === 1 && s.subCount === 4 && cnt(s, 'CL') + cnt(s, 'DD') === 1 && s.shipCount === 6,
        ),
        fixed('B', 'CL+DD == 0 off-routes to B', (s) => cnt(s, 'CL') + cnt(s, 'DD') === 0),
        always('C', 'Otherwise routes to C'),
      ],
    },
    A: {
      id: 'A',
      kind: 'empty',
      branches: [
        fixed('F', 'AS >= 1 skips D directly to F', (s) => cnt(s, 'AS') >= 1),
        always('D', 'Otherwise routes through D'),
      ],
    },
    B: { id: 'B', kind: 'empty' },
    C: {
      id: 'C',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('F')],
    },
    D: {
      id: 'D',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('F')],
    },
    E: { id: 'E', kind: 'empty' },
    F: {
      id: 'F',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('G')],
    },
    G: {
      id: 'G',
      kind: 'empty',
      branches: [
        fixed('I', 'Sub <= 2 or Capital+CA(V) >= 2 off-routes to I', (s) => s.subCount <= 2 || s.capitalShipCount + s.caClassCount >= 2),
        los(4, 12, 16, 'H', 'I', 'AS >= 1: Cn=4 LoS >= 16 routes to H (< 12 to I)', (s) => cnt(s, 'AS') >= 1),
        fixed('I', 'Cn=4 LoS < 12 off-routes to I', (_s, ctx) => (ctx.losByCn[4] ?? 0) < 12),
        random([{ to: 'H', weight: 50 }, { to: 'I', weight: 50 }], 'Cn=4 LoS in [12, 16): 50% H / 50% I', (_s, ctx) => (ctx.losByCn[4] ?? 0) < 16),
        random([{ to: 'H', weight: 85 }, { to: 'I', weight: 15 }], 'Cn=4 LoS >= 16: 85% H / 15% I'),
      ],
    },
    H: {
      id: 'H',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('E', 'Cn=4 LoS < 20 off-routes to E', (_s, ctx) => (ctx.losByCn[4] ?? 0) < 20),
        los(4, 20, 25, 'K', 'E', 'AS >= 1: Cn=4 LoS >= 25 routes to boss K (< 20 to E)', (s) => cnt(s, 'AS') >= 1),
        random(
          [{ to: 'E', weight: 34 }, { to: 'J', weight: 33 }, { to: 'K', weight: 33 }],
          'Cn=4 LoS in [20, 25): 34% E / 33% J / 33% K',
          (_s, ctx) => (ctx.losByCn[4] ?? 0) < 25,
        ),
        los(4, 25, 36, 'K', 'J', 'Cn=4 LoS >= 36 routes to boss K (< 25 off-routes to J)'),
      ],
    },
    I: { id: 'I', kind: 'battle', defaultFormation: 1 },
    J: { id: 'J', kind: 'battle', defaultFormation: 1 },
    K: { id: 'K', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_6_2: MapRoutingDef = {
  mapId: '6-2',
  name: 'MS Islands Offing',
  world: 6,
  startNode: 'START',
  bossNodes: ['K'],
  notes: '2BB/CV <= 2 + 2DD takes C-E-I-K with Cn=3 LoS >= 40 (or C-E-J-K with Cn=3 LoS >= 50).',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        fixed('B', 'CL+DD >= 4 routes to B', (s) => cnt(s, 'CL') + cnt(s, 'DD') >= 4),
        fixed(
          'B',
          'BBV+CAV+AV+LHA <= 1, Sub <= 4, and Capital >= 5 routes to B',
          (s) => cnt(s, 'BBV') + cnt(s, 'CAV') + cnt(s, 'AV') + cnt(s, 'LHA') <= 1 && s.subCount <= 4 && s.capitalShipCount >= 5,
        ),
        random(
          [{ to: 'B', weight: 65 }, { to: 'C', weight: 35 }],
          'BBV+CAV+AV+LHA <= 1, Sub <= 4, and Capital == 4: 65% B / 35% C',
          (s) => cnt(s, 'BBV') + cnt(s, 'CAV') + cnt(s, 'AV') + cnt(s, 'LHA') <= 1 && s.subCount <= 4 && s.capitalShipCount === 4,
        ),
        always('C', 'Otherwise routes to C'),
      ],
    },
    A: { id: 'A', kind: 'empty' },
    B: {
      id: 'B',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('D', 'CL+DD >= 5 routes to maelstrom D', (s) => cnt(s, 'CL') + cnt(s, 'DD') >= 5),
        random(
          [{ to: 'C', weight: 70 }, { to: 'D', weight: 30 }],
          'CV+CVL <= 2 and BB == 0: 70% C / 30% D',
          (s) => s.cvClassCount <= 2 && s.bbClassCount === 0,
        ),
        always('C', 'Otherwise routes to C'),
      ],
    },
    C: {
      id: 'C',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed(
          'A',
          '6SS, Capital >= 5, Capital+CA(V) == 6, or Capital+Sub == 6 off-routes to A',
          (s) =>
            s.subCount === 6 ||
            s.capitalShipCount >= 5 ||
            s.capitalShipCount + s.caClassCount === 6 ||
            s.capitalShipCount + s.subCount === 6,
        ),
        fixed('E', 'Capital <= 2 routes to E', (s) => s.capitalShipCount <= 2),
        always('D', 'Otherwise routes to maelstrom D'),
      ],
    },
    D: {
      id: 'D',
      kind: 'maelstrom',
      branches: [
        fixed('F', 'DD <= 2, Capital >= 1, or CL+DD <= 4 routes to F', (s) => cnt(s, 'DD') <= 2 || s.capitalShipCount >= 1 || cnt(s, 'CL') + cnt(s, 'DD') <= 4),
        always('H', 'Otherwise routes to H'),
      ],
    },
    E: {
      id: 'E',
      kind: 'empty',
      branches: [
        fixed('F', 'BB >= 2, CV+CVL >= 2, or DD <= 1 routes to F', (s) => s.bbClassCount >= 2 || s.cvClassCount >= 2 || cnt(s, 'DD') <= 1),
        los(3, 43, 50, 'J', 'I', 'Cn=3 LoS >= 50 routes to J (< 43 routes to I)'),
      ],
    },
    F: {
      id: 'F',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('I')],
    },
    G: { id: 'G', kind: 'empty' },
    H: {
      id: 'H',
      kind: 'battle',
      defaultFormation: 1,
      branches: [los(3, 28, 32, 'K', 'G', 'Cn=3 LoS >= 32 routes to boss K (< 28 off-routes to G)')],
    },
    I: {
      id: 'I',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('G', 'Submarine >= 4 off-routes to G', (s) => s.subCount >= 4),
        los(3, 35, 40, 'K', 'G', 'Cn=3 LoS >= 40 routes to boss K (< 35 off-routes to G)'),
      ],
    },
    J: {
      id: 'J',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('K')],
    },
    K: { id: 'K', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_6_3: MapRoutingDef = {
  mapId: '6-3',
  name: 'Guano Atoll Offing',
  world: 6,
  startNode: 'START',
  bossNodes: ['J'],
  notes: '1AV + 1CL + 4DD skips F (A-C-E-G-H-J); 1AV + 2CL + 3DD passes through F (A-C-E-F-G-H-J); Cn=3 LoS >= 38.',
  canSortie: (s) =>
    cnt(s, 'AV') + cnt(s, 'CL') + cnt(s, 'CT') + cnt(s, 'DD') === s.shipCount &&
    cnt(s, 'AV') >= 1 &&
    cnt(s, 'AV') <= 2 &&
    cnt(s, 'CL') + cnt(s, 'CT') >= 1 &&
    cnt(s, 'CL') + cnt(s, 'CT') <= 3 &&
    cnt(s, 'DD') >= 1,
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [always('A')],
    },
    A: {
      id: 'A',
      kind: 'empty',
      isActiveBranch: true,
      branches: [always('C', 'Active branch chooses C')],
    },
    B: {
      id: 'B',
      kind: 'sub',
      defaultFormation: 5,
      branches: [always('D')],
    },
    C: {
      id: 'C',
      kind: 'sub',
      defaultFormation: 5,
      branches: [always('E')],
    },
    D: {
      id: 'D',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('E')],
    },
    E: {
      id: 'E',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('G', 'AV <= 1, CL <= 1, and DD >= 3 skips F directly to resource G', (s) => cnt(s, 'AV') <= 1 && cnt(s, 'CL') <= 1 && cnt(s, 'DD') >= 3),
        random([{ to: 'F', weight: 60 }, { to: 'G', weight: 40 }], 'AV <= 1 and CL <= 2: 60% F / 40% G', (s) => cnt(s, 'AV') <= 1 && cnt(s, 'CL') <= 2),
        always('F', 'Otherwise routes through F'),
      ],
    },
    F: {
      id: 'F',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('H')],
    },
    G: {
      id: 'G',
      kind: 'resource',
      branches: [always('H')],
    },
    H: {
      id: 'H',
      kind: 'resource',
      branches: [los(3, 36, 38, 'J', 'I', 'Cn=3 LoS >= 38 routes to boss J (< 36 off-routes to I)')],
    },
    I: { id: 'I', kind: 'empty' },
    J: { id: 'J', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_6_4: MapRoutingDef = {
  mapId: '6-4',
  name: 'Central Base Air Force',
  world: 6,
  startNode: 'START',
  bossNodes: ['N'],
  notes: 'Left start: Nagato K2 + Mutsu K2 + Akitsushima/AV + CL/DD takes B/A-D-C-F-N; Right start takes M-K-J-I-N.',
  canSortie: (s) => s.bbClassCount <= 2 && s.cvClassCount <= 2,
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        fixed(
          'M',
          'LHA >= 1, CV+CVL >= 1, BB >= 2 without Nagato K2 + Mutsu K2, or CAV >= 3 starts right at M',
          (s, ctx) =>
            cnt(s, 'LHA') >= 1 ||
            s.cvClassCount >= 1 ||
            (s.bbClassCount >= 2 && !(hasAnyMasterId(ctx, NAGATO_K2) && hasAnyMasterId(ctx, MUTSU_K2))) ||
            cnt(s, 'CAV') >= 3,
        ),
        fixed(
          'B',
          'Fast with (CL flagship + 3DD) or DD >= 4 starts at B',
          (s) => s.isFast && ((s.flagshipType === 'CL' && cnt(s, 'DD') === 3) || cnt(s, 'DD') >= 4),
        ),
        fixed('A', 'DD >= 2 starts at A', (s) => cnt(s, 'DD') >= 2),
        always('M', 'Otherwise starts right at M'),
      ],
    },
    A: {
      id: 'A',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed(
          'D',
          'Akitsushima with (CAV == 1, CL >= 1, or DD >= 3) routes to D',
          (s, ctx) => hasAnyMasterId(ctx, AKITSUSHIMA) && (cnt(s, 'CAV') === 1 || cnt(s, 'CL') >= 1 || cnt(s, 'DD') >= 3),
        ),
        fixed('E', 'BB >= 1 or Slow routes to E', (s) => s.bbClassCount >= 1 || !s.isFast),
        fixed('D', 'CL flagship or DD >= 3 routes to D', (s) => s.flagshipType === 'CL' || cnt(s, 'DD') >= 3),
        always('E', 'Otherwise routes to E'),
      ],
    },
    B: {
      id: 'B',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('D')],
    },
    C: {
      id: 'C',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('F')],
    },
    D: {
      id: 'D',
      kind: 'air-raid',
      defaultFormation: 3,
      branches: [always('C')],
    },
    E: {
      id: 'E',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed(
          'D',
          'Akitsushima, Kisaragi, or (CA(V) <= 1, CL >= 1, Fast) routes to D',
          (s, ctx) =>
            hasAnyMasterId(ctx, AKITSUSHIMA) ||
            hasAnyMasterId(ctx, KISARAGI) ||
            (s.caClassCount <= 1 && cnt(s, 'CL') >= 1 && s.isFast),
        ),
        always('G', 'Otherwise detours through air-raid G'),
      ],
    },
    F: {
      id: 'F',
      kind: 'air-raid',
      defaultFormation: 3,
      branches: [always('N')],
    },
    G: {
      id: 'G',
      kind: 'air-raid',
      defaultFormation: 3,
      branches: [always('D')],
    },
    H: {
      id: 'H',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('J')],
    },
    I: {
      id: 'I',
      kind: 'air-raid',
      defaultFormation: 3,
      branches: [always('N')],
    },
    J: {
      id: 'J',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('L', 'CL == 0 or DD <= 1 detours through L', (s) => cnt(s, 'CL') === 0 || cnt(s, 'DD') <= 1),
        fixed('N', 'LHA >= 1 routes directly to boss N', (s) => cnt(s, 'LHA') >= 1),
        fixed('L', 'CV+CVL >= 2 and (Slow or BB >= 1) detours through L', (s) => s.cvClassCount >= 2 && (!s.isFast || s.bbClassCount >= 1)),
        always('I', 'Otherwise routes to air-raid I'),
      ],
    },
    K: {
      id: 'K',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('H', 'BB >= 2 or BB+CA(V) >= 3 routes to H', (s) => s.bbClassCount >= 2 || s.bbClassCount + s.caClassCount >= 3),
        fixed('J', 'DD >= 2 routes to J', (s) => cnt(s, 'DD') >= 2),
        always('H', 'Otherwise routes to H'),
      ],
    },
    L: {
      id: 'L',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('I')],
    },
    M: {
      id: 'M',
      kind: 'sub',
      defaultFormation: 5,
      branches: [always('K')],
    },
    N: { id: 'N', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_6_5: MapRoutingDef = {
  mapId: '6-5',
  name: 'KW Atoll Offing',
  world: 6,
  startNode: 'START',
  bossNodes: ['M'],
  notes: 'North (1BB+2CV+1CA+1CL+1DD): A-C-D-G-M (Cn=3 LoS >= 50); South (1BB+1CAV+1CLT+1CL+2DD): B-F-I-J-M (Cn=3 LoS >= 35).',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        fixed(
          'A',
          'CL == 0, CV+CVL >= 1, CLT >= 1, or BB >= 4 starts north at A',
          (s) => cnt(s, 'CL') === 0 || s.cvClassCount >= 1 || cnt(s, 'CLT') >= 1 || s.bbClassCount >= 4,
        ),
        always('B', 'Otherwise starts south at sub node B'),
      ],
    },
    A: {
      id: 'A',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('C')],
    },
    B: {
      id: 'B',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed('C', 'BB >= 3 or DD <= 1 routes to C', (s) => s.bbClassCount >= 3 || cnt(s, 'DD') <= 1),
        always('F', 'Otherwise routes to F'),
      ],
    },
    C: {
      id: 'C',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed(
          'E',
          'DD == 0, CLT >= 2, Capital >= 4, or Capital+CA(V) >= 5 routes to sub node E',
          (s) => cnt(s, 'DD') === 0 || cnt(s, 'CLT') >= 2 || s.capitalShipCount >= 4 || s.capitalShipCount + s.caClassCount >= 5,
        ),
        always('D', 'Otherwise routes to D'),
      ],
    },
    D: {
      id: 'D',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('G')],
    },
    E: {
      id: 'E',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed('H', 'CV+CVL >= 1, CL >= 1, and DD >= 1 routes to air-raid H', (s) => s.cvClassCount >= 1 && cnt(s, 'CL') >= 1 && cnt(s, 'DD') >= 1),
        always('I', 'Otherwise routes to I'),
      ],
    },
    F: {
      id: 'F',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('I')],
    },
    G: {
      id: 'G',
      kind: 'air-raid',
      defaultFormation: 3,
      branches: [los(3, 45, 50, 'M', 'K', 'Cn=3 LoS >= 50 routes to boss M (< 45 off-routes to K)')],
    },
    H: {
      id: 'H',
      kind: 'air-raid',
      defaultFormation: 3,
      branches: [always('G')],
    },
    I: {
      id: 'I',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('H', 'CL == 0 routes to air-raid H', (s) => cnt(s, 'CL') === 0),
        fixed('J', 'DD >= 2 routes to night node J', (s) => cnt(s, 'DD') >= 2),
        fixed(
          'J',
          'BB == 0, CV+CA(V) <= 4, CV+CVL <= 2, and CA(V) <= 4 routes to night node J',
          (s) => s.bbClassCount === 0 && s.cvClassCount + s.caClassCount <= 4 && s.cvClassCount <= 2 && s.caClassCount <= 4,
        ),
        always('H', 'Otherwise routes to air-raid H'),
      ],
    },
    J: {
      id: 'J',
      kind: 'night',
      defaultFormation: 6,
      branches: [los(3, 30, 35, 'M', 'L', 'Cn=3 LoS >= 35 routes to boss M (< 30 off-routes to L)')],
    },
    K: { id: 'K', kind: 'empty' },
    L: { id: 'L', kind: 'empty' },
    M: { id: 'M', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_7_1: MapRoutingDef = {
  mapId: '7-1',
  name: 'Brunei Anchorage Offing',
  world: 7,
  startNode: 'START',
  bossNodes: ['K'],
  notes: '1CL + 4DD (5 ships) guarantees shortest boss route D-E-G-H-K.',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        random(
          [{ to: 'B', weight: 50 }, { to: 'D', weight: 50 }],
          'Submarine >= 1 and (Capital >= 1 or ShipCount >= 5): 50% B / 50% D',
          (s) => s.subCount >= 1 && (s.capitalShipCount >= 1 || s.shipCount >= 5),
        ),
        random([{ to: 'B', weight: 34 }, { to: 'D', weight: 33 }, { to: 'F', weight: 33 }], 'Submarine >= 1: 34% B / 33% D / 33% F', (s) => s.subCount >= 1),
        fixed('B', 'Capital >= 1 or ShipCount >= 6 routes to B', (s) => s.capitalShipCount >= 1 || s.shipCount >= 6),
        fixed('D', 'ShipCount == 5 or AO >= 1 routes to sub node D', (s) => s.shipCount === 5 || cnt(s, 'AO') >= 1),
        always('F', 'Otherwise routes to sub node F'),
      ],
    },
    A: {
      id: 'A',
      kind: 'maelstrom',
      branches: [always('C')],
    },
    B: {
      id: 'B',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('A', 'BB+CV(B) >= 1, CVL >= 2, or CA(V) >= 3 routes to maelstrom A', (s) => s.bbClassCount + s.heavyCarrierCount >= 1 || cnt(s, 'CVL') >= 2 || s.caClassCount >= 3),
        fixed('C', 'DD+DE >= 2 routes to C', (s) => s.escortCount >= 2),
        random([{ to: 'A', weight: 50 }, { to: 'C', weight: 50 }], 'Otherwise 50% A / 50% C'),
      ],
    },
    C: {
      id: 'C',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('E')],
    },
    D: {
      id: 'D',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed(
          'E',
          '1CL+4DD, 1DD+3DE, AO+3DE, 5 escorts, or 4 escorts + CT/AO skips C to resource E',
          (s) =>
            (cnt(s, 'CL') === 1 && cnt(s, 'DD') === 4) ||
            (cnt(s, 'DD') >= 1 && cnt(s, 'DE') >= 3) ||
            (cnt(s, 'AO') >= 1 && cnt(s, 'DE') >= 3) ||
            s.escortCount === 5 ||
            (s.escortCount === 4 && (cnt(s, 'CT') >= 1 || cnt(s, 'AO') >= 1)),
        ),
        random(
          [{ to: 'C', weight: 50 }, { to: 'E', weight: 50 }],
          'DD+DE == 4 and AV >= 1: 50% C / 50% E',
          (s) => s.escortCount === 4 && cnt(s, 'AV') >= 1,
        ),
        always('C', 'Otherwise routes through C'),
      ],
    },
    E: {
      id: 'E',
      kind: 'resource',
      branches: [always('G')],
    },
    F: {
      id: 'F',
      kind: 'sub',
      defaultFormation: 5,
      branches: [always('G')],
    },
    G: {
      id: 'G',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('H')],
    },
    H: {
      id: 'H',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed('K', '(CL >= 1 and DD >= 4) or (DD >= 1 and DE >= 3) guarantees boss K', (s) => (cnt(s, 'CL') >= 1 && cnt(s, 'DD') >= 4) || (cnt(s, 'DD') >= 1 && cnt(s, 'DE') >= 3)),
        random([{ to: 'I', weight: 50 }, { to: 'K', weight: 50 }], 'AO >= 1: 50% I / 50% K', (s) => cnt(s, 'AO') >= 1),
        fixed('J', 'Capital >= 2 off-routes to J', (s) => s.capitalShipCount >= 2),
        random([{ to: 'I', weight: 34 }, { to: 'J', weight: 33 }, { to: 'K', weight: 33 }], 'Capital == 1: 34% I / 33% J / 33% K', (s) => s.capitalShipCount === 1),
        random([{ to: 'I', weight: 22 }, { to: 'J', weight: 8 }, { to: 'K', weight: 70 }], 'Otherwise 22% I / 8% J / 70% K'),
      ],
    },
    I: { id: 'I', kind: 'resource' },
    J: { id: 'J', kind: 'empty' },
    K: { id: 'K', kind: 'boss', defaultFormation: 5 },
  },
};

const MAP_7_2: MapRoutingDef = {
  mapId: '7-2',
  name: 'Tawi-Tawi Anchorage Offing',
  world: 7,
  startNode: 'START',
  bossNodes: ['G', 'M'],
  bossNodesByPhase: { 1: ['G'], 2: ['M'] },
  notes: 'Phase 1 (boss G): 4-5 ship ASW fleet C-E-G. Phase 2 (boss M): Fast 1FBB+2CVL+1CL+2DD takes B-C-D-I-M with Cn=4 LoS >= 69.',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        fixed('A', 'DD+DE <= 1 or Sub >= 1 routes to maelstrom A', (s) => s.escortCount <= 1 || s.subCount >= 1),
        fixed(
          'A',
          '6-ship with CV(B) >= 2, BB+CV(B) >= 4, or CL+CT >= 3 routes to maelstrom A',
          (s) => s.shipCount >= 6 && (s.heavyCarrierCount >= 2 || s.bbClassCount + s.heavyCarrierCount >= 4 || cnt(s, 'CL') + cnt(s, 'CT') >= 3),
        ),
        fixed('B', '6-ship light fleet routes to B', (s) => s.shipCount >= 6),
        fixed('A', '5-ship with CV(B) >= 3 routes to maelstrom A', (s) => s.shipCount === 5 && s.heavyCarrierCount >= 3),
        fixed(
          'B',
          '5-ship with BB+CV(B) >= 1, CL+CT >= 2, or DE <= 2 routes to B',
          (s) => s.shipCount === 5 && (s.bbClassCount + s.heavyCarrierCount >= 1 || cnt(s, 'CL') + cnt(s, 'CT') >= 2 || cnt(s, 'DE') <= 2),
        ),
        fixed('C', '5-ship ASW fleet starts at sub node C', (s) => s.shipCount === 5),
        fixed('B', '<=4-ship with BB+CV(B) >= 1 or DD+DE <= 2 routes to B', (s) => s.bbClassCount + s.heavyCarrierCount >= 1 || s.escortCount <= 2),
        always('C', 'Otherwise starts at sub node C'),
      ],
    },
    A: {
      id: 'A',
      kind: 'maelstrom',
      branches: [always('B')],
    },
    B: {
      id: 'B',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('C')],
    },
    C: {
      id: 'C',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed('D', 'AO >= 1 or Sub >= 1 routes to D', (s) => cnt(s, 'AO') >= 1 || s.subCount >= 1),
        fixed('D', '6-ship with BB+CV(B) >= 1 routes to D', (s) => s.shipCount >= 6 && s.bbClassCount + s.heavyCarrierCount >= 1),
        fixed('E', '6-ship with DD+DE >= 4 routes to E', (s) => s.shipCount >= 6 && s.escortCount >= 4),
        fixed('D', '6-ship otherwise routes to D', (s) => s.shipCount >= 6),
        fixed('D', '5-ship with BB+CV(B) >= 2 routes to D', (s) => s.shipCount === 5 && s.bbClassCount + s.heavyCarrierCount >= 2),
        fixed('E', '5-ship with DD+DE >= 4 or DE >= 3 routes to E', (s) => s.shipCount === 5 && (s.escortCount >= 4 || cnt(s, 'DE') >= 3)),
        fixed('D', '5-ship otherwise routes to D', (s) => s.shipCount === 5),
        fixed('D', '<=4-ship with BB+CV(B) >= 2 routes to D', (s) => s.bbClassCount + s.heavyCarrierCount >= 2),
        fixed('E', '<=4-ship with DD+DE >= 3 or DE >= 2 routes to E', (s) => s.escortCount >= 3 || cnt(s, 'DE') >= 2),
        always('D', 'Otherwise routes to D'),
      ],
    },
    D: {
      id: 'D',
      kind: 'empty',
      branches: [
        fixed('I', 'Phase 2: Fast+ routes to I', (s, ctx) => (ctx.phase ?? 2) >= 2 && s.isFastPlus),
        fixed('H', 'Phase 2: Capital >= 4 routes to air-raid H', (s, ctx) => (ctx.phase ?? 2) >= 2 && s.capitalShipCount >= 4),
        fixed('I', 'Phase 2: Fast fleet routes to I', (s, ctx) => (ctx.phase ?? 2) >= 2 && s.isFast),
        fixed('H', 'Phase 2: Capital == 3 routes to air-raid H', (s, ctx) => (ctx.phase ?? 2) >= 2 && s.capitalShipCount === 3),
        random(
          [{ to: 'I', weight: 65 }, { to: 'H', weight: 35 }],
          'Phase 2: Capital == 2: 65% I / 35% H',
          (s, ctx) => (ctx.phase ?? 2) >= 2 && s.capitalShipCount === 2,
        ),
        fixed('I', 'Phase 2: Otherwise routes to I', (_s, ctx) => (ctx.phase ?? 2) >= 2),
      ],
    },
    E: {
      id: 'E',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed(
          'G',
          '<=5 ships, DD+DE >= 5, or (DD >= 1 and DE >= 3) guarantees Phase 1 boss G',
          (s) => s.shipCount <= 5 || s.escortCount >= 5 || (cnt(s, 'DD') >= 1 && cnt(s, 'DE') >= 3),
        ),
        los(4, 42, 46, 'G', 'F', 'Cn=4 LoS >= 46 routes to Phase 1 boss G (< 42 off-routes to F)'),
      ],
    },
    F: { id: 'F', kind: 'empty' },
    G: { id: 'G', kind: 'boss', defaultFormation: 5 },
    H: {
      id: 'H',
      kind: 'air-raid',
      defaultFormation: 3,
      branches: [always('I')],
    },
    I: {
      id: 'I',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('J', 'AO >= 1 or (AV >= 1 and DD+DE >= 3) routes to J', (s) => cnt(s, 'AO') >= 1 || (cnt(s, 'AV') >= 1 && s.escortCount >= 3)),
        los(4, 63, 69, 'M', 'L', 'Cn=4 LoS >= 69 routes to Phase 2 boss M (< 63 off-routes to L)'),
      ],
    },
    J: {
      id: 'J',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('K')],
    },
    K: { id: 'K', kind: 'resource' },
    L: { id: 'L', kind: 'empty' },
    M: { id: 'M', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_7_3: MapRoutingDef = {
  mapId: '7-3',
  name: 'Penang Island Offing',
  world: 7,
  startNode: 'START',
  bossNodes: ['E', 'P'],
  bossNodesByPhase: { 1: ['E'], 2: ['P'] },
  notes: 'Phase 1 (boss E): 1CA + 1CL + 3DD takes A-C-D-E (or Haguro+Kamikaze shortcut). Phase 2 (boss P): Haguro+Kamikaze+Ashigara+CL+2DD takes A-C-D-G-P or A-C-D-G-J-P.',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [always('A')],
    },
    A: {
      id: 'A',
      kind: 'empty',
      branches: [
        // Phase 1
        fixed('C', 'Phase 1: single ship routes to C', (s, ctx) => (ctx.phase ?? 2) === 1 && s.shipCount === 1),
        fixed(
          'B',
          'Phase 1: CA == 0, CV+CVL >= 1, DD+DE == 0, or ShipCount >= 5 routes to B',
          (s, ctx) => (ctx.phase ?? 2) === 1 && (cnt(s, 'CA') === 0 || s.cvClassCount >= 1 || s.escortCount === 0 || s.shipCount >= 5),
        ),
        fixed(
          'C',
          'Phase 1: Haguro + Kamikaze routes to C',
          (_s, ctx) => (ctx.phase ?? 2) === 1 && hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, KAMIKAZE),
        ),
        fixed(
          'B',
          'Phase 1: 4 ships with CA >= 2 or DD+DE <= 1 routes to B',
          (s, ctx) => (ctx.phase ?? 2) === 1 && s.shipCount === 4 && (cnt(s, 'CA') >= 2 || s.escortCount <= 1),
        ),
        fixed(
          'C',
          'Phase 1: pure CA+CL+DD+DE fleet routes to C',
          (s, ctx) => (ctx.phase ?? 2) === 1 && cnt(s, 'CA') + cnt(s, 'CL') + s.escortCount === s.shipCount,
        ),
        fixed('B', 'Phase 1: otherwise routes to B', (_s, ctx) => (ctx.phase ?? 2) === 1),

        // Phase 2
        fixed('C', 'Phase 2: single ship routes to C', (s) => s.shipCount === 1),
        fixed('B', 'Phase 2: CV+CVL >= 1 routes to B', (s) => s.cvClassCount >= 1),
        fixed('C', 'Phase 2: AO == 1 and DD+DE >= 3 routes to C', (s) => cnt(s, 'AO') === 1 && s.escortCount >= 3),
        fixed('B', 'Phase 2: CA == 0 or DD+DE == 0 routes to B', (s) => cnt(s, 'CA') === 0 || s.escortCount === 0),
        fixed('B', 'Phase 2: BB >= 1 without Haguro routes to B', (s, ctx) => s.bbClassCount >= 1 && !hasAnyMasterId(ctx, HAGURO)),
        fixed('C', 'Phase 2: Haguro + Kamikaze routes to C', (_s, ctx) => hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, KAMIKAZE)),
        fixed(
          'B',
          'Phase 2: >=5 ships with ((!Haguro and Slow) or DD+DE <= 2) routes to B',
          (s, ctx) => s.shipCount >= 5 && ((!hasAnyMasterId(ctx, HAGURO) && !s.isFast) || s.escortCount <= 2),
        ),
        fixed('C', 'Phase 2: >=5 ships routes to C', (s) => s.shipCount >= 5),
        fixed('B', 'Phase 2: 4 ships with CA >= 2 or DD+DE <= 1 routes to B', (s) => s.shipCount === 4 && (cnt(s, 'CA') >= 2 || s.escortCount <= 1)),
        fixed('C', 'Phase 2: pure CA+CL+DD+DE fleet routes to C', (s) => cnt(s, 'CA') + cnt(s, 'CL') + s.escortCount === s.shipCount),
        always('B', 'Phase 2: otherwise routes to B'),
      ],
    },
    B: {
      id: 'B',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('C')],
    },
    C: {
      id: 'C',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        // Phase 1
        fixed(
          'D',
          'Phase 1: Capital >= 1, DD+DE == 0, or ShipCount >= 5 routes to D',
          (s, ctx) => (ctx.phase ?? 2) === 1 && (s.capitalShipCount >= 1 || s.escortCount === 0 || s.shipCount >= 5),
        ),
        fixed(
          'D',
          'Phase 1: Haguro+Kamikaze with CA(V) >= 3 routes to D',
          (s, ctx) => (ctx.phase ?? 2) === 1 && hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, KAMIKAZE) && s.caClassCount >= 3,
        ),
        fixed(
          'E',
          'Phase 1: Haguro+Kamikaze+(Ashigara or Myoukou) routes to boss E',
          (_s, ctx) =>
            (ctx.phase ?? 2) === 1 &&
            hasAnyMasterId(ctx, HAGURO) &&
            hasAnyMasterId(ctx, KAMIKAZE) &&
            (hasAnyMasterId(ctx, ASHIGARA) || hasAnyMasterId(ctx, MYOUKOU)),
        ),
        fixed(
          'D',
          'Phase 1: Haguro+Kamikaze with DD+DE <= 1 routes to D',
          (s, ctx) => (ctx.phase ?? 2) === 1 && hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, KAMIKAZE) && s.escortCount <= 1,
        ),
        fixed(
          'E',
          'Phase 1: Haguro+Kamikaze routes to boss E',
          (_s, ctx) => (ctx.phase ?? 2) === 1 && hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, KAMIKAZE),
        ),
        fixed(
          'E',
          'Phase 1: 4 ships with (Haguro+3 escorts or Kamikaze+4 escorts) routes to boss E',
          (s, ctx) =>
            (ctx.phase ?? 2) === 1 &&
            s.shipCount === 4 &&
            ((hasAnyMasterId(ctx, HAGURO) && s.escortCount === 3) || (hasAnyMasterId(ctx, KAMIKAZE) && s.escortCount === 4)),
        ),
        fixed('D', 'Phase 1: 4 ships otherwise routes to D', (s, ctx) => (ctx.phase ?? 2) === 1 && s.shipCount === 4),
        fixed(
          'E',
          'Phase 1: 3 ships with CA(V) <= 1, DD+DE >= 2, and CA+DD+DE == 3 routes to boss E',
          (s, ctx) => (ctx.phase ?? 2) === 1 && s.shipCount === 3 && s.caClassCount <= 1 && s.escortCount >= 2 && cnt(s, 'CA') + s.escortCount === 3,
        ),
        fixed('E', 'Phase 1: <=2 ships routes to boss E', (s, ctx) => (ctx.phase ?? 2) === 1 && s.shipCount <= 2),
        fixed('D', 'Phase 1: otherwise routes to D', (_s, ctx) => (ctx.phase ?? 2) === 1),

        // Phase 2
        fixed('D', 'Phase 2: Capital >= 1 or DD+DE == 0 routes to D', (s) => s.capitalShipCount >= 1 || s.escortCount === 0),
        fixed('I', 'Phase 2: Fastest fleet routes to I', (s) => s.isFastest),
        fixed('I', 'Phase 2: >=5 ships, Fast+, and CL+DD >= 4 routes to I', (s) => s.shipCount >= 5 && s.isFastPlus && cnt(s, 'CL') + cnt(s, 'DD') >= 4),
        fixed('D', 'Phase 2: 6 ships routes to D', (s) => s.shipCount >= 6),
        fixed(
          'D',
          'Phase 2: 5 ships Haguro+Kamikaze with DD+DE <= 1 routes to D',
          (s, ctx) => s.shipCount === 5 && hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, KAMIKAZE) && s.escortCount <= 1,
        ),
        fixed(
          'I',
          'Phase 2: 5 ships Haguro+Kamikaze with (CL >= 1 or Ashigara) routes to I',
          (s, ctx) =>
            s.shipCount === 5 &&
            hasAnyMasterId(ctx, HAGURO) &&
            hasAnyMasterId(ctx, KAMIKAZE) &&
            (cnt(s, 'CL') >= 1 || hasAnyMasterId(ctx, ASHIGARA)),
        ),
        fixed(
          'D',
          'Phase 2: 5 ships Haguro+Kamikaze otherwise routes to D',
          (s, ctx) => s.shipCount === 5 && hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, KAMIKAZE),
        ),
        fixed(
          'I',
          'Phase 2: 5 ships Fast 1CA+1CL+3DD routes to I',
          (s) => s.shipCount === 5 && s.isFast && cnt(s, 'CA') === 1 && cnt(s, 'CL') === 1 && cnt(s, 'DD') === 3,
        ),
        fixed('D', 'Phase 2: 5 ships otherwise routes to D', (s) => s.shipCount === 5),
        fixed(
          'D',
          'Phase 2: <=4 ships Haguro+Kamikaze with CA(V) >= 3 routes to D',
          (s, ctx) => hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, KAMIKAZE) && s.caClassCount >= 3,
        ),
        fixed(
          'E',
          'Phase 2: <=4 ships Haguro+Kamikaze+(Ashigara or Myoukou) routes to E',
          (_s, ctx) => hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, KAMIKAZE) && (hasAnyMasterId(ctx, ASHIGARA) || hasAnyMasterId(ctx, MYOUKOU)),
        ),
        fixed(
          'D',
          'Phase 2: <=4 ships Haguro+Kamikaze with DD+DE <= 1 routes to D',
          (s, ctx) => hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, KAMIKAZE) && s.escortCount <= 1,
        ),
        fixed('E', 'Phase 2: <=4 ships Haguro+Kamikaze routes to E', (_s, ctx) => hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, KAMIKAZE)),
        fixed(
          'E',
          'Phase 2: 4 ships with (Haguro+3 escorts or Kamikaze+4 escorts) routes to E',
          (s, ctx) =>
            s.shipCount === 4 &&
            ((hasAnyMasterId(ctx, HAGURO) && s.escortCount === 3) || (hasAnyMasterId(ctx, KAMIKAZE) && s.escortCount === 4)),
        ),
        fixed('D', 'Phase 2: 4 ships otherwise routes to D', (s) => s.shipCount === 4),
        fixed(
          'E',
          'Phase 2: 3 ships with CA(V) <= 1, DD+DE >= 2, and CA+DD+DE == 3 routes to E',
          (s) => s.shipCount === 3 && s.caClassCount <= 1 && s.escortCount >= 2 && cnt(s, 'CA') + s.escortCount === 3,
        ),
        fixed('E', 'Phase 2: <=2 ships routes to E', (s) => s.shipCount <= 2),
        always('D', 'Phase 2: otherwise routes to D'),
      ],
    },
    D: {
      id: 'D',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        // Phase 1
        fixed(
          'F',
          'Phase 1: Capital >= 1, ShipCount >= 6, CA(V) >= 4, or CAV >= 2 off-routes to F',
          (s, ctx) => (ctx.phase ?? 2) === 1 && (s.capitalShipCount >= 1 || s.shipCount >= 6 || s.caClassCount >= 4 || cnt(s, 'CAV') >= 2),
        ),
        fixed('E', 'Phase 1: otherwise routes to boss E', (_s, ctx) => (ctx.phase ?? 2) === 1),
        // Phase 2
        fixed('F', 'Phase 2: BB >= 3, CV+CVL >= 3, or CAV >= 3 off-routes to F', (s) => s.bbClassCount >= 3 || s.cvClassCount >= 3 || cnt(s, 'CAV') >= 3),
        always('G', 'Phase 2: otherwise routes to G'),
      ],
    },
    E: { id: 'E', kind: 'boss', defaultFormation: 1 },
    F: { id: 'F', kind: 'empty' },
    G: {
      id: 'G',
      kind: 'empty',
      branches: [
        fixed(
          'H',
          'CA == 0, DD+DE >= 2, and (AO >= 1 or AV >= 2) routes to resource H',
          (s) => cnt(s, 'CA') === 0 && s.escortCount >= 2 && (cnt(s, 'AO') >= 1 || cnt(s, 'AV') >= 2),
        ),
        fixed('I', 'Submarine >= 1 routes to I', (s) => s.subCount >= 1),
        fixed('J', 'Capital >= 1 routes to sub node J', (s) => s.capitalShipCount >= 1),
        fixed(
          'P',
          'Haguro+Kamikaze with <=4 ships routes directly to boss P',
          (s, ctx) => hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, KAMIKAZE) && s.shipCount <= 4,
        ),
        fixed(
          'J',
          'Haguro+Kamikaze with DD <= 2 routes to sub node J',
          (s, ctx) => hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, KAMIKAZE) && cnt(s, 'DD') <= 2,
        ),
        fixed(
          'P',
          'Haguro+Kamikaze and Fast+ routes directly to boss P',
          (s, ctx) => hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, KAMIKAZE) && s.isFastPlus,
        ),
        fixed(
          'K',
          'Haguro+Kamikaze with >=2 of Ashigara/Myoukou/Takao routes to maelstrom K',
          (_s, ctx) =>
            hasAnyMasterId(ctx, HAGURO) &&
            hasAnyMasterId(ctx, KAMIKAZE) &&
            (hasAnyMasterId(ctx, ASHIGARA) ? 1 : 0) +
              (hasAnyMasterId(ctx, MYOUKOU) ? 1 : 0) +
              (hasAnyMasterId(ctx, TAKAO) ? 1 : 0) >=
              2,
        ),
        fixed(
          'J',
          'Haguro+Kamikaze with CA(V) >= 3 or Slow routes to sub node J',
          (s, ctx) => hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, KAMIKAZE) && (s.caClassCount >= 3 || !s.isFast),
        ),
        fixed(
          'P',
          'Haguro+Kamikaze+Ashigara routes directly to boss P',
          (_s, ctx) => hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, KAMIKAZE) && hasAnyMasterId(ctx, ASHIGARA),
        ),
        fixed('K', 'Haguro+Kamikaze otherwise routes to maelstrom K', (_s, ctx) => hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, KAMIKAZE)),
        fixed('J', 'DD+DE <= 2 or CA(V) >= 3 routes to sub node J', (s) => s.escortCount <= 2 || s.caClassCount >= 3),
        always('I', 'Otherwise routes to I'),
      ],
    },
    H: { id: 'H', kind: 'resource' },
    I: {
      id: 'I',
      kind: 'empty',
      branches: [
        fixed('J', 'Capital >= 1, CA(V) >= 3, or DD+DE == 0 routes to sub node J', (s) => s.capitalShipCount >= 1 || s.caClassCount >= 3 || s.escortCount === 0),
        fixed(
          'J',
          'Haguro+Kamikaze, DD+DE >= 3, and Fast+ routes to sub node J',
          (s, ctx) => hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, KAMIKAZE) && s.escortCount >= 3 && s.isFastPlus,
        ),
        fixed(
          'M',
          'Haguro+Kamikaze and DD+DE >= 3 routes to M',
          (s, ctx) => hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, KAMIKAZE) && s.escortCount >= 3,
        ),
        fixed(
          'M',
          'Haguro+Kamikaze, DD+DE == 2, and Fastest routes to M',
          (s, ctx) => hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, KAMIKAZE) && s.escortCount === 2 && s.isFastest,
        ),
        fixed(
          'L',
          'Haguro+Kamikaze and DD+DE == 2 routes to maelstrom L',
          (s, ctx) => hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, KAMIKAZE) && s.escortCount === 2,
        ),
        fixed('L', 'Haguro+Kamikaze otherwise routes to maelstrom L', (_s, ctx) => hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, KAMIKAZE)),
        fixed('J', 'Fastest with DD >= 3 routes to sub node J', (s) => s.isFastest && cnt(s, 'DD') >= 3),
        fixed(
          'M',
          '(Haguro or Kamikaze) + Ashigara and DD+DE >= 3 routes to M',
          (s, ctx) => (hasAnyMasterId(ctx, HAGURO) || hasAnyMasterId(ctx, KAMIKAZE)) && hasAnyMasterId(ctx, ASHIGARA) && s.escortCount >= 3,
        ),
        always('L', 'Otherwise routes to maelstrom L'),
      ],
    },
    J: {
      id: 'J',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed('M', 'Capital >= 1, Slow, or CA(V) >= 4 routes to M', (s) => s.capitalShipCount >= 1 || !s.isFast || s.caClassCount >= 4),
        fixed(
          'P',
          'DD >= 3 and (Haguro+Ashigara or Haguro+Kamikaze) routes directly to boss P',
          (s, ctx) =>
            cnt(s, 'DD') >= 3 &&
            ((hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, ASHIGARA)) ||
              (hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, KAMIKAZE))),
        ),
        fixed(
          'P',
          'DD == 2 and Haguro+Kamikaze+Ashigara routes directly to boss P',
          (s, ctx) => cnt(s, 'DD') === 2 && hasAnyMasterId(ctx, HAGURO) && hasAnyMasterId(ctx, KAMIKAZE) && hasAnyMasterId(ctx, ASHIGARA),
        ),
        always('M', 'Otherwise routes to M'),
      ],
    },
    K: {
      id: 'K',
      kind: 'maelstrom',
      branches: [always('P')],
    },
    L: {
      id: 'L',
      kind: 'maelstrom',
      branches: [always('M')],
    },
    M: {
      id: 'M',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('N', 'CV(B) >= 1, Capital >= 2, or Sub >= 4 off-routes to N', (s) => s.heavyCarrierCount >= 1 || s.capitalShipCount >= 2 || s.subCount >= 4),
        fixed('O', 'BB >= 1, AO >= 1, or AV >= 2 off-routes to resource O', (s) => cnt(s, 'BB') >= 1 || cnt(s, 'AO') >= 1 || cnt(s, 'AV') >= 2),
        always('P', 'Otherwise routes to boss P'),
      ],
    },
    N: { id: 'N', kind: 'battle', defaultFormation: 1 },
    O: { id: 'O', kind: 'resource' },
    P: { id: 'P', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_7_4: MapRoutingDef = {
  mapId: '7-4',
  name: '昭南本土航路 (Shonan Sea Lane)',
  world: 7,
  startNode: 'START',
  bossNodes: ['P'],
  notes: '1BBV + 1CVL + 1CL + 1DD + 2DE takes A-B-E-J-L-P with Cn=4 LoS >= 37; 5-ship CT+3DE+(DD/Taiyou) or CT+4DE or 3-ship 1DD+2DE skips L via J-P.',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [always('A')],
    },
    A: {
      id: 'A',
      kind: 'empty',
      branches: [
        fixed(
          'C',
          'BB >= 1, FBB >= 1, CV(B) >= 1, Sub >= 1, CA(V) >= 2, or CL+CT+CLT >= 2 routes to C',
          (s) =>
            cnt(s, 'BB') >= 1 ||
            cnt(s, 'FBB') >= 1 ||
            s.heavyCarrierCount >= 1 ||
            s.subCount >= 1 ||
            s.caClassCount >= 2 ||
            cnt(s, 'CL') + cnt(s, 'CT') + cnt(s, 'CLT') >= 2,
        ),
        fixed(
          'B',
          'Akitsu Maru with DE >= 2 and DD+DE >= 3 routes to B',
          (s, ctx) => hasAnyMasterId(ctx, AKITSU_MARU) && cnt(s, 'DE') >= 2 && s.escortCount >= 3,
        ),
        fixed(
          'C',
          'BBV+CVL+(Akitsu Maru) >= 3 routes to C',
          (s, ctx) => cnt(s, 'BBV') + cnt(s, 'CVL') + (hasAnyMasterId(ctx, AKITSU_MARU) ? 1 : 0) >= 3,
        ),
        fixed('B', 'DD+DE >= 3 or DE >= 2 routes to B', (s) => s.escortCount >= 3 || cnt(s, 'DE') >= 2),
        always('C', 'Otherwise routes to C'),
      ],
    },
    B: {
      id: 'B',
      kind: 'sub',
      defaultFormation: 5,
      branches: [always('E')],
    },
    C: {
      id: 'C',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed(
          'D',
          'BB >= 1, FBB >= 1, CV(B) >= 1, Sub >= 1, or CVL+(Akitsu Maru) >= 3 routes to air-raid D',
          (s, ctx) =>
            cnt(s, 'BB') >= 1 ||
            cnt(s, 'FBB') >= 1 ||
            s.heavyCarrierCount >= 1 ||
            s.subCount >= 1 ||
            cnt(s, 'CVL') + (hasAnyMasterId(ctx, AKITSU_MARU) ? 1 : 0) >= 3,
        ),
        fixed(
          'E',
          'DD+DE >= 4, (CT >= 1 and DD+DE >= 3), DE >= 3, or (Fast+ and DD >= 2) routes to air-raid E',
          (s) =>
            s.escortCount >= 4 ||
            (cnt(s, 'CT') >= 1 && s.escortCount >= 3) ||
            cnt(s, 'DE') >= 3 ||
            (s.isFastPlus && cnt(s, 'DD') >= 2),
        ),
        always('D', 'Otherwise routes to air-raid D'),
      ],
    },
    D: {
      id: 'D',
      kind: 'air-raid',
      defaultFormation: 3,
      branches: [always('F')],
    },
    E: {
      id: 'E',
      kind: 'air-raid',
      defaultFormation: 3,
      branches: [
        fixed(
          'G',
          '6-ship with 4DE and AO+LHA >= 1 routes to sub node G',
          (s) => s.shipCount === 6 && cnt(s, 'DE') === 4 && cnt(s, 'AO') + cnt(s, 'LHA') >= 1,
        ),
        always('J', 'Otherwise routes to J'),
      ],
    },
    F: {
      id: 'F',
      kind: 'empty',
      isActiveBranch: true,
      branches: [always('J', 'Active branch chooses J')],
    },
    G: {
      id: 'G',
      kind: 'sub',
      defaultFormation: 5,
      branches: [los(4, 33, 37, 'L', 'I', 'Cn=4 LoS >= 37 routes to L (< 33 off-routes to I)')],
    },
    H: {
      id: 'H',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('K')],
    },
    I: { id: 'I', kind: 'empty' },
    J: {
      id: 'J',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        los(
          4,
          33,
          37,
          'P',
          'K',
          '5-ship CT+3DE+(DD/Taiyou), 5-ship CT+4DE, or 3-ship 1DD+2DE: Cn=4 LoS >= 37 skips L to boss P',
          (s, ctx) =>
            (s.shipCount === 5 &&
              cnt(s, 'CT') === 1 &&
              cnt(s, 'DE') === 3 &&
              (cnt(s, 'DD') === 1 || hasAnyMasterId(ctx, TAIYOU_CLASS))) ||
            (s.shipCount === 5 && cnt(s, 'CT') === 1 && cnt(s, 'DE') === 4) ||
            (s.shipCount === 3 && cnt(s, 'DD') === 1 && cnt(s, 'DE') === 2),
        ),
        los(4, 33, 37, 'L', 'K', 'Cn=4 LoS >= 37 routes to L (< 33 routes to sub node K)'),
      ],
    },
    K: {
      id: 'K',
      kind: 'sub',
      defaultFormation: 5,
      branches: [always('M')],
    },
    L: {
      id: 'L',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('P')],
    },
    M: {
      id: 'M',
      kind: 'air-raid',
      defaultFormation: 3,
      branches: [
        los(
          4,
          45,
          47,
          'O',
          'N',
          'Heavy comp (BB/CV/2+FBB/2+BBV/2+CVL+Akitsu Maru or DD+DE <= 1): Cn=4 LoS >= 47 off-routes to O',
          (s, ctx) => {
            const akitsu = hasAnyMasterId(ctx, AKITSU_MARU) ? 1 : 0;
            return (
              cnt(s, 'BB') >= 1 ||
              s.heavyCarrierCount >= 1 ||
              cnt(s, 'FBB') >= 2 ||
              cnt(s, 'BBV') >= 2 ||
              cnt(s, 'CVL') + akitsu >= 2 ||
              cnt(s, 'FBB') + cnt(s, 'BBV') + cnt(s, 'CVL') + akitsu >= 3 ||
              s.escortCount <= 1
            );
          },
        ),
        los(4, 45, 47, 'P', 'N', 'Cn=4 LoS >= 47 routes to boss P (< 45 off-routes to N)'),
      ],
    },
    N: { id: 'N', kind: 'empty' },
    O: { id: 'O', kind: 'resource' },
    P: { id: 'P', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_7_5: MapRoutingDef = {
  mapId: '7-5',
  name: 'Java Sea / Batavia Offing',
  world: 7,
  startNode: 'START',
  bossNodes: ['K', 'Q', 'T'],
  bossNodesByPhase: { 1: ['K'], 2: ['Q'], 3: ['T'] },
  notes: '3-phase map: P1 boss K (A-B-D-F-G-H-K), P2 boss Q (A-B-D-F-J-O-Q), P3 boss T (A-B-D-F-J-O-P-T/R-T with Cn=4 LoS >= 63).',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [always('A')],
    },
    A: {
      id: 'A',
      kind: 'air-raid',
      defaultFormation: 3,
      branches: [always('B')],
    },
    B: {
      id: 'B',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed('D', 'Fast+ skips C directly to D', (s) => s.isFastPlus),
        fixed(
          'C',
          'CV(B) >= 2, BB >= 2, Sub >= 1, CL == 0, or DD+DE <= 1 routes to C',
          (s) => s.heavyCarrierCount >= 2 || cnt(s, 'BB') >= 2 || s.subCount >= 1 || cnt(s, 'CL') === 0 || s.escortCount <= 1,
        ),
        fixed('D', 'DD+DE >= 3 skips C directly to D', (s) => s.escortCount >= 3),
        fixed(
          'C',
          'CV(B) >= 1, CVL >= 2, BB class >= 3, or CA(V) >= 3 routes to C',
          (s) => s.heavyCarrierCount >= 1 || cnt(s, 'CVL') >= 2 || s.bbClassCount >= 3 || s.caClassCount >= 3,
        ),
        always('D', 'Otherwise skips C directly to D'),
      ],
    },
    C: {
      id: 'C',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('D')],
    },
    D: {
      id: 'D',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('F', 'Fastest skips E directly to active branch F', (s) => s.isFastest),
        fixed(
          'E',
          'CV(B) >= 2, CV+CVL >= 3, BB+CV(B)+CA(V) >= 3, Sub >= 1, or CL+DD == 0 routes to E',
          (s) =>
            s.heavyCarrierCount >= 2 ||
            s.cvClassCount >= 3 ||
            s.bbClassCount + s.heavyCarrierCount + s.caClassCount >= 3 ||
            s.subCount >= 1 ||
            cnt(s, 'CL') + cnt(s, 'DD') === 0,
        ),
        fixed('F', 'Fast+ skips E directly to active branch F', (s) => s.isFastPlus),
        fixed(
          'F',
          'BB class == 2 with ((Fast and DD+DE >= 2) or DD+DE >= 3) skips E to F',
          (s) => s.bbClassCount === 2 && ((s.isFast && s.escortCount >= 2) || s.escortCount >= 3),
        ),
        fixed('E', 'BB class == 2 otherwise routes to E', (s) => s.bbClassCount === 2),
        fixed('F', 'CL+DD+DE >= 2 skips E to F', (s) => cnt(s, 'CL') + s.escortCount >= 2),
        always('E', 'Otherwise routes to E'),
      ],
    },
    E: {
      id: 'E',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('F')],
    },
    F: {
      id: 'F',
      kind: 'empty',
      isActiveBranch: true,
      branches: [
        fixed('G', 'Phase 1: active branch chooses G', (_s, ctx) => (ctx.phase ?? 3) === 1),
        always('J', 'Phase 2/3: active branch chooses J'),
      ],
    },
    G: {
      id: 'G',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('H')],
    },
    H: {
      id: 'H',
      kind: 'empty',
      isActiveBranch: true,
      branches: [always('K', 'Active branch chooses Phase 1 boss K')],
    },
    I: {
      id: 'I',
      kind: 'empty',
      branches: [los(4, 52, 59, 'M', 'L', 'Cn=4 LoS >= 59 routes to M (< 52 routes to L)')],
    },
    J: {
      id: 'J',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed(
          'O',
          '(1CVL + 2CA(V) + 1CL + 2DD/DE) or Fast+ skips sub node N to O',
          (s) => (cnt(s, 'CVL') === 1 && s.caClassCount === 2 && cnt(s, 'CL') === 1 && s.escortCount === 2) || s.isFastPlus,
        ),
        fixed(
          'N',
          'CV(B) >= 1, CVL >= 3, BB >= 2, BB+CA(V) >= 3, or DD+DE <= 1 routes to sub node N',
          (s) => s.heavyCarrierCount >= 1 || cnt(s, 'CVL') >= 3 || cnt(s, 'BB') >= 2 || s.bbClassCount + s.caClassCount >= 3 || s.escortCount <= 1,
        ),
        fixed('O', 'DD+DE >= 3 or Fast skips sub node N to O', (s) => s.escortCount >= 3 || s.isFast),
        always('N', 'Otherwise routes to sub node N'),
      ],
    },
    K: { id: 'K', kind: 'boss', defaultFormation: 1 },
    L: {
      id: 'L',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('M')],
    },
    M: { id: 'M', kind: 'battle', defaultFormation: 1 },
    N: {
      id: 'N',
      kind: 'sub',
      defaultFormation: 5,
      branches: [always('O')],
    },
    O: {
      id: 'O',
      kind: 'empty',
      isActiveBranch: true,
      branches: [
        fixed('Q', 'Phase 2: active branch chooses boss Q', (_s, ctx) => (ctx.phase ?? 3) === 2),
        always('P', 'Phase 3: active branch chooses P'),
      ],
    },
    P: {
      id: 'P',
      kind: 'empty',
      branches: [
        los(
          4,
          58,
          63,
          'T',
          'S',
          'Fastest or (no CV(B), BB+CVL <= 1, BB+CA(V) <= 2, CL >= 1): Cn=4 LoS >= 63 skips R directly to boss T',
          (s) => s.isFastest || (s.heavyCarrierCount === 0 && s.bbClassCount + cnt(s, 'CVL') <= 1 && s.bbClassCount + s.caClassCount <= 2 && cnt(s, 'CL') >= 1),
        ),
        los(4, 58, 63, 'R', 'S', 'Cn=4 LoS >= 63 routes to R (< 58 off-routes to S)'),
      ],
    },
    Q: { id: 'Q', kind: 'boss', defaultFormation: 1 },
    R: {
      id: 'R',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('T')],
    },
    S: { id: 'S', kind: 'empty' },
    T: { id: 'T', kind: 'boss', defaultFormation: 1 },
  },
};

export const WORLDS_4_TO_7_MAPS: Record<World4To7MapId, MapRoutingDef> = {
  '4-1': MAP_4_1,
  '4-2': MAP_4_2,
  '4-3': MAP_4_3,
  '4-4': MAP_4_4,
  '4-5': MAP_4_5,
  '5-1': MAP_5_1,
  '5-2': MAP_5_2,
  '5-3': MAP_5_3,
  '5-4': MAP_5_4,
  '5-5': MAP_5_5,
  '6-1': MAP_6_1,
  '6-2': MAP_6_2,
  '6-3': MAP_6_3,
  '6-4': MAP_6_4,
  '6-5': MAP_6_5,
  '7-1': MAP_7_1,
  '7-2': MAP_7_2,
  '7-3': MAP_7_3,
  '7-4': MAP_7_4,
  '7-5': MAP_7_5,
};

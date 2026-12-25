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

type Predicate = (summary: FleetCompositionSummary, ctx: FleetRoutingContext) => boolean;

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
  highThreshold: number,
  lowThreshold: number,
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
      branches: [
        fixed('A', 'BB+CV <= 2 and DD+DE >= 2 routes north to A', (s) => s.capitalShipCount <= 2 && s.escortCount >= 2),
        fixed('C', 'BB+CV >= 3 routes to C', (s) => s.capitalShipCount >= 3),
        random([{ to: 'A', weight: 50 }, { to: 'C', weight: 50 }], 'Otherwise random A/C'),
      ],
    },
    A: {
      id: 'A',
      kind: 'empty',
      branches: [
        fixed('B', 'No BB/CV routes to fuel node B', (s) => s.capitalShipCount === 0),
        always('C', 'Standard route to C'),
      ],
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
        fixed('D', 'BB+CV <= 2 and DD+DE >= 2 routes to D', (s) => s.capitalShipCount <= 2 && s.escortCount >= 2),
        fixed('F', 'BB+CV >= 3 routes to sub node F', (s) => s.capitalShipCount >= 3),
        random([{ to: 'D', weight: 50 }, { to: 'F', weight: 50 }], 'Otherwise random D/F'),
      ],
    },
    D: {
      id: 'D',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('H', 'BB+CV <= 2 and DD+DE >= 2 routes to H', (s) => s.capitalShipCount <= 2 && s.escortCount >= 2),
        fixed('G', 'BB+CV >= 3 routes to G', (s) => s.capitalShipCount >= 3),
        random([{ to: 'H', weight: 60 }, { to: 'G', weight: 40 }], 'Otherwise random H/G'),
      ],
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
      branches: [
        fixed('H', 'DD+DE >= 2 routes to H', (s) => s.escortCount >= 2),
        random([{ to: 'H', weight: 60 }, { to: 'I', weight: 40 }], 'Otherwise random H/I'),
      ],
    },
    H: {
      id: 'H',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('J', 'BB+CV <= 2 and DD+DE >= 2 guarantees boss J', (s) => s.capitalShipCount <= 2 && s.escortCount >= 2),
        fixed('I', 'BB+CV >= 4 off-routes to I', (s) => s.capitalShipCount >= 4),
        random([{ to: 'J', weight: 70 }, { to: 'I', weight: 30 }], 'Otherwise random J/I'),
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
        fixed('A', 'DD >= 3 and BB+CV <= 2 routes north to A', (s) => cnt(s, 'DD') >= 3 && s.capitalShipCount <= 2),
        fixed(
          'A',
          'CL >= 1, DD >= 2, and BB+CV <= 2 routes north to A',
          (s) => cnt(s, 'CL') >= 1 && cnt(s, 'DD') >= 2 && s.capitalShipCount <= 2,
        ),
        fixed('B', 'BB >= 2 or BB+CV >= 4 routes south to sub node B', (s) => s.bbClassCount >= 2 || s.capitalShipCount >= 4),
        random([{ to: 'A', weight: 60 }, { to: 'B', weight: 40 }], 'Otherwise random A/B'),
      ],
    },
    A: {
      id: 'A',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('C', 'DD >= 2 and BB+CV <= 2 routes to C', (s) => cnt(s, 'DD') >= 2 && s.capitalShipCount <= 2),
        fixed('D', 'BB+CV >= 3 routes to D', (s) => s.capitalShipCount >= 3),
        random([{ to: 'C', weight: 50 }, { to: 'D', weight: 50 }], 'Otherwise random C/D'),
      ],
    },
    B: {
      id: 'B',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed('D', 'DD >= 2 routes to D', (s) => cnt(s, 'DD') >= 2),
        always('E', 'Otherwise routes to E'),
      ],
    },
    C: {
      id: 'C',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('L', 'DD >= 2 guarantees boss L', (s) => cnt(s, 'DD') >= 2),
        random([{ to: 'L', weight: 50 }, { to: 'G', weight: 50 }], 'DD <= 1 random L/G'),
      ],
    },
    D: {
      id: 'D',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('C', 'CL >= 1 and DD >= 2 routes to C', (s) => cnt(s, 'CL') >= 1 && cnt(s, 'DD') >= 2),
        fixed('E', 'BB+CV >= 4 routes to E', (s) => s.capitalShipCount >= 4),
        random([{ to: 'C', weight: 50 }, { to: 'E', weight: 50 }], 'Otherwise random C/E'),
      ],
    },
    E: {
      id: 'E',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('C', 'DD >= 2 routes to C', (s) => cnt(s, 'DD') >= 2),
        always('K', 'Otherwise routes to K'),
      ],
    },
    G: { id: 'G', kind: 'empty' },
    H: { id: 'H', kind: 'empty' },
    K: {
      id: 'K',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('L', 'DD >= 1 routes to boss L', (s) => cnt(s, 'DD') >= 1),
        always('H', 'No DD off-routes to H'),
      ],
    },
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
        fixed('C', 'DD >= 2 routes to C', (s) => cnt(s, 'DD') >= 2),
        always('A', 'DD <= 1 routes to A'),
      ],
    },
    A: {
      id: 'A',
      kind: 'empty',
      branches: [always('D')],
    },
    C: {
      id: 'C',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed(
          'F',
          'CV(B) <= 2, BB+CV <= 3, and DD >= 2 routes to F',
          (s) => s.heavyCarrierCount <= 2 && s.capitalShipCount <= 3 && cnt(s, 'DD') >= 2,
        ),
        always('D', 'Heavier fleet routes to D'),
      ],
    },
    D: {
      id: 'D',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed('H', 'DD >= 2 and BB+CV <= 3 routes to H', (s) => cnt(s, 'DD') >= 2 && s.capitalShipCount <= 3),
        always('F', 'Otherwise routes to F'),
      ],
    },
    F: {
      id: 'F',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('H', 'BB+CV <= 3 and DD >= 2 routes to H', (s) => s.capitalShipCount <= 3 && cnt(s, 'DD') >= 2),
        fixed('I', 'BB+CV >= 4 routes to I', (s) => s.capitalShipCount >= 4),
        random([{ to: 'H', weight: 50 }, { to: 'I', weight: 50 }], 'Otherwise random H/I'),
      ],
    },
    G: { id: 'G', kind: 'resource' },
    H: {
      id: 'H',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed(
          'N',
          'CV(B) <= 2, BB+CV <= 3, and DD >= 2 guarantees boss N',
          (s) => s.heavyCarrierCount <= 2 && s.capitalShipCount <= 3 && cnt(s, 'DD') >= 2,
        ),
        fixed('K', 'BB+CV >= 4 routes to K', (s) => s.capitalShipCount >= 4),
        random([{ to: 'N', weight: 60 }, { to: 'K', weight: 40 }], 'Otherwise random N/K'),
      ],
    },
    I: {
      id: 'I',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('N', 'DD >= 2 routes to boss N', (s) => cnt(s, 'DD') >= 2),
        always('G', 'Otherwise off-routes to resource node G'),
      ],
    },
    K: {
      id: 'K',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('M')],
    },
    L: { id: 'L', kind: 'empty' },
    M: {
      id: 'M',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        random([{ to: 'N', weight: 30 }, { to: 'L', weight: 70 }], 'Heavy route random N/L'),
      ],
    },
    N: { id: 'N', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_4_4: MapRoutingDef = {
  mapId: '4-4',
  name: 'Casgadama Naval Battle',
  world: 4,
  startNode: 'START',
  bossNodes: ['K'],
  notes: '2DD + 1CL + 2CV + 1BB/CA guarantees shortest boss route A-E-I-K.',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        fixed('A', 'DD >= 2 and BB+CV <= 3 routes to A', (s) => cnt(s, 'DD') >= 2 && s.capitalShipCount <= 3),
        fixed('B', 'BB+CV >= 4 routes to B', (s) => s.capitalShipCount >= 4),
        random([{ to: 'A', weight: 60 }, { to: 'B', weight: 40 }], 'Otherwise random A/B'),
      ],
    },
    A: {
      id: 'A',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed(
          'E',
          'DD >= 2, CL or CA(V) >= 1, and BB+CV <= 3 routes to E',
          (s) => cnt(s, 'DD') >= 2 && (cnt(s, 'CL') >= 1 || s.caClassCount >= 1) && s.capitalShipCount <= 3,
        ),
        fixed('D', 'BB+CV >= 4 routes to D', (s) => s.capitalShipCount >= 4),
        random([{ to: 'E', weight: 50 }, { to: 'D', weight: 50 }], 'Otherwise random E/D'),
      ],
    },
    B: {
      id: 'B',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('D')],
    },
    D: {
      id: 'D',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('E', 'DD >= 2 routes to E', (s) => cnt(s, 'DD') >= 2),
        always('G', 'Otherwise routes to G'),
      ],
    },
    E: {
      id: 'E',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed(
          'I',
          'DD >= 2, CL >= 1, CV(B) <= 2, and BB+CV <= 3 routes to I',
          (s) => cnt(s, 'DD') >= 2 && cnt(s, 'CL') >= 1 && s.heavyCarrierCount <= 2 && s.capitalShipCount <= 3,
        ),
        fixed(
          'I',
          'DD >= 2, CA(V) >= 1, and BB+CV <= 3 routes to I',
          (s) => cnt(s, 'DD') >= 2 && s.caClassCount >= 1 && s.capitalShipCount <= 3,
        ),
        random([{ to: 'I', weight: 50 }, { to: 'F', weight: 50 }], 'Otherwise random I/F'),
      ],
    },
    F: {
      id: 'F',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed('I', 'DD >= 2 routes to I', (s) => cnt(s, 'DD') >= 2),
        always('G', 'Otherwise routes to G'),
      ],
    },
    G: {
      id: 'G',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('H')],
    },
    H: { id: 'H', kind: 'empty' },
    I: {
      id: 'I',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed(
          'K',
          'DD >= 2, CL >= 1, and BB+CV <= 3 guarantees boss K',
          (s) => cnt(s, 'DD') >= 2 && cnt(s, 'CL') >= 1 && s.capitalShipCount <= 3,
        ),
        fixed(
          'K',
          'DD >= 2, CA(V) >= 1, and BB+CV <= 3 guarantees boss K',
          (s) => cnt(s, 'DD') >= 2 && s.caClassCount >= 1 && s.capitalShipCount <= 3,
        ),
        random([{ to: 'K', weight: 60 }, { to: 'J', weight: 40 }], 'Otherwise random K/J'),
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
  notes: 'Fast+ fleet with BB+CV <= 4 takes shortest C-D-H-T route; standard 1BB+2CV/CVB+CA/CL/DD takes A-D-E-H-T.',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        fixed('C', 'Fast+ fleet starts at C for shortest C-D-H-T route', (s) => s.isFastPlus),
        always('A', 'Standard fleet starts at A'),
      ],
    },
    A: {
      id: 'A',
      kind: 'empty',
      branches: [always('D')],
    },
    C: {
      id: 'C',
      kind: 'empty',
      branches: [always('D')],
    },
    D: {
      id: 'D',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed('H', 'Fast+ fleet with BB+CV <= 4 skips E directly to H', (s) => s.isFastPlus && s.capitalShipCount <= 4),
        fixed(
          'H',
          'Lightweight fleet (BB+CV <= 2, DD+CL >= 2) skips E directly to H',
          (s) => s.capitalShipCount <= 2 && cnt(s, 'DD') + cnt(s, 'CL') >= 2,
        ),
        always('E', 'Standard fleet routes to E'),
      ],
    },
    E: {
      id: 'E',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('H', 'BB+CV <= 3 routes to H', (s) => s.capitalShipCount <= 3),
        fixed('H', 'Fast fleet with BB+CV == 4 routes to H', (s) => s.capitalShipCount === 4 && s.isFast),
        always('K', 'Heavy fleet routes to K'),
      ],
    },
    H: {
      id: 'H',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('T', 'Fast+ fleet with BB+CV <= 4 routes directly to boss T', (s) => s.isFastPlus && s.capitalShipCount <= 4),
        fixed('T', 'BB+CV <= 3 routes directly to boss T', (s) => s.capitalShipCount <= 3),
        fixed('T', 'Fast fleet with BB+CV == 4 routes directly to boss T', (s) => s.capitalShipCount === 4 && s.isFast),
        always('M', 'Heavy fleet (BB+CV >= 5 or Slow 4) detours to M'),
      ],
    },
    K: {
      id: 'K',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('M')],
    },
    M: {
      id: 'M',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('T', 'Detour merges to boss T')],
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
        fixed('B', 'BB+CV <= 2 and DD >= 2 routes to B', (s) => s.capitalShipCount <= 2 && cnt(s, 'DD') >= 2),
        fixed('A', 'CV(B) >= 1 routes to A', (s) => s.heavyCarrierCount >= 1),
        always('B', 'Default route to B'),
      ],
    },
    A: {
      id: 'A',
      kind: 'empty',
      branches: [always('B')],
    },
    B: {
      id: 'B',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed(
          'C',
          'CA(V) >= 2, DD >= 2, no CV(B), and BB+CV <= 2 routes to C',
          (s) => s.caClassCount >= 2 && cnt(s, 'DD') >= 2 && s.heavyCarrierCount === 0 && s.capitalShipCount <= 2,
        ),
        fixed('C', 'BB+CV <= 2 and DD >= 2 routes to C', (s) => s.capitalShipCount <= 2 && cnt(s, 'DD') >= 2),
        always('E', 'Heavier fleet detours through maelstrom E'),
      ],
    },
    C: {
      id: 'C',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed(
          'F',
          'CA(V) >= 2, DD >= 2, and no CV(B) routes to F',
          (s) => s.caClassCount >= 2 && cnt(s, 'DD') >= 2 && s.heavyCarrierCount === 0,
        ),
        fixed('F', 'BB+CV <= 2 and DD >= 2 routes to F', (s) => s.capitalShipCount <= 2 && cnt(s, 'DD') >= 2),
        always('G', 'Otherwise routes to G'),
      ],
    },
    E: {
      id: 'E',
      kind: 'maelstrom',
      branches: [always('F')],
    },
    F: {
      id: 'F',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed(
          'J',
          'CA(V) >= 2, DD >= 2, and no CV(B) guarantees boss J',
          (s) => s.caClassCount >= 2 && cnt(s, 'DD') >= 2 && s.heavyCarrierCount === 0,
        ),
        fixed('J', 'BB+CV <= 2 and DD >= 2 guarantees boss J', (s) => s.capitalShipCount <= 2 && cnt(s, 'DD') >= 2),
        random([{ to: 'J', weight: 50 }, { to: 'H', weight: 50 }], 'Otherwise random J/H'),
      ],
    },
    G: {
      id: 'G',
      kind: 'empty',
      branches: [always('H')],
    },
    H: {
      id: 'H',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('J', 'DD >= 2 routes to boss J', (s) => cnt(s, 'DD') >= 2),
        always('I', 'Otherwise off-routes to I'),
      ],
    },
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
  notes: 'Fast 2CV + 1CVL + 1FBB + 2DD (or Shoukaku-class Fast fleet) takes B-C-D-F-O with Cn=2 LoS >= 70.',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        fixed(
          'B',
          'Fast 2CV(B) + 1CVL + <=1BB + >=2DD routes to B',
          (s) => s.isFast && s.heavyCarrierCount === 2 && cnt(s, 'CVL') >= 1 && s.bbClassCount <= 1 && cnt(s, 'DD') >= 2,
        ),
        fixed(
          'B',
          'Fast fleet with CV(B) <= 2, BB+CV <= 4, DD >= 2 routes to B',
          (s) => s.isFast && s.heavyCarrierCount <= 2 && s.capitalShipCount <= 4 && cnt(s, 'DD') >= 2,
        ),
        fixed('A', 'Slow fleet or BB >= 2 routes to A', (s) => !s.isFast || s.bbClassCount >= 2),
        always('B', 'Default route to B'),
      ],
    },
    A: {
      id: 'A',
      kind: 'empty',
      branches: [always('E')],
    },
    B: {
      id: 'B',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed(
          'C',
          'Fast 2CV(B) + 1CVL + <=1BB routes to air-raid C',
          (s) => s.isFast && s.heavyCarrierCount === 2 && cnt(s, 'CVL') === 1 && s.bbClassCount <= 1,
        ),
        fixed(
          'C',
          'Fast fleet with BB+CV <= 4 and DD >= 2 routes to C',
          (s) => s.isFast && s.capitalShipCount <= 4 && cnt(s, 'DD') >= 2,
        ),
        always('E', 'Otherwise routes to E'),
      ],
    },
    C: {
      id: 'C',
      kind: 'air-raid',
      defaultFormation: 3,
      branches: [
        fixed('D', 'Fast fleet with CV(B) <= 2 and BB+CV <= 4 routes to D', (s) => s.isFast && s.heavyCarrierCount <= 2 && s.capitalShipCount <= 4),
        always('G', 'Otherwise routes to G'),
      ],
    },
    D: {
      id: 'D',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('F', 'Fast fleet with DD >= 2 and BB <= 1 routes to F', (s) => s.isFast && cnt(s, 'DD') >= 2 && s.bbClassCount <= 1),
        always('G', 'Otherwise routes to G'),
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
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        los(2, 70, 62, 'O', 'M', 'Cn=2 LoS >= 70 routes to boss O (< 62 off-routes to M)'),
      ],
    },
    G: {
      id: 'G',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('F', 'Fast fleet with DD >= 2 routes to F', (s) => s.isFast && cnt(s, 'DD') >= 2),
        always('H', 'Otherwise routes to H'),
      ],
    },
    H: {
      id: 'H',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        los(2, 70, 62, 'O', 'N', 'Cn=2 LoS >= 70 routes to boss O (< 62 off-routes to N)'),
      ],
    },
    M: { id: 'M', kind: 'empty' },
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
  notes: 'Fast 1CL + 2DD + 3CA(V) (or 1FBB) takes night route C-I-O-K-E-Q with Cn=1 LoS >= 14.',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        fixed(
          'C',
          'Fast fleet with no CV, BB <= 1, CL >= 1, DD >= 2 routes to C',
          (s) => s.isFast && s.cvClassCount === 0 && s.bbClassCount <= 1 && cnt(s, 'CL') >= 1 && cnt(s, 'DD') >= 2,
        ),
        fixed(
          'C',
          'Fast fleet with no CV, BB <= 2, DD >= 2 routes to C',
          (s) => s.isFast && s.cvClassCount === 0 && s.bbClassCount <= 2 && cnt(s, 'DD') >= 2,
        ),
        always('A', 'Slow or carrier fleet routes to A'),
      ],
    },
    A: {
      id: 'A',
      kind: 'empty',
      branches: [always('D')],
    },
    C: {
      id: 'C',
      kind: 'empty',
      branches: [always('I')],
    },
    D: {
      id: 'D',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('G')],
    },
    E: {
      id: 'E',
      kind: 'empty',
      branches: [
        los(1, 14, 11, 'Q', 'L', 'Cn=1 LoS >= 14 routes to boss Q (< 11 off-routes to L)'),
      ],
    },
    G: {
      id: 'G',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('I')],
    },
    I: {
      id: 'I',
      kind: 'night',
      defaultFormation: 6,
      branches: [
        fixed(
          'O',
          'Fast fleet with no CV, BB <= 1, DD >= 2 routes to night node O',
          (s) => s.isFast && s.cvClassCount === 0 && s.bbClassCount <= 1 && cnt(s, 'DD') >= 2,
        ),
        always('J', 'Otherwise routes to J'),
      ],
    },
    J: {
      id: 'J',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('K')],
    },
    K: {
      id: 'K',
      kind: 'night',
      defaultFormation: 6,
      branches: [
        fixed(
          'E',
          'Fast fleet with no CV, BB <= 1, DD >= 2 routes to E',
          (s) => s.isFast && s.cvClassCount === 0 && s.bbClassCount <= 1 && cnt(s, 'DD') >= 2,
        ),
        always('P', 'Otherwise routes to night node P'),
      ],
    },
    L: { id: 'L', kind: 'empty' },
    N: { id: 'N', kind: 'night', defaultFormation: 1 },
    O: {
      id: 'O',
      kind: 'night',
      defaultFormation: 6,
      branches: [
        fixed('K', 'Fast fleet with no CV and BB <= 1 routes to K', (s) => s.isFast && s.cvClassCount === 0 && s.bbClassCount <= 1),
        always('P', 'Otherwise routes to P'),
      ],
    },
    P: {
      id: 'P',
      kind: 'night',
      defaultFormation: 1,
      branches: [
        los(1, 14, 11, 'Q', 'N', 'Cn=1 LoS >= 14 routes to boss Q (< 11 off-routes to N)'),
      ],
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
  notes: 'Fast middle/south route (no CV, BB <= 1, DD >= 3) uses M->P Cn=2 LoS >= 45; north surface route uses L->P Cn=2 LoS >= 60.',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        fixed(
          'A',
          'Fast fleet with no CV, BB <= 1, DD >= 3 takes middle/south route A',
          (s) => s.isFast && s.cvClassCount === 0 && s.bbClassCount <= 1 && cnt(s, 'DD') >= 3,
        ),
        fixed(
          'A',
          'Fast fleet with no CV, BB <= 1, CL >= 1, DD >= 2 takes middle/south route A',
          (s) => s.isFast && s.cvClassCount === 0 && s.bbClassCount <= 1 && cnt(s, 'CL') >= 1 && cnt(s, 'DD') >= 2,
        ),
        always('B', 'Carrier, multi-BB, or Slow fleet takes north route B'),
      ],
    },
    A: {
      id: 'A',
      kind: 'empty',
      branches: [always('D')],
    },
    B: {
      id: 'B',
      kind: 'maelstrom',
      branches: [always('F')],
    },
    D: {
      id: 'D',
      kind: 'empty',
      branches: [always('E')],
    },
    E: {
      id: 'E',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('H', 'Fast fleet with DD >= 3 and BB <= 1 routes to H', (s) => s.isFast && cnt(s, 'DD') >= 3 && s.bbClassCount <= 1),
        always('G', 'Otherwise routes to G'),
      ],
    },
    F: {
      id: 'F',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('G')],
    },
    G: {
      id: 'G',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('H', 'Fast fleet with no CV and DD >= 2 routes to H', (s) => s.isFast && s.cvClassCount === 0 && cnt(s, 'DD') >= 2),
        always('L', 'North surface route proceeds to L'),
      ],
    },
    H: {
      id: 'H',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('J', 'Fast fleet with DD >= 3 skips I directly to J', (s) => s.isFast && cnt(s, 'DD') >= 3),
        always('I', 'Otherwise routes to night node I'),
      ],
    },
    I: {
      id: 'I',
      kind: 'night',
      defaultFormation: 6,
      branches: [always('J')],
    },
    J: {
      id: 'J',
      kind: 'night',
      defaultFormation: 6,
      branches: [always('M')],
    },
    K: { id: 'K', kind: 'empty' },
    L: {
      id: 'L',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        los(2, 60, 45, 'P', 'O', 'North route Cn=2 LoS >= 60 routes to boss P (< 45 off-routes to O)'),
      ],
    },
    M: {
      id: 'M',
      kind: 'night',
      defaultFormation: 6,
      branches: [
        los(2, 45, 36, 'P', 'K', 'Middle/south route Cn=2 LoS >= 45 routes to boss P (< 36 off-routes to K)'),
      ],
    },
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
  notes: 'Central (Fast BB+CV <= 3, DD >= 2), South (no CV, DD >= 3 or SS >= 3), and North (BB+CV >= 4) all require Cn=2 LoS >= 66 to reach boss S.',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        fixed('A', 'Heavy fleet (BB+CV >= 4) takes north route A', (s) => s.capitalShipCount >= 4),
        fixed(
          'B',
          'Fast fleet with BB+CV <= 3 and DD >= 2 takes central/south route B',
          (s) => s.isFast && s.capitalShipCount <= 3 && cnt(s, 'DD') >= 2,
        ),
        fixed('B', 'Submarine fleet (SS+SSV >= 3) takes south route B', (s) => s.subCount >= 3),
        always('A', 'Otherwise takes north route A'),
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
      branches: [always('F')],
    },
    C: {
      id: 'C',
      kind: 'empty',
      branches: [always('G')],
    },
    D: {
      id: 'D',
      kind: 'maelstrom',
      branches: [always('H')],
    },
    F: {
      id: 'F',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('J', 'No CV with DD >= 3 or SS+SSV >= 3 takes south node J', (s) => s.cvClassCount === 0 && (cnt(s, 'DD') >= 3 || s.subCount >= 3)),
        always('D', 'Central route proceeds through maelstrom D'),
      ],
    },
    G: {
      id: 'G',
      kind: 'empty',
      branches: [always('K')],
    },
    H: {
      id: 'H',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('N')],
    },
    J: {
      id: 'J',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('N')],
    },
    K: {
      id: 'K',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('P')],
    },
    M: { id: 'M', kind: 'empty' },
    N: {
      id: 'N',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('O')],
    },
    O: {
      id: 'O',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        los(2, 66, 58, 'S', 'M', 'Central/south pre-boss Cn=2 LoS >= 66 routes to boss S (< 58 off-routes to M)'),
      ],
    },
    P: {
      id: 'P',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        los(2, 66, 58, 'S', 'Q', 'North pre-boss Cn=2 LoS >= 66 routes to boss S (< 58 off-routes to Q)'),
      ],
    },
    Q: { id: 'Q', kind: 'empty' },
    S: { id: 'S', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_6_1: MapRoutingDef = {
  mapId: '6-1',
  name: 'Central Sea Patrol',
  world: 6,
  startNode: 'START',
  bossNodes: ['K'],
  notes: 'Taigei/AS + 3SS(V) + CL/DD (or 1CV + 1CL + 1CLT + 3SS) routes C-F-G-H-K with Cn=4 LoS >= 36.',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        fixed('C', 'AS >= 1, SS+SSV >= 3, and no BB routes directly to C', (s) => cnt(s, 'AS') >= 1 && s.subCount >= 3 && s.bbClassCount === 0),
        fixed('C', 'SS+SSV >= 3, no BB, and CV <= 1 routes to C', (s) => s.subCount >= 3 && s.bbClassCount === 0 && s.cvClassCount <= 1),
        always('A', 'Otherwise routes to A'),
      ],
    },
    A: {
      id: 'A',
      kind: 'empty',
      branches: [always('D')],
    },
    C: {
      id: 'C',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('F', 'AS >= 1 and SS+SSV >= 3 skips E directly to F', (s) => cnt(s, 'AS') >= 1 && s.subCount >= 3),
        fixed('F', 'SS+SSV >= 3, CV <= 1, and no BB routes to F', (s) => s.subCount >= 3 && s.cvClassCount <= 1 && s.bbClassCount === 0),
        always('E', 'Otherwise routes to E'),
      ],
    },
    D: {
      id: 'D',
      kind: 'empty',
      branches: [always('E')],
    },
    E: {
      id: 'E',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('F', 'SS+SSV >= 3 routes to F', (s) => s.subCount >= 3),
        always('I', 'Insufficient submarines off-routes to I'),
      ],
    },
    F: {
      id: 'F',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('G', 'SS+SSV >= 3 and no BB routes to G', (s) => s.subCount >= 3 && s.bbClassCount === 0),
        always('I', 'Otherwise off-routes to I'),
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
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        los(4, 36, 25, 'K', 'J', 'Cn=4 LoS >= 36 routes to boss K (< 25 off-routes to J)'),
      ],
    },
    I: { id: 'I', kind: 'empty' },
    J: { id: 'J', kind: 'empty' },
    K: { id: 'K', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_6_2: MapRoutingDef = {
  mapId: '6-2',
  name: 'MS Islands Offing',
  world: 6,
  startNode: 'START',
  bossNodes: ['K'],
  notes: '3-battle MS route B-F-I-K requires BB+CV <= 2, DD >= 2, and Cn=3 LoS >= 32.',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        fixed('B', 'BB+CV <= 2 and DD >= 2 takes 3-battle route B-F-I-K', (s) => s.capitalShipCount <= 2 && cnt(s, 'DD') >= 2),
        always('A', 'Heavy fleet (BB+CV >= 3 or DD <= 1) routes north to A'),
      ],
    },
    A: {
      id: 'A',
      kind: 'empty',
      branches: [always('D')],
    },
    B: {
      id: 'B',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('F', 'BB+CV <= 2 and DD >= 2 skips E to F', (s) => s.capitalShipCount <= 2 && cnt(s, 'DD') >= 2),
        always('E', 'Otherwise routes to E'),
      ],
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
        fixed('F', 'BB+CV <= 2 routes to F', (s) => s.capitalShipCount <= 2),
        always('H', 'Heavy fleet routes to H'),
      ],
    },
    F: {
      id: 'F',
      kind: 'empty',
      branches: [always('I')],
    },
    G: { id: 'G', kind: 'empty' },
    H: {
      id: 'H',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        los(3, 40, 33, 'K', 'J', 'Heavy route Cn=3 LoS >= 40 routes to boss K (< 33 off-routes to J)'),
      ],
    },
    I: {
      id: 'I',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        los(3, 32, 27, 'K', 'G', '3-battle route Cn=3 LoS >= 32 routes to boss K (< 27 off-routes to G)'),
      ],
    },
    J: { id: 'J', kind: 'battle', defaultFormation: 1 },
    K: { id: 'K', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_6_3: MapRoutingDef = {
  mapId: '6-3',
  name: 'Guano Atoll Offing',
  world: 6,
  startNode: 'START',
  bossNodes: ['J'],
  notes: '1AV + 1CL + 4DD skips F (A-C-E-G-H-J); 1AV + 2CL + 3DD goes A-C-E-F-G-H-J; both require Cn=3 LoS >= 38.',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        fixed(
          'A',
          'Light fleet only (no BB/CV/CA/SS) routes to A',
          (s) => s.capitalShipCount === 0 && s.caClassCount === 0 && s.subCount === 0,
        ),
        always('B', 'Prohibited ship classes off-route to B'),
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
      branches: [always('D')],
    },
    C: {
      id: 'C',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed('E', 'AV >= 1, CL >= 1, and DD >= 3 routes to E', (s) => cnt(s, 'AV') >= 1 && cnt(s, 'CL') >= 1 && cnt(s, 'DD') >= 3),
        always('D', 'Otherwise off-routes to D'),
      ],
    },
    D: { id: 'D', kind: 'empty' },
    E: {
      id: 'E',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed(
          'G',
          '1AV + 1CL + 4DD skips F directly to resource node G',
          (s) => cnt(s, 'AV') <= 1 && cnt(s, 'CL') <= 1 && cnt(s, 'DD') >= 4,
        ),
        always('F', '2+ CL or 2+ AV routes through F'),
      ],
    },
    F: {
      id: 'F',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('G')],
    },
    G: {
      id: 'G',
      kind: 'resource',
      branches: [always('H')],
    },
    H: {
      id: 'H',
      kind: 'resource',
      branches: [
        los(3, 38, 36, 'J', 'I', 'Cn=3 LoS >= 38 routes to boss J (< 36 off-routes to I)'),
      ],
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
  notes: 'Left start (no CV, BB <= 1, DD >= 2, AV/Akitsushima or CL) takes A-D-C-F-N; right start takes M-K-J-I-N.',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        fixed(
          'A',
          'Left start: no CV, BB <= 1, DD >= 2, and AV (Akitsushima) or CL >= 1',
          (s) => s.cvClassCount === 0 && s.bbClassCount <= 1 && cnt(s, 'DD') >= 2 && (cnt(s, 'AV') >= 1 || cnt(s, 'CL') >= 1),
        ),
        always('M', 'Right start: carrier or multi-BB fleet starts at M'),
      ],
    },
    A: {
      id: 'A',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('D', 'Akitsushima/AV with BB <= 1 and DD >= 2 skips B directly to D', (s) => cnt(s, 'AV') >= 1 && s.bbClassCount <= 1 && cnt(s, 'DD') >= 2),
        fixed('D', 'Fast no-BB fleet with DD >= 3 skips B directly to D', (s) => s.isFast && s.bbClassCount === 0 && cnt(s, 'DD') >= 3),
        always('B', 'Otherwise routes through B'),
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
    F: {
      id: 'F',
      kind: 'air-raid',
      defaultFormation: 3,
      branches: [always('N', 'Left route proceeds to boss N')],
    },
    I: {
      id: 'I',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('N', 'Right route proceeds to boss N')],
    },
    J: {
      id: 'J',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('I')],
    },
    K: {
      id: 'K',
      kind: 'air-raid',
      defaultFormation: 3,
      branches: [always('J')],
    },
    M: {
      id: 'M',
      kind: 'battle',
      defaultFormation: 1,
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
  notes: 'North route (1BB+2CV+1CA+1CL+1DD): A-C-D-G-M; South route (1BB+1CAV+1CLT+1CL+2DD): B-F-I-J-M.',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        fixed(
          'B',
          'South route: no CV, BB <= 2, CL >= 1, DD >= 2 starts at B',
          (s) => s.cvClassCount === 0 && s.bbClassCount <= 2 && cnt(s, 'CL') >= 1 && cnt(s, 'DD') >= 2,
        ),
        always('A', 'North route: carrier fleet starts at A'),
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
      branches: [always('F')],
    },
    C: {
      id: 'C',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('D', 'BB+CV <= 3 and DD >= 1 routes directly to D', (s) => s.capitalShipCount <= 3 && cnt(s, 'DD') >= 1),
        always('E', 'Heavier north fleet detours to E'),
      ],
    },
    D: {
      id: 'D',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('G', 'BB+CV <= 3 routes directly to air-raid G', (s) => s.capitalShipCount <= 3),
        always('H', 'BB+CV >= 4 detours through H'),
      ],
    },
    E: {
      id: 'E',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('D')],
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
      branches: [always('M', 'North route proceeds to boss M')],
    },
    H: {
      id: 'H',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('G')],
    },
    I: {
      id: 'I',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('J', 'South route (no CV, BB <= 2, DD >= 2) routes to night node J', (s) => s.cvClassCount === 0 && s.bbClassCount <= 2 && cnt(s, 'DD') >= 2),
        always('L', 'Otherwise off-routes to L'),
      ],
    },
    J: {
      id: 'J',
      kind: 'night',
      defaultFormation: 1,
      branches: [always('M', 'South route proceeds to boss M')],
    },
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
        fixed(
          'D',
          '5-ship 1CL + 4(DD+DE) fleet routes to sub node D',
          (s) => s.shipCount <= 5 && cnt(s, 'CL') === 1 && s.escortCount >= 4 && s.capitalShipCount === 0 && s.caClassCount === 0,
        ),
        fixed(
          'D',
          '<=5-ship light escort fleet routes to D',
          (s) => s.shipCount <= 5 && s.escortCount >= 3 && s.capitalShipCount === 0 && s.caClassCount === 0,
        ),
        always('A', '6-ship or heavy fleet off-routes to A'),
      ],
    },
    A: {
      id: 'A',
      kind: 'empty',
      branches: [always('B')],
    },
    B: {
      id: 'B',
      kind: 'empty',
      branches: [always('C')],
    },
    C: {
      id: 'C',
      kind: 'empty',
      branches: [always('F')],
    },
    D: {
      id: 'D',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed('E', '<=5-ship 1CL + 4(DD+DE) routes to E', (s) => s.shipCount <= 5 && cnt(s, 'CL') === 1 && s.escortCount >= 4),
        fixed('E', '<=5-ship escort fleet routes to E', (s) => s.shipCount <= 5 && s.escortCount >= 3 && s.capitalShipCount === 0),
        always('F', 'Otherwise off-routes to F'),
      ],
    },
    E: {
      id: 'E',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('G')],
    },
    F: { id: 'F', kind: 'empty' },
    G: {
      id: 'G',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('H', '<=5-ship 1CL + 4(DD+DE) routes to H', (s) => s.shipCount <= 5 && cnt(s, 'CL') === 1 && s.escortCount >= 4),
        fixed('H', '<=5-ship escort fleet routes to H', (s) => s.shipCount <= 5 && s.escortCount >= 3 && s.capitalShipCount === 0),
        always('I', 'Otherwise off-routes to I'),
      ],
    },
    H: {
      id: 'H',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed('K', '<=5-ship fleet with DD+DE >= 4 guarantees boss K', (s) => s.shipCount <= 5 && s.escortCount >= 4),
        random([{ to: 'K', weight: 50 }, { to: 'J', weight: 50 }], 'Otherwise random K/J'),
      ],
    },
    I: { id: 'I', kind: 'empty' },
    J: { id: 'J', kind: 'sub', defaultFormation: 5 },
    K: { id: 'K', kind: 'boss', defaultFormation: 5 },
  },
};

const MAP_7_2: MapRoutingDef = {
  mapId: '7-2',
  name: 'Tawi-Tawi Anchorage Offing',
  world: 7,
  startNode: 'START',
  bossNodes: ['G', 'M'],
  notes: 'Phase 1 (boss G): 4-5 ship ASW fleet C-E-G. Phase 2 (boss M): Fast 1FBB+2CVL+1CL+2DD takes B-C-D-I-M with Cn=4 LoS >= 69.',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        fixed(
          'C',
          'Phase 1: <=5-ship ASW fleet (no BB/CV, CVL <= 1, DD+DE >= 3) starts at C',
          (s, ctx) =>
            (ctx.phase ?? 1) === 1 &&
            s.shipCount <= 5 &&
            s.bbClassCount === 0 &&
            s.heavyCarrierCount === 0 &&
            cnt(s, 'CVL') <= 1 &&
            s.escortCount >= 3,
        ),
        fixed(
          'B',
          'Phase 2: Fast fleet (BB <= 1, CV+CVL <= 2, DD >= 2) routes to B',
          (s, ctx) => ctx.phase === 2 && s.isFast && s.bbClassCount <= 1 && s.cvClassCount <= 2 && cnt(s, 'DD') >= 2,
        ),
        fixed('B', 'Phase 1 fallback routes to B', (_s, ctx) => (ctx.phase ?? 1) === 1),
        always('A', 'Phase 2 slow/heavy fleet routes to A'),
      ],
    },
    A: {
      id: 'A',
      kind: 'empty',
      branches: [always('B')],
    },
    B: {
      id: 'B',
      kind: 'sub',
      defaultFormation: 5,
      branches: [always('C')],
    },
    C: {
      id: 'C',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed(
          'E',
          'Phase 1: <=5-ship ASW fleet routes to E',
          (s, ctx) =>
            (ctx.phase ?? 1) === 1 &&
            s.shipCount <= 5 &&
            s.bbClassCount === 0 &&
            s.heavyCarrierCount === 0 &&
            s.escortCount >= 3,
        ),
        fixed('F', 'Phase 1 heavy/6-ship fleet off-routes to F', (_s, ctx) => (ctx.phase ?? 1) === 1),
        fixed(
          'D',
          'Phase 2: Fast fleet (BB <= 1, CV+CVL <= 2, DD >= 2) routes to D',
          (s, ctx) => ctx.phase === 2 && s.isFast && s.bbClassCount <= 1 && s.cvClassCount <= 2 && cnt(s, 'DD') >= 2,
        ),
        always('H', 'Phase 2 heavier/slow fleet detours through H'),
      ],
    },
    D: {
      id: 'D',
      kind: 'empty',
      branches: [always('I')],
    },
    E: {
      id: 'E',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed('G', '<=5-ship ASW fleet reaches Phase 1 boss G', (s) => s.shipCount <= 5 && s.escortCount >= 3),
        always('F', 'Otherwise off-routes to F'),
      ],
    },
    F: { id: 'F', kind: 'empty' },
    G: { id: 'G', kind: 'boss', defaultFormation: 5 },
    H: {
      id: 'H',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('I')],
    },
    I: {
      id: 'I',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        los(4, 69, 60, 'M', 'K', 'Phase 2 Cn=4 LoS >= 69 routes to boss M (< 60 off-routes to K)'),
      ],
    },
    K: { id: 'K', kind: 'empty' },
    M: { id: 'M', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_7_3: MapRoutingDef = {
  mapId: '7-3',
  name: 'Penang Island Offing',
  world: 7,
  startNode: 'START',
  bossNodes: ['E', 'P'],
  notes: 'Phase 1 (boss E): Fast no-BB/CV fleet A-C-D-E. Phase 2 (boss P): Fast no-CV, BB <= 1, DD >= 2 fleet A-C-D-G-J-P.',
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
          'Fast fleet with no CV, BB <= 1, DD >= 2 skips B directly to C',
          (s) => s.isFast && s.cvClassCount === 0 && s.bbClassCount <= 1 && cnt(s, 'DD') >= 2,
        ),
        always('B', 'Slow or heavy fleet detours through B'),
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
      branches: [always('D')],
    },
    D: {
      id: 'D',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed(
          'E',
          'Phase 1: Fast fleet with no BB/CV reaches boss E',
          (s, ctx) => (ctx.phase ?? 1) === 1 && s.isFast && s.cvClassCount === 0 && s.bbClassCount === 0,
        ),
        fixed('F', 'Phase 1 slow/heavy fleet off-routes to F', (_s, ctx) => (ctx.phase ?? 1) === 1),
        fixed(
          'G',
          'Phase 2: Fast fleet with no CV, BB <= 1, DD >= 2 routes to G',
          (s, ctx) => ctx.phase === 2 && s.isFast && s.cvClassCount === 0 && s.bbClassCount <= 1 && cnt(s, 'DD') >= 2,
        ),
        always('H', 'Phase 2 slow/heavy fleet detours through H'),
      ],
    },
    E: { id: 'E', kind: 'boss', defaultFormation: 1 },
    F: { id: 'F', kind: 'empty' },
    G: {
      id: 'G',
      kind: 'empty',
      branches: [always('J')],
    },
    H: {
      id: 'H',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('J')],
    },
    J: {
      id: 'J',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed(
          'P',
          'Phase 2: Fast fleet with no CV, BB <= 1, DD >= 2 reaches boss P',
          (s) => s.isFast && s.cvClassCount === 0 && s.bbClassCount <= 1 && cnt(s, 'DD') >= 2,
        ),
        always('K', 'Otherwise detours through K'),
      ],
    },
    K: {
      id: 'K',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('P', 'DD >= 1 reaches boss P', (s) => cnt(s, 'DD') >= 1),
        always('L', 'No DD off-routes to L'),
      ],
    },
    L: { id: 'L', kind: 'empty' },
    P: { id: 'P', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_7_4: MapRoutingDef = {
  mapId: '7-4',
  name: 'Showa Sea Area',
  world: 7,
  startNode: 'START',
  bossNodes: ['P'],
  notes: 'DE/DD/CVL/CL/BBV comp (no CV(B), BB <= 1, CVL <= 1, DD+DE >= 3) takes A-B-E-J-L-P with Cn=4 LoS >= 37.',
  nodes: {
    START: {
      id: 'START',
      kind: 'start',
      branches: [
        fixed(
          'A',
          'No CV(B), BB <= 1, CVL <= 1, and DD+DE >= 3 routes to A',
          (s) => s.heavyCarrierCount === 0 && s.bbClassCount <= 1 && cnt(s, 'CVL') <= 1 && s.escortCount >= 3,
        ),
        always('B', 'Otherwise routes directly to B'),
      ],
    },
    A: {
      id: 'A',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('B')],
    },
    B: {
      id: 'B',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed(
          'E',
          'No CV(B), BB <= 1, CVL <= 1, and DD+DE >= 3 routes to E',
          (s) => s.heavyCarrierCount === 0 && s.bbClassCount <= 1 && cnt(s, 'CVL') <= 1 && s.escortCount >= 3,
        ),
        always('F', 'Heavy fleet routes to F'),
      ],
    },
    E: {
      id: 'E',
      kind: 'sub',
      defaultFormation: 5,
      branches: [
        fixed('J', 'DD+DE >= 3 and no CV(B) routes to J', (s) => s.escortCount >= 3 && s.heavyCarrierCount === 0),
        always('H', 'Otherwise detours through air-raid H'),
      ],
    },
    F: {
      id: 'F',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('I')],
    },
    H: {
      id: 'H',
      kind: 'air-raid',
      defaultFormation: 3,
      branches: [always('J')],
    },
    I: {
      id: 'I',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('K')],
    },
    J: {
      id: 'J',
      kind: 'sub',
      defaultFormation: 5,
      branches: [always('L')],
    },
    K: {
      id: 'K',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('N')],
    },
    L: {
      id: 'L',
      kind: 'air-raid',
      defaultFormation: 3,
      branches: [
        los(4, 37, 31, 'P', 'O', 'Cn=4 LoS >= 37 routes to boss P (< 31 off-routes to O)'),
      ],
    },
    M: { id: 'M', kind: 'empty' },
    N: {
      id: 'N',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        los(4, 37, 31, 'P', 'M', 'Heavy route Cn=4 LoS >= 37 routes to boss P (< 31 off-routes to M)'),
      ],
    },
    O: { id: 'O', kind: 'empty' },
    P: { id: 'P', kind: 'boss', defaultFormation: 1 },
  },
};

const MAP_7_5: MapRoutingDef = {
  mapId: '7-5',
  name: 'Java Sea / Batavia Offing',
  world: 7,
  startNode: 'START',
  bossNodes: ['K', 'Q', 'T'],
  notes: '3-phase map: Phase 1 boss K (A-B-C-F-K), Phase 2 boss Q (A-B-C-F-M-Q), Phase 3 boss T (A-B-C-F-M-R-T with Cn=2 LoS >= 40).',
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
        fixed('B', 'Fast fleet with BB+CV <= 3 and DD >= 2 routes to B', (s) => s.isFast && s.capitalShipCount <= 3 && cnt(s, 'DD') >= 2),
        always('D', 'Slow or heavy fleet detours through D'),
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
      kind: 'sub',
      defaultFormation: 5,
      branches: [always('F')],
    },
    D: {
      id: 'D',
      kind: 'battle',
      defaultFormation: 1,
      branches: [always('C')],
    },
    F: {
      id: 'F',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed(
          'K',
          'Phase 1: BB+CV <= 3 and DD >= 2 reaches boss K',
          (s, ctx) => (ctx.phase ?? 1) === 1 && s.capitalShipCount <= 3 && cnt(s, 'DD') >= 2,
        ),
        fixed(
          'M',
          'Phase 2/3: BB+CV <= 3 and DD >= 2 routes to M',
          (s, ctx) => (ctx.phase ?? 1) >= 2 && s.capitalShipCount <= 3 && cnt(s, 'DD') >= 2,
        ),
        always('J', 'Heavy fleet detours through J'),
      ],
    },
    J: {
      id: 'J',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed('K', 'Phase 1 merges to boss K', (_s, ctx) => (ctx.phase ?? 1) === 1),
        always('M', 'Phase 2/3 merges to M'),
      ],
    },
    K: { id: 'K', kind: 'boss', defaultFormation: 1 },
    M: {
      id: 'M',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        fixed(
          'Q',
          'Phase 2: BB+CV <= 3 and DD >= 2 reaches boss Q',
          (s, ctx) => ctx.phase === 2 && s.capitalShipCount <= 3 && cnt(s, 'DD') >= 2,
        ),
        fixed(
          'R',
          'Phase 3: BB+CV <= 3 and DD >= 2 routes to R',
          (s, ctx) => ctx.phase === 3 && s.capitalShipCount <= 3 && cnt(s, 'DD') >= 2,
        ),
        fixed('N', 'Phase 2/3 heavy fleet off-routes to N', (_s, ctx) => (ctx.phase ?? 1) >= 2),
        always('Q', 'Fallback to Q'),
      ],
    },
    N: { id: 'N', kind: 'empty' },
    Q: { id: 'Q', kind: 'boss', defaultFormation: 1 },
    R: {
      id: 'R',
      kind: 'battle',
      defaultFormation: 1,
      branches: [
        los(2, 40, 32, 'T', 'S', 'Phase 3 Cn=2 LoS >= 40 routes to boss T (< 32 off-routes to S)'),
      ],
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

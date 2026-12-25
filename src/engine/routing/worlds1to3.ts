import type {
  BranchOutcome,
  FleetCompositionSummary,
  MapRoutingDef,
  RoutingEdgeRule,
} from './types';

export type World1To3MapId =
  | '1-1'
  | '1-2'
  | '1-3'
  | '1-4'
  | '1-5'
  | '1-6'
  | '2-1'
  | '2-2'
  | '2-3'
  | '2-4'
  | '2-5'
  | '3-1'
  | '3-2'
  | '3-3'
  | '3-4'
  | '3-5';

const always = (): boolean => true;

const c = (s: FleetCompositionSummary, shipType: string): number =>
  s.counts[shipType] ?? 0;

const fixed = (to: string): BranchOutcome => ({ kind: 'fixed', to });

const random = (
  edges: ReadonlyArray<{ to: string; weight: number }>,
): BranchOutcome => ({
  kind: 'random',
  edges,
});

const los = (
  cn: 1 | 2 | 3 | 4,
  lowThreshold: number,
  highThreshold: number,
  highNode: string,
  lowNode: string,
): BranchOutcome => ({
  kind: 'los',
  cn,
  lowThreshold,
  highThreshold,
  highNode,
  lowNode,
});

const fixedRule = (to: string, description = 'Fixed path'): RoutingEdgeRule => ({
  description,
  when: always,
  outcome: fixed(to),
});

/**
 * KanColle HTML5 (Phase 2) routing definitions for Worlds 1-3 (all 16 Normal & EO maps).
 * Rules follow English KanColle Wiki / TsunKit Phase 2 branching tables.
 */
export const WORLDS_1_TO_3_MAPS: Record<World1To3MapId, MapRoutingDef> = {
  // ---------------------------------------------------------------------------
  // WORLD 1
  // ---------------------------------------------------------------------------
  '1-1': {
    mapId: '1-1',
    name: 'Chinjufu Front Waters',
    world: 1,
    startNode: 'START',
    bossNodes: ['C'],
    maxShips: 6,
    notes: 'Random split at A between dead-end B and Boss C.',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [fixedRule('A', 'Start -> A')],
      },
      A: {
        id: 'A',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'Random split at A (50% Boss C, 50% dead-end B)',
            when: always,
            outcome: random([
              { to: 'C', weight: 50 },
              { to: 'B', weight: 50 },
            ]),
          },
        ],
      },
      B: {
        id: 'B',
        kind: 'battle',
        defaultFormation: 1,
      },
      C: {
        id: 'C',
        kind: 'boss',
        defaultFormation: 1,
      },
    },
  },

  '1-2': {
    mapId: '1-2',
    name: 'Nansei Islands Waters',
    world: 1,
    startNode: 'START',
    bossNodes: ['E'],
    maxShips: 6,
    notes: '<=5 ships with DD+DE >= 4 (e.g. 1CL+4DD or 5DD) guarantees A -> E boss.',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [
          {
            description: '<=5 ships and DD+DE >= 4 routes north to A',
            when: (s) => s.shipCount <= 5 && s.escortCount >= 4,
            outcome: fixed('A'),
          },
          {
            description: '<=5 ships with no BB/CV routes A (60%) / C (40%)',
            when: (s) => s.shipCount <= 5 && s.capitalShipCount === 0,
            outcome: random([
              { to: 'A', weight: 60 },
              { to: 'C', weight: 40 },
            ]),
          },
          {
            description: 'Heavier or 6-ship fleets route south to C',
            when: always,
            outcome: fixed('C'),
          },
        ],
      },
      A: {
        id: 'A',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: '<=5 ships and DD+DE >= 4 guarantees Boss E',
            when: (s) => s.shipCount <= 5 && s.escortCount >= 4,
            outcome: fixed('E'),
          },
          {
            description: 'Otherwise random split E (50%) / B (50%)',
            when: always,
            outcome: random([
              { to: 'E', weight: 50 },
              { to: 'B', weight: 50 },
            ]),
          },
        ],
      },
      B: {
        id: 'B',
        kind: 'empty',
      },
      C: {
        id: 'C',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: '6-ship fleets off-route to D more often',
            when: (s) => s.shipCount >= 6,
            outcome: random([
              { to: 'E', weight: 40 },
              { to: 'D', weight: 60 },
            ]),
          },
          {
            description: 'Otherwise random split E (50%) / D (50%)',
            when: always,
            outcome: random([
              { to: 'E', weight: 50 },
              { to: 'D', weight: 50 },
            ]),
          },
        ],
      },
      D: {
        id: 'D',
        kind: 'resource',
      },
      E: {
        id: 'E',
        kind: 'boss',
        defaultFormation: 1,
      },
    },
  },

  '1-3': {
    mapId: '1-3',
    name: 'Seikan Sea',
    world: 1,
    startNode: 'START',
    bossNodes: ['J'],
    maxShips: 6,
    notes: 'No CV/CVB and DD+DE >= 4 (e.g. 2CVL+4DD or 1CL+5DD) guarantees A -> C -> F -> J.',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [fixedRule('A', 'Start -> A')],
      },
      A: {
        id: 'A',
        kind: 'empty',
        branches: [
          {
            description: 'Standard/Armored Carriers (CV/CVB) off-route to B',
            when: (s) => s.heavyCarrierCount >= 1,
            outcome: fixed('B'),
          },
          {
            description: 'DD+DE >= 4 or BB-class >= 1 routes to C',
            when: (s) => s.escortCount >= 4 || s.bbClassCount >= 1,
            outcome: fixed('C'),
          },
          {
            description: 'Otherwise random split C (50%) / B (50%)',
            when: always,
            outcome: random([
              { to: 'C', weight: 50 },
              { to: 'B', weight: 50 },
            ]),
          },
        ],
      },
      B: {
        id: 'B',
        kind: 'resource',
        branches: [fixedRule('D', 'B -> D')],
      },
      C: {
        id: 'C',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'CV/CVB off-routes to maelstrom D',
            when: (s) => s.heavyCarrierCount >= 1,
            outcome: fixed('D'),
          },
          {
            description: 'DD+DE >= 4 routes directly to F',
            when: (s) => s.escortCount >= 4,
            outcome: fixed('F'),
          },
          {
            description: 'Otherwise random split F (50%) / E (50%)',
            when: always,
            outcome: random([
              { to: 'F', weight: 50 },
              { to: 'E', weight: 50 },
            ]),
          },
        ],
      },
      D: {
        id: 'D',
        kind: 'maelstrom',
        branches: [fixedRule('G', 'D -> G dead-end')],
      },
      E: {
        id: 'E',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('F', 'E -> F')],
      },
      F: {
        id: 'F',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'DD+DE >= 4 and no CV/CVB guarantees Boss J',
            when: (s) => s.escortCount >= 4 && s.heavyCarrierCount === 0,
            outcome: fixed('J'),
          },
          {
            description: 'Otherwise random split J (50%) / H (50%)',
            when: always,
            outcome: random([
              { to: 'J', weight: 50 },
              { to: 'H', weight: 50 },
            ]),
          },
        ],
      },
      G: {
        id: 'G',
        kind: 'empty',
      },
      H: {
        id: 'H',
        kind: 'resource',
      },
      J: {
        id: 'J',
        kind: 'boss',
        defaultFormation: 1,
      },
    },
  },

  '1-4': {
    mapId: '1-4',
    name: 'Nansei Islands Defense Line',
    world: 1,
    startNode: 'START',
    bossNodes: ['L'],
    maxShips: 6,
    notes: 'DD+DE >= 4 guarantees Boss L (e.g. 2CVL+4DD or 1CL+1CVL+4DD).',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [
          {
            description: '4+ Submarines route south to C',
            when: (s) => s.subCount >= 4,
            outcome: fixed('C'),
          },
          {
            description: 'DD+DE >= 4 routes north to A',
            when: (s) => s.escortCount >= 4,
            outcome: fixed('A'),
          },
          {
            description: 'Otherwise random split A (50%) / C (50%)',
            when: always,
            outcome: random([
              { to: 'A', weight: 50 },
              { to: 'C', weight: 50 },
            ]),
          },
        ],
      },
      A: {
        id: 'A',
        kind: 'empty',
        branches: [fixedRule('B', 'A -> B')],
      },
      B: {
        id: 'B',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'DD+DE >= 4 or (no BB + CL>=1 + DD+DE>=3) routes to D',
            when: (s) =>
              s.escortCount >= 4 ||
              (s.bbClassCount === 0 && c(s, 'CL') >= 1 && s.escortCount >= 3),
            outcome: fixed('D'),
          },
          {
            description: 'Otherwise random split D (50%) / E (50%)',
            when: always,
            outcome: random([
              { to: 'D', weight: 50 },
              { to: 'E', weight: 50 },
            ]),
          },
        ],
      },
      C: {
        id: 'C',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('F', 'C -> F')],
      },
      D: {
        id: 'D',
        kind: 'empty',
        branches: [fixedRule('E', 'D -> E')],
      },
      E: {
        id: 'E',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'DD+DE >= 4 guarantees H -> Boss L',
            when: (s) => s.escortCount >= 4,
            outcome: fixed('H'),
          },
          {
            description: 'Otherwise random split H (60%) / G (40%)',
            when: always,
            outcome: random([
              { to: 'H', weight: 60 },
              { to: 'G', weight: 40 },
            ]),
          },
        ],
      },
      F: {
        id: 'F',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'DD+DE >= 4 routes to J',
            when: (s) => s.escortCount >= 4,
            outcome: fixed('J'),
          },
          {
            description: 'Otherwise random split J (50%) / I (50%)',
            when: always,
            outcome: random([
              { to: 'J', weight: 50 },
              { to: 'I', weight: 50 },
            ]),
          },
        ],
      },
      G: {
        id: 'G',
        kind: 'resource',
      },
      H: {
        id: 'H',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('L', 'H -> Boss L')],
      },
      I: {
        id: 'I',
        kind: 'resource',
      },
      J: {
        id: 'J',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'DD+DE >= 4 guarantees Boss L',
            when: (s) => s.escortCount >= 4,
            outcome: fixed('L'),
          },
          {
            description: 'Otherwise random split L (70%) / K (30%)',
            when: always,
            outcome: random([
              { to: 'L', weight: 70 },
              { to: 'K', weight: 30 },
            ]),
          },
        ],
      },
      K: {
        id: 'K',
        kind: 'battle',
        defaultFormation: 1,
      },
      L: {
        id: 'L',
        kind: 'boss',
        defaultFormation: 1,
      },
    },
  },

  '1-5': {
    mapId: '1-5',
    name: 'Chinjufu Adjacent Waters (EO)',
    world: 1,
    startNode: 'START',
    bossNodes: ['J'],
    maxShips: 6,
    notes:
      'ASW EO: <=4 ships with no BB/CV, <=1 CVL/AV/LHA, <=2 CL, and DD+DE >= 2 guarantees A -> D -> F -> G -> J.',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [fixedRule('A', 'Start -> A (sub)')],
      },
      A: {
        id: 'A',
        kind: 'sub',
        defaultFormation: 5,
        branches: [
          {
            description: '<=4 ships routes to D',
            when: (s) => s.shipCount <= 4,
            outcome: fixed('D'),
          },
          {
            description: '5+ ships off-route to B',
            when: always,
            outcome: fixed('B'),
          },
        ],
      },
      B: {
        id: 'B',
        kind: 'sub',
        defaultFormation: 5,
        branches: [fixedRule('C', 'B -> C dead-end')],
      },
      C: {
        id: 'C',
        kind: 'sub',
        defaultFormation: 5,
      },
      D: {
        id: 'D',
        kind: 'sub',
        defaultFormation: 5,
        branches: [
          {
            description:
              '<=4 ships, no BB/CV/SS, <=2 CL, <=1 CVL+AV+LHA routes to F',
            when: (s) =>
              s.shipCount <= 4 &&
              s.bbClassCount === 0 &&
              s.heavyCarrierCount === 0 &&
              s.subCount === 0 &&
              c(s, 'CL') <= 2 &&
              c(s, 'CVL') + c(s, 'AV') + c(s, 'LHA') <= 1,
            outcome: fixed('F'),
          },
          {
            description: 'Otherwise off-route to E',
            when: always,
            outcome: fixed('E'),
          },
        ],
      },
      E: {
        id: 'E',
        kind: 'sub',
        defaultFormation: 5,
      },
      F: {
        id: 'F',
        kind: 'sub',
        defaultFormation: 5,
        branches: [
          {
            description:
              '<=4 ships with DD+DE >= 2, no BB/CV, <=1 CVL+AV+LHA routes to G',
            when: (s) =>
              s.shipCount <= 4 &&
              s.escortCount >= 2 &&
              s.bbClassCount === 0 &&
              s.heavyCarrierCount === 0 &&
              c(s, 'CL') <= 2 &&
              c(s, 'CVL') + c(s, 'AV') + c(s, 'LHA') <= 1,
            outcome: fixed('G'),
          },
          {
            description: 'Otherwise off-route to H',
            when: always,
            outcome: fixed('H'),
          },
        ],
      },
      G: {
        id: 'G',
        kind: 'empty',
        branches: [
          {
            description:
              '<=4 ships with valid OASW comp (DD+DE >= 2, <=1 CVL/AV/LHA) guarantees Boss J',
            when: (s) =>
              s.shipCount <= 4 &&
              s.escortCount >= 2 &&
              s.bbClassCount === 0 &&
              s.heavyCarrierCount === 0 &&
              c(s, 'CL') <= 2 &&
              c(s, 'CVL') + c(s, 'AV') + c(s, 'LHA') <= 1,
            outcome: fixed('J'),
          },
          {
            description: 'Otherwise off-route to I',
            when: always,
            outcome: fixed('I'),
          },
        ],
      },
      H: {
        id: 'H',
        kind: 'sub',
        defaultFormation: 5,
      },
      I: {
        id: 'I',
        kind: 'resource',
      },
      J: {
        id: 'J',
        kind: 'boss',
        defaultFormation: 5,
      },
    },
  },

  '1-6': {
    mapId: '1-6',
    name: 'Chinjufu Sea Route (EO)',
    world: 1,
    startNode: 'START',
    bossNodes: ['N'],
    maxShips: 6,
    notes:
      'Goal is anchor node N. 1CL+5DD takes the south route START -> A -> E -> G -> F -> B -> N.',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [
          {
            description:
              'Light torpedo squadron (0 BB/CV/SS, <=2 CL, DD+DE >= 4) routes south to A',
            when: (s) =>
              s.capitalShipCount === 0 &&
              s.subCount === 0 &&
              c(s, 'CL') <= 2 &&
              s.escortCount >= 4,
            outcome: fixed('A'),
          },
          {
            description: 'Heavier fleets route north to C',
            when: always,
            outcome: fixed('C'),
          },
        ],
      },
      A: {
        id: 'A',
        kind: 'empty',
        branches: [fixedRule('E', 'A -> E (sub)')],
      },
      E: {
        id: 'E',
        kind: 'sub',
        defaultFormation: 5,
        branches: [
          {
            description: '1CL+5DD / light escort fleet routes to resource G',
            when: (s) => s.capitalShipCount === 0 && s.escortCount >= 4,
            outcome: fixed('G'),
          },
          {
            description: 'Otherwise routes directly to air-raid F',
            when: always,
            outcome: fixed('F'),
          },
        ],
      },
      G: {
        id: 'G',
        kind: 'resource',
        branches: [fixedRule('F', 'G -> F (air-raid)')],
      },
      F: {
        id: 'F',
        kind: 'air-raid',
        defaultFormation: 3,
        branches: [fixedRule('B', 'F -> B')],
      },
      B: {
        id: 'B',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('N', 'B -> Anchor N')],
      },
      C: {
        id: 'C',
        kind: 'empty',
        branches: [fixedRule('H', 'C -> H')],
      },
      H: {
        id: 'H',
        kind: 'empty',
        branches: [fixedRule('K', 'H -> K')],
      },
      K: {
        id: 'K',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'BBV/CVL north fleet routes via M -> J',
            when: (s) => s.capitalShipCount <= 2 && s.heavyCarrierCount === 0,
            outcome: fixed('M'),
          },
          {
            description: 'Heavy fleets detour via air-raid L',
            when: always,
            outcome: fixed('L'),
          },
        ],
      },
      L: {
        id: 'L',
        kind: 'air-raid',
        defaultFormation: 3,
        branches: [fixedRule('D', 'L -> D')],
      },
      M: {
        id: 'M',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('J', 'M -> J')],
      },
      J: {
        id: 'J',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'Non-heavy north fleets proceed to D -> N',
            when: (s) => s.heavyCarrierCount === 0 && s.bbClassCount <= 2,
            outcome: fixed('D'),
          },
          {
            description: 'Overweight fleets risk off-routing to I',
            when: always,
            outcome: random([
              { to: 'D', weight: 50 },
              { to: 'I', weight: 50 },
            ]),
          },
        ],
      },
      I: {
        id: 'I',
        kind: 'empty',
      },
      D: {
        id: 'D',
        kind: 'air-raid',
        defaultFormation: 3,
        branches: [fixedRule('N', 'D -> Anchor N')],
      },
      N: {
        id: 'N',
        kind: 'anchor',
      },
    },
  },

  // ---------------------------------------------------------------------------
  // WORLD 2
  // ---------------------------------------------------------------------------
  '2-1': {
    mapId: '2-1',
    name: 'Nansei Islands Near Sea',
    world: 2,
    startNode: 'START',
    bossNodes: ['H'],
    maxShips: 6,
    notes: 'Fast light fleet (1CL+4DD+1AV or 1CL+5DD) or all-SS routes C -> E -> D -> H.',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [fixedRule('C', 'Start -> C')],
      },
      C: {
        id: 'C',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'All submarines or Fast fleet with <=2 capital ships routes to E',
            when: (s) =>
              (s.shipCount > 0 && s.subCount === s.shipCount) ||
              (s.isFast && s.capitalShipCount <= 2 && s.escortCount >= 2),
            outcome: fixed('E'),
          },
          {
            description: 'Fleets with <=4 capital ships route directly to D',
            when: (s) => s.capitalShipCount <= 4,
            outcome: fixed('D'),
          },
          {
            description: '5+ capital ships off-route to A',
            when: always,
            outcome: fixed('A'),
          },
        ],
      },
      A: {
        id: 'A',
        kind: 'empty',
        branches: [fixedRule('B', 'A -> B')],
      },
      B: {
        id: 'B',
        kind: 'empty',
        branches: [fixedRule('G', 'B -> G dead-end')],
      },
      E: {
        id: 'E',
        kind: 'empty',
        branches: [fixedRule('D', 'E -> D')],
      },
      D: {
        id: 'D',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description:
              '<=2 capital ships (or all-SS, or Fast with <=3 capital & DD+DE>=2) guarantees Boss H',
            when: (s) =>
              (s.shipCount > 0 && s.subCount === s.shipCount) ||
              s.capitalShipCount <= 2 ||
              (s.isFast && s.capitalShipCount <= 3 && s.escortCount >= 2),
            outcome: fixed('H'),
          },
          {
            description: 'Otherwise random split H (60%) / G (40%)',
            when: always,
            outcome: random([
              { to: 'H', weight: 60 },
              { to: 'G', weight: 40 },
            ]),
          },
        ],
      },
      G: {
        id: 'G',
        kind: 'empty',
      },
      H: {
        id: 'H',
        kind: 'boss',
        defaultFormation: 1,
      },
    },
  },

  '2-2': {
    mapId: '2-2',
    name: 'Bashi Strait',
    world: 2,
    startNode: 'START',
    bossNodes: ['K'],
    maxShips: 6,
    notes: '1AV + 2CVL + 1CL + 2DD (or 0 BB/CV + DD+DE>=2) guarantees C -> E -> K (2 battles).',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [
          {
            description: 'AV >= 1 or <=2 capital ships or all-SS routes to C',
            when: (s) =>
              c(s, 'AV') >= 1 ||
              s.capitalShipCount <= 2 ||
              (s.shipCount > 0 && s.subCount === s.shipCount),
            outcome: fixed('C'),
          },
          {
            description: 'Heavy fleets route to A',
            when: always,
            outcome: fixed('A'),
          },
        ],
      },
      A: {
        id: 'A',
        kind: 'empty',
        branches: [fixedRule('B', 'A -> B')],
      },
      B: {
        id: 'B',
        kind: 'resource',
        branches: [fixedRule('D', 'B -> D')],
      },
      C: {
        id: 'C',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'AV >= 1 or (0 BB, 0 CV/CVB, DD+DE >= 2) routes to E',
            when: (s) =>
              (c(s, 'AV') >= 1 && s.capitalShipCount <= 2) ||
              (s.bbClassCount === 0 && s.heavyCarrierCount === 0 && s.escortCount >= 2),
            outcome: fixed('E'),
          },
          {
            description: 'Otherwise routes to D',
            when: always,
            outcome: fixed('D'),
          },
        ],
      },
      D: {
        id: 'D',
        kind: 'empty',
        branches: [
          {
            description: 'Lighter fleets route to G',
            when: (s) => s.capitalShipCount <= 3,
            outcome: fixed('G'),
          },
          {
            description: 'Heavy/transport fleets off-route to bauxite F',
            when: always,
            outcome: fixed('F'),
          },
        ],
      },
      E: {
        id: 'E',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description:
              'AV >= 1 or (0 BB, 0 CV/CVB, DD+DE >= 2) guarantees Boss K',
            when: (s) =>
              c(s, 'AV') >= 1 ||
              (s.bbClassCount === 0 && s.heavyCarrierCount === 0 && s.escortCount >= 2),
            outcome: fixed('K'),
          },
          {
            description: 'Otherwise random split K (60%) / G (40%)',
            when: always,
            outcome: random([
              { to: 'K', weight: 60 },
              { to: 'G', weight: 40 },
            ]),
          },
        ],
      },
      F: {
        id: 'F',
        kind: 'resource',
      },
      G: {
        id: 'G',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'Random split H (60%) / F (40%)',
            when: always,
            outcome: random([
              { to: 'H', weight: 60 },
              { to: 'F', weight: 40 },
            ]),
          },
        ],
      },
      H: {
        id: 'H',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('K', 'H -> Boss K')],
      },
      K: {
        id: 'K',
        kind: 'boss',
        defaultFormation: 1,
      },
    },
  },

  '2-3': {
    mapId: '2-3',
    name: 'Eastern Orel Sea',
    world: 2,
    startNode: 'START',
    bossNodes: ['N'],
    maxShips: 6,
    notes: 'Light carrier/escort fleets (<=2 capital ships, DD+DE>=2) guarantee Boss N via north or south.',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [
          {
            description: 'AV >= 1 and <=2 capital ships favors north A',
            when: (s) => c(s, 'AV') >= 1 && s.capitalShipCount <= 2,
            outcome: fixed('A'),
          },
          {
            description: 'Random north A (50%) / south C (50%)',
            when: always,
            outcome: random([
              { to: 'A', weight: 50 },
              { to: 'C', weight: 50 },
            ]),
          },
        ],
      },
      A: {
        id: 'A',
        kind: 'empty',
        branches: [fixedRule('B', 'A -> B')],
      },
      B: {
        id: 'B',
        kind: 'resource',
        branches: [fixedRule('E', 'B -> E')],
      },
      C: {
        id: 'C',
        kind: 'empty',
        branches: [fixedRule('D', 'C -> D')],
      },
      D: {
        id: 'D',
        kind: 'empty',
        branches: [fixedRule('G', 'D -> G')],
      },
      E: {
        id: 'E',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('F', 'E -> F')],
      },
      F: {
        id: 'F',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: '<=2 capital ships and DD+DE >= 2 guarantees Boss N',
            when: (s) => s.capitalShipCount <= 2 && s.escortCount >= 2,
            outcome: fixed('N'),
          },
          {
            description: 'Otherwise random split N (70%) / H (30%)',
            when: always,
            outcome: random([
              { to: 'N', weight: 70 },
              { to: 'H', weight: 30 },
            ]),
          },
        ],
      },
      G: {
        id: 'G',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('K', 'G -> K')],
      },
      H: {
        id: 'H',
        kind: 'empty',
      },
      K: {
        id: 'K',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: '<=2 capital ships and DD+DE >= 2 guarantees Boss N',
            when: (s) => s.capitalShipCount <= 2 && s.escortCount >= 2,
            outcome: fixed('N'),
          },
          {
            description: 'Otherwise random split N (70%) / M (30%)',
            when: always,
            outcome: random([
              { to: 'N', weight: 70 },
              { to: 'M', weight: 30 },
            ]),
          },
        ],
      },
      M: {
        id: 'M',
        kind: 'resource',
      },
      N: {
        id: 'N',
        kind: 'boss',
        defaultFormation: 1,
      },
    },
  },

  '2-4': {
    mapId: '2-4',
    name: 'Okinoshima Sea',
    world: 2,
    startNode: 'START',
    bossNodes: ['P'],
    maxShips: 6,
    notes: '1CVL + 1CL + 4DD (0 BB, 0 CV/CVB, CL>=1, DD+DE>=4) guarantees B -> G -> H -> L -> P.',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [
          {
            description:
              '0 BB, 0 CV/CVB, CL >= 1, DD+DE >= 4 guarantees north-middle A -> B',
            when: (s) =>
              s.bbClassCount === 0 &&
              s.heavyCarrierCount === 0 &&
              c(s, 'CL') >= 1 &&
              s.escortCount >= 4,
            outcome: fixed('A'),
          },
          {
            description: 'Otherwise random split B (50%) / C (50%)',
            when: always,
            outcome: random([
              { to: 'B', weight: 50 },
              { to: 'C', weight: 50 },
            ]),
          },
        ],
      },
      A: {
        id: 'A',
        kind: 'empty',
        branches: [fixedRule('B', 'A -> B')],
      },
      B: {
        id: 'B',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: '0 BB, 0 CV/CVB, DD+DE >= 4 routes to G',
            when: (s) =>
              s.bbClassCount === 0 &&
              s.heavyCarrierCount === 0 &&
              s.escortCount >= 4,
            outcome: fixed('G'),
          },
          {
            description: 'Otherwise random split G (50%) / H (50%)',
            when: always,
            outcome: random([
              { to: 'G', weight: 50 },
              { to: 'H', weight: 50 },
            ]),
          },
        ],
      },
      C: {
        id: 'C',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('F', 'C -> F')],
      },
      F: {
        id: 'F',
        kind: 'resource',
        branches: [fixedRule('K', 'F -> K')],
      },
      G: {
        id: 'G',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: '0 BB, 0 CV/CVB, CL >= 1, DD+DE >= 4 routes to H',
            when: (s) =>
              s.bbClassCount === 0 &&
              s.heavyCarrierCount === 0 &&
              c(s, 'CL') >= 1 &&
              s.escortCount >= 4,
            outcome: fixed('H'),
          },
          {
            description: 'Otherwise random split H (60%) / I (40%)',
            when: always,
            outcome: random([
              { to: 'H', weight: 60 },
              { to: 'I', weight: 40 },
            ]),
          },
        ],
      },
      H: {
        id: 'H',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: '0 BB, 0 CV/CVB, DD+DE >= 4 routes to L',
            when: (s) =>
              s.bbClassCount === 0 &&
              s.heavyCarrierCount === 0 &&
              s.escortCount >= 4,
            outcome: fixed('L'),
          },
          {
            description: 'Otherwise random split L (50%) / K (50%)',
            when: always,
            outcome: random([
              { to: 'L', weight: 50 },
              { to: 'K', weight: 50 },
            ]),
          },
        ],
      },
      I: {
        id: 'I',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('M', 'I -> M dead-end')],
      },
      K: {
        id: 'K',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'Random split O (50%) / M (50%)',
            when: always,
            outcome: random([
              { to: 'O', weight: 50 },
              { to: 'M', weight: 50 },
            ]),
          },
        ],
      },
      L: {
        id: 'L',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: '0 BB, 0 CV/CVB, DD+DE >= 4 guarantees Boss P',
            when: (s) =>
              s.bbClassCount === 0 &&
              s.heavyCarrierCount === 0 &&
              s.escortCount >= 4,
            outcome: fixed('P'),
          },
          {
            description: 'Otherwise random split P (60%) / N (40%)',
            when: always,
            outcome: random([
              { to: 'P', weight: 60 },
              { to: 'N', weight: 40 },
            ]),
          },
        ],
      },
      M: {
        id: 'M',
        kind: 'battle',
        defaultFormation: 1,
      },
      N: {
        id: 'N',
        kind: 'resource',
      },
      O: {
        id: 'O',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'Random split Boss P (70%) / resource N (30%)',
            when: always,
            outcome: random([
              { to: 'P', weight: 70 },
              { to: 'N', weight: 30 },
            ]),
          },
        ],
      },
      P: {
        id: 'P',
        kind: 'boss',
        defaultFormation: 1,
      },
    },
  },

  '2-5': {
    mapId: '2-5',
    name: 'Okinoshima Off-Sea (EO)',
    world: 2,
    startNode: 'START',
    bossNodes: ['O'],
    maxShips: 6,
    notes:
      'Boss LoS check uses Cn=1 (guaranteed Boss O at >= 34, off-route <= 31). Fast 1CL+5DD or 2CVL+1CL+3DD takes C -> E -> I -> O.',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [
          {
            description: 'CV/CVB or 3+ BB-class off-routes to A',
            when: (s) => s.heavyCarrierCount >= 1 || s.bbClassCount >= 3,
            outcome: fixed('A'),
          },
          {
            description:
              'Fast fleet with 0 BB, 0 CV/CVB, <=2 CVL, DD+DE >= 3 (e.g. 1CL+5DD) routes to C',
            when: (s) =>
              s.isFast &&
              s.bbClassCount === 0 &&
              s.heavyCarrierCount === 0 &&
              c(s, 'CVL') <= 2 &&
              s.escortCount >= 3,
            outcome: fixed('C'),
          },
          {
            description: 'Drum fleet (2+ ships with drums, 0 BB/CV) routes north to B',
            when: (s) =>
              s.shipsWithDrums >= 2 &&
              s.bbClassCount === 0 &&
              s.cvClassCount === 0,
            outcome: fixed('B'),
          },
          {
            description: 'Otherwise random split B (50%) / C (50%)',
            when: always,
            outcome: random([
              { to: 'B', weight: 50 },
              { to: 'C', weight: 50 },
            ]),
          },
        ],
      },
      A: {
        id: 'A',
        kind: 'empty',
        branches: [fixedRule('D', 'A -> D')],
      },
      B: {
        id: 'B',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('F', 'B -> F')],
      },
      C: {
        id: 'C',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'Fast fleet with 0 BB and 0 CV/CVB routes to E',
            when: (s) =>
              s.isFast && s.bbClassCount === 0 && s.heavyCarrierCount === 0,
            outcome: fixed('E'),
          },
          {
            description: 'Otherwise random split E (50%) / D (50%)',
            when: always,
            outcome: random([
              { to: 'E', weight: 50 },
              { to: 'D', weight: 50 },
            ]),
          },
        ],
      },
      D: {
        id: 'D',
        kind: 'empty',
        branches: [fixedRule('G', 'D -> G')],
      },
      E: {
        id: 'E',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'Fast fleet with DD+DE >= 3 and <=2 capital ships routes to I',
            when: (s) =>
              s.isFast && s.escortCount >= 3 && s.capitalShipCount <= 2,
            outcome: fixed('I'),
          },
          {
            description: 'Otherwise detours via H -> L -> I',
            when: always,
            outcome: fixed('H'),
          },
        ],
      },
      F: {
        id: 'F',
        kind: 'empty',
        branches: [fixedRule('J', 'F -> J')],
      },
      G: {
        id: 'G',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('K', 'G -> K dead-end')],
      },
      H: {
        id: 'H',
        kind: 'empty',
        branches: [fixedRule('L', 'H -> L (night)')],
      },
      I: {
        id: 'I',
        kind: 'empty',
        branches: [
          {
            description: 'Cn=1 e33 LoS check (>= 34 Boss O, <= 31 off-route M)',
            when: always,
            outcome: los(1, 31, 34, 'O', 'M'),
          },
        ],
      },
      J: {
        id: 'J',
        kind: 'resource',
        branches: [
          {
            description: 'Cn=1 e33 LoS check (>= 34 Boss O, <= 31 off-route N)',
            when: always,
            outcome: los(1, 31, 34, 'O', 'N'),
          },
        ],
      },
      K: {
        id: 'K',
        kind: 'empty',
      },
      L: {
        id: 'L',
        kind: 'night',
        defaultFormation: 1,
        branches: [fixedRule('I', 'L -> I')],
      },
      M: {
        id: 'M',
        kind: 'empty',
      },
      N: {
        id: 'N',
        kind: 'empty',
      },
      O: {
        id: 'O',
        kind: 'boss',
        defaultFormation: 1,
      },
    },
  },

  // ---------------------------------------------------------------------------
  // WORLD 3
  // ---------------------------------------------------------------------------
  '3-1': {
    mapId: '3-1',
    name: 'Moray Sea',
    world: 3,
    startNode: 'START',
    bossNodes: ['G'],
    maxShips: 6,
    notes: 'BB+CV <= 2 and DD+DE >= 2 guarantees shortest C -> F -> G.',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [
          {
            description: '<=2 capital ships and DD+DE >= 2 routes to C',
            when: (s) => s.capitalShipCount <= 2 && s.escortCount >= 2,
            outcome: fixed('C'),
          },
          {
            description: 'Otherwise random split C (50%) / B (50%)',
            when: always,
            outcome: random([
              { to: 'C', weight: 50 },
              { to: 'B', weight: 50 },
            ]),
          },
        ],
      },
      A: {
        id: 'A',
        kind: 'empty',
      },
      B: {
        id: 'B',
        kind: 'empty',
        branches: [fixedRule('D', 'B -> D')],
      },
      C: {
        id: 'C',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: '<=2 capital ships and DD+DE >= 2 routes directly to F',
            when: (s) => s.capitalShipCount <= 2 && s.escortCount >= 2,
            outcome: fixed('F'),
          },
          {
            description: 'Otherwise random split F (50%) / D (50%)',
            when: always,
            outcome: random([
              { to: 'F', weight: 50 },
              { to: 'D', weight: 50 },
            ]),
          },
        ],
      },
      D: {
        id: 'D',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('E', 'D -> E')],
      },
      E: {
        id: 'E',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: '<=3 capital ships guarantees Boss G',
            when: (s) => s.capitalShipCount <= 3,
            outcome: fixed('G'),
          },
          {
            description: 'Overweight fleets split G (70%) / A (30%)',
            when: always,
            outcome: random([
              { to: 'G', weight: 70 },
              { to: 'A', weight: 30 },
            ]),
          },
        ],
      },
      F: {
        id: 'F',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('G', 'F -> Boss G')],
      },
      G: {
        id: 'G',
        kind: 'boss',
        defaultFormation: 1,
      },
    },
  },

  '3-2': {
    mapId: '3-2',
    name: 'Kis Island',
    world: 3,
    startNode: 'START',
    bossNodes: ['L'],
    maxShips: 6,
    notes:
      '1CL+5DD (or 6DD) required. Fast+ skips E (C -> G -> F -> L). Fast with >=1 Radar guarantees Boss via G/E -> F -> L. Slow fleets off-route.',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [
          {
            description: '1CL+5DD or 6DD torpedo squadron enters C',
            when: (s) =>
              s.shipCount <= 6 &&
              s.capitalShipCount === 0 &&
              s.caClassCount === 0 &&
              s.subCount === 0 &&
              c(s, 'CL') <= 1 &&
              c(s, 'DD') >= 5 &&
              c(s, 'CL') + c(s, 'DD') === s.shipCount,
            outcome: fixed('C'),
          },
          {
            description: 'Any other fleet composition off-routes to A',
            when: always,
            outcome: fixed('A'),
          },
        ],
      },
      A: {
        id: 'A',
        kind: 'empty',
        branches: [fixedRule('B', 'A -> B')],
      },
      B: {
        id: 'B',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('D', 'B -> D dead-end')],
      },
      C: {
        id: 'C',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'Slow fleet off-routes to B',
            when: (s) => !s.isFast,
            outcome: fixed('B'),
          },
          {
            description: 'Fast+ fleet skips E and routes directly to G',
            when: (s) => s.isFastPlus,
            outcome: fixed('G'),
          },
          {
            description: 'Fast fleet with >=1 Radar splits G (65%) / E (35%)',
            when: (s) => s.isFast && s.shipsWithRadar >= 1,
            outcome: random([
              { to: 'G', weight: 65 },
              { to: 'E', weight: 35 },
            ]),
          },
          {
            description: 'Fast fleet without Radar routes to E',
            when: always,
            outcome: fixed('E'),
          },
        ],
      },
      D: {
        id: 'D',
        kind: 'empty',
      },
      E: {
        id: 'E',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'Fast fleet with >=1 Radar proceeds to F',
            when: (s) => s.isFast && s.shipsWithRadar >= 1,
            outcome: fixed('F'),
          },
          {
            description: 'Fast fleet without Radar splits F (50%) / H (50%)',
            when: (s) => s.isFast,
            outcome: random([
              { to: 'F', weight: 50 },
              { to: 'H', weight: 50 },
            ]),
          },
          {
            description: 'Slow fleet off-routes to H',
            when: always,
            outcome: fixed('H'),
          },
        ],
      },
      F: {
        id: 'F',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'Fast fleet proceeds to Boss L',
            when: (s) => s.isFast,
            outcome: fixed('L'),
          },
          {
            description: 'Slow fleet off-routes to K',
            when: always,
            outcome: fixed('K'),
          },
        ],
      },
      G: {
        id: 'G',
        kind: 'empty',
        branches: [fixedRule('F', 'G -> F')],
      },
      H: {
        id: 'H',
        kind: 'battle',
        defaultFormation: 1,
      },
      K: {
        id: 'K',
        kind: 'empty',
      },
      L: {
        id: 'L',
        kind: 'boss',
        defaultFormation: 1,
      },
    },
  },

  '3-3': {
    mapId: '3-3',
    name: 'Alfonsino',
    world: 3,
    startNode: 'START',
    bossNodes: ['M'],
    maxShips: 6,
    notes: '1-2 CV/CVL, 0 BB, DD+DE >= 2 guarantees shortest A -> C -> G -> M.',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [fixedRule('A', 'Start -> A')],
      },
      A: {
        id: 'A',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'CV-class >= 1 routes to C',
            when: (s) => s.cvClassCount >= 1,
            outcome: fixed('C'),
          },
          {
            description: 'No carriers routes via B -> D -> E',
            when: always,
            outcome: fixed('B'),
          },
        ],
      },
      B: {
        id: 'B',
        kind: 'empty',
        branches: [fixedRule('D', 'B -> D')],
      },
      C: {
        id: 'C',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: '1-2 CV-class, 0 BB, DD+DE >= 2 skips E to G',
            when: (s) =>
              s.cvClassCount >= 1 &&
              s.cvClassCount <= 2 &&
              s.bbClassCount === 0 &&
              s.escortCount >= 2,
            outcome: fixed('G'),
          },
          {
            description: 'Otherwise routes to E',
            when: always,
            outcome: fixed('E'),
          },
        ],
      },
      D: {
        id: 'D',
        kind: 'resource',
        branches: [fixedRule('E', 'D -> E')],
      },
      E: {
        id: 'E',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'CV-class >= 1 and DD+DE >= 2 routes to G',
            when: (s) => s.cvClassCount >= 1 && s.escortCount >= 2,
            outcome: fixed('G'),
          },
          {
            description: 'Otherwise random split G (50%) / I (50%)',
            when: always,
            outcome: random([
              { to: 'G', weight: 50 },
              { to: 'I', weight: 50 },
            ]),
          },
        ],
      },
      G: {
        id: 'G',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'CV-class >= 1, <=2 capital ships, DD+DE >= 2 guarantees Boss M',
            when: (s) =>
              s.cvClassCount >= 1 &&
              s.capitalShipCount <= 2 &&
              s.escortCount >= 2,
            outcome: fixed('M'),
          },
          {
            description: 'CV-class >= 1 otherwise splits M (70%) / K (30%)',
            when: (s) => s.cvClassCount >= 1,
            outcome: random([
              { to: 'M', weight: 70 },
              { to: 'K', weight: 30 },
            ]),
          },
          {
            description: 'No carriers off-routes to K',
            when: always,
            outcome: fixed('K'),
          },
        ],
      },
      I: {
        id: 'I',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('L', 'I -> L (maelstrom)')],
      },
      K: {
        id: 'K',
        kind: 'resource',
      },
      L: {
        id: 'L',
        kind: 'maelstrom',
        branches: [
          {
            description: 'Random split Boss M (50%) / resource K (50%)',
            when: always,
            outcome: random([
              { to: 'M', weight: 50 },
              { to: 'K', weight: 50 },
            ]),
          },
        ],
      },
      M: {
        id: 'M',
        kind: 'boss',
        defaultFormation: 1,
      },
    },
  },

  '3-4': {
    mapId: '3-4',
    name: 'Northern AL Sea',
    world: 3,
    startNode: 'START',
    bossNodes: ['P'],
    maxShips: 6,
    notes:
      'Quasi-north carrier comp (2CV+2CVL+1CL+1AV) or light comp (0 BB/CV, CL>=1, DD+DE>=4) guarantees A -> C -> E -> G -> J -> P.',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [fixedRule('A', 'Start -> A')],
      },
      A: {
        id: 'A',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('C', 'A -> C')],
      },
      C: {
        id: 'C',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description:
              'Quasi-north (<=4 capital, CL>=1, AV>=1) or light fleet (<=2 capital, DD+DE>=2) routes to E',
            when: (s) =>
              (s.capitalShipCount <= 4 && c(s, 'CL') >= 1 && c(s, 'AV') >= 1) ||
              (s.capitalShipCount <= 2 && s.escortCount >= 2),
            outcome: fixed('E'),
          },
          {
            description: 'Heavy fleets route north to D',
            when: always,
            outcome: fixed('D'),
          },
        ],
      },
      D: {
        id: 'D',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('H', 'D -> H')],
      },
      E: {
        id: 'E',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('G', 'E -> G')],
      },
      G: {
        id: 'G',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('J', 'G -> J')],
      },
      H: {
        id: 'H',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'Heavy fleets split M (65%) / I (35%)',
            when: always,
            outcome: random([
              { to: 'M', weight: 65 },
              { to: 'I', weight: 35 },
            ]),
          },
        ],
      },
      I: {
        id: 'I',
        kind: 'resource',
      },
      J: {
        id: 'J',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description:
              '(CL>=1 && AV>=1 && <=4 capital) or (<=2 capital && DD+DE>=2) guarantees Boss P',
            when: (s) =>
              (s.capitalShipCount <= 4 && c(s, 'CL') >= 1 && c(s, 'AV') >= 1) ||
              (s.capitalShipCount <= 2 && s.escortCount >= 2),
            outcome: fixed('P'),
          },
          {
            description: 'Otherwise random split P (60%) / N (40%)',
            when: always,
            outcome: random([
              { to: 'P', weight: 60 },
              { to: 'N', weight: 40 },
            ]),
          },
        ],
      },
      M: {
        id: 'M',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'Random split Boss P (70%) / dead-end N (30%)',
            when: always,
            outcome: random([
              { to: 'P', weight: 70 },
              { to: 'N', weight: 30 },
            ]),
          },
        ],
      },
      N: {
        id: 'N',
        kind: 'empty',
      },
      P: {
        id: 'P',
        kind: 'boss',
        defaultFormation: 1,
      },
    },
  },

  '3-5': {
    mapId: '3-5',
    name: 'Northern AL Off-Sea (EO)',
    world: 3,
    startNode: 'START',
    bossNodes: ['K'],
    maxShips: 6,
    notes:
      'South route: 1CL+5DD (or 1AV+1CL+4DD) takes B -> G -> K. North route: <=3 BB+CV takes A -> D -> H (Hoppo) -> K. Boss check uses Cn=4 LoS (>= 28 Boss K, <= 23 off-route).',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [
          {
            description:
              'South light fleet (0 BB/CV/CA/SS, <=1 CL, DD+DE >= 4) routes south to B',
            when: (s) =>
              s.capitalShipCount === 0 &&
              s.caClassCount === 0 &&
              s.subCount === 0 &&
              c(s, 'CL') <= 1 &&
              s.escortCount >= 4 &&
              c(s, 'CL') + c(s, 'AV') + s.escortCount === s.shipCount,
            outcome: fixed('B'),
          },
          {
            description: 'Submarine or semi-south fleet routes to B',
            when: (s) => s.capitalShipCount === 0 && s.subCount >= 3,
            outcome: fixed('B'),
          },
          {
            description: 'Heavy / carrier fleets route north to A',
            when: always,
            outcome: fixed('A'),
          },
        ],
      },
      A: {
        id: 'A',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: '<=3 capital ships routes to D -> H (Hoppo)',
            when: (s) => s.capitalShipCount <= 3,
            outcome: fixed('D'),
          },
          {
            description: '4+ capital ships off-route to C',
            when: always,
            outcome: fixed('C'),
          },
        ],
      },
      B: {
        id: 'B',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description:
              '1CL+5DD / 1AV+1CL+4DD (<=1 CL, 0 SS, DD+DE >= 4) routes directly to G',
            when: (s) =>
              s.capitalShipCount === 0 &&
              s.caClassCount === 0 &&
              s.subCount === 0 &&
              c(s, 'CL') <= 1 &&
              s.escortCount >= 4,
            outcome: fixed('G'),
          },
          {
            description: 'Otherwise detours via F -> G',
            when: always,
            outcome: fixed('F'),
          },
        ],
      },
      C: {
        id: 'C',
        kind: 'empty',
        branches: [fixedRule('E', 'C -> E dead-end')],
      },
      D: {
        id: 'D',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('H', 'D -> H (Hoppo)')],
      },
      E: {
        id: 'E',
        kind: 'empty',
      },
      F: {
        id: 'F',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('G', 'F -> G')],
      },
      G: {
        id: 'G',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'Cn=4 e33 LoS check (>= 28 Boss K, <= 23 off-route J)',
            when: always,
            outcome: los(4, 23, 28, 'K', 'J'),
          },
        ],
      },
      H: {
        id: 'H',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'Cn=4 e33 LoS check (>= 28 Boss K, <= 23 off-route I)',
            when: always,
            outcome: los(4, 23, 28, 'K', 'I'),
          },
        ],
      },
      I: {
        id: 'I',
        kind: 'empty',
      },
      J: {
        id: 'J',
        kind: 'empty',
      },
      K: {
        id: 'K',
        kind: 'boss',
        defaultFormation: 1,
      },
    },
  },
};

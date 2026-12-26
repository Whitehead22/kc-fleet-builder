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
 * Node graphs strictly follow `public/vendor/master-map-edges.json` and enemy nodes
 * align with `public/vendor/master-enemy-comps.json`.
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
    notes:
      'A splits randomly between Boss C and dead-end B; C weight = max(55, 80 - 5 * max(0, shipCount - 1)).',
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
            description: '1 ship: 80% Boss C / 20% dead-end B',
            when: (s) => s.shipCount <= 1,
            outcome: random([
              { to: 'C', weight: 80 },
              { to: 'B', weight: 20 },
            ]),
          },
          {
            description: '2 ships: 75% Boss C / 25% dead-end B',
            when: (s) => s.shipCount === 2,
            outcome: random([
              { to: 'C', weight: 75 },
              { to: 'B', weight: 25 },
            ]),
          },
          {
            description: '3 ships: 70% Boss C / 30% dead-end B',
            when: (s) => s.shipCount === 3,
            outcome: random([
              { to: 'C', weight: 70 },
              { to: 'B', weight: 30 },
            ]),
          },
          {
            description: '4 ships: 65% Boss C / 35% dead-end B',
            when: (s) => s.shipCount === 4,
            outcome: random([
              { to: 'C', weight: 65 },
              { to: 'B', weight: 35 },
            ]),
          },
          {
            description: '5 ships: 60% Boss C / 40% dead-end B',
            when: (s) => s.shipCount === 5,
            outcome: random([
              { to: 'C', weight: 60 },
              { to: 'B', weight: 40 },
            ]),
          },
          {
            description: '6 ships: 55% Boss C / 45% dead-end B',
            when: always,
            outcome: random([
              { to: 'C', weight: 55 },
              { to: 'B', weight: 45 },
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
    notes: '<=5 ships with DD+DE === 4 (e.g. 1CL+4DD) and Fast speed guarantees A -> E boss.',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [
          {
            description: 'DD+DE === 4 and <=5 ships guarantees A',
            when: (s) => s.escortCount === 4 && s.shipCount <= 5,
            outcome: fixed('A'),
          },
          {
            description: '6 ships splits A (40%) / B (60%)',
            when: (s) => s.shipCount >= 6,
            outcome: random([
              { to: 'A', weight: 40 },
              { to: 'B', weight: 60 },
            ]),
          },
          {
            description: '5 ships splits A (50%) / B (50%)',
            when: (s) => s.shipCount === 5,
            outcome: random([
              { to: 'A', weight: 50 },
              { to: 'B', weight: 50 },
            ]),
          },
          {
            description: '4 ships splits A (60%) / B (40%)',
            when: (s) => s.shipCount === 4,
            outcome: random([
              { to: 'A', weight: 60 },
              { to: 'B', weight: 40 },
            ]),
          },
          {
            description: '<=3 ships splits A (70%) / B (30%)',
            when: always,
            outcome: random([
              { to: 'A', weight: 70 },
              { to: 'B', weight: 30 },
            ]),
          },
        ],
      },
      A: {
        id: 'A',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'Fast fleet routes directly to Boss E',
            when: (s) => s.isFast,
            outcome: fixed('E'),
          },
          {
            description: 'DD+DE <= 3 detours via D',
            when: (s) => s.escortCount <= 3,
            outcome: fixed('D'),
          },
          {
            description: 'DD+DE === 6 routes directly to Boss E',
            when: (s) => s.escortCount === 6,
            outcome: fixed('E'),
          },
          {
            description: '(CL+CT) === 1 and DD+DE === 5 routes directly to Boss E',
            when: (s) => c(s, 'CL') + c(s, 'CT') === 1 && s.escortCount === 5,
            outcome: fixed('E'),
          },
          {
            description: 'CL === 1 and DD >= 4 routes directly to Boss E',
            when: (s) => c(s, 'CL') === 1 && c(s, 'DD') >= 4,
            outcome: fixed('E'),
          },
          {
            description: 'Otherwise random split E (65%) / D (35%)',
            when: always,
            outcome: random([
              { to: 'E', weight: 65 },
              { to: 'D', weight: 35 },
            ]),
          },
        ],
      },
      B: {
        id: 'B',
        kind: 'resource',
        branches: [fixedRule('C', 'B -> C')],
      },
      C: {
        id: 'C',
        kind: 'battle',
        defaultFormation: 1,
      },
      D: {
        id: 'D',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('E', 'D -> Boss E')],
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
    notes: 'CVL >= 1 (no CV/CVB/slow BB) with DD >= 4 or CL+DD+DE routes C -> F -> J.',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [
          {
            description: 'AO+AV >= 1 routes to A',
            when: (s) => c(s, 'AO') + c(s, 'AV') >= 1,
            outcome: fixed('A'),
          },
          {
            description: 'CV-class >= 1 routes to C',
            when: (s) => s.cvClassCount >= 1,
            outcome: fixed('C'),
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
        branches: [
          {
            description: 'AO >= 1 or DE >= 4 routes to D',
            when: (s) => c(s, 'AO') >= 1 || c(s, 'DE') >= 4,
            outcome: fixed('D'),
          },
          {
            description: 'All submarines route to E',
            when: (s) => s.shipCount > 0 && s.subCount === s.shipCount,
            outcome: fixed('E'),
          },
          {
            description: 'AV >= 1 and DD+DE >= 4 splits D (80%) / E (20%)',
            when: (s) => c(s, 'AV') >= 1 && s.escortCount >= 4,
            outcome: random([
              { to: 'D', weight: 80 },
              { to: 'E', weight: 20 },
            ]),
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
      B: {
        id: 'B',
        kind: 'empty',
        branches: [fixedRule('E', 'B -> E')],
      },
      C: {
        id: 'C',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('F', 'C -> F')],
      },
      D: {
        id: 'D',
        kind: 'resource',
        branches: [fixedRule('B', 'D -> B')],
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
            description: 'CV/CVB >= 1 or slow BB >= 1 off-routes to maelstrom H',
            when: (s) => s.heavyCarrierCount >= 1 || c(s, 'BB') >= 1,
            outcome: fixed('H'),
          },
          {
            description: 'DD >= 4 or (CL >= 1 and DD+DE >= 4) guarantees Boss J',
            when: (s) =>
              c(s, 'DD') >= 4 || (c(s, 'CL') >= 1 && s.escortCount >= 4),
            outcome: fixed('J'),
          },
          {
            description: 'Otherwise random split H (50%) / J (50%)',
            when: always,
            outcome: random([
              { to: 'H', weight: 50 },
              { to: 'J', weight: 50 },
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
        kind: 'maelstrom',
        branches: [
          {
            description: 'AO >= 1 routes to resource G',
            when: (s) => c(s, 'AO') >= 1,
            outcome: fixed('G'),
          },
          {
            description: '(CL >= 1 and DD >= 2) or AV >= 1 routes to Boss J',
            when: (s) =>
              (c(s, 'CL') >= 1 && c(s, 'DD') >= 2) || c(s, 'AV') >= 1,
            outcome: fixed('J'),
          },
          {
            description: 'Otherwise random split G (33%) / I (33%) / J (34%)',
            when: always,
            outcome: random([
              { to: 'G', weight: 33 },
              { to: 'I', weight: 33 },
              { to: 'J', weight: 34 },
            ]),
          },
        ],
      },
      I: {
        id: 'I',
        kind: 'empty',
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
    notes: 'DD >= 4 (no SS) and AV/AS routing guarantees Boss L.',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [
          {
            description: 'Random split A (50%) / B (50%)',
            when: always,
            outcome: random([
              { to: 'A', weight: 50 },
              { to: 'B', weight: 50 },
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
        branches: [
          {
            description: 'DD+DE === 0 or CV-class >= 3 or BB-class >= 3 routes to D',
            when: (s) =>
              s.escortCount === 0 || s.cvClassCount >= 3 || s.bbClassCount >= 3,
            outcome: fixed('D'),
          },
          {
            description: 'DD+DE >= 3 routes to C',
            when: (s) => s.escortCount >= 3,
            outcome: fixed('C'),
          },
          {
            description: 'CL >= 1 splits C (80%) / D (20%)',
            when: (s) => c(s, 'CL') >= 1,
            outcome: random([
              { to: 'C', weight: 80 },
              { to: 'D', weight: 20 },
            ]),
          },
          {
            description: 'Otherwise random split C (65%) / D (35%)',
            when: always,
            outcome: random([
              { to: 'C', weight: 65 },
              { to: 'D', weight: 35 },
            ]),
          },
        ],
      },
      C: {
        id: 'C',
        kind: 'resource',
        branches: [fixedRule('F', 'C -> F')],
      },
      D: {
        id: 'D',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'AS >= 1 routes to E',
            when: (s) => c(s, 'AS') >= 1,
            outcome: fixed('E'),
          },
          {
            description: 'AV >= 1 routes to G',
            when: (s) => c(s, 'AV') >= 1,
            outcome: fixed('G'),
          },
          {
            description: 'Otherwise random split E (50%) / G (50%)',
            when: always,
            outcome: random([
              { to: 'E', weight: 50 },
              { to: 'G', weight: 50 },
            ]),
          },
        ],
      },
      E: {
        id: 'E',
        kind: 'resource',
        branches: [fixedRule('H', 'E -> H')],
      },
      F: {
        id: 'F',
        kind: 'empty',
        branches: [
          {
            description:
              'DD+DE >= 4 or (AV >= 1 and DD+DE >= 2) or (BBV >= 2 and DD+DE >= 2) routes to E',
            when: (s) =>
              s.escortCount >= 4 ||
              (c(s, 'AV') >= 1 && s.escortCount >= 2) ||
              (c(s, 'BBV') >= 2 && s.escortCount >= 2),
            outcome: fixed('E'),
          },
          {
            description: 'DD+DE >= 2 splits E (50%) / H (50%)',
            when: (s) => s.escortCount >= 2,
            outcome: random([
              { to: 'E', weight: 50 },
              { to: 'H', weight: 50 },
            ]),
          },
          {
            description: 'Otherwise random split H (50%) / I (50%)',
            when: always,
            outcome: random([
              { to: 'H', weight: 50 },
              { to: 'I', weight: 50 },
            ]),
          },
        ],
      },
      G: {
        id: 'G',
        kind: 'resource',
        branches: [fixedRule('J', 'G -> J')],
      },
      H: {
        id: 'H',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('L', 'H -> Boss L')],
      },
      I: {
        id: 'I',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('L', 'I -> Boss L')],
      },
      J: {
        id: 'J',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description:
              '(DD >= 4 and SS === 0) or (AV >= 1 and CL >= 1 and DD+DE >= 2) routes to Boss L',
            when: (s) =>
              (c(s, 'DD') >= 4 && s.subCount === 0) ||
              (c(s, 'AV') >= 1 && c(s, 'CL') >= 1 && s.escortCount >= 2),
            outcome: fixed('L'),
          },
          {
            description: 'Otherwise random split K (50%) / L (50%)',
            when: always,
            outcome: random([
              { to: 'K', weight: 50 },
              { to: 'L', weight: 50 },
            ]),
          },
        ],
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

  '1-5': {
    mapId: '1-5',
    name: 'Chinjufu Adjacent Waters (EO)',
    world: 1,
    startNode: 'START',
    bossNodes: ['J'],
    maxShips: 6,
    notes:
      'ASW EO: <=4 ships with no FBB/BB/CV/SS, <=1 CVL, <=2 CL, and DE+DD+CL+CVL+BBV+AV guarantees A -> D -> F -> G -> J.',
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
        branches: [fixedRule('D', 'A -> D (sub)')],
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
            description: 'All DE or (<=4 ships and DD+DE >= 2) routes to Boss J',
            when: (s) =>
              (s.shipCount > 0 && c(s, 'DE') === s.shipCount) ||
              (s.shipCount <= 4 && s.escortCount >= 2),
            outcome: fixed('J'),
          },
          {
            description: '<=4 ships with AO >= 1 and DD+DE <= 1 splits B (50%) / J (50%)',
            when: (s) =>
              s.shipCount <= 4 && c(s, 'AO') >= 1 && s.escortCount <= 1,
            outcome: random([
              { to: 'B', weight: 50 },
              { to: 'J', weight: 50 },
            ]),
          },
          {
            description: 'Otherwise off-route to B',
            when: always,
            outcome: fixed('B'),
          },
        ],
      },
      D: {
        id: 'D',
        kind: 'sub',
        defaultFormation: 5,
        branches: [
          {
            description: '5+ ships with SS >= 1 routes to F',
            when: (s) => s.shipCount >= 5 && s.subCount >= 1,
            outcome: fixed('F'),
          },
          {
            description: '5+ ships splits E (50%) / F (50%)',
            when: (s) => s.shipCount >= 5,
            outcome: random([
              { to: 'E', weight: 50 },
              { to: 'F', weight: 50 },
            ]),
          },
          {
            description: 'All DE or AO >= 1 or 1 ship routes to E',
            when: (s) =>
              (c(s, 'DE') === s.shipCount && s.shipCount > 0) ||
              c(s, 'AO') >= 1 ||
              s.shipCount === 1,
            outcome: fixed('E'),
          },
          {
            description: 'Otherwise routes to F',
            when: always,
            outcome: fixed('F'),
          },
        ],
      },
      E: {
        id: 'E',
        kind: 'sub',
        defaultFormation: 5,
        branches: [
          {
            description: '5+ ships routes to C',
            when: (s) => s.shipCount >= 5,
            outcome: fixed('C'),
          },
          {
            description: 'All DE routes directly to Boss J',
            when: (s) => c(s, 'DE') === s.shipCount && s.shipCount > 0,
            outcome: fixed('J'),
          },
          {
            description: 'Otherwise routes to C',
            when: always,
            outcome: fixed('C'),
          },
        ],
      },
      F: {
        id: 'F',
        kind: 'sub',
        defaultFormation: 5,
        branches: [
          {
            description: '0 FBB/BB/SS/CV/CVB, <=1 CVL, <=2 CL routes to G',
            when: (s) =>
              c(s, 'FBB') === 0 &&
              c(s, 'BB') === 0 &&
              s.subCount === 0 &&
              s.heavyCarrierCount === 0 &&
              c(s, 'CVL') <= 1 &&
              c(s, 'CL') <= 2,
            outcome: fixed('G'),
          },
          {
            description: 'Otherwise off-route to I',
            when: always,
            outcome: fixed('I'),
          },
        ],
      },
      G: {
        id: 'G',
        kind: 'empty',
        branches: [
          {
            description: '5+ ships off-route to H',
            when: (s) => s.shipCount >= 5,
            outcome: fixed('H'),
          },
          {
            description: '<=4 ships guarantees Boss J',
            when: always,
            outcome: fixed('J'),
          },
        ],
      },
      H: {
        id: 'H',
        kind: 'battle',
        defaultFormation: 1,
      },
      I: {
        id: 'I',
        kind: 'battle',
        defaultFormation: 1,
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
    canSortie: (s) =>
      c(s, 'FBB') === 0 &&
      c(s, 'BB') === 0 &&
      s.heavyCarrierCount === 0 &&
      c(s, 'CLT') === 0 &&
      s.subCount === 0,
    notes:
      'No FBB/BB/CV/CVB/CLT/SS allowed. Goal is anchor node N. 1CL+5DD takes south route A -> E -> G -> F -> B -> N.',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [
          {
            description:
              'DD+DE >= 4 with 0 CA/CAV/BBV/CVL routes south to A',
            when: (s) =>
              s.escortCount >= 4 &&
              s.caClassCount === 0 &&
              c(s, 'BBV') === 0 &&
              c(s, 'CVL') === 0,
            outcome: fixed('A'),
          },
          {
            description: 'Otherwise routes north to C',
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
      B: {
        id: 'B',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('N', 'B -> Anchor N')],
      },
      C: {
        id: 'C',
        kind: 'sub',
        defaultFormation: 5,
        branches: [fixedRule('H', 'C -> H')],
      },
      D: {
        id: 'D',
        kind: 'air-battle',
        defaultFormation: 3,
        branches: [fixedRule('N', 'D -> Anchor N')],
      },
      E: {
        id: 'E',
        kind: 'sub',
        defaultFormation: 5,
        branches: [fixedRule('G', 'E -> G')],
      },
      F: {
        id: 'F',
        kind: 'air-battle',
        defaultFormation: 3,
        branches: [fixedRule('B', 'F -> B')],
      },
      G: {
        id: 'G',
        kind: 'resource',
        branches: [
          {
            description: 'CL === 1 and DD+DE === 5 routes to F',
            when: (s) => c(s, 'CL') === 1 && s.escortCount === 5,
            outcome: fixed('F'),
          },
          {
            description: 'Otherwise random split F (75%) / K (25%)',
            when: always,
            outcome: random([
              { to: 'F', weight: 75 },
              { to: 'K', weight: 25 },
            ]),
          },
        ],
      },
      H: {
        id: 'H',
        kind: 'empty',
        branches: [fixedRule('K', 'H -> K')],
      },
      I: {
        id: 'I',
        kind: 'sub',
        defaultFormation: 5,
        branches: [fixedRule('D', 'I -> D (air-battle)')],
      },
      J: {
        id: 'J',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('D', 'J -> D (air-battle)')],
      },
      K: {
        id: 'K',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('M', 'K -> M')],
      },
      L: {
        id: 'L',
        kind: 'air-battle',
        defaultFormation: 3,
        branches: [fixedRule('I', 'L -> I (sub)')],
      },
      M: {
        id: 'M',
        kind: 'resource',
        branches: [
          {
            description:
              'DD+DE >= 3 and (CVL+BBV+CA+CAV) <= 2 checks Cn=3 LoS (26..30) for J vs L',
            when: (s) =>
              s.escortCount >= 3 &&
              c(s, 'CVL') + c(s, 'BBV') + s.caClassCount <= 2,
            outcome: los(3, 26, 30, 'J', 'L'),
          },
          {
            description: 'Otherwise routes to air-battle L',
            when: always,
            outcome: fixed('L'),
          },
        ],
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
    notes: 'AV/AS >= 1 (0 BBV, <=2 CV) routes C -> E; <=5 ships with 1CL+4DD or Fast 1CL+1AV+3DD reaches H.',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [fixedRule('C', 'Start -> C')],
      },
      A: {
        id: 'A',
        kind: 'battle',
        defaultFormation: 1,
      },
      B: {
        id: 'B',
        kind: 'resource',
        branches: [fixedRule('A', 'B -> A')],
      },
      C: {
        id: 'C',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'CV-class >= 3 or BBV >= 2 or (AO >= 1 and SS === 0) routes to B',
            when: (s) =>
              s.cvClassCount >= 3 ||
              c(s, 'BBV') >= 2 ||
              (c(s, 'AO') >= 1 && s.subCount === 0),
            outcome: fixed('B'),
          },
          {
            description: 'BBV >= 1 with AV+AS >= 1 splits B (70%) / E (30%)',
            when: (s) =>
              c(s, 'BBV') >= 1 && c(s, 'AV') + c(s, 'AS') >= 1,
            outcome: random([
              { to: 'B', weight: 70 },
              { to: 'E', weight: 30 },
            ]),
          },
          {
            description: 'BBV >= 1 splits B (70%) / D (30%)',
            when: (s) => c(s, 'BBV') >= 1,
            outcome: random([
              { to: 'B', weight: 70 },
              { to: 'D', weight: 30 },
            ]),
          },
          {
            description: 'AV+AS >= 1 routes to E',
            when: (s) => c(s, 'AV') + c(s, 'AS') >= 1,
            outcome: fixed('E'),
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
      D: {
        id: 'D',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('H', 'D -> Boss H')],
      },
      E: {
        id: 'E',
        kind: 'resource',
        branches: [
          {
            description: '5+ capital ships detours to F',
            when: (s) => s.capitalShipCount >= 5,
            outcome: fixed('F'),
          },
          {
            description: '6 ships with >=1 capital ship routes to D',
            when: (s) => s.shipCount === 6 && s.capitalShipCount >= 1,
            outcome: fixed('D'),
          },
          {
            description:
              '6 ships: 6 DD/DE or (1CL+5DD/DE) or (Fast 1CL+4DD) routes directly to Boss H',
            when: (s) =>
              s.shipCount === 6 &&
              (s.escortCount === 6 ||
                (c(s, 'CL') === 1 && s.escortCount === 5) ||
                (s.isFast && c(s, 'CL') === 1 && c(s, 'DD') === 4)),
            outcome: fixed('H'),
          },
          {
            description: 'Other 6-ship fleets route to D',
            when: (s) => s.shipCount === 6,
            outcome: fixed('D'),
          },
          {
            description:
              '<=5 ships: 5 DD/DE or (1CL+4DD/DE) or (Fast 1CL+3DD) routes directly to Boss H',
            when: (s) =>
              s.shipCount <= 5 &&
              (s.escortCount === 5 ||
                (c(s, 'CL') === 1 && s.escortCount === 4) ||
                (s.isFast && c(s, 'CL') === 1 && c(s, 'DD') === 3)),
            outcome: fixed('H'),
          },
          {
            description: 'Otherwise <=5 ships splits D (60%) / F (40%)',
            when: always,
            outcome: random([
              { to: 'D', weight: 60 },
              { to: 'F', weight: 40 },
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
            description: '5+ capital ships off-routes to G',
            when: (s) => s.capitalShipCount >= 5,
            outcome: fixed('G'),
          },
          {
            description: 'DD >= 3 or (CL >= 1 and DD >= 2) routes to Boss H',
            when: (s) =>
              c(s, 'DD') >= 3 || (c(s, 'CL') >= 1 && c(s, 'DD') >= 2),
            outcome: fixed('H'),
          },
          {
            description: 'Otherwise random split Boss H (60%) / G (40%)',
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
    notes: 'AV >= 1 with Fast 1CL + 4DD/DE guarantees C -> E -> K; <=2 capital ships with AV reaches K.',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [fixedRule('C', 'Start -> C')],
      },
      A: {
        id: 'A',
        kind: 'resource',
      },
      B: {
        id: 'B',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('A', 'B -> A (resource)')],
      },
      C: {
        id: 'C',
        kind: 'empty',
        branches: [
          {
            description: 'CV-class >= 3 or BBV >= 2 or (AO >= 1 and SS === 0) routes to B',
            when: (s) =>
              s.cvClassCount >= 3 ||
              c(s, 'BBV') >= 2 ||
              (c(s, 'AO') >= 1 && s.subCount === 0),
            outcome: fixed('B'),
          },
          {
            description: 'BBV >= 1 with AV+AS >= 1 splits B (70%) / E (30%)',
            when: (s) =>
              c(s, 'BBV') >= 1 && c(s, 'AV') + c(s, 'AS') >= 1,
            outcome: random([
              { to: 'B', weight: 70 },
              { to: 'E', weight: 30 },
            ]),
          },
          {
            description: 'BBV >= 1 with (CL+CT)===1 and DD+DE===4 splits B (70%) / D (10%) / E (20%)',
            when: (s) =>
              c(s, 'BBV') >= 1 &&
              c(s, 'CL') + c(s, 'CT') === 1 &&
              s.escortCount === 4,
            outcome: random([
              { to: 'B', weight: 70 },
              { to: 'D', weight: 10 },
              { to: 'E', weight: 20 },
            ]),
          },
          {
            description: 'BBV >= 1 splits B (70%) / D (30%)',
            when: (s) => c(s, 'BBV') >= 1,
            outcome: random([
              { to: 'B', weight: 70 },
              { to: 'D', weight: 30 },
            ]),
          },
          {
            description: 'AV+AS >= 1 routes to E',
            when: (s) => c(s, 'AV') + c(s, 'AS') >= 1,
            outcome: fixed('E'),
          },
          {
            description: '(CL+CT) >= 1 and DD+DE >= 4 splits E (90%) / D (10%)',
            when: (s) => c(s, 'CL') + c(s, 'CT') >= 1 && s.escortCount >= 4,
            outcome: random([
              { to: 'E', weight: 90 },
              { to: 'D', weight: 10 },
            ]),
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
      D: {
        id: 'D',
        kind: 'battle',
        defaultFormation: 1,
      },
      E: {
        id: 'E',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: '4+ capital ships routes to G',
            when: (s) => s.capitalShipCount >= 4,
            outcome: fixed('G'),
          },
          {
            description: 'DE >= 2 detours to F',
            when: (s) => c(s, 'DE') >= 2,
            outcome: fixed('F'),
          },
          {
            description: '3 capital ships splits G (70%) / Boss K (30%)',
            when: (s) => s.capitalShipCount === 3,
            outcome: random([
              { to: 'G', weight: 70 },
              { to: 'K', weight: 30 },
            ]),
          },
          {
            description: '2 capital ships splits G (50%) / Boss K (50%)',
            when: (s) => s.capitalShipCount === 2,
            outcome: random([
              { to: 'G', weight: 50 },
              { to: 'K', weight: 50 },
            ]),
          },
          {
            description: '1 capital ship splits G (30%) / Boss K (70%)',
            when: (s) => s.capitalShipCount === 1,
            outcome: random([
              { to: 'G', weight: 30 },
              { to: 'K', weight: 70 },
            ]),
          },
          {
            description: 'DD+DE >= 3 and AS >= 1 detours to F',
            when: (s) => s.escortCount >= 3 && c(s, 'AS') >= 1,
            outcome: fixed('F'),
          },
          {
            description: 'Fast fleet with DD+DE >= 2 and CL >= 1 routes directly to Boss K',
            when: (s) => s.escortCount >= 2 && c(s, 'CL') >= 1 && s.isFast,
            outcome: fixed('K'),
          },
          {
            description: 'DD+DE >= 2 splits F (30%) / Boss K (70%)',
            when: (s) => s.escortCount >= 2,
            outcome: random([
              { to: 'F', weight: 30 },
              { to: 'K', weight: 70 },
            ]),
          },
          {
            description: 'Otherwise random split G (50%) / Boss K (50%)',
            when: always,
            outcome: random([
              { to: 'G', weight: 50 },
              { to: 'K', weight: 50 },
            ]),
          },
        ],
      },
      F: {
        id: 'F',
        kind: 'resource',
        branches: [fixedRule('H', 'F -> H')],
      },
      G: {
        id: 'G',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'CV-class >= 1 or DD === 0 routes to H',
            when: (s) => s.cvClassCount >= 1 || c(s, 'DD') === 0,
            outcome: fixed('H'),
          },
          {
            description: 'Otherwise random split H (50%) / Boss K (50%)',
            when: always,
            outcome: random([
              { to: 'H', weight: 50 },
              { to: 'K', weight: 50 },
            ]),
          },
        ],
      },
      H: {
        id: 'H',
        kind: 'empty',
        branches: [
          {
            description: '4+ capital ships splits I (65%) / Boss K (35%)',
            when: (s) => s.capitalShipCount >= 4,
            outcome: random([
              { to: 'I', weight: 65 },
              { to: 'K', weight: 35 },
            ]),
          },
          {
            description: 'CV-class + CAV + AV >= 1 routes to Boss K',
            when: (s) => s.cvClassCount + c(s, 'CAV') + c(s, 'AV') >= 1,
            outcome: fixed('K'),
          },
          {
            description: 'SS >= 1 splits I (65%) / Boss K (35%)',
            when: (s) => s.subCount >= 1,
            outcome: random([
              { to: 'I', weight: 65 },
              { to: 'K', weight: 35 },
            ]),
          },
          {
            description: 'DD+DE >= 2 splits J (50%) / Boss K (50%)',
            when: (s) => s.escortCount >= 2,
            outcome: random([
              { to: 'J', weight: 50 },
              { to: 'K', weight: 50 },
            ]),
          },
          {
            description: 'Otherwise random split I (50%) / Boss K (50%)',
            when: always,
            outcome: random([
              { to: 'I', weight: 50 },
              { to: 'K', weight: 50 },
            ]),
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

  '2-3': {
    mapId: '2-3',
    name: 'Eastern Orel Sea',
    world: 2,
    startNode: 'START',
    bossNodes: ['N'],
    maxShips: 6,
    notes: '1CL+4DD (or 1CL+5CA) guarantees Boss N from J; (AV/AO + DD+DE>=2) routes via G/I/K -> N.',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [
          {
            description: 'Submarines/AS only routes to C',
            when: (s) =>
              s.shipCount > 0 && s.subCount + c(s, 'AS') === s.shipCount,
            outcome: fixed('C'),
          },
          {
            description: 'Otherwise random split A (50%) / B (50%)',
            when: always,
            outcome: random([
              { to: 'A', weight: 50 },
              { to: 'B', weight: 50 },
            ]),
          },
        ],
      },
      A: {
        id: 'A',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('D', 'A -> D (resource)')],
      },
      B: {
        id: 'B',
        kind: 'empty',
        branches: [fixedRule('E', 'B -> E')],
      },
      C: {
        id: 'C',
        kind: 'empty',
        branches: [
          {
            description: 'Random split D (60%) / F (40%)',
            when: always,
            outcome: random([
              { to: 'D', weight: 60 },
              { to: 'F', weight: 40 },
            ]),
          },
        ],
      },
      D: {
        id: 'D',
        kind: 'resource',
        branches: [
          {
            description:
              '((AV+AO) >= 1 and DD+DE >= 2) or (SS >= 2 and AS >= 1) routes to G',
            when: (s) =>
              (c(s, 'AV') + c(s, 'AO') >= 1 && s.escortCount >= 2) ||
              (s.subCount >= 2 && c(s, 'AS') >= 1),
            outcome: fixed('G'),
          },
          {
            description: 'All submarines split G (65%) / F (35%)',
            when: (s) => s.shipCount > 0 && s.subCount === s.shipCount,
            outcome: random([
              { to: 'G', weight: 65 },
              { to: 'F', weight: 35 },
            ]),
          },
          {
            description: 'SS >= 1 and capital >= 1 splits F (65%) / G (35%)',
            when: (s) => s.subCount >= 1 && s.capitalShipCount >= 1,
            outcome: random([
              { to: 'F', weight: 65 },
              { to: 'G', weight: 35 },
            ]),
          },
          {
            description: 'DD+DE >= 3 splits G (70%) / F (30%)',
            when: (s) => s.escortCount >= 3,
            outcome: random([
              { to: 'G', weight: 70 },
              { to: 'F', weight: 30 },
            ]),
          },
          {
            description: 'Otherwise random split F (50%) / G (50%)',
            when: always,
            outcome: random([
              { to: 'F', weight: 50 },
              { to: 'G', weight: 50 },
            ]),
          },
        ],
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
            description: 'CV-class + CL + AV >= 1 splits J (90%) / G (10%)',
            when: (s) => s.cvClassCount + c(s, 'CL') + c(s, 'AV') >= 1,
            outcome: random([
              { to: 'J', weight: 90 },
              { to: 'G', weight: 10 },
            ]),
          },
          {
            description: 'SS >= 2 and AS >= 1 splits G (80%) / J (20%)',
            when: (s) => s.subCount >= 2 && c(s, 'AS') >= 1,
            outcome: random([
              { to: 'G', weight: 80 },
              { to: 'J', weight: 20 },
            ]),
          },
          {
            description: 'Otherwise random split G (25%) / H (35%) / J (40%)',
            when: always,
            outcome: random([
              { to: 'G', weight: 25 },
              { to: 'H', weight: 35 },
              { to: 'J', weight: 40 },
            ]),
          },
        ],
      },
      G: {
        id: 'G',
        kind: 'resource',
        branches: [
          {
            description: 'SS >= 2 and AS >= 1 splits I (60%) / K (40%)',
            when: (s) => s.subCount >= 2 && c(s, 'AS') >= 1,
            outcome: random([
              { to: 'I', weight: 60 },
              { to: 'K', weight: 40 },
            ]),
          },
          {
            description: 'All submarines split I (55%) / K (45%)',
            when: (s) => s.shipCount > 0 && s.subCount === s.shipCount,
            outcome: random([
              { to: 'I', weight: 55 },
              { to: 'K', weight: 45 },
            ]),
          },
          {
            description: 'CL + DD + DE <= 1 routes directly to K',
            when: (s) => c(s, 'CL') + s.escortCount <= 1,
            outcome: fixed('K'),
          },
          {
            description: '(AV+AO) >= 1 and DD+DE >= 2 splits I (65%) / K (35%)',
            when: (s) => c(s, 'AV') + c(s, 'AO') >= 1 && s.escortCount >= 2,
            outcome: random([
              { to: 'I', weight: 65 },
              { to: 'K', weight: 35 },
            ]),
          },
          {
            description: 'DD+DE >= 3 splits K (55%) / I (45%)',
            when: (s) => s.escortCount >= 3,
            outcome: random([
              { to: 'K', weight: 55 },
              { to: 'I', weight: 45 },
            ]),
          },
          {
            description: 'DD+DE >= 1 splits K (65%) / I (35%)',
            when: (s) => s.escortCount >= 1,
            outcome: random([
              { to: 'K', weight: 65 },
              { to: 'I', weight: 35 },
            ]),
          },
          {
            description: 'Otherwise routes to K',
            when: always,
            outcome: fixed('K'),
          },
        ],
      },
      H: {
        id: 'H',
        kind: 'resource',
      },
      I: {
        id: 'I',
        kind: 'resource',
        branches: [fixedRule('K', 'I -> K')],
      },
      J: {
        id: 'J',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'CL >= 1 and DD >= 4 guarantees Boss N',
            when: (s) => c(s, 'CL') >= 1 && c(s, 'DD') >= 4,
            outcome: fixed('N'),
          },
          {
            description: 'CL === 1 and CA === 5 (no CAV) guarantees Boss N',
            when: (s) =>
              c(s, 'CL') === 1 && c(s, 'CA') === 5 && c(s, 'CAV') === 0,
            outcome: fixed('N'),
          },
          {
            description: 'All submarines split Boss N (90%) / M (10%)',
            when: (s) => s.shipCount > 0 && s.subCount === s.shipCount,
            outcome: random([
              { to: 'N', weight: 90 },
              { to: 'M', weight: 10 },
            ]),
          },
          {
            description: 'SS >= 1 splits M (10%) / Boss N (90%)',
            when: (s) => s.subCount >= 1,
            outcome: random([
              { to: 'M', weight: 10 },
              { to: 'N', weight: 90 },
            ]),
          },
          {
            description: '6 capital ships off-route to L',
            when: (s) => s.capitalShipCount === 6,
            outcome: fixed('L'),
          },
          {
            description: '5 capital ships split L (85%) / Boss N (15%)',
            when: (s) => s.capitalShipCount === 5,
            outcome: random([
              { to: 'L', weight: 85 },
              { to: 'N', weight: 15 },
            ]),
          },
          {
            description: '4 capital ships split Boss N (75%) / L (25%)',
            when: (s) => s.capitalShipCount === 4,
            outcome: random([
              { to: 'N', weight: 75 },
              { to: 'L', weight: 25 },
            ]),
          },
          {
            description: '3 capital ships split Boss N (80%) / L (20%)',
            when: (s) => s.capitalShipCount === 3,
            outcome: random([
              { to: 'N', weight: 80 },
              { to: 'L', weight: 20 },
            ]),
          },
          {
            description: 'Otherwise random split Boss N (90%) / L (10%)',
            when: always,
            outcome: random([
              { to: 'N', weight: 90 },
              { to: 'L', weight: 10 },
            ]),
          },
        ],
      },
      K: {
        id: 'K',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('N', 'K -> Boss N')],
      },
      L: {
        id: 'L',
        kind: 'empty',
      },
      M: {
        id: 'M',
        kind: 'battle',
        defaultFormation: 1,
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
    notes: '1CA/CAV + 1CL + 4DD guarantees B -> G -> H -> L -> P.',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [fixedRule('B', 'Start -> B')],
      },
      A: {
        id: 'A',
        kind: 'resource',
      },
      B: {
        id: 'B',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: '6 DD routes to G',
            when: (s) => c(s, 'DD') === 6,
            outcome: fixed('G'),
          },
          {
            description: '(CL+CT)===1 + 4DD + (CA+CAV+CL+CT+DD+DE)===6 routes to G',
            when: (s) =>
              c(s, 'CL') + c(s, 'CT') === 1 &&
              c(s, 'DD') === 4 &&
              s.caClassCount + c(s, 'CL') + c(s, 'CT') + c(s, 'DD') + c(s, 'DE') === 6,
            outcome: fixed('G'),
          },
          {
            description: 'DD+DE <= 2 and (CV-class >= 3 or BB-class+CV+CVB >= 3) routes to C',
            when: (s) =>
              s.escortCount <= 2 &&
              (s.cvClassCount >= 3 || s.bbClassCount + s.heavyCarrierCount >= 3),
            outcome: fixed('C'),
          },
          {
            description: 'DD+DE <= 2 and BB-class+CV+CVB === 2 splits C (80%) / G (20%)',
            when: (s) =>
              s.escortCount <= 2 && s.bbClassCount + s.heavyCarrierCount === 2,
            outcome: random([
              { to: 'C', weight: 80 },
              { to: 'G', weight: 20 },
            ]),
          },
          {
            description: 'DD+DE <= 2 and CV/CVB >= 1 splits C (60%) / G (40%)',
            when: (s) => s.escortCount <= 2 && s.heavyCarrierCount >= 1,
            outcome: random([
              { to: 'C', weight: 60 },
              { to: 'G', weight: 40 },
            ]),
          },
          {
            description: 'DD+DE <= 2 and SS >= 1 splits C (65%) / G (35%)',
            when: (s) => s.escortCount <= 2 && s.subCount >= 1,
            outcome: random([
              { to: 'C', weight: 65 },
              { to: 'G', weight: 35 },
            ]),
          },
          {
            description: 'Otherwise random split G (70%) / C (30%)',
            when: always,
            outcome: random([
              { to: 'G', weight: 70 },
              { to: 'C', weight: 30 },
            ]),
          },
        ],
      },
      C: {
        id: 'C',
        kind: 'maelstrom',
        branches: [
          {
            description: 'AS+AO >= 1 routes to G',
            when: (s) => c(s, 'AS') + c(s, 'AO') >= 1,
            outcome: fixed('G'),
          },
          {
            description: 'Otherwise random split F (50%) / G (50%)',
            when: always,
            outcome: random([
              { to: 'F', weight: 50 },
              { to: 'G', weight: 50 },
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
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('D', 'E -> D (resource)')],
      },
      F: {
        id: 'F',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'CVL >= 1 and DD+DE >= 2 splits J (90%) / A (10%)',
            when: (s) => c(s, 'CVL') >= 1 && s.escortCount >= 2,
            outcome: random([
              { to: 'J', weight: 90 },
              { to: 'A', weight: 10 },
            ]),
          },
          {
            description: 'CVL >= 1 splits J (80%) / A (20%)',
            when: (s) => c(s, 'CVL') >= 1,
            outcome: random([
              { to: 'J', weight: 80 },
              { to: 'A', weight: 20 },
            ]),
          },
          {
            description: 'DD >= 2 splits J (75%) / A (25%)',
            when: (s) => c(s, 'DD') >= 2,
            outcome: random([
              { to: 'J', weight: 75 },
              { to: 'A', weight: 25 },
            ]),
          },
          {
            description: 'Otherwise off-route to resource A',
            when: always,
            outcome: fixed('A'),
          },
        ],
      },
      G: {
        id: 'G',
        kind: 'resource',
        branches: [fixedRule('H', 'G -> H')],
      },
      H: {
        id: 'H',
        kind: 'empty',
        branches: [
          {
            description: '(CL+CT)===1 + 4DD + (CA+CAV+CL+CT+DD)===6 routes to L',
            when: (s) =>
              c(s, 'CL') + c(s, 'CT') === 1 &&
              c(s, 'DD') === 4 &&
              s.caClassCount + c(s, 'CL') + c(s, 'CT') + c(s, 'DD') === 6,
            outcome: fixed('L'),
          },
          {
            description: 'Otherwise routes to I',
            when: always,
            outcome: fixed('I'),
          },
        ],
      },
      I: {
        id: 'I',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'CVL >= 1 and CL >= 1 splits K (90%) / E (10%)',
            when: (s) => c(s, 'CVL') >= 1 && c(s, 'CL') >= 1,
            outcome: random([
              { to: 'K', weight: 90 },
              { to: 'E', weight: 10 },
            ]),
          },
          {
            description: 'CVL >= 1 splits K (80%) / E (20%)',
            when: (s) => c(s, 'CVL') >= 1,
            outcome: random([
              { to: 'K', weight: 80 },
              { to: 'E', weight: 20 },
            ]),
          },
          {
            description: 'CL >= 1 splits K (75%) / E (25%)',
            when: (s) => c(s, 'CL') >= 1,
            outcome: random([
              { to: 'K', weight: 75 },
              { to: 'E', weight: 25 },
            ]),
          },
          {
            description: 'Otherwise random split E (65%) / K (35%)',
            when: always,
            outcome: random([
              { to: 'E', weight: 65 },
              { to: 'K', weight: 35 },
            ]),
          },
        ],
      },
      J: {
        id: 'J',
        kind: 'empty',
        branches: [
          {
            description: '4+ capital ships routes to L',
            when: (s) => s.capitalShipCount >= 4,
            outcome: fixed('L'),
          },
          {
            description: '3 capital ships routes to M',
            when: (s) => s.capitalShipCount === 3,
            outcome: fixed('M'),
          },
          {
            description: '2 CV/CVB routes to M',
            when: (s) => s.heavyCarrierCount === 2,
            outcome: fixed('M'),
          },
          {
            description: '0 CV/CVB routes to L',
            when: (s) => s.heavyCarrierCount === 0,
            outcome: fixed('L'),
          },
          {
            description: 'Otherwise random split M (65%) / L (35%)',
            when: always,
            outcome: random([
              { to: 'M', weight: 65 },
              { to: 'L', weight: 35 },
            ]),
          },
        ],
      },
      K: {
        id: 'K',
        kind: 'empty',
        branches: [
          {
            description: 'AS+AO >= 2 routes to N',
            when: (s) => c(s, 'AS') + c(s, 'AO') >= 2,
            outcome: fixed('N'),
          },
          {
            description: 'AV+AS+AO >= 1 splits L (34%) / N (33%) / O (33%)',
            when: (s) => c(s, 'AV') + c(s, 'AS') + c(s, 'AO') >= 1,
            outcome: random([
              { to: 'L', weight: 34 },
              { to: 'N', weight: 33 },
              { to: 'O', weight: 33 },
            ]),
          },
          {
            description: 'DE >= 2 splits L (65%) / N (35%)',
            when: (s) => c(s, 'DE') >= 2,
            outcome: random([
              { to: 'L', weight: 65 },
              { to: 'N', weight: 35 },
            ]),
          },
          {
            description: 'DD+DE >= 2 routes to L',
            when: (s) => s.escortCount >= 2,
            outcome: fixed('L'),
          },
          {
            description: 'DD+DE === 1 splits L (65%) / O (35%)',
            when: (s) => s.escortCount === 1,
            outcome: random([
              { to: 'L', weight: 65 },
              { to: 'O', weight: 35 },
            ]),
          },
          {
            description: 'BB-class >= 2 splits O (75%) / L (25%)',
            when: (s) => s.bbClassCount >= 2,
            outcome: random([
              { to: 'O', weight: 75 },
              { to: 'L', weight: 25 },
            ]),
          },
          {
            description: 'Otherwise random split O (65%) / L (35%)',
            when: always,
            outcome: random([
              { to: 'O', weight: 65 },
              { to: 'L', weight: 35 },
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
            description: '4+ capital ships routes to M',
            when: (s) => s.capitalShipCount >= 4,
            outcome: fixed('M'),
          },
          {
            description: 'CL >= 1 and DD >= 2 guarantees Boss P',
            when: (s) => c(s, 'CL') >= 1 && c(s, 'DD') >= 2,
            outcome: fixed('P'),
          },
          {
            description: 'BB-class + CV/CVB <= 2 guarantees Boss P',
            when: (s) => s.bbClassCount + s.heavyCarrierCount <= 2,
            outcome: fixed('P'),
          },
          {
            description: 'Otherwise random split M (60%) / Boss P (40%)',
            when: always,
            outcome: random([
              { to: 'M', weight: 60 },
              { to: 'P', weight: 40 },
            ]),
          },
        ],
      },
      M: {
        id: 'M',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('P', 'M -> Boss P')],
      },
      N: {
        id: 'N',
        kind: 'resource',
      },
      O: {
        id: 'O',
        kind: 'resource',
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
      'South/central light route: Fast 1CL+5DD takes B -> F -> E -> I -> O with Cn=1 LoS >= 34.',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [
          {
            description: '4+ submarines route south to B',
            when: (s) => s.subCount >= 4,
            outcome: fixed('B'),
          },
          {
            description:
              'SS >= 1 and BB-class <= 3 and (CV-class >= 1 or AV >= 2) splits B (50%) / C (50%)',
            when: (s) =>
              s.subCount >= 1 &&
              s.bbClassCount <= 3 &&
              (s.cvClassCount >= 1 || c(s, 'AV') >= 2),
            outcome: random([
              { to: 'B', weight: 50 },
              { to: 'C', weight: 50 },
            ]),
          },
          {
            description: 'CV-class >= 1 or AV >= 2 routes north to C',
            when: (s) => s.cvClassCount >= 1 || c(s, 'AV') >= 2,
            outcome: fixed('C'),
          },
          {
            description:
              '2+ drum ships or DD+DE >= 4 or (CL >= 1 and DD+DE >= 3) routes south to B',
            when: (s) =>
              s.shipsWithDrums >= 2 ||
              s.escortCount >= 4 ||
              (c(s, 'CL') >= 1 && s.escortCount >= 3),
            outcome: fixed('B'),
          },
          {
            description:
              'BB-class >= 1 or ((CL+CLT)>=1 and CAV>=2) or ((CL+CLT)>=1 and CAV>=1 and (CA+CAV+CL+CLT)>=5) routes north to C',
            when: (s) =>
              s.bbClassCount >= 1 ||
              (c(s, 'CL') + c(s, 'CLT') >= 1 && c(s, 'CAV') >= 2) ||
              (c(s, 'CL') + c(s, 'CLT') >= 1 &&
                c(s, 'CAV') >= 1 &&
                s.caClassCount + c(s, 'CL') + c(s, 'CLT') >= 5),
            outcome: fixed('C'),
          },
          {
            description: '6 ships splits B (80%) / C (20%)',
            when: (s) => s.shipCount >= 6,
            outcome: random([
              { to: 'B', weight: 80 },
              { to: 'C', weight: 20 },
            ]),
          },
          {
            description: 'Otherwise random split C (80%) / B (20%)',
            when: always,
            outcome: random([
              { to: 'C', weight: 80 },
              { to: 'B', weight: 20 },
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
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: '3+ submarines off-route to A',
            when: (s) => s.subCount >= 3,
            outcome: fixed('A'),
          },
          {
            description: 'Otherwise routes to F',
            when: always,
            outcome: fixed('F'),
          },
        ],
      },
      C: {
        id: 'C',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'CV-class >= 3 or BB-class >= 3 off-routes to D',
            when: (s) => s.cvClassCount >= 3 || s.bbClassCount >= 3,
            outcome: fixed('D'),
          },
          {
            description: '(CL >= 1 and DD >= 2) or (CAV >= 2 and DD >= 2) routes to E',
            when: (s) =>
              (c(s, 'CL') >= 1 && c(s, 'DD') >= 2) ||
              (c(s, 'CAV') >= 2 && c(s, 'DD') >= 2),
            outcome: fixed('E'),
          },
          {
            description: 'Otherwise random split E (70%) / D (30%)',
            when: always,
            outcome: random([
              { to: 'E', weight: 70 },
              { to: 'D', weight: 30 },
            ]),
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
            description: 'BB-class >= 1 detours to maelstrom G',
            when: (s) => s.bbClassCount >= 1,
            outcome: fixed('G'),
          },
          {
            description: 'CL >= 1 and DD+DE >= 4 routes to I',
            when: (s) => c(s, 'CL') >= 1 && s.escortCount >= 4,
            outcome: fixed('I'),
          },
          {
            description: 'Slow fleet detours to maelstrom G',
            when: (s) => !s.isFast,
            outcome: fixed('G'),
          },
          {
            description: 'CV/CVB + CA/CAV >= 2 detours to maelstrom G',
            when: (s) => s.heavyCarrierCount + s.caClassCount >= 2,
            outcome: fixed('G'),
          },
          {
            description: 'CL >= 1 and DD >= 3 routes to I',
            when: (s) => c(s, 'CL') >= 1 && c(s, 'DD') >= 3,
            outcome: fixed('I'),
          },
          {
            description: 'Otherwise routes to maelstrom G',
            when: always,
            outcome: fixed('G'),
          },
        ],
      },
      F: {
        id: 'F',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'Slow fleet routes to J',
            when: (s) => !s.isFast,
            outcome: fixed('J'),
          },
          {
            description: 'DD >= 3 or (CL >= 1 and DD >= 2) routes to E',
            when: (s) =>
              c(s, 'DD') >= 3 || (c(s, 'CL') >= 1 && c(s, 'DD') >= 2),
            outcome: fixed('E'),
          },
          {
            description: 'BB-class >= 3 routes to J',
            when: (s) => s.bbClassCount >= 3,
            outcome: fixed('J'),
          },
          {
            description: 'Otherwise random split J (65%) / E (35%)',
            when: always,
            outcome: random([
              { to: 'J', weight: 65 },
              { to: 'E', weight: 35 },
            ]),
          },
        ],
      },
      G: {
        id: 'G',
        kind: 'maelstrom',
        branches: [
          {
            description:
              '(<=1 capital and DD+DE >= 4) or (0 capital and CL >= 1 and DD >= 3) routes to I',
            when: (s) =>
              (s.capitalShipCount <= 1 && s.escortCount >= 4) ||
              (s.capitalShipCount === 0 && c(s, 'CL') >= 1 && c(s, 'DD') >= 3),
            outcome: fixed('I'),
          },
          {
            description: 'Cn=1 e33 LoS check (37..41) for L vs K',
            when: always,
            outcome: los(1, 37, 41, 'L', 'K'),
          },
        ],
      },
      H: {
        id: 'H',
        kind: 'empty',
      },
      I: {
        id: 'I',
        kind: 'empty',
        branches: [
          {
            description: 'Cn=1 e33 LoS check (>= 34 Boss O, <= 31 off-route H)',
            when: always,
            outcome: los(1, 31, 34, 'O', 'H'),
          },
        ],
      },
      J: {
        id: 'J',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'Cn=1 LoS < 42 off-routes to H',
            when: (_s, ctx) => (ctx.losByCn[1] ?? 0) < 42,
            outcome: fixed('H'),
          },
          {
            description: '4+ capital ships with Cn=1 LoS >= 49 splits M (50%) / Boss O (50%)',
            when: (s, ctx) =>
              s.capitalShipCount >= 4 && (ctx.losByCn[1] ?? 0) >= 49,
            outcome: random([
              { to: 'M', weight: 50 },
              { to: 'O', weight: 50 },
            ]),
          },
          {
            description: '4+ capital ships with Cn=1 LoS 42..49 splits H (50%) / M (25%) / O (25%)',
            when: (s) => s.capitalShipCount >= 4,
            outcome: random([
              { to: 'H', weight: 50 },
              { to: 'M', weight: 25 },
              { to: 'O', weight: 25 },
            ]),
          },
          {
            description: 'Cn=1 e33 LoS check (42..49) for Boss O vs H',
            when: always,
            outcome: los(1, 42, 49, 'O', 'H'),
          },
        ],
      },
      K: {
        id: 'K',
        kind: 'empty',
      },
      L: {
        id: 'L',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'CL >= 1 and DD >= 2 guarantees Boss O',
            when: (s) => c(s, 'CL') >= 1 && c(s, 'DD') >= 2,
            outcome: fixed('O'),
          },
          {
            description: '0 capital ships splits Boss O (60%) / N (40%)',
            when: (s) => s.capitalShipCount === 0,
            outcome: random([
              { to: 'O', weight: 60 },
              { to: 'N', weight: 40 },
            ]),
          },
          {
            description: 'Otherwise random split Boss O (40%) / N (60%)',
            when: always,
            outcome: random([
              { to: 'O', weight: 40 },
              { to: 'N', weight: 60 },
            ]),
          },
        ],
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
    notes: 'BB+CV <= 2 and DD+DE >= 2 (with BBV+CL+AV+AO <= 2) guarantees shortest C -> F -> G.',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [fixedRule('C', 'Start -> C')],
      },
      A: {
        id: 'A',
        kind: 'empty',
      },
      B: {
        id: 'B',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('A', 'B -> A dead-end')],
      },
      C: {
        id: 'C',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'DD+DE <= 1 detours to D',
            when: (s) => s.escortCount <= 1,
            outcome: fixed('D'),
          },
          {
            description: 'BBV+CL+AV+AO >= 3 with >=3 capital ships splits B (50%) / D (50%)',
            when: (s) =>
              c(s, 'BBV') + c(s, 'CL') + c(s, 'AV') + c(s, 'AO') >= 3 &&
              s.capitalShipCount >= 3,
            outcome: random([
              { to: 'B', weight: 50 },
              { to: 'D', weight: 50 },
            ]),
          },
          {
            description: 'BBV+CL+AV+AO >= 3 splits B (50%) / F (50%)',
            when: (s) =>
              c(s, 'BBV') + c(s, 'CL') + c(s, 'AV') + c(s, 'AO') >= 3,
            outcome: random([
              { to: 'B', weight: 50 },
              { to: 'F', weight: 50 },
            ]),
          },
          {
            description: 'AV+AO >= 1 and DD+DE >= 3 splits B (50%) / F (50%)',
            when: (s) => c(s, 'AV') + c(s, 'AO') >= 1 && s.escortCount >= 3,
            outcome: random([
              { to: 'B', weight: 50 },
              { to: 'F', weight: 50 },
            ]),
          },
          {
            description: '3+ submarines split D (50%) / F (50%)',
            when: (s) => s.subCount >= 3,
            outcome: random([
              { to: 'D', weight: 50 },
              { to: 'F', weight: 50 },
            ]),
          },
          {
            description: '3+ capital ships route to D',
            when: (s) => s.capitalShipCount >= 3,
            outcome: fixed('D'),
          },
          {
            description: 'Otherwise routes directly to F',
            when: always,
            outcome: fixed('F'),
          },
        ],
      },
      D: {
        id: 'D',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: '5+ capital ships or 6 submarines off-route to E',
            when: (s) => s.capitalShipCount >= 5 || s.subCount === 6,
            outcome: fixed('E'),
          },
          {
            description: '1 AS + 5 submarines routes directly to Boss G',
            when: (s) => c(s, 'AS') === 1 && s.subCount === 5,
            outcome: fixed('G'),
          },
          {
            description: 'Otherwise routes to F',
            when: always,
            outcome: fixed('F'),
          },
        ],
      },
      E: {
        id: 'E',
        kind: 'empty',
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
      '1CL+5DD (or 6DD) required. Fast+ or Fast with >=1 Radar reaches Boss L via C -> E/G/H -> F -> L.',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [
          {
            description: 'Capital >= 1 or (1CL + >=4DD) or 6DD enters C',
            when: (s) =>
              s.capitalShipCount >= 1 ||
              (c(s, 'CL') === 1 && c(s, 'DD') >= 4) ||
              c(s, 'DD') === 6,
            outcome: fixed('C'),
          },
          {
            description: 'Otherwise off-routes to A',
            when: always,
            outcome: fixed('A'),
          },
        ],
      },
      A: {
        id: 'A',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('B', 'A -> B (resource)')],
      },
      B: {
        id: 'B',
        kind: 'resource',
      },
      C: {
        id: 'C',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'DD <= 3 or BB-class+CV+CVB >= 2 off-routes to A',
            when: (s) =>
              c(s, 'DD') <= 3 || s.bbClassCount + s.heavyCarrierCount >= 2,
            outcome: fixed('A'),
          },
          {
            description: 'SS >= 1 splits A (50%) / G (50%)',
            when: (s) => s.subCount >= 1,
            outcome: random([
              { to: 'A', weight: 50 },
              { to: 'G', weight: 50 },
            ]),
          },
          {
            description: 'Not Fast or 0 Radars or (CL+DD+AO) <= 5 routes to maelstrom G',
            when: (s) =>
              !s.isFast ||
              s.shipsWithRadar === 0 ||
              c(s, 'CL') + c(s, 'DD') + c(s, 'AO') <= 5,
            outcome: fixed('G'),
          },
          {
            description: 'Fastest fleet with 4+ Radars routes to E',
            when: (s) => s.isFastest && s.shipsWithRadar >= 4,
            outcome: fixed('E'),
          },
          {
            description: 'Fast+ fleet splits E (40%) / G (60%)',
            when: (s) => s.isFastPlus,
            outcome: random([
              { to: 'E', weight: 40 },
              { to: 'G', weight: 60 },
            ]),
          },
          {
            description: 'AO >= 1 splits E (40%) / G (60%)',
            when: (s) => c(s, 'AO') >= 1,
            outcome: random([
              { to: 'E', weight: 40 },
              { to: 'G', weight: 60 },
            ]),
          },
          {
            description: 'Otherwise routes to maelstrom G',
            when: always,
            outcome: fixed('G'),
          },
        ],
      },
      D: {
        id: 'D',
        kind: 'empty',
      },
      E: {
        id: 'E',
        kind: 'empty',
        branches: [
          {
            description: 'Fast+ fleet routes directly to F',
            when: (s) => s.isFastPlus,
            outcome: fixed('F'),
          },
          {
            description: 'Otherwise random split F (80%) / D (20%)',
            when: always,
            outcome: random([
              { to: 'F', weight: 80 },
              { to: 'D', weight: 20 },
            ]),
          },
        ],
      },
      F: {
        id: 'F',
        kind: 'empty',
        branches: [fixedRule('L', 'F -> Boss L')],
      },
      G: {
        id: 'G',
        kind: 'maelstrom',
        branches: [
          {
            description: 'SS >= 1 or CV/CVB >= 1 or (BB-class+CVL) >= 2 detours to J',
            when: (s) =>
              s.subCount >= 1 ||
              s.heavyCarrierCount >= 1 ||
              s.bbClassCount + c(s, 'CVL') >= 2,
            outcome: fixed('J'),
          },
          {
            description: 'Not Fast or 0 Radars or (CL+DD+AO) <= 5 detours to H',
            when: (s) =>
              !s.isFast ||
              s.shipsWithRadar === 0 ||
              c(s, 'CL') + c(s, 'DD') + c(s, 'AO') <= 5,
            outcome: fixed('H'),
          },
          {
            description: 'Fast+ fleet skips H directly to F',
            when: (s) => s.isFastPlus,
            outcome: fixed('F'),
          },
          {
            description: 'AO >= 1 splits F (55%) / H (45%)',
            when: (s) => c(s, 'AO') >= 1,
            outcome: random([
              { to: 'F', weight: 55 },
              { to: 'H', weight: 45 },
            ]),
          },
          {
            description: 'Otherwise random split F (35%) / H (65%)',
            when: always,
            outcome: random([
              { to: 'F', weight: 35 },
              { to: 'H', weight: 65 },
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
            description: '(CL+DD+AO) === 6 routes to F -> Boss L',
            when: (s) => c(s, 'CL') + c(s, 'DD') + c(s, 'AO') === 6,
            outcome: fixed('F'),
          },
          {
            description: 'Otherwise off-routes to resource I',
            when: always,
            outcome: fixed('I'),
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
        branches: [fixedRule('K', 'J -> K dead-end')],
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

  '3-3': {
    mapId: '3-3',
    name: 'Alfonsino',
    world: 3,
    startNode: 'START',
    bossNodes: ['M'],
    maxShips: 6,
    notes: '1-2 CV/CVL/BB (<=2 capital) and DD+DE >= 2 guarantees shortest A -> C -> G -> M.',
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
            description: 'CV/CVB >= 1 routes to maelstrom C',
            when: (s) => s.heavyCarrierCount >= 1,
            outcome: fixed('C'),
          },
          {
            description: 'BB-class + CVL >= 4 routes to maelstrom C',
            when: (s) => s.bbClassCount + c(s, 'CVL') >= 4,
            outcome: fixed('C'),
          },
          {
            description: '(BB-class + CVL) === 1 and CL === 1 and DD === 4 routes to maelstrom C',
            when: (s) =>
              s.bbClassCount + c(s, 'CVL') === 1 &&
              c(s, 'CL') === 1 &&
              c(s, 'DD') === 4,
            outcome: fixed('C'),
          },
          {
            description: 'Otherwise routes to B',
            when: always,
            outcome: fixed('B'),
          },
        ],
      },
      B: {
        id: 'B',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'SS >= 1 splits D (50%) / F (50%)',
            when: (s) => s.subCount >= 1,
            outcome: random([
              { to: 'D', weight: 50 },
              { to: 'F', weight: 50 },
            ]),
          },
          {
            description: 'BB-class + CVL <= 1 routes to F',
            when: (s) => s.bbClassCount + c(s, 'CVL') <= 1,
            outcome: fixed('F'),
          },
          {
            description: 'BB-class + CVL <= 2 and DD >= 2 routes to F',
            when: (s) => s.bbClassCount + c(s, 'CVL') <= 2 && c(s, 'DD') >= 2,
            outcome: fixed('F'),
          },
          {
            description: 'Otherwise random split D (50%) / F (50%)',
            when: always,
            outcome: random([
              { to: 'D', weight: 50 },
              { to: 'F', weight: 50 },
            ]),
          },
        ],
      },
      C: {
        id: 'C',
        kind: 'maelstrom',
        branches: [
          {
            description: 'DD+DE <= 1 detours to E',
            when: (s) => s.escortCount <= 1,
            outcome: fixed('E'),
          },
          {
            description: '2+ CV/CVB detours to E',
            when: (s) => s.heavyCarrierCount >= 2,
            outcome: fixed('E'),
          },
          {
            description: '3+ capital ships detour to E',
            when: (s) => s.capitalShipCount >= 3,
            outcome: fixed('E'),
          },
          {
            description: '2 capital ships skip E directly to G',
            when: (s) => s.capitalShipCount === 2,
            outcome: fixed('G'),
          },
          {
            description: '1 capital ship with 1CL+4DD skips E directly to G',
            when: (s) =>
              s.capitalShipCount === 1 &&
              c(s, 'CL') === 1 &&
              c(s, 'DD') === 4,
            outcome: fixed('G'),
          },
          {
            description: 'Otherwise detours to E',
            when: always,
            outcome: fixed('E'),
          },
        ],
      },
      D: {
        id: 'D',
        kind: 'resource',
      },
      E: {
        id: 'E',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('G', 'E -> G')],
      },
      F: {
        id: 'F',
        kind: 'maelstrom',
        branches: [
          {
            description: 'DD <= 1 or BB-class >= 3 routes to G',
            when: (s) => c(s, 'DD') <= 1 || s.bbClassCount >= 3,
            outcome: fixed('G'),
          },
          {
            description: 'SS >= 1 splits H (50%) / J (50%)',
            when: (s) => s.subCount >= 1,
            outcome: random([
              { to: 'H', weight: 50 },
              { to: 'J', weight: 50 },
            ]),
          },
          {
            description: 'CL+CAV+AV >= 1 routes to J',
            when: (s) => c(s, 'CL') + c(s, 'CAV') + c(s, 'AV') >= 1,
            outcome: fixed('J'),
          },
          {
            description: 'Otherwise random split H (50%) / J (50%)',
            when: always,
            outcome: random([
              { to: 'H', weight: 50 },
              { to: 'J', weight: 50 },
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
            description: 'SS >= 1 splits I (50%) / Boss M (50%)',
            when: (s) => s.subCount >= 1,
            outcome: random([
              { to: 'I', weight: 50 },
              { to: 'M', weight: 50 },
            ]),
          },
          {
            description: '<=3 capital ships guarantees Boss M',
            when: (s) => s.capitalShipCount <= 3,
            outcome: fixed('M'),
          },
          {
            description: '4 capital ships split I (50%) / Boss M (50%)',
            when: (s) => s.capitalShipCount === 4,
            outcome: random([
              { to: 'I', weight: 50 },
              { to: 'M', weight: 50 },
            ]),
          },
          {
            description: '5 capital ships split I (65%) / Boss M (35%)',
            when: (s) => s.capitalShipCount === 5,
            outcome: random([
              { to: 'I', weight: 65 },
              { to: 'M', weight: 35 },
            ]),
          },
          {
            description: '6 capital ships split I (85%) / Boss M (15%)',
            when: always,
            outcome: random([
              { to: 'I', weight: 85 },
              { to: 'M', weight: 15 },
            ]),
          },
        ],
      },
      H: {
        id: 'H',
        kind: 'resource',
      },
      I: {
        id: 'I',
        kind: 'empty',
      },
      J: {
        id: 'J',
        kind: 'empty',
        branches: [
          {
            description: 'DD >= 5 or (CL === 1 and DD >= 4) guarantees Boss M',
            when: (s) =>
              c(s, 'DD') >= 5 || (c(s, 'CL') === 1 && c(s, 'DD') >= 4),
            outcome: fixed('M'),
          },
          {
            description: 'Otherwise routes via K',
            when: always,
            outcome: fixed('K'),
          },
        ],
      },
      K: {
        id: 'K',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: 'SS >= 1 splits L (50%) / Boss M (50%)',
            when: (s) => s.subCount >= 1,
            outcome: random([
              { to: 'L', weight: 50 },
              { to: 'M', weight: 50 },
            ]),
          },
          {
            description: 'BB-class + CVL <= 1 guarantees Boss M',
            when: (s) => s.bbClassCount + c(s, 'CVL') <= 1,
            outcome: fixed('M'),
          },
          {
            description: 'BB-class + CVL === 2 splits Boss M (75%) / L (25%)',
            when: (s) => s.bbClassCount + c(s, 'CVL') === 2,
            outcome: random([
              { to: 'M', weight: 75 },
              { to: 'L', weight: 25 },
            ]),
          },
          {
            description: 'Otherwise random split L (50%) / Boss M (50%)',
            when: always,
            outcome: random([
              { to: 'L', weight: 50 },
              { to: 'M', weight: 50 },
            ]),
          },
        ],
      },
      L: {
        id: 'L',
        kind: 'empty',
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
      'Quasi-north (2CV+2CVL+1CL+1AV -> A-C-E-G-J-P) or light south (1CL+5DD -> D-H-L-J-P).',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [
          {
            description: 'CL+DD+DE === 0 or >=3 capital ships routes to A',
            when: (s) =>
              c(s, 'CL') + s.escortCount === 0 || s.capitalShipCount >= 3,
            outcome: fixed('A'),
          },
          {
            description: '2 capital ships or SS >= 1 splits B (65%) / A (35%)',
            when: (s) => s.capitalShipCount === 2 || s.subCount >= 1,
            outcome: random([
              { to: 'B', weight: 65 },
              { to: 'A', weight: 35 },
            ]),
          },
          {
            description: '1 capital ship routes to B',
            when: (s) => s.capitalShipCount === 1,
            outcome: fixed('B'),
          },
          {
            description: 'DD <= 2 splits B (65%) / D (35%)',
            when: (s) => c(s, 'DD') <= 2,
            outcome: random([
              { to: 'B', weight: 65 },
              { to: 'D', weight: 35 },
            ]),
          },
          {
            description: 'Otherwise routes to maelstrom D',
            when: always,
            outcome: fixed('D'),
          },
        ],
      },
      A: {
        id: 'A',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('C', 'A -> C')],
      },
      B: {
        id: 'B',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('H', 'B -> H')],
      },
      C: {
        id: 'C',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: '3+ CV/CVB or CL+DD+DE === 0 or >=5 capital ships routes to B',
            when: (s) =>
              s.heavyCarrierCount >= 3 ||
              c(s, 'CL') + s.escortCount === 0 ||
              s.capitalShipCount >= 5,
            outcome: fixed('B'),
          },
          {
            description: '2 capital ships routes to F',
            when: (s) => s.capitalShipCount === 2,
            outcome: fixed('F'),
          },
          {
            description: 'AV+AO >= 1 routes to E',
            when: (s) => c(s, 'AV') + c(s, 'AO') >= 1,
            outcome: fixed('E'),
          },
          {
            description: 'AS >= 1 splits E (50%) / F (50%)',
            when: (s) => c(s, 'AS') >= 1,
            outcome: random([
              { to: 'E', weight: 50 },
              { to: 'F', weight: 50 },
            ]),
          },
          {
            description: 'Otherwise routes to F',
            when: always,
            outcome: fixed('F'),
          },
        ],
      },
      D: {
        id: 'D',
        kind: 'maelstrom',
        branches: [fixedRule('H', 'D -> H')],
      },
      E: {
        id: 'E',
        kind: 'resource',
        branches: [fixedRule('G', 'E -> G')],
      },
      F: {
        id: 'F',
        kind: 'maelstrom',
        branches: [
          {
            description: 'Capital + CA/CAV >= 5 routes to G',
            when: (s) => s.capitalShipCount + s.caClassCount >= 5,
            outcome: fixed('G'),
          },
          {
            description: 'Fast+ with BB-class+CV/CVB <= 2, CL >= 1, DD+DE >= 2 routes to J',
            when: (s) =>
              s.bbClassCount + s.heavyCarrierCount <= 2 &&
              c(s, 'CL') >= 1 &&
              s.escortCount >= 2 &&
              s.isFastPlus,
            outcome: fixed('J'),
          },
          {
            description: 'BB-class+CV/CVB <= 2, CL >= 1, DD+DE >= 2 splits G (10%) / J (45%) / M (45%)',
            when: (s) =>
              s.bbClassCount + s.heavyCarrierCount <= 2 &&
              c(s, 'CL') >= 1 &&
              s.escortCount >= 2,
            outcome: random([
              { to: 'G', weight: 10 },
              { to: 'J', weight: 45 },
              { to: 'M', weight: 45 },
            ]),
          },
          {
            description: 'Otherwise random split G (50%) / M (50%)',
            when: always,
            outcome: random([
              { to: 'G', weight: 50 },
              { to: 'M', weight: 50 },
            ]),
          },
        ],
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
            description:
              'DD <= 2 or CL+DD <= 3 or CV/CVB >= 1 or BB-class+CVL >= 2 or CL === 0 routes to G',
            when: (s) =>
              c(s, 'DD') <= 2 ||
              c(s, 'CL') + c(s, 'DD') <= 3 ||
              s.heavyCarrierCount >= 1 ||
              s.bbClassCount + c(s, 'CVL') >= 2 ||
              c(s, 'CL') === 0,
            outcome: fixed('G'),
          },
          {
            description: 'CL+DD >= 5 routes to L',
            when: (s) => c(s, 'CL') + c(s, 'DD') >= 5,
            outcome: fixed('L'),
          },
          {
            description: 'Otherwise random split L (65%) / G (35%)',
            when: always,
            outcome: random([
              { to: 'L', weight: 65 },
              { to: 'G', weight: 35 },
            ]),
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
        branches: [fixedRule('P', 'J -> Boss P')],
      },
      K: {
        id: 'K',
        kind: 'empty',
      },
      L: {
        id: 'L',
        kind: 'empty',
        branches: [
          {
            description: '(CA+CAV+CL+DD) === 6 routes to J -> Boss P',
            when: (s) =>
              s.caClassCount + c(s, 'CL') + c(s, 'DD') === 6,
            outcome: fixed('J'),
          },
          {
            description: 'BB-class + CVL === 0 routes to N',
            when: (s) => s.bbClassCount + c(s, 'CVL') === 0,
            outcome: fixed('N'),
          },
          {
            description: 'Otherwise random split N (50%) / O (50%)',
            when: always,
            outcome: random([
              { to: 'N', weight: 50 },
              { to: 'O', weight: 50 },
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
            description: 'CL >= 1 and DD >= 1 routes to Boss P',
            when: (s) => c(s, 'CL') >= 1 && c(s, 'DD') >= 1,
            outcome: fixed('P'),
          },
          {
            description: 'Otherwise random split K (50%) / Boss P (50%)',
            when: always,
            outcome: random([
              { to: 'K', weight: 50 },
              { to: 'P', weight: 50 },
            ]),
          },
        ],
      },
      N: {
        id: 'N',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('P', 'N -> Boss P')],
      },
      O: {
        id: 'O',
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
      'South route: 1CL+5DD takes F -> G -> K (Cn=4 LoS >= 28). North route: 1FBB+2CV+2CA+1CAV takes B -> D -> H -> K (Cn=4 LoS >= 40). Note: B is battle, A is empty (legacy kcENEMYCOMP A/B key swap).',
    nodes: {
      START: {
        id: 'START',
        kind: 'start',
        branches: [
          {
            description:
              'SS >= 3 or BB-class >= 2 or (BB-class+CA+CAV) >= 3 or CV-class >= 1 or CLT >= 1 routes north to B',
            when: (s) =>
              s.subCount >= 3 ||
              s.bbClassCount >= 2 ||
              s.bbClassCount + s.caClassCount >= 3 ||
              s.cvClassCount >= 1 ||
              c(s, 'CLT') >= 1,
            outcome: fixed('B'),
          },
          {
            description: '5+ DD routes south to F',
            when: (s) => c(s, 'DD') >= 5,
            outcome: fixed('F'),
          },
          {
            description: '4 DD splits F (75%) / B (25%)',
            when: (s) => c(s, 'DD') === 4,
            outcome: random([
              { to: 'F', weight: 75 },
              { to: 'B', weight: 25 },
            ]),
          },
          {
            description: 'Otherwise random split B (50%) / F (50%)',
            when: always,
            outcome: random([
              { to: 'B', weight: 50 },
              { to: 'F', weight: 50 },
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
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: '4+ submarines or 4+ CV-class or 5+ capital ships off-routes to A',
            when: (s) =>
              s.subCount >= 4 || s.cvClassCount >= 4 || s.capitalShipCount >= 5,
            outcome: fixed('A'),
          },
          {
            description:
              'CLT >= 2 or CV-class >= 2 or BB-class >= 3 or (capital+CA+CAV) >= 5 routes to D',
            when: (s) =>
              c(s, 'CLT') >= 2 ||
              s.cvClassCount >= 2 ||
              s.bbClassCount >= 3 ||
              s.capitalShipCount + s.caClassCount >= 5,
            outcome: fixed('D'),
          },
          {
            description: '0 CV-class, 1 CL, 2+ DD routes to E',
            when: (s) =>
              s.cvClassCount === 0 && c(s, 'CL') === 1 && c(s, 'DD') >= 2,
            outcome: fixed('E'),
          },
          {
            description: 'Otherwise routes to C -> F',
            when: always,
            outcome: fixed('C'),
          },
        ],
      },
      C: {
        id: 'C',
        kind: 'empty',
        branches: [fixedRule('F', 'C -> F')],
      },
      D: {
        id: 'D',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('H', 'D -> H (Hoppo)')],
      },
      E: {
        id: 'E',
        kind: 'battle',
        defaultFormation: 1,
        branches: [fixedRule('H', 'E -> H (Hoppo)')],
      },
      F: {
        id: 'F',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: '(capital+LHA) >= 1 or (CL+CLT) >= 4 or (CA+CAV) >= 2 detours to E',
            when: (s) =>
              s.capitalShipCount + c(s, 'LHA') >= 1 ||
              c(s, 'CL') + c(s, 'CLT') >= 4 ||
              s.caClassCount >= 2,
            outcome: fixed('E'),
          },
          {
            description: '1 CA/CAV splits G (75%) / E (25%)',
            when: (s) => s.caClassCount === 1,
            outcome: random([
              { to: 'G', weight: 75 },
              { to: 'E', weight: 25 },
            ]),
          },
          {
            description: '3 CL splits G (85%) / E (15%)',
            when: (s) => c(s, 'CL') === 3,
            outcome: random([
              { to: 'G', weight: 85 },
              { to: 'E', weight: 15 },
            ]),
          },
          {
            description: 'Otherwise routes to G',
            when: always,
            outcome: fixed('G'),
          },
        ],
      },
      G: {
        id: 'G',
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
      H: {
        id: 'H',
        kind: 'battle',
        defaultFormation: 1,
        branches: [
          {
            description: '4+ capital ships or LHA >= 1 off-routes to resource J',
            when: (s) => s.capitalShipCount >= 4 || c(s, 'LHA') >= 1,
            outcome: fixed('J'),
          },
          {
            description: 'Cn=4 e33 LoS check (>= 40 Boss K, <= 35 off-route J)',
            when: always,
            outcome: los(4, 35, 40, 'K', 'J'),
          },
        ],
      },
      I: {
        id: 'I',
        kind: 'empty',
      },
      J: {
        id: 'J',
        kind: 'resource',
      },
      K: {
        id: 'K',
        kind: 'boss',
        defaultFormation: 1,
      },
    },
  },
};

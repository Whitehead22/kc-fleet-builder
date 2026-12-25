import type { MasterDataCatalog } from '../../data/masterData';
import type { MapId, PlayerArsenal, ShipSpeed } from '../../types/domain';
import { evaluateMapRoute, getMapRouting } from '../routing';
import type { FleetRoutingContext, FleetShipRoutingInfo } from '../routing/types';
import {
  filterAvailableShips,
  getBaseShipRootId,
  selectShipsForArchetype,
} from './shipScorer';
import type { FleetArchetype, OptimizerConstraints, ShipRole } from './types';

function curated(
  mapId: MapId,
  idSuffix: string,
  label: string,
  shipTypes: readonly string[],
  options: {
    preferredRoles?: readonly ShipRole[];
    requiresFast?: boolean;
    requiresFastPlus?: boolean;
    minDrums?: number;
    minSurfaceRadars?: number;
    losRequirement?: { readonly cn: 1 | 2 | 3 | 4; readonly minLos: number };
    phase?: number;
  } = {},
): FleetArchetype {
  return {
    id: `${mapId}-${idSuffix}`,
    mapId,
    label,
    shipTypes,
    ...options,
    source: 'curated',
  };
}

/**
 * Curated KanColle Phase 2 meta fleet archetypes covering all 36 maps across Worlds 1–7.
 */
export const CURATED_ARCHETYPES: Partial<Record<MapId, readonly FleetArchetype[]>> = {
  // ---------------------------------------------------------------------------
  // WORLD 1
  // ---------------------------------------------------------------------------
  '1-1': [
    curated('1-1', 'light-cl-dd', 'Light Torpedo Squadron (1CL 3DD)', ['CL', 'DD', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'shelling', 'shelling', 'shelling'],
    }),
    curated('1-1', 'cvl-escort', 'Light Carrier Escort (1CVL 3DD)', ['CVL', 'DD', 'DD', 'DD'], {
      preferredRoles: ['carrier', 'shelling', 'shelling', 'shelling'],
    }),
  ],
  '1-2': [
    curated('1-2', '1cl-4dd', 'Guaranteed North (1CL 4DD)', ['CL', 'DD', 'DD', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'shelling', 'shelling', 'night-ci', 'night-ci'],
    }),
    curated('1-2', '5dd', 'Guaranteed North Destroyers (5DD)', ['DD', 'DD', 'DD', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'shelling', 'shelling', 'night-ci', 'night-ci'],
    }),
  ],
  '1-3': [
    curated('1-3', '2cvl-4dd', 'Guaranteed Carrier Escort (2CVL 4DD)', ['CVL', 'CVL', 'DD', 'DD', 'DD', 'DD'], {
      preferredRoles: ['carrier', 'carrier', 'shelling', 'shelling', 'night-ci', 'night-ci'],
    }),
    curated('1-3', '1cl-5dd', 'Torpedo Squadron (1CL 5DD)', ['CL', 'DD', 'DD', 'DD', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'shelling', 'shelling', 'night-ci', 'night-ci', 'night-ci'],
    }),
  ],
  '1-4': [
    curated('1-4', '2cvl-4dd', 'Guaranteed Boss (2CVL 4DD)', ['CVL', 'CVL', 'DD', 'DD', 'DD', 'DD'], {
      preferredRoles: ['carrier', 'carrier', 'aaci', 'shelling', 'night-ci', 'night-ci'],
    }),
    curated('1-4', '1cvl-1cl-4dd', 'Balanced Escort (1CVL 1CL 4DD)', ['CVL', 'CL', 'DD', 'DD', 'DD', 'DD'], {
      preferredRoles: ['carrier', 'shelling', 'aaci', 'shelling', 'night-ci', 'night-ci'],
    }),
  ],
  '1-5': [
    curated('1-5', '1cvl-3de', '4-Ship OASW Escort (1CVL 3DE)', ['CVL', 'DE', 'DE', 'DE'], {
      preferredRoles: ['oasw', 'oasw', 'oasw', 'oasw'],
    }),
    curated('1-5', '1cvl-1dd-2de', '4-Ship OASW Mixed (1CVL 1DD 2DE)', ['CVL', 'DD', 'DE', 'DE'], {
      preferredRoles: ['oasw', 'oasw', 'oasw', 'oasw'],
    }),
    curated('1-5', '4dd-oasw', '4-Ship Destroyer OASW (4DD)', ['DD', 'DD', 'DD', 'DD'], {
      preferredRoles: ['oasw', 'oasw', 'oasw', 'oasw'],
    }),
  ],
  '1-6': [
    curated('1-6', '1cl-5dd', 'South Shortest (1CL 5DD)', ['CL', 'DD', 'DD', 'DD', 'DD', 'DD'], {
      preferredRoles: ['oasw', 'aaci', 'oasw', 'shelling', 'night-ci', 'night-ci'],
    }),
    curated('1-6', '1cl-4dd-1de', 'South OASW Escort (1CL 4DD 1DE)', ['CL', 'DD', 'DD', 'DD', 'DD', 'DE'], {
      preferredRoles: ['oasw', 'aaci', 'oasw', 'shelling', 'night-ci', 'oasw'],
    }),
  ],

  // ---------------------------------------------------------------------------
  // WORLD 2
  // ---------------------------------------------------------------------------
  '2-1': [
    curated('2-1', '1av-1cl-4dd', 'Fast Shortest (1AV 1CL 4DD)', ['AV', 'CL', 'DD', 'DD', 'DD', 'DD'], {
      preferredRoles: ['transport', 'shelling', 'shelling', 'shelling', 'night-ci', 'night-ci'],
      requiresFast: true,
    }),
    curated('2-1', '1cl-5dd', 'Fast Torpedo Squadron (1CL 5DD)', ['CL', 'DD', 'DD', 'DD', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'shelling', 'shelling', 'night-ci', 'night-ci', 'night-ci'],
      requiresFast: true,
    }),
    curated('2-1', '6ss', 'Submarine Cruise (6SS)', ['SS', 'SS', 'SS', 'SS', 'SS', 'SS'], {
      preferredRoles: ['torpedo', 'torpedo', 'torpedo', 'torpedo', 'torpedo', 'torpedo'],
    }),
  ],
  '2-2': [
    curated('2-2', '1av-2cvl-1cl-2dd', 'Shortest 2-Battle (1AV 2CVL 1CL 2DD)', ['AV', 'CVL', 'CVL', 'CL', 'DD', 'DD'], {
      preferredRoles: ['transport', 'carrier', 'carrier', 'shelling', 'shelling', 'night-ci'],
    }),
    curated('2-2', '1cl-5dd', 'Light Torpedo Squadron (1CL 5DD)', ['CL', 'DD', 'DD', 'DD', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'shelling', 'shelling', 'night-ci', 'night-ci', 'night-ci'],
    }),
  ],
  '2-3': [
    curated('2-3', '2cvl-1cl-3dd', 'Light Carrier Sweep (2CVL 1CL 3DD)', ['CVL', 'CVL', 'CL', 'DD', 'DD', 'DD'], {
      preferredRoles: ['carrier', 'carrier', 'shelling', 'shelling', 'night-ci', 'night-ci'],
    }),
    curated('2-3', '1fbb-1cvl-1cl-3dd', 'Balanced Surface (1FBB 1CVL 1CL 3DD)', ['FBB', 'CVL', 'CL', 'DD', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'carrier', 'shelling', 'shelling', 'night-ci', 'night-ci'],
    }),
  ],
  '2-4': [
    curated('2-4', '1cvl-1cl-4dd', 'Guaranteed Light Route (1CVL 1CL 4DD)', ['CVL', 'CL', 'DD', 'DD', 'DD', 'DD'], {
      preferredRoles: ['carrier', 'shelling', 'aaci', 'shelling', 'night-ci', 'night-ci'],
    }),
    curated('2-4', '1cvl-1cl-3dd-1de', 'Light Escort Variant (1CVL 1CL 3DD 1DE)', ['CVL', 'CL', 'DD', 'DD', 'DD', 'DE'], {
      preferredRoles: ['carrier', 'shelling', 'aaci', 'night-ci', 'night-ci', 'oasw'],
    }),
  ],
  '2-5': [
    curated('2-5', '1cl-5dd', 'Fast Torpedo Squadron (1CL 5DD)', ['CL', 'DD', 'DD', 'DD', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'shelling', 'shelling', 'night-ci', 'night-ci', 'night-ci'],
      requiresFast: true,
      losRequirement: { cn: 1, minLos: 34 },
    }),
    curated('2-5', '2cvl-2ca-2dd', 'Fast Cruiser Carrier (2CVL 2CA 2DD)', ['CVL', 'CVL', 'CA', 'CA', 'DD', 'DD'], {
      preferredRoles: ['carrier', 'carrier', 'shelling', 'shelling', 'night-ci', 'night-ci'],
      requiresFast: true,
      losRequirement: { cn: 1, minLos: 34 },
    }),
    curated('2-5', '2cvl-1cl-3dd', 'Fast Light Carrier (2CVL 1CL 3DD)', ['CVL', 'CVL', 'CL', 'DD', 'DD', 'DD'], {
      preferredRoles: ['carrier', 'carrier', 'shelling', 'shelling', 'night-ci', 'night-ci'],
      requiresFast: true,
      losRequirement: { cn: 1, minLos: 34 },
    }),
  ],

  // ---------------------------------------------------------------------------
  // WORLD 3
  // ---------------------------------------------------------------------------
  '3-1': [
    curated('3-1', '1fbb-1cv-1cl-3dd', 'Shortest Balanced (1FBB 1CV 1CL 3DD)', ['FBB', 'CV', 'CL', 'DD', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'carrier', 'shelling', 'shelling', 'night-ci', 'night-ci'],
    }),
    curated('3-1', '2cvl-2ca-2dd', 'Carrier Cruiser (2CVL 2CA 2DD)', ['CVL', 'CVL', 'CA', 'CA', 'DD', 'DD'], {
      preferredRoles: ['carrier', 'carrier', 'shelling', 'shelling', 'night-ci', 'night-ci'],
    }),
  ],
  '3-2': [
    curated('3-2', '1cl-5dd-fast-plus', 'Fast+ Torpedo Squadron (1CL 5DD)', ['CL', 'DD', 'DD', 'DD', 'DD', 'DD'], {
      preferredRoles: ['speed-boost', 'speed-boost', 'speed-boost', 'speed-boost', 'speed-boost', 'speed-boost'],
      requiresFast: true,
      requiresFastPlus: true,
    }),
    curated('3-2', '1cl-5dd-fast-radar', 'Fast + Surface Radar (1CL 5DD)', ['CL', 'DD', 'DD', 'DD', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'shelling', 'shelling', 'night-ci', 'night-ci', 'night-ci'],
      requiresFast: true,
      minSurfaceRadars: 1,
    }),
  ],
  '3-3': [
    curated('3-3', '1cv-1cvl-1cl-3dd', 'Shortest Carrier Sweep (1CV 1CVL 1CL 3DD)', ['CV', 'CVL', 'CL', 'DD', 'DD', 'DD'], {
      preferredRoles: ['carrier', 'carrier', 'shelling', 'shelling', 'night-ci', 'night-ci'],
    }),
    curated('3-3', '2cv-1cl-3dd', 'Double Standard Carrier (2CV 1CL 3DD)', ['CV', 'CV', 'CL', 'DD', 'DD', 'DD'], {
      preferredRoles: ['carrier', 'carrier', 'shelling', 'shelling', 'night-ci', 'night-ci'],
    }),
  ],
  '3-4': [
    curated('3-4', '2cv-2cvl-1cl-1dd', '4-Carrier Strike (2CV 2CVL 1CL 1DD)', ['CV', 'CV', 'CVL', 'CVL', 'CL', 'DD'], {
      preferredRoles: ['carrier', 'carrier', 'carrier', 'carrier', 'shelling', 'aaci'],
    }),
    curated('3-4', '1fbb-2cv-1ca-2dd', 'Balanced Heavy (1FBB 2CV 1CA 2DD)', ['FBB', 'CV', 'CV', 'CA', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'carrier', 'carrier', 'shelling', 'aaci', 'night-ci'],
    }),
  ],
  '3-5': [
    curated('3-5', 'south-1cl-5dd', 'South Torpedo Squadron (1CL 5DD)', ['CL', 'DD', 'DD', 'DD', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'shelling', 'aaci', 'night-ci', 'night-ci', 'night-ci'],
      losRequirement: { cn: 4, minLos: 28 },
    }),
    curated('3-5', 'south-1av-1cl-4dd', 'South Seaplane Support (1AV 1CL 4DD)', ['AV', 'CL', 'DD', 'DD', 'DD', 'DD'], {
      preferredRoles: ['transport', 'shelling', 'aaci', 'night-ci', 'night-ci', 'night-ci'],
      losRequirement: { cn: 4, minLos: 28 },
    }),
    curated('3-5', 'north-heavy', 'North Hoppo Heavy (1FBB 2CV 2CA 1CAV)', ['FBB', 'CV', 'CV', 'CA', 'CA', 'CAV'], {
      preferredRoles: ['shelling', 'carrier', 'carrier', 'aaci', 'shelling', 'shelling'],
      losRequirement: { cn: 4, minLos: 28 },
    }),
  ],

  // ---------------------------------------------------------------------------
  // WORLD 4
  // ---------------------------------------------------------------------------
  '4-1': [
    curated('4-1', '2cvl-1cl-3dd', 'Shortest Carrier Escort (2CVL 1CL 3DD)', ['CVL', 'CVL', 'CL', 'DD', 'DD', 'DD'], {
      preferredRoles: ['carrier', 'carrier', 'oasw', 'oasw', 'night-ci', 'night-ci'],
    }),
    curated('4-1', '1fbb-1cv-2ca-2dd', 'Balanced Surface (1FBB 1CV 2CA 2DD)', ['FBB', 'CV', 'CA', 'CA', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'carrier', 'shelling', 'shelling', 'oasw', 'night-ci'],
    }),
  ],
  '4-2': [
    curated('4-2', '2cvl-1cl-3dd', 'Shortest North (2CVL 1CL 3DD)', ['CVL', 'CVL', 'CL', 'DD', 'DD', 'DD'], {
      preferredRoles: ['carrier', 'carrier', 'shelling', 'shelling', 'night-ci', 'night-ci'],
    }),
    curated('4-2', '2cv-1cl-3dd', 'Standard Carrier North (2CV 1CL 3DD)', ['CV', 'CV', 'CL', 'DD', 'DD', 'DD'], {
      preferredRoles: ['carrier', 'carrier', 'shelling', 'shelling', 'night-ci', 'night-ci'],
    }),
  ],
  '4-3': [
    curated('4-3', '1fbb-1cv-2ca-2dd', 'Standard Strike (1FBB 1CV 2CA 2DD)', ['FBB', 'CV', 'CA', 'CA', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'carrier', 'shelling', 'shelling', 'oasw', 'night-ci'],
    }),
    curated('4-3', '2cvl-1cl-3dd', 'Light Carrier Strike (2CVL 1CL 3DD)', ['CVL', 'CVL', 'CL', 'DD', 'DD', 'DD'], {
      preferredRoles: ['carrier', 'carrier', 'oasw', 'oasw', 'night-ci', 'night-ci'],
    }),
  ],
  '4-4': [
    curated('4-4', '1fbb-2cv-1cl-2dd', 'Shortest Boss Route (1FBB 2CV 1CL 2DD)', ['FBB', 'CV', 'CV', 'CL', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'carrier', 'carrier', 'oasw', 'oasw', 'night-ci'],
    }),
    curated('4-4', '2cv-1cvl-1cl-2dd', '3-Carrier Route (2CV 1CVL 1CL 2DD)', ['CV', 'CV', 'CVL', 'CL', 'DD', 'DD'], {
      preferredRoles: ['carrier', 'carrier', 'carrier', 'oasw', 'oasw', 'night-ci'],
    }),
  ],
  '4-5': [
    curated('4-5', 'fast-plus-heavy', 'Fast+ Shortest (2FBB 2CV 2CA)', ['FBB', 'FBB', 'CV', 'CV', 'CA', 'CA'], {
      preferredRoles: ['speed-boost', 'speed-boost', 'speed-boost', 'speed-boost', 'speed-boost', 'speed-boost'],
      requiresFast: true,
      requiresFastPlus: true,
    }),
    curated('4-5', 'standard-heavy', 'Standard Heavy (1FBB 2CV 2CA 1DD)', ['FBB', 'CV', 'CV', 'CA', 'CA', 'DD'], {
      preferredRoles: ['shelling', 'carrier', 'carrier', 'shelling', 'shelling', 'aaci'],
    }),
  ],

  // ---------------------------------------------------------------------------
  // WORLD 5
  // ---------------------------------------------------------------------------
  '5-1': [
    curated('5-1', '1fbb-1cvl-2ca-2dd', 'Balanced Carrier (1FBB 1CVL 2CA 2DD)', ['FBB', 'CVL', 'CA', 'CA', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'carrier', 'shelling', 'shelling', 'oasw', 'night-ci'],
    }),
    curated('5-1', '2fbb-2ca-2dd', 'Surface Heavy (2FBB 2CA 2DD)', ['FBB', 'FBB', 'CA', 'CA', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'shelling', 'shelling', 'shelling', 'oasw', 'night-ci'],
    }),
  ],
  '5-2': [
    curated('5-2', 'fast-2cv-1cvl-1fbb-2dd', 'Fast Shortest (1FBB 2CV 1CVL 2DD)', ['FBB', 'CV', 'CV', 'CVL', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'carrier', 'carrier', 'carrier', 'aaci', 'night-ci'],
      requiresFast: true,
      losRequirement: { cn: 2, minLos: 70 },
    }),
    curated('5-2', 'fast-2cv-1fbb-1ca-2dd', 'Fast Cruiser Variant (1FBB 2CV 1CA 2DD)', ['FBB', 'CV', 'CV', 'CA', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'carrier', 'carrier', 'shelling', 'aaci', 'night-ci'],
      requiresFast: true,
      losRequirement: { cn: 2, minLos: 70 },
    }),
  ],
  '5-3': [
    curated('5-3', 'fast-3ca-1cl-2dd', 'Fast Night Cruisers (3CA 1CL 2DD)', ['CA', 'CA', 'CA', 'CL', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'shelling', 'night-ci', 'shelling', 'night-ci', 'night-ci'],
      requiresFast: true,
      losRequirement: { cn: 1, minLos: 14 },
    }),
    curated('5-3', 'fast-1fbb-2ca-1cl-2dd', 'Fast Battleship Night (1FBB 2CA 1CL 2DD)', ['FBB', 'CA', 'CA', 'CL', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'shelling', 'night-ci', 'shelling', 'night-ci', 'night-ci'],
      requiresFast: true,
      losRequirement: { cn: 1, minLos: 14 },
    }),
  ],
  '5-4': [
    curated('5-4', 'fast-south-1fbb-2ca-3dd', 'Fast Middle/South (1FBB 2CA 3DD)', ['FBB', 'CA', 'CA', 'DD', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'shelling', 'shelling', 'night-ci', 'night-ci', 'night-ci'],
      requiresFast: true,
      losRequirement: { cn: 2, minLos: 45 },
    }),
    curated('5-4', 'fast-north-2fbb-1cav-1cl-2dd', 'Fast North Surface (2FBB 1CAV 1CL 2DD)', ['FBB', 'FBB', 'CAV', 'CL', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'shelling', 'shelling', 'shelling', 'night-ci', 'night-ci'],
      requiresFast: true,
      losRequirement: { cn: 2, minLos: 60 },
    }),
  ],
  '5-5': [
    curated('5-5', 'central-fast', 'Central Fast (1FBB 2CV 1CL 2DD)', ['FBB', 'CV', 'CV', 'CL', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'carrier', 'carrier', 'oasw', 'oasw', 'night-ci'],
      requiresFast: true,
      losRequirement: { cn: 2, minLos: 66 },
    }),
    curated('5-5', 'south-surface', 'South Surface (1FBB 1CAV 1CL 3DD)', ['FBB', 'CAV', 'CL', 'DD', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'shelling', 'oasw', 'oasw', 'night-ci', 'night-ci'],
      losRequirement: { cn: 2, minLos: 66 },
    }),
    curated('5-5', 'north-heavy', 'North Heavy (2BB 2CV 1CL 1DD)', ['BB', 'BB', 'CV', 'CV', 'CL', 'DD'], {
      preferredRoles: ['shelling', 'shelling', 'carrier', 'carrier', 'oasw', 'night-ci'],
      losRequirement: { cn: 2, minLos: 66 },
    }),
  ],

  // ---------------------------------------------------------------------------
  // WORLD 6
  // ---------------------------------------------------------------------------
  '6-1': [
    curated('6-1', 'as-3ss-cl-dd', 'Taigei Submarine Route (1AS 3SS 1CL 1DD)', ['AS', 'SS', 'SS', 'SS', 'CL', 'DD'], {
      preferredRoles: ['transport', 'torpedo', 'torpedo', 'torpedo', 'shelling', 'aaci'],
      losRequirement: { cn: 4, minLos: 36 },
    }),
    curated('6-1', 'cv-cl-clt-3ss', 'Carrier Submarine Route (1CV 1CL 1CLT 3SS)', ['CV', 'CL', 'CLT', 'SS', 'SS', 'SS'], {
      preferredRoles: ['carrier', 'shelling', 'torpedo', 'torpedo', 'torpedo', 'torpedo'],
      losRequirement: { cn: 4, minLos: 36 },
    }),
  ],
  '6-2': [
    curated('6-2', '1bb-1cv-1ca-1cl-2dd', '3-Battle MS Route (1BB 1CV 1CA 1CL 2DD)', ['BB', 'CV', 'CA', 'CL', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'carrier', 'shelling', 'shelling', 'aaci', 'night-ci'],
      losRequirement: { cn: 3, minLos: 32 },
    }),
    curated('6-2', '2bb-1ca-1cl-2dd', '3-Battle Surface Heavy (2BB 1CA 1CL 2DD)', ['BB', 'BB', 'CA', 'CL', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'shelling', 'shelling', 'shelling', 'aaci', 'night-ci'],
      losRequirement: { cn: 3, minLos: 32 },
    }),
  ],
  '6-3': [
    curated('6-3', '1av-1cl-4dd', 'Shortest Skips F (1AV 1CL 4DD)', ['AV', 'CL', 'DD', 'DD', 'DD', 'DD'], {
      preferredRoles: ['transport', 'shelling', 'shelling', 'night-ci', 'night-ci', 'night-ci'],
      losRequirement: { cn: 3, minLos: 38 },
    }),
    curated('6-3', '1av-2cl-3dd', 'Double CL Support (1AV 2CL 3DD)', ['AV', 'CL', 'CL', 'DD', 'DD', 'DD'], {
      preferredRoles: ['transport', 'shelling', 'shelling', 'night-ci', 'night-ci', 'night-ci'],
      losRequirement: { cn: 3, minLos: 38 },
    }),
    curated('6-3', '2av-1cl-3dd', 'Double AV Support (2AV 1CL 3DD)', ['AV', 'AV', 'CL', 'DD', 'DD', 'DD'], {
      preferredRoles: ['transport', 'transport', 'shelling', 'night-ci', 'night-ci', 'night-ci'],
      losRequirement: { cn: 3, minLos: 38 },
    }),
  ],
  '6-4': [
    curated('6-4', 'left-1bb-1cav-1cl-3dd', 'Left Start Anti-Installation (1BB 1CAV 1CL 3DD)', ['BB', 'CAV', 'CL', 'DD', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'shelling', 'shelling', 'aaci', 'transport', 'night-ci'],
    }),
    curated('6-4', 'left-1av-1ca-1cl-3dd', 'Left Start Light (1AV 1CA 1CL 3DD)', ['AV', 'CA', 'CL', 'DD', 'DD', 'DD'], {
      preferredRoles: ['transport', 'shelling', 'shelling', 'aaci', 'transport', 'night-ci'],
    }),
  ],
  '6-5': [
    curated('6-5', 'north-heavy', 'North Heavy (1BB 2CV 1CA 1CL 1DD)', ['BB', 'CV', 'CV', 'CA', 'CL', 'DD'], {
      preferredRoles: ['shelling', 'carrier', 'carrier', 'aaci', 'shelling', 'aaci'],
    }),
    curated('6-5', 'south-clt', 'South Night-Clear (1BB 1CAV 1CLT 1CL 2DD)', ['BB', 'CAV', 'CLT', 'CL', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'shelling', 'torpedo', 'shelling', 'aaci', 'night-ci'],
    }),
    curated('6-5', 'south-light', 'South Light (1FBB 1CA 1CL 3DD)', ['FBB', 'CA', 'CL', 'DD', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'shelling', 'shelling', 'aaci', 'night-ci', 'night-ci'],
    }),
  ],

  // ---------------------------------------------------------------------------
  // WORLD 7
  // ---------------------------------------------------------------------------
  '7-1': [
    curated('7-1', '1cl-4dd', '5-Ship OASW Shortest (1CL 4DD)', ['CL', 'DD', 'DD', 'DD', 'DD'], {
      preferredRoles: ['oasw', 'oasw', 'oasw', 'oasw', 'shelling'],
    }),
    curated('7-1', '1cl-3dd-1de', '5-Ship OASW with DE (1CL 3DD 1DE)', ['CL', 'DD', 'DD', 'DD', 'DE'], {
      preferredRoles: ['oasw', 'oasw', 'oasw', 'shelling', 'oasw'],
    }),
  ],
  '7-2': [
    curated('7-2', 'p1-1cvl-1cl-3dd', 'Phase 1 ASW (1CVL 1CL 3DD)', ['CVL', 'CL', 'DD', 'DD', 'DD'], {
      preferredRoles: ['oasw', 'oasw', 'oasw', 'oasw', 'shelling'],
      phase: 1,
    }),
    curated('7-2', 'p1-1cvl-4dd', 'Phase 1 ASW Light (1CVL 4DD)', ['CVL', 'DD', 'DD', 'DD', 'DD'], {
      preferredRoles: ['oasw', 'oasw', 'oasw', 'oasw', 'shelling'],
      phase: 1,
    }),
    curated('7-2', 'p2-fast-1fbb-2cvl-1cl-2dd', 'Phase 2 Fast Shortest (1FBB 2CVL 1CL 2DD)', ['FBB', 'CVL', 'CVL', 'CL', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'carrier', 'carrier', 'oasw', 'oasw', 'night-ci'],
      requiresFast: true,
      losRequirement: { cn: 4, minLos: 69 },
      phase: 2,
    }),
    curated('7-2', 'p2-fast-1fbb-1cv-1cvl-1cl-2dd', 'Phase 2 Fast Heavy (1FBB 1CV 1CVL 1CL 2DD)', ['FBB', 'CV', 'CVL', 'CL', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'carrier', 'carrier', 'oasw', 'oasw', 'night-ci'],
      requiresFast: true,
      losRequirement: { cn: 4, minLos: 69 },
      phase: 2,
    }),
  ],
  '7-3': [
    curated('7-3', 'p1-fast-1ca-1cl-3dd', 'Phase 1 Fast (1CA 1CL 3DD)', ['CA', 'CL', 'DD', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'shelling', 'shelling', 'night-ci', 'night-ci'],
      requiresFast: true,
      phase: 1,
    }),
    curated('7-3', 'p2-fast-1ca-1cl-4dd', 'Phase 2 Fast Light (1CA 1CL 4DD)', ['CA', 'CL', 'DD', 'DD', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'shelling', 'shelling', 'night-ci', 'night-ci', 'night-ci'],
      requiresFast: true,
      phase: 2,
    }),
    curated('7-3', 'p2-fast-1fbb-1ca-1cl-3dd', 'Phase 2 Fast Heavy (1FBB 1CA 1CL 3DD)', ['FBB', 'CA', 'CL', 'DD', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'shelling', 'shelling', 'night-ci', 'night-ci', 'night-ci'],
      requiresFast: true,
      phase: 2,
    }),
  ],
  '7-4': [
    curated('7-4', '1bbv-1cvl-1cl-3dd', 'Balanced OASW Air (1BBV 1CVL 1CL 3DD)', ['BBV', 'CVL', 'CL', 'DD', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'carrier', 'oasw', 'oasw', 'aaci', 'night-ci'],
      losRequirement: { cn: 4, minLos: 37 },
    }),
    curated('7-4', '1cvl-1cl-3dd-1de', 'Light OASW Air (1CVL 1CL 3DD 1DE)', ['CVL', 'CL', 'DD', 'DD', 'DD', 'DE'], {
      preferredRoles: ['carrier', 'oasw', 'oasw', 'aaci', 'night-ci', 'oasw'],
      losRequirement: { cn: 4, minLos: 37 },
    }),
  ],
  '7-5': [
    curated('7-5', 'p1-1cvl-1ca-1cl-3dd', 'Phase 1 Balanced (1CVL 1CA 1CL 3DD)', ['CVL', 'CA', 'CL', 'DD', 'DD', 'DD'], {
      preferredRoles: ['carrier', 'shelling', 'oasw', 'oasw', 'night-ci', 'night-ci'],
      phase: 1,
    }),
    curated('7-5', 'p2-1cav-1cvl-1cl-3dd', 'Phase 2 Anti-Installation (1CAV 1CVL 1CL 3DD)', ['CAV', 'CVL', 'CL', 'DD', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'carrier', 'shelling', 'transport', 'oasw', 'night-ci'],
      phase: 2,
    }),
    curated('7-5', 'p3-1fbb-1cvl-1cav-1cl-2dd', 'Phase 3 Boss Strike (1FBB 1CVL 1CAV 1CL 2DD)', ['FBB', 'CVL', 'CAV', 'CL', 'DD', 'DD'], {
      preferredRoles: ['shelling', 'carrier', 'shelling', 'oasw', 'oasw', 'night-ci'],
      losRequirement: { cn: 2, minLos: 40 },
      phase: 3,
    }),
  ],
};

// ---------------------------------------------------------------------------
// Dynamic Archetype Exploration
// ---------------------------------------------------------------------------

const SHIP_TYPE_PRIORITY: readonly string[] = [
  'FBB',
  'BB',
  'BBV',
  'CV',
  'CVB',
  'CVL',
  'CA',
  'CAV',
  'CLT',
  'CL',
  'DD',
  'DE',
  'AV',
  'AS',
  'SS',
  'SSV',
  'LHA',
  'AO',
  'CT',
  'AR',
];

const SHIP_TYPE_PER_FLEET_CAP: Readonly<Record<string, number>> = {
  FBB: 3,
  BB: 3,
  BBV: 2,
  CV: 3,
  CVB: 2,
  CVL: 3,
  CA: 3,
  CAV: 3,
  CLT: 2,
  CL: 2,
  DD: 6,
  DE: 4,
  AV: 2,
  AS: 1,
  SS: 6,
  SSV: 6,
  LHA: 1,
  AO: 1,
  CT: 1,
  AR: 1,
};

const SHIP_TYPE_COMBAT_WEIGHT: Readonly<Record<string, number>> = {
  BB: 14,
  FBB: 13,
  BBV: 12,
  CVB: 14,
  CV: 13,
  CVL: 10,
  CA: 9,
  CAV: 9,
  CLT: 9,
  CL: 7,
  AV: 6,
  DD: 6,
  SS: 5,
  SSV: 5,
  DE: 4,
  AS: 3,
  LHA: 3,
  AO: 2,
  CT: 3,
  AR: 2,
};

const MAX_DYNAMIC_COMBINATIONS = 500;
const MAX_DYNAMIC_RESULTS = 8;
const MAX_DISTINCT_CLASSES = 4;

function buildRoutingContext(
  shipTypes: readonly string[],
  speed: ShipSpeed,
  options: {
    phase?: number;
    hasSurfaceRadar?: boolean;
  } = {},
): FleetRoutingContext {
  const ships: FleetShipRoutingInfo[] = shipTypes.map((shipType, index) => ({
    masterId: index + 1,
    shipType,
    speed,
    isFlagship: index === 0,
    isFast: speed >= 10,
    hasRadar: Boolean(options.hasSurfaceRadar && index === 0),
    hasSurfaceRadar: Boolean(options.hasSurfaceRadar && index === 0),
  }));

  return {
    ships,
    losByCn: { 1: 100, 2: 100, 3: 100, 4: 100 },
    hqLevel: 120,
    phase: options.phase,
  };
}

function formatCompositionLabel(shipTypes: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const t of shipTypes) {
    counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([type, count]) => `${count}${type}`)
    .join(' ');
}

function canonicalSignature(
  shipTypes: readonly string[],
  requiresFast?: boolean,
  requiresFastPlus?: boolean,
  minSurfaceRadars?: number,
): string {
  const sorted = [...shipTypes].map((t) => t.toUpperCase()).sort().join(',');
  return `${sorted}|f:${requiresFast ? 1 : 0}|fp:${requiresFastPlus ? 1 : 0}|r:${minSurfaceRadars ?? 0}`;
}

function enumerateMultisets(
  availableTypes: ReadonlyArray<{ type: string; cap: number }>,
  targetSize: number,
  budgetRemaining: { count: number },
  results: string[][],
): void {
  const current: string[] = [];

  function dfs(typeIdx: number, remaining: number, distinctUsed: number): void {
    if (budgetRemaining.count <= 0) {
      return;
    }
    if (remaining === 0) {
      results.push([...current]);
      budgetRemaining.count -= 1;
      return;
    }
    if (typeIdx >= availableTypes.length || distinctUsed >= MAX_DISTINCT_CLASSES) {
      return;
    }

    const { type, cap } = availableTypes[typeIdx];
    const maxTake = Math.min(cap, remaining);

    // Explore taking 1..maxTake of this type, then 0 (skipping it).
    for (let take = maxTake; take >= 1; take -= 1) {
      for (let k = 0; k < take; k += 1) {
        current.push(type);
      }
      dfs(typeIdx + 1, remaining - take, distinctUsed + 1);
      for (let k = 0; k < take; k += 1) {
        current.pop();
      }
      if (budgetRemaining.count <= 0) {
        return;
      }
    }

    dfs(typeIdx + 1, remaining, distinctUsed);
  }

  dfs(0, targetSize, 0);
}

interface ScoredDynamicCandidate {
  readonly archetype: FleetArchetype;
  readonly bossReachProbability: number;
  readonly expectedBattles: number;
  readonly combatWeight: number;
}

/**
 * Dynamically explores valid ship-class combinations from the player's owned
 * ship types and filters them through `evaluateMapRoute`, keeping compositions
 * with high `bossReachProbability`.
 */
export function generateDynamicArchetypes(
  mapId: MapId,
  availableShipTypes: ReadonlyMap<string, number>,
  phase?: number,
): FleetArchetype[] {
  const routingDef = getMapRouting(mapId);
  const mapMaxShips = routingDef.maxShips ?? 6;

  // Normalize and sort available ship types deterministically.
  const normalizedCounts = new Map<string, number>();
  let totalShips = 0;
  for (const [rawType, rawCount] of availableShipTypes.entries()) {
    const count = Math.floor(rawCount);
    if (count <= 0) continue;
    const type = rawType.toUpperCase();
    normalizedCounts.set(type, (normalizedCounts.get(type) ?? 0) + count);
    totalShips += count;
  }

  if (totalShips === 0) {
    return [];
  }

  const orderedTypes: Array<{ type: string; cap: number }> = [];
  const added = new Set<string>();

  for (const type of SHIP_TYPE_PRIORITY) {
    const owned = normalizedCounts.get(type) ?? 0;
    if (owned > 0) {
      const cap = Math.min(owned, SHIP_TYPE_PER_FLEET_CAP[type] ?? mapMaxShips);
      orderedTypes.push({ type, cap });
      added.add(type);
    }
  }
  for (const [type, owned] of normalizedCounts.entries()) {
    if (!added.has(type) && owned > 0) {
      orderedTypes.push({ type, cap: Math.min(owned, mapMaxShips) });
    }
  }

  // If the player has very few distinct classes, relax per-class caps to allow filling a fleet.
  const maxUsableWithCaps = orderedTypes.reduce((sum, entry) => sum + entry.cap, 0);
  const maxFleetSize = Math.min(mapMaxShips, totalShips);
  if (maxUsableWithCaps < maxFleetSize) {
    for (const entry of orderedTypes) {
      entry.cap = Math.min(normalizedCounts.get(entry.type) ?? entry.cap, mapMaxShips);
    }
  }

  // Candidate fleet sizes: prioritize full fleet, then 5 and 4 (for 1-2, 1-5, 7-1, 7-2 P1, etc.)
  const targetSizes: number[] = [];
  const candidateSizes = [maxFleetSize, 5, 4];
  for (const size of candidateSizes) {
    if (size >= 1 && size <= maxFleetSize && !targetSizes.includes(size)) {
      targetSizes.push(size);
    }
  }
  if (targetSizes.length === 0) {
    targetSizes.push(maxFleetSize);
  }

  const rawComps: string[][] = [];
  const budget = { count: MAX_DYNAMIC_COMBINATIONS };
  for (const size of targetSizes) {
    enumerateMultisets(orderedTypes, size, budget, rawComps);
  }

  const scored: ScoredDynamicCandidate[] = [];
  const seenKeys = new Set<string>();

  for (const shipTypes of rawComps) {
    const evalSlow = evaluateMapRoute(
      mapId,
      buildRoutingContext(shipTypes, 5, { phase }),
    );
    const evalFast = evaluateMapRoute(
      mapId,
      buildRoutingContext(shipTypes, 10, { phase }),
    );

    let bestEval = evalFast;
    let requiresFast = false;
    let requiresFastPlus = false;
    let minSurfaceRadars: number | undefined;

    if (evalFast.bossReachProbability > evalSlow.bossReachProbability + 0.05) {
      requiresFast = true;
    } else if (evalSlow.bossReachProbability >= evalFast.bossReachProbability) {
      bestEval = evalSlow;
    }

    // If standard Fast didn't guarantee boss, probe Fast + Radar and Fast+ (e.g. 3-2, 4-5).
    if (bestEval.bossReachProbability < 0.99) {
      const evalFastRadar = evaluateMapRoute(
        mapId,
        buildRoutingContext(shipTypes, 10, { phase, hasSurfaceRadar: true }),
      );
      if (evalFastRadar.bossReachProbability > bestEval.bossReachProbability + 0.05) {
        bestEval = evalFastRadar;
        requiresFast = true;
        minSurfaceRadars = 1;
      }

      const evalFastPlus = evaluateMapRoute(
        mapId,
        buildRoutingContext(shipTypes, 15, { phase }),
      );
      if (evalFastPlus.bossReachProbability > bestEval.bossReachProbability + 0.05) {
        bestEval = evalFastPlus;
        requiresFast = true;
        requiresFastPlus = true;
        minSurfaceRadars = undefined;
      }
    }

    // Keep compositions with solid boss reach probability (>= 0.5 covers 1-1's 50% cap).
    if (bestEval.bossReachProbability < 0.5) {
      continue;
    }

    const sig = canonicalSignature(
      shipTypes,
      requiresFast,
      requiresFastPlus,
      minSurfaceRadars,
    );
    if (seenKeys.has(sig)) {
      continue;
    }
    seenKeys.add(sig);

    const bossRoutes = bestEval.routes.filter((r) => r.reachedBoss);
    const totalBossProb = bossRoutes.reduce((sum, r) => sum + r.probability, 0);
    const expectedBattles =
      totalBossProb > 0
        ? bossRoutes.reduce((sum, r) => sum + r.battleCount * r.probability, 0) /
          totalBossProb
        : 99;

    const combatWeight = shipTypes.reduce(
      (sum, type) => sum + (SHIP_TYPE_COMBAT_WEIGHT[type] ?? 5),
      0,
    );

    const compLabel = formatCompositionLabel(shipTypes);
    const suffixParts = [compLabel.toLowerCase().replace(/\s+/g, '-')];
    if (requiresFastPlus) suffixParts.push('fast-plus');
    else if (requiresFast) suffixParts.push('fast');
    if (minSurfaceRadars) suffixParts.push('radar');

    const modifiers: string[] = [];
    if (requiresFastPlus) modifiers.push('Fast+');
    else if (requiresFast) modifiers.push('Fast');
    if (minSurfaceRadars) modifiers.push('Radar');
    const modText = modifiers.length > 0 ? ` [${modifiers.join(', ')}]` : '';

    scored.push({
      archetype: {
        id: `${mapId}-dyn-${suffixParts.join('-')}`,
        mapId,
        label: `Dynamic (${compLabel})${modText}`,
        shipTypes,
        ...(requiresFast ? { requiresFast: true } : {}),
        ...(requiresFastPlus ? { requiresFastPlus: true } : {}),
        ...(minSurfaceRadars !== undefined ? { minSurfaceRadars } : {}),
        ...(phase !== undefined ? { phase } : {}),
        source: 'dynamic',
      },
      bossReachProbability: bestEval.bossReachProbability,
      expectedBattles,
      combatWeight,
    });
  }

  // If high-probability routes exist (>= 0.8), filter out weak sub-0.8 routes.
  const hasHighProb = scored.some((c) => c.bossReachProbability >= 0.8);
  const filtered = hasHighProb
    ? scored.filter((c) => c.bossReachProbability >= 0.8)
    : scored;

  filtered.sort(
    (a, b) =>
      b.bossReachProbability - a.bossReachProbability ||
      a.expectedBattles - b.expectedBattles ||
      b.combatWeight - a.combatWeight ||
      a.archetype.id.localeCompare(b.archetype.id),
  );

  return filtered.slice(0, MAX_DYNAMIC_RESULTS).map((entry) => entry.archetype);
}

/**
 * Hybrid Archetype Generator:
 * 1. Returns curated meta archetypes that are playable with the player's roster.
 * 2. Augments or falls back to dynamically explored route-verified archetypes
 *    when curated archetypes cannot be filled or fewer than 3 curated options apply.
 */
export function generateCandidateArchetypes(
  mapId: MapId,
  arsenal: PlayerArsenal,
  catalog: MasterDataCatalog,
  constraints?: OptimizerConstraints,
): FleetArchetype[] {
  const availableShips = filterAvailableShips(arsenal, catalog, constraints);
  if (availableShips.length === 0) {
    return [];
  }

  const allCurated = CURATED_ARCHETYPES[mapId] ?? [];
  const phaseFilteredCurated =
    constraints?.phase !== undefined
      ? allCurated.filter(
          (a) => a.phase === undefined || a.phase === constraints.phase,
        )
      : allCurated;
  const curatedPool =
    phaseFilteredCurated.length > 0 ? phaseFilteredCurated : allCurated;

  const playableCurated: FleetArchetype[] = [];
  const seenSignatures = new Set<string>();

  for (const archetype of curatedPool) {
    const selection = selectShipsForArchetype(
      archetype,
      availableShips,
      catalog,
      constraints,
    );
    if (selection !== null) {
      playableCurated.push(archetype);
      seenSignatures.add(
        canonicalSignature(
          archetype.shipTypes,
          archetype.requiresFast,
          archetype.requiresFastPlus,
          archetype.minSurfaceRadars,
        ),
      );
    }
  }

  // Trigger dynamic fallback / broadening when curated coverage is limited (< 3).
  if (playableCurated.length >= 3) {
    return playableCurated;
  }

  // Count distinct base-ship root IDs per ship type so duplicate remodels aren't double-counted.
  const rootsByType = new Map<string, Set<number>>();
  for (const entry of availableShips) {
    const type = entry.masterShip.type.toUpperCase();
    const rootId = getBaseShipRootId(entry.masterShip.id, catalog);
    let set = rootsByType.get(type);
    if (!set) {
      set = new Set<number>();
      rootsByType.set(type, set);
    }
    set.add(rootId);
  }

  const availableShipTypes = new Map<string, number>();
  for (const [type, roots] of rootsByType.entries()) {
    availableShipTypes.set(type, roots.size);
  }

  const dynamicCandidates = generateDynamicArchetypes(
    mapId,
    availableShipTypes,
    constraints?.phase,
  );

  const playableDynamic: FleetArchetype[] = [];
  for (const archetype of dynamicCandidates) {
    const sig = canonicalSignature(
      archetype.shipTypes,
      archetype.requiresFast,
      archetype.requiresFastPlus,
      archetype.minSurfaceRadars,
    );
    if (seenSignatures.has(sig)) {
      continue;
    }
    const selection = selectShipsForArchetype(
      archetype,
      availableShips,
      catalog,
      constraints,
    );
    if (selection !== null) {
      seenSignatures.add(sig);
      playableDynamic.push(archetype);
    }
  }

  return [...playableCurated, ...playableDynamic];
}

import type { MasterDataCatalog, MasterShip } from '../../data/masterData';
import type { MapId } from '../../types/domain';
import {
  getBaseShipRootId,
  resolveIncludedShips,
  scoreShipForRole,
} from '../optimizer/shipScorer';
import type {
  ArchetypeShipSelection,
  AvailableShip,
  SelectedShipSlot,
} from '../optimizer/shipScorer';
import type {
  FleetArchetype,
  OptimizerConstraints,
  ShipRole,
} from '../optimizer/types';

export type QuestFrequency = 'monthly' | 'quarterly' | 'yearly';

export type QuestRank = 'S' | 'A' | 'B';

export interface QuestShipTypeRequirement {
  readonly types: readonly string[];
  readonly min: number;
  readonly max?: number;
}

export interface QuestShipGroupRequirement {
  readonly label: string;
  readonly baseShipIds: readonly number[];
  readonly min: number;
}

export interface SortieQuestPreset {
  readonly id: string;
  readonly name: string;
  readonly jpName?: string;
  readonly frequency: QuestFrequency;
  readonly mapIds: readonly MapId[];
  readonly targetRank: QuestRank;
  readonly flagshipTypes?: readonly string[];
  readonly flagshipGroup?: QuestShipGroupRequirement;
  readonly requiredTypes?: readonly QuestShipTypeRequirement[];
  readonly requiredGroups?: readonly QuestShipGroupRequirement[];
  readonly allowedTypes?: readonly string[];
  readonly maxShips?: number;
  readonly minShips?: number;
  readonly notes?: string;
}

export interface QuestValidationResult {
  readonly ok: boolean;
  readonly violations: readonly string[];
}

export interface QuestComplianceSummary {
  readonly presetId: string;
  readonly presetName: string;
  readonly targetRank: QuestRank;
  readonly ok: boolean;
  readonly violations: readonly string[];
}

export const SORTIE_QUEST_PRESETS: readonly SortieQuestPreset[] = [
  {
    id: 'Bm1',
    name: 'Sortie the 5th Fleet',
    jpName: '「第五艦隊」出撃せよ！',
    frequency: 'monthly',
    mapIds: ['2-5'],
    targetRank: 'S',
    requiredGroups: [
      {
        label: 'CruDiv 5 (Myoukou, Nachi, Haguro)',
        baseShipIds: [62, 63, 65],
        min: 3,
      },
    ],
    notes: 'Requires Myoukou, Nachi, and Haguro in the same fleet for a 2-5 boss S-rank.',
  },
  {
    id: 'Bm2',
    name: 'Sortie the Submarine Fleet',
    jpName: '「潜水艦隊」出撃せよ！',
    frequency: 'monthly',
    mapIds: ['6-1'],
    targetRank: 'S',
    requiredTypes: [{ types: ['SS', 'SSV'], min: 3 }],
    notes: 'Requires at least 3 submarines (SS or SSV) for 6-1 boss S-rank (3x).',
  },
  {
    id: 'Bm3',
    name: 'Torpedo Squadron to the Nansei Islands',
    jpName: '「水雷戦隊」南西へ！',
    frequency: 'monthly',
    mapIds: ['1-4'],
    targetRank: 'S',
    flagshipTypes: ['CL'],
    allowedTypes: ['CL', 'DD'],
    requiredTypes: [
      { types: ['CL'], min: 1, max: 3 },
      { types: ['DD'], min: 1 },
    ],
    minShips: 4,
    maxShips: 6,
    notes: 'CL flagship with only CL (1-3) and DD (1+); 4 to 6 ships.',
  },
  {
    id: 'Bm4',
    name: 'Surface Strike Force to the South',
    jpName: '「水上打撃部隊」南方へ！',
    frequency: 'monthly',
    mapIds: ['5-1'],
    targetRank: 'S',
    requiredTypes: [
      { types: ['BB', 'BBV'], min: 3, max: 3 },
      { types: ['CL'], min: 1 },
    ],
    notes: 'Requires exactly 3 slow battleships (BB/BBV, FBB excluded) and at least 1 CL.',
  },
  {
    id: 'Bm6',
    name: 'Carrier Task Force to the West',
    jpName: '「空母機動部隊」西へ！',
    frequency: 'monthly',
    mapIds: ['4-2'],
    targetRank: 'S',
    requiredTypes: [
      { types: ['CV', 'CVB', 'CVL'], min: 2 },
      { types: ['DD'], min: 2 },
    ],
    notes: 'Requires at least 2 carriers (CV/CVB/CVL) and at least 2 DDs.',
  },
  {
    id: 'Bm7',
    name: 'Surface Counterattack Fleet',
    jpName: '「水上反撃部隊」突入せよ！',
    frequency: 'monthly',
    mapIds: ['2-5'],
    targetRank: 'S',
    flagshipTypes: ['DD'],
    allowedTypes: ['DD', 'CA', 'CL'],
    requiredTypes: [
      { types: ['DD'], min: 4, max: 4 },
      { types: ['CA'], min: 1, max: 1 },
      { types: ['CL'], min: 1, max: 1 },
    ],
    minShips: 6,
    maxShips: 6,
    notes: 'DD flagship, exact composition 4DD 1CA 1CL (CAV not allowed).',
  },
  {
    id: 'Bq1',
    name: 'Okinoshima Sea Interception',
    jpName: '沖ノ島海域迎撃戦',
    frequency: 'quarterly',
    mapIds: ['2-4'],
    targetRank: 'S',
    minShips: 1,
    maxShips: 6,
    notes: 'Any fleet; defeat 2-4 boss with S-rank (2x).',
  },
  {
    id: 'Bq2',
    name: 'Operation Z — First Half',
    jpName: '戦果拡張任務！「Z作戦」前段作戦',
    frequency: 'quarterly',
    mapIds: ['2-4', '6-1', '6-3', '6-4'],
    targetRank: 'A',
    notes: 'Any fleet across 2-4, 6-1, 6-3 (A-rank+), and 6-4 (6-4 requires S-rank).',
  },
  {
    id: 'Bq4',
    name: 'Frontline Aerial Reconnaissance',
    jpName: '前線航空偵察を実施せよ！',
    frequency: 'quarterly',
    mapIds: ['6-3'],
    targetRank: 'A',
    requiredTypes: [
      { types: ['AV'], min: 1 },
      { types: ['CL'], min: 2 },
    ],
    notes: 'Requires at least 1 AV and 2 CLs for 6-3 boss A-rank+ (2x).',
  },
  {
    id: 'Bq5',
    name: 'Northern Sea Security Patrol',
    jpName: '北方海域警備を実施せよ！',
    frequency: 'quarterly',
    mapIds: ['3-1', '3-2', '3-3'],
    targetRank: 'A',
    requiredTypes: [{ types: ['CL'], min: 1 }],
    notes: 'Requires at least 1 CL in the fleet across 3-1, 3-2, and 3-3.',
  },
  {
    id: 'Bq6',
    name: 'Operation Z — Second Half',
    jpName: '戦果拡張任務！「Z作戦」後段作戦',
    frequency: 'quarterly',
    mapIds: ['5-5', '6-2', '6-5', '7-2'],
    targetRank: 'S',
    notes: 'Any fleet across 5-5, 6-2, 6-5, and 7-2 Phase 2 boss.',
  },
  {
    id: 'Bq11',
    name: 'Thorough Anchorage Waters Security',
    jpName: '鎮守府海域警備を厳とせよ！',
    frequency: 'quarterly',
    mapIds: ['1-5', '7-1', '7-2'],
    targetRank: 'S',
    notes: 'ASW patrol across 1-5, 7-1, and 7-2.',
  },
  {
    id: 'By1',
    name: 'Elite DesDiv 19, In the Spotlight!',
    jpName: '精強「第十九駆逐隊」演習から出撃！',
    frequency: 'yearly',
    mapIds: ['2-5', '3-4', '4-5', '5-3'],
    targetRank: 'S',
    requiredGroups: [
      {
        label: 'DesDiv 19 (Ayanami, Shikinami)',
        baseShipIds: [13, 14],
        min: 2,
      },
    ],
    notes: 'Requires both Ayanami and Shikinami across 2-5, 3-4, 4-5, and 5-3.',
  },
  {
    id: 'By2',
    name: 'Coastal Defense Ships, Protecting the Sea',
    jpName: '海防艦、海を護る！',
    frequency: 'yearly',
    mapIds: ['1-1', '1-2', '1-3', '1-5', '1-6'],
    targetRank: 'S',
    requiredTypes: [{ types: ['DE'], min: 3 }],
    maxShips: 5,
    notes: 'Requires at least 3 DEs with at most 5 ships total.',
  },
  {
    id: 'By3',
    name: 'Heavy Cruiser Division, to the West!',
    jpName: '「重巡戦隊」西へ！',
    frequency: 'yearly',
    mapIds: ['4-1', '4-2', '4-3', '4-4'],
    targetRank: 'A',
    requiredTypes: [
      { types: ['CA'], min: 3 },
      { types: ['DD'], min: 1 },
    ],
    notes: 'Requires at least 3 CAs (CAV excluded) and 1 DD across 4-1 through 4-4.',
  },
];

const KNOWN_BASE_SHIP_TYPES: Readonly<Record<number, string>> = {
  13: 'DD',
  14: 'DD',
  62: 'CA',
  63: 'CA',
  65: 'CA',
};

const SLOW_ONLY_SHIP_TYPES = new Set<string>([
  'BB',
  'BBV',
  'DE',
  'SS',
  'SSV',
  'AS',
  'AR',
  'LHA',
  'AO',
]);

const RESERVES_PER_GROUP = 3;

interface MapRoutingHint {
  readonly requiresFast?: boolean;
  readonly requiresFastPlus?: boolean;
  readonly minSurfaceRadars?: number;
  readonly losRequirement?: { readonly cn: 1 | 2 | 3 | 4; readonly minLos: number };
  readonly phase?: number;
}

const MAP_ROUTING_HINTS: Partial<Record<MapId, MapRoutingHint>> = {
  '2-5': { requiresFast: true, losRequirement: { cn: 1, minLos: 34 } },
  '3-2': { requiresFast: true, minSurfaceRadars: 1 },
  '3-5': { losRequirement: { cn: 4, minLos: 28 } },
  '4-5': { losRequirement: { cn: 2, minLos: 70 } },
  '5-2': { requiresFast: true, losRequirement: { cn: 2, minLos: 70 } },
  '5-3': { requiresFast: true },
  '5-4': { requiresFast: true, losRequirement: { cn: 2, minLos: 45 } },
  '5-5': { losRequirement: { cn: 2, minLos: 66 } },
  '6-1': { losRequirement: { cn: 4, minLos: 36 } },
  '6-2': { losRequirement: { cn: 3, minLos: 50 } },
  '6-3': { losRequirement: { cn: 3, minLos: 38 } },
  '6-5': { losRequirement: { cn: 3, minLos: 50 } },
  '7-4': { losRequirement: { cn: 4, minLos: 37 } },
  '7-5': { losRequirement: { cn: 4, minLos: 63 }, phase: 3 },
};

function matchesShipTypeAliased(actualType: string, requestedType: string): boolean {
  const actual = actualType.toUpperCase();
  const requested = requestedType.toUpperCase();
  if (actual === requested) {
    return true;
  }
  if (requested === 'CV' && actual === 'CVB') {
    return true;
  }
  if (requested === 'SS' && actual === 'SSV') {
    return true;
  }
  return false;
}

function getDefaultRoleForType(
  shipType: string,
  requiresFastPlus?: boolean,
): ShipRole {
  if (requiresFastPlus) {
    return 'speed-boost';
  }
  switch (shipType.toUpperCase()) {
    case 'CV':
    case 'CVB':
    case 'CVL':
      return 'carrier';
    case 'DE':
      return 'oasw';
    case 'CLT':
    case 'SS':
    case 'SSV':
      return 'torpedo';
    case 'AV':
    case 'LHA':
    case 'AO':
    case 'AS':
      return 'transport';
    case 'DD':
      return 'night-ci';
    default:
      return 'shelling';
  }
}

function inferGroupShipTypes(
  group: QuestShipGroupRequirement,
  catalog?: MasterDataCatalog,
): string[] {
  const seen = new Set<string>();
  const types: string[] = [];

  for (const baseId of group.baseShipIds) {
    const typeFromCatalog = catalog?.shipsById.get(baseId)?.type;
    const rawType = typeFromCatalog ?? KNOWN_BASE_SHIP_TYPES[baseId];
    if (rawType) {
      const upper = rawType.toUpperCase();
      if (!seen.has(upper)) {
        seen.add(upper);
        types.push(upper);
      }
    }
  }

  return types;
}

function hasSlowOnlyShipType(shipTypes: readonly string[]): boolean {
  return shipTypes.some((t) => SLOW_ONLY_SHIP_TYPES.has(t.toUpperCase()));
}

function canonicalQuestArchetypeSignature(archetype: FleetArchetype): string {
  const upper = archetype.shipTypes.map((t) => t.toUpperCase());
  const flagship = upper[0] ?? '';
  const rest = upper.slice(1).sort().join(',');
  return [
    `fs:${flagship}`,
    `rest:${rest}`,
    `f:${archetype.requiresFast ? 1 : 0}`,
    `fp:${archetype.requiresFastPlus ? 1 : 0}`,
    `r:${archetype.minSurfaceRadars ?? 0}`,
    `p:${archetype.phase ?? 0}`,
  ].join('|');
}

function isShipTypesCompliantWithPreset(
  shipTypes: readonly string[],
  preset: SortieQuestPreset,
  catalog?: MasterDataCatalog,
): boolean {
  const upper = shipTypes.map((t) => t.toUpperCase());
  if (upper.length === 0) {
    return false;
  }
  if (preset.minShips !== undefined && upper.length < preset.minShips) {
    return false;
  }
  if (preset.maxShips !== undefined && upper.length > preset.maxShips) {
    return false;
  }

  if (preset.allowedTypes !== undefined) {
    const allowedSet = new Set(preset.allowedTypes.map((t) => t.toUpperCase()));
    for (const t of upper) {
      if (!allowedSet.has(t)) {
        return false;
      }
    }
  }

  if (preset.flagshipTypes !== undefined && preset.flagshipTypes.length > 0) {
    const flagSet = new Set(preset.flagshipTypes.map((t) => t.toUpperCase()));
    if (!flagSet.has(upper[0])) {
      return false;
    }
  }

  if (preset.flagshipGroup !== undefined) {
    const fgTypes = inferGroupShipTypes(preset.flagshipGroup, catalog);
    if (fgTypes.length > 0 && !fgTypes.includes(upper[0])) {
      return false;
    }
  }

  for (const req of preset.requiredTypes ?? []) {
    const reqSet = new Set(req.types.map((t) => t.toUpperCase()));
    const count = upper.filter((t) => reqSet.has(t)).length;
    if (count < req.min) {
      return false;
    }
    if (req.max !== undefined && count > req.max) {
      return false;
    }
  }

  for (const group of preset.requiredGroups ?? []) {
    const groupTypes = inferGroupShipTypes(group, catalog);
    if (groupTypes.length > 0) {
      const groupSet = new Set(groupTypes);
      const count = upper.filter((t) => groupSet.has(t)).length;
      if (count < group.min) {
        return false;
      }
    }
  }

  return true;
}

function buildSynthesizedArchetype(
  mapId: MapId,
  presetId: string,
  slug: string,
  label: string,
  shipTypes: readonly string[],
  options: {
    readonly preferredRoles?: readonly ShipRole[];
    readonly requiresFast?: boolean;
    readonly requiresFastPlus?: boolean;
    readonly minSurfaceRadars?: number;
    readonly losRequirement?: { readonly cn: 1 | 2 | 3 | 4; readonly minLos: number };
    readonly phase?: number;
  } = {},
): FleetArchetype {
  const hint = MAP_ROUTING_HINTS[mapId];
  const slowPresent = hasSlowOnlyShipType(shipTypes);

  const requiresFastPlus = slowPresent
    ? undefined
    : options.requiresFastPlus ?? hint?.requiresFastPlus;
  const requiresFast = slowPresent
    ? undefined
    : options.requiresFast ?? (requiresFastPlus ? true : hint?.requiresFast);
  const minSurfaceRadars = options.minSurfaceRadars ?? hint?.minSurfaceRadars;
  const losRequirement = options.losRequirement ?? hint?.losRequirement;
  const phase = options.phase ?? hint?.phase;

  const preferredRoles =
    options.preferredRoles ??
    shipTypes.map((t) => getDefaultRoleForType(t, Boolean(requiresFastPlus)));

  return {
    id: `${mapId}-quest-${presetId}-${slug}`,
    mapId,
    label,
    shipTypes: shipTypes.map((t) => t.toUpperCase()),
    preferredRoles,
    ...(requiresFast ? { requiresFast: true } : {}),
    ...(requiresFastPlus ? { requiresFastPlus: true } : {}),
    ...(minSurfaceRadars !== undefined ? { minSurfaceRadars } : {}),
    ...(losRequirement ? { losRequirement } : {}),
    ...(phase !== undefined ? { phase } : {}),
    source: 'dynamic',
  };
}

function synthesizeQuestArchetypes(
  preset: SortieQuestPreset,
  mapId: MapId,
  catalog?: MasterDataCatalog,
): FleetArchetype[] {
  const synth: FleetArchetype[] = [];

  switch (preset.id) {
    case 'Bm1':
      synth.push(
        buildSynthesizedArchetype(
          '2-5',
          'Bm1',
          '3ca-1cl-2dd',
          'CruDiv 5 (3CA 1CL 2DD)',
          ['CA', 'CA', 'CA', 'CL', 'DD', 'DD'],
          {
            preferredRoles: ['shelling', 'shelling', 'shelling', 'shelling', 'night-ci', 'night-ci'],
            requiresFast: true,
            losRequirement: { cn: 1, minLos: 41 },
          },
        ),
        buildSynthesizedArchetype(
          '2-5',
          'Bm1',
          '3ca-1cvl-2dd',
          'CruDiv 5 Carrier (3CA 1CVL 2DD)',
          ['CA', 'CA', 'CA', 'CVL', 'DD', 'DD'],
          {
            preferredRoles: ['shelling', 'shelling', 'shelling', 'carrier', 'night-ci', 'night-ci'],
            requiresFast: true,
            losRequirement: { cn: 1, minLos: 41 },
          },
        ),
      );
      break;

    case 'Bm2':
      synth.push(
        buildSynthesizedArchetype(
          '6-1',
          'Bm2',
          '1as-3ss-1cl-1dd',
          'Taigei Submarine Fleet (1AS 3SS 1CL 1DD)',
          ['AS', 'SS', 'SS', 'SS', 'CL', 'DD'],
          {
            preferredRoles: ['transport', 'torpedo', 'torpedo', 'torpedo', 'shelling', 'aaci'],
            losRequirement: { cn: 4, minLos: 36 },
          },
        ),
        buildSynthesizedArchetype(
          '6-1',
          'Bm2',
          '6ss',
          'Full Submarine Fleet (6SS)',
          ['SS', 'SS', 'SS', 'SS', 'SS', 'SS'],
          {
            preferredRoles: ['torpedo', 'torpedo', 'torpedo', 'torpedo', 'torpedo', 'torpedo'],
            losRequirement: { cn: 4, minLos: 36 },
          },
        ),
      );
      break;

    case 'Bm3':
      synth.push(
        buildSynthesizedArchetype(
          '1-4',
          'Bm3',
          '1cl-5dd',
          'Torpedo Squadron (1CL 5DD)',
          ['CL', 'DD', 'DD', 'DD', 'DD', 'DD'],
          {
            preferredRoles: ['shelling', 'aaci', 'shelling', 'night-ci', 'night-ci', 'night-ci'],
          },
        ),
        buildSynthesizedArchetype(
          '1-4',
          'Bm3',
          '2cl-4dd',
          'Escort Torpedo Squadron (2CL 4DD)',
          ['CL', 'CL', 'DD', 'DD', 'DD', 'DD'],
          {
            preferredRoles: ['shelling', 'shelling', 'aaci', 'night-ci', 'night-ci', 'night-ci'],
          },
        ),
      );
      break;

    case 'Bm4':
      synth.push(
        buildSynthesizedArchetype(
          '5-1',
          'Bm4',
          '3bb-1cl-2dd',
          'Slow Battleship Strike (3BB 1CL 2DD)',
          ['BB', 'BB', 'BB', 'CL', 'DD', 'DD'],
          {
            preferredRoles: ['shelling', 'shelling', 'shelling', 'shelling', 'oasw', 'night-ci'],
          },
        ),
        buildSynthesizedArchetype(
          '5-1',
          'Bm4',
          '2bb-1bbv-1cl-2dd',
          'Mixed Slow BB Strike (2BB 1BBV 1CL 2DD)',
          ['BB', 'BB', 'BBV', 'CL', 'DD', 'DD'],
          {
            preferredRoles: ['shelling', 'shelling', 'shelling', 'shelling', 'oasw', 'night-ci'],
          },
        ),
        buildSynthesizedArchetype(
          '5-1',
          'Bm4',
          '3bbv-1cl-2dd',
          'Aviation Battleship Strike (3BBV 1CL 2DD)',
          ['BBV', 'BBV', 'BBV', 'CL', 'DD', 'DD'],
          {
            preferredRoles: ['shelling', 'shelling', 'shelling', 'shelling', 'oasw', 'night-ci'],
          },
        ),
      );
      break;

    case 'Bm6':
      synth.push(
        buildSynthesizedArchetype(
          '4-2',
          'Bm6',
          '1cv-1cvl-1cl-3dd',
          'Carrier Task Force (1CV 1CVL 1CL 3DD)',
          ['CV', 'CVL', 'CL', 'DD', 'DD', 'DD'],
          {
            preferredRoles: ['carrier', 'carrier', 'shelling', 'shelling', 'night-ci', 'night-ci'],
          },
        ),
        buildSynthesizedArchetype(
          '4-2',
          'Bm6',
          '2cvl-1ca-3dd',
          'Light Carrier Cruiser Force (2CVL 1CA 3DD)',
          ['CVL', 'CVL', 'CA', 'DD', 'DD', 'DD'],
          {
            preferredRoles: ['carrier', 'carrier', 'shelling', 'shelling', 'night-ci', 'night-ci'],
          },
        ),
      );
      break;

    case 'Bm7':
      synth.push(
        buildSynthesizedArchetype(
          '2-5',
          'Bm7',
          'dd-ca-cl-3dd',
          'Surface Counterattack (1DD Flag + 1CA 1CL 3DD)',
          ['DD', 'CA', 'CL', 'DD', 'DD', 'DD'],
          {
            preferredRoles: ['shelling', 'shelling', 'shelling', 'night-ci', 'night-ci', 'night-ci'],
            requiresFast: true,
            losRequirement: { cn: 1, minLos: 34 },
          },
        ),
        buildSynthesizedArchetype(
          '2-5',
          'Bm7',
          'dd-cl-ca-3dd',
          'Surface Counterattack Alt (1DD Flag + 1CL 1CA 3DD)',
          ['DD', 'CL', 'CA', 'DD', 'DD', 'DD'],
          {
            preferredRoles: ['aaci', 'shelling', 'shelling', 'night-ci', 'night-ci', 'night-ci'],
            requiresFast: true,
            losRequirement: { cn: 1, minLos: 34 },
          },
        ),
      );
      break;

    case 'Bq1':
      synth.push(
        buildSynthesizedArchetype(
          '2-4',
          'Bq1',
          '1fbb-1cv-1ca-1cl-2dd',
          'Okinoshima Heavy (1FBB 1CV 1CA 1CL 2DD)',
          ['FBB', 'CV', 'CA', 'CL', 'DD', 'DD'],
          {
            preferredRoles: ['shelling', 'carrier', 'shelling', 'shelling', 'night-ci', 'night-ci'],
          },
        ),
        buildSynthesizedArchetype(
          '2-4',
          'Bq1',
          '1cvl-1ca-1cl-3dd',
          'Okinoshima Cruiser Escort (1CVL 1CA 1CL 3DD)',
          ['CVL', 'CA', 'CL', 'DD', 'DD', 'DD'],
          {
            preferredRoles: ['carrier', 'shelling', 'shelling', 'aaci', 'night-ci', 'night-ci'],
          },
        ),
      );
      break;

    case 'Bq2':
      if (mapId === '2-4') {
        synth.push(
          buildSynthesizedArchetype(
            '2-4',
            'Bq2',
            '1fbb-1cv-1ca-1cl-2dd',
            'Operation Z 2-4 Heavy (1FBB 1CV 1CA 1CL 2DD)',
            ['FBB', 'CV', 'CA', 'CL', 'DD', 'DD'],
          ),
          buildSynthesizedArchetype(
            '2-4',
            'Bq2',
            '1cvl-1ca-1cl-3dd',
            'Operation Z 2-4 Light (1CVL 1CA 1CL 3DD)',
            ['CVL', 'CA', 'CL', 'DD', 'DD', 'DD'],
          ),
        );
      } else if (mapId === '6-1') {
        synth.push(
          buildSynthesizedArchetype(
            '6-1',
            'Bq2',
            '6ss',
            'Operation Z 6-1 Submarines (6SS)',
            ['SS', 'SS', 'SS', 'SS', 'SS', 'SS'],
            { losRequirement: { cn: 4, minLos: 36 } },
          ),
          buildSynthesizedArchetype(
            '6-1',
            'Bq2',
            '1cvl-1cl-1clt-3ss',
            'Operation Z 6-1 Hybrid (1CVL 1CL 1CLT 3SS)',
            ['CVL', 'CL', 'CLT', 'SS', 'SS', 'SS'],
            { losRequirement: { cn: 4, minLos: 36 } },
          ),
        );
      } else if (mapId === '6-3') {
        synth.push(
          buildSynthesizedArchetype(
            '6-3',
            'Bq2',
            '2av-2cl-2dd',
            'Operation Z 6-3 Recon (2AV 2CL 2DD)',
            ['AV', 'AV', 'CL', 'CL', 'DD', 'DD'],
            { losRequirement: { cn: 3, minLos: 38 } },
          ),
          buildSynthesizedArchetype(
            '6-3',
            'Bq2',
            '1av-1cl-3dd',
            'Operation Z 6-3 5-Ship (1AV 1CL 3DD)',
            ['AV', 'CL', 'DD', 'DD', 'DD'],
            { losRequirement: { cn: 3, minLos: 38 } },
          ),
        );
      } else if (mapId === '6-4') {
        synth.push(
          buildSynthesizedArchetype(
            '6-4',
            'Bq2',
            'cl-1fbb-1cav-3dd',
            'Operation Z 6-4 Fast CL Flag (1CL 1FBB 1CAV 3DD)',
            ['CL', 'FBB', 'CAV', 'DD', 'DD', 'DD'],
            {
              preferredRoles: ['shelling', 'shelling', 'shelling', 'aaci', 'transport', 'night-ci'],
              requiresFast: true,
            },
          ),
          buildSynthesizedArchetype(
            '6-4',
            'Bq2',
            'cl-1fbb-1av-3dd',
            'Operation Z 6-4 Fast AV Variant (1CL 1FBB 1AV 3DD)',
            ['CL', 'FBB', 'AV', 'DD', 'DD', 'DD'],
            {
              preferredRoles: ['shelling', 'shelling', 'transport', 'aaci', 'transport', 'night-ci'],
              requiresFast: true,
            },
          ),
        );
      }
      break;

    case 'Bq4':
      synth.push(
        buildSynthesizedArchetype(
          '6-3',
          'Bq4',
          '2av-2cl-2dd',
          'Frontline Recon Heavy (2AV 2CL 2DD)',
          ['AV', 'AV', 'CL', 'CL', 'DD', 'DD'],
          {
            preferredRoles: ['transport', 'transport', 'shelling', 'shelling', 'night-ci', 'night-ci'],
            losRequirement: { cn: 3, minLos: 38 },
          },
        ),
        buildSynthesizedArchetype(
          '6-3',
          'Bq4',
          '1av-2cl-3dd',
          'Frontline Recon Standard (1AV 2CL 3DD)',
          ['AV', 'CL', 'CL', 'DD', 'DD', 'DD'],
          {
            preferredRoles: ['transport', 'shelling', 'shelling', 'night-ci', 'night-ci', 'night-ci'],
            losRequirement: { cn: 3, minLos: 38 },
          },
        ),
      );
      break;

    case 'Bq5':
      if (mapId === '3-1') {
        synth.push(
          buildSynthesizedArchetype(
            '3-1',
            'Bq5',
            '1fbb-1cvl-1cl-3dd',
            'Northern Patrol 3-1 (1FBB 1CVL 1CL 3DD)',
            ['FBB', 'CVL', 'CL', 'DD', 'DD', 'DD'],
          ),
          buildSynthesizedArchetype(
            '3-1',
            'Bq5',
            '1cvl-1ca-1cl-3dd',
            'Northern Patrol 3-1 Light (1CVL 1CA 1CL 3DD)',
            ['CVL', 'CA', 'CL', 'DD', 'DD', 'DD'],
          ),
        );
      } else if (mapId === '3-2') {
        synth.push(
          buildSynthesizedArchetype(
            '3-2',
            'Bq5',
            '1cl-5dd-fast-plus',
            'Northern Patrol 3-2 Fast+ (1CL 5DD)',
            ['CL', 'DD', 'DD', 'DD', 'DD', 'DD'],
            {
              preferredRoles: ['speed-boost', 'speed-boost', 'speed-boost', 'speed-boost', 'speed-boost', 'speed-boost'],
              requiresFast: true,
              requiresFastPlus: true,
            },
          ),
          buildSynthesizedArchetype(
            '3-2',
            'Bq5',
            '1cl-4dd-radar',
            'Northern Patrol 3-2 5-Ship Radar (1CL 4DD)',
            ['CL', 'DD', 'DD', 'DD', 'DD'],
            {
              preferredRoles: ['shelling', 'shelling', 'night-ci', 'night-ci', 'night-ci'],
              requiresFast: true,
              minSurfaceRadars: 1,
            },
          ),
        );
      } else if (mapId === '3-3') {
        synth.push(
          buildSynthesizedArchetype(
            '3-3',
            'Bq5',
            '1fbb-1cv-1cl-3dd',
            'Northern Patrol 3-3 Balanced (1FBB 1CV 1CL 3DD)',
            ['FBB', 'CV', 'CL', 'DD', 'DD', 'DD'],
          ),
          buildSynthesizedArchetype(
            '3-3',
            'Bq5',
            '2cvl-1cl-3dd',
            'Northern Patrol 3-3 Light (2CVL 1CL 3DD)',
            ['CVL', 'CVL', 'CL', 'DD', 'DD', 'DD'],
          ),
        );
      }
      break;

    case 'Bq6':
      if (mapId === '5-5') {
        synth.push(
          buildSynthesizedArchetype(
            '5-5',
            'Bq6',
            '1bb-2cv-1cl-2dd',
            'Operation Z 5-5 Carrier (1BB 2CV 1CL 2DD)',
            ['BB', 'CV', 'CV', 'CL', 'DD', 'DD'],
            {
              preferredRoles: ['shelling', 'carrier', 'carrier', 'oasw', 'oasw', 'night-ci'],
              losRequirement: { cn: 2, minLos: 66 },
            },
          ),
          buildSynthesizedArchetype(
            '5-5',
            'Bq6',
            '1fbb-1cv-1cvl-1cl-2dd',
            'Operation Z 5-5 Fast Central (1FBB 1CV 1CVL 1CL 2DD)',
            ['FBB', 'CV', 'CVL', 'CL', 'DD', 'DD'],
            {
              preferredRoles: ['shelling', 'carrier', 'carrier', 'oasw', 'oasw', 'night-ci'],
              requiresFast: true,
              losRequirement: { cn: 2, minLos: 66 },
            },
          ),
        );
      } else if (mapId === '6-2') {
        synth.push(
          buildSynthesizedArchetype(
            '6-2',
            'Bq6',
            '1fbb-1cv-1ca-1cl-2dd',
            'Operation Z 6-2 Fast (1FBB 1CV 1CA 1CL 2DD)',
            ['FBB', 'CV', 'CA', 'CL', 'DD', 'DD'],
            { losRequirement: { cn: 3, minLos: 50 } },
          ),
          buildSynthesizedArchetype(
            '6-2',
            'Bq6',
            '1bb-1cvl-1ca-1cl-2dd',
            'Operation Z 6-2 Light Carrier (1BB 1CVL 1CA 1CL 2DD)',
            ['BB', 'CVL', 'CA', 'CL', 'DD', 'DD'],
            { losRequirement: { cn: 3, minLos: 50 } },
          ),
        );
      } else if (mapId === '6-5') {
        synth.push(
          buildSynthesizedArchetype(
            '6-5',
            'Bq6',
            '1bb-1cv-1cvl-1ca-1cl-1dd',
            'Operation Z 6-5 North (1BB 1CV 1CVL 1CA 1CL 1DD)',
            ['BB', 'CV', 'CVL', 'CA', 'CL', 'DD'],
          ),
          buildSynthesizedArchetype(
            '6-5',
            'Bq6',
            '1bb-1ca-1cl-3dd',
            'Operation Z 6-5 South (1BB 1CA 1CL 3DD)',
            ['BB', 'CA', 'CL', 'DD', 'DD', 'DD'],
          ),
        );
      } else if (mapId === '7-2') {
        synth.push(
          buildSynthesizedArchetype(
            '7-2',
            'Bq6',
            'p2-1fbb-2cv-1cl-2dd',
            'Operation Z 7-2 P2 Fast (1FBB 2CV 1CL 2DD)',
            ['FBB', 'CV', 'CV', 'CL', 'DD', 'DD'],
            {
              preferredRoles: ['shelling', 'carrier', 'carrier', 'oasw', 'oasw', 'night-ci'],
              requiresFast: true,
              losRequirement: { cn: 4, minLos: 69 },
              phase: 2,
            },
          ),
          buildSynthesizedArchetype(
            '7-2',
            'Bq6',
            'p2-1fbb-1cvb-1cvl-1cl-2dd',
            'Operation Z 7-2 P2 Armored (1FBB 1CVB 1CVL 1CL 2DD)',
            ['FBB', 'CVB', 'CVL', 'CL', 'DD', 'DD'],
            {
              preferredRoles: ['shelling', 'carrier', 'carrier', 'oasw', 'oasw', 'night-ci'],
              requiresFast: true,
              losRequirement: { cn: 4, minLos: 69 },
              phase: 2,
            },
          ),
        );
      }
      break;

    case 'Bq11':
      if (mapId === '1-5') {
        synth.push(
          buildSynthesizedArchetype(
            '1-5',
            'Bq11',
            '1cl-3dd',
            'Anchorage ASW 1-5 (1CL 3DD)',
            ['CL', 'DD', 'DD', 'DD'],
            { preferredRoles: ['oasw', 'oasw', 'oasw', 'oasw'] },
          ),
          buildSynthesizedArchetype(
            '1-5',
            'Bq11',
            '4de',
            'Anchorage ASW 1-5 DE (4DE)',
            ['DE', 'DE', 'DE', 'DE'],
            { preferredRoles: ['oasw', 'oasw', 'oasw', 'oasw'] },
          ),
        );
      } else if (mapId === '7-1') {
        synth.push(
          buildSynthesizedArchetype(
            '7-1',
            'Bq11',
            '1cl-2dd-2de',
            'Anchorage ASW 7-1 (1CL 2DD 2DE)',
            ['CL', 'DD', 'DD', 'DE', 'DE'],
            { preferredRoles: ['oasw', 'oasw', 'shelling', 'oasw', 'oasw'] },
          ),
          buildSynthesizedArchetype(
            '7-1',
            'Bq11',
            '1cl-4dd',
            'Anchorage ASW 7-1 Destroyers (1CL 4DD)',
            ['CL', 'DD', 'DD', 'DD', 'DD'],
            { preferredRoles: ['oasw', 'oasw', 'oasw', 'oasw', 'shelling'] },
          ),
        );
      } else if (mapId === '7-2') {
        synth.push(
          buildSynthesizedArchetype(
            '7-2',
            'Bq11',
            'p1-1cl-4dd',
            'Anchorage ASW 7-2 P1 (1CL 4DD)',
            ['CL', 'DD', 'DD', 'DD', 'DD'],
            { preferredRoles: ['oasw', 'oasw', 'oasw', 'oasw', 'shelling'], phase: 1 },
          ),
          buildSynthesizedArchetype(
            '7-2',
            'Bq11',
            'p1-1cvl-1cl-2dd-1de',
            'Anchorage ASW 7-2 P1 Escort (1CVL 1CL 2DD 1DE)',
            ['CVL', 'CL', 'DD', 'DD', 'DE'],
            { preferredRoles: ['oasw', 'oasw', 'oasw', 'shelling', 'oasw'], phase: 1 },
          ),
        );
      }
      break;

    case 'By1':
      if (mapId === '2-5') {
        synth.push(
          buildSynthesizedArchetype(
            '2-5',
            'By1',
            '1cvl-2ca-1cl-2dd',
            'DesDiv 19 2-5 Carrier Cruiser (1CVL 2CA 1CL 2DD)',
            ['CVL', 'CA', 'CA', 'CL', 'DD', 'DD'],
            {
              preferredRoles: ['carrier', 'shelling', 'shelling', 'shelling', 'night-ci', 'night-ci'],
              requiresFast: true,
              losRequirement: { cn: 1, minLos: 34 },
            },
          ),
          buildSynthesizedArchetype(
            '2-5',
            'By1',
            '2ca-1cl-3dd',
            'DesDiv 19 2-5 Surface (2CA 1CL 3DD)',
            ['CA', 'CA', 'CL', 'DD', 'DD', 'DD'],
            {
              preferredRoles: ['shelling', 'shelling', 'shelling', 'night-ci', 'night-ci', 'night-ci'],
              requiresFast: true,
              losRequirement: { cn: 1, minLos: 34 },
            },
          ),
        );
      } else if (mapId === '3-4') {
        synth.push(
          buildSynthesizedArchetype(
            '3-4',
            'By1',
            '1fbb-2cv-1cl-2dd',
            'DesDiv 19 3-4 Balanced (1FBB 2CV 1CL 2DD)',
            ['FBB', 'CV', 'CV', 'CL', 'DD', 'DD'],
          ),
          buildSynthesizedArchetype(
            '3-4',
            'By1',
            '1cv-1cvl-1ca-1cl-2dd',
            'DesDiv 19 3-4 Light (1CV 1CVL 1CA 1CL 2DD)',
            ['CV', 'CVL', 'CA', 'CL', 'DD', 'DD'],
          ),
        );
      } else if (mapId === '4-5') {
        synth.push(
          buildSynthesizedArchetype(
            '4-5',
            'By1',
            '1fbb-2cv-1ca-2dd',
            'DesDiv 19 4-5 Strike (1FBB 2CV 1CA 2DD)',
            ['FBB', 'CV', 'CV', 'CA', 'DD', 'DD'],
          ),
          buildSynthesizedArchetype(
            '4-5',
            'By1',
            '2fbb-1cv-1ca-2dd-fast-plus',
            'DesDiv 19 4-5 Fast+ (2FBB 1CV 1CA 2DD)',
            ['FBB', 'FBB', 'CV', 'CA', 'DD', 'DD'],
            {
              preferredRoles: ['speed-boost', 'speed-boost', 'speed-boost', 'speed-boost', 'speed-boost', 'speed-boost'],
              requiresFast: true,
              requiresFastPlus: true,
            },
          ),
        );
      } else if (mapId === '5-3') {
        synth.push(
          buildSynthesizedArchetype(
            '5-3',
            'By1',
            '2ca-1cl-3dd',
            'DesDiv 19 5-3 Fast Night (2CA 1CL 3DD)',
            ['CA', 'CA', 'CL', 'DD', 'DD', 'DD'],
            {
              preferredRoles: ['shelling', 'night-ci', 'shelling', 'night-ci', 'night-ci', 'night-ci'],
              requiresFast: true,
            },
          ),
          buildSynthesizedArchetype(
            '5-3',
            'By1',
            '1fbb-2ca-3dd',
            'DesDiv 19 5-3 Fast Battleship (1FBB 2CA 3DD)',
            ['FBB', 'CA', 'CA', 'DD', 'DD', 'DD'],
            {
              preferredRoles: ['shelling', 'shelling', 'night-ci', 'night-ci', 'night-ci', 'night-ci'],
              requiresFast: true,
            },
          ),
        );
      }
      break;

    case 'By2':
      if (mapId === '1-5') {
        synth.push(
          buildSynthesizedArchetype(
            '1-5',
            'By2',
            '1cvl-3de',
            'Coastal Defense 1-5 (1CVL 3DE)',
            ['CVL', 'DE', 'DE', 'DE'],
            { preferredRoles: ['oasw', 'oasw', 'oasw', 'oasw'] },
          ),
          buildSynthesizedArchetype(
            '1-5',
            'By2',
            '4de',
            'Coastal Defense 1-5 All DE (4DE)',
            ['DE', 'DE', 'DE', 'DE'],
            { preferredRoles: ['oasw', 'oasw', 'oasw', 'oasw'] },
          ),
        );
      } else if (mapId === '1-3') {
        synth.push(
          buildSynthesizedArchetype(
            '1-3',
            'By2',
            '1cvl-1dd-3de',
            'Coastal Defense 1-3 Carrier (1CVL 1DD 3DE)',
            ['CVL', 'DD', 'DE', 'DE', 'DE'],
            { preferredRoles: ['carrier', 'shelling', 'oasw', 'oasw', 'oasw'] },
          ),
          buildSynthesizedArchetype(
            '1-3',
            'By2',
            '1cl-1dd-3de',
            'Coastal Defense 1-3 Light (1CL 1DD 3DE)',
            ['CL', 'DD', 'DE', 'DE', 'DE'],
            { preferredRoles: ['shelling', 'night-ci', 'oasw', 'oasw', 'oasw'] },
          ),
        );
      } else {
        synth.push(
          buildSynthesizedArchetype(
            mapId,
            'By2',
            '1cl-1dd-3de',
            `Coastal Defense ${mapId} (1CL 1DD 3DE)`,
            ['CL', 'DD', 'DE', 'DE', 'DE'],
            { preferredRoles: ['shelling', 'night-ci', 'oasw', 'oasw', 'oasw'] },
          ),
          buildSynthesizedArchetype(
            mapId,
            'By2',
            '2dd-3de',
            `Coastal Defense ${mapId} Destroyers (2DD 3DE)`,
            ['DD', 'DD', 'DE', 'DE', 'DE'],
            { preferredRoles: ['shelling', 'night-ci', 'oasw', 'oasw', 'oasw'] },
          ),
        );
      }
      break;

    case 'By3':
      synth.push(
        buildSynthesizedArchetype(
          mapId,
          'By3',
          '3ca-1cvl-2dd',
          `Heavy Cruiser Division ${mapId} (3CA 1CVL 2DD)`,
          ['CA', 'CA', 'CA', 'CVL', 'DD', 'DD'],
          {
            preferredRoles: ['shelling', 'shelling', 'shelling', 'carrier', 'oasw', 'night-ci'],
          },
        ),
        buildSynthesizedArchetype(
          mapId,
          'By3',
          '3ca-1cv-1cl-1dd',
          `Heavy Cruiser Division ${mapId} Carrier (3CA 1CV 1CL 1DD)`,
          ['CA', 'CA', 'CA', 'CV', 'CL', 'DD'],
          {
            preferredRoles: ['shelling', 'shelling', 'shelling', 'carrier', 'oasw', 'night-ci'],
          },
        ),
      );
      break;

    default: {
      // Generic fallback synthesizer if new presets are added in the future
      const baseTypes: string[] = [];
      if (preset.flagshipGroup) {
        const fg = inferGroupShipTypes(preset.flagshipGroup, catalog);
        if (fg.length > 0) baseTypes.push(fg[0]);
      } else if (preset.flagshipTypes && preset.flagshipTypes.length > 0) {
        baseTypes.push(preset.flagshipTypes[0].toUpperCase());
      }
      for (const group of preset.requiredGroups ?? []) {
        const gt = inferGroupShipTypes(group, catalog);
        const type = gt[0] ?? 'DD';
        const existing = baseTypes.filter((t) => gt.includes(t)).length;
        for (let i = existing; i < group.min; i += 1) {
          baseTypes.push(type);
        }
      }
      for (const req of preset.requiredTypes ?? []) {
        const reqSet = new Set(req.types.map((t) => t.toUpperCase()));
        const existing = baseTypes.filter((t) => reqSet.has(t)).length;
        for (let i = existing; i < req.min; i += 1) {
          baseTypes.push(req.types[0].toUpperCase());
        }
      }
      const targetLen = Math.min(preset.maxShips ?? 6, Math.max(preset.minShips ?? 4, 6));
      const filler = preset.allowedTypes?.[0]?.toUpperCase() ?? 'DD';
      while (baseTypes.length < targetLen) {
        baseTypes.push(filler);
      }
      synth.push(
        buildSynthesizedArchetype(
          mapId,
          preset.id,
          'auto',
          `${preset.id} Fleet`,
          baseTypes.slice(0, preset.maxShips ?? 6),
        ),
      );
      break;
    }
  }

  return synth.filter((arch) =>
    isShipTypesCompliantWithPreset(arch.shipTypes, preset, catalog),
  );
}

function chooseSafeReplacementType(
  preset: SortieQuestPreset,
  currentTypes: readonly string[],
  excludedTypes: ReadonlySet<string>,
): string | null {
  const candidates = (
    preset.allowedTypes ?? ['DD', 'CL', 'CA', 'CVL', 'FBB']
  ).map((t) => t.toUpperCase());

  for (const candidate of candidates) {
    if (excludedTypes.has(candidate)) {
      continue;
    }
    const wouldExceedMax = (preset.requiredTypes ?? []).some((req) => {
      if (req.max === undefined) return false;
      const reqSet = new Set(req.types.map((t) => t.toUpperCase()));
      if (!reqSet.has(candidate)) return false;
      const count = currentTypes.filter((t) => reqSet.has(t)).length;
      return count >= req.max;
    });
    if (!wouldExceedMax) {
      return candidate;
    }
  }

  return null;
}

function rewriteArchetypeForQuest(
  arch: FleetArchetype,
  preset: SortieQuestPreset,
  mapId: MapId,
  catalog?: MasterDataCatalog,
): { archetype: FleetArchetype; modified: boolean } | null {
  let modified = arch.mapId !== mapId;
  const types = arch.shipTypes.map((t) => t.toUpperCase());
  const roles: ShipRole[] = arch.preferredRoles
    ? [...arch.preferredRoles]
    : types.map((t) => getDefaultRoleForType(t, arch.requiresFastPlus));

  if (types.length === 0) {
    return null;
  }

  const maxAllowedFleet = preset.maxShips ?? 6;
  if (types.length > maxAllowedFleet) {
    types.length = maxAllowedFleet;
    roles.length = maxAllowedFleet;
    modified = true;
  }

  const allowedSet = preset.allowedTypes
    ? new Set(preset.allowedTypes.map((t) => t.toUpperCase()))
    : null;

  if (allowedSet) {
    const filler = allowedSet.has('DD')
      ? 'DD'
      : (preset.allowedTypes?.[0]?.toUpperCase() ?? 'DD');
    for (let i = 0; i < types.length; i += 1) {
      if (!allowedSet.has(types[i])) {
        types[i] = filler;
        roles[i] = getDefaultRoleForType(filler, arch.requiresFastPlus);
        modified = true;
      }
    }
  }

  // Handle flagship requirement first.
  const requiredFlagshipTypes: string[] = [];
  if (preset.flagshipGroup) {
    requiredFlagshipTypes.push(...inferGroupShipTypes(preset.flagshipGroup, catalog));
  } else if (preset.flagshipTypes && preset.flagshipTypes.length > 0) {
    requiredFlagshipTypes.push(...preset.flagshipTypes.map((t) => t.toUpperCase()));
  }

  const protectedIndices = new Set<number>();
  if (requiredFlagshipTypes.length > 0) {
    if (!requiredFlagshipTypes.includes(types[0])) {
      const swapIdx = types.findIndex(
        (t, idx) => idx > 0 && requiredFlagshipTypes.includes(t),
      );
      if (swapIdx > 0) {
        const tmpType = types[0];
        types[0] = types[swapIdx];
        types[swapIdx] = tmpType;
        const tmpRole = roles[0];
        roles[0] = roles[swapIdx];
        roles[swapIdx] = tmpRole;
      } else {
        types[0] = requiredFlagshipTypes[0];
        roles[0] = getDefaultRoleForType(types[0], arch.requiresFastPlus);
      }
      modified = true;
    }
    protectedIndices.add(0);
  }

  // Collect minimum requirements (groups first, then requiredTypes).
  const minReqs: Array<{ readonly types: readonly string[]; readonly min: number }> = [];
  for (const group of preset.requiredGroups ?? []) {
    const groupTypes = inferGroupShipTypes(group, catalog);
    if (groupTypes.length > 0) {
      minReqs.push({ types: groupTypes, min: group.min });
    }
  }
  for (const req of preset.requiredTypes ?? []) {
    minReqs.push({
      types: req.types.map((t) => t.toUpperCase()),
      min: req.min,
    });
  }

  const satisfiedMinReqs: Array<{ readonly types: readonly string[]; readonly min: number }> = [];

  for (const req of minReqs) {
    const reqSet = new Set(req.types);
    let count = types.filter((t) => reqSet.has(t)).length;
    const candidateType =
      req.types.find((t) => !allowedSet || allowedSet.has(t)) ?? req.types[0];

    while (count < req.min) {
      if (types.length < maxAllowedFleet) {
        types.push(candidateType);
        roles.push(getDefaultRoleForType(candidateType, arch.requiresFastPlus));
        modified = true;
        count += 1;
        continue;
      }

      let replaceIdx = -1;
      for (let i = types.length - 1; i >= 0; i -= 1) {
        if (protectedIndices.has(i) || reqSet.has(types[i])) {
          continue;
        }
        const removedType = types[i];
        const breaksPrevious = satisfiedMinReqs.some((prev) => {
          if (!prev.types.includes(removedType)) return false;
          const prevCount = types.filter((t) => prev.types.includes(t)).length;
          return prevCount - 1 < prev.min;
        });
        if (!breaksPrevious) {
          replaceIdx = i;
          break;
        }
      }

      if (replaceIdx < 0) {
        return null;
      }

      types[replaceIdx] = candidateType;
      roles[replaceIdx] = getDefaultRoleForType(candidateType, arch.requiresFastPlus);
      modified = true;
      count += 1;
    }

    satisfiedMinReqs.push(req);
  }

  // Enforce max constraints in requiredTypes.
  for (const req of preset.requiredTypes ?? []) {
    if (req.max === undefined) continue;
    const reqSet = new Set(req.types.map((t) => t.toUpperCase()));
    let count = types.filter((t) => reqSet.has(t)).length;

    while (count > req.max) {
      let idx = -1;
      for (let i = types.length - 1; i >= 0; i -= 1) {
        if (!protectedIndices.has(i) && reqSet.has(types[i])) {
          idx = i;
          break;
        }
      }
      if (idx < 0) {
        return null;
      }
      const replacement = chooseSafeReplacementType(preset, types, reqSet);
      if (replacement !== null) {
        types[idx] = replacement;
        roles[idx] = getDefaultRoleForType(replacement, arch.requiresFastPlus);
        modified = true;
        count -= 1;
      } else if (types.length > (preset.minShips ?? 1)) {
        types.splice(idx, 1);
        roles.splice(idx, 1);
        modified = true;
        count -= 1;
      } else {
        return null;
      }
    }
  }

  // Enforce minShips.
  while (types.length < (preset.minShips ?? 0)) {
    const filler = chooseSafeReplacementType(preset, types, new Set());
    if (filler === null) {
      return null;
    }
    types.push(filler);
    roles.push(getDefaultRoleForType(filler, arch.requiresFastPlus));
    modified = true;
  }

  if (!isShipTypesCompliantWithPreset(types, preset, catalog)) {
    return null;
  }

  const hint = MAP_ROUTING_HINTS[mapId];
  const slowPresent = hasSlowOnlyShipType(types);
  const requiresFastPlus = slowPresent ? undefined : arch.requiresFastPlus;
  const requiresFast = slowPresent
    ? undefined
    : arch.requiresFast ?? (requiresFastPlus ? true : hint?.requiresFast);
  const caPlusHeavyCvCount = types.filter(
    (t) => t === 'CA' || t === 'CAV' || t === 'CV' || t === 'CVB',
  ).length;
  const losRequirement =
    mapId === '2-5' && caPlusHeavyCvCount >= 2 && (arch.losRequirement?.minLos ?? 0) < 41
      ? { cn: 1 as const, minLos: 41 }
      : arch.losRequirement ?? hint?.losRequirement;
  const minSurfaceRadars = arch.minSurfaceRadars ?? hint?.minSurfaceRadars;
  const phase = arch.phase ?? hint?.phase;

  const adjustedRoles = slowPresent
    ? types.map((t, i) =>
        roles[i] === 'speed-boost' ? getDefaultRoleForType(t, false) : roles[i],
      )
    : roles;

  const archetype: FleetArchetype = {
    id: modified ? `${arch.id}-quest-${preset.id}` : arch.id,
    mapId,
    label: modified ? `${arch.label} [${preset.id}]` : arch.label,
    shipTypes: types,
    preferredRoles: adjustedRoles,
    ...(requiresFast ? { requiresFast: true } : {}),
    ...(requiresFastPlus ? { requiresFastPlus: true } : {}),
    ...(arch.minDrums !== undefined ? { minDrums: arch.minDrums } : {}),
    ...(minSurfaceRadars !== undefined ? { minSurfaceRadars } : {}),
    ...(losRequirement ? { losRequirement } : {}),
    ...(phase !== undefined ? { phase } : {}),
    source: arch.source,
  };

  return { archetype, modified };
}

export function getQuestPreset(id: string): SortieQuestPreset | undefined {
  return SORTIE_QUEST_PRESETS.find((preset) => preset.id === id);
}

export function getQuestPresetsForMap(mapId: MapId): SortieQuestPreset[] {
  return SORTIE_QUEST_PRESETS.filter((preset) => preset.mapIds.includes(mapId));
}

export function applyQuestToArchetypes(
  archetypes: readonly FleetArchetype[],
  preset: SortieQuestPreset,
  mapId: MapId,
  catalog?: MasterDataCatalog,
): FleetArchetype[] {
  if (!preset.mapIds.includes(mapId)) {
    return [];
  }

  const results: FleetArchetype[] = [];
  const indexBySig = new Map<string, number>();
  const modifiedBySig = new Map<string, boolean>();

  for (const arch of archetypes) {
    if (arch.mapId !== mapId) {
      continue;
    }
    const rewritten = rewriteArchetypeForQuest(arch, preset, mapId, catalog);
    if (!rewritten) {
      continue;
    }
    const sig = canonicalQuestArchetypeSignature(rewritten.archetype);
    if (!indexBySig.has(sig)) {
      indexBySig.set(sig, results.length);
      modifiedBySig.set(sig, rewritten.modified);
      results.push(rewritten.archetype);
    }
  }

  const synthesized = synthesizeQuestArchetypes(preset, mapId, catalog);
  for (const synthArch of synthesized) {
    const sig = canonicalQuestArchetypeSignature(synthArch);
    const existingIdx = indexBySig.get(sig);
    if (existingIdx === undefined) {
      indexBySig.set(sig, results.length);
      modifiedBySig.set(sig, false);
      results.push(synthArch);
    } else if (modifiedBySig.get(sig) === true) {
      // Prefer the canonical synthesized quest archetype over a rewritten mismatch.
      results[existingIdx] = synthArch;
      modifiedBySig.set(sig, false);
    }
  }

  return results;
}

export function validateFleetAgainstQuest(
  ships: readonly MasterShip[],
  preset: SortieQuestPreset,
  catalog: MasterDataCatalog,
  mapId?: MapId,
): QuestValidationResult {
  const violations: string[] = [];

  if (mapId !== undefined && !preset.mapIds.includes(mapId)) {
    violations.push(
      `Map ${mapId} is not valid for quest ${preset.id} (expected: ${preset.mapIds.join(', ')}).`,
    );
  }

  if (ships.length === 0) {
    violations.push(`Fleet must contain at least 1 ship for quest ${preset.id}.`);
  }

  if (preset.minShips !== undefined && ships.length < preset.minShips) {
    violations.push(
      `Fleet has ${ships.length} ship(s), but quest ${preset.id} requires at least ${preset.minShips}.`,
    );
  }

  if (preset.maxShips !== undefined && ships.length > preset.maxShips) {
    violations.push(
      `Fleet has ${ships.length} ship(s), but quest ${preset.id} allows at most ${preset.maxShips}.`,
    );
  }

  if (preset.allowedTypes !== undefined) {
    const allowedSet = new Set(preset.allowedTypes.map((t) => t.toUpperCase()));
    for (let i = 0; i < ships.length; i += 1) {
      const ship = ships[i];
      if (!allowedSet.has(ship.type.toUpperCase())) {
        violations.push(
          `Slot ${i + 1} (${ship.name}, ${ship.type}) is not allowed for ${preset.id}; allowed types: ${preset.allowedTypes.join(', ')}.`,
        );
      }
    }
  }

  if (preset.flagshipTypes !== undefined && preset.flagshipTypes.length > 0 && ships.length > 0) {
    const flagship = ships[0];
    const flagSet = new Set(preset.flagshipTypes.map((t) => t.toUpperCase()));
    if (!flagSet.has(flagship.type.toUpperCase())) {
      violations.push(
        `Flagship ${flagship.name} (${flagship.type}) must be of type ${preset.flagshipTypes.join('/')} for ${preset.id}.`,
      );
    }
  }

  if (preset.flagshipGroup !== undefined && ships.length > 0) {
    const flagship = ships[0];
    const flagshipRoot = getBaseShipRootId(flagship.id, catalog);
    if (!preset.flagshipGroup.baseShipIds.includes(flagshipRoot)) {
      violations.push(
        `Flagship ${flagship.name} does not belong to required flagship group ${preset.flagshipGroup.label}.`,
      );
    }
  }

  for (const req of preset.requiredTypes ?? []) {
    const reqSet = new Set(req.types.map((t) => t.toUpperCase()));
    const count = ships.filter((s) => reqSet.has(s.type.toUpperCase())).length;
    if (count < req.min) {
      violations.push(
        `Quest ${preset.id} requires at least ${req.min} ship(s) of type ${req.types.join('/')}, found ${count}.`,
      );
    }
    if (req.max !== undefined && count > req.max) {
      violations.push(
        `Quest ${preset.id} allows at most ${req.max} ship(s) of type ${req.types.join('/')}, found ${count}.`,
      );
    }
  }

  for (const group of preset.requiredGroups ?? []) {
    const groupRoots = new Set(group.baseShipIds);
    const matchedRoots = new Set<number>();
    for (const ship of ships) {
      const rootId = getBaseShipRootId(ship.id, catalog);
      if (groupRoots.has(rootId)) {
        matchedRoots.add(rootId);
      }
    }
    if (matchedRoots.size < group.min) {
      violations.push(
        `Quest ${preset.id} requires at least ${group.min} distinct ship(s) from ${group.label}, found ${matchedRoots.size}.`,
      );
    }
  }

  return {
    ok: violations.length === 0,
    violations,
  };
}

export function selectShipsForQuestArchetype(
  archetype: FleetArchetype,
  availableShips: readonly AvailableShip[],
  catalog: MasterDataCatalog,
  preset: SortieQuestPreset,
  constraints?: OptimizerConstraints,
): ArchetypeShipSelection | null {
  const fleetSize = archetype.shipTypes.length;
  if (fleetSize === 0) {
    return null;
  }
  if (
    constraints?.maxFleetSize !== undefined &&
    fleetSize > constraints.maxFleetSize
  ) {
    return null;
  }
  if (preset.minShips !== undefined && fleetSize < preset.minShips) {
    return null;
  }
  if (preset.maxShips !== undefined && fleetSize > preset.maxShips) {
    return null;
  }
  if (!preset.mapIds.includes(archetype.mapId)) {
    return null;
  }

  const requireFast = Boolean(archetype.requiresFast || archetype.requiresFastPlus);
  const allowedSet = preset.allowedTypes
    ? new Set(preset.allowedTypes.map((t) => t.toUpperCase()))
    : null;
  const flagshipTypeSet =
    preset.flagshipTypes && preset.flagshipTypes.length > 0
      ? new Set(preset.flagshipTypes.map((t) => t.toUpperCase()))
      : null;
  const flagshipGroupRoots = preset.flagshipGroup
    ? new Set(preset.flagshipGroup.baseShipIds)
    : null;

  const includedPool = resolveIncludedShips(availableShips, catalog, constraints);
  const isRosterPoolMode = includedPool.length > fleetSize;
  const isMustIncludeMode = includedPool.length > 0 && includedPool.length <= fleetSize;
  const effectiveAvailableShips = isRosterPoolMode ? includedPool : availableShips;

  const rootIdByInstance = new Map<number, number>();
  for (const entry of effectiveAvailableShips) {
    rootIdByInstance.set(
      entry.ownedShip.instanceId,
      getBaseShipRootId(entry.masterShip.id, catalog),
    );
  }

  const selectedSlots: Array<SelectedShipSlot | null> = new Array(fleetSize).fill(null);
  const usedInstanceIds = new Set<number>();
  const usedRootIds = new Set<number>();

  const getRoleForSlot = (slotIdx: number): ShipRole =>
    archetype.preferredRoles?.[slotIdx] ??
    getDefaultRoleForType(archetype.shipTypes[slotIdx], archetype.requiresFastPlus);

  const wouldExceedTypeMax = (shipType: string): boolean => {
    const upper = shipType.toUpperCase();
    for (const req of preset.requiredTypes ?? []) {
      if (req.max === undefined) continue;
      const reqSet = new Set(req.types.map((t) => t.toUpperCase()));
      if (!reqSet.has(upper)) continue;
      let current = 0;
      for (const slot of selectedSlots) {
        if (slot && reqSet.has(slot.masterShip.type.toUpperCase())) {
          current += 1;
        }
      }
      if (current >= req.max) {
        return true;
      }
    }
    return false;
  };

  const canFillSlot = (candidate: AvailableShip, slotIdx: number): boolean => {
    const instanceId = candidate.ownedShip.instanceId;
    if (usedInstanceIds.has(instanceId)) {
      return false;
    }
    const rootId = rootIdByInstance.get(instanceId)!;
    if (usedRootIds.has(rootId)) {
      return false;
    }
    if (requireFast && candidate.masterShip.speed < 10) {
      return false;
    }
    const actualType = candidate.masterShip.type.toUpperCase();
    if (allowedSet && !allowedSet.has(actualType)) {
      return false;
    }
    if (!matchesShipTypeAliased(actualType, archetype.shipTypes[slotIdx])) {
      return false;
    }
    if (wouldExceedTypeMax(actualType)) {
      return false;
    }
    if (slotIdx === 0) {
      if (flagshipTypeSet && !flagshipTypeSet.has(actualType)) {
        return false;
      }
      if (flagshipGroupRoots && !flagshipGroupRoots.has(rootId)) {
        return false;
      }
    }
    return true;
  };

  const allRequiredGroupRoots = new Set<number>();
  for (const group of preset.requiredGroups ?? []) {
    for (const id of group.baseShipIds) {
      allRequiredGroupRoots.add(id);
    }
  }

  // Step 1: Assign slot 0 (flagship) first, preferring candidates that also
  // satisfy an unmet requiredGroups entry when slot 0 is compatible.
  {
    const role0 = getRoleForSlot(0);
    let bestFlagship: AvailableShip | null = null;
    let bestIsGroup = false;
    let bestExactType = false;
    let bestScore = -Infinity;

    for (const candidate of effectiveAvailableShips) {
      if (!canFillSlot(candidate, 0)) {
        continue;
      }
      const rootId = rootIdByInstance.get(candidate.ownedShip.instanceId)!;
      const isGroup = allRequiredGroupRoots.has(rootId);
      const exactType =
        candidate.masterShip.type.toUpperCase() ===
        archetype.shipTypes[0].toUpperCase();
      const score = scoreShipForRole(
        candidate.ownedShip,
        candidate.masterShip,
        role0,
      );

      if (
        bestFlagship === null ||
        (isGroup && !bestIsGroup) ||
        (isGroup === bestIsGroup && exactType && !bestExactType) ||
        (isGroup === bestIsGroup &&
          exactType === bestExactType &&
          (score > bestScore ||
            (score === bestScore &&
              (candidate.ownedShip.level > bestFlagship.ownedShip.level ||
                (candidate.ownedShip.level === bestFlagship.ownedShip.level &&
                  candidate.ownedShip.instanceId < bestFlagship.ownedShip.instanceId)))))
      ) {
        bestFlagship = candidate;
        bestIsGroup = isGroup;
        bestExactType = exactType;
        bestScore = score;
      }
    }

    if (bestFlagship === null) {
      return null;
    }

    const instId = bestFlagship.ownedShip.instanceId;
    usedInstanceIds.add(instId);
    usedRootIds.add(rootIdByInstance.get(instId)!);
    selectedSlots[0] = {
      ownedShip: bestFlagship.ownedShip,
      masterShip: bestFlagship.masterShip,
      role: role0,
    };
  }

  // Step 2: Reserve matching ships for every preset.requiredGroups entry
  // into compatible remaining archetype slots before filling generic slots.
  for (const group of preset.requiredGroups ?? []) {
    const groupRoots = new Set(group.baseShipIds);
    const matchedGroupRoots = new Set<number>();

    for (const slot of selectedSlots) {
      if (slot) {
        const rootId = rootIdByInstance.get(slot.ownedShip.instanceId)!;
        if (groupRoots.has(rootId)) {
          matchedGroupRoots.add(rootId);
        }
      }
    }

    while (matchedGroupRoots.size < group.min) {
      let bestPair: {
        candidate: AvailableShip;
        slotIdx: number;
        compatibleSlots: number;
        exactType: boolean;
        score: number;
      } | null = null;

      for (const candidate of effectiveAvailableShips) {
        const instId = candidate.ownedShip.instanceId;
        const rootId = rootIdByInstance.get(instId)!;
        if (!groupRoots.has(rootId) || matchedGroupRoots.has(rootId)) {
          continue;
        }

        const compatibleIndices: number[] = [];
        for (let slotIdx = 1; slotIdx < fleetSize; slotIdx += 1) {
          if (selectedSlots[slotIdx] === null && canFillSlot(candidate, slotIdx)) {
            compatibleIndices.push(slotIdx);
          }
        }

        if (compatibleIndices.length === 0) {
          continue;
        }

        for (const slotIdx of compatibleIndices) {
          const role = getRoleForSlot(slotIdx);
          const exactType =
            candidate.masterShip.type.toUpperCase() ===
            archetype.shipTypes[slotIdx].toUpperCase();
          const score = scoreShipForRole(
            candidate.ownedShip,
            candidate.masterShip,
            role,
          );

          if (
            bestPair === null ||
            compatibleIndices.length < bestPair.compatibleSlots ||
            (compatibleIndices.length === bestPair.compatibleSlots &&
              (exactType !== bestPair.exactType
                ? exactType
                : score > bestPair.score ||
                  (score === bestPair.score &&
                    (candidate.ownedShip.level > bestPair.candidate.ownedShip.level ||
                      (candidate.ownedShip.level === bestPair.candidate.ownedShip.level &&
                        instId < bestPair.candidate.ownedShip.instanceId)))))
          ) {
            bestPair = {
              candidate,
              slotIdx,
              compatibleSlots: compatibleIndices.length,
              exactType,
              score,
            };
          }
        }
      }

      if (bestPair === null) {
        return null;
      }

      const chosen = bestPair.candidate;
      const chosenInstId = chosen.ownedShip.instanceId;
      const chosenRootId = rootIdByInstance.get(chosenInstId)!;
      usedInstanceIds.add(chosenInstId);
      usedRootIds.add(chosenRootId);
      matchedGroupRoots.add(chosenRootId);
      selectedSlots[bestPair.slotIdx] = {
        ownedShip: chosen.ownedShip,
        masterShip: chosen.masterShip,
        role: getRoleForSlot(bestPair.slotIdx),
      };
    }
  }

  // Step 2.5: Place any remaining must-include ships (when 0 < includedPool.length <= fleetSize).
  if (isMustIncludeMode) {
    for (const reqShip of includedPool) {
      const reqInstId = reqShip.ownedShip.instanceId;
      const reqRootId = rootIdByInstance.get(reqInstId);
      if (usedInstanceIds.has(reqInstId) || (reqRootId !== undefined && usedRootIds.has(reqRootId))) {
        continue;
      }

      let bestSlotIdx = -1;
      let bestSlotScore = -Infinity;
      for (let slotIdx = 0; slotIdx < fleetSize; slotIdx += 1) {
        if (selectedSlots[slotIdx] !== null) continue;
        if (!canFillSlot(reqShip, slotIdx)) continue;
        const score = scoreShipForRole(
          reqShip.ownedShip,
          reqShip.masterShip,
          getRoleForSlot(slotIdx),
          archetype.mapId,
        );
        if (score > bestSlotScore) {
          bestSlotScore = score;
          bestSlotIdx = slotIdx;
        }
      }

      if (bestSlotIdx < 0) {
        return null;
      }

      usedInstanceIds.add(reqInstId);
      if (reqRootId !== undefined) {
        usedRootIds.add(reqRootId);
      }
      selectedSlots[bestSlotIdx] = {
        ownedShip: reqShip.ownedShip,
        masterShip: reqShip.masterShip,
        role: getRoleForSlot(bestSlotIdx),
      };
    }
  }

  // Step 3: Fill remaining generic slots by scoreShipForRole.
  for (let slotIdx = 1; slotIdx < fleetSize; slotIdx += 1) {
    if (selectedSlots[slotIdx] !== null) {
      continue;
    }

    const role = getRoleForSlot(slotIdx);
    let bestCandidate: AvailableShip | null = null;
    let bestScore = -Infinity;

    for (const candidate of effectiveAvailableShips) {
      if (!canFillSlot(candidate, slotIdx)) {
        continue;
      }
      const score = scoreShipForRole(
        candidate.ownedShip,
        candidate.masterShip,
        role,
      );
      if (
        bestCandidate === null ||
        score > bestScore ||
        (score === bestScore &&
          (candidate.ownedShip.level > bestCandidate.ownedShip.level ||
            (candidate.ownedShip.level === bestCandidate.ownedShip.level &&
              candidate.ownedShip.instanceId < bestCandidate.ownedShip.instanceId)))
      ) {
        bestCandidate = candidate;
        bestScore = score;
      }
    }

    if (bestCandidate === null) {
      return null;
    }

    const instId = bestCandidate.ownedShip.instanceId;
    usedInstanceIds.add(instId);
    usedRootIds.add(rootIdByInstance.get(instId)!);
    selectedSlots[slotIdx] = {
      ownedShip: bestCandidate.ownedShip,
      masterShip: bestCandidate.masterShip,
      role,
    };
  }

  const selected = selectedSlots.filter(
    (slot): slot is SelectedShipSlot => slot !== null,
  );
  if (selected.length !== fleetSize) {
    return null;
  }

  const validation = validateFleetAgainstQuest(
    selected.map((s) => s.masterShip),
    preset,
    catalog,
    archetype.mapId,
  );
  if (!validation.ok) {
    return null;
  }

  // Step 4: Collect top reserve candidates per unique (requestedType, role),
  // never duplicating any selected baseShipRootId.
  const reserves: SelectedShipSlot[] = [];
  const reserveInstanceIds = new Set<number>();
  const reserveRootIds = new Set<number>();
  const seenGroups = new Set<string>();

  for (let i = 0; i < fleetSize; i += 1) {
    const requestedType = archetype.shipTypes[i].toUpperCase();
    const role = getRoleForSlot(i);
    const groupKey = `${requestedType}:${role}`;
    if (seenGroups.has(groupKey)) {
      continue;
    }
    seenGroups.add(groupKey);

    const eligible = effectiveAvailableShips
      .filter((candidate) => {
        const instanceId = candidate.ownedShip.instanceId;
        const rootId = rootIdByInstance.get(instanceId)!;
        if (usedInstanceIds.has(instanceId) || usedRootIds.has(rootId)) {
          return false;
        }
        if (reserveInstanceIds.has(instanceId) || reserveRootIds.has(rootId)) {
          return false;
        }
        const actualType = candidate.masterShip.type.toUpperCase();
        if (allowedSet && !allowedSet.has(actualType)) {
          return false;
        }
        if (!matchesShipTypeAliased(actualType, requestedType)) {
          return false;
        }
        if (requireFast && candidate.masterShip.speed < 10) {
          return false;
        }
        return true;
      })
      .map((candidate) => ({
        candidate,
        score: scoreShipForRole(candidate.ownedShip, candidate.masterShip, role),
      }))
      .sort(
        (a, b) =>
          b.score - a.score ||
          b.candidate.ownedShip.level - a.candidate.ownedShip.level ||
          a.candidate.ownedShip.instanceId - b.candidate.ownedShip.instanceId,
      );

    let addedForGroup = 0;
    for (const entry of eligible) {
      if (addedForGroup >= RESERVES_PER_GROUP) {
        break;
      }
      const instanceId = entry.candidate.ownedShip.instanceId;
      const rootId = rootIdByInstance.get(instanceId)!;
      if (reserveInstanceIds.has(instanceId) || reserveRootIds.has(rootId)) {
        continue;
      }
      reserveInstanceIds.add(instanceId);
      reserveRootIds.add(rootId);
      reserves.push({
        ownedShip: entry.candidate.ownedShip,
        masterShip: entry.candidate.masterShip,
        role,
      });
      addedForGroup += 1;
    }
  }

  return { selected, reserves };
}

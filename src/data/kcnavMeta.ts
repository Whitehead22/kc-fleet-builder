/**
 * KCNav (TsunKit) High-HQ (HQ >= 115) Veteran Pattern Knowledge Base.
 *
 * Distills real 2025–2026 player telemetry mined from `https://tsunkit.net/nav`
 * into typed, pure lookup structures consumed by the optimizer and UI:
 *   - Tier 1: All 8 Extra Operations (1-5, 1-6, 2-5, 3-5, 4-5, 5-5, 6-5, 7-5)
 *   - Tier 2: High-priority Ranking maps (7-1, 3-2, 6-3, 4-4, 3-4, 4-2, 6-2, 7-4, 7-3, 5-4, 6-4)
 *   - Tier 3: XP-farm / leveling maps (5-2, 5-3, 7-2, 2-2, 2-4, 4-3)
 */

import type { MapId } from '../types/domain';
import type { MasterShip } from './masterData';

export type MapMetaCategory = 'eo' | 'ranking' | 'xp-farm' | 'standard';

export interface MapUseCaseFlags {
  readonly antiInstallation?: 'primary' | 'secondary';
  readonly specialTouch?: 'yamato' | 'nagato' | 'nelson' | 'any';
  readonly aswProfile?: 'full-trio' | 'hybrid-1sonar' | 'cvl-oasw' | 'none';
  readonly nightBattleFocus?: boolean;
  readonly aaciPriority?: 'high' | 'medium' | 'low';
  readonly fastPlusMeta?: boolean;
  readonly allowClMidgetSubOnSubBoss?: boolean;
}

export interface LevelingNodeNote {
  readonly node: string;
  readonly label: string;
  readonly kcnavRuns: number;
  readonly topComps: readonly string[];
  readonly gearPattern: string;
}

export interface MapShipPreference {
  readonly shipIds: readonly number[];
  readonly bonus: number;
  readonly reason: string;
}

export interface ShipEquipPatternProfile {
  readonly shipIds: readonly number[];
  readonly label: string;
  readonly patternSummary: string;
  readonly maps: readonly MapId[];
}

export interface MapMetaProfile {
  readonly mapId: MapId;
  readonly category: MapMetaCategory;
  readonly kcnavSampleRuns: number;
  readonly useCaseFlags: MapUseCaseFlags;
  readonly topKcnavComps: readonly { readonly comp: string; readonly sharePct: number }[];
  readonly mapShipPreferences: readonly MapShipPreference[];
  readonly levelingNodeNotes?: readonly LevelingNodeNote[];
  readonly summary: string;
}

export interface SpecialTouchSetup {
  readonly kind: 'yamato' | 'nagato' | 'nelson' | 'colorado';
  readonly bossFormation: 2 | 4;
  readonly flagshipIndex: number;
  readonly partnerIndices: readonly number[];
  readonly label: string;
}

const BB_TYPES = new Set(['BB', 'FBB', 'BBV']);
const CARRIER_TYPES = new Set(['CV', 'CVL', 'CVB']);
const SUB_TYPES = new Set(['SS', 'SSV']);

// Exact IDs mirroring `vendor/kancolle-replay/js/kcsim.js` canSpecialAttackUnique
const YAMATO_MAIN_IDS = new Set([911, 916]);
const YAMATO_DUO_PARTNERS_FOR_YAMATO = new Set([546, 178, 360, 392, 969, 724]);
const MUSASHI_K2_ID = 546;
const NAGATO_TOUCH_IDS = new Set([541, 573]);
const COLORADO_TOUCH_IDS = new Set([601, 1496, 913, 918]);
const NELSON_TOUCH_IDS = new Set([571, 576, 572, 577]);

export const KCNAV_MAP_META: Partial<Record<MapId, MapMetaProfile>> = {
  // ---------------------------------------------------------------------------
  // TIER 1 — EXTRA OPERATIONS (8/8)
  // ---------------------------------------------------------------------------
  '1-5': {
    mapId: '1-5',
    category: 'eo',
    kcnavSampleRuns: 661592,
    useCaseFlags: { aswProfile: 'full-trio' },
    topKcnavComps: [
      { comp: '1DD 3DE', sharePct: 49.4 },
      { comp: '4DE', sharePct: 25.5 },
      { comp: '1CL 3DE', sharePct: 9.1 },
    ],
    mapShipPreferences: [
      {
        shipIds: [517, 518, 525, 531, 551, 552, 540, 685, 701, 712, 728, 895, 926, 979],
        bonus: 22,
        reason: 'Low-cost DE OASW/sparkling staples dominating 1-5 EO clears',
      },
      {
        shipIds: [689, 920, 628, 629, 692, 726, 737],
        bonus: 18,
        reason: 'Unconditional OASW destroyers with strong 3-piece ASW synergy',
      },
    ],
    summary: '4-ship OASW clear with DE/DD full Sonar + DCP + DC trio for minimal repair/resource cost.',
  },
  '1-6': {
    mapId: '1-6',
    category: 'eo',
    kcnavSampleRuns: 74406,
    useCaseFlags: { aswProfile: 'hybrid-1sonar', aaciPriority: 'high' },
    topKcnavComps: [
      { comp: '1CL 5DD', sharePct: 54.0 },
      { comp: '2CVL 1CL 3DD', sharePct: 9.1 },
      { comp: '1CL 2DD 3DE', sharePct: 5.4 },
    ],
    mapShipPreferences: [
      { shipIds: [668], bonus: 25, reason: 'Yahagi K2B brings opening torpedo + recon + strong shelling' },
      { shipIds: [968, 963, 421, 422, 423, 357], bonus: 24, reason: 'Akizuki-class AACI featured in ~80% of high-HQ clears' },
      { shipIds: [961, 689, 628, 629, 692], bonus: 18, reason: 'Hybrid AACI + OASW escorts for nodes E/F air raids and sub' },
    ],
    summary: 'South torpedo route dominates (54%); high AACI priority (~80% Akizuki-class) with hybrid 1-sonar OASW.',
  },
  '2-5': {
    mapId: '2-5',
    category: 'eo',
    kcnavSampleRuns: 177258,
    useCaseFlags: { aaciPriority: 'medium' },
    topKcnavComps: [
      { comp: '1CV 1CVL 1CL 3DD [Fast]', sharePct: 66.4 },
      { comp: '1CVB 1CVL 1CL 3DD [Fast]', sharePct: 10.9 },
      { comp: '1CA 1CL 4DD [Fast]', sharePct: 5.2 },
    ],
    mapShipPreferences: [
      { shipIds: [668], bonus: 25, reason: 'Top 2-5 CL carrying midget sub + night recon + shelling DA' },
      { shipIds: [560, 888, 883], bonus: 20, reason: 'Fast high-output CVLs driving the 66.4% Fast carrier meta' },
      { shipIds: [968, 963, 961], bonus: 16, reason: 'Veteran 2-5 DD escorts balancing AACI, LoS, and night power' },
    ],
    summary: 'Fast CV/CVB + CVL + CL + 3DD dominates (77.3% combined); requires Cn=1 e33 LoS >= 34.',
  },
  '3-5': {
    mapId: '3-5',
    category: 'eo',
    kcnavSampleRuns: 67413,
    useCaseFlags: { antiInstallation: 'secondary', aaciPriority: 'medium' },
    topKcnavComps: [
      { comp: '1CL 5DD', sharePct: 43.5 },
      { comp: '1AO 3AV 2CL', sharePct: 16.4 },
      { comp: '1AV 5DD', sharePct: 6.7 },
    ],
    mapShipPreferences: [
      { shipIds: [668, 507, 586, 372, 506], bonus: 22, reason: 'Opening-torpedo CL/AV/CAV core leading South & Quasi-South clears' },
      { shipIds: [961, 968, 963, 656], bonus: 16, reason: 'High-survivability DD escorts for South pre-boss torpedo node' },
    ],
    summary: 'South 1CL 5DD leads (43.5%); Hoppo North route uses secondary anti-installation (Type 3 Shells).',
  },
  '4-5': {
    mapId: '4-5',
    category: 'eo',
    kcnavSampleRuns: 170364,
    useCaseFlags: { antiInstallation: 'primary', aswProfile: 'hybrid-1sonar', fastPlusMeta: true },
    topKcnavComps: [
      { comp: '2CVL 1CL 3DD', sharePct: 11.9 },
      { comp: '1CV 1CVL 1CL 3DD', sharePct: 11.5 },
      { comp: '2CV 2CVL 1CAV 1CLT [Fast+]', sharePct: 10.2 },
    ],
    mapShipPreferences: [
      { shipIds: [668, 506], bonus: 26, reason: 'Midget-sub + recon/anti-installation specialists on 4-5' },
      { shipIds: [560, 698, 646, 888, 883], bonus: 22, reason: 'Veteran anti-ground carrier core (Zuihou K2B, Kaga K2/Go, Ryuuhou K2)' },
      { shipIds: [961, 1035, 1040, 951], bonus: 16, reason: 'Anti-installation / DLC-capable DD escorts' },
    ],
    summary: '100% anti-installation veteran meta (90% amphib/DLC, Type 3, anti-ground DBs); Fast+ carrier variant skips C.',
  },
  '5-5': {
    mapId: '5-5',
    category: 'eo',
    kcnavSampleRuns: 71396,
    useCaseFlags: {
      specialTouch: 'yamato',
      aswProfile: 'hybrid-1sonar',
      nightBattleFocus: true,
      aaciPriority: 'medium',
    },
    topKcnavComps: [
      { comp: '1BBV 1BB 1CAV 1CL 2DD', sharePct: 26.9 },
      { comp: '1AO 1BBV 1BB 1CV 2DD', sharePct: 26.4 },
      { comp: '6SS/SSV', sharePct: 14.4 },
    ],
    mapShipPreferences: [
      { shipIds: [911, 916, 546], bonus: 32, reason: 'Yamato/Musashi K2 Touch core powering 60% of high-HQ 5-5 clears' },
      { shipIds: [668, 506, 961, 968, 963], bonus: 20, reason: 'SPF, midget-sub, hybrid OASW, and AACI support' },
      { shipIds: [650, 699, 645], bonus: 18, reason: 'Souya AGB decoy/bulge routing enabler for Central AO route' },
    ],
    summary: '60% Special Touch (Yamato/Musashi Echelon), 80% SPF, 70% Night Recon, 60% hybrid 1-sonar vs boss Re/sub.',
  },
  '6-5': {
    mapId: '6-5',
    category: 'eo',
    kcnavSampleRuns: 67573,
    useCaseFlags: {
      specialTouch: 'any',
      aswProfile: 'hybrid-1sonar',
      nightBattleFocus: true,
      aaciPriority: 'high',
    },
    topKcnavComps: [
      { comp: '2BBV 1CAV 1CL 2DD', sharePct: 39.0 },
      { comp: '1BBV 1BB 1CAV 1CL 2DD', sharePct: 36.1 },
      { comp: '2BBV 2CL 2DD', sharePct: 6.7 },
    ],
    mapShipPreferences: [
      { shipIds: [553, 554], bonus: 30, reason: 'Ise/Hyuuga K2 fighter+Zuiun mules dominate South 6-5 (75%+)' },
      { shipIds: [506, 668], bonus: 24, reason: 'Midget-sub + SPF/recon core (100% midget-sub rate)' },
      { shipIds: [968, 963, 961], bonus: 22, reason: '80% Akizuki-class AACI coverage against double air raids' },
    ],
    summary: 'South 2BBV/1BBV+1BB dominates (75.1%); 80% AACI, 80% Touch flagship potential, 60% hybrid 1-sonar & Night Recon.',
  },
  '7-5': {
    mapId: '7-5',
    category: 'eo',
    kcnavSampleRuns: 77405,
    useCaseFlags: {
      antiInstallation: 'primary',
      specialTouch: 'any',
      aswProfile: 'hybrid-1sonar',
      aaciPriority: 'high',
    },
    topKcnavComps: [
      { comp: '1BBV 1CAV 1CL 3DD', sharePct: 27.6 },
      { comp: '1AV 1CVL 1CAV 1CL 2DD', sharePct: 11.9 },
      { comp: '1BB 1CAV 1CL 3DD', sharePct: 11.7 },
    ],
    mapShipPreferences: [
      { shipIds: [668, 506, 507], bonus: 26, reason: '100% midget-sub + SPF/Type 3 versatility across P1–P3' },
      { shipIds: [553, 554, 911, 916], bonus: 22, reason: 'Air control + Touch powerhouse on P3 boss' },
      { shipIds: [968, 963, 961, 1035, 1040], bonus: 20, reason: '70% Akizuki-class AACI + anti-install DD core' },
    ],
    summary: '70% anti-installation on P2/P3 (Type 3 + amphib/DLC), 100% midget sub, 70% Akizuki AACI, 60% hybrid 1-sonar.',
  },

  // ---------------------------------------------------------------------------
  // TIER 2 — HIGH-PRIORITY RANKING MAPS
  // ---------------------------------------------------------------------------
  '7-1': {
    mapId: '7-1',
    category: 'ranking',
    kcnavSampleRuns: 1471020,
    useCaseFlags: { aswProfile: 'full-trio', allowClMidgetSubOnSubBoss: true },
    topKcnavComps: [
      { comp: '1CL 4DD', sharePct: 99.3 },
      { comp: '1CL 1DD 3DE', sharePct: 0.2 },
    ],
    mapShipPreferences: [
      { shipIds: [623, 668], bonus: 28, reason: '88% of high-HQ 7-1 clears run midget-sub CL (Yuubari K2T / Yahagi K2B)' },
      { shipIds: [961, 968, 656, 963, 951], bonus: 20, reason: 'High-evasion OASW/surface DD escorts for node G' },
    ],
    levelingNodeNotes: [
      {
        node: 'K (Boss)',
        label: '7-1 Boss Loop (Senka + XP)',
        kcnavRuns: 1471020,
        topComps: ['1CL 4DD (99.3%)'],
        gearPattern: '4–5 slot CL carries Midget Sub + Sonar/DCP; DDs run OASW + 1–2 surface guns/radars.',
      },
    ],
    summary: '99.3% 1CL 4DD; #1 Senka/XP loop. 88% equip a Midget Sub on 4/5-slot CL even on this sub-boss map.',
  },
  '3-2': {
    mapId: '3-2',
    category: 'ranking',
    kcnavSampleRuns: 1182345,
    useCaseFlags: { fastPlusMeta: true },
    topKcnavComps: [
      { comp: '1CL 5DD [Fast+]', sharePct: 78.9 },
      { comp: '1AO 1CL 4DD [Fast+]', sharePct: 21.0 },
    ],
    mapShipPreferences: [
      { shipIds: [668], bonus: 26, reason: 'Opening torpedo + Fast+ boiler/turbine flagship staple' },
      { shipIds: [951], bonus: 25, reason: 'Amatsukaze K2 innate boiler boost saves 1 main slot at Fast+' },
      { shipIds: [395, 516], bonus: 22, reason: '4-slot Tashkent maintains DA + radar while Fast+' },
      { shipIds: [961, 968, 656, 963], bonus: 16, reason: 'High-firepower Fast+ DD escorts' },
    ],
    levelingNodeNotes: [
      {
        node: 'L (Boss)',
        label: '3-2 Fast+ Senka Loop',
        kcnavRuns: 1182345,
        topComps: ['1CL 5DD [Fast+] (78.9%)', '1AO 1CL 4DD [Fast+] (21.0%)'],
        gearPattern: 'All ships Turbine + Boiler (Fast+); Amatsukaze K2 only needs 1 Boiler in ExSlot.',
      },
    ],
    summary: '100% Fast+ veteran ranking meta; Amatsukaze K2 (+25) and Tashkent (+22) maximize Fast+ slot efficiency.',
  },
  '6-3': {
    mapId: '6-3',
    category: 'ranking',
    kcnavSampleRuns: 298635,
    useCaseFlags: { aswProfile: 'hybrid-1sonar', aaciPriority: 'high' },
    topKcnavComps: [
      { comp: '1AV 1CL 4DD', sharePct: 85.9 },
      { comp: '1CT 1AV 1CL 3DD', sharePct: 11.0 },
    ],
    mapShipPreferences: [
      { shipIds: [507, 586], bonus: 26, reason: 'Mikuma K2T / Nisshin A dominate AV opening-torpedo slot (97% midget sub)' },
      { shipIds: [668, 321], bonus: 22, reason: 'Yahagi K2B / Ooyodo Kai lead 6-3 CL firepower and LoS' },
      { shipIds: [961, 968, 963, 1035, 1040], bonus: 20, reason: '100% hybrid 1-sonar + 53% Akizuki AACI DD escorts' },
    ],
    summary: '85.9% 1AV 1CL 4DD; 100% hybrid 1-sonar on DD escorts, 97% midget sub on AV/CL.',
  },
  '4-4': {
    mapId: '4-4',
    category: 'ranking',
    kcnavSampleRuns: 150810,
    useCaseFlags: { aswProfile: 'hybrid-1sonar' },
    topKcnavComps: [
      { comp: '3CVL 1CL 2DE', sharePct: 13.0 },
      { comp: '2CV 1CVL 1CL 2DE', sharePct: 12.2 },
      { comp: '2CV 1CVL 1CL 2DD', sharePct: 11.2 },
    ],
    mapShipPreferences: [
      { shipIds: [668, 623], bonus: 24, reason: 'Opening torpedo + hybrid ASW CL staples on 4-4' },
      { shipIds: [560, 698, 646, 888, 883], bonus: 20, reason: 'Fast carrier core clearing surface waves before night' },
    ],
    summary: '3-carrier + CL + 2DE/DD ranking sweep; 60% hybrid 1-sonar for sub node C.',
  },
  '3-4': {
    mapId: '3-4',
    category: 'ranking',
    kcnavSampleRuns: 123086,
    useCaseFlags: { aaciPriority: 'high' },
    topKcnavComps: [
      { comp: '1CAV 2CL 3DD', sharePct: 60.6 },
      { comp: '1AV 2CV 2CVL 1CL', sharePct: 13.1 },
      { comp: '2CV 1CVL 1CL 2DD', sharePct: 12.5 },
    ],
    mapShipPreferences: [
      { shipIds: [668, 662, 506], bonus: 26, reason: 'Core 1CAV 2CL light-surface ranking trio (97% midget sub)' },
      { shipIds: [961, 968, 963, 1035, 1040], bonus: 20, reason: '50% Akizuki-class AACI + surface gunfire DD escorts' },
    ],
    summary: '1CAV 2CL 3DD dominates (60.6%); high opening-torpedo & Zuiun density (97% midget sub).',
  },
  '4-2': {
    mapId: '4-2',
    category: 'ranking',
    kcnavSampleRuns: 103291,
    useCaseFlags: { aswProfile: 'hybrid-1sonar' },
    topKcnavComps: [
      { comp: '2CV 1CVL 1CL 2DD', sharePct: 11.2 },
      { comp: '2CVL 1CL 3DD', sharePct: 10.1 },
      { comp: '1CV 1CVL 1CL 3DD', sharePct: 8.2 },
    ],
    mapShipPreferences: [
      { shipIds: [668, 560, 888, 883], bonus: 20, reason: 'Fast ranking carrier/CL regulars' },
      { shipIds: [968, 963, 961], bonus: 16, reason: 'Hybrid sonar & AACI escorts' },
    ],
    summary: 'Flexible 2–3 carrier + CL + 2–3DD ranking/weekly route with 50% hybrid 1-sonar.',
  },
  '6-2': {
    mapId: '6-2',
    category: 'ranking',
    kcnavSampleRuns: 65292,
    useCaseFlags: { specialTouch: 'nelson', aaciPriority: 'medium' },
    topKcnavComps: [
      { comp: '1AV 1BB 1CV 1CAV 2DD', sharePct: 27.5 },
      { comp: '1AV 1BB 1CVB 1CAV 2DD', sharePct: 8.5 },
      { comp: '1BB 1CV 1CAV 1CLT 2DD', sharePct: 7.1 },
    ],
    mapShipPreferences: [
      { shipIds: [506, 507], bonus: 25, reason: 'Mogami K2T + Mikuma K2T opening-torpedo & SB synergy' },
      { shipIds: [571, 576, 572, 577], bonus: 24, reason: 'Nelson/Rodney Touch flagship meta for node K boss' },
      { shipIds: [968, 963], bonus: 18, reason: 'Akizuki-class AACI protecting carriers/BB' },
    ],
    summary: '1AV 1BB 1CV 1CAV 2DD leads (27.5%) with Nelson/Rodney Touch and double K2T cruisers.',
  },
  '7-4': {
    mapId: '7-4',
    category: 'ranking',
    kcnavSampleRuns: 52772,
    useCaseFlags: { aswProfile: 'full-trio', aaciPriority: 'high' },
    topKcnavComps: [
      { comp: '2CVL 1CL 3DD', sharePct: 30.3 },
      { comp: '1BBV 1CVL 1CL 3DD', sharePct: 17.6 },
      { comp: '1BBV 1CVL 1CL 2DD 1DE', sharePct: 11.8 },
    ],
    mapShipPreferences: [
      { shipIds: [883, 554], bonus: 26, reason: 'Ryuuhou K2E + Hyuuga K2 bring ASW planes, SPF, and strong shelling' },
      { shipIds: [597, 696, 968, 963], bonus: 24, reason: 'Atlanta / Akizuki-class AACI featured in 62% of clears' },
      { shipIds: [395, 516, 961, 668], bonus: 20, reason: '4-slot DD/CL balancing ASW, TCI, and air radar' },
    ],
    summary: '62% AACI, 55% full ASW trio (88% hybrid), 47% SPF; 2CVL/1BBV+1CVL lead.',
  },
  '7-3': {
    mapId: '7-3',
    category: 'ranking',
    kcnavSampleRuns: 42854,
    useCaseFlags: {},
    topKcnavComps: [
      { comp: '1CAV 1CA 1CL 1DD', sharePct: 22.0 },
      { comp: '1AV 2CA 3DD', sharePct: 21.8 },
      { comp: '1AV 1CAV 1CA 1DD', sharePct: 16.3 },
    ],
    mapShipPreferences: [
      { shipIds: [65, 268, 194], bonus: 35, reason: 'Haguro routing key for P2 shortest route' },
      { shipIds: [471, 476], bonus: 35, reason: 'Kamikaze routing key for P2 shortest route' },
      { shipIds: [64, 267, 193], bonus: 25, reason: 'Ashigara historical bonus & P2 routing partner' },
      { shipIds: [506, 507, 668], bonus: 20, reason: 'Midget-sub CAV/AV/CL firepower' },
    ],
    summary: 'Historical Haguro + Kamikaze (+ Ashigara) routing anchors P2 shortest 4–6 ship fleets.',
  },
  '5-4': {
    mapId: '5-4',
    category: 'ranking',
    kcnavSampleRuns: 19654,
    useCaseFlags: { nightBattleFocus: true },
    topKcnavComps: [
      { comp: '3CA 1CL 2DD', sharePct: 17.5 },
      { comp: '1BBV 1CAV 1CL 3DD', sharePct: 17.3 },
      { comp: '2FBB 1CL 3DD', sharePct: 8.5 },
    ],
    mapShipPreferences: [
      { shipIds: [506, 668, 623, 553], bonus: 24, reason: 'Core 5-4 night-battle & midget-sub ranking ships' },
      { shipIds: [961, 498, 463], bonus: 16, reason: 'Night-combat DD escorts' },
    ],
    summary: 'Night-battle focus (53% Night Recon, 52% Star Shell); 97% midget sub on capable cruisers.',
  },
  '6-4': {
    mapId: '6-4',
    category: 'ranking',
    kcnavSampleRuns: 10376,
    useCaseFlags: {
      antiInstallation: 'primary',
      specialTouch: 'nagato',
      aaciPriority: 'medium',
    },
    topKcnavComps: [
      { comp: '1BBV 2CL 3DD', sharePct: 27.6 },
      { comp: '1BBV 1CV 1CAV 1CL 2DD', sharePct: 16.7 },
      { comp: '1AV 2BB 1CAV 2DD', sharePct: 7.1 },
    ],
    mapShipPreferences: [
      { shipIds: [623, 506, 553, 488, 750], bonus: 26, reason: 'Left-start anti-installation + midget-sub specialists' },
      { shipIds: [541, 573], bonus: 24, reason: 'Nagato/Mutsu Touch clears right-start/AV-anchored 6-4' },
      { shipIds: [445, 450, 968, 963], bonus: 18, reason: 'Akitsushima AV routing & Akizuki-class AACI' },
    ],
    summary: '100% anti-installation (AmphibTank, DLC tanks, WG42, Type 3) + Nagato/Mutsu Touch option.',
  },

  // ---------------------------------------------------------------------------
  // TIER 3 — XP-FARM / LEVELING MAPS
  // ---------------------------------------------------------------------------
  '5-2': {
    mapId: '5-2',
    category: 'xp-farm',
    kcnavSampleRuns: 497643,
    useCaseFlags: { aswProfile: 'hybrid-1sonar', aaciPriority: 'high' },
    topKcnavComps: [
      { comp: '2FBB 2CVB 2DD', sharePct: 18.7 },
      { comp: '1FBB 2CVB 1CAV 2DD', sharePct: 16.9 },
      { comp: '1FBB 2CVB 1CL 2DD', sharePct: 11.9 },
    ],
    mapShipPreferences: [
      { shipIds: [110, 288, 461, 466], bonus: 35, reason: 'Shoukaku unlocks CarDiv 5 shortest boss route' },
      { shipIds: [111, 112, 462, 467], bonus: 35, reason: 'Zuikaku unlocks CarDiv 5 shortest boss route' },
      { shipIds: [506, 968, 963], bonus: 20, reason: 'High-value CAV/AACI escorts (65% Akizuki-class rate)' },
    ],
    levelingNodeNotes: [
      {
        node: 'C (Air Raid)',
        label: '5-2C Air-Raid XP & Sparkling',
        kcnavRuns: 443786,
        topComps: ['1SS (10.8%)', '1CV (8.3%)', '1AV 2CV 2CVL 1DD (5.8%)'],
        gearPattern: 'Zero-ammo air-raid node: stack CDMG/AA guns on trainees or solo-SS/CV.',
      },
    ],
    summary: 'CarDiv 5 (Shoukaku/Zuikaku) anchors boss routing (65% AACI); node C is the #1 air-raid XP/sparkling node.',
  },
  '5-3': {
    mapId: '5-3',
    category: 'xp-farm',
    kcnavSampleRuns: 252819,
    useCaseFlags: { nightBattleFocus: true },
    topKcnavComps: [
      { comp: '2CAV 3CA 1CL [Fast]', sharePct: 17.3 },
      { comp: '2FBB 1CAV 1CL 2DD [Fast]', sharePct: 11.0 },
      { comp: '2CAV 1CL 3DD [Fast]', sharePct: 9.0 },
    ],
    mapShipPreferences: [
      { shipIds: [506, 668, 503, 504, 623], bonus: 24, reason: 'Fast cruiser/CL night-battle core (88% Night Recon, 78% midget sub)' },
      { shipIds: [961, 656, 662], bonus: 18, reason: 'High-night-power DD/CL escorts' },
    ],
    levelingNodeNotes: [
      {
        node: 'P (Night)',
        label: '5-3P Night XP Leveling',
        kcnavRuns: 235860,
        topComps: ['1CL 5DD (30.7%)', '6DD (9.2%)', '1CLT 1CL 4DD (5.2%)'],
        gearPattern: 'Night DA + Night Recon + Star Shell + Damecon (38%) on fragile trainees.',
      },
    ],
    summary: 'Heavy night-battle focus (88% Night Recon, 48% Star Shell); node P is the premier night XP leveling node.',
  },
  '7-2': {
    mapId: '7-2',
    category: 'xp-farm',
    kcnavSampleRuns: 48974,
    useCaseFlags: { aswProfile: 'cvl-oasw', nightBattleFocus: true, aaciPriority: 'high' },
    topKcnavComps: [
      { comp: 'P1: 2CVL 3DE', sharePct: 68.8 },
      { comp: 'P2: 1CV 1CVL 1CAV 1CL 2DD', sharePct: 23.6 },
      { comp: 'P2: 1FBB 1CV 1CVL 1CAV 2DD', sharePct: 9.0 },
    ],
    mapShipPreferences: [
      { shipIds: [560, 536, 529, 889, 888, 883], bonus: 26, reason: 'OASW CVL staples dominating 7-2 P1 leveling (68.8% 2CVL 3DE)' },
      { shipIds: [506, 668, 968, 963], bonus: 22, reason: 'P2 boss midget-sub + AACI (68%) + Night Recon (60%)' },
    ],
    levelingNodeNotes: [
      {
        node: 'G (P1 ASW)',
        label: '7-2G P1 ASW Leveling',
        kcnavRuns: 30150,
        topComps: ['2CVL 3DE (68.8%)', '1CVL 3DD (7.2%)'],
        gearPattern: 'CVL runs TB/DB/Saiun (or ASW planes on Ryuuhou K2E); DEs run Sonar + DCP.',
      },
    ],
    summary: 'P1 node G is the premier 2CVL 3DE ASW leveling loop; P2 uses 68% AACI & 60% Night Recon.',
  },
  '2-2': {
    mapId: '2-2',
    category: 'xp-farm',
    kcnavSampleRuns: 81277,
    useCaseFlags: {},
    topKcnavComps: [
      { comp: '1AV 2CVL 1CL 2DE', sharePct: 15.6 },
      { comp: '1AV 1CL 4DD', sharePct: 10.0 },
      { comp: '1AV 2CVL 1DD 2DE', sharePct: 7.8 },
    ],
    mapShipPreferences: [
      { shipIds: [507, 586], bonus: 26, reason: 'Mikuma K2T / Nisshin A carry 98% midget-sub rate on 2-2' },
      { shipIds: [668, 560, 888], bonus: 18, reason: 'Fast opening-strike sweepers for Bauxite/daily farming' },
    ],
    summary: 'Cheap AV-anchored transport/bauxite/XP loop (98% midget sub, 63% Saiun).',
  },
  '2-4': {
    mapId: '2-4',
    category: 'xp-farm',
    kcnavSampleRuns: 28932,
    useCaseFlags: { aaciPriority: 'high' },
    topKcnavComps: [
      { comp: '1CAV 1CL 4DD', sharePct: 26.4 },
      { comp: '2CV 1CVL 1CL 2DD', sharePct: 9.9 },
      { comp: '2CVL 1CAV 1CL 2DD', sharePct: 8.1 },
    ],
    mapShipPreferences: [
      { shipIds: [668, 506], bonus: 24, reason: 'Top 2-4 midget-sub CL/CAV duo (88% midget sub)' },
      { shipIds: [968, 963], bonus: 20, reason: '57% Akizuki-class AACI coverage' },
    ],
    summary: 'Light 1CAV 1CL 4DD guaranteed route leads (26.4%) with 88% midget sub and 57% AACI.',
  },
  '4-3': {
    mapId: '4-3',
    category: 'xp-farm',
    kcnavSampleRuns: 17992,
    useCaseFlags: { antiInstallation: 'secondary', aswProfile: 'hybrid-1sonar' },
    topKcnavComps: [
      { comp: '2CVL 1CL 3DD', sharePct: 54.9 },
      { comp: '1CV 1CVL 2CA 2DD', sharePct: 9.4 },
      { comp: '2BBV 1CL 3DD', sharePct: 3.1 },
    ],
    mapShipPreferences: [
      { shipIds: [668, 560, 888, 883], bonus: 22, reason: '2CVL + CL opening-strike core (54.9% share)' },
      { shipIds: [498, 394, 961], bonus: 18, reason: 'Hybrid sonar / anti-installation DD escorts' },
    ],
    summary: '2CVL 1CL 3DD dominates (54.9%) with 80% midget sub, 60% hybrid 1-sonar, and secondary Type 3 support.',
  },
};

export const SHIP_EQUIP_PATTERNS: readonly ShipEquipPatternProfile[] = [
  {
    shipIds: [668],
    label: 'Yahagi Kai Ni B',
    patternSummary: '2x Main Gun + Midget Sub + Recon/NRecon/SPF | Ex: Air Radar / Lookout / T34 (Fast+ uses Boiler + DeckPers | Ex: Turbine)',
    maps: ['1-6', '2-5', '3-2', '3-4', '4-2', '4-3', '4-4', '4-5', '5-3', '5-4', '5-5', '6-3', '6-5', '7-1', '7-4', '7-5'],
  },
  {
    shipIds: [506, 507],
    label: 'Mogami / Mikuma Kai Ni Toku',
    patternSummary: '2x Main Gun + Zuiun/SPF/NRecon + Midget Sub | Ex: Type 3 Shell (install maps) / Lookout / Air Radar',
    maps: ['2-2', '2-4', '3-4', '3-5', '4-5', '5-2', '5-3', '5-4', '5-5', '6-2', '6-3', '6-4', '6-5', '7-2', '7-3', '7-5'],
  },
  {
    shipIds: [553, 554],
    label: 'Ise / Hyuuga Kai Ni',
    patternSummary: '2x Main Gun + Fighters / Zuiuns / ASW Planes + AP Shell (Type 3 / Bulge / AA Gun in ExSlot)',
    maps: ['5-4', '6-4', '6-5', '7-4', '7-5'],
  },
  {
    shipIds: [911, 916, 546],
    label: 'Yamato / Musashi Kai Ni',
    patternSummary: '2x Large Gun + AP Shell + SPF/Recon + SB/NRecon | Ex: 15m Duplex Air Radar (Touch flagship, Echelon)',
    maps: ['5-5', '7-5'],
  },
  {
    shipIds: [963, 968],
    label: 'Akizuki / Hatsuzuki Kai Ni',
    patternSummary: '2x 10cm+AAFD + Air Radar + Hybrid Sonar (or DCP/DC on sub-boss maps) in 4 slots',
    maps: ['1-6', '2-5', '4-2', '5-2', '6-3', '6-5', '7-1', '7-2', '7-4', '7-5'],
  },
  {
    shipIds: [623],
    label: 'Yuubari Kai Ni Toku',
    patternSummary: '5-slot specialist: Midget Sub + Sonar/DCP/Anti-Install + Radar in slot 5 (onlyEquip [12,21,43])',
    maps: ['4-4', '5-3', '5-4', '6-4', '7-1'],
  },
  {
    shipIds: [961],
    label: 'Shigure Kai San',
    patternSummary: '4-slot flexible DD: 2–3x Main Gun or Torp CI + Hybrid Sonar + Air Radar/Amphib Tank',
    maps: ['1-6', '2-5', '3-2', '3-4', '3-5', '4-3', '4-5', '5-5', '6-2', '6-3', '6-5', '7-1', '7-4', '7-5'],
  },
];

export function getMapMetaProfile(mapId: MapId): MapMetaProfile | undefined {
  return KCNAV_MAP_META[mapId];
}

export function getMapShipMetaBonus(
  mapId: MapId,
  masterShipId: number,
  baseRootId?: number,
): number {
  const profile = KCNAV_MAP_META[mapId];
  if (!profile) return 0;

  let bestBonus = 0;
  for (const pref of profile.mapShipPreferences) {
    const matched =
      pref.shipIds.includes(masterShipId) ||
      (baseRootId !== undefined && pref.shipIds.includes(baseRootId));
    if (matched && pref.bonus > bestBonus) {
      bestBonus = pref.bonus;
    }
  }
  return bestBonus;
}

export function isAntiInstallationMap(
  mapId: MapId,
  phase?: number,
): 'primary' | 'secondary' | false {
  if (mapId === '7-5') {
    return phase === 1 ? false : 'primary';
  }
  const flag = KCNAV_MAP_META[mapId]?.useCaseFlags.antiInstallation;
  return flag ?? false;
}

/**
 * Detects whether a 6-ship single fleet qualifies for a Battleship Special Attack
 * ("Touch") matching `vendor/kancolle-replay/js/kcsim.js` `canSpecialAttackUnique`.
 */
export function detectSpecialTouchSetup(
  ships: readonly MasterShip[],
): SpecialTouchSetup | null {
  const nonSubIndices: number[] = [];
  for (let i = 0; i < ships.length; i += 1) {
    if (!SUB_TYPES.has(ships[i]!.type.toUpperCase())) {
      nonSubIndices.push(i);
    }
  }
  if (nonSubIndices.length < 6) return null;

  // 1. Yamato / Musashi Touch (Echelon, formation 4) — prefer Yamato as flagship over Musashi
  for (let i = 0; i < ships.length; i += 1) {
    const s = ships[i]!;
    if (!YAMATO_MAIN_IDS.has(s.id)) continue;
    const partnerIdx = ships.findIndex(
      (p, idx) => idx !== i && YAMATO_DUO_PARTNERS_FOR_YAMATO.has(p.id),
    );
    if (partnerIdx >= 0) {
      return {
        kind: 'yamato',
        bossFormation: 4,
        flagshipIndex: i,
        partnerIndices: [partnerIdx],
        label: `Yamato Touch (${s.name} + ${ships[partnerIdx]!.name}, Echelon)`,
      };
    }
  }
  for (let i = 0; i < ships.length; i += 1) {
    const s = ships[i]!;
    if (s.id !== MUSASHI_K2_ID) continue;
    const partnerIdx = ships.findIndex((p, idx) => idx !== i && YAMATO_MAIN_IDS.has(p.id));
    if (partnerIdx >= 0) {
      return {
        kind: 'yamato',
        bossFormation: 4,
        flagshipIndex: i,
        partnerIndices: [partnerIdx],
        label: `Musashi Touch (${s.name} + ${ships[partnerIdx]!.name}, Echelon)`,
      };
    }
  }

  // 2. Nagato / Mutsu Touch (Echelon, formation 4)
  for (let i = 0; i < ships.length; i += 1) {
    const s = ships[i]!;
    const isNagato =
      NAGATO_TOUCH_IDS.has(s.id) || s.attackSpecial === 101 || s.attackSpecial === 102;
    if (!isNagato) continue;
    const partnerIdx = ships.findIndex(
      (p, idx) => idx !== i && BB_TYPES.has(p.type.toUpperCase()),
    );
    if (partnerIdx >= 0) {
      return {
        kind: 'nagato',
        bossFormation: 4,
        flagshipIndex: i,
        partnerIndices: [partnerIdx],
        label: `Nagato-class Touch (${s.name} + ${ships[partnerIdx]!.name}, Echelon)`,
      };
    }
  }

  // 3. Colorado / Maryland Touch (Echelon, formation 4)
  for (let i = 0; i < ships.length; i += 1) {
    const s = ships[i]!;
    const isColorado = COLORADO_TOUCH_IDS.has(s.id) || s.attackSpecial === 103;
    if (!isColorado) continue;
    const bbPartners: number[] = [];
    for (let j = 0; j < ships.length; j += 1) {
      if (j !== i && BB_TYPES.has(ships[j]!.type.toUpperCase())) {
        bbPartners.push(j);
        if (bbPartners.length === 2) break;
      }
    }
    if (bbPartners.length === 2) {
      return {
        kind: 'colorado',
        bossFormation: 4,
        flagshipIndex: i,
        partnerIndices: bbPartners,
        label: `Colorado-class Touch (${s.name}, Echelon)`,
      };
    }
  }

  // 4. Nelson / Rodney Touch (Double Line, formation 2; slots 2 and 4 must be non-CV/non-sub)
  for (let i = 0; i < ships.length; i += 1) {
    const s = ships[i]!;
    const isNelson = NELSON_TOUCH_IDS.has(s.id) || s.attackSpecial === 100;
    if (!isNelson) continue;
    const nonCvNonSub: number[] = [];
    for (let j = 0; j < ships.length; j += 1) {
      if (j === i) continue;
      const t = ships[j]!.type.toUpperCase();
      if (!CARRIER_TYPES.has(t) && !SUB_TYPES.has(t)) {
        nonCvNonSub.push(j);
      }
    }
    if (nonCvNonSub.length >= 2) {
      return {
        kind: 'nelson',
        bossFormation: 2,
        flagshipIndex: i,
        partnerIndices: [nonCvNonSub[0]!, nonCvNonSub[1]!],
        label: `Nelson Touch (${s.name}, Double Line)`,
      };
    }
  }

  return null;
}

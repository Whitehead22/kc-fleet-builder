/**
 * Realistic mock player arsenal fixtures for unit tests and UI demo mode.
 * Master ship and equipment IDs correspond to real KanColle IDs.
 */

/** KC3Kai `.kc3` profile export using object-map collections (`x<id>` keys). */
export const MOCK_KC3_PROFILE_MAP = {
  player: {
    id: 1048576,
    name: 'Admiral Demo',
    level: 118,
    hq: 118,
  },
  ships: {
    x101: {
      rosterId: 101,
      masterId: 145, // Shigure Kai Ni (DD)
      level: 99,
      lk: [58, 79],
      mod: [0, 0, 0, 0, 8, 2, 4],
      items: [1001, 1002, 1003, -1],
      ex_item: 1004,
      morale: 52,
      sally: 1,
    },
    x102: {
      rosterId: 102,
      masterId: 200, // Abukuma Kai Ni (CL)
      level: 98,
      lk: [20, 69],
      mod: [0, 0, 0, 0, 0, 1, 0],
      items: [1005, 1006, 1007, -1],
      ex_item: -1, // Ex-slot unlocked, empty
      morale: 49,
      sally: 0,
    },
    x103: {
      rosterId: 103,
      masterId: 466, // Zuikaku Kai Ni (CV)
      level: 124,
      lk: [42, 99],
      mod: [0, 0, 0, 0, 2, 0, 0],
      items: [1008, 1009, 1010, 1011],
      ex_item: 0, // Ex-slot locked
      morale: 85,
    },
    x104: {
      rosterId: 104,
      masterId: 591, // Kongou Kai Ni C (FBB)
      level: 112,
      lk: [24, 98],
      mod: [0, 0, 0, 0, 0, 2, 0],
      items: [1012, 1013, 1014, 1015],
      ex_item: -1,
      morale: 49,
      sally: 2,
    },
    x105: {
      rosterId: 105,
      masterId: 428, // Maya Kai Ni (CA)
      level: 96,
      lk: [18, 69],
      mod: [0, 0, 0, 0, 4, 0, 0],
      items: [1016, 1017, 1018, 1019],
      ex_item: 1020,
      morale: 49,
    },
    x106: {
      rosterId: 106,
      masterId: 119, // Kitakami Kai Ni (CLT)
      level: 115,
      lk: [50, 79],
      mod: [0, 0, 0, 0, 20, 0, 0],
      items: [1021, 1022, 1023, -1],
      ex_item: 0,
      morale: 61,
    },
  },
  gears: {
    x1001: { itemId: 1001, masterId: 63, stars: 10, ace: 0, lock: 1 }, // 12.7cm Twin Gun Model B Kai 2
    x1002: { itemId: 1002, masterId: 58, stars: 6, ace: 0, lock: 1 }, // 61cm Quintuple (Oxygen) Torpedo
    x1003: { itemId: 1003, masterId: 47, stars: 4, ace: 0, lock: 1 }, // Type 3 Active SONAR
    x1004: { itemId: 1004, masterId: 173, stars: 0, ace: 0, lock: 1 }, // Bofors 40mm Quadruple Autocannon
    x1005: { itemId: 1005, masterId: 41, stars: 0, ace: 0, lock: 1 }, // Kouhyouteki
    x1006: { itemId: 1006, masterId: 58, stars: 9, ace: 0, lock: 1 }, // 61cm Quintuple Torpedo
    x1007: { itemId: 1007, masterId: 58, stars: 9, ace: 0, lock: 1 }, // 61cm Quintuple Torpedo
    x1008: { itemId: 1008, masterId: 53, stars: 0, ace: 7, lock: 1 }, // Reppuu (601 Air Group)
    x1009: { itemId: 1009, masterId: 144, stars: 2, ace: 7, lock: 1 }, // Tenzan Model 12 (Tomonaga)
    x1010: { itemId: 1010, masterId: 99, stars: 0, ace: 7, lock: 1 }, // Suisei (Egusa Squadron)
    x1011: { itemId: 1011, masterId: 54, stars: 0, ace: 7, lock: 1 }, // Saiun
    x1012: { itemId: 1012, masterId: 103, stars: 9, ace: 0, lock: 1 }, // Prototype 35.6cm Triple Gun
    x1013: { itemId: 1013, masterId: 103, stars: 9, ace: 0, lock: 1 }, // Prototype 35.6cm Triple Gun
    x1014: { itemId: 1014, masterId: 102, stars: 4, ace: 7, lock: 1 }, // Type 98 Recon Seaplane (Night Scout)
    x1015: { itemId: 1015, masterId: 116, stars: 6, ace: 0, lock: 1 }, // Type 1 Armor Piercing Shell
    x1016: { itemId: 1016, masterId: 50, stars: 7, ace: 0, lock: 1 }, // 20.3cm (No.3) Twin Gun
    x1017: { itemId: 1017, masterId: 122, stars: 10, ace: 0, lock: 1 }, // 10cm Twin High-angle Gun + AAFD
    x1018: { itemId: 1018, masterId: 89, stars: 4, ace: 0, lock: 1 }, // Type 21 Air Radar Kai
    x1019: { itemId: 1019, masterId: 131, stars: 0, ace: 0, lock: 1 }, // 25mm Triple Autocannon (CD)
    x1020: { itemId: 1020, masterId: 173, stars: 0, ace: 0, lock: 1 }, // Bofors 40mm
    x1021: { itemId: 1021, masterId: 41, stars: 0, ace: 0, lock: 1 }, // Kouhyouteki
    x1022: { itemId: 1022, masterId: 58, stars: 10, ace: 0, lock: 1 }, // 61cm Quintuple Torpedo
    x1023: { itemId: 1023, masterId: 58, stars: 10, ace: 0, lock: 1 }, // 61cm Quintuple Torpedo
  },
} as const;

/** KC3Kai `.kc3` profile export using array collections and API-style fields. */
export const MOCK_KC3_PROFILE_ARRAY = {
  player: {
    hq: 105,
  },
  ships: [
    {
      api_id: 201,
      api_ship_id: 144, // Yuudachi Kai Ni
      api_lv: 94,
      api_lucky: [20, 69],
      api_kyouka: [0, 0, 0, 0, 0, 0, 2],
      api_slot: [2001, 2002, -1, -1],
      api_slot_ex: 0,
      api_cond: 49,
      api_sally_area: 0,
    },
    {
      api_id: 202,
      api_ship_id: 411, // Fusou Kai Ni
      api_lv: 92,
      api_lucky: [15, 79],
      api_kyouka: [0, 0, 0, 0, 2, 1, 0],
      api_slot: [2003, 2004, 2005, 2006],
      api_slot_ex: -1,
      api_cond: 72,
      api_sally_area: 3,
    },
  ],
  items: [
    { api_id: 2001, api_slotitem_id: 122, api_level: 10, api_alv: 0, api_locked: 1 },
    { api_id: 2002, api_slotitem_id: 122, api_level: 9, api_alv: 0, api_locked: 1 },
    { api_id: 2003, api_slotitem_id: 104, api_level: 6, api_alv: 0, api_locked: 1 },
    { api_id: 2004, api_slotitem_id: 104, api_level: 6, api_alv: 0, api_locked: 1 },
    { api_id: 2005, api_slotitem_id: 116, api_level: 6, api_alv: 0, api_locked: 1 },
    { api_id: 2006, api_slotitem_id: 79, api_level: 0, api_alv: 7, api_locked: 1 },
  ],
} as const;

/** FleetAnalysis short-key ships export array (`id/lv/st/exp/ex/sp`). */
export const MOCK_FLEET_ANALYSIS_SHIPS_SHORT = [
  { id: 145, lv: 99, st: [0, 0, 0, 0, 8, 2, 4], exp: [1000000, 0, 0], ex: 1, sp: 1 },
  { id: 200, lv: 98, st: [0, 0, 0, 0, 0, 1, 0], exp: [940000, 0, 0], ex: 1, sp: 0 },
  { id: 466, lv: 120, st: [0, 0, 0, 0, 0, 0, 0], exp: [1800000, 0, 0], ex: 0, sp: 0 },
  { id: 591, lv: 110, st: [0, 0, 0, 0, 0, 2, 0], exp: [1420000, 0, 0], ex: 1, sp: 2 },
] as const;

/** FleetAnalysis short-key equipment export array (`id/lv/alv`). */
export const MOCK_FLEET_ANALYSIS_ITEMS_SHORT = [
  { id: 63, lv: 10 },
  { id: 58, lv: 9 },
  { id: 53, lv: 0, alv: 7 },
  { id: 144, lv: 2, alv: 7 },
  { id: 47, lv: 4 },
] as const;

/** Combined FleetAnalysis export object (`{ hqLevel, ships, items }`). */
export const MOCK_FLEET_ANALYSIS_COMBINED = {
  hqLevel: 115,
  ships: MOCK_FLEET_ANALYSIS_SHIPS_SHORT,
  items: MOCK_FLEET_ANALYSIS_ITEMS_SHORT,
} as const;

/** FleetAnalysis API-key ships export array (`api_ship_id/api_lv/api_kyouka/api_slot_ex/api_sally_area`). */
export const MOCK_FLEET_ANALYSIS_SHIPS_API = [
  {
    api_id: 301,
    api_ship_id: 541, // Nagato Kai Ni
    api_lv: 130,
    api_kyouka: [0, 0, 0, 0, 12, 2, 0],
    api_slot: [3001, 3002, 3003, 3004],
    api_slot_ex: 3005,
    api_cond: 55,
    api_sally_area: 4,
  },
  {
    api_id: 302,
    api_ship_id: 573, // Mutsu Kai Ni
    api_lv: 122,
    api_kyouka: [0, 0, 0, 0, 4, 1, 0],
    api_slot: [3006, 3007, -1, -1],
    api_slot_ex: -1,
    api_sally_area: 0,
  },
] as const;

/** FleetAnalysis API-key equipment export array (`api_slotitem_id/api_level/api_alv`). */
export const MOCK_FLEET_ANALYSIS_ITEMS_API = [
  { api_id: 3001, api_slotitem_id: 276, api_level: 6, api_alv: 0, api_locked: 1 },
  { api_id: 3002, api_slotitem_id: 276, api_level: 6, api_alv: 0, api_locked: 1 },
  { api_id: 3003, api_slotitem_id: 116, api_level: 9, api_alv: 0, api_locked: 1 },
  { api_id: 3004, api_slotitem_id: 102, api_level: 4, api_alv: 7, api_locked: 1 },
  { api_id: 3005, api_slotitem_id: 173, api_level: 0, api_alv: 0, api_locked: 1 },
] as const;

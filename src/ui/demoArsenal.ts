import type {
  OwnedEquipment,
  OwnedShip,
  PlayerArsenal,
} from '../types/domain';

interface DemoShipSeed {
  masterId: number;
  level: number;
  luck: number;
  slots: number;
  hasExSlot: boolean;
  hpMod?: number;
  aswMod?: number;
  morale?: number;
}

interface DemoEquipBatch {
  masterId: number;
  count: number;
  stars?: number;
  ace?: number;
}

const DEMO_SHIP_SEEDS: readonly DemoShipSeed[] = [
  // DD (6)
  { masterId: 144, level: 96, luck: 22, slots: 3, hasExSlot: true }, // Yuudachi Kai 2
  { masterId: 145, level: 98, luck: 55, slots: 3, hasExSlot: true, hpMod: 2, aswMod: 4 }, // Shigure Kai 2
  { masterId: 195, level: 95, luck: 48, slots: 3, hasExSlot: true }, // Ayanami Kai 2
  { masterId: 426, level: 89, luck: 18, slots: 3, hasExSlot: false }, // Fubuki Kai 2
  { masterId: 229, level: 91, luck: 14, slots: 3, hasExSlot: false }, // Shimakaze Kai
  { masterId: 330, level: 92, luck: 12, slots: 3, hasExSlot: true }, // Akizuki Kai

  // DE (2)
  { masterId: 377, level: 76, luck: 45, slots: 3, hasExSlot: false, aswMod: 4 }, // Kunashiri Kai
  { masterId: 524, level: 55, luck: 37, slots: 2, hasExSlot: false }, // Etorofu

  // CL (4)
  { masterId: 200, level: 98, luck: 25, slots: 3, hasExSlot: true, aswMod: 4 }, // Abukuma Kai 2
  { masterId: 141, level: 86, luck: 13, slots: 3, hasExSlot: false }, // Isuzu Kai 2
  { masterId: 158, level: 88, luck: 14, slots: 3, hasExSlot: false }, // Sendai Kai 2
  { masterId: 488, level: 90, luck: 16, slots: 3, hasExSlot: true }, // Yura Kai 2

  // CLT (2)
  { masterId: 119, level: 98, luck: 36, slots: 3, hasExSlot: true }, // Kitakami Kai 2
  { masterId: 118, level: 96, luck: 13, slots: 3, hasExSlot: true }, // Ooi Kai 2

  // CA (2)
  { masterId: 319, level: 94, luck: 42, slots: 4, hasExSlot: true }, // Myoukou Kai 2
  { masterId: 428, level: 95, luck: 16, slots: 4, hasExSlot: true }, // Maya Kai 2

  // CAV (2)
  { masterId: 188, level: 93, luck: 15, slots: 4, hasExSlot: true }, // Tone Kai 2
  { masterId: 189, level: 93, luck: 14, slots: 4, hasExSlot: true }, // Chikuma Kai 2

  // FBB (3)
  { masterId: 149, level: 97, luck: 18, slots: 4, hasExSlot: true }, // Kongou Kai 2
  { masterId: 150, level: 94, luck: 13, slots: 4, hasExSlot: false }, // Hiei Kai 2
  { masterId: 151, level: 96, luck: 44, slots: 4, hasExSlot: true }, // Haruna Kai 2

  // BB (2)
  { masterId: 541, level: 98, luck: 40, slots: 4, hasExSlot: true }, // Nagato Kai 2
  { masterId: 276, level: 87, luck: 6, slots: 4, hasExSlot: false }, // Mutsu Kai

  // BBV (2)
  { masterId: 553, level: 95, luck: 40, slots: 5, hasExSlot: true }, // Ise Kai 2
  { masterId: 411, level: 92, luck: 13, slots: 4, hasExSlot: false }, // Fusou Kai 2

  // CV (4)
  { masterId: 277, level: 93, luck: 12, slots: 4, hasExSlot: true }, // Akagi Kai
  { masterId: 278, level: 95, luck: 12, slots: 4, hasExSlot: true }, // Kaga Kai
  { masterId: 461, level: 96, luck: 20, slots: 4, hasExSlot: true }, // Shoukaku Kai 2
  { masterId: 462, level: 97, luck: 50, slots: 4, hasExSlot: true }, // Zuikaku Kai 2

  // CVL (2)
  { masterId: 157, level: 91, luck: 15, slots: 4, hasExSlot: false }, // Ryuujou Kai 2
  { masterId: 408, level: 93, luck: 41, slots: 4, hasExSlot: true }, // Junyou Kai 2

  // CVB (1)
  { masterId: 156, level: 94, luck: 8, slots: 4, hasExSlot: true }, // Taihou Kai

  // AV (1)
  { masterId: 106, level: 82, luck: 10, slots: 3, hasExSlot: false }, // Chitose A

  // SS (3)
  { masterId: 127, level: 86, luck: 40, slots: 1, hasExSlot: false }, // I-58
  { masterId: 191, level: 84, luck: 12, slots: 1, hasExSlot: false }, // I-19
  { masterId: 128, level: 82, luck: 20, slots: 1, hasExSlot: false }, // I-8

  // AS (1)
  { masterId: 184, level: 75, luck: 20, slots: 3, hasExSlot: false }, // Taigei

  // Phase 5 quest & support additions
  { masterId: 192, level: 92, luck: 20, slots: 4, hasExSlot: true },  // Nachi Kai 2 (CA)
  { masterId: 194, level: 93, luck: 22, slots: 4, hasExSlot: true },  // Haguro Kai 2 (CA)
  { masterId: 464, level: 94, luck: 37, slots: 3, hasExSlot: true },  // Kasumi Kai 2 (DD)
  { masterId: 321, level: 91, luck: 30, slots: 4, hasExSlot: true },  // Ooyodo Kai (CL)
  { masterId: 152, level: 95, luck: 14, slots: 4, hasExSlot: false }, // Kirishima Kai 2 (FBB)
];

const DEMO_EQUIPMENT_BATCHES: readonly DemoEquipBatch[] = [
  // Small Main Guns
  { masterId: 122, count: 6, stars: 6 }, // 10cm Twin HA + AAFD
  { masterId: 63, count: 6, stars: 4 },  // 12.7cm Twin Gun Mount Model B Kai 2
  { masterId: 91, count: 4, stars: 4 },  // 12.7cm Twin HA (Late Model)
  { masterId: 2, count: 4, stars: 0 },   // 12.7cm Twin Gun Mount

  // Medium Main Guns
  { masterId: 50, count: 6, stars: 6 },  // 20.3cm (No.3) Twin Gun Mount
  { masterId: 90, count: 6, stars: 4 },  // 20.3cm (No.2) Twin Gun Mount
  { masterId: 65, count: 4, stars: 4 },  // 15.2cm Twin Gun Mount

  // Large Main Guns
  { masterId: 105, count: 4, stars: 4 }, // Prototype 41cm Triple Gun Mount
  { masterId: 103, count: 4, stars: 6 }, // Prototype 35.6cm Triple Gun Mount
  { masterId: 8, count: 6, stars: 4 },   // 41cm Twin Gun Mount
  { masterId: 7, count: 4, stars: 4 },   // 35.6cm Twin Gun Mount
  { masterId: 9, count: 4, stars: 2 },   // 46cm Triple Gun Mount

  // Secondary Guns
  { masterId: 134, count: 2, stars: 4 }, // OTO 152mm Triple Rapid Fire Gun Mount
  { masterId: 66, count: 3, stars: 0 },  // 8cm High-angle Gun

  // AP & Anti-Air Shells
  { masterId: 116, count: 4, stars: 6 }, // Type 1 AP Shell
  { masterId: 36, count: 4, stars: 4 },  // Type 91 AP Shell
  { masterId: 35, count: 6, stars: 0 },  // Type 3 Shell

  // Torpedoes & Midget Subs
  { masterId: 58, count: 8, stars: 6 },  // 61cm Quintuple (Oxygen) Torpedo Mount
  { masterId: 15, count: 6, stars: 6 },  // 61cm Quadruple (Oxygen) Torpedo Mount
  { masterId: 95, count: 4, stars: 0 },  // Submarine 53cm Bow Torpedo Mount (8 tubes)
  { masterId: 41, count: 5, stars: 0 },  // Type A Kouhyouteki

  // Fighters
  { masterId: 22, count: 8, stars: 0, ace: 7 }, // Prototype Reppuu Late Model
  { masterId: 53, count: 2, stars: 0, ace: 7 }, // Reppuu Model 11
  { masterId: 55, count: 4, stars: 0, ace: 7 }, // Shiden Kai 2
  { masterId: 21, count: 4, stars: 4, ace: 7 }, // Type 0 Fighter Model 52

  // Dive Bombers
  { masterId: 100, count: 2, stars: 0, ace: 7 }, // Suisei (Egusa Squadron)
  { masterId: 57, count: 4, stars: 0, ace: 7 },  // Suisei Model 12A
  { masterId: 24, count: 4, stars: 0, ace: 7 },  // Suisei
  { masterId: 60, count: 2, stars: 0, ace: 7 },  // Type 0 Fighter Model 62 (Fighter-bomber)

  // Torpedo Bombers
  { masterId: 94, count: 2, stars: 0, ace: 7 }, // Tenzan Model 12 (Tomonaga Squadron)
  { masterId: 93, count: 2, stars: 0, ace: 7 }, // Type 97 Torpedo Bomber (Tomonaga Squadron)
  { masterId: 52, count: 6, stars: 0, ace: 7 }, // Ryuusei Kai
  { masterId: 18, count: 6, stars: 0, ace: 7 }, // Ryuusei

  // Scout Planes & Seaplanes
  { masterId: 54, count: 3, stars: 0, ace: 7 },  // Saiun
  { masterId: 59, count: 6, stars: 4, ace: 7 },  // Type 0 Observation Seaplane
  { masterId: 25, count: 6, stars: 4, ace: 7 },  // Type 0 Reconnaissance Seaplane
  { masterId: 102, count: 2, stars: 0, ace: 7 }, // Type 98 Reconnaissance Seaplane (Night Recon)
  { masterId: 26, count: 4, stars: 4, ace: 7 },  // Zuiun
  { masterId: 80, count: 2, stars: 0, ace: 7 },  // Zuiun Model 12
  { masterId: 165, count: 3, stars: 4, ace: 7 }, // Type 2 Seaplane Fighter Kai

  // ASW: Sonars & Depth Charges
  { masterId: 149, count: 4, stars: 6 }, // Type 4 Passive Sonar
  { masterId: 47, count: 6, stars: 6 },  // Type 3 Active Sonar
  { masterId: 46, count: 4, stars: 4 },  // Type 93 Passive Sonar
  { masterId: 45, count: 6, stars: 4 },  // Type 3 Depth Charge Projector
  { masterId: 226, count: 4, stars: 4 }, // Type 95 Depth Charge

  // Radars
  { masterId: 29, count: 5, stars: 0 },  // Type 33 Surface Radar
  { masterId: 28, count: 4, stars: 4 },  // Type 22 Surface Radar
  { masterId: 106, count: 4, stars: 4 }, // Type 13 Air Radar Kai
  { masterId: 31, count: 4, stars: 0 },  // Type 32 Surface Radar
  { masterId: 30, count: 3, stars: 0 },  // Type 21 Air Radar

  // Turbines & Boilers
  { masterId: 33, count: 6, stars: 0 }, // Improved Kanhon Type Turbine
  { masterId: 34, count: 4, stars: 0 }, // Enhanced Kanhon Type Boiler
  { masterId: 87, count: 2, stars: 0 }, // New Model High Temperature High Pressure Boiler

  // AA Guns & Fire Directors
  { masterId: 40, count: 4, stars: 4 },  // 25mm Triple Autocannon Mount
  { masterId: 84, count: 2, stars: 0 },  // 2cm Flakvierling 38
  { masterId: 121, count: 3, stars: 4 }, // Type 94 Anti-Aircraft Fire Director
  { masterId: 120, count: 2, stars: 0 }, // Type 91 Anti-Aircraft Fire Director

  // Transport, Anti-Installation & Night Gear
  { masterId: 75, count: 10, stars: 0 }, // Drum Canister
  { masterId: 68, count: 5, stars: 4 },  // Daihatsu Landing Craft
  { masterId: 126, count: 3, stars: 0 }, // WG42 (Wurfgerät 42)
  { masterId: 74, count: 2, stars: 4 },  // Searchlight
  { masterId: 101, count: 2, stars: 0 }, // Star Shell
  { masterId: 129, count: 2, stars: 0 }, // Skilled Lookouts

  // Land-Based Air Squadron (LBAS) aircraft
  { masterId: 169, count: 4, stars: 0, ace: 7 }, // Type 1 Land-based Attack Aircraft (r=9)
  { masterId: 180, count: 2, stars: 0, ace: 7 }, // Type 1 Land-based Attack Aircraft Model 22A (r=10)
  { masterId: 186, count: 2, stars: 0, ace: 7 }, // Type 1 Land-based Attack Aircraft Model 34 (r=8)
  { masterId: 187, count: 2, stars: 0, ace: 7 }, // Ginga (r=9)
  { masterId: 225, count: 1, stars: 0, ace: 7 }, // Type 1 Fighter Hayabusa Model II (64th Squadron) (r=7)
  { masterId: 222, count: 2, stars: 0, ace: 7 }, // Type 1 Fighter Hayabusa Model III A (r=6)
  { masterId: 176, count: 2, stars: 0, ace: 7 }, // Type 3 Fighter Hien (r=3)
  { masterId: 312, count: 1, stars: 0, ace: 7 }, // Type 2 Land-based Reconnaissance Aircraft (Skilled) (r=8)
  { masterId: 138, count: 1, stars: 0, ace: 7 }, // Type 2 Large-sized Flying Boat (r=20)
];

/**
 * Generates a realistic mid/end-game admiral arsenal (HQ Lv. 115)
 * with verified master IDs covering Worlds 1-7 fleet archetypes.
 */
export function createDemoArsenal(): PlayerArsenal {
  const ships: OwnedShip[] = DEMO_SHIP_SEEDS.map((seed, index) => ({
    instanceId: 1001 + index,
    masterId: seed.masterId,
    level: seed.level,
    luck: seed.luck,
    hpMod: seed.hpMod ?? 0,
    aswMod: seed.aswMod ?? 0,
    hasExSlot: seed.hasExSlot,
    slotInstanceIds: Array.from({ length: seed.slots }, () => -1),
    morale: seed.morale ?? 49,
  }));

  const equipment: OwnedEquipment[] = [];
  let nextEquipId = 2001;

  for (const batch of DEMO_EQUIPMENT_BATCHES) {
    for (let i = 0; i < batch.count; i++) {
      equipment.push({
        instanceId: nextEquipId++,
        masterId: batch.masterId,
        stars: batch.stars ?? 0,
        ace: batch.ace ?? 0,
        locked: true,
      });
    }
  }

  return {
    hqLevel: 115,
    ships,
    equipment,
    sourceFormat: 'kc3-profile',
    importedAt: new Date().toISOString(),
  };
}

import { describe, expect, it } from 'vitest';
import {
  EQUIP_TYPE,
  calculateFleetFighterPower,
  calculateFleetLosE33,
  calculateFleetSpeed,
  calculateSlotFighterPower,
  canPerformOasw,
  detectAaciTypes,
  interpolateShipStat,
} from './calculators';

describe('interpolateShipStat', () => {
  it('returns base stat at level 0 and maxAt99 at level 99', () => {
    expect(interpolateShipStat(24, 59, 0)).toBe(24);
    expect(interpolateShipStat(24, 59, 99)).toBe(59);
  });

  it('interpolates intermediate levels using integer floor scaling', () => {
    // 24 + floor(((59 - 24) * 50) / 99) = 24 + floor(1750 / 99) = 24 + 17 = 41
    expect(interpolateShipStat(24, 59, 50)).toBe(41);
    // 10 + floor(((49 - 10) * 1) / 99) = 10 + 0 = 10
    expect(interpolateShipStat(10, 49, 1)).toBe(10);
  });

  it('continues linear scaling for married levels above 99', () => {
    // 24 + floor(((59 - 24) * 150) / 99) = 24 + floor(5250 / 99) = 24 + 53 = 77
    expect(interpolateShipStat(24, 59, 150)).toBe(77);
  });

  it('clamps negative levels to 0', () => {
    expect(interpolateShipStat(20, 60, -5)).toBe(20);
  });
});

describe('calculateSlotFighterPower & calculateFleetFighterPower', () => {
  it('computes Reppuu (AA 10) at max proficiency (ace 7) accurately', () => {
    // slot 18: floor(sqrt(18) * 10 + 22 + sqrt(10)) = floor(42.4264 + 25.1623) = 67
    expect(
      calculateSlotFighterPower({
        aa: 10,
        slotSize: 18,
        equipType: EQUIP_TYPE.FIGHTER,
        ace: 7,
      }),
    ).toBe(67);

    // slot 24: floor(sqrt(24) * 10 + 22 + sqrt(10)) = floor(48.9898 + 25.1623) = 74
    expect(
      calculateSlotFighterPower({
        aa: 10,
        slotSize: 24,
        equipType: EQUIP_TYPE.FIGHTER,
        ace: 7,
      }),
    ).toBe(74);
  });

  it('applies improvement stars (+0.2*stars) to Fighters, Seaplane Fighters, and Jets', () => {
    // Fighter AA 10 +10 -> effective AA 12, slot 18, ace 7:
    // floor(sqrt(18) * 12 + 22 + sqrt(10)) = floor(50.9117 + 25.1623) = 76
    expect(
      calculateSlotFighterPower({
        aa: 10,
        slotSize: 18,
        equipType: EQUIP_TYPE.FIGHTER,
        stars: 10,
        ace: 7,
      }),
    ).toBe(76);

    // Seaplane Fighter AA 5 +10 -> effective AA 7, slot 4, ace 7:
    // floor(sqrt(4) * 7 + 22 + sqrt(10)) = floor(14 + 25.1623) = 39
    expect(
      calculateSlotFighterPower({
        aa: 5,
        slotSize: 4,
        equipType: EQUIP_TYPE.SEAPLANE_FIGHTER,
        stars: 10,
        ace: 7,
      }),
    ).toBe(39);

    // Jet Fighter-Bomber AA 6 +10 -> effective AA 8, slot 12, ace 7:
    // floor(sqrt(12) * 8 + 0 + sqrt(10)) = floor(27.7128 + 3.1623) = 30
    expect(
      calculateSlotFighterPower({
        aa: 6,
        slotSize: 12,
        equipType: EQUIP_TYPE.JET_FIGHTER_BOMBER,
        stars: 10,
        ace: 7,
      }),
    ).toBe(30);
  });

  it('applies +0.25*stars only to Dive Bombers with AA > 0 (Fighter-Bombers)', () => {
    // Type 62 Fighter-Bomber: AA 4, +10 -> effective AA 6.5, slot 16, ace 7:
    // floor(4 * 6.5 + sqrt(10)) = floor(26 + 3.1623) = 29
    expect(
      calculateSlotFighterPower({
        aa: 4,
        slotSize: 16,
        equipType: EQUIP_TYPE.DIVE_BOMBER,
        stars: 10,
        ace: 7,
      }),
    ).toBe(29);

    // Pure Dive Bomber (AA 0, +10): no AA improvement bonus, only internal proficiency sqrt(10) = 3
    expect(
      calculateSlotFighterPower({
        aa: 0,
        slotSize: 16,
        equipType: EQUIP_TYPE.DIVE_BOMBER,
        stars: 10,
        ace: 7,
      }),
    ).toBe(3);
  });

  it('computes Seaplane Bomber and Torpedo Bomber proficiency bonuses', () => {
    // Zuiun: AA 2, slot 6, ace 7 -> floor(sqrt(6)*2 + 6 + sqrt(10)) = floor(4.899 + 9.1623) = 14
    expect(
      calculateSlotFighterPower({
        aa: 2,
        slotSize: 6,
        equipType: EQUIP_TYPE.SEAPLANE_BOMBER,
        ace: 7,
      }),
    ).toBe(14);

    // Torpedo Bomber: AA 0, slot 18, ace 7 -> floor(0 + 0 + sqrt(10)) = 3
    expect(
      calculateSlotFighterPower({
        aa: 0,
        slotSize: 18,
        equipType: EQUIP_TYPE.TORPEDO_BOMBER,
        ace: 7,
      }),
    ).toBe(3);
  });

  it('returns 0 for non-air-combat equipment types or 0 slot size', () => {
    expect(
      calculateSlotFighterPower({
        aa: 10,
        slotSize: 0,
        equipType: EQUIP_TYPE.FIGHTER,
        ace: 7,
      }),
    ).toBe(0);
    expect(
      calculateSlotFighterPower({
        aa: 2,
        slotSize: 9,
        equipType: EQUIP_TYPE.RECON_SEAPLANE,
        ace: 7,
      }),
    ).toBe(0);
    expect(
      calculateSlotFighterPower({
        aa: 10,
        slotSize: 12,
        equipType: EQUIP_TYPE.CARRIER_RECON,
        ace: 7,
      }),
    ).toBe(0);
  });

  it('sums all slot fighter powers for a fleet', () => {
    const fleetFp = calculateFleetFighterPower([
      { aa: 10, slotSize: 24, equipType: EQUIP_TYPE.FIGHTER, ace: 7 }, // 74
      { aa: 10, slotSize: 18, equipType: EQUIP_TYPE.FIGHTER, ace: 7 }, // 67
      { aa: 0, slotSize: 18, equipType: EQUIP_TYPE.TORPEDO_BOMBER, ace: 7 }, // 3
      { aa: 0, slotSize: 4, equipType: EQUIP_TYPE.CARRIER_RECON, ace: 7 }, // 0
    ]);
    expect(fleetFp).toBe(144);
  });
});

describe('calculateFleetLosE33', () => {
  it('computes a realistic 2-5 boss fleet e33 (Cn = 1, HQ 120)', () => {
    // 6 ships with baseLoS = 64 each -> 6 * sqrt(64) = 48
    // 2x Recon Seaplane (LoS 6, +0) -> 2 * 1.2 * 6 = 14.4
    // 2x Small Radar (LoS 5, +0) -> 2 * 0.6 * 5 = 6.0
    // 1x Carrier Recon (LoS 9, +0) -> 1 * 1.0 * 9 = 9.0
    // HQ 120 -> ceil(0.4 * 120) = 48
    // Empty slot bonus -> 2 * (6 - 6) = 0
    // Total = 48 + 1 * (14.4 + 6.0 + 9.0) - 48 + 0 = 29.4
    const los = calculateFleetLosE33({
      hqLevel: 120,
      nodeFactor: 1,
      ships: [
        {
          baseLos: 64,
          equips: [
            { los: 6, equipType: EQUIP_TYPE.RECON_SEAPLANE },
            { los: 6, equipType: EQUIP_TYPE.RECON_SEAPLANE },
          ],
        },
        {
          baseLos: 64,
          equips: [{ los: 9, equipType: EQUIP_TYPE.CARRIER_RECON }],
        },
        {
          baseLos: 64,
          equips: [{ los: 5, equipType: EQUIP_TYPE.SMALL_RADAR }],
        },
        {
          baseLos: 64,
          equips: [{ los: 5, equipType: EQUIP_TYPE.SMALL_RADAR }],
        },
        { baseLos: 64, equips: [] },
        { baseLos: 64, equips: [] },
      ],
    });

    expect(los).toBeCloseTo(29.4, 5);
  });

  it('applies equipment improvement bonuses, nodeFactor, and empty-slot bonus', () => {
    // 4 ships, baseLoS = 36 each -> 4 * 6 = 24
    // Recon Seaplane LoS 6 +4 -> 1.2 * (6 + 1.2 * sqrt(4)) = 1.2 * 8.4 = 10.08
    // Small Radar LoS 5 +9 -> 0.6 * (5 + 1.25 * sqrt(9)) = 0.6 * 8.75 = 5.25
    // Large Radar LoS 8 +4 -> 0.6 * (8 + 1.4 * sqrt(4)) = 0.6 * 10.8 = 6.48
    // Seaplane Bomber LoS 6 +4 -> 1.1 * (6 + 1.15 * sqrt(4)) = 1.1 * 8.3 = 9.13
    // Torp Bomber LoS 2 +10 -> 0.8 * (2 + 0) = 1.6
    // Equip sum = 10.08 + 5.25 + 6.48 + 9.13 + 1.6 = 32.54
    // nodeFactor = 2 -> 65.08
    // HQ 101 -> ceil(40.4) = 41
    // Empty slot bonus -> 2 * (6 - 4) = 4
    // Total = 24 + 65.08 - 41 + 4 = 52.08
    const los = calculateFleetLosE33({
      hqLevel: 101,
      nodeFactor: 2,
      ships: [
        {
          baseLos: 36,
          equips: [{ los: 6, equipType: EQUIP_TYPE.RECON_SEAPLANE, stars: 4 }],
        },
        {
          baseLos: 36,
          equips: [{ los: 5, equipType: EQUIP_TYPE.SMALL_RADAR, stars: 9 }],
        },
        {
          baseLos: 36,
          equips: [
            { los: 8, equipType: EQUIP_TYPE.LARGE_RADAR, stars: 4 },
            { los: 6, equipType: EQUIP_TYPE.SEAPLANE_BOMBER, stars: 4 },
          ],
        },
        {
          baseLos: 36,
          equips: [{ los: 2, equipType: EQUIP_TYPE.TORPEDO_BOMBER, stars: 10 }],
        },
      ],
    });

    expect(los).toBeCloseTo(52.08, 5);
  });
});

describe('calculateFleetSpeed', () => {
  it('returns the slowest speed in a mixed fleet', () => {
    expect(calculateFleetSpeed([10, 10, 5, 15])).toEqual({
      speed: 5,
      label: 'Slow',
    });
    expect(calculateFleetSpeed([10, 15, 20])).toEqual({
      speed: 10,
      label: 'Fast',
    });
    expect(calculateFleetSpeed([15, 20, 15])).toEqual({
      speed: 15,
      label: 'Fast+',
    });
    expect(calculateFleetSpeed([20, 20])).toEqual({
      speed: 20,
      label: 'Fastest',
    });
  });

  it('defaults to Slow when given an empty array', () => {
    expect(calculateFleetSpeed([])).toEqual({ speed: 5, label: 'Slow' });
  });
});

describe('canPerformOasw', () => {
  it('returns true for unconditional OASW ships regardless of ASW or sonar', () => {
    const unconditionalIds = [
      141, // Isuzu K2
      478, // Tatsuta K2
      561, // Samuel B. Roberts
      681, // Samuel B. Roberts Kai
      596, // Fletcher
      628, // Fletcher Kai Mod.2
      629, // Fletcher Mk.II
      689, // Johnston Kai
      690, // Fletcher/Johnston variant
      519, // Jervis
      394, // Jervis Kai
      520, // Janus
      893, // Janus Kai
      624, // Yuubari K2D
    ];

    for (const masterId of unconditionalIds) {
      expect(
        canPerformOasw({
          shipType: 'DD',
          masterId,
          displayedAsw: 40,
          hasSonar: false,
        }),
      ).toBe(true);
    }
  });

  it('enforces DE OASW rules (60+ w/ sonar or 75+ w/ 4+ equip ASW)', () => {
    expect(
      canPerformOasw({
        shipType: 'DE',
        displayedAsw: 60,
        hasSonar: true,
      }),
    ).toBe(true);

    expect(
      canPerformOasw({
        shipType: 'DE',
        displayedAsw: 59,
        hasSonar: true,
      }),
    ).toBe(false);

    expect(
      canPerformOasw({
        shipType: 'DE',
        displayedAsw: 75,
        hasSonar: false,
        equipAsw: 4,
        hasDepthCharge: true,
      }),
    ).toBe(true);

    expect(
      canPerformOasw({
        shipType: 'DE',
        displayedAsw: 75,
        hasSonar: false,
        equipAsw: 3,
      }),
    ).toBe(false);
  });

  it('enforces standard 100+ ASW + sonar rule for DD/CL/CLT', () => {
    expect(
      canPerformOasw({
        shipType: 'DD',
        displayedAsw: 100,
        hasSonar: true,
      }),
    ).toBe(true);

    expect(
      canPerformOasw({
        shipType: 'DD',
        displayedAsw: 99,
        hasSonar: true,
      }),
    ).toBe(false);

    // Depth charge alone without sonar does not trigger standard OASW
    expect(
      canPerformOasw({
        shipType: 'DD',
        displayedAsw: 110,
        hasSonar: false,
        hasDepthCharge: true,
      }),
    ).toBe(false);

    expect(
      canPerformOasw({
        shipType: 'BB',
        displayedAsw: 120,
        hasSonar: true,
      }),
    ).toBe(false);
  });

  it('enforces CVL OASW rules for both standard CVLs and escort CVLs', () => {
    // Standard CVL with 100+ ASW, sonar, and ASW bomber
    expect(
      canPerformOasw({
        shipType: 'CVL',
        displayedAsw: 100,
        hasSonar: true,
        hasAswBomber: true,
      }),
    ).toBe(true);

    // Standard CVL with 65+ ASW, sonar, and autogyro/ASW patrol
    expect(
      canPerformOasw({
        shipType: 'CVL',
        displayedAsw: 65,
        hasSonar: true,
        hasAsPatrolOrAutogyro: true,
      }),
    ).toBe(true);

    // CVL without any ASW aircraft cannot OASW
    expect(
      canPerformOasw({
        shipType: 'CVL',
        displayedAsw: 110,
        hasSonar: true,
        hasAswBomber: false,
        hasAsPatrolOrAutogyro: false,
      }),
    ).toBe(false);

    // Escort CVL (Taiyou Kai Ni = 529) at 65+ ASW with ASW bomber (no sonar)
    expect(
      canPerformOasw({
        shipType: 'CVL',
        masterId: 529,
        displayedAsw: 65,
        hasSonar: false,
        hasAswBomber: true,
      }),
    ).toBe(true);
  });
});

describe('detectAaciTypes', () => {
  it('detects Akizuki-class AACI (#1, #2, #3) and general AACI', () => {
    const types = detectAaciTypes({
      shipClass: 54,
      equips: [
        { equipType: EQUIP_TYPE.MAIN_GUN_SMALL, aa: 10, isHighAngle: true, isAafd: true },
        { equipType: EQUIP_TYPE.MAIN_GUN_SMALL, aa: 10, isHighAngle: true, isAafd: true },
        { equipType: EQUIP_TYPE.SMALL_RADAR, aa: 4, isAirRadar: true },
      ],
    });

    expect(types).toEqual([1, 2, 3, 5, 8, 9]);

    // 2x regular HA without radar -> #3 only
    const noRadarTypes = detectAaciTypes({
      shipClass: 54,
      equips: [
        { equipType: EQUIP_TYPE.MAIN_GUN_SMALL, aa: 7, isHighAngle: true },
        { equipType: EQUIP_TYPE.MAIN_GUN_SMALL, aa: 7, isHighAngle: true },
      ],
    });
    expect(noRadarTypes).toEqual([3]);
  });

  it('detects Maya Kai Ni AACI (#10, #11)', () => {
    const withRadar = detectAaciTypes({
      masterId: 428,
      equips: [
        { equipType: EQUIP_TYPE.SECONDARY_GUN, aa: 7, isHighAngle: true },
        { equipType: EQUIP_TYPE.AA_GUN, aa: 11, isConcentratedAaGun: true },
        { equipType: EQUIP_TYPE.LARGE_RADAR, aa: 6, isAirRadar: true },
      ],
    });
    expect(withRadar).toEqual([10, 11]);

    const withoutRadar = detectAaciTypes({
      masterId: 428,
      equips: [
        { equipType: EQUIP_TYPE.SECONDARY_GUN, aa: 7, isHighAngle: true },
        { equipType: EQUIP_TYPE.AA_GUN, aa: 9 }, // inferred CDMG (AA >= 9)
      ],
    });
    expect(withoutRadar).toEqual([11]);
  });

  it('detects Fletcher-class AACI (#34, #35, #36, #37)', () => {
    const fletcherFull = detectAaciTypes({
      shipClass: 91,
      equips: [
        { equipType: EQUIP_TYPE.MAIN_GUN_SMALL, aa: 11, isHighAngle: true, isAafd: true },
        { equipType: EQUIP_TYPE.MAIN_GUN_SMALL, aa: 11, isHighAngle: true, isAafd: true },
        { equipType: EQUIP_TYPE.SMALL_RADAR, aa: 5, isAirRadar: true },
      ],
    });
    expect(fletcherFull).toEqual([5, 8, 9, 34, 35, 36, 37]);
  });

  it('detects standard DD AACI (#5, #7, #8, #9, #12) and returns [] when none match', () => {
    // 1x HA + separate AAFD + Air Radar -> #7, #9
    const standardAafd = detectAaciTypes({
      equips: [
        { equipType: EQUIP_TYPE.MAIN_GUN_SMALL, aa: 7, isHighAngle: true },
        { equipType: EQUIP_TYPE.AAFD, aa: 4 },
        { equipType: EQUIP_TYPE.SMALL_RADAR, aa: 4 }, // inferred Air Radar (AA >= 2)
      ],
    });
    expect(standardAafd).toEqual([7, 9]);

    // CDMG + regular AA Gun + Air Radar -> #12
    const cdmgSetup = detectAaciTypes({
      equips: [
        { equipType: EQUIP_TYPE.AA_GUN, aa: 9, isConcentratedAaGun: true },
        { equipType: EQUIP_TYPE.AA_GUN, aa: 6 },
        { equipType: EQUIP_TYPE.SMALL_RADAR, aa: 4, isAirRadar: true },
      ],
    });
    expect(cdmgSetup).toEqual([12]);

    // No AACI loadout
    const none = detectAaciTypes({
      equips: [
        { equipType: EQUIP_TYPE.MAIN_GUN_SMALL, aa: 2 },
        { equipType: EQUIP_TYPE.MAIN_GUN_SMALL, aa: 2 },
      ],
    });
    expect(none).toEqual([]);
  });

  it('detects Atlanta-class (#38-#41), Isuzu K2 (#14/#15), Kasumi K2B (#16/#17), Yura K2 (#21), and Heywood/Leary unconditional OASW', () => {
    expect(
      canPerformOasw({
        shipType: 'DD',
        masterId: 726,
        displayedAsw: 60,
        hasSonar: false,
      }),
    ).toBe(true);
    expect(
      canPerformOasw({
        shipType: 'DD',
        masterId: 737,
        displayedAsw: 60,
        hasSonar: false,
      }),
    ).toBe(true);

    // Atlanta with 363 + 362 -> #39 and #41
    const atlanta39 = detectAaciTypes({
      shipClass: 99,
      masterId: 696,
      equips: [
        { masterId: 363, equipType: 2, aa: 11, isHighAngle: true, isAafd: true },
        { masterId: 362, equipType: 2, aa: 9, isHighAngle: true, isAafd: true },
      ],
    });
    expect(atlanta39).toContain(39);
    expect(atlanta39).toContain(41);

    // Atlanta with 2x 362 + 307 GFCS Mk.37 -> #40 and #41
    const atlanta40 = detectAaciTypes({
      shipClass: 99,
      masterId: 696,
      equips: [
        { masterId: 362, equipType: 2, aa: 9, isHighAngle: true, isAafd: true },
        { masterId: 362, equipType: 2, aa: 9, isHighAngle: true, isAafd: true },
        { masterId: 307, equipType: 12, aa: 7, isAirRadar: true },
      ],
    });
    expect(atlanta40).toContain(40);
    expect(atlanta40).toContain(41);

    // Atlanta with 2x 363 -> #38
    const atlanta38 = detectAaciTypes({
      shipClass: 99,
      masterId: 696,
      equips: [
        { masterId: 363, equipType: 2, aa: 11, isHighAngle: true, isAafd: true },
        { masterId: 363, equipType: 2, aa: 11, isHighAngle: true, isAafd: true },
      ],
    });
    expect(atlanta38).toContain(38);

    // Atlanta fallback without masterId
    const atlantaFallback = detectAaciTypes({
      shipClass: 99,
      equips: [
        { equipType: 2, aa: 9, isHighAngle: true },
        { equipType: 2, aa: 9, isHighAngle: true },
        { equipType: 12, aa: 4, isAirRadar: true },
      ],
    });
    expect(atlantaFallback).toContain(40);
    expect(atlantaFallback).toContain(41);

    // Isuzu K2 (#14/#15)
    expect(
      detectAaciTypes({
        masterId: 141,
        equips: [
          { equipType: EQUIP_TYPE.MAIN_GUN_SMALL, aa: 6, isHighAngle: true },
          { equipType: EQUIP_TYPE.AA_GUN, aa: 6 },
          { equipType: EQUIP_TYPE.SMALL_RADAR, aa: 4, isAirRadar: true },
        ],
      }),
    ).toEqual(expect.arrayContaining([14, 15]));

    // Kasumi K2B (#16/#17) and Yuubari K2 (#16)
    expect(
      detectAaciTypes({
        masterId: 470,
        equips: [
          { equipType: EQUIP_TYPE.MAIN_GUN_SMALL, aa: 6, isHighAngle: true },
          { equipType: EQUIP_TYPE.AA_GUN, aa: 6 },
          { equipType: EQUIP_TYPE.SMALL_RADAR, aa: 4, isAirRadar: true },
        ],
      }),
    ).toEqual(expect.arrayContaining([16, 17]));
    expect(
      detectAaciTypes({
        masterId: 622,
        equips: [
          { equipType: EQUIP_TYPE.MAIN_GUN_SMALL, aa: 6, isHighAngle: true },
          { equipType: EQUIP_TYPE.AA_GUN, aa: 6 },
          { equipType: EQUIP_TYPE.SMALL_RADAR, aa: 4, isAirRadar: true },
        ],
      }),
    ).toContain(16);

    // Yura K2 (#21)
    expect(
      detectAaciTypes({
        masterId: 488,
        equips: [
          { equipType: EQUIP_TYPE.SECONDARY_GUN, aa: 6, isHighAngle: true },
          { equipType: EQUIP_TYPE.SMALL_RADAR, aa: 4, isAirRadar: true },
        ],
      }),
    ).toContain(21);
  });
});

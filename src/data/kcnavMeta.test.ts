import { describe, expect, it } from 'vitest';
import type { MapId } from '../types/domain';
import {
  KCNAV_MAP_META,
  SHIP_EQUIP_PATTERNS,
  detectSpecialTouchSetup,
  getMapMetaProfile,
  getMapShipMetaBonus,
  isAntiInstallationMap,
} from './kcnavMeta';
import type { MasterShip } from './masterData';

function makeShip(
  id: number,
  name: string,
  type: string,
  attackSpecial?: number,
): MasterShip {
  return {
    id,
    name,
    nameJP: name,
    type,
    stypeId: null,
    sclass: null,
    isAbyssal: false,
    hp: 80,
    hpMax: 99,
    fp: 90,
    fpBase: 60,
    tp: 0,
    tpBase: 0,
    aa: 70,
    aaBase: 40,
    ar: 85,
    arBase: 60,
    ev: 50,
    evBase: 30,
    asw: 0,
    aswBase: 0,
    los: 50,
    losBase: 25,
    luck: 20,
    luckMax: 79,
    range: 3,
    speed: 10,
    slots: [3, 3, 3, 3],
    slotCount: 4,
    fuel: 100,
    ammo: 120,
    nextId: null,
    prevId: null,
    nextLevel: null,
    ...(attackSpecial !== undefined ? { attackSpecial } : {}),
  };
}

describe('kcnavMeta', () => {
  it('covers all 8 EOs, ranking maps, and XP-farm maps with valid sample counts and top comps', () => {
    const requiredEos: readonly MapId[] = ['1-5', '1-6', '2-5', '3-5', '4-5', '5-5', '6-5', '7-5'];
    const requiredRanking: readonly MapId[] = ['7-1', '3-2', '6-3', '4-4', '3-4', '4-2', '6-2', '7-4', '7-3', '5-4', '6-4'];
    const requiredXpFarm: readonly MapId[] = ['5-2', '5-3', '7-2', '2-2', '2-4', '4-3'];

    for (const mapId of requiredEos) {
      const profile = getMapMetaProfile(mapId);
      expect(profile?.category, `${mapId} should be EO`).toBe('eo');
      expect(profile!.kcnavSampleRuns).toBeGreaterThan(10000);
      expect(profile!.topKcnavComps.length).toBeGreaterThanOrEqual(2);
    }
    for (const mapId of requiredRanking) {
      const profile = getMapMetaProfile(mapId);
      expect(profile?.category, `${mapId} should be ranking`).toBe('ranking');
      expect(profile!.kcnavSampleRuns).toBeGreaterThan(10000);
      expect(profile!.topKcnavComps.length).toBeGreaterThanOrEqual(2);
    }
    for (const mapId of requiredXpFarm) {
      const profile = getMapMetaProfile(mapId);
      expect(profile?.category, `${mapId} should be xp-farm`).toBe('xp-farm');
      expect(profile!.kcnavSampleRuns).toBeGreaterThan(10000);
      expect(profile!.topKcnavComps.length).toBeGreaterThanOrEqual(2);
    }

    expect(KCNAV_MAP_META['5-2']?.levelingNodeNotes?.[0]?.node).toBe('C (Air Raid)');
    expect(KCNAV_MAP_META['5-3']?.levelingNodeNotes?.[0]?.node).toBe('P (Night)');
    expect(KCNAV_MAP_META['7-2']?.levelingNodeNotes?.[0]?.node).toBe('G (P1 ASW)');
    expect(SHIP_EQUIP_PATTERNS.length).toBeGreaterThanOrEqual(6);
  });

  it('computes map-specific ship bonuses accurately', () => {
    expect(getMapShipMetaBonus('5-2', 466)).toBe(35); // Shoukaku K2A
    expect(getMapShipMetaBonus('5-2', 467)).toBe(35); // Zuikaku K2A
    expect(getMapShipMetaBonus('7-3', 194)).toBe(35); // Haguro K2
    expect(getMapShipMetaBonus('7-3', 476)).toBe(35); // Kamikaze Kai
    expect(getMapShipMetaBonus('7-3', 193)).toBe(25); // Ashigara K2
    expect(getMapShipMetaBonus('3-2', 951)).toBe(25); // Amatsukaze K2
    expect(getMapShipMetaBonus('5-5', 911)).toBe(32); // Yamato K2
    expect(getMapShipMetaBonus('6-5', 553)).toBe(30); // Ise K2
    expect(getMapShipMetaBonus('1-1', 911)).toBe(0);
  });

  it('classifies anti-installation maps including 7-5 phase awareness', () => {
    expect(isAntiInstallationMap('4-5')).toBe('primary');
    expect(isAntiInstallationMap('6-4')).toBe('primary');
    expect(isAntiInstallationMap('7-5', 1)).toBe(false);
    expect(isAntiInstallationMap('7-5', 2)).toBe('primary');
    expect(isAntiInstallationMap('7-5', 3)).toBe('primary');
    expect(isAntiInstallationMap('3-5')).toBe('secondary');
    expect(isAntiInstallationMap('4-3')).toBe('secondary');
    expect(isAntiInstallationMap('1-5')).toBe(false);
  });

  it('detects Yamato, Nagato, Colorado, and Nelson Special Touch setups', () => {
    const dd = (id: number) => makeShip(id, `DD-${id}`, 'DD');
    const cl = makeShip(668, 'Yahagi Kai 2 B', 'CL');
    const cav = makeShip(506, 'Mogami Kai 2 Toku', 'CAV');

    const yamatoTouch = detectSpecialTouchSetup([
      dd(1),
      makeShip(546, 'Musashi Kai 2', 'BB'),
      makeShip(911, 'Yamato Kai 2', 'FBB'),
      cav,
      cl,
      dd(2),
    ]);
    expect(yamatoTouch?.kind).toBe('yamato');
    expect(yamatoTouch?.bossFormation).toBe(4);
    expect(yamatoTouch?.flagshipIndex).toBe(2);
    expect(yamatoTouch?.partnerIndices).toEqual([1]);

    const nagatoTouch = detectSpecialTouchSetup([
      makeShip(541, 'Nagato Kai 2', 'BB', 101),
      makeShip(553, 'Ise Kai 2', 'BBV'),
      cav,
      cl,
      dd(1),
      dd(2),
    ]);
    expect(nagatoTouch?.kind).toBe('nagato');
    expect(nagatoTouch?.bossFormation).toBe(4);

    const coloradoTouch = detectSpecialTouchSetup([
      makeShip(1496, 'Colorado Kai', 'BB', 103),
      makeShip(553, 'Ise Kai 2', 'BBV'),
      makeShip(554, 'Hyuuga Kai 2', 'BBV'),
      cl,
      dd(1),
      dd(2),
    ]);
    expect(coloradoTouch?.kind).toBe('colorado');
    expect(coloradoTouch?.bossFormation).toBe(4);
    expect(coloradoTouch?.partnerIndices).toHaveLength(2);

    const nelsonTouch = detectSpecialTouchSetup([
      makeShip(576, 'Nelson Kai', 'BB', 100),
      makeShip(466, 'Shoukaku Kai 2A', 'CVB'),
      cav,
      cl,
      dd(1),
      dd(2),
    ]);
    expect(nelsonTouch?.kind).toBe('nelson');
    expect(nelsonTouch?.bossFormation).toBe(2);
    expect(nelsonTouch?.partnerIndices).toHaveLength(2);
    // Rejects fleets with < 6 non-sub ships
    expect(detectSpecialTouchSetup([makeShip(576, 'Nelson Kai', 'BB', 100), cl, dd(1), dd(2), dd(3)])).toBeNull();
  });
});

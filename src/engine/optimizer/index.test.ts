import { describe, expect, it } from 'vitest';
import { createEnemyCompsCatalog } from '../../data/enemyComps';
import type { EnemyCompEntry } from '../../data/enemyComps';
import { createMasterCatalog } from '../../data/masterData';
import type { MasterEquipment, MasterShip } from '../../data/masterData';
import type { MapId, OwnedEquipment, OwnedShip, PlayerArsenal } from '../../types/domain';
import { runHeadlessNodeSimulation } from '../simulator/workerBridge';
import { assertUniqueEquipment } from './equipSolver';
import { optimizeFleetForMap } from './index';

async function readJsonRelative<T>(relativePath: string): Promise<T> {
  const fsModuleId = 'node:fs/promises';
  const fs = (await import(/* @vite-ignore */ fsModuleId)) as {
    readFile: (path: URL, encoding: 'utf8') => Promise<string>;
  };
  const fileUrl = new URL(relativePath, import.meta.url);
  return JSON.parse(await fs.readFile(fileUrl, 'utf8')) as T;
}

async function loadRealCatalogs() {
  const [ships, equipment, enemyRaw] = await Promise.all([
    readJsonRelative<MasterShip[]>('../../../public/vendor/master-ships.json'),
    readJsonRelative<MasterEquipment[]>('../../../public/vendor/master-equipment.json'),
    readJsonRelative<Partial<Record<MapId, Record<string, EnemyCompEntry[]>>>>(
      '../../../public/vendor/master-enemy-comps.json',
    ),
  ]);

  return {
    masterCatalog: createMasterCatalog(ships, equipment),
    enemyCatalog: createEnemyCompsCatalog(enemyRaw),
  };
}

function buildSampleArsenal(): PlayerArsenal {
  const ships: OwnedShip[] = [
    // CLs
    { instanceId: 1, masterId: 200, level: 95, luck: 20, hpMod: 0, aswMod: 0, hasExSlot: true, slotInstanceIds: [0, 0, 0], morale: 49 }, // Abukuma K2
    { instanceId: 2, masterId: 141, level: 90, luck: 15, hpMod: 0, aswMod: 0, hasExSlot: false, slotInstanceIds: [0, 0, 0], morale: 49 }, // Isuzu K2
    // DDs
    { instanceId: 3, masterId: 144, level: 98, luck: 25, hpMod: 0, aswMod: 0, hasExSlot: true, slotInstanceIds: [0, 0, 0], morale: 49 }, // Yuudachi K2
    { instanceId: 4, masterId: 145, level: 98, luck: 50, hpMod: 0, aswMod: 0, hasExSlot: true, slotInstanceIds: [0, 0, 0], morale: 49 }, // Shigure K2
    { instanceId: 5, masterId: 195, level: 95, luck: 40, hpMod: 0, aswMod: 0, hasExSlot: false, slotInstanceIds: [0, 0, 0], morale: 49 }, // Ayanami K2
    { instanceId: 6, masterId: 426, level: 92, luck: 18, hpMod: 0, aswMod: 0, hasExSlot: false, slotInstanceIds: [0, 0, 0], morale: 49 }, // Fubuki K2
    { instanceId: 7, masterId: 50, level: 90, luck: 15, hpMod: 0, aswMod: 0, hasExSlot: false, slotInstanceIds: [0, 0, 0], morale: 49 }, // Shimakaze
    { instanceId: 8, masterId: 1, level: 85, luck: 12, hpMod: 0, aswMod: 0, hasExSlot: false, slotInstanceIds: [0, 0], morale: 49 }, // Mutsuki
    // FBB + CVs
    { instanceId: 9, masterId: 149, level: 96, luck: 20, hpMod: 0, aswMod: 0, hasExSlot: true, slotInstanceIds: [0, 0, 0, 0], morale: 49 }, // Kongou K2
    { instanceId: 10, masterId: 83, level: 94, luck: 15, hpMod: 0, aswMod: 0, hasExSlot: false, slotInstanceIds: [0, 0, 0, 0], morale: 49 }, // Akagi
    { instanceId: 11, masterId: 84, level: 94, luck: 15, hpMod: 0, aswMod: 0, hasExSlot: false, slotInstanceIds: [0, 0, 0, 0], morale: 49 }, // Kaga
  ];

  const equipment: OwnedEquipment[] = [];
  let eqId = 1000;
  const addEquip = (masterId: number, count: number, stars = 6, ace = 7) => {
    for (let i = 0; i < count; i++) {
      equipment.push({ instanceId: eqId++, masterId, stars, ace, locked: true });
    }
  };
  addEquip(2, 12, 6, 0);   // 12.7cm Twin Gun
  addEquip(50, 4, 6, 0);   // 20.3cm (No.3) Twin Gun
  addEquip(9, 4, 6, 0);    // 46cm Triple Gun
  addEquip(15, 6, 6, 0);   // 61cm Quad (Oxygen) Torpedo
  addEquip(22, 6, 0, 7);   // Reppuu
  addEquip(18, 6, 0, 7);   // Ryuusei
  addEquip(25, 4, 0, 7);   // Type 0 Recon Seaplane
  addEquip(47, 6, 6, 0);   // Type 3 Active SONAR
  addEquip(45, 4, 4, 0);   // Type 3 Depth Charge Projector
  addEquip(28, 4, 4, 0);   // Type 22 Surface Radar
  addEquip(39, 4, 0, 0);   // 25mm Triple Autocannon

  return {
    hqLevel: 110,
    ships,
    equipment,
    sourceFormat: 'kc3-profile',
    importedAt: new Date().toISOString(),
  };
}

describe('optimizeFleetForMap end-to-end integration', () => {
  it('optimizes 1-1 end-to-end against real master data, enemy comps, and kancolle-replay simulator', async () => {
    const { masterCatalog, enemyCatalog } = await loadRealCatalogs();
    const arsenal = buildSampleArsenal();

    const result = await optimizeFleetForMap({
      mapId: '1-1',
      arsenal,
      masterCatalog,
      enemyCatalog,
      simRunner: (config) => runHeadlessNodeSimulation(config),
      constraints: { moraleMode: 'normal' },
      budget: {
        stage1Candidates: 2,
        stage1Runs: 10,
        stage2TopN: 2,
        stage2Runs: 15,
        maxLocalSwaps: 1,
      },
    });

    expect(result.mapId).toBe('1-1');
    expect(result.bestSRank).not.toBeNull();
    expect(result.bestClear).not.toBeNull();
    expect(result.mostEfficient).not.toBeNull();
    expect(result.totalSimRuns).toBeGreaterThanOrEqual(20);

    for (const verified of result.allVerified) {
      assertUniqueEquipment(verified.candidate);
      expect(verified.simulation.bossClearRate).toBeGreaterThanOrEqual(0);
      expect(verified.simulation.bossClearRate).toBeLessThanOrEqual(1);
    }
  });

  it('optimizes 2-5 with createDemoArsenal end-to-end against kancolle-replay', async () => {
    const { createDemoArsenal } = await import('../../ui/demoArsenal');
    const { masterCatalog, enemyCatalog } = await loadRealCatalogs();
    const arsenal = createDemoArsenal();

    const result = await optimizeFleetForMap({
      mapId: '2-5',
      arsenal,
      masterCatalog,
      enemyCatalog,
      simRunner: (config) => runHeadlessNodeSimulation(config),
      constraints: { moraleMode: 'normal' },
      budget: {
        stage1Candidates: 3,
        stage1Runs: 10,
        stage2TopN: 2,
        stage2Runs: 15,
        maxLocalSwaps: 1,
      },
    });

    expect(result.mapId).toBe('2-5');
    expect(result.bestSRank).not.toBeNull();
    expect(result.bestClear).not.toBeNull();
    expect(result.mostEfficient).not.toBeNull();
  });

  it('enforces quest preset compliance end-to-end across Stage 1 and Stage 2 (Bm7 on 2-5)', async () => {
    const { createDemoArsenal } = await import('../../ui/demoArsenal');
    const { masterCatalog, enemyCatalog } = await loadRealCatalogs();
    const arsenal = createDemoArsenal();

    const result = await optimizeFleetForMap({
      mapId: '2-5',
      arsenal,
      masterCatalog,
      enemyCatalog,
      simRunner: (config) => runHeadlessNodeSimulation(config),
      constraints: { moraleMode: 'normal', questPresetId: 'Bm7' },
      budget: {
        stage1Candidates: 2,
        stage1Runs: 6,
        stage2TopN: 1,
        stage2Runs: 8,
        maxLocalSwaps: 2,
      },
    });

    expect(result.bestSRank).not.toBeNull();
    for (const verified of result.allVerified) {
      expect(verified.candidate.questCompliance?.presetId).toBe('Bm7');
      expect(verified.candidate.questCompliance?.ok).toBe(true);
      expect(verified.candidate.questCompliance?.violations).toEqual([]);
      expect(verified.candidate.ships[0]?.masterShip.type).toBe('DD');
    }
  });

  it('plans LBAS and Boss Support on 6-5 end-to-end against kancolle-replay without duplicate assets', async () => {
    const { createDemoArsenal } = await import('../../ui/demoArsenal');
    const { assertNoDuplicateSortieAssets } = await import('./lbasAndSupport');
    const { buildSortieConfigForCandidate } = await import('./index');
    const { masterCatalog, enemyCatalog } = await loadRealCatalogs();
    const arsenal = createDemoArsenal();

    const result = await optimizeFleetForMap({
      mapId: '6-5',
      arsenal,
      masterCatalog,
      enemyCatalog,
      simRunner: (config) => runHeadlessNodeSimulation(config),
      constraints: {
        moraleMode: 'normal',
        enableLbas: true,
        enableBossSupport: true,
      },
      budget: {
        stage1Candidates: 2,
        stage1Runs: 6,
        stage2TopN: 1,
        stage2Runs: 8,
        maxLocalSwaps: 1,
      },
    });

    expect(result.bestSRank).not.toBeNull();
    const winner = result.bestSRank!.candidate;
    expect(winner.lbasPlan).not.toBeNull();
    expect(winner.lbasPlan!.squadrons.length).toBeGreaterThanOrEqual(1);
    expect(winner.supportPlans?.fleetSupportB).toBeDefined();

    assertNoDuplicateSortieAssets(
      {
        ships: winner.ships,
        lbasPlan: winner.lbasPlan,
        supportPlans: winner.supportPlans,
      },
      masterCatalog,
    );

    const config = buildSortieConfigForCandidate(winner, enemyCatalog, 10, {
      moraleMode: 'normal',
      enableLbas: true,
      enableBossSupport: true,
    });
    expect(config.lbas?.length).toBe(winner.lbasPlan!.lbas.length);
    expect(config.nodes.some((n) => Array.isArray(n.lbas) && n.lbas.length > 0)).toBe(true);
    expect(config.fleetSupportB?.ships.length).toBeGreaterThanOrEqual(2);
  });

  it('has strictly unique default equipment across all ships in createDemoArsenal', async () => {
    const { createDemoArsenal } = await import('../../ui/demoArsenal');
    const arsenal = createDemoArsenal();

    const seen = new Set<number>();
    let equippedShipCount = 0;
    for (const ship of arsenal.ships) {
      let hasAny = false;
      for (const eqId of ship.slotInstanceIds) {
        if (eqId > 0) {
          expect(seen.has(eqId), `Duplicate equipped instanceId ${eqId} on ship ${ship.instanceId}`).toBe(false);
          seen.add(eqId);
          hasAny = true;
        }
      }
      if (ship.exSlotInstanceId && ship.exSlotInstanceId > 0) {
        expect(seen.has(ship.exSlotInstanceId), `Duplicate exSlot ${ship.exSlotInstanceId} on ship ${ship.instanceId}`).toBe(false);
        seen.add(ship.exSlotInstanceId);
        hasAny = true;
      }
      if (hasAny) equippedShipCount += 1;
    }

    expect(equippedShipCount).toBe(arsenal.ships.length);
  });

  it('preserves user-equipped gear unchanged in keep-equipped mode on 2-5', async () => {
    const { createDemoArsenal } = await import('../../ui/demoArsenal');
    const { masterCatalog, enemyCatalog } = await loadRealCatalogs();
    const arsenal = createDemoArsenal();

    const result = await optimizeFleetForMap({
      mapId: '2-5',
      arsenal,
      masterCatalog,
      enemyCatalog,
      simRunner: (config) => runHeadlessNodeSimulation(config),
      constraints: { moraleMode: 'normal', equipmentMode: 'keep-equipped' },
      budget: {
        stage1Candidates: 2,
        stage1Runs: 6,
        stage2TopN: 1,
        stage2Runs: 8,
        maxLocalSwaps: 1,
      },
    });

    expect(result.bestSRank).not.toBeNull();
    const winner = result.bestSRank!.candidate;
    expect(winner.equipmentMode).toBe('keep-equipped');
    for (const shipPlan of winner.ships) {
      const actualSlotIds = shipPlan.slots.map((eq) => (eq ? eq.instanceId : -1));
      const expectedSlotIds = shipPlan.ownedShip.slotInstanceIds.slice(0, shipPlan.masterShip.slotCount);
      expect(actualSlotIds).toEqual(expectedSlotIds);
      expect(shipPlan.exSlot?.instanceId ?? undefined).toBe(
        shipPlan.ownedShip.hasExSlot ? shipPlan.ownedShip.exSlotInstanceId : undefined,
      );
    }
  });

  it('satisfies all KanColle Equipment Setup rules on carrier map 4-4', async () => {
    const { createDemoArsenal } = await import('../../ui/demoArsenal');
    const { validateEquipmentSetupRules } = await import('./equipSolver');
    const { masterCatalog, enemyCatalog } = await loadRealCatalogs();
    const arsenal = createDemoArsenal();

    const result = await optimizeFleetForMap({
      mapId: '4-4',
      arsenal,
      masterCatalog,
      enemyCatalog,
      simRunner: (config) => runHeadlessNodeSimulation(config),
      constraints: { moraleMode: 'normal', equipmentMode: 'optimize' },
      budget: {
        stage1Candidates: 2,
        stage1Runs: 6,
        stage2TopN: 1,
        stage2Runs: 8,
        maxLocalSwaps: 1,
      },
    });

    expect(result.bestSRank).not.toBeNull();
    for (const verified of result.allVerified) {
      const violations = validateEquipmentSetupRules(verified.candidate, masterCatalog);
      expect(violations, `4-4 setup violations: ${violations.join('; ')}`).toEqual([]);
    }
  });

  it('enforces includedShipInstanceIds in must-include mode (< fleet size) across Stage 1 and Stage 2 swaps', async () => {
    const { createDemoArsenal } = await import('../../ui/demoArsenal');
    const { masterCatalog, enemyCatalog } = await loadRealCatalogs();
    const arsenal = createDemoArsenal();

    // Pick 2 distinct ships from Demo Arsenal: a CL and a DD (2 < 6 -> must-include both)
    const clShip = arsenal.ships.find((s) => masterCatalog.shipsById.get(s.masterId)?.type === 'CL');
    const ddShip = arsenal.ships.find((s) => masterCatalog.shipsById.get(s.masterId)?.type === 'DD');
    expect(clShip).toBeDefined();
    expect(ddShip).toBeDefined();
    const mustIncludeIds = [clShip!.instanceId, ddShip!.instanceId];

    const result = await optimizeFleetForMap({
      mapId: '2-5',
      arsenal,
      masterCatalog,
      enemyCatalog,
      simRunner: (config) => runHeadlessNodeSimulation(config),
      constraints: {
        moraleMode: 'normal',
        includedShipInstanceIds: mustIncludeIds,
      },
      budget: {
        stage1Candidates: 4,
        stage1Runs: 6,
        stage2TopN: 2,
        stage2Runs: 8,
        maxLocalSwaps: 3,
      },
    });

    expect(result.bestSRank).not.toBeNull();
    for (const verified of result.allVerified) {
      const ids = verified.candidate.ships.map((s) => s.ownedShip.instanceId);
      for (const reqId of mustIncludeIds) {
        expect(ids, `Must-include ship ${reqId} missing from ${verified.candidate.id}`).toContain(reqId);
      }
    }
  });

  it('enforces includedShipInstanceIds in roster-pool mode (> fleet size) on 1-5 (4-ship map)', async () => {
    const { createDemoArsenal } = await import('../../ui/demoArsenal');
    const { masterCatalog, enemyCatalog } = await loadRealCatalogs();
    const arsenal = createDemoArsenal();

    // Pick 6 DDs/DEs/CLs (> 4 fleet size on 1-5 -> roster-pool mode: fleet must ONLY use ships from these 6)
    const poolShips = arsenal.ships
      .filter((s) => {
        const t = masterCatalog.shipsById.get(s.masterId)?.type;
        return t === 'DD' || t === 'DE' || t === 'CL';
      })
      .slice(0, 6);
    expect(poolShips.length).toBe(6);
    const poolIds = poolShips.map((s) => s.instanceId);
    const poolIdSet = new Set(poolIds);

    const result = await optimizeFleetForMap({
      mapId: '1-5',
      arsenal,
      masterCatalog,
      enemyCatalog,
      simRunner: (config) => runHeadlessNodeSimulation(config),
      constraints: {
        moraleMode: 'normal',
        includedShipInstanceIds: poolIds,
      },
      budget: {
        stage1Candidates: 4,
        stage1Runs: 6,
        stage2TopN: 2,
        stage2Runs: 8,
        maxLocalSwaps: 2,
      },
    });

    expect(result.bestSRank).not.toBeNull();
    for (const verified of result.allVerified) {
      expect(verified.candidate.ships.length).toBeLessThanOrEqual(4);
      for (const ship of verified.candidate.ships) {
        expect(
          poolIdSet.has(ship.ownedShip.instanceId),
          `Ship ${ship.masterShip.name} (${ship.ownedShip.instanceId}) is outside included roster pool`,
        ).toBe(true);
      }
    }
  });
});

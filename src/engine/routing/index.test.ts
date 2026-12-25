import { describe, expect, it } from 'vitest';
import { NORMAL_MAPS } from '../index';
import { ALL_MAP_ROUTING, evaluateMapRoute } from './index';
import type { FleetRoutingContext } from './types';

describe('Unified Worlds 1-7 routing registry', () => {
  it('registers all 36 normal maps from NORMAL_MAPS', () => {
    expect(Object.keys(ALL_MAP_ROUTING)).toHaveLength(36);
    for (const mapId of NORMAL_MAPS) {
      const def = ALL_MAP_ROUTING[mapId];
      expect(def, `Missing routing definition for ${mapId}`).toBeDefined();
      expect(def.mapId).toBe(mapId);
      expect(def.nodes[def.startNode]).toBeDefined();
      for (const boss of def.bossNodes) {
        expect(def.nodes[boss]).toBeDefined();
      }
    }
  });

  it('evaluates representative Worlds 1-7 fleets through the shared evaluator with valid probabilities', () => {
    const sampleFleet: FleetRoutingContext = {
      ships: [
        { masterId: 194, shipType: 'CL', speed: 10, isFlagship: true, hasSurfaceRadar: true },
        { masterId: 144, shipType: 'DD', speed: 10 },
        { masterId: 145, shipType: 'DD', speed: 10 },
        { masterId: 146, shipType: 'DD', speed: 10 },
        { masterId: 147, shipType: 'DD', speed: 10 },
        { masterId: 148, shipType: 'DD', speed: 10 },
      ],
      losByCn: { 1: 45, 2: 80, 3: 80, 4: 80 },
      hqLevel: 120,
      phase: 1,
    };

    for (const mapId of NORMAL_MAPS) {
      const result = evaluateMapRoute(mapId, sampleFleet);
      const totalProb = result.routes.reduce((sum, r) => sum + r.probability, 0);
      expect(totalProb).toBeCloseTo(1, 5);
      expect(result.bossReachProbability).toBeGreaterThanOrEqual(0);
      expect(result.bossReachProbability).toBeLessThanOrEqual(1.0001);
    }

    // Spot-check classic 1CL+5DD guaranteed boss on 2-5 and 3-5
    expect(evaluateMapRoute('2-5', sampleFleet).guaranteedBoss).toBe(true);
    expect(evaluateMapRoute('3-5', sampleFleet).guaranteedBoss).toBe(true);
  });

  it('evaluates 7-1 (1CL+4DD) and 4-4 (2DD+1CL+2CV+1BB) through the shared evaluator', () => {
    const fleet71: FleetRoutingContext = {
      ships: [
        { masterId: 194, shipType: 'CL', speed: 10, isFlagship: true },
        { masterId: 144, shipType: 'DD', speed: 10 },
        { masterId: 145, shipType: 'DD', speed: 10 },
        { masterId: 146, shipType: 'DD', speed: 10 },
        { masterId: 147, shipType: 'DD', speed: 10 },
      ],
      losByCn: { 1: 20 },
      hqLevel: 120,
    };
    expect(evaluateMapRoute('7-1', fleet71).guaranteedBoss).toBe(true);

    const fleet44: FleetRoutingContext = {
      ships: [
        { masterId: 78, shipType: 'FBB', speed: 10, isFlagship: true },
        { masterId: 83, shipType: 'CV', speed: 10 },
        { masterId: 84, shipType: 'CV', speed: 10 },
        { masterId: 194, shipType: 'CL', speed: 10 },
        { masterId: 144, shipType: 'DD', speed: 10 },
        { masterId: 145, shipType: 'DD', speed: 10 },
      ],
      losByCn: { 1: 40, 2: 60 },
      hqLevel: 120,
    };
    expect(evaluateMapRoute('4-4', fleet44).guaranteedBoss).toBe(true);
  });
});

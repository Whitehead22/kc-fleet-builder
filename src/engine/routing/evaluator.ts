import type { ShipSpeed } from '../../types/domain';
import type {
  FleetCompositionSummary,
  FleetRoutingContext,
  MapRoutingDef,
  NodeKind,
  RouteTrace,
  RoutingEvaluation,
} from './types';

const BATTLE_NODE_KINDS: ReadonlySet<NodeKind> = new Set<NodeKind>([
  'battle',
  'boss',
  'air-raid',
  'air-battle',
  'night',
  'sub',
]);

/**
 * Summarizes fleet composition, speed tier, equipment flags, and common KanColle
 * routing ship-class groupings from a FleetRoutingContext.
 */
export function summarizeFleet(ctx: FleetRoutingContext): FleetCompositionSummary {
  const { ships } = ctx;
  const shipCount = ships.length;

  let minSpeed: ShipSpeed = shipCount > 0 ? 20 : 5;
  let flagshipType = '';
  const counts: Record<string, number> = {};

  let totalDrums = 0;
  let shipsWithDrums = 0;
  let totalDaihatsu = 0;
  let shipsWithDaihatsu = 0;
  let shipsWithRadar = 0;
  let shipsWithSurfaceRadar = 0;

  for (let i = 0; i < ships.length; i += 1) {
    const ship = ships[i];
    if (ship.speed < minSpeed) {
      minSpeed = ship.speed;
    }

    if (ship.isFlagship || (i === 0 && flagshipType === '')) {
      flagshipType = ship.shipType;
    }

    counts[ship.shipType] = (counts[ship.shipType] ?? 0) + 1;

    const drums = ship.drums ?? 0;
    if (drums > 0) {
      totalDrums += drums;
      shipsWithDrums += 1;
    }

    const daihatsu = ship.daihatsu ?? 0;
    if (daihatsu > 0) {
      totalDaihatsu += daihatsu;
      shipsWithDaihatsu += 1;
    }

    if (ship.hasSurfaceRadar) {
      shipsWithSurfaceRadar += 1;
    }
    if (ship.hasRadar || ship.hasSurfaceRadar) {
      shipsWithRadar += 1;
    }
  }

  const bbClassCount = (counts.FBB ?? 0) + (counts.BB ?? 0) + (counts.BBV ?? 0);
  const cvClassCount = (counts.CVL ?? 0) + (counts.CV ?? 0) + (counts.CVB ?? 0);
  const heavyCarrierCount = (counts.CV ?? 0) + (counts.CVB ?? 0);
  const capitalShipCount = bbClassCount + cvClassCount;
  const caClassCount = (counts.CA ?? 0) + (counts.CAV ?? 0);
  const subCount = (counts.SS ?? 0) + (counts.SSV ?? 0);
  const escortCount = (counts.DD ?? 0) + (counts.DE ?? 0);

  return {
    shipCount,
    speed: minSpeed,
    isFast: minSpeed >= 10,
    isFastPlus: minSpeed >= 15,
    isFastest: minSpeed >= 20,
    flagshipType,
    counts,
    totalDrums,
    shipsWithDrums,
    totalDaihatsu,
    shipsWithDaihatsu,
    shipsWithRadar,
    shipsWithSurfaceRadar,
    bbClassCount,
    cvClassCount,
    heavyCarrierCount,
    capitalShipCount,
    caClassCount,
    subCount,
    escortCount,
  };
}

/**
 * Resolves the probability of taking the high LoS branch given a fleet e33 LoS value
 * and the map node's low/high LoS thresholds.
 * Returns 0 when los <= lowThreshold, 1 when los >= highThreshold, and linearly
 * interpolates in between.
 */
export function resolveLosSplit(
  los: number,
  lowThreshold: number,
  highThreshold: number,
): number {
  if (highThreshold <= lowThreshold) {
    return los >= highThreshold ? 1 : 0;
  }
  if (los <= lowThreshold) {
    return 0;
  }
  if (los >= highThreshold) {
    return 1;
  }
  return (los - lowThreshold) / (highThreshold - lowThreshold);
}

/**
 * Deterministically evaluates all possible routes from mapDef.startNode for the
 * given fleet context, accumulating probabilities across fixed, random, and LoS branches.
 */
export function evaluateRoute(
  mapDef: MapRoutingDef,
  ctx: FleetRoutingContext,
): RoutingEvaluation {
  const summary = summarizeFleet(ctx);
  if (mapDef.canSortie && !mapDef.canSortie(summary, ctx)) {
    return {
      mapId: mapDef.mapId,
      summary,
      bossReachProbability: 0,
      guaranteedBoss: false,
      routes: [
        {
          path: [mapDef.startNode],
          probability: 1,
          reachedBoss: false,
          battleCount: 0,
          notes: ['Fleet violates map sortie ship-type restrictions'],
        },
      ],
    };
  }

  const activeBossNodes =
    (ctx.phase !== undefined ? mapDef.bossNodesByPhase?.[ctx.phase] : undefined) ??
    mapDef.bossNodes;
  const bossSet = new Set<string>(activeBossNodes);
  const routes: RouteTrace[] = [];

  function traverse(
    nodeId: string,
    path: string[],
    probability: number,
    battleCount: number,
    notes: string[],
    visited: Set<string>,
  ): void {
    const node = mapDef.nodes[nodeId];
    const nextPath = [...path, nodeId];
    const reachedBoss = bossSet.has(nodeId);

    if (!node) {
      routes.push({
        path: nextPath,
        probability,
        reachedBoss,
        battleCount,
        notes: [...notes, `Missing node definition: ${nodeId}`],
      });
      return;
    }

    const nextBattleCount =
      battleCount + (BATTLE_NODE_KINDS.has(node.kind) ? 1 : 0);

    if (reachedBoss || !node.branches || node.branches.length === 0) {
      routes.push({
        path: nextPath,
        probability,
        reachedBoss,
        battleCount: nextBattleCount,
        notes,
      });
      return;
    }

    const matchedRule = node.branches.find((rule) =>
      rule.when(summary, ctx, visited),
    );
    if (!matchedRule) {
      routes.push({
        path: nextPath,
        probability,
        reachedBoss,
        battleCount: nextBattleCount,
        notes: [...notes, `${nodeId}: no matching branch rule`],
      });
      return;
    }

    const nextVisited = new Set<string>(visited);
    nextVisited.add(nodeId);

    const stepTo = (targetId: string, branchProb: number, note: string): void => {
      if (branchProb <= 0) {
        return;
      }
      if (nextVisited.has(targetId)) {
        routes.push({
          path: [...nextPath, targetId],
          probability: branchProb,
          reachedBoss: bossSet.has(targetId),
          battleCount: nextBattleCount,
          notes: [...notes, `${note} (cycle detected)`],
        });
        return;
      }
      traverse(
        targetId,
        nextPath,
        branchProb,
        nextBattleCount,
        [...notes, note],
        nextVisited,
      );
    };

    const { outcome } = matchedRule;
    if (outcome.kind === 'fixed') {
      stepTo(
        outcome.to,
        probability,
        `${nodeId} -> ${outcome.to}: ${matchedRule.description}`,
      );
      return;
    }

    if (outcome.kind === 'random') {
      let totalWeight = 0;
      for (const edge of outcome.edges) {
        if (edge.weight > 0) {
          totalWeight += edge.weight;
        }
      }
      if (totalWeight <= 0) {
        routes.push({
          path: nextPath,
          probability,
          reachedBoss,
          battleCount: nextBattleCount,
          notes: [...notes, `${nodeId}: random branch has zero total weight`],
        });
        return;
      }
      for (const edge of outcome.edges) {
        if (edge.weight <= 0) {
          continue;
        }
        const weightRatio = edge.weight / totalWeight;
        stepTo(
          edge.to,
          probability * weightRatio,
          `${nodeId} -> ${edge.to} (${Math.round(weightRatio * 100)}%): ${matchedRule.description}`,
        );
      }
      return;
    }

    // LoS branch
    const losValue = ctx.losByCn[outcome.cn] ?? 0;
    const highProb = resolveLosSplit(
      losValue,
      outcome.lowThreshold,
      outcome.highThreshold,
    );
    const lowProb = 1 - highProb;

    if (highProb > 0) {
      stepTo(
        outcome.highNode,
        probability * highProb,
        `${nodeId} -> ${outcome.highNode} (Cn=${outcome.cn} LoS ${losValue.toFixed(1)} >= ${outcome.highThreshold}): ${matchedRule.description}`,
      );
    }
    if (lowProb > 0) {
      stepTo(
        outcome.lowNode,
        probability * lowProb,
        `${nodeId} -> ${outcome.lowNode} (Cn=${outcome.cn} LoS ${losValue.toFixed(1)} < ${outcome.highThreshold}): ${matchedRule.description}`,
      );
    }
  }

  traverse(mapDef.startNode, [], 1, 0, [], new Set<string>());

  routes.sort((a, b) => {
    if (b.probability !== a.probability) {
      return b.probability - a.probability;
    }
    return a.path.join('->').localeCompare(b.path.join('->'));
  });

  const rawBossProb = routes.reduce(
    (sum, trace) => (trace.reachedBoss ? sum + trace.probability : sum),
    0,
  );
  const bossReachProbability = Math.min(1, Math.max(0, rawBossProb));
  const guaranteedBoss = bossReachProbability >= 0.9999;

  return {
    mapId: mapDef.mapId,
    summary,
    bossReachProbability,
    routes,
    guaranteedBoss,
  };
}

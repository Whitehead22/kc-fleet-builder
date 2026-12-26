#!/usr/bin/env node
/**
 * Compiles vendor KanColle master data (`kcSHIPDATA.js`, `kcEQDATA.js`) and
 * English translations (`kc3-translations`) into clean, typed JSON catalogs in
 * `public/vendor/master-ships.json`, `public/vendor/master-equipment.json`,
 * `public/vendor/master-enemy-comps.json`, `public/vendor/master-map-edges.json`,
 * and copies `kancolle-replay` worker assets into `public/vendor/kancolle-replay/`.
 */

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

const SHIP_DATA_PATH = join(ROOT, 'vendor/kancolle-replay/js/kcSHIPDATA.js');
const EQ_DATA_PATH = join(ROOT, 'vendor/kancolle-replay/js/kcEQDATA.js');
const ENEMY_COMP_DATA_PATH = join(ROOT, 'vendor/kancolle-replay/js/kcENEMYCOMP.js');
const EDGES_DATA_PATH = join(ROOT, 'vendor/kancolle-replay/js/kcEDGES.js');
const SHIP_TRANS_PATH = join(ROOT, 'vendor/kc3-translations/data/en/ships.json');
const ITEM_TRANS_PATH = join(ROOT, 'vendor/kc3-translations/data/en/items.json');
const STYPE_TRANS_PATH = join(ROOT, 'vendor/kc3-translations/data/en/stype.json');

const OUT_DIR = join(ROOT, 'public/vendor');
const OUT_SHIPS_PATH = join(OUT_DIR, 'master-ships.json');
const OUT_EQ_PATH = join(OUT_DIR, 'master-equipment.json');
const OUT_ENEMY_COMPS_PATH = join(OUT_DIR, 'master-enemy-comps.json');
const OUT_MAP_EDGES_PATH = join(OUT_DIR, 'master-map-edges.json');

const SIM_VENDOR_SRC_DIR = join(ROOT, 'vendor/kancolle-replay');
const SIM_VENDOR_OUT_DIR = join(OUT_DIR, 'kancolle-replay');

function toNumber(value, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function toNullablePositiveInt(value) {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
}

function loadJsonIfExists(filePath, fallback) {
  if (!existsSync(filePath)) return fallback;
  return JSON.parse(readFileSync(filePath, 'utf8'));
}

function evalInSandbox(filePath, targetGlobals) {
  const code = readFileSync(filePath, 'utf8');
  const sandbox = vm.createContext(Object.create(null));
  vm.runInContext(code, sandbox, { filename: filePath, timeout: 5000 });
  const extracted = {};
  for (const key of targetGlobals) {
    extracted[key] = sandbox[key];
  }
  return extracted;
}

function resolveName(rawName, rawNameJP, translationMap, fallbackLabel) {
  const existing = typeof rawName === 'string' ? rawName.trim() : '';
  const jp = typeof rawNameJP === 'string' ? rawNameJP.trim() : '';
  if (existing.length > 0) return existing;
  if (jp.length > 0 && typeof translationMap[jp] === 'string' && translationMap[jp].trim().length > 0) {
    return translationMap[jp].trim();
  }
  if (jp.length > 0) return jp;
  return fallbackLabel;
}

function buildStypeLookup(stypeArray) {
  const map = new Map();
  if (!Array.isArray(stypeArray)) return map;
  for (let i = 1; i < stypeArray.length; i += 1) {
    const code = stypeArray[i];
    if (typeof code === 'string' && code.trim().length > 0 && !map.has(code)) {
      map.set(code, i);
    }
  }
  return map;
}

function compileShips(rawShipData, shipTranslations, stypeLookup) {
  const ships = [];

  for (const [key, raw] of Object.entries(rawShipData ?? {})) {
    const id = Number(key);
    if (!Number.isInteger(id) || id <= 0) continue;
    if (!raw || typeof raw !== 'object') continue;
    if (typeof raw.type !== 'string' || raw.type.trim().length === 0) continue;

    const nameJP = typeof raw.nameJP === 'string' ? raw.nameJP.trim() : '';
    const name = resolveName(raw.name, nameJP, shipTranslations, `Ship #${id}`);
    const type = raw.type.trim();
    const slots = Array.isArray(raw.SLOTS)
      ? raw.SLOTS.map((slot) => toNumber(slot, 0))
      : [];

    const hp = toNumber(raw.HP, 0);
    const luck = toNumber(raw.LUK, 0);

    const entry = {
      id,
      name,
      nameJP,
      type,
      stypeId: stypeLookup.get(type) ?? null,
      sclass: toNullablePositiveInt(raw.sclass),
      isAbyssal: id >= 1500,
      hp,
      hpMax: toNumber(raw.HPmax, hp),
      fp: toNumber(raw.FP, 0),
      fpBase: toNumber(raw.FPbase, toNumber(raw.FP, 0)),
      tp: toNumber(raw.TP, 0),
      tpBase: toNumber(raw.TPbase, toNumber(raw.TP, 0)),
      aa: toNumber(raw.AA, 0),
      aaBase: toNumber(raw.AAbase, toNumber(raw.AA, 0)),
      ar: toNumber(raw.AR, 0),
      arBase: toNumber(raw.ARbase, toNumber(raw.AR, 0)),
      ev: toNumber(raw.EV, 0),
      evBase: toNumber(raw.EVbase, toNumber(raw.EV, 0)),
      asw: toNumber(raw.ASW, 0),
      aswBase: toNumber(raw.ASWbase, toNumber(raw.ASW, 0)),
      los: toNumber(raw.LOS, 0),
      losBase: toNumber(raw.LOSbase, toNumber(raw.LOS, 0)),
      luck,
      luckMax: toNumber(raw.LUKmax, luck),
      range: toNumber(raw.RNG, 0),
      speed: toNumber(raw.SPD, 0),
      slots,
      slotCount: slots.length,
      fuel: toNumber(raw.fuel, 0),
      ammo: toNumber(raw.ammo, 0),
      nextId: toNullablePositiveInt(raw.next),
      prevId: toNullablePositiveInt(raw.prev),
      nextLevel: toNullablePositiveInt(raw.nextlvl),
    };

    if (raw.alwaysOASW === true) entry.alwaysOASW = true;
    if (raw.canOASW === true) entry.canOASW = true;
    if (raw.hasBuiltInFD === true) entry.hasBuiltInFD = true;
    if (raw.canZuiunCI === true) entry.canZuiunCI = true;
    if (typeof raw.attackSpecial === 'number' && raw.attackSpecial > 0) {
      entry.attackSpecial = raw.attackSpecial;
    }

    const excludeEquip = sanitizeSlotTypeMap(raw.excludeEquip);
    if (excludeEquip) entry.excludeEquip = excludeEquip;

    const onlyEquip = sanitizeSlotTypeMap(raw.onlyEquip);
    if (onlyEquip) entry.onlyEquip = onlyEquip;

    ships.push(entry);
  }

  ships.sort((a, b) => a.id - b.id);
  return ships;
}

function sanitizeSlotTypeMap(rawMap) {
  if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return null;
  const cleaned = {};
  for (const [slotKey, val] of Object.entries(rawMap)) {
    if (!Array.isArray(val)) continue;
    const ids = val.filter((n) => typeof n === 'number' && Number.isInteger(n) && n > 0);
    if (ids.length > 0) {
      cleaned[slotKey] = ids;
    }
  }
  return Object.keys(cleaned).length > 0 ? cleaned : null;
}

function compileEquipment(rawEqData, rawEqTypeData, itemTranslations) {
  const equipment = [];
  const typeMeta = rawEqTypeData && typeof rawEqTypeData === 'object' ? rawEqTypeData : {};

  for (const [key, raw] of Object.entries(rawEqData ?? {})) {
    const id = Number(key);
    if (!Number.isInteger(id) || id <= 0) continue;
    if (!raw || typeof raw !== 'object') continue;
    if (typeof raw.type !== 'number' || !Number.isFinite(raw.type)) continue;

    const nameJP = typeof raw.nameJP === 'string' ? raw.nameJP.trim() : '';
    const name = resolveName(raw.name, nameJP, itemTranslations, `Equipment #${id}`);
    const eqType = typeMeta[raw.type] && typeof typeMeta[raw.type] === 'object' ? typeMeta[raw.type] : {};

    const btype = raw.btype != null ? toNumber(raw.btype, 0) : toNumber(eqType.btype, 0);
    let atype = raw.atype != null ? toNumber(raw.atype, 0) : 0;
    if (raw.btype == null && eqType.btype) {
      if (btype === 4 && toNumber(raw.AA, 0) >= 2) atype = 6; // A_AIRRADAR
    }
    if (raw.atype == null && eqType.atype) {
      atype = toNumber(eqType.atype, 0);
      if (raw.image === 16) atype = 1; // A_HAGUN
      if (atype === 1 && toNumber(raw.AA, 0) >= 8) atype = 3; // A_HAFD
    }

    const entry = {
      id,
      name,
      nameJP,
      type: raw.type,
      typeName: typeof eqType.name === 'string' ? eqType.name : '',
      btype,
      atype,
      isAbyssal: id >= 1500,
      fp: toNumber(raw.FP, 0),
      tp: toNumber(raw.TP, 0),
      aa: toNumber(raw.AA, 0),
      ar: toNumber(raw.AR, 0),
      asw: toNumber(raw.ASW, 0),
      ev: toNumber(raw.EV, 0),
      los: toNumber(raw.LOS, 0),
      acc: toNumber(raw.ACC, 0),
      diveBomb: toNumber(raw.DIVEBOMB, 0),
      range: toNumber(raw.RNG, 0),
    };

    if (raw.isFighterBomber === true) entry.isFighterBomber = true;
    if (raw.isDCProjector === true) entry.isDCProjector = true;
    if (raw.isDCOnly === true) entry.isDCOnly = true;
    if (raw.isconcentrated === true || (atype === 7 && toNumber(raw.AA, 0) >= 9)) {
      entry.isConcentratedAa = true;
    }
    if (raw.isnightscout === true) entry.isNightScout = true;
    if (raw.noRedT === true) entry.noRedT = true;

    equipment.push(entry);
  }

  equipment.sort((a, b) => a.id - b.id);
  return equipment;
}

const VALID_FORMATIONS = new Set([1, 2, 3, 4, 5, 6, 11, 12, 13, 14]);
const WORLD_KEYS = [
  'World 1',
  'World 2',
  'World 3',
  'World 4',
  'World 5',
  'World 6',
  'World 7',
];

function sanitizeShipIds(rawIds) {
  if (!Array.isArray(rawIds)) return [];
  const ids = [];
  for (const value of rawIds) {
    const id = Number(value);
    if (Number.isInteger(id) && id > 0) {
      ids.push(id);
    }
  }
  return ids;
}

function isSubmarineShip(shipId, rawShipData) {
  const ship = rawShipData?.[shipId];
  if (!ship || typeof ship !== 'object') return false;
  return ship.type === 'SS' || ship.type === 'SSV';
}

function compileEnemyComps(rawEnemyComps, rawShipData) {
  const catalog = {};

  for (const worldKey of WORLD_KEYS) {
    const worldMaps = rawEnemyComps?.[worldKey];
    if (!worldMaps || typeof worldMaps !== 'object') continue;

    const mapIds = Object.keys(worldMaps).sort();
    for (const mapId of mapIds) {
      const rawNodes = worldMaps[mapId];
      if (!rawNodes || typeof rawNodes !== 'object') continue;

      const compiledNodes = {};
      const nodeIds = Object.keys(rawNodes).sort();

      for (const nodeId of nodeIds) {
        const rawVariants = rawNodes[nodeId];
        if (!rawVariants || typeof rawVariants !== 'object') continue;

        const entries = [];
        for (const variant of Object.values(rawVariants)) {
          if (!variant || typeof variant !== 'object' || !Array.isArray(variant.c)) {
            continue;
          }

          const shipIds = sanitizeShipIds(variant.c);
          if (shipIds.length === 0) continue;

          const escortShipIds = sanitizeShipIds(variant.ce);
          const rawFormation = Number(variant.f);
          const formation = VALID_FORMATIONS.has(rawFormation)
            ? rawFormation
            : escortShipIds.length > 0
              ? 14
              : 1;
          const weight =
            typeof variant.weight === 'number' && Number.isFinite(variant.weight) && variant.weight > 0
              ? variant.weight
              : 1;

          const entry = {
            shipIds,
            formation,
            weight,
          };

          if (escortShipIds.length > 0) {
            entry.escortShipIds = escortShipIds;
          }
          if (variant.nb === true) {
            entry.isNightBattle = true;
          }
          if (variant.air === true) {
            entry.isAirRaid = true;
          }

          const allIds = escortShipIds.length > 0 ? [...shipIds, ...escortShipIds] : shipIds;
          if (allIds.length > 0 && allIds.every((id) => isSubmarineShip(id, rawShipData))) {
            entry.isSubNode = true;
          }

          entries.push(entry);
        }

        if (entries.length > 0) {
          compiledNodes[nodeId] = entries;
        }
      }

      if (Object.keys(compiledNodes).length > 0) {
        catalog[mapId] = compiledNodes;
      }
    }
  }

  return catalog;
}

const VALID_WORLD_MAP_COUNTS = {
  1: 6,
  2: 5,
  3: 5,
  4: 5,
  5: 5,
  6: 5,
  7: 5,
};

function normalizeEdgeNode(node) {
  if (typeof node !== 'string') return '';
  const trimmed = node.trim();
  return trimmed === 'Start' ? 'START' : trimmed;
}

function compileMapEdges(rawEdges) {
  const result = {};

  for (let world = 1; world <= 7; world += 1) {
    const maxMap = VALID_WORLD_MAP_COUNTS[world];
    for (let map = 1; map <= maxMap; map += 1) {
      const mapId = `${world}-${map}`;
      const rawMapEdges = rawEdges?.[`World ${mapId}`];
      if (!rawMapEdges || typeof rawMapEdges !== 'object') continue;

      const adjacency = new Map();
      for (const pair of Object.values(rawMapEdges)) {
        if (!Array.isArray(pair) || pair.length < 2) continue;
        const from = normalizeEdgeNode(pair[0]);
        const to = normalizeEdgeNode(pair[1]);
        if (!from || !to) continue;
        if (!adjacency.has(from)) adjacency.set(from, new Set());
        adjacency.get(from).add(to);
      }

      const sortedGraph = {};
      for (const from of [...adjacency.keys()].sort()) {
        sortedGraph[from] = [...adjacency.get(from)].sort();
      }
      result[mapId] = sortedGraph;
    }
  }

  return result;
}

function main() {
  const { SHIPDATA } = evalInSandbox(SHIP_DATA_PATH, ['SHIPDATA']);
  const { EQDATA, EQTDATA } = evalInSandbox(EQ_DATA_PATH, ['EQDATA', 'EQTDATA']);
  const { ENEMYCOMPS } = evalInSandbox(ENEMY_COMP_DATA_PATH, ['ENEMYCOMPS']);
  const { EDGES } = evalInSandbox(EDGES_DATA_PATH, ['EDGES']);

  const shipTranslations = loadJsonIfExists(SHIP_TRANS_PATH, {});
  const itemTranslations = loadJsonIfExists(ITEM_TRANS_PATH, {});
  const stypeList = loadJsonIfExists(STYPE_TRANS_PATH, []);
  const stypeLookup = buildStypeLookup(stypeList);

  const ships = compileShips(SHIPDATA, shipTranslations, stypeLookup);
  const equipment = compileEquipment(EQDATA, EQTDATA, itemTranslations);
  const enemyComps = compileEnemyComps(ENEMYCOMPS, SHIPDATA);
  const mapEdges = compileMapEdges(EDGES);

  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(OUT_SHIPS_PATH, JSON.stringify(ships, null, 2) + '\n', 'utf8');
  writeFileSync(OUT_EQ_PATH, JSON.stringify(equipment, null, 2) + '\n', 'utf8');
  writeFileSync(OUT_ENEMY_COMPS_PATH, JSON.stringify(enemyComps, null, 2) + '\n', 'utf8');
  writeFileSync(OUT_MAP_EDGES_PATH, JSON.stringify(mapEdges, null, 2) + '\n', 'utf8');

  rmSync(SIM_VENDOR_OUT_DIR, { recursive: true, force: true });
  mkdirSync(SIM_VENDOR_OUT_DIR, { recursive: true });
  cpSync(
    join(SIM_VENDOR_SRC_DIR, 'worker-sim-runStats.js'),
    join(SIM_VENDOR_OUT_DIR, 'worker-sim-runStats.js'),
    { recursive: true },
  );
  cpSync(join(SIM_VENDOR_SRC_DIR, 'js'), join(SIM_VENDOR_OUT_DIR, 'js'), {
    recursive: true,
  });
  const workerScriptOrder = [
    'js/kcSHIPDATA.js',
    'js/kcEQDATA.js',
    'js/shared.js',
    'js/kcships.js',
    'js/kcsim.js',
    'js/kcsimcombined.js',
    'js/simulator-ui/common.js',
    'js/simulator-ui/time-battle.js',
    'js/simulator-ui/sim-interface.js',
  ];
  const bundledWorkerLibs = workerScriptOrder
    .map((relPath) => `// --- ${relPath} ---\n${readFileSync(join(SIM_VENDOR_SRC_DIR, relPath), 'utf8')}`)
    .join('\n;\n');
  writeFileSync(join(SIM_VENDOR_OUT_DIR, 'kancolle-replay-bundle.js'), bundledWorkerLibs + '\n', 'utf8');

  writeFileSync(
    join(SIM_VENDOR_OUT_DIR, 'worker-bridge.js'),
    [
      'self.onerror = function(msg, url, line, col, err) {',
      '  self.postMessage({ type: "error", message: (err && err.stack) || (msg + " (" + url + ":" + line + ":" + col + ")") });',
      '};',
      'try {',
      '  importScripts("kancolle-replay-bundle.js");',
      '} catch (err) {',
      '  self.postMessage({ type: "error", message: "importScripts failed: " + String(err && err.stack || err) });',
      '}',
      'var __eqDataReady = false;',
      'var __eqDataLoading = false;',
      'var __eqDataWaiters = [];',
      'function ensureEqDataReady(cb) {',
      '  if (__eqDataReady) { cb(); return; }',
      '  __eqDataWaiters.push(cb);',
      '  if (__eqDataLoading) return;',
      '  __eqDataLoading = true;',
      '  initEQDATA(function() {',
      '    __eqDataReady = true;',
      '    __eqDataLoading = false;',
      '    var q = __eqDataWaiters.splice(0);',
      '    for (var i = 0; i < q.length; i++) q[i]();',
      '  });',
      '}',
      'onmessage = function(e) {',
      '  try {',
      '    switch (e.data.type) {',
      '      case "init":',
      '        ensureEqDataReady(function() {',
      '          try {',
      '            if (typeof MECHANICS !== "undefined") MECHANICS.specialAttacks = true;',
      '            SIM.runStatsWorker(self, e.data.dataInput, e.data.dataReplay, e.data.numSim);',
      '          } catch (err) {',
      '            self.postMessage({ type: "error", message: "runStatsWorker failed: " + String(err && err.stack || err) });',
      '          }',
      '        });',
      '        break;',
      '      case "cancel":',
      '        if (typeof SIM !== "undefined") SIM.cancelRun = true;',
      '        break;',
      '    }',
      '  } catch (err) {',
      '    self.postMessage({ type: "error", message: "worker onmessage failed: " + String(err && err.stack || err) });',
      '  }',
      '};',
      '',
    ].join('\n'),
    'utf8',
  );

  const mapCount = Object.keys(enemyComps).length;
  const nodeCount = Object.values(enemyComps).reduce(
    (sum, nodes) => sum + Object.keys(nodes).length,
    0,
  );

  const edgeMapCount = Object.keys(mapEdges).length;

  console.log(
    `Built master data: ${ships.length} ships -> ${OUT_SHIPS_PATH}, ${equipment.length} equipment -> ${OUT_EQ_PATH}, ${mapCount} maps (${nodeCount} nodes) -> ${OUT_ENEMY_COMPS_PATH}, ${edgeMapCount} maps -> ${OUT_MAP_EDGES_PATH}, simulator worker -> ${SIM_VENDOR_OUT_DIR}`,
  );
}

main();

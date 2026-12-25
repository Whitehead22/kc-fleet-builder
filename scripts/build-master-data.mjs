#!/usr/bin/env node
/**
 * Compiles vendor KanColle master data (`kcSHIPDATA.js`, `kcEQDATA.js`) and
 * English translations (`kc3-translations`) into clean, typed JSON catalogs in
 * `public/vendor/master-ships.json` and `public/vendor/master-equipment.json`.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

const SHIP_DATA_PATH = join(ROOT, 'vendor/kancolle-replay/js/kcSHIPDATA.js');
const EQ_DATA_PATH = join(ROOT, 'vendor/kancolle-replay/js/kcEQDATA.js');
const SHIP_TRANS_PATH = join(ROOT, 'vendor/kc3-translations/data/en/ships.json');
const ITEM_TRANS_PATH = join(ROOT, 'vendor/kc3-translations/data/en/items.json');
const STYPE_TRANS_PATH = join(ROOT, 'vendor/kc3-translations/data/en/stype.json');

const OUT_DIR = join(ROOT, 'public/vendor');
const OUT_SHIPS_PATH = join(OUT_DIR, 'master-ships.json');
const OUT_EQ_PATH = join(OUT_DIR, 'master-equipment.json');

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

    ships.push(entry);
  }

  ships.sort((a, b) => a.id - b.id);
  return ships;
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

    const entry = {
      id,
      name,
      nameJP,
      type: raw.type,
      typeName: typeof eqType.name === 'string' ? eqType.name : '',
      btype: toNumber(raw.btype, toNumber(eqType.btype, 0)),
      atype: toNumber(raw.atype, toNumber(eqType.atype, 0)),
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

    equipment.push(entry);
  }

  equipment.sort((a, b) => a.id - b.id);
  return equipment;
}

function main() {
  const { SHIPDATA } = evalInSandbox(SHIP_DATA_PATH, ['SHIPDATA']);
  const { EQDATA, EQTDATA } = evalInSandbox(EQ_DATA_PATH, ['EQDATA', 'EQTDATA']);

  const shipTranslations = loadJsonIfExists(SHIP_TRANS_PATH, {});
  const itemTranslations = loadJsonIfExists(ITEM_TRANS_PATH, {});
  const stypeList = loadJsonIfExists(STYPE_TRANS_PATH, []);
  const stypeLookup = buildStypeLookup(stypeList);

  const ships = compileShips(SHIPDATA, shipTranslations, stypeLookup);
  const equipment = compileEquipment(EQDATA, EQTDATA, itemTranslations);

  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(OUT_SHIPS_PATH, JSON.stringify(ships, null, 2) + '\n', 'utf8');
  writeFileSync(OUT_EQ_PATH, JSON.stringify(equipment, null, 2) + '\n', 'utf8');

  console.log(
    `Built master data: ${ships.length} ships -> ${OUT_SHIPS_PATH}, ${equipment.length} equipment -> ${OUT_EQ_PATH}`,
  );
}

main();

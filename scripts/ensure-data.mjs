#!/usr/bin/env node
/**
 * Ensures compiled community master data and simulator worker assets exist in
 * `public/vendor/` before dev/test/build runs.
 *
 * Flags:
 *   --check  Verify compiled files only (exits 0 if present, 1 if missing; never downloads/builds).
 *
 * Environment:
 *   KC_ENSURE_DATA_SOFT=1  Exit 0 even if sync/build fails (e.g. offline machine).
 */

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

const COMPILED_FILES = [
  'public/vendor/master-ships.json',
  'public/vendor/master-equipment.json',
  'public/vendor/master-enemy-comps.json',
  'public/vendor/master-map-edges.json',
  'public/vendor/kancolle-replay/worker-bridge.js',
];

const RAW_VENDOR_FILES = [
  'vendor/kancolle-replay/js/kcSHIPDATA.js',
  'vendor/kancolle-replay/js/kcEQDATA.js',
  'vendor/kancolle-replay/js/kcENEMYCOMP.js',
  'vendor/kc3-translations/data/en/ships.json',
];

function getMissingFiles(relPaths) {
  return relPaths.filter((rel) => !existsSync(join(ROOT, rel)));
}

function runNodeScript(scriptRelPath) {
  const scriptPath = join(ROOT, scriptRelPath);
  const result = spawnSync(process.execPath, [scriptPath], {
    cwd: ROOT,
    stdio: 'inherit',
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(`${scriptRelPath} exited with status ${result.status ?? 'unknown'}`);
  }
}

function printBoxedOfflineError(reason, missingCompiled) {
  const lines = [
    'KC Fleet Builder: Community master data is missing or could not be built.',
    '',
    `Reason: ${reason}`,
    ...(missingCompiled.length > 0
      ? ['Missing compiled files:', ...missingCompiled.map((f) => `  - ${f}`), '']
      : ['']),
    'How to fix:',
    '  1. Connect to the internet (or ensure GitHub access is available).',
    '  2. Run: pnpm sync:data',
    '  3. Restart: pnpm dev',
  ];

  const maxLen = lines.reduce((m, l) => Math.max(m, l.length), 0);
  const border = `+${'-'.repeat(maxLen + 4)}+`;
  const boxed = [
    border,
    ...lines.map((l) => `|  ${l.padEnd(maxLen, ' ')}  |`),
    border,
  ].join('\n');

  console.error(`\n${boxed}\n`);
}

function main() {
  const checkOnly = process.argv.includes('--check');
  const softFail = process.env.KC_ENSURE_DATA_SOFT === '1';
  const missingCompiled = getMissingFiles(COMPILED_FILES);

  if (checkOnly) {
    if (missingCompiled.length === 0) {
      console.log('[ensure-data] Community master data ready.');
      process.exit(0);
    }
    console.error('[ensure-data] Missing compiled community data files:');
    for (const rel of missingCompiled) {
      console.error(`  - ${rel}`);
    }
    process.exit(1);
  }

  if (missingCompiled.length === 0) {
    console.log('[ensure-data] Community master data ready.');
    process.exit(0);
  }

  try {
    const missingRaw = getMissingFiles(RAW_VENDOR_FILES);
    if (missingRaw.length === 0) {
      console.log('[ensure-data] Raw vendor data found; building master data...');
      runNodeScript('scripts/build-master-data.mjs');
    } else {
      console.log('[ensure-data] Syncing and building community master data...');
      runNodeScript('scripts/sync-community-data.mjs');
      runNodeScript('scripts/build-master-data.mjs');
    }

    const stillMissing = getMissingFiles(COMPILED_FILES);
    if (stillMissing.length > 0) {
      throw new Error(`Expected compiled files still missing: ${stillMissing.join(', ')}`);
    }

    console.log('[ensure-data] Community master data ready.');
    process.exit(0);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const stillMissing = getMissingFiles(COMPILED_FILES);
    printBoxedOfflineError(message, stillMissing);
    process.exit(softFail ? 0 : 1);
  }
}

main();

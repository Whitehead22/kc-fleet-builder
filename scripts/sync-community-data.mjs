#!/usr/bin/env node
/**
 * Reproducibly syncs MIT-licensed community data & simulator engine files from:
 * - KC3Kai/kancolle-replay (battle simulator engine, master ship/equip/enemy/map data, bonuses)
 * - KC3Kai/kc3-translations (English ship & equipment names)
 *
 * Writes files into `vendor/` (gitignored) with a manifest recording upstream SHAs.
 * Idempotent: skips already-present files unless `--force` is passed.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const VENDOR_DIR = join(ROOT, 'vendor');
const FORCE = process.argv.includes('--force');

const SOURCES = [
  {
    repo: 'KC3Kai/kancolle-replay',
    branch: 'master',
    destDir: join(VENDOR_DIR, 'kancolle-replay'),
    files: [
      'LICENSE',
      'js/kcsim.js',
      'js/kcsimcombined.js',
      'js/kcships.js',
      'js/shared.js',
      'js/simulator-ui/common.js',
      'js/simulator-ui/time-battle.js',
      'js/simulator-ui/sim-interface.js',
      'js/kcSHIPDATA.js',
      'js/kcEQDATA.js',
      'js/kcENEMYCOMP.js',
      'js/kcMAPDATA.js',
      'js/kcEDGES.js',
      'js/data/mst_slotitem_bonus.json',
      'js/data/country_ctype.json',
      'js/data/shell_range_weights.json',
      'worker-sim-runStats.js',
    ],
  },
  {
    repo: 'KC3Kai/kc3-translations',
    branch: 'master',
    destDir: join(VENDOR_DIR, 'kc3-translations'),
    files: [
      'LICENSE',
      'data/en/ships.json',
      'data/en/items.json',
      'data/en/stype.json',
    ],
  },
];

async function fetchRawFile(repo, ref, filePath) {
  const url = `https://raw.githubusercontent.com/${repo}/${ref}/${filePath}`;
  const res = await fetch(url);
  if (res.ok) {
    return Buffer.from(await res.arrayBuffer());
  }
  // Fallback to gh api if raw.githubusercontent.com is blocked in restricted environments
  try {
    const b64 = execFileSync(
      'gh',
      ['api', `repos/${repo}/contents/${filePath}?ref=${ref}`, '--jq', '.content'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
    return Buffer.from(b64.replace(/\s+/g, ''), 'base64');
  } catch {
    throw new Error(`Failed to fetch ${repo}/${filePath} (HTTP ${res.status})`);
  }
}

async function resolveHeadSha(repo, branch) {
  try {
    const out = execFileSync(
      'gh',
      ['api', `repos/${repo}/commits/${branch}`, '--jq', '.sha'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
    return out.trim();
  } catch {
    return branch;
  }
}

async function main() {
  mkdirSync(VENDOR_DIR, { recursive: true });
  const manifest = { syncedAt: new Date().toISOString(), sources: {} };

  for (const src of SOURCES) {
    const sha = await resolveHeadSha(src.repo, src.branch);
    manifest.sources[src.repo] = { branch: src.branch, sha, files: [] };

    for (const file of src.files) {
      const target = join(src.destDir, file);
      mkdirSync(dirname(target), { recursive: true });
      if (!FORCE && existsSync(target)) {
        manifest.sources[src.repo].files.push(file);
        continue;
      }
      process.stdout.write(`Syncing ${src.repo}:${file}...\n`);
      const content = await fetchRawFile(src.repo, sha, file);
      writeFileSync(target, content);
      manifest.sources[src.repo].files.push(file);
    }
  }

  writeFileSync(join(VENDOR_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log('Community data sync complete.');
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});

#!/usr/bin/env node
// Copies the shared FX engine (tools/game-lab/templates/common/src/fx*.js) into every lab game that uses it, so each game
// stays a plain folder of ES modules (no bundler) while there is still only ONE source of the FX code.
//   node tools/game-lab/sync-fx.mjs          copy into games whose main.js imports ./fx.js
//   node tools/game-lab/sync-fx.mjs --check  fail (exit 1) when a game's copy differs from the template
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = join(ROOT, 'tools/game-lab/templates/common/src');
const GAMES = join(ROOT, 'apps/game-lab');
const FILES = readdirSync(SRC).filter((f) => /^fx(-[a-z]+)?\.js$/.test(f)).sort();
const check = process.argv.includes('--check');

let bad = 0, copied = 0;
for (const g of readdirSync(GAMES, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
  const src = join(GAMES, g, 'src'); const main = join(src, 'main.js');
  if (!existsSync(main) || !/from '\.\/fx\.js'/.test(readFileSync(main, 'utf8'))) continue;
  for (const f of FILES) {
    const want = readFileSync(join(SRC, f), 'utf8'); const dest = join(src, f);
    const have = existsSync(dest) ? readFileSync(dest, 'utf8') : null;
    if (have === want) continue;
    if (check) { console.error(`out of date: apps/game-lab/${g}/src/${f}`); bad++; }
    else { writeFileSync(dest, want); copied++; }
  }
  console.log(`${check ? 'checked' : 'synced'} ${g}`);
}
if (check && bad) { console.error(`${bad} FX file(s) differ from the template. Run: node tools/game-lab/sync-fx.mjs`); process.exit(1); }
if (!check) console.log(`${copied} file(s) written (${FILES.join(', ')})`);

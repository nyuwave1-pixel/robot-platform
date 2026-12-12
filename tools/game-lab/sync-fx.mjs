// Copies the shared FX engine (tools/game-lab/templates/common/src/fx) into every lab game's src/fx.
// Games are deployed as standalone static folders, so each needs its own copy; this keeps them byte-identical
// to the single source (edit the template, never a game's copy).
//   node tools/game-lab/sync-fx.mjs            copy into games that already use FX (have src/fx) + any named
//   node tools/game-lab/sync-fx.mjs --all      copy into every game in apps/game-lab
//   node tools/game-lab/sync-fx.mjs --check    exit 1 if any game's copy differs from the source (CI)
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = join(ROOT, 'tools', 'game-lab', 'templates', 'common', 'src', 'fx');
const GAMES = join(ROOT, 'apps', 'game-lab');
const HEADER = '// GENERATED from tools/game-lab/templates/common/src/fx — edit there, then run: node tools/game-lab/sync-fx.mjs\n';

const args = process.argv.slice(2);
const check = args.includes('--check'), all = args.includes('--all');
const named = args.filter((a) => !a.startsWith('--'));
const files = readdirSync(SRC).filter((f) => f.endsWith('.js')).sort();
const games = readdirSync(GAMES, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
  .filter((g) => all || named.includes(g) || existsSync(join(GAMES, g, 'src', 'fx')));

let bad = 0;
for (const g of games) {
  const dest = join(GAMES, g, 'src', 'fx');
  for (const f of files) {
    const want = HEADER + readFileSync(join(SRC, f), 'utf8');
    const p = join(dest, f), have = existsSync(p) ? readFileSync(p, 'utf8') : null;
    if (have === want) continue;
    if (check) { console.error(`out of date: apps/game-lab/${g}/src/fx/${f}`); bad++; continue; }
    mkdirSync(dest, { recursive: true }); writeFileSync(p, want); console.log(`wrote apps/game-lab/${g}/src/fx/${f}`);
  }
  if (existsSync(dest)) for (const f of readdirSync(dest)) if (!files.includes(f)) {
    if (check) { console.error(`stale file: apps/game-lab/${g}/src/fx/${f}`); bad++; } else { rmSync(join(dest, f)); console.log(`removed apps/game-lab/${g}/src/fx/${f}`); }
  }
}
if (check) { if (bad) { console.error(`${bad} FX file(s) out of sync — run node tools/game-lab/sync-fx.mjs`); process.exit(1); } console.log(`FX copies in sync (${games.length} games, ${files.length} files)`); }

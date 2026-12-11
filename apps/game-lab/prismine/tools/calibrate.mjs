// Plays every level many times with a varied bot (random pick among its 3 best swaps) and reports win rate, moves used and
// scores. With --write it rewrites `moves`, score goals and `stars` in src/levels-data.js:
//   moves  = 75th-percentile moves the bot needed × 1.25 (+2), so a careful player has room but not much
//   score goals (levels whose only goal is score) = the bot's median score after half the moves
//   stars  = [1, bot median final score, bot 90th percentile × 1.1] rounded to 100
//   node tools/calibrate.mjs [--runs 40] [--write]
import { readFileSync, writeFileSync } from 'node:fs';
import { newRun, LEVELS } from '../src/logic.js';
import { botPlay } from '../src/bot.js';
const args = process.argv.slice(2), RUNS = +(args[args.indexOf('--runs') + 1] || 40) || 40, WRITE = args.includes('--write');
const mul = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const q = (arr, p) => { const s = [...arr].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const r100 = (x) => Math.round(x / 100) * 100;
function play(L, k, overrides = {}) {
  const S = newRun(L.id); Object.assign(S.L = { ...S.L, ...overrides }); S.movesLeft = S.L.moves;
  const trail = []; botPlay(S, { pickTop: 3, rand: mul(L.seed * 977 + k), onMove: (T) => trail.push(T.score) });
  return { won: !!S.result?.won, used: S.moves, score: S.score, trail };
}
const out = [];
for (const L of LEVELS) {
  const onlyScore = Object.keys(L.goals).length === 1 && L.goals.score;
  let moves = L.moves, goals = L.goals;
  if (onlyScore) {
    const runs = Array.from({ length: RUNS }, (_, k) => play(L, k, { goals: { score: 1e9 } }));
    goals = { score: r100(q(runs.map((r) => r.trail[Math.floor(L.moves * 0.5) - 1] ?? r.score), 0.5)) };
  } else {
    const runs = Array.from({ length: RUNS }, (_, k) => play(L, k, { moves: 99 }));
    moves = Math.ceil(q(runs.filter((r) => r.won).map((r) => r.used), 0.75) * 1.25) + 2;
  }
  const fin = Array.from({ length: RUNS }, (_, k) => play(L, 1000 + k, { moves, goals }));
  const wins = fin.filter((r) => r.won), scores = wins.map((r) => r.score);
  const stars = [1, r100(q(scores, 0.5)), r100(q(scores, 0.9) * 1.1)];
  out.push({ id: L.id, moves, goals, stars });
  console.log(L.id.padEnd(4), 'moves', String(moves).padStart(2), 'goals', JSON.stringify(goals).padEnd(32), 'win', `${wins.length}/${RUNS}`, 'used p50', q(wins.map((r) => r.used), 0.5), 'stars', stars.join('/'));
}
if (WRITE) {
  let src = readFileSync(new URL('../src/levels-data.js', import.meta.url), 'utf8');
  for (const o of out) {
    src = src.replace(new RegExp(`(id: '${o.id}',[^\\n]*?moves: )\\d+(, goals: )(\\{[^\\n]*?\\})(,\\s*\\n?\\s*(?:tip|layout|stars))`), (m, a, b, g, rest) => `${a}${o.moves}${b}${JSON.stringify(o.goals).replace(/"(\w+)":/g, '$1: ').replace(/,(?=\S)/g, ', ').replace(/^\{/, '{ ').replace(/\}$/, ' }')}${rest}`);
    src = src.replace(new RegExp(`(id: '${o.id}',[^\\n]*?)(, stars: \\[[^\\]]*\\])?(\\s*,\\s*\\n?\\s*(?:tip|layout))`), (m, a, _s, rest) => `${a}, stars: [${o.stars.join(', ')}]${rest}`);
  }
  writeFileSync(new URL('../src/levels-data.js', import.meta.url), src);
  console.log('wrote src/levels-data.js');
}

// Test bot (not used by the game): spends gold where a tower covers the most path, mixes in frost and cannons, upgrades
// when that is better value. Proves every level can be won and makes replay proofs for the verifier tests.
import { newGame, apply, canDo, canBuildAt, stats, upgradeCost, finishWave, TOWERS, COLS, ROWS, LEVELS, posAt } from './logic.js';

/** How much of the path a tower at (x, y) with this range covers (samples every 0.25 cells). */
function coverage(S, x, y, range) {
  let n = 0; for (let d = 0; d < S.P.total; d += 0.25) { const p = posAt(S.P, d); if (Math.hypot(p.x - x - 0.5, p.y - y - 0.5) <= range) n++; } return n;
}
function bestCell(S, kind) {
  let best = null;
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (canBuildAt(S, x, y)) { const v = coverage(S, x, y, TOWERS[kind].range); if (!best || v > best.v) best = { v, x, y }; }
  return best;
}
export function bot(S) {
  while (true) {
    finishWave(S); if (S.result) break;
    for (let guard = 0; guard < 40; guard++) {
      const frost = S.towers.filter((t) => t.kind === 'frost').length, opts = [];
      for (const k of ['arrow', 'cannon', 'frost']) {
        if (k === 'frost' && frost >= 2) continue;
        const c = bestCell(S, k); if (!c || S.gold < TOWERS[k].cost) continue;
        const st = stats({ kind: k, level: 1 }), val = c.v * (st.dmg + (st.slow ? 6 : 0)) * (st.splash ? 1.8 : 1) / st.rate / TOWERS[k].cost;
        opts.push({ val, cmd: { a: 'build', x: c.x, y: c.y, k } });
      }
      for (const t of S.towers) {
        if (canDo(S, { a: 'up', x: t.x, y: t.y })) continue;
        const a = stats(t), b = stats({ ...t, level: t.level + 1 }), c = coverage(S, t.x, t.y, b.range);
        opts.push({ val: c * (b.dmg - a.dmg + 2) * (b.splash ? 1.8 : 1) / b.rate / upgradeCost(t), cmd: { a: 'up', x: t.x, y: t.y } });
      }
      if (!opts.length) break;
      opts.sort((p, q) => q.val - p.val); apply(S, opts[0].cmd);
    }
    apply(S, { a: 'wave' });
  }
  return S;
}
export const simulate = () => LEVELS.map((L) => { const S = bot(newGame(L.id)); return { id: L.id, ...S.result }; });

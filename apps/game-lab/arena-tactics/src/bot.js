// Test bot (not used by the game): each hero uses the enemy planner; the medic first patches up a hurt neighbour.
// It proves every mission can be won and produces replay proofs for the verifier tests.
import { newGame, apply, canDo, plan, reach, def, dist, canHit, damage, MISSIONS } from './logic.js';

/** Damage the enemies could deal to a hero standing on (x, y) next enemy phase. */
function threat(S, u, x, y) {
  const me = { ...u, x, y }; let n = 0;
  for (const e of S.units) if (e.side === 'e' && e.hp > 0) {
    if (reach(S, e).some(([ex, ey]) => canHit(S, e, me, { x: ex, y: ey }))) n += damage(S, e, me);
  }
  return n;
}
/** Heroes: hit the best target from the safest square; if nothing is in reach, hold the safest square near the squad. */
function heroPlan(S, u) {
  const foes = S.units.filter((t) => t.hp > 0 && t.side === 'e'); let best = null;
  for (const [x, y] of reach(S, u)) {
    const at = { x, y }, th = threat(S, u, x, y);
    for (const t of foes) if (canHit(S, u, t, at)) {
      const d = damage(S, u, t, at), v = (d >= t.hp ? 1000 : 0) + d * 20 - t.hp - th * 3;
      if (!best || v > best.v) best = { v, x, y, t };
    }
  }
  if (best) return [best.x, best.y, best.t];
  const mates = S.units.filter((t) => t.side === 'p' && t.hp > 0 && t !== u);
  let m = null;
  for (const [x, y] of reach(S, u)) {
    const near = Math.min(...foes.map((t) => dist({ x, y }, t))), team = mates.length ? Math.min(...mates.map((t) => dist({ x, y }, t))) : 0;
    const v = -threat(S, u, x, y) * 3 - near * 0.5 - team * 0.8;
    if (!m || v > m.v) m = { v, x, y };
  }
  return [m.x, m.y, null];
}

export function bot(S, style = 'careful') {
  while (!S.result) {
    for (const u of S.units) {
      if (u.side !== 'p' || u.hp <= 0 || S.result) continue;
      if (def(u).heal) {
        const hurt = S.units.filter((t) => t.side === 'p' && t.hp > 0 && t !== u && t.hp <= def(t).hp * 0.6).sort((a, b) => a.hp - b.hp)[0];
        if (hurt) {
          const spot = reach(S, u).filter(([x, y]) => dist({ x, y }, hurt) <= 1).sort((p, q) => dist({ x: p[0], y: p[1] }, u) - dist({ x: q[0], y: q[1] }, u))[0];
          if (spot) { if (spot[0] !== u.x || spot[1] !== u.y) apply(S, { a: 'move', u: u.id, x: spot[0], y: spot[1] }); if (!canDo(S, { a: 'heal', u: u.id, t: hurt.id })) { apply(S, { a: 'heal', u: u.id, t: hurt.id }); continue; } }
        }
      }
      const [x, y, t] = style === 'careful' ? heroPlan(S, u) : plan(S, u);
      if ((x !== u.x || y !== u.y) && !canDo(S, { a: 'move', u: u.id, x, y })) apply(S, { a: 'move', u: u.id, x, y });
      if (t && !canDo(S, { a: 'attack', u: u.id, t: t.id })) apply(S, { a: 'attack', u: u.id, t: t.id });
    }
    if (!S.result) apply(S, { a: 'end' });
  }
  return S;
}
/** Both styles on every mission; `best` is the winning (or higher-scoring) run. */
export function bestRun(id) {
  const runs = ['careful', 'bold'].map((st) => bot(newGame(id), st));
  return runs.sort((a, b) => b.result.score - a.result.score)[0];
}
export const simulate = () => MISSIONS.map((m) => ({ id: m.id, ...bestRun(m.id).result }));

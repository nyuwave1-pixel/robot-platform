// Flasks (one-shot consumables), the incoming-damage preview, and proof that neither disturbs runs that ignore them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newRun, apply, legal, choices, encode, decode, incoming, flaskActions, FLASKS, FLASK_SLOTS, HEROES } from '../src/logic.js';
import { verify, encodeActions } from '../src/verify.js';
import { botAction } from '../src/bot.js';
import { playRun } from '../tools/sim.mjs';

const firstFight = (hero, seed = 9) => { const S = newRun({ seed, hero }); apply(S, { a: 'go', k: choices(S)[0] }); return S; };

test('every hero starts with one known flask and an empty rest of the belt', () => {
  for (const h of Object.keys(HEROES)) { const S = newRun({ seed: 3, hero: h }); assert.equal(S.flasks.length, 1); assert.ok(FLASKS[S.flasks[0]]); assert.ok(FLASK_SLOTS >= 3); }
});

test('each flask does what its text says, costs no energy or card, and is used up', () => {
  const S = firstFight('warden'), c = S.combat, e = c.enemies[0];
  e.hp = e.maxHp = 100; e.block = 0; c.P.st = {};
  const drink = (id, t = -1) => { S.flasks = [id]; const hand = c.hand.length; apply(S, { a: 'flask', s: 0, t }); assert.equal(S.flasks.length, 0, id + ' is used up'); return hand; };
  const en = c.energy; drink('fire', 0); assert.equal(e.hp, 80, 'fire: 20 damage'); assert.equal(c.energy, en, 'free');
  e.block = 5; drink('fire', 0); assert.equal(e.hp, 65, 'fire is stopped by block like any hit'); assert.equal(e.block, 0);
  const b = c.P.block; drink('iron'); assert.equal(c.P.block, b + 12);
  drink('vigor'); assert.equal(c.energy, en + 2);
  c.P.hp = 10; drink('mend'); assert.equal(c.P.hp, 25); c.P.hp = S.maxHp - 4; drink('mend'); assert.equal(c.P.hp, S.maxHp, 'never above max');
  drink('haze'); assert.equal(e.st.weak, 3);
  const h = drink('sight'); assert.equal(c.hand.length, Math.min(10, h + 3));
  assert.equal(S.flasksUsed, 8); assert.equal(c.played, 0, 'a flask is not a card (echo / cog do not count it)');
});

test('illegal flask actions throw: empty slot, dead or missing target, outside combat', () => {
  const S = firstFight('arcanist'); S.flasks = ['fire'];
  assert.throws(() => apply(S, { a: 'flask', s: 1, t: 0 })); assert.throws(() => apply(S, { a: 'flask', s: 0, t: 7 })); assert.throws(() => apply(S, { a: 'flask', s: 0, t: -1 }));
  S.flasks = ['iron']; assert.throws(() => apply(S, { a: 'flask', s: 0, t: 0 }), 'a self flask takes no target');
  const M = newRun({ seed: 2 }); assert.throws(() => apply(M, { a: 'flask', s: 0, t: -1 }), 'not on the map');
  assert.equal(flaskActions(M).length, 0);
  assert.ok(legal(S).every((x) => x.a !== 'flask'), 'legal() is unchanged for older callers');
});

test('a killing flask ends the fight; flask actions round-trip the codec', () => {
  const S = firstFight('arcanist'); S.flasks = ['fire'];
  for (const e of S.combat.enemies) e.hp = 1;
  while (S.phase === 'combat') { const a = flaskActions(S)[0] || (S.flasks = ['fire'], flaskActions(S)[0]); assert.deepEqual(decode(encode(a)), a); apply(S, a); }
  assert.equal(S.phase, 'reward');
  assert.deepEqual(decode('bf'), { a: 'buyflask' }); assert.equal(encode({ a: 'buyflask' }), 'bf');
});

test('flasks drop on the way (elites always), the belt never exceeds its slots, the shop sells one', () => {
  let drops = 0, eliteRewards = 0, bought = 0, left = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const S = newRun({ seed: seed * 977, hero: seed % 2 ? 'warden' : 'arcanist' }); let n = 0;
    while (!S.result && n++ < 20000) {
      if (S.phase === 'shop') { const f = flaskActions(S)[0]; if (f) { const g = S.gold, p = S.shop.flask.price; apply(S, f); assert.equal(S.gold, g - p); assert.equal(S.shop.flask, null); bought++; assert.throws(() => apply(S, { a: 'buyflask' })); continue; } }
      const wasElite = S.combat?.kind === 'elite';
      apply(S, botAction(S));
      assert.ok(S.flasks.length <= FLASK_SLOTS);
      if (S.phase === 'reward' && S.reward.flask) { drops++; assert.ok(FLASKS[S.reward.flask.id]); if (!S.reward.flask.kept) { left++; assert.equal(S.flasks.length, FLASK_SLOTS); } }
      if (S.phase === 'reward' && wasElite) { eliteRewards++; assert.ok(S.reward.flask, 'an elite always drops a flask'); }
    }
  }
  assert.ok(drops > 20, `flasks drop (${drops})`); assert.ok(eliteRewards > 0); assert.ok(bought > 0, 'the shop sold flasks'); assert.ok(left > 0, 'a full belt leaves the flask behind');
});

test('incoming() predicts exactly the health lost when the turn ends', () => {
  let checked = 0, lethal = 0, hits = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const S = newRun({ seed: seed * 613, hero: seed % 2 ? 'warden' : 'arcanist', level: seed % 3 }); let n = 0;
    while (!S.result && n++ < 20000) {
      let a = botAction(S);
      if (S.phase === 'combat' && n % 5 === 0) a = { a: 'end' };   // also end turns early, with cards (and block) unplayed
      if (S.phase === 'combat' && a.a === 'end') {
        const c = S.combat, inc = incoming(S), hp = c.P.hp;
        apply(S, a);
        if (S.combat === c) { assert.equal(hp - c.P.hp, inc.loss, `seed ${seed} step ${n}`); assert.equal(inc.lethal, false); checked++; if (inc.loss) hits++; }
        else if (S.result && !S.result.won) { assert.equal(inc.lethal, true, 'a fatal turn is announced'); lethal++; }
        else assert.equal(inc.lethal, false);
      } else apply(S, a);
    }
  }
  assert.ok(checked > 300 && hits > 50 && lethal > 5, `${checked} turns, ${hits} with damage, ${lethal} lethal`);
});

test('incoming(): vulnerable that wears off this turn is not counted; block is', () => {
  const S = firstFight('warden'), c = S.combat;
  c.enemies.length = 1; const e = c.enemies[0]; e.hp = e.maxHp = 50; e.st = {}; e.intent = { t: 'atk', n: 10, hits: 2 };
  c.P.block = 7; c.P.st = { vuln: 1 };
  assert.deepEqual(incoming(S), { total: 20, blocked: 7, loss: 13, lethal: false, per: [{ hit: 10, hits: 2 }] });
  c.P.st = { vuln: 2 }; assert.equal(incoming(S).per[0].hit, 15);
  e.st = { burn: 60 }; assert.equal(incoming(S).total, 0, 'a foe that burns to death first does not attack');
});

test('verify: a won run that drank flasks verifies; runs that ignore flasks replay as before', () => {
  // the greedy bot, but it drinks every flask as soon as it can
  const play = (seed, hero) => { const S = newRun({ seed, hero }), acts = []; while (!S.result && acts.length < 20000) { const a = flaskActions(S).find((x) => x.a === 'flask') || botAction(S); acts.push(a); apply(S, a); } return { S, acts }; };
  let w = null; for (let s = 1; s < 400 && !w; s++) { const r = play(s * 101, 'warden'); if (r.S.result.won && r.S.flasksUsed > 2) w = { seed: s * 101, ...r }; }
  assert.ok(w, 'found a won run with flasks');
  const toks = encodeActions(w.acts);
  assert.match(toks, /(^|,)f\d\.-?\d(,|$)/);
  const v = verify(0, { seed: w.seed, actions: toks });
  assert.equal(v.ok, true); assert.equal(v.score, w.S.result.score); assert.equal(v.metric, w.S.result.turns);
  const cheat = toks.split(','), i = cheat.findIndex((t) => t[0] === 'f'); cheat.splice(i, 0, cheat[i]);   // drink the same flask twice
  assert.equal(verify(0, { seed: w.seed, actions: cheat.join(',') }).ok, false, 'a flask cannot be drunk twice');
  assert.equal(verify(0, { seed: w.seed, actions: 'f1.-1' }).ok, false, 'no flask outside combat');
  // pinned results of flask-free bot runs from before the feature (rules v2): the flask system must not move the rng
  const pin = (seed, hero) => { const r = playRun(seed, hero, 0).S.result; return [r.won, r.depth, r.turns, r.kills, r.hp, r.score]; };
  assert.deepEqual([pin(101, 'warden'), pin(4242, 'arcanist'), pin(777, 'warden')], PINNED);
});
const PINNED = [[false, 19, 70, 23, 0, 675], [false, 12, 21, 7, 0, 295], [false, 12, 41, 11, 0, 355]];

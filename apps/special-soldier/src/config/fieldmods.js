// HOLDOUT field mods — upgrades bought at the supply crate between waves with the run's score, plus COMBOS that switch on
// when you own the right pair (the item-combination pattern from roguelites). Pure data and pure functions (no three.js,
// no DOM): tests/fieldmods.test.mjs checks stacking, caps, combos and offers. Only HOLDOUT reads them; the campaign and
// multiplayer always see NO_MODS (all neutral), so nothing changes outside this mode. Bought with in-run score, not PP.

/** Every stat a mod can touch, at its neutral value. */
export const NO_MODS = Object.freeze({
  dmg: 1, // player bullet damage multiplier
  vehicleDmg: 1, // extra multiplier against vehicles (bullets and the player's own blasts)
  reload: 1, // reload time multiplier (lower = faster)
  reserve: 1, // reserve ammo multiplier at each resupply
  grenades: 0, // extra grenades at each resupply (base 4)
  blast: 1, // player grenade radius multiplier
  taken: 1, // damage taken multiplier (lower = tougher)
  regenCap: 40, // health regenerates up to this when out of combat
  regenDelay: 7, // seconds without being hurt before regen starts
  speed: 1, // move speed multiplier
  bonus: 1, // wave-clear bonus multiplier
  combos: Object.freeze([]),
});

/** Hard limits so stacking can never break the game. */
export const MOD_CAPS = { dmg: [1, 1.5], vehicleDmg: [1, 2.2], reload: [0.55, 1], reserve: [1, 2], grenades: [0, 4], blast: [1, 1.4], taken: [0.7, 1], regenCap: [40, 70], regenDelay: [3, 7], speed: [1, 1.15], bonus: [1, 1.5] };

// effect: [stat, 'add' | 'mul', value]. Adds apply before multiplies; the result is clamped to MOD_CAPS.
export const FIELD_MODS = {
  hollow: { name: 'HOLLOW POINTS', ko: '할로우 포인트탄', tag: 'AMMO', line: 'Bullets hit 15% harder.', fx: [['dmg', 'mul', 1.15]] },
  ap: { name: 'AP ROUNDS', ko: '철갑탄', tag: 'AMMO', line: 'Bullets deal 50% more to vehicles.', fx: [['vehicleDmg', 'mul', 1.5]] },
  speedload: { name: 'SPEED LOADER', ko: '스피드 로더', tag: 'MAG', line: 'Reload 20% faster.', fx: [['reload', 'mul', 0.8]] },
  pouch: { name: 'AMMO POUCH', ko: '탄약 파우치', tag: 'MAG', line: '50% more reserve ammo at every resupply.', fx: [['reserve', 'mul', 1.5]] },
  plates: { name: 'CERAMIC PLATES', ko: '세라믹 방탄판', tag: 'ARMOR', line: 'Take 10% less damage; refills 50 armour now.', fx: [['taken', 'mul', 0.9]], armorNow: 50 },
  stims: { name: 'COMBAT STIMS', ko: '전투 자극제', tag: 'MED', line: 'Out of combat, health recovers to 60 instead of 40.', fx: [['regenCap', 'add', 20]] },
  boots: { name: 'LIGHT BOOTS', ko: '경량 전투화', tag: 'MOVE', line: 'Move 8% faster.', fx: [['speed', 'mul', 1.08]] },
  grenadier: { name: 'GRENADIER BELT', ko: '척탄병 벨트', tag: 'BLAST', line: '+2 grenades at every resupply; 15% wider blasts.', fx: [['grenades', 'add', 2], ['blast', 'mul', 1.15]] },
  bounty: { name: 'BOUNTY CONTRACT', ko: '현상금 계약', tag: 'SCORE', line: 'Wave-clear bonus +25%.', fx: [['bonus', 'mul', 1.25]] },
};

/** Owning every mod in `needs` switches the combo on (on top of the mods' own effects). */
export const COMBOS = {
  shredder: { name: 'SHREDDER', ko: '분쇄기', needs: ['hollow', 'speedload'], line: 'Fast reloads of hollow points: +10% damage more.', fx: [['dmg', 'mul', 1.1]] },
  tankHunter: { name: 'TANK HUNTER', ko: '전차 사냥꾼', needs: ['ap', 'grenadier'], line: 'AP rounds and a grenade belt: vehicles take another 30%, blasts 10% wider.', fx: [['vehicleDmg', 'mul', 1.3], ['blast', 'mul', 1.1]] },
  ironWill: { name: 'IRON WILL', ko: '강철 의지', needs: ['plates', 'stims'], line: 'Plates and stims: recovery starts after 4 s instead of 7 s.', fx: [['regenDelay', 'add', -3]] },
  bottomless: { name: 'BOTTOMLESS', ko: '무한 탄창', needs: ['speedload', 'pouch'], line: 'Loader and pouch: reloads another 15% faster.', fx: [['reload', 'mul', 0.85]] },
  ghost: { name: 'GHOST STEP', ko: '유령 걸음', needs: ['boots', 'plates'], line: 'Light boots and plates: another 5% speed.', fx: [['speed', 'mul', 1.05]] },
};

const clampTo = (k, v) => { const c = MOD_CAPS[k]; return c ? Math.min(c[1], Math.max(c[0], v)) : v; };

/** Combos switched on by a set of owned mod ids (in COMBOS order). */
export function activeCombos(owned) {
  const has = new Set(owned);
  return Object.keys(COMBOS).filter((id) => COMBOS[id].needs.every((m) => has.has(m)));
}

/** The stats for a set of owned mods (unknown ids and duplicates are ignored). Pure: same list → same result. */
export function computeMods(owned = []) {
  const ids = [...new Set(owned)].filter((id) => FIELD_MODS[id]);
  const combos = activeCombos(ids);
  const effects = [...ids.flatMap((id) => FIELD_MODS[id].fx), ...combos.flatMap((id) => COMBOS[id].fx)];
  const out = { ...NO_MODS };
  for (const [k, op, v] of effects) if (op === 'add') out[k] += v;
  for (const [k, op, v] of effects) if (op === 'mul') out[k] *= v;
  for (const k of Object.keys(MOD_CAPS)) out[k] = Math.round(clampTo(k, out[k]) * 1000) / 1000;
  out.combos = Object.freeze(combos);
  return Object.freeze(out);
}

/** Price of the next mod: each one you own makes the next dearer (supply points = run score). */
export const modPrice = (ownedCount) => 600 + 300 * Math.max(0, ownedCount);
export const OFFER_SIZE = 2;

/** The mods the crate offers after wave `wave`: OFFER_SIZE unowned mods, deterministic per wave and owned set.
 *  After a wave, if one of your mods is half of a combo, the missing half is always among the offers (so combos are
 *  reachable on purpose, not just by luck). */
export function offerFor(wave, owned = []) {
  const has = new Set(owned), free = Object.keys(FIELD_MODS).filter((id) => !has.has(id));
  if (free.length <= OFFER_SIZE) return free;
  const picks = [];
  for (const id of Object.keys(COMBOS)) { // one missing combo partner first
    const miss = COMBOS[id].needs.filter((m) => !has.has(m));
    if (miss.length === 1 && free.includes(miss[0])) { picks.push(miss[0]); break; }
  }
  const k = (wave * 7 + owned.length * 3) % free.length;
  for (let i = 0; i < free.length && picks.length < OFFER_SIZE; i++) { const id = free[(k + i) % free.length]; if (!picks.includes(id)) picks.push(id); }
  return picks;
}

/** Combos a purchase would newly switch on (for the "COMBO!" banner). */
export function newCombos(ownedBefore, id) {
  const before = new Set(activeCombos(ownedBefore));
  return activeCombos([...ownedBefore, id]).filter((c) => !before.has(c));
}

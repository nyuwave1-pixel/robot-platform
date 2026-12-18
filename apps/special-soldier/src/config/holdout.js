// HOLDOUT wave plan and prices — pure data (no three.js, no DOM) so node tests check it: tests/holdout.test.mjs.
/** Where waves come in (all reachable on the airfield nav: the same entries LAST EXTRACTION's LZ defence uses). */
export const HOLD_SOURCES = [{ id: 'RUNWAY', x: 120, z: -300 }, { id: 'PORT ROAD', x: 150, z: -338 }, { id: 'EAST HANGARS', x: 238, z: -262 }, { id: 'TAXIWAY', x: 160, z: -270 }];
export const HOLD_SNIPERS = [[232, -300], [160, -270]];
export const HOLD_BREAK_S = 15, HOLD_FIRST_S = 6, HOLD_MAX_ALIVE = 12, HOLD_STALL_S = 75;
/** Prices at the first break; each cleared wave adds the step (income per wave climbs ~6× by wave 10, flat prices made late buys free). */
export const HOLD_SHOP = { medkit: 400, mortar: 1200 }, HOLD_SHOP_STEP = { medkit: 50, mortar: 150 };
/** What an item costs in the break after `cleared` waves. */
export const holdPrice = (item, cleared) => HOLD_SHOP[item] + HOLD_SHOP_STEP[item] * Math.max(0, cleared);
/** Mortar strike: red smoke marks the next wave's entry; shells follow the group that comes in there, a moment after it arrives. */
export const MORTAR = { shells: 5, delay: 2.5, gap: 0.45, radius: 9, dmg: 230 };
export const HOLD_MODS = {
  standard: { name: 'ASSAULT WAVE', line: 'Infantry from one entry — hold the pad.' },
  armor: { name: 'ARMOUR COLUMN', line: 'An APC parks on the taxiway with heavy escorts. Grenades and launchers crack it.' },
  sniper: { name: 'SNIPER OVERWATCH', line: 'Two snipers take the high ground while a small team pushes. Stay off their lines.' },
  elite: { name: 'ELITE STRIKE', line: 'COBRA ELITES from two entries at once. They throw grenades — keep moving.' },
};

/** Wave n (1-based): the rule change, the entries and the hostiles. Pure — same input, same plan. */
export function holdoutWave(n) {
  const mod = n % 5 === 0 ? 'armor' : n % 5 === 3 && n >= 3 ? 'sniper' : n % 5 === 4 && n >= 4 ? 'elite' : 'standard';
  const src = [(n * 3 + 1) % HOLD_SOURCES.length], list = [];
  const size = Math.min(HOLD_MAX_ALIVE - 1, 3 + Math.floor(n * 0.9));
  const pick = (k) => { const r = (n * 7 + k * 13) % 10; if (n >= 6 && r < 2) return 'heavy'; if (n >= 3 && r < 4) return 'elite'; if (r < 7) return 'assault'; return 'guard'; };
  if (mod === 'armor') { list.push(['apc', -1]); for (let k = 0; k < Math.min(6, 2 + (n >> 1)); k++) list.push([k % 3 === 0 ? 'heavy' : 'assault', src[0]]); }
  else if (mod === 'sniper') { list.push(['sniper', -2], ['sniper', -3]); for (let k = 0; k < Math.max(2, size - 3); k++) list.push([pick(k), src[0]]); }
  else if (mod === 'elite') { src.push((src[0] + 2) % HOLD_SOURCES.length); for (let k = 0; k < Math.max(3, size - 1); k++) list.push([k % 2 ? 'assault' : 'elite', src[k % 2]]); }
  else for (let k = 0; k < size; k++) list.push([pick(k), src[0]]);
  return { n, mod, src, list };
}
/** Supply points = score earned this run minus what was spent. */
export const supplyLeft = (score, spent) => Math.max(0, Math.floor(score) - spent);


/** HOLDOUT records are kept per difficulty: enemy damage and reaction time differ, so a RECRUIT wave count is not a VETERAN one.
 *  A save from before the split holds one record; it is filed under REGULAR, the default difficulty. */
export const holdEmpty = () => ({ best: 0, bestScore: 0, runs: 0 });
export function holdRecords(saved) {
  if (!saved) return {};
  if (saved.byDiff) return saved.byDiff;
  const { best = 0, bestScore = 0, runs = 0, last } = saved;
  return { regular: last ? { best, bestScore, runs, last } : { best, bestScore, runs } };
}
/** The record of one difficulty (zeros when never played there). */
export const holdRecord = (saved, diff) => ({ ...holdEmpty(), ...(holdRecords(saved)[diff] || {}) });
/** Save after a run on `diff` ({ cleared, score }): returns the new save value, the record before and after. Other difficulties are untouched. */
export function holdRecordAfter(saved, diff, run, at = 0) {
  const all = holdRecords(saved), old = holdRecord(saved, diff);
  const rec = { best: Math.max(old.best, run.cleared), bestScore: Math.max(old.bestScore, run.score), runs: old.runs + 1, last: { cleared: run.cleared, score: run.score, at } };
  return { saved: { byDiff: { ...all, [diff]: rec } }, old, rec };
}

/** Wave medals, per difficulty (read from that difficulty's best wave — nothing extra is saved).
 *  Each one sits on a wave the rules make hard: wave 5 is the first ARMOUR COLUMN, 10 the second, 15 the third. */
export const HOLD_MEDALS = [
  { id: 'bronze', wave: 5, label: 'BRONZE', color: '#c9824a' },
  { id: 'silver', wave: 10, label: 'SILVER', color: '#c8d0d8' },
  { id: 'gold', wave: 15, label: 'GOLD', color: '#f2c14e' },
];
/** Highest medal reached with `best` waves cleared, or null. */
export const holdMedal = (best) => HOLD_MEDALS.filter((m) => best >= m.wave).pop() || null;
/** The next medal still to earn, or null when GOLD is held. */
export const holdNextMedal = (best) => HOLD_MEDALS.find((m) => best < m.wave) || null;
/** Medal newly earned by a run that moved the best from `oldBest` to `newBest`, or null. */
export const holdNewMedal = (oldBest, newBest) => { const a = holdMedal(oldBest), b = holdMedal(newBest); return b && b !== a ? b : null; };

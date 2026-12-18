// A simple player for tests and tuning: casts at a chosen power, strikes on the bite, keeps the tension in the band.
import { newGame, step, chargePower, TPS } from './logic.js';

export function botInputs(id, { power = 0.7, react = 8, greed = 0.72 } = {}) {
  const S = newGame(id), codes = []; let biteAt = -1;
  while (!S.result) {
    let c = 0;
    if (S.phase === 'aim') c = S.charge > 0 && chargePower(S.charge) >= power - 0.02 && chargePower(S.charge) <= power + 0.02 ? 0 : 1;
    else if (S.phase === 'bite') { if (biteAt < 0) biteAt = S.t; c = S.t - biteAt >= react ? 1 : 0; }
    else if (S.phase === 'fight') c = S.fight.tension < greed ? 1 : 0;
    if (S.phase !== 'bite') biteAt = -1;
    // the bite needs a fresh press: release for a tick before it
    if (S.phase === 'bite' && S.held && c === 1 && S.t - biteAt < react + 1) c = 0;
    codes.push(c); step(S, c);
  }
  return { codes, S };
}
export { TPS };

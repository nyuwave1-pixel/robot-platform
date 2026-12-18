// Test helper: plays a stage with a seeded bot in the human seat and returns the input record.
import { createRound, matchStatus, encodeRounds } from '../src/logic.js';
import { botThink, createBotState } from '../src/bot.js';
export function botPlay(stage, difficulty = 1, seed = 9) {
  const rounds = [], winners = [];
  while (!matchStatus(stage, winners).over) {
    const r = winners.length, round = createRound(stage, r), me = createBotState(difficulty, seed + r), frames = [];
    while (!round.over) {
      const b = botThink(0, round.state, round.map, me);
      const f = { buttons: b.buttons & 15, aimX: Math.sign(b.aimX) }; // no taunts; the human aims left/right only
      frames.push(f); round.step(f);
    }
    rounds.push(frames); winners.push(round.winner);
  }
  return { record: encodeRounds(rounds), status: matchStatus(stage, winners), winners };
}

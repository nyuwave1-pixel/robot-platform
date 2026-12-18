// SCRAP ARENA rules: the stages, one round of the Chickenz sim against seeded bots, and the input record the score server
// replays. The sim is Chickenz's Rust fixed-point engine (sim-rs, MIT) built to wasm by tools/build-sim.mjs, so the
// browser and the server run the very same bytes. Bots draw every random choice from their own seed (src/bot.js), so a
// round is fully decided by (stage, round number, the human's input per tick).
import { WasmState, initSync } from './sim/chickenz_wasm.js';
import { WASM_BASE64 } from './sim/wasm-bytes.js';
import { MAP_POOL } from './sim/maps.js';
import { botThink, createBotState } from './bot.js';
import { Button } from './sim/constants.js';

export const WINS_NEEDED = 3;
export const MAX_ROUNDS = 9; // draws can stretch a match; past this the run is over (and not a clear)
export const MAX_ROUND_TICKS = 2400; // the sim ends a round by 1800 ticks (+ sudden death); anything longer is refused
export const HUMAN = 0;
// Tuned with a bot in the human seat (tests/bot.mjs): 1v1 stages first, then 3- and 4-player brawls. Human clear rates: 측정 전.
// bots: one difficulty (0 easy .. 1 hard) per bot seat. Seeds are fixed so every player meets the same fights.
export const STAGES = [
  { name: 'SCRAPYARD', seed: 1101, bots: [0.15] },
  { name: 'TWIN TOWERS', seed: 2203, bots: [0.35] },
  { name: 'THE CHAMP', seed: 4409, bots: [0.6] },
  { name: 'CROSSFIRE', seed: 3307, bots: [0.05, 0.1] },
  { name: 'FREE FOR ALL', seed: 5501, bots: [0.15, 0.2, 0.25] },
];
export const LEVELS = STAGES.length;

let ready = false;
export function initSim() {
  if (ready) return;
  const bin = atob(WASM_BASE64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  initSync({ module: bytes });
  ready = true;
}

export const roundSeed = (stage, r) => (STAGES[stage - 1].seed + r * 7919) >>> 0;
export const roundMap = (r) => MAP_POOL[r % MAP_POOL.length];

/** One round: call step(humanInput) once per tick until done. humanInput = { buttons, aimX } (aimY is always 0). */
export function createRound(stage, r) {
  initSim();
  const def = STAGES[stage - 1], map = roundMap(r), n = def.bots.length + 1, seed = roundSeed(stage, r);
  const ws = n === 2 ? new WasmState(seed, JSON.stringify(map)) : WasmState.with_players(seed, JSON.stringify(map), n);
  const bots = def.bots.map((d, i) => createBotState(d, (seed * 31 + i * 101 + 7) >>> 0));
  const round = { stage, r, map, n, ticks: 0, over: false, winner: -1, state: ws.export_state() };
  round.step = (input) => {
    if (round.over) return round.state;
    const ex = round.state, buttons = new Uint8Array(n), aims = new Int8Array(n * 2);
    buttons[0] = input.buttons & 0x1f; aims[0] = input.aimX;
    for (let i = 1; i < n; i++) { const b = botThink(i, ex, map, bots[i - 1]); buttons[i] = b.buttons; aims[2 * i] = b.aimX; aims[2 * i + 1] = b.aimY; }
    if (n === 2) ws.step(buttons[0], aims[0], aims[1], buttons[1], aims[2], aims[3]); else ws.step_all(buttons, aims);
    round.ticks++;
    round.state = ws.export_state();
    if (ws.match_over() || round.ticks >= MAX_ROUND_TICKS) {
      round.over = true; round.winner = ws.match_over() ? ws.winner() : -1; ws.free();
    }
    return round.state;
  };
  return round;
}

/** Match bookkeeping after each round: wins per seat, and whether the match is won, lost or still on. */
export function matchStatus(stage, winners) {
  const wins = new Array(STAGES[stage - 1].bots.length + 1).fill(0);
  for (const w of winners) if (w >= 0 && w < wins.length) wins[w]++;
  const won = wins[HUMAN] >= WINS_NEEDED, lost = !won && (wins.some((v, i) => i !== HUMAN && v >= WINS_NEEDED) || winners.length >= MAX_ROUNDS);
  return { wins, won, lost, over: won || lost, lostRounds: winners.filter((w) => w !== HUMAN).length };
}

export function grade(lostRounds) { return lostRounds === 0 ? 'S' : lostRounds === 1 ? 'A' : lostRounds <= 3 ? 'B' : 'C'; }
export function scoreOf(lostRounds, ticks) { return Math.max(100, 5000 - lostRounds * 600 - Math.floor(ticks / 60) * 5); }

// Input record: rounds joined by '|'; inside a round, runs of "buttons.aimX*count" joined by ','. aimX is -1, 0 or 1.
export function encodeRounds(rounds) {
  return rounds.map((frames) => {
    const out = []; let prev = null, n = 0;
    for (const f of frames) {
      const k = `${f.buttons}.${f.aimX}`;
      if (k === prev) n++; else { if (prev !== null) out.push(n > 1 ? `${prev}*${n}` : prev); prev = k; n = 1; }
    }
    if (prev !== null) out.push(n > 1 ? `${prev}*${n}` : prev);
    return out.join(',');
  }).join('|');
}
export function decodeRounds(text) {
  if (typeof text !== 'string' || !/^[0-9.,*|-]*$/.test(text)) throw new Error('bad proof');
  const parts = text.split('|');
  if (parts.length > MAX_ROUNDS) throw new Error('too many rounds'); // before expanding anything: a long proof must not cost memory
  return parts.map((part) => {
    const frames = [];
    if (part === '') return frames;
    for (const tok of part.split(',')) {
      const m = /^(\d{1,2})\.(-1|0|1)(?:\*(\d{1,4}))?$/.exec(tok);
      if (!m) throw new Error('bad token');
      const buttons = +m[1], aimX = +m[2], n = m[3] ? +m[3] : 1;
      if (buttons > 31 || n < 1 || frames.length + n > MAX_ROUND_TICKS) throw new Error('bad run');
      for (let i = 0; i < n; i++) frames.push({ buttons, aimX });
    }
    return frames;
  });
}

/** Replays a whole match from the record. Every round must end exactly on its last frame, and the record must stop when the match does. */
export function replayMatch(stage, rounds) {
  const winners = []; let ticks = 0;
  for (let r = 0; r < rounds.length; r++) {
    if (matchStatus(stage, winners).over) return { ok: false };
    const round = createRound(stage, r), frames = rounds[r];
    for (let i = 0; i < frames.length; i++) {
      if (round.over) return { ok: false }; // padded round
      round.step(frames[i]);
    }
    if (!round.over) return { ok: false }; // cut short
    winners.push(round.winner); ticks += round.ticks;
  }
  return { ok: true, winners, ticks, ...matchStatus(stage, winners) };
}

export const NO_INPUT = { buttons: 0, aimX: 0 };
export { Button };

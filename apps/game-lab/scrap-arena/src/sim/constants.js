// Values from Chickenz src/sim/constants.ts and types.ts (MIT, Copyright (c) 2026 Ash Francis) that the bot and the screen
// need. The rules themselves live in the Rust sim (sim-rs/core/src/fp.rs), built to ./chickenz_wasm.js.
export const Button = { Left: 1, Right: 2, Jump: 4, Shoot: 8, Taunt: 16 };
export const PLAYER_WIDTH = 24, PLAYER_HEIGHT = 32, TICK_RATE = 60, MAX_HEALTH = 100;
export const WEAPON = { NONE: -1, PISTOL: 0, SHOTGUN: 1, SNIPER: 2, ROCKET: 3, SMG: 4 };

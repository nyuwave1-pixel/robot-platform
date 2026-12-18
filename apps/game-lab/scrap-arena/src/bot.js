// SCRAP ARENA bot — the bot brain from Chickenz (src/bot/BotAI.ts, MIT, Copyright (c) 2026 Ash Francis,
// licenses/LICENSE-chickenz.txt), turned into plain JS with esbuild and changed in four places only, so that the score
// server can play the bots again and get the very same buttons:
//   1. every random choice draws from the bot's own seeded generator (botState.rng, mulberry32) instead of Math.random /
//      captureRandom; 2. Math.hypot -> Math.sqrt(dx*dx + dy*dy) (sqrt is exact in every engine, hypot is not);
//   3. the random bot-name helpers are gone (names are fixed per stage); 4. imports point at ./sim/constants.js.
import { Button, PLAYER_WIDTH, PLAYER_HEIGHT } from "./sim/constants.js";

/** mulberry32: a small 32-bit generator that gives the same numbers in every JS engine. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const DIFFICULTY = {
  easy: {
    dodgeChance: 0.12,
    dodgeReactionTicks: 20,
    dodgeMinTicks: 12,
    dodgeJumpChance: 0.15,
    shootChance: 0.35,
    decisionInterval: 13,
    stompChance: 0.05,
    pickupDetour: 400
  },
  medium: {
    dodgeChance: 0.5,
    dodgeReactionTicks: 14,
    dodgeMinTicks: 7,
    dodgeJumpChance: 0.35,
    shootChance: 0.6,
    decisionInterval: 8,
    stompChance: 0.25,
    pickupDetour: 350
  },
  hard: {
    dodgeChance: 0.8,
    dodgeReactionTicks: 20,
    dodgeMinTicks: 4,
    dodgeJumpChance: 0.6,
    shootChance: 0.8,
    decisionInterval: 6,
    stompChance: 0.5,
    pickupDetour: 500
  }
};
function interpolateDifficulty(level) {
  const clamped = Math.max(0, Math.min(1, level));
  const easy = DIFFICULTY.easy;
  const medium = DIFFICULTY.medium;
  const hard = DIFFICULTY.hard;
  let low;
  let high;
  let t;
  if (clamped <= 0.5) {
    low = easy;
    high = medium;
    t = clamped / 0.5;
  } else {
    low = medium;
    high = hard;
    t = (clamped - 0.5) / 0.5;
  }
  return {
    dodgeChance: low.dodgeChance + (high.dodgeChance - low.dodgeChance) * t,
    dodgeReactionTicks: Math.round(low.dodgeReactionTicks + (high.dodgeReactionTicks - low.dodgeReactionTicks) * t),
    dodgeMinTicks: Math.round(low.dodgeMinTicks + (high.dodgeMinTicks - low.dodgeMinTicks) * t),
    dodgeJumpChance: low.dodgeJumpChance + (high.dodgeJumpChance - low.dodgeJumpChance) * t,
    shootChance: low.shootChance + (high.shootChance - low.shootChance) * t,
    decisionInterval: Math.round(low.decisionInterval + (high.decisionInterval - low.decisionInterval) * t),
    stompChance: low.stompChance + (high.stompChance - low.stompChance) * t,
    pickupDetour: Math.round(low.pickupDetour + (high.pickupDetour - low.pickupDetour) * t)
  };
}
function createBotState(difficulty = 0.3, seed = 1) {
  const rng = mulberry32(seed);
  return {
    rng,
    jumpCooldown: 0,
    shooting: false,
    decisionTick: 0,
    lastX: -1,
    lastY: -1,
    stuckTicks: 0,
    nav: null,
    difficulty,
    shouldTaunt: false,
    tauntOn: false,
    tauntTimer: 0,
    tauntBudget: -1,
    tauntMove: rng() < 0.5
  };
}
const ALIVE_FLAG = 1;
function findPlatformAt(map, x, feetY) {
  for (const p of map.platforms) {
    if (x >= p.x && x <= p.x + p.width && feetY >= p.y - 8 && feetY <= p.y + 8) {
      return p;
    }
  }
  return null;
}
function isUnderPlatform(map, x, y) {
  for (const p of map.platforms) {
    if (p.y + p.height <= y && y - p.y < 120 && x + PLAYER_WIDTH > p.x && x < p.x + p.width) {
      return p;
    }
  }
  return null;
}
function dropDownDir(bot, opp, map) {
  const leftFoot = findPlatformAt(map, bot.x + 4, bot.y + PLAYER_HEIGHT);
  const rightFoot = findPlatformAt(map, bot.x + PLAYER_WIDTH - 4, bot.y + PLAYER_HEIGHT);
  const botPlat = leftFoot || rightFoot;
  if (!botPlat) return 0;
  if (botPlat.y >= map.height - 40) return 0;
  const oppCx = opp.x + PLAYER_WIDTH / 2;
  if (oppCx < botPlat.x) return Button.Left;
  if (oppCx > botPlat.x + botPlat.width) return Button.Right;
  const distToLeft = bot.x - botPlat.x;
  const distToRight = botPlat.x + botPlat.width - (bot.x + PLAYER_WIDTH);
  return distToLeft < distToRight ? Button.Left : Button.Right;
}
function findNearestPlatformAbove(map, botX, botY, targetX) {
  const MAX_REACH = 200;
  let best = null;
  let bestScore = Infinity;
  for (const p of map.platforms) {
    const gap = botY - p.y;
    if (gap < 20 || gap > MAX_REACH) continue;
    const cx = p.x + p.width / 2;
    let score = Math.abs(botX - cx) + gap * 1.5;
    if (targetX !== void 0) {
      const targetDir = targetX - botX;
      const platDir = cx - botX;
      if (targetDir * platDir > 0) score *= 0.5;
    }
    if (score < bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best;
}
function planPlatformNav(bot, plat, map, arenaLeft = 0, arenaRight = 960) {
  const leftEdge = plat.x - PLAYER_WIDTH - 8;
  const rightEdge = plat.x + plat.width + 8;
  const leftOk = leftEdge >= arenaLeft;
  const rightOk = rightEdge + PLAYER_WIDTH <= arenaRight;
  let useLeft;
  if (leftOk && rightOk) {
    useLeft = Math.abs(bot.x - leftEdge) <= Math.abs(bot.x - rightEdge);
  } else if (leftOk) {
    useLeft = true;
  } else if (rightOk) {
    useLeft = false;
  } else {
    useLeft = Math.abs(bot.x - leftEdge) <= Math.abs(bot.x - rightEdge);
  }
  if (useLeft) {
    return { platY: plat.y, approachX: Math.max(arenaLeft, leftEdge), inwardDir: 1, phase: "approach", ticks: 0 };
  } else {
    return {
      platY: plat.y,
      approachX: Math.min(arenaRight - PLAYER_WIDTH, rightEdge),
      inwardDir: -1,
      phase: "approach",
      ticks: 0
    };
  }
}
function nearestOpponent(players, botId) {
  const me = players[botId];
  let best;
  let bestD = Infinity;
  for (const [i, p] of players.entries()) {
    if (i === botId || !(p.stateFlags & ALIVE_FLAG)) continue;
    const d = Math.sqrt((p.x - me.x) * (p.x - me.x) + (p.y - me.y) * (p.y - me.y));
    if (d < bestD) [best, bestD] = [p, d];
  }
  return best ?? players.find((_, i) => i !== botId);
}
function botThink(botId, state, map, botState) {
  const bot = state.players[botId];
  const opp = nearestOpponent(state.players, botId);
  const diff = interpolateDifficulty(botState.difficulty);
  if (botState.jumpCooldown > 0) botState.jumpCooldown--;
  if (!(bot.stateFlags & ALIVE_FLAG) || bot.respawnTimer > 0) {
    botState.lastX = -1;
    botState.lastY = -1;
    botState.stuckTicks = 0;
    botState.nav = null;
    return { buttons: 0, aimX: 0, aimY: 0 };
  }
  if (botState.lastX >= 0 && Math.abs(bot.x - botState.lastX) < 1 && Math.abs(bot.y - botState.lastY) < 1) {
    botState.stuckTicks++;
  } else {
    botState.stuckTicks = 0;
  }
  botState.lastX = bot.x;
  botState.lastY = bot.y;
  let buttons = 0;
  let droppingToWeapon = false;
  const oppAlive = !!(opp.stateFlags & ALIVE_FLAG) && opp.respawnTimer <= 0;
  const dx = opp.x - bot.x;
  const dy = opp.y - bot.y;
  const dist = Math.sqrt(dx * dx + dy * dy) || 1;
  const hasWeapon = bot.weapon >= 0 && bot.ammo > 0;
  if (!oppAlive && botState.shouldTaunt) {
    if (botState.tauntBudget < 0) {
      botState.tauntBudget = (2 + Math.floor(botState.rng() * 5)) * 12;
    }
    if (botState.tauntBudget <= 0) {
      const moveDir = Math.floor(state.tick / 30) % 3;
      const moveBtn2 = moveDir === 0 ? Button.Left : moveDir === 1 ? Button.Right : 0;
      return { buttons: moveBtn2, aimX: moveDir === 0 ? -1 : 1, aimY: 0 };
    }
    botState.tauntBudget--;
    if (botState.tauntTimer <= 0) {
      botState.tauntOn = !botState.tauntOn;
      botState.tauntTimer = 4 + Math.floor(botState.rng() * 5);
    }
    botState.tauntTimer--;
    let moveBtn = 0;
    let aimDir = 0;
    if (botState.tauntMove && Math.floor(state.tick / 15) % 3 === 0) {
      moveBtn = dx > 0 ? Button.Right : Button.Left;
      aimDir = dx > 0 ? 1 : -1;
    }
    return { buttons: (botState.tauntOn ? Button.Taunt : 0) | moveBtn, aimX: aimDir, aimY: 0 };
  }
  const aimX = dx > 8 ? 1 : dx < -8 ? -1 : bot.vx >= 0 ? 1 : -1;
  if (bot.stompedBy >= 0) {
    botState.nav = null;
    const dir = Math.floor(state.tick / 9) % 2 === 0 ? Button.Left : Button.Right;
    return { buttons: dir, aimX: dir === Button.Left ? -1 : 1, aimY: 0 };
  }
  let dodging = false;
  for (const proj of state.projectiles) {
    if (proj.ownerId === botId) continue;
    const px = bot.x - proj.x;
    const py = bot.y - proj.y;
    const projSpeed = Math.sqrt(proj.vx * proj.vx + proj.vy * proj.vy) || 1;
    const nvx = proj.vx / projSpeed;
    const nvy = proj.vy / projSpeed;
    const dot = px * nvx + py * nvy;
    if (dot < 0) continue;
    const ticksToArrive = dot / projSpeed;
    if (ticksToArrive > diff.dodgeReactionTicks) continue;
    if (ticksToArrive < diff.dodgeMinTicks) continue;
    const closestX = proj.x + nvx * dot;
    const closestY = proj.y + nvy * dot;
    const perpDist = Math.sqrt((bot.x - closestX) ** 2 + (bot.y - closestY) ** 2);
    if (perpDist < 70) {
      if (botState.rng() > diff.dodgeChance) continue;
      dodging = true;
      botState.nav = null;
      const cross = nvx * py - nvy * px;
      buttons |= cross > 0 ? Button.Right : Button.Left;
      if (bot.grounded && ticksToArrive < 10 && botState.jumpCooldown <= 0 && botState.rng() < diff.dodgeJumpChance) {
        buttons |= Button.Jump;
        botState.jumpCooldown = 30;
      }
      break;
    }
  }
  if (!dodging) {
    const nav = botState.nav;
    if (nav) {
      nav.ticks++;
      if (nav.ticks > 120) {
        botState.nav = null;
      } else if (nav.phase === "approach") {
        const adx = nav.approachX - bot.x;
        const underPlat = isUnderPlatform(map, bot.x, bot.y);
        if (underPlat && Math.abs(adx) <= 8) {
          botState.nav = planPlatformNav(bot, underPlat, map, state.arenaLeft, state.arenaRight);
        } else if (Math.abs(adx) > 4 || underPlat) {
          if (adx < 0) buttons |= Button.Left;
          else buttons |= Button.Right;
        } else if (bot.grounded && botState.jumpCooldown <= 0) {
          nav.phase = "jump";
          buttons |= Button.Jump;
          botState.jumpCooldown = 5;
        }
      } else if (nav.phase === "jump") {
        const feetY = bot.y + PLAYER_HEIGHT;
        if (feetY < nav.platY - 4) {
          nav.phase = "land";
        } else {
          if (!bot.grounded && bot.jumpsLeft > 0 && bot.vy > -2 && botState.jumpCooldown <= 0) {
            buttons |= Button.Jump;
            botState.jumpCooldown = 5;
          }
          if (bot.grounded && nav.ticks > 10) {
            nav.phase = "approach";
          }
        }
      } else if (nav.phase === "land") {
        if (nav.inwardDir > 0) buttons |= Button.Right;
        else buttons |= Button.Left;
        if (bot.grounded && bot.y <= nav.platY) {
          botState.nav = null;
        }
        if (bot.y > nav.platY + 40) {
          nav.phase = "approach";
        }
      }
    }
    if (!botState.nav) {
      if (!hasWeapon) {
        let bestDist = Infinity;
        let bestPickupX = 0;
        let bestPickupY = 0;
        for (const pickup of state.weaponPickups) {
          if (pickup.respawnTimer > 0) continue;
          const d = Math.abs(pickup.x - bot.x) + Math.abs(pickup.y - bot.y);
          if (d < bestDist) {
            bestDist = d;
            bestPickupX = pickup.x;
            bestPickupY = pickup.y;
          }
        }
        if (bestDist < diff.pickupDetour) {
          const pickupDy = bestPickupY - bot.y;
          const pdx = bestPickupX - bot.x;
          if (pickupDy < -120) {
            const step = findNearestPlatformAbove(map, bot.x + PLAYER_WIDTH / 2, bot.y, bestPickupX);
            if (step) {
              botState.nav = planPlatformNav(bot, step, map, state.arenaLeft, state.arenaRight);
            }
          } else if (pickupDy > 30 && bot.grounded && dropDownDir(bot, { x: bestPickupX }, map)) {
            droppingToWeapon = true;
            buttons &= ~(Button.Left | Button.Right);
            buttons |= dropDownDir(bot, { x: bestPickupX }, map);
          } else {
            if (Math.abs(pdx) > 8) {
              buttons &= ~(Button.Left | Button.Right);
              if (pdx < 0) buttons |= Button.Left;
              else buttons |= Button.Right;
            }
          }
        } else {
          if (oppAlive) {
            if (dy < -20) {
              const above = isUnderPlatform(map, bot.x, bot.y);
              if (above) {
                botState.nav = planPlatformNav(bot, above, map, state.arenaLeft, state.arenaRight);
              } else if (bot.grounded) {
                const step = findNearestPlatformAbove(map, bot.x, bot.y, opp.x);
                if (step) {
                  botState.nav = planPlatformNav(bot, step, map, state.arenaLeft, state.arenaRight);
                } else {
                  if (dx < -20) buttons |= Button.Left;
                  else if (dx > 20) buttons |= Button.Right;
                }
              } else {
                if (dx < -20) buttons |= Button.Left;
                else if (dx > 20) buttons |= Button.Right;
              }
            } else if (dy > 30 && bot.grounded) {
              const dd = dropDownDir(bot, opp, map);
              if (dd) buttons |= dd;
              else {
                if (dx < -20) buttons |= Button.Left;
                else if (dx > 20) buttons |= Button.Right;
              }
            } else {
              if (dx < -20) buttons |= Button.Left;
              else if (dx > 20) buttons |= Button.Right;
            }
          }
        }
      } else {
        const ENGAGE_DIST = 100;
        if (oppAlive) {
          if (dy < -20) {
            const above = isUnderPlatform(map, bot.x, bot.y);
            if (above) {
              botState.nav = planPlatformNav(bot, above, map, state.arenaLeft, state.arenaRight);
            } else if (bot.grounded) {
              const step = findNearestPlatformAbove(map, bot.x, bot.y, opp.x);
              if (step) {
                botState.nav = planPlatformNav(bot, step, map, state.arenaLeft, state.arenaRight);
              } else {
                if (dx < -ENGAGE_DIST) buttons |= Button.Left;
                else if (dx > ENGAGE_DIST) buttons |= Button.Right;
              }
            } else {
              if (dx < -ENGAGE_DIST) buttons |= Button.Left;
              else if (dx > ENGAGE_DIST) buttons |= Button.Right;
            }
          } else if (dy > 30 && bot.grounded) {
            const dd = dropDownDir(bot, opp, map);
            if (dd) buttons |= dd;
            else {
              if (dx < -ENGAGE_DIST) buttons |= Button.Left;
              else if (dx > ENGAGE_DIST) buttons |= Button.Right;
            }
          } else {
            if (dx < -ENGAGE_DIST) buttons |= Button.Left;
            else if (dx > ENGAGE_DIST) buttons |= Button.Right;
          }
        }
      }
      const wantsToDropDown = oppAlive && dy > 30 || droppingToWeapon;
      if (bot.grounded && botState.jumpCooldown <= 0 && !wantsToDropDown) {
        const movingLeft2 = !!(buttons & Button.Left);
        const movingRight2 = !!(buttons & Button.Right);
        if (movingLeft2 || movingRight2) {
          const botPlat = findPlatformAt(map, bot.x + PLAYER_WIDTH / 2, bot.y + PLAYER_HEIGHT);
          if (botPlat && botPlat.y < map.height - 40) {
            const distToEdge = movingLeft2 ? bot.x - botPlat.x : botPlat.x + botPlat.width - (bot.x + PLAYER_WIDTH);
            if (distToEdge < 12 && distToEdge >= 0) {
              buttons |= Button.Jump;
              botState.jumpCooldown = 8;
            }
          }
        }
      }
      if (botState.jumpCooldown <= 0 && !wantsToDropDown) {
        if (oppAlive && dy < -40) {
          const tryToClimb = botState.rng() < diff.stompChance;
          if (tryToClimb && bot.grounded) {
            const step = findNearestPlatformAbove(map, bot.x + PLAYER_WIDTH / 2, bot.y);
            if (step && bot.y > step.y + 20) {
              botState.nav = planPlatformNav(bot, step, map, state.arenaLeft, state.arenaRight);
            } else {
              const above = isUnderPlatform(map, bot.x, bot.y);
              if (above) {
                botState.nav = planPlatformNav(bot, above, map, state.arenaLeft, state.arenaRight);
              } else {
                buttons |= Button.Jump;
                botState.jumpCooldown = 25;
              }
            }
          } else if (bot.jumpsLeft > 0 && bot.vy > 0 && tryToClimb) {
            buttons |= Button.Jump;
            botState.jumpCooldown = 25;
          }
        }
        if (bot.wallSliding) {
          buttons |= Button.Jump;
          botState.jumpCooldown = 10;
        }
      }
      if (botState.stuckTicks > 25) {
        const above = isUnderPlatform(map, bot.x, bot.y);
        if (above) {
          botState.nav = planPlatformNav(bot, above, map, state.arenaLeft, state.arenaRight);
        } else {
          buttons &= ~(Button.Left | Button.Right);
          if (state.tick % 50 < 25) {
            buttons |= dx < 0 ? Button.Left : Button.Right;
          } else {
            buttons |= dx < 0 ? Button.Right : Button.Left;
          }
          if (botState.jumpCooldown <= 0) {
            buttons |= Button.Jump;
            botState.jumpCooldown = 10;
          }
        }
        botState.stuckTicks = 0;
      }
    }
    if (oppAlive && hasWeapon && bot.shootCooldown <= 0) {
      let maxRange = 300;
      if (bot.weapon === 1)
        maxRange = 180;
      else if (bot.weapon === 2)
        maxRange = 600;
      else if (bot.weapon === 4) maxRange = 280;
      if (dist < maxRange) {
        if (state.tick >= botState.decisionTick) {
          botState.shooting = botState.rng() < diff.shootChance;
          botState.decisionTick = state.tick + diff.decisionInterval;
        }
        if (botState.shooting) buttons |= Button.Shoot;
      } else {
        botState.shooting = false;
      }
    } else {
      botState.shooting = false;
    }
  }
  const movingLeft = (buttons & Button.Left) !== 0;
  const movingRight = (buttons & Button.Right) !== 0;
  const finalAimX = movingRight ? 1 : movingLeft ? -1 : aimX;
  return { buttons, aimX: finalAimX, aimY: 0 };
}
export { botThink, createBotState };

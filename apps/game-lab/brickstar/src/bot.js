// Test bot: follows the lowest falling ball (predicting its landing x through wall bounces), aims with a small offset,
// fires whenever it can. Used by tests and the level-tuning script — not shipped as an opponent.
import { W, R, PADDLE_Y, pw, speed } from './logic.js';
function landX(b) {
  if (b.vy <= 0) return b.x;
  const t = (PADDLE_Y - R - b.y) / b.vy; let x = b.x + b.vx * t; const span = W - 2 * R;
  x -= R; x = ((x % (2 * span)) + 2 * span) % (2 * span); if (x > span) x = 2 * span - x; return x + R;
}
export function botInput(S, opt = {}) {
  const noise = opt.noise || 0, rnd = opt.rand || (() => 0.5);
  let target = S.px, threat = null;
  for (const b of S.balls) { if (b.stuck) continue; if (b.vy > 0 && (!threat || b.y > threat.y)) threat = b; }
  if (threat) { const aim = (opt.aim ?? 0.35) * pw(S) / 2 * (threat.vx > 0 ? -1 : 1); target = landX(threat) + aim + (rnd() - 0.5) * noise; }
  else { const c = S.caps.filter((c) => c.kind !== 'slow' || opt.slow).sort((a, b) => b.y - a.y)[0]; if (c) target = c.x; else if (S.balls[0]) target = S.balls[0].x; }
  const d = target - S.px, move = Math.abs(d) < 3 ? 0 : d < 0 ? 1 : 2;
  const fire = S.balls.some((b) => b.stuck) ? S.t % 60 === 30 : true;
  return move + (fire ? 3 : 0);
}

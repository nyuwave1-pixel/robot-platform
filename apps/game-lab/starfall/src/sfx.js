// Tiny synthesized sound kit (Web Audio, no audio files → nothing to license). One shared AudioContext, created on the
// first user gesture (browsers block audio before that). M toggles mute (saved per game).
//   const sfx = createSfx('my-game'); sfx.play('hit'); sfx.toggle();
const RECIPES = {
  // [type, startHz, endHz, seconds, gain] per voice; several voices play together
  click:  [['triangle', 660, 520, 0.05, 0.12]],
  move:   [['sine', 300, 420, 0.08, 0.10]],
  hit:    [['square', 180, 60, 0.12, 0.14], ['sawtooth', 90, 40, 0.15, 0.08]],
  hurt:   [['sawtooth', 220, 70, 0.22, 0.12]],
  heal:   [['sine', 520, 880, 0.18, 0.10], ['sine', 780, 1170, 0.18, 0.05]],
  coin:   [['triangle', 990, 990, 0.06, 0.10], ['triangle', 1320, 1320, 0.12, 0.08, 0.06]],
  plant:  [['sine', 240, 180, 0.10, 0.12]],
  water:  [['sine', 900, 500, 0.14, 0.06], ['triangle', 700, 400, 0.12, 0.05, 0.05]],
  harvest:[['triangle', 520, 780, 0.10, 0.10], ['triangle', 780, 1040, 0.12, 0.08, 0.08]],
  heart:  [['sine', 660, 660, 0.10, 0.10], ['sine', 880, 880, 0.16, 0.10, 0.1]],
  sleep:  [['sine', 440, 220, 0.6, 0.08], ['sine', 330, 165, 0.6, 0.05]],
  deny:   [['square', 160, 140, 0.10, 0.06]],
  win:    [['triangle', 523, 523, 0.14, 0.12], ['triangle', 659, 659, 0.14, 0.12, 0.14], ['triangle', 784, 784, 0.30, 0.12, 0.28]],
  lose:   [['triangle', 392, 392, 0.2, 0.12], ['triangle', 330, 330, 0.2, 0.12, 0.2], ['triangle', 262, 262, 0.4, 0.12, 0.4]],
};

export function createSfx(slug) {
  const KEY = `${slug}.muted`;
  let ctx = null, muted = (() => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } })();
  const ensure = () => {
    if (ctx) return ctx;
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC) return null;
    try { ctx = new AC(); } catch { ctx = null; }
    return ctx;
  };
  if (typeof addEventListener === 'function') addEventListener('pointerdown', () => { const c = ensure(); if (c && c.state === 'suspended') c.resume(); }, { once: true });
  return {
    get muted() { return muted; },
    toggle() { muted = !muted; try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch { /* private */ } return muted; },
    play(name) {
      if (muted) return; const c = ensure(), R = RECIPES[name]; if (!c || !R) return;
      const t0 = c.currentTime + 0.01;
      for (const [type, f0, f1, dur, gain, delay = 0] of R) {
        const o = c.createOscillator(), g = c.createGain(), t = t0 + delay;
        o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
      }
    },
  };
}

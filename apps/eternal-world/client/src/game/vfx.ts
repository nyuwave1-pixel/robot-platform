/**
 * 전투 · 성장 특수 효과 (VFX). 모든 텍스처는 캔버스 그라디언트로 코드에서 만든다 (외부 에셋 없음).
 * 보여 주기용 연출일 뿐이고 실제 결과는 서버 정산만 인정한다.
 *
 * 품질 "low" 이거나 사용자가 동작 줄이기(prefers-reduced-motion)를 켰으면
 * 입자 수를 줄이고 화면 흔들림 · 번쩍임 · 상시 효과(오라, 횃불 불꽃)를 끈다.
 */
import Phaser from "phaser";

export type FxQuality = "high" | "low";
export const FX_STORAGE_KEY = "ew_fx_quality";
export const FX_EVENT = "ew-fx-quality";

export function loadFxQuality(): FxQuality {
  try {
    const v = localStorage.getItem(FX_STORAGE_KEY);
    if (v === "high" || v === "low") return v;
  } catch { /* 사생활 보호 모드 등 */ }
  const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  return reduce ? "low" : "high";
}

export function saveFxQuality(q: FxQuality) {
  try { localStorage.setItem(FX_STORAGE_KEY, q); } catch { /* 무시 */ }
  window.dispatchEvent(new CustomEvent(FX_EVENT, { detail: q }));
}

/** 직업별 이펙트 색 */
export const CLASS_FX: Record<string, { main: number; core: number; accent: number }> = {
  warrior: { main: 0xff8a2a, core: 0xfff1c9, accent: 0xffc04a },
  mage: { main: 0x7a6bff, core: 0xd8f4ff, accent: 0x52c8ff },
  ranger: { main: 0x5fe08a, core: 0xf0ffe0, accent: 0xc8ff6a },
  assassin: { main: 0xc04aff, core: 0xffe0ff, accent: 0xff4a7a },
};
const fxOf = (classId: string) => CLASS_FX[classId] ?? CLASS_FX.warrior;

type P = { x: number; y: number };
/** 사각형 안 아무 데서나 입자가 나오게 */
const zone = (x: number, y: number, w: number, h: number): Phaser.Types.GameObjects.Particles.ParticleEmitterRandomZoneConfig => ({
  type: "random",
  source: { getRandomPoint: (p: Phaser.Types.Math.Vector2Like) => { p.x = x + Math.random() * w; p.y = y + Math.random() * h; } },
});
const DEPTH = 9100;

/** 투명도를 4단계(0 · ⅓ · ⅔ · 1)로 끊는다: 픽셀 스프라이트처럼 경계가 또렷하게 */
export const stepAlpha = (a: number) => (a < 30 ? 0 : a < 115 ? 85 : a < 205 ? 170 : 255);

/** 이펙트 텍스처를 px 배 작게 그린 뒤 투명도를 끊고 NEAREST 로 키운다 (픽셀 그림, 색은 tint 로) */
function canvasTex(s: Phaser.Scene, key: string, w: number, h: number, px: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  if (s.textures.exists(key)) return;
  const sw = Math.ceil(w / px), sh = Math.ceil(h / px);
  const small = document.createElement("canvas");
  small.width = sw; small.height = sh;
  const c = small.getContext("2d");
  const t = s.textures.createCanvas(key, w, h);
  if (!c || !t) return;
  c.scale(sw / w, sh / h);
  draw(c);
  const img = c.getImageData(0, 0, sw, sh), d = img.data;
  for (let i = 0; i < d.length; i += 4) { d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = stepAlpha(d[i + 3]); }
  c.putImageData(img, 0, 0);
  const ctx = t.getContext();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(small, 0, 0, w, h);
  t.refresh();
  t.setFilter(Phaser.Textures.FilterMode.NEAREST);
}

/** 이펙트용 텍스처 (픽셀, canvasTex): 점 · 고리 · 불꽃 줄기 · 십자 광채 · 연기 · 빛기둥 · 파편 · 초승달 베기 */
export function makeFxTextures(s: Phaser.Scene) {
  const radial = (key: string, size: number, px: number, stops: [number, string][]) =>
    canvasTex(s, key, size, size, px, (ctx) => {
      const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      for (const [o, c] of stops) g.addColorStop(o, c);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    });
  radial("fx_dot", 32, 4, [[0, "rgba(255,255,255,1)"], [0.35, "rgba(255,255,255,0.55)"], [1, "rgba(255,255,255,0)"]]);
  radial("fx_glow", 128, 8, [[0, "rgba(255,255,255,0.9)"], [0.25, "rgba(255,255,255,0.35)"], [1, "rgba(255,255,255,0)"]]);
  radial("fx_smoke", 64, 6, [[0, "rgba(255,255,255,0.45)"], [0.6, "rgba(255,255,255,0.15)"], [1, "rgba(255,255,255,0)"]]);
  radial("fx_ring", 128, 6, [[0, "rgba(255,255,255,0)"], [0.68, "rgba(255,255,255,0)"], [0.84, "rgba(255,255,255,1)"], [0.9, "rgba(255,255,255,0.5)"], [1, "rgba(255,255,255,0)"]]);
  canvasTex(s, "fx_spark", 40, 8, 2, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 40, 0);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.75, "rgba(255,255,255,1)");
    g.addColorStop(1, "rgba(255,255,255,0.2)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(20, 4, 20, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  });
  canvasTex(s, "fx_flare", 64, 64, 4, (ctx) => {
    ctx.translate(32, 32);
    const ray = (rot: number, len: number) => {
      ctx.save();
      ctx.rotate(rot);
      const g = ctx.createLinearGradient(-len, 0, len, 0);
      g.addColorStop(0, "rgba(255,255,255,0)");
      g.addColorStop(0.5, "rgba(255,255,255,1)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, len, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    ray(0, 32); ray(Math.PI / 2, 32); ray(Math.PI / 4, 18); ray(-Math.PI / 4, 18);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 10);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(-10, -10, 20, 20);
  });
  canvasTex(s, "fx_beam", 64, 256, 4, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 64, 0);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.5, "rgba(255,255,255,1)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 256);
    // 위로 갈수록 옅어짐
    ctx.globalCompositeOperation = "destination-in";
    const v = ctx.createLinearGradient(0, 0, 0, 256);
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(0.7, "rgba(0,0,0,1)");
    v.addColorStop(1, "rgba(0,0,0,0.6)");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, 64, 256);
  });
  canvasTex(s, "fx_shard", 12, 16, 2, (ctx) => {
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.moveTo(6, 0); ctx.lineTo(12, 8); ctx.lineTo(6, 16); ctx.lineTo(0, 8);
    ctx.closePath();
    ctx.fill();
  });
  canvasTex(s, "fx_arc", 128, 128, 6, (ctx) => {
    // 초승달 모양 베기 자국 (가장자리 번짐). shadowBlur 는 축소(scale)를 따르지 않아 작은 캔버스 픽셀 단위로 준다
    ctx.shadowColor = "#fff";
    ctx.shadowBlur = 2;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(64, 64, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    ctx.shadowBlur = 1;
    ctx.beginPath();
    ctx.arc(54, 74, 52, 0, Math.PI * 2);
    ctx.fill();
  });
}

/**
 * Unity VFXManager 개념을 웹(Phaser)으로 옮긴 전역 설정.
 * - fixedTimeStep: 고정 갱신 간격(초). 날씨 같은 직접 움직이는 입자를 이 간격으로 나눠 계산한다.
 * - maxDeltaTime: 한 프레임에 흘려보낼 수 있는 최대 시간(초). 탭을 오래 비웠다 돌아오거나 프레임이 크게 끊겨도
 *   입자가 한꺼번에 튀지 않도록 모든 이펙트 입자의 시간 흐름을 이 값으로 자른다.
 * - maxParticles: 동시에 살아 있을 수 있는 이펙트 입자 수 상한 (저사양 보호).
 */
export interface VfxSettings { fixedTimeStep: number; maxDeltaTime: number; maxParticles: number; }
export const VFX_SETTINGS: Record<FxQuality, VfxSettings> = {
  high: { fixedTimeStep: 1 / 60, maxDeltaTime: 1 / 20, maxParticles: 1200 },
  low: { fixedTimeStep: 1 / 30, maxDeltaTime: 1 / 10, maxParticles: 300 },
};

/** Unity GetBatchedEffectInfos 에 해당하는 상태 보고 */
export interface VfxBatchInfo { texture: string; emitters: number; active: number; alive: number; }
export interface VfxStats {
  quality: FxQuality; settings: VfxSettings; alive: number; batches: VfxBatchInfo[];
  spawned: number; culled: number; overBudget: number; flushed: number; clampedFrames: number;
}

type Emitter = Phaser.GameObjects.Particles.ParticleEmitter;

export class Vfx {
  /** 텍스처별 터뜨리기용 이미터 묶음 (재사용). Unity 의 batch 에 해당 */
  private pools = new Map<string, { e: Emitter; busyUntil: number; lastUsed: number }[]>();
  /** 상시 · 꼬리 이미터 (시간 상한만 적용) */
  private live = new Set<Emitter>();
  private counters = { spawned: 0, culled: 0, overBudget: 0, flushed: 0, clampedFrames: 0 };
  private acc = 0;

  constructor(private s: Phaser.Scene, public quality: FxQuality) {
    makeFxTextures(s);
    // PrepareCamera: 게임 오브젝트가 갱신되기 전에 이번 프레임의 시간 상한을 정한다
    s.events.on(Phaser.Scenes.Events.PRE_UPDATE, this.prepareFrame, this);
    // FlushEmptyBatches: 오래 쓰지 않은 빈 이미터를 주기적으로 정리
    s.time.addEvent({ delay: 5000, loop: true, callback: () => this.flushEmptyBatches() });
    s.events.once(Phaser.Scenes.Events.DESTROY, () => s.events.off(Phaser.Scenes.Events.PRE_UPDATE, this.prepareFrame, this));
  }

  get high() { return this.quality === "high"; }
  get settings() { return VFX_SETTINGS[this.quality]; }
  private n(k: number) { return this.high ? k : Math.max(1, Math.round(k * 0.4)); }
  private later(ms: number, fn: () => void) { this.s.time.delayedCall(ms, fn); }

  /** maxDeltaTime: 이번 프레임 시간이 상한을 넘으면 모든 이펙트 이미터의 시간 배율을 줄인다 */
  private prepareFrame(_time: number, delta: number) {
    const max = this.settings.maxDeltaTime * 1000;
    const scale = delta > max ? max / delta : 1;
    if (scale < 1) this.counters.clampedFrames++;
    for (const list of this.pools.values()) for (const p of list) p.e.timeScale = scale;
    for (const e of this.live) e.timeScale = scale;
  }

  /**
   * fixedTimeStep: 직접 움직이는 입자(날씨 등)를 고정 간격으로 나눠 갱신한다.
   * dt(ms) 를 maxDeltaTime 으로 자른 뒤 쌓인 시간만큼 step(초) 을 여러 번 부른다.
   */
  fixedUpdate(dtMs: number, step: (dtSec: number) => void) {
    const { fixedTimeStep, maxDeltaTime } = this.settings;
    this.acc += Math.min(dtMs / 1000, maxDeltaTime);
    let guard = 0;
    while (this.acc >= fixedTimeStep && guard++ < 8) { step(fixedTimeStep); this.acc -= fixedTimeStep; }
  }

  /** 현재 살아 있는 이펙트 입자 수 */
  aliveCount() {
    let n = 0;
    for (const list of this.pools.values()) for (const p of list) n += p.e.getAliveParticleCount();
    for (const e of this.live) n += e.getAliveParticleCount();
    return n;
  }

  /** ProcessCamera: 카메라 밖(여유 120px)에서 터지는 효과는 만들지 않는다 */
  private visible(x: number, y: number) {
    const v = this.s.cameras.main.worldView;
    if (v.width === 0) return true;
    return x > v.x - 120 && x < v.right + 120 && y > v.y - 120 && y < v.bottom + 120;
  }

  /** 상한 안에서 낼 수 있는 입자 수 (0 이면 건너뜀) */
  private budget(want: number) {
    const left = this.settings.maxParticles - this.aliveCount();
    if (left <= 0) { this.counters.overBudget++; return 0; }
    return Math.min(want, left);
  }

  /** 상시 이미터 등록 (시간 상한 적용 · destroy 시 자동 해제) */
  private track<T extends Emitter>(e: T): T {
    this.live.add(e);
    e.once(Phaser.GameObjects.Events.DESTROY, () => this.live.delete(e));
    return e;
  }

  /** 같은 텍스처의 쉬고 있는 이미터를 다시 쓰고, 없으면 새로 만든다 */
  private acquire(tex: string, cfg: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig, busyMs: number) {
    const now = this.s.time.now;
    let list = this.pools.get(tex);
    if (!list) { list = []; this.pools.set(tex, list); }
    let slot = list.find((p) => p.busyUntil <= now && p.e.getAliveParticleCount() === 0);
    if (slot) {
      // 이전 효과의 설정이 남지 않도록 비우고 다시 넣는다 (setConfig 는 일부 값만 덮어씀)
      slot.e.clearEmitZones();
      slot.e.setConfig({ gravityX: 0, gravityY: 0, radial: true, emitCallback: undefined, ...cfg });
    } else {
      const e = this.s.add.particles(0, 0, tex, cfg);
      e.setDepth(DEPTH);
      slot = { e, busyUntil: 0, lastUsed: now };
      list.push(slot);
    }
    slot.busyUntil = now + busyMs;
    slot.lastUsed = now;
    return slot.e;
  }

  /** FlushEmptyBatches: 10초 넘게 쓰지 않은 빈 이미터를 지운다 (텍스처마다 2개는 남김) */
  flushEmptyBatches() {
    const now = this.s.time.now;
    for (const [tex, list] of this.pools) {
      const keep: typeof list = [];
      for (const p of list) {
        const idle = p.busyUntil <= now && p.e.getAliveParticleCount() === 0 && now - p.lastUsed > 10_000;
        if (idle && keep.length >= 2) { p.e.destroy(); this.counters.flushed++; } else keep.push(p);
      }
      this.pools.set(tex, keep);
    }
  }

  /** GetBatchedEffectInfos: 텍스처별 묶음 상태와 누적 통계 */
  stats(): VfxStats {
    const now = this.s.time.now;
    const batches: VfxBatchInfo[] = [];
    for (const [texture, list] of this.pools) {
      batches.push({ texture, emitters: list.length, active: list.filter((p) => p.busyUntil > now || p.e.getAliveParticleCount() > 0).length, alive: list.reduce((n, p) => n + p.e.getAliveParticleCount(), 0) });
    }
    return { quality: this.quality, settings: this.settings, alive: this.aliveCount(), batches, ...this.counters };
  }

  /** 한 번 터지는 입자 묶음 */
  burst(x: number, y: number, tex: string, count: number, cfg: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig & { life?: number }) {
    const life = cfg.life ?? 600;
    if (!this.visible(x, y)) { this.counters.culled++; return; }
    const n = this.budget(this.n(count));
    if (n <= 0) return;
    const extra: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig = {};
    // 불꽃 줄기는 날아가는 방향으로 눕힌다
    if (tex === "fx_spark" && cfg.rotate === undefined) extra.emitCallback = (p: Phaser.GameObjects.Particles.Particle) => { p.angle = Phaser.Math.RadToDeg(Math.atan2(p.velocityY, p.velocityX)); };
    const { life: _l, ...rest } = cfg;
    const e = this.acquire(tex, { lifespan: { min: life * 0.6, max: life }, blendMode: "ADD", emitCallback: undefined, ...extra, ...rest, emitting: false }, life + 60);
    e.explode(n, x, y);
    this.counters.spawned += n;
  }

  /** 빛 번쩍임 (부드러운 원이 커졌다 사라짐) */
  flash(x: number, y: number, color: number, size = 1, dur = 220) {
    const g = this.s.add.image(x, y, "fx_glow").setTint(color).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH).setScale(0.2 * size).setAlpha(0.95);
    this.s.tweens.add({ targets: g, scale: size, alpha: 0, duration: dur, ease: "Cubic.easeOut", onComplete: () => g.destroy() });
  }

  /** 바닥에 퍼지는 충격파 (아이소메트릭이라 세로를 절반으로 눌렀다) */
  ring(x: number, y: number, color: number, to = 1.6, dur = 420, flat = true) {
    const r = this.s.add.image(x, y, "fx_ring").setTint(color).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH).setScale(0.15, flat ? 0.075 : 0.15);
    this.s.tweens.add({ targets: r, scaleX: to, scaleY: flat ? to * 0.5 : to, alpha: 0, duration: dur, ease: "Cubic.easeOut", onComplete: () => r.destroy() });
  }

  /** 초승달 베기 자국 */
  slash(x: number, y: number, color: number, rot: number, scale = 0.7, flip = false) {
    const a = this.s.add.image(x, y, "fx_arc").setTint(color).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH).setRotation(rot).setScale(scale * 0.6).setFlipX(flip).setAlpha(1);
    this.s.tweens.add({ targets: a, scale, rotation: rot + (flip ? -0.5 : 0.5), alpha: 0, duration: 260, ease: "Quad.easeOut", onComplete: () => a.destroy() });
  }

  shake(ms: number, intensity: number) { if (this.high) this.s.cameras.main.shake(ms, intensity); }
  /** 화면 전체가 옅게 번쩍임 (눈부심 방지를 위해 최대 22% 밝기, 고품질에서만) */
  screenFlash(color: number, ms = 120) {
    if (!this.high) return;
    const cam = this.s.cameras.main;
    const r = this.s.add.rectangle(cam.width / 2, cam.height / 2, 6000, 6000, color, 0.22).setScrollFactor(0).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH + 50);
    this.s.tweens.add({ targets: r, alpha: 0, duration: ms + 120, ease: "Quad.easeOut", onComplete: () => r.destroy() });
  }

  /** 날아가는 투사체 + 꼬리 입자 */
  projectile(from: P, to: P, color: number, dur: number, opts: { tex?: string; scale?: number; arc?: number; trail?: number; onHit?: () => void } = {}) {
    const tex = opts.tex ?? "fx_dot";
    const o = this.s.add.image(from.x, from.y, tex).setTint(color).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH).setScale(opts.scale ?? 1);
    if (tex === "fx_spark") o.setRotation(Math.atan2(to.y - from.y, to.x - from.x));
    const trail = this.track(this.s.add.particles(0, 0, "fx_dot", {
      follow: o, frequency: this.high ? 14 : 40, lifespan: opts.trail ?? 260, speed: { min: 2, max: 14 },
      scale: { start: (opts.scale ?? 1) * 0.8, end: 0 }, alpha: { start: 0.8, end: 0 }, tint: color, blendMode: "ADD",
    }).setDepth(DEPTH));
    const arc = opts.arc ?? 0;
    const state = { t: 0 };
    this.s.tweens.add({
      targets: state, t: 1, duration: dur, ease: "Sine.easeIn",
      onUpdate: () => {
        o.x = from.x + (to.x - from.x) * state.t;
        o.y = from.y + (to.y - from.y) * state.t - Math.sin(state.t * Math.PI) * arc;
      },
      onComplete: () => {
        o.destroy();
        trail.stop();
        this.later((opts.trail ?? 260) + 80, () => trail.destroy());
        opts.onHit?.();
      },
    });
  }

  /** 잔상: 텍스처를 복사해 색을 입히고 흐려지게 */
  afterimage(tex: string, x: number, y: number, color: number, count = 3, dx = -14) {
    const n = this.high ? count : 1;
    for (let k = 0; k < n; k++) {
      const g = this.s.add.image(x + dx * (k + 1), y, tex).setOrigin(0.5, 0.92).setTint(color).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.55 - k * 0.12).setDepth(DEPTH - 1);
      this.s.tweens.add({ targets: g, alpha: 0, x: g.x + dx, duration: 260 + k * 60, onComplete: () => g.destroy() });
    }
  }

  /** 맞은 자리의 불꽃 튐 */
  private impact(at: P, color: number, core: number, crit: boolean) {
    this.flash(at.x, at.y, color, crit ? 1.1 : 0.6, crit ? 260 : 180);
    this.burst(at.x, at.y, "fx_spark", crit ? 16 : 8, {
      speed: { min: 120, max: crit ? 320 : 220 }, angle: { min: 0, max: 360 },
      scale: { start: 0.7, end: 0 }, alpha: { start: 1, end: 0 }, tint: [color, core], life: 320,
    });
    if (crit) {
      const f = this.s.add.image(at.x, at.y, "fx_flare").setTint(core).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH).setScale(0.4);
      this.s.tweens.add({ targets: f, scale: 1.6, angle: 45, alpha: 0, duration: 360, ease: "Cubic.easeOut", onComplete: () => f.destroy() });
      this.shake(90, 0.004);
    }
  }

  /**
   * 평타 연출. 직업마다 다르다.
   * from: 캐릭터 발 위치, to: 맞는 자리 (몸통). 맞는 순간 onHit 을 부른다.
   */
  hit(classId: string, heroTex: string, from: P, to: P, crit: boolean, onHit?: () => void) {
    const c = fxOf(classId);
    const chest = { x: from.x + 10, y: from.y - 34 };
    if (classId === "mage") {
      this.flash(chest.x + 14, chest.y - 18, c.accent, 0.35, 160);
      this.projectile({ x: chest.x + 16, y: chest.y - 20 }, to, c.accent, 240, { scale: crit ? 1.3 : 0.9, arc: 18, onHit: () => { this.impact(to, c.main, c.core, crit); this.ring(to.x, to.y + 20, c.accent, 0.8, 300); onHit?.(); } });
    } else if (classId === "ranger") {
      this.projectile({ x: chest.x + 18, y: chest.y }, to, c.core, 150, { tex: "fx_spark", scale: 1.4, trail: 160, onHit: () => { this.impact(to, c.main, c.core, crit); onHit?.(); } });
    } else if (classId === "assassin") {
      this.afterimage(heroTex, from.x, from.y, c.main, 2);
      this.slash(to.x - 4, to.y, c.main, -0.6, 0.55);
      this.later(80, () => { this.slash(to.x + 4, to.y + 2, c.accent, 0.9, 0.55, true); this.impact(to, c.main, c.core, crit); onHit?.(); });
    } else {
      this.slash(to.x - 6, to.y, c.main, -0.3, crit ? 0.95 : 0.75);
      this.impact(to, c.main, c.core, crit);
      onHit?.();
    }
  }

  /** 강타 스킬 연출: 직업마다 화려하게 */
  strike(classId: string, heroTex: string, from: P, to: P, feet: P, onHit?: () => void) {
    const c = fxOf(classId);
    const boom = () => {
      this.screenFlash(c.main, 110);
      this.shake(200, 0.008);
      this.flash(to.x, to.y, c.core, 1.8, 320);
      this.ring(feet.x, feet.y, c.main, 2.6, 520);
      this.later(90, () => this.ring(feet.x, feet.y, c.accent, 1.8, 420));
      this.burst(to.x, to.y, "fx_spark", 26, { speed: { min: 180, max: 420 }, angle: { min: 0, max: 360 }, scale: { start: 0.9, end: 0 }, tint: [c.main, c.core, c.accent], life: 420 });
      this.burst(feet.x, feet.y, "fx_smoke", 10, { speed: { min: 20, max: 70 }, angle: { min: 180, max: 360 }, scale: { start: 0.6, end: 1.4 }, alpha: { start: 0.35, end: 0 }, tint: 0x9a8f86, blendMode: "NORMAL", life: 700 });
      this.burst(to.x, to.y, "fx_dot", 18, { speed: { min: 30, max: 90 }, angle: { min: 230, max: 310 }, gravityY: -60, scale: { start: 0.5, end: 0 }, tint: c.accent, life: 900 });
      onHit?.();
    };
    if (classId === "mage") {
      // 하늘에서 떨어지는 유성
      const sky = { x: to.x - 90, y: to.y - 220 };
      this.flash(sky.x, sky.y, c.accent, 0.8, 300);
      this.projectile(sky, to, c.main, 340, { scale: 2.2, trail: 420, onHit: boom });
    } else if (classId === "ranger") {
      // 세 발의 화살 + 관통하는 빛줄기
      for (let k = 0; k < 3; k++) {
        this.later(k * 70, () => this.projectile({ x: from.x + 28, y: from.y - 34 + (k - 1) * 8 }, { x: to.x, y: to.y + (k - 1) * 6 }, c.core, 130, { tex: "fx_spark", scale: 1.6, trail: 140, onHit: k === 2 ? boom : undefined }));
      }
      const beam = this.s.add.image((from.x + to.x) / 2 + 10, (from.y - 34 + to.y) / 2, "fx_spark").setTint(c.main).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH).setRotation(Math.atan2(to.y - from.y + 34, to.x - from.x)).setScale(0.2, 2.2).setAlpha(0.9);
      this.s.tweens.add({ targets: beam, scaleX: Math.hypot(to.x - from.x, to.y - from.y) / 30, alpha: 0, duration: 380, ease: "Cubic.easeOut", onComplete: () => beam.destroy() });
    } else if (classId === "assassin") {
      // 그림자 질주: 잔상 + X 자 베기 두 번
      this.afterimage(heroTex, from.x, from.y, c.main, 4, 12);
      this.slash(to.x, to.y, c.main, -0.8, 1.0);
      this.later(60, () => this.slash(to.x, to.y, c.accent, 0.8, 1.0, true));
      this.later(130, boom);
    } else {
      // 전사: 내려찍기 (큰 베기 + 바닥 파편)
      this.slash(to.x - 10, to.y - 10, c.main, -0.9, 1.3);
      this.later(70, () => {
        this.burst(feet.x, feet.y, "fx_shard", 14, { speed: { min: 80, max: 220 }, angle: { min: 200, max: 340 }, gravityY: 520, rotate: { min: 0, max: 360 }, scale: { start: 0.9, end: 0.4 }, tint: [0x8a7a68, 0xc8b8a0], blendMode: "NORMAL", alpha: { start: 1, end: 0.6 }, life: 650 });
        boom();
      });
    }
  }

  /** 몬스터 처치: 몸이 빛 조각으로 흩어지고 경험치 구슬이 캐릭터에게 날아간다 */
  kill(at: P, color: number, hero: P) {
    this.flash(at.x, at.y, color, 1.0, 260);
    this.burst(at.x, at.y, "fx_dot", 22, { speed: { min: 60, max: 200 }, angle: { min: 0, max: 360 }, scale: { start: 0.7, end: 0 }, tint: [color, 0xffffff], life: 520 });
    this.burst(at.x, at.y + 18, "fx_smoke", 6, { speed: { min: 10, max: 40 }, angle: { min: 180, max: 360 }, scale: { start: 0.5, end: 1.2 }, alpha: { start: 0.3, end: 0 }, tint: 0xd8d0ff, life: 700 });
    const orbs = this.high ? 6 : 2;
    for (let k = 0; k < orbs; k++) {
      this.later(140 + k * 60, () => {
        const start = { x: at.x + Phaser.Math.Between(-18, 18), y: at.y + Phaser.Math.Between(-14, 10) };
        this.projectile(start, { x: hero.x, y: hero.y - 30 }, 0x8fe3ff, 420 + k * 30, { scale: 0.45, arc: 40 + k * 6, trail: 200, onHit: k === orbs - 1 ? () => this.flash(hero.x, hero.y - 30, 0x8fe3ff, 0.6, 240) : undefined });
      });
    }
  }

  /** 채집 손맛: 나무 조각, 광석 불꽃, 물보라, 풀잎 */
  gather(kind: "wood" | "ore" | "water" | "herb", at: P) {
    if (kind === "water") {
      this.burst(at.x, at.y, "fx_dot", 12, { speed: { min: 60, max: 140 }, angle: { min: 230, max: 310 }, gravityY: 380, scale: { start: 0.45, end: 0.1 }, tint: [0x9fe0ff, 0xffffff], life: 600 });
      this.ring(at.x, at.y + 6, 0x9fe0ff, 1.0, 520);
    } else if (kind === "ore") {
      this.burst(at.x, at.y, "fx_spark", 10, { speed: { min: 120, max: 260 }, angle: { min: 200, max: 340 }, gravityY: 300, scale: { start: 0.6, end: 0 }, tint: [0xffd27a, 0xffffff], life: 380 });
      this.burst(at.x, at.y, "fx_shard", 5, { speed: { min: 60, max: 140 }, angle: { min: 210, max: 330 }, gravityY: 520, rotate: { min: 0, max: 360 }, scale: { start: 0.7, end: 0.4 }, tint: 0x7d7f88, blendMode: "NORMAL", life: 520 });
    } else if (kind === "wood") {
      this.burst(at.x, at.y, "fx_shard", 8, { speed: { min: 60, max: 150 }, angle: { min: 200, max: 340 }, gravityY: 480, rotate: { min: 0, max: 360 }, scale: { start: 0.6, end: 0.3 }, tint: [0x8a5a2b, 0xc89058], blendMode: "NORMAL", life: 560 });
    } else {
      this.burst(at.x, at.y, "fx_shard", 8, { speed: { min: 30, max: 90 }, angle: { min: 220, max: 320 }, gravityY: 60, rotate: { min: 0, max: 360 }, scale: { start: 0.6, end: 0.2 }, tint: [0x4fbf5a, 0xb8f07a], blendMode: "NORMAL", life: 900 });
      this.burst(at.x, at.y - 10, "fx_dot", 6, { speed: { min: 10, max: 30 }, angle: { min: 250, max: 290 }, scale: { start: 0.35, end: 0 }, tint: 0xe7f59a, life: 900 });
    }
  }

  /** 레벨 업: 빛기둥 + 솟아오르는 금빛 입자 + 고리 */
  levelUp(at: P) {
    this.screenFlash(0xffe9a8, 160);
    const beam = this.s.add.image(at.x, at.y + 8, "fx_beam").setOrigin(0.5, 1).setTint(0xffe27a).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH).setScale(0.2, 0.2).setAlpha(0.95);
    this.s.tweens.add({ targets: beam, scaleX: 1.1, scaleY: 1.4, duration: 260, ease: "Back.easeOut" });
    this.s.tweens.add({ targets: beam, alpha: 0, scaleX: 0.3, delay: 900, duration: 600, onComplete: () => beam.destroy() });
    this.ring(at.x, at.y + 4, 0xffe27a, 2.4, 700);
    this.later(160, () => this.ring(at.x, at.y + 4, 0xfff6d8, 1.6, 600));
    this.burst(at.x, at.y, "fx_dot", 30, { emitZone: zone(-26, -4, 52, 8), speed: { min: 40, max: 120 }, angle: { min: 255, max: 285 }, gravityY: -80, scale: { start: 0.55, end: 0 }, tint: [0xffe27a, 0xffffff, 0xffb347], life: 1400 });
    const f = this.s.add.image(at.x, at.y - 40, "fx_flare").setTint(0xfff6d8).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH).setScale(0.3);
    this.s.tweens.add({ targets: f, scale: 2.4, angle: 90, alpha: 0, duration: 700, ease: "Cubic.easeOut", onComplete: () => f.destroy() });
  }

  /** 보스 광역 공격: 붉은 충격파 + 먼지 + 화면 흔들림 */
  bossSlam(at: P) {
    this.screenFlash(0xff3a3a, 140);
    this.shake(260, 0.009);
    this.ring(at.x, at.y, 0xff4a4a, 4.2, 700);
    this.later(120, () => this.ring(at.x, at.y, 0xffa04a, 3.0, 600));
    this.burst(at.x, at.y, "fx_smoke", 14, { speed: { min: 60, max: 180 }, angle: { min: 160, max: 380 }, scale: { start: 0.6, end: 1.6 }, alpha: { start: 0.4, end: 0 }, tint: 0x8a6a6a, blendMode: "NORMAL", life: 900 });
    this.burst(at.x, at.y - 30, "fx_spark", 18, { speed: { min: 160, max: 360 }, angle: { min: 0, max: 360 }, scale: { start: 0.8, end: 0 }, tint: [0xff4a4a, 0xffc04a], life: 420 });
  }

  // ───────── 상시 효과 (고품질에서만) ─────────

  /** 캐릭터 발밑 오라: 레벨이 높을수록 진하다. 돌려받은 객체를 지울 때 destroy() */
  aura(target: Phaser.GameObjects.Container, classId: string, level: number) {
    if (!this.high || level < 20) return null;
    const c = fxOf(classId);
    const tier = level >= 60 ? 2 : level >= 40 ? 1 : 0;
    const glow = this.s.add.image(0, 2, "fx_glow").setTint(c.main).setBlendMode(Phaser.BlendModes.ADD).setScale(0.7, 0.32).setAlpha(0.35 + tier * 0.12);
    target.addAt(glow, 0);
    this.s.tweens.add({ targets: glow, alpha: { from: glow.alpha, to: glow.alpha * 0.5 }, duration: 900, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    const motes = this.track(this.s.add.particles(0, 0, "fx_dot", {
      follow: target, followOffset: { x: 0, y: -6 }, frequency: [260, 160, 90][tier], lifespan: 1300,
      emitZone: zone(-18, -4, 36, 8), speed: { min: 8, max: 24 }, angle: { min: 255, max: 285 },
      scale: { start: 0.35 + tier * 0.08, end: 0 }, alpha: { start: 0.9, end: 0 }, tint: [c.main, c.accent], blendMode: "ADD",
    }).setDepth(DEPTH - 2));
    return { destroy: () => { motes.destroy(); glow.destroy(); } };
  }

  /** 횃불 불꽃 */
  torch(x: number, y: number) {
    if (!this.high) return null;
    return this.track(this.s.add.particles(x, y, "fx_dot", {
      frequency: 70, lifespan: 520, speed: { min: 10, max: 30 }, angle: { min: 255, max: 285 }, gravityY: -40,
      scale: { start: 0.55, end: 0 }, alpha: { start: 0.9, end: 0 }, tint: [0xffd27a, 0xff8a2a, 0xff5a1a], blendMode: "ADD",
    }).setDepth(DEPTH - 3));
  }

  /** 보스 주변에서 솟는 불티 */
  bossAura(x: number, y: number, color: number) {
    if (!this.high) return null;
    return this.track(this.s.add.particles(x, y, "fx_dot", {
      frequency: 60, lifespan: 1600, emitZone: zone(-70, -20, 140, 30), speed: { min: 10, max: 40 }, angle: { min: 250, max: 290 },
      scale: { start: 0.5, end: 0 }, alpha: { start: 0.8, end: 0 }, tint: [color, 0xffffff], blendMode: "ADD",
    }).setDepth(DEPTH - 3));
  }
}

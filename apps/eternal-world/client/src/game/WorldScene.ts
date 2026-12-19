/**
 * 아이소메트릭 월드 (Phaser 3). 모든 그래픽은 코드로 그린다 (외부 에셋 없음 → 라이선스 문제 없음).
 * 화면의 전투 · 채집 연출은 보여 주기용이고, 실제 결과는 서버 정산만 인정한다.
 */
import Phaser from "phaser";
import { BOSS_ARENA, CLASSES, MONSTERS, NODES, PETS, PET_MAP, WORLD_BOSSES, WORLD_BOSS_MAP, ZONE_MAP, ZONES, type ZoneDef } from "../../../shared/data";
import { bossDps, type Activity } from "../../../shared/engine";
import { FX_EVENT, loadFxQuality, Vfx, type FxQuality } from "./vfx";
import { setBgm, sfx } from "./audio";

const TW = 72, TH = 36, N = 12;
const DPR = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
export interface WorldSync {
  zoneId: string;
  activity: Activity | null;
  self: { name: string; classId: string; level: number; atk: number; interval: number; pet?: string | null; strike?: { name: string; icon: string; mult: number; cd: number } | null } | null;
  players: { id: string; name: string; classId: string; level: number; doing: string }[];
  /** 정산 보고서 같은 창이 화면을 덮고 있으면 true: 레벨 업 연출을 창이 닫힐 때까지 미룬다 */
  paused?: boolean;
  /** 월드 보스 전장일 때 서버가 알려 준 공유 체력 */
  boss?: { id: number; bossId: string; name: string; level: number; hp: number; maxHp: number; def: number } | null;
}

const iso = (i: number, j: number) => ({ x: (i - j) * (TW / 2), y: (i + j) * (TH / 2) });
const shade = (c: number, f: number) => {
  const r = Math.min(255, Math.max(0, Math.round(((c >> 16) & 255) * f)));
  const g = Math.min(255, Math.max(0, Math.round(((c >> 8) & 255) * f)));
  const b = Math.min(255, Math.max(0, Math.round((c & 255) * f)));
  return (r << 16) | (g << 8) | b;
};

/** 보스 전장에서 다른 플레이어가 서는 자리 (π 배수). 0.75~1.2 는 내 캐릭터 자리라 뺐다 */
const ARENA_SLOTS = [0.3, 0.55, 1.6, 1.85, 0.05, 1.4, 0.42, 1.72, 0.18, 1.97, 0.65, 1.3, 1.5, 0.12];

export class WorldScene extends Phaser.Scene {
  private world!: Phaser.GameObjects.Container;
  private ground!: Phaser.GameObjects.Graphics;
  private props: Phaser.GameObjects.GameObject[] = [];
  private hero?: Phaser.GameObjects.Container;
  private target?: Phaser.GameObjects.Container;
  private targetHp?: Phaser.GameObjects.Graphics;
  private others = new Map<string, Phaser.GameObjects.Container>();
  private particles: { o: Phaser.GameObjects.Arc | Phaser.GameObjects.Rectangle; vx: number; vy: number }[] = [];
  private night!: Phaser.GameObjects.Rectangle;
  private zoneId = "";
  private actKey = "";
  private loopTimer?: Phaser.Time.TimerEvent;
  private state: WorldSync = { zoneId: ZONES[0].id, activity: null, self: null, players: [] };
  private ready = false;
  private bossHp?: Phaser.GameObjects.Graphics;
  private bossRatio = 1;
  private fx!: Vfx;
  /** 상시 효과 (오라 · 횃불 · 보스 불티): 다시 그릴 때 지운다 */
  private ambient: { destroy(): void }[] = [];
  private actFx: { destroy(): void }[] = [];
  private lastSelf: { name: string; level: number } | null = null;
  private pendingLevelUp = 0;

  constructor() { super("world"); }

  // pixelcore 로 만든 스프라이트 (tools/pixelcore). 못 불러오면 makeTextures 의 코드 그림이 대신한다
  private static readonly SPRITES = [
    ...Object.keys(CLASSES).map((id) => `hero_${id}`),
    ...Object.keys(MONSTERS).map((id) => `mon_${id}`),
    ...WORLD_BOSSES.map((b) => `boss_${b.id}`),
    ...PETS.map((p) => `pet_${p.id}`),
  ];
  /** 한 칸 크기: 시트는 4칸 가로 — 0 쉼 · 1 들숨 · 2 공격 준비 · 3 공격 (tools/pixelcore/cutout.py) */
  private static readonly CELL: Record<string, [number, number]> = { hero: [50, 66], mon: [60, 56], boss: [160, 160], pet: [40, 40] };
  // 지역 장식 · 바닥 타일 (tools/pixelcore/scenery.js). 장식은 코드 그림과 같은 키로 덮어쓴다
  private static readonly PROPS = ["tree", "oldtree", "pine", "rock", "ore", "crystal", "flower", "herb", "pond", "torch", "ice", "camp"];
  private static readonly TILES = [...ZONES, BOSS_ARENA].flatMap((z) => [0, 1, 2].map((v) => `tile_${z.id}_${v}`));
  preload() {
    for (const key of WorldScene.PROPS) this.load.image(key, `/sprites/prop_${key}.png`);
    for (const key of WorldScene.TILES) this.load.image(key, `/sprites/${key}.png`);
    for (const key of WorldScene.SPRITES) {
      const [frameWidth, frameHeight] = WorldScene.CELL[key.slice(0, key.indexOf("_"))];
      this.load.spritesheet(key, `/sprites/${key}.png`, { frameWidth, frameHeight });
    }
  }
  /** 불러온 픽셀 시트가 있으면 선명하게(NEAREST) 두고 숨쉬기 · 공격 동작을 만든 뒤 true — 코드 그림을 건너뛴다 */
  private loaded(key: string) {
    if (!this.sharp(key)) return false;
    if (!this.anims.exists(`${key}_idle`)) {
      this.anims.create({ key: `${key}_idle`, frames: this.anims.generateFrameNumbers(key, { frames: [0, 1] }), frameRate: 1.6, repeat: -1 });
      this.anims.create({ key: `${key}_atk`, frames: this.anims.generateFrameNumbers(key, { frames: [2, 3, 3, 0] }), frameRate: 14 });
    }
    return true;
  }
  /** 불러온 픽셀 그림이면 선명하게(NEAREST) 두고 true */
  private sharp(key: string) {
    if (!this.textures.exists(key)) return false;
    this.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
    return true;
  }
  /** 숨쉬는 스프라이트 (코드 그림이면 동작 없이 정지) */
  private sprite(x: number, y: number, tex: string) {
    const s = this.add.sprite(x, y, tex);
    if (this.anims.exists(`${tex}_idle`)) s.play({ key: `${tex}_idle`, startFrame: Phaser.Math.Between(0, 1) });
    return s;
  }
  /** 공격 동작 한 번 → 다시 숨쉬기 */
  private attack(o: Phaser.GameObjects.GameObject | undefined) {
    if (!(o instanceof Phaser.GameObjects.Sprite)) return;
    const k = o.texture.key;
    if (this.anims.exists(`${k}_atk`)) o.play(`${k}_atk`).chain(`${k}_idle`);
  }

  create() {
    this.makeTextures();
    this.fx = new Vfx(this, loadFxQuality());
    const onFx = (e: Event) => this.setFxQuality((e as CustomEvent<FxQuality>).detail);
    window.addEventListener(FX_EVENT, onFx);
    // 개발 · 점검용: 브라우저 콘솔에서 __ewVfx() 로 이펙트 묶음 상태를 본다 (읽기 전용)
    (window as unknown as { __ewVfx?: () => unknown }).__ewVfx = () => this.fx.stats();
    this.events.once(Phaser.Scenes.Events.DESTROY, () => { window.removeEventListener(FX_EVENT, onFx); delete (window as unknown as { __ewVfx?: unknown }).__ewVfx; });
    this.world = this.add.container(0, 0);
    this.ground = this.add.graphics();
    this.world.add(this.ground);
    this.night = this.add.rectangle(0, 200, 6000, 4000, 0x0a0f2e, 0).setDepth(9000);
    this.scale.on("resize", () => this.layout());
    this.ready = true;
    this.layout();
    this.sync(this.state);
  }

  private layout() {
    const w = this.scale.width, h = this.scale.height;
    const mapH = N * TH;
    const zoom = Math.min(1.25, Math.max(0.55, Math.min(w / (N * TW * 1.05), h / (mapH * 1.25))));
    this.cameras.main.setZoom(zoom);
    this.cameras.main.centerOn(0, mapH / 2 - 10);
  }

  /** 이펙트 품질을 바꾸면 상시 효과까지 다시 그린다 */
  setFxQuality(q: FxQuality) {
    if (!this.fx || this.fx.quality === q) return;
    this.fx.quality = q;
    if (!this.ready) return;
    this.zoneId = "";
    this.sync(this.state);
  }

  /** React 쪽 상태를 반영 */
  sync(s: WorldSync) {
    this.state = s;
    if (!this.ready) return;
    if (s.zoneId !== this.zoneId) this.buildZone(ZONE_MAP[s.zoneId] ?? (s.zoneId === BOSS_ARENA.id ? BOSS_ARENA : ZONES[0]));
    const key = JSON.stringify([s.activity, s.self?.classId, s.self?.name, s.self?.level, s.self?.pet ?? null, s.self?.strike?.mult ?? null, s.boss?.id ?? null]);
    if (key !== this.actKey) {
      this.actKey = key;
      this.buildActivity();
      // 같은 캐릭터의 레벨이 올랐으면 레벨 업 연출
      const prev = this.lastSelf;
      if (s.self && prev && prev.name === s.self.name && s.self.level > prev.level) this.pendingLevelUp = s.self.level;
      else if (!s.self || (prev && prev.name !== s.self.name)) this.pendingLevelUp = 0;
    }
    if (this.pendingLevelUp && !s.paused && this.hero) {
      this.fx.levelUp({ x: this.hero.x, y: this.hero.y });
      sfx.levelUp();
      this.floatText(this.hero.x, this.hero.y - 96, `LEVEL UP! Lv.${this.pendingLevelUp}`, "#ffe27a", 24, true);
      this.pendingLevelUp = 0;
    }
    this.lastSelf = s.self ? { name: s.self.name, level: s.self.level } : null;
    if (s.boss) { this.bossRatio = Math.max(0, s.boss.hp / s.boss.maxHp); this.drawBossHp(); }
    this.syncOthers();
  }

  // ───────── 텍스처 (코드로 그림) ─────────
  private makeTextures() {
    const g = this.make.graphics({}, false);
    for (const c of Object.values(CLASSES)) {
      if (this.loaded(`hero_${c.id}`)) continue;
      g.clear();
      g.fillStyle(0x000000, 0.25).fillEllipse(24, 60, 30, 9);
      g.fillStyle(0x2b2b3a).fillRoundedRect(15, 42, 7, 16, 3).fillRoundedRect(26, 42, 7, 16, 3); // 다리
      g.fillStyle(shade(c.color, 0.6)).fillTriangle(10, 26, 38, 26, 24, 56); // 망토
      g.fillStyle(c.color).fillRoundedRect(12, 24, 24, 22, 7); // 몸
      g.fillStyle(shade(c.color, 1.3)).fillRect(12, 34, 24, 3);
      g.fillStyle(0xf2cfa9).fillCircle(24, 16, 10); // 머리
      g.fillStyle(c.id === "mage" ? 0x3a2c6e : c.id === "assassin" ? 0x1b1b24 : c.id === "ranger" ? 0x2f5d2a : 0x6b3b1d);
      if (c.id === "mage") g.fillTriangle(10, 12, 38, 12, 26, -6); else g.fillEllipse(24, 9, 22, 11);
      if (c.id === "assassin") g.fillStyle(0x1b1b24).fillRect(14, 17, 20, 5);
      g.fillStyle(0x1a1a1a).fillCircle(20, 17, 1.6).fillCircle(28, 17, 1.6);
      // 무기
      if (c.id === "warrior") { g.fillStyle(0xd9dde6).fillRect(38, 8, 4, 30); g.fillStyle(0xb08a2e).fillRect(34, 36, 12, 3); }
      if (c.id === "mage") { g.fillStyle(0x7a5230).fillRect(40, 6, 3, 44); g.fillStyle(0x9fd8ff).fillCircle(41.5, 6, 5); }
      if (c.id === "ranger") { g.lineStyle(3, 0x8a5a2b).beginPath().arc(40, 30, 15, -1.3, 1.3).strokePath(); g.lineStyle(1, 0xe8e8e8).lineBetween(44, 15, 44, 45); }
      if (c.id === "assassin") { g.fillStyle(0xd9dde6).fillTriangle(38, 30, 46, 22, 41, 34).fillTriangle(6, 30, 2, 22, 9, 34); }
      g.generateTexture(`hero_${c.id}`, 50, 66);
    }
    // 몬스터 (부드러운 덩어리 + 눈)
    for (const m of Object.values(MONSTERS)) {
      if (this.loaded(`mon_${m.id}`)) continue;
      g.clear();
      g.fillStyle(0x000000, 0.25).fillEllipse(30, 50, 40, 10);
      g.fillStyle(shade(m.color, 0.75)).fillEllipse(30, 34, 46, 34);
      g.fillStyle(m.color).fillEllipse(30, 30, 42, 30);
      g.fillStyle(0xffffff, 0.35).fillEllipse(22, 22, 12, 7);
      g.fillStyle(0xffffff).fillCircle(23, 30, 5).fillCircle(37, 30, 5);
      g.fillStyle(0x111111).fillCircle(24, 31, 2.4).fillCircle(36, 31, 2.4);
      if (m.level >= 10) { g.fillStyle(0xf5f0e0).fillTriangle(16, 18, 20, 6, 24, 18).fillTriangle(36, 18, 40, 6, 44, 18); }
      g.generateTexture(`mon_${m.id}`, 60, 56);
    }
    // 월드 보스 (크고 위압적인 덩어리 + 뿔 + 빛나는 눈)
    for (const b of WORLD_BOSSES) {
      if (this.loaded(`boss_${b.id}`)) continue;
      g.clear();
      g.fillStyle(0x000000, 0.3).fillEllipse(80, 150, 130, 26);
      g.fillStyle(shade(b.color, 0.55)).fillEllipse(80, 100, 140, 104);
      g.fillStyle(b.color).fillEllipse(80, 92, 128, 92);
      g.fillStyle(shade(b.color, 1.25), 0.6).fillEllipse(58, 70, 40, 20);
      g.fillStyle(0xf5ecd0).fillTriangle(34, 62, 22, 8, 52, 54).fillTriangle(126, 62, 138, 8, 108, 54);
      g.fillStyle(0x1a0d1f).fillEllipse(62, 92, 26, 18).fillEllipse(98, 92, 26, 18);
      g.fillStyle(b.id === "frost_queen" ? 0x9ff3ff : b.id === "abyss_wyrm" ? 0xd06bff : 0xffc04a).fillCircle(64, 92, 6).fillCircle(100, 92, 6);
      g.fillStyle(0x1a0d1f).fillRoundedRect(58, 118, 44, 10, 4);
      g.fillStyle(0xf5ecd0).fillTriangle(62, 118, 66, 128, 70, 118).fillTriangle(90, 118, 94, 128, 98, 118);
      if (b.id === "frost_queen") g.fillStyle(0xdff6ff).fillTriangle(60, 44, 80, 4, 100, 44).fillTriangle(48, 50, 58, 22, 70, 46).fillTriangle(112, 50, 102, 22, 90, 46);
      g.generateTexture(`boss_${b.id}`, 160, 160);
    }
    // 펫 (작고 동그란 몸 + 귀 + 눈, 종류별 색)
    for (const p of PETS) {
      if (this.loaded(`pet_${p.id}`)) continue;
      g.clear();
      g.fillStyle(0x000000, 0.28).fillEllipse(20, 37, 26, 7);
      g.fillStyle(shade(p.color, 0.75)).fillTriangle(8, 14, 11, 2, 17, 12).fillTriangle(32, 14, 29, 2, 23, 12);
      if (p.id === "moss_turtle") g.fillStyle(shade(p.color, 0.6)).fillEllipse(20, 22, 32, 22);
      g.fillStyle(p.color).fillEllipse(20, 23, 26, 24);
      g.fillStyle(shade(p.color, 1.3), 0.7).fillEllipse(15, 17, 9, 6);
      g.fillStyle(0x111111).fillCircle(15, 23, 2).fillCircle(25, 23, 2);
      g.fillStyle(0xffffff).fillCircle(15.6, 22.3, 0.7).fillCircle(25.6, 22.3, 0.7);
      if (p.id === "night_owl") g.fillStyle(0xffd75e).fillTriangle(18, 27, 22, 27, 20, 30);
      g.generateTexture(`pet_${p.id}`, 40, 40);
    }
    g.clear();
    g.lineStyle(3, 0xb48aff, 0.8).strokeEllipse(70, 35, 136, 64).strokeEllipse(70, 35, 100, 46);
    g.fillStyle(0xb48aff, 0.15).fillEllipse(70, 35, 136, 64);
    g.generateTexture("rune", 140, 70);
    // 소품
    const prop = (key: string, w: number, h: number, draw: () => void) => { if (this.sharp(key)) return; g.clear(); draw(); g.generateTexture(key, w, h); };
    WorldScene.TILES.forEach((k) => this.sharp(k));
    prop("tree", 60, 90, () => { g.fillStyle(0x000000, 0.2).fillEllipse(30, 84, 36, 10); g.fillStyle(0x6b4423).fillRect(26, 50, 8, 34); g.fillStyle(0x2f7a3a).fillCircle(30, 38, 24); g.fillStyle(0x4fa04f).fillCircle(22, 30, 14).fillCircle(38, 32, 13); g.fillStyle(0x7cc46a, 0.6).fillCircle(24, 24, 7); });
    prop("oldtree", 70, 110, () => { g.fillStyle(0x000000, 0.25).fillEllipse(35, 104, 44, 11); g.fillStyle(0x4a2f1a).fillRect(29, 55, 12, 50); g.fillStyle(0x1f4f2b).fillCircle(35, 42, 30); g.fillStyle(0x2f6b38).fillCircle(24, 34, 16).fillCircle(46, 36, 15); });
    prop("pine", 50, 96, () => { g.fillStyle(0x000000, 0.2).fillEllipse(25, 90, 30, 9); g.fillStyle(0x5a3a22).fillRect(22, 70, 6, 20); g.fillStyle(0x3d6e64).fillTriangle(25, 4, 4, 50, 46, 50).fillTriangle(25, 28, 2, 76, 48, 76); g.fillStyle(0xf4fbff).fillTriangle(25, 4, 16, 22, 34, 22).fillTriangle(25, 30, 14, 50, 36, 50); });
    prop("rock", 44, 34, () => { g.fillStyle(0x000000, 0.2).fillEllipse(22, 30, 36, 8); g.fillStyle(0x7d7f88).fillEllipse(22, 20, 38, 24); g.fillStyle(0x9a9ca6).fillEllipse(17, 15, 18, 10); });
    prop("ore", 48, 40, () => { g.fillStyle(0x000000, 0.2).fillEllipse(24, 36, 40, 8); g.fillStyle(0x5f5a52).fillEllipse(24, 24, 42, 28); g.fillStyle(0xd9a441).fillCircle(16, 20, 4).fillCircle(30, 26, 3).fillCircle(28, 15, 3); });
    prop("crystal", 34, 52, () => { g.fillStyle(0x7fd6ff, 0.9).fillTriangle(17, 0, 6, 40, 28, 40); g.fillStyle(0xbfeaff).fillTriangle(17, 0, 12, 40, 17, 40); g.fillStyle(0x000000, 0.2).fillEllipse(17, 46, 26, 7); });
    prop("flower", 20, 16, () => { g.fillStyle(0xff8fb1).fillCircle(5, 8, 3); g.fillStyle(0xffe27a).fillCircle(14, 6, 3); g.fillStyle(0xb7a1ff).fillCircle(10, 12, 2.5); });
    prop("herb", 36, 30, () => { g.fillStyle(0x2f8a3a).fillEllipse(10, 18, 10, 22).fillEllipse(26, 18, 10, 22).fillEllipse(18, 12, 10, 24); g.fillStyle(0xe7f59a).fillCircle(18, 4, 3); });
    prop("pond", 90, 46, () => { g.fillStyle(0x2c6fa8).fillEllipse(45, 23, 88, 42); g.fillStyle(0x5fb3e6).fillEllipse(40, 19, 60, 22); g.fillStyle(0xffffff, 0.5).fillEllipse(30, 14, 16, 4); });
    prop("torch", 20, 50, () => { g.fillStyle(0x5a3a22).fillRect(8, 16, 4, 34); g.fillStyle(0xffb347).fillCircle(10, 12, 7); g.fillStyle(0xfff0a0).fillCircle(10, 13, 3.5); });
    prop("ice", 40, 44, () => { g.fillStyle(0xd8f1ff).fillTriangle(10, 4, 2, 40, 20, 40).fillTriangle(28, 12, 18, 40, 38, 40); g.fillStyle(0xffffff, 0.7).fillTriangle(10, 4, 8, 40, 11, 40); });
    prop("camp", 40, 30, () => { g.fillStyle(0x5a3a22).fillRect(6, 20, 28, 5); g.fillStyle(0xff8a2a).fillTriangle(20, 2, 10, 22, 30, 22); g.fillStyle(0xffe07a).fillTriangle(20, 10, 15, 22, 25, 22); });
    g.destroy();
  }

  // ───────── 지역 ─────────
  private buildZone(z: ZoneDef) {
    this.zoneId = z.id;
    setBgm(z.id === BOSS_ARENA.id ? "boss" : "field");
    this.props.forEach((p) => p.destroy());
    this.props = [];
    this.ambient.forEach((a) => a.destroy());
    this.ambient = [];
    const g = this.ground.clear();
    const rnd = new Phaser.Math.RandomDataGenerator([z.id]);
    const tiles = this.textures.exists(`tile_${z.id}_0`);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const { x, y } = iso(i, j);
      const edge = i === 0 || j === 0 || i === N - 1 || j === N - 1;
      if (tiles) {   // 픽셀 타일: 마름모 꼭대기가 (x, y)
        const t = this.add.image(x, y, `tile_${z.id}_${rnd.between(0, 2)}`).setOrigin(0.5, 0).setDepth(-1);
        if (edge) t.setTint(0xc8c8c8);
        this.world.add(t);
        this.props.push(t);
        continue;
      }
      const base = shade(z.ground, 0.92 + rnd.frac() * 0.16 - (edge ? 0.12 : 0));
      g.fillStyle(base).fillPoints([{ x, y }, { x: x + TW / 2, y: y + TH / 2 }, { x, y: y + TH }, { x: x - TW / 2, y: y + TH / 2 }], true);
      g.lineStyle(1, shade(z.ground, 0.8), 0.35).strokePoints([{ x, y }, { x: x + TW / 2, y: y + TH / 2 }, { x, y: y + TH }, { x: x - TW / 2, y: y + TH / 2 }], true);
    }
    // 바닥 두께 (앞쪽 두 변)
    const L = iso(0, N - 1), B = iso(N - 1, N - 1), R = iso(N - 1, 0);
    g.fillStyle(shade(z.ground, 0.45)).fillPoints([{ x: L.x - TW / 2, y: L.y + TH / 2 }, { x: B.x, y: B.y + TH }, { x: B.x, y: B.y + TH + 22 }, { x: L.x - TW / 2, y: L.y + TH / 2 + 22 }], true);
    g.fillStyle(shade(z.ground, 0.35)).fillPoints([{ x: B.x, y: B.y + TH }, { x: R.x + TW / 2, y: R.y + TH / 2 }, { x: R.x + TW / 2, y: R.y + TH / 2 + 22 }, { x: B.x, y: B.y + TH + 22 }], true);

    // 소품: 가장자리 위주 (가운데는 전투 공간)
    const kinds: Record<string, string[]> = {
      aether_plains: ["tree", "tree", "rock", "flower", "flower"],
      ancient_forest: ["oldtree", "oldtree", "tree", "herb", "rock"],
      deep_mine: ["rock", "ore", "crystal", "torch", "rock"],
      frost_canyon: ["pine", "pine", "ice", "rock", "crystal"],
      world_boss: ["crystal", "torch", "rock", "torch", "crystal"],
    };
    const list = kinds[z.id] ?? kinds.aether_plains;
    for (let k = 0; k < 26; k++) {
      const i = rnd.between(0, N - 1), j = rnd.between(0, N - 1);
      if (Math.abs(i - N / 2) < 3.2 && Math.abs(j - N / 2) < 3.2) continue;
      const { x, y } = iso(i, j);
      const key = rnd.pick(list);
      const s = this.add.image(x + rnd.between(-8, 8), y + TH / 2, key).setOrigin(0.5, 0.92);
      s.setDepth(y);
      if (key === "torch") {
        this.props.push(this.add.circle(s.x, s.y - 38, 46, 0xffb347, 0.12).setDepth(y - 1));
        const flame = this.fx.torch(s.x, s.y - 40);
        if (flame) this.ambient.push(flame);
      }
      this.world.add(s);
      this.props.push(s);
    }
    this.world.sort("depth");
    // 지역 이름
    const title = this.add.text(0, -40, z.name, { fontFamily: "Noto Sans KR", fontSize: "26px", color: "#fff6d8", stroke: "#2a1b00", strokeThickness: 6 }).setResolution(DPR).setOrigin(0.5).setAlpha(0);
    this.tweens.add({ targets: title, alpha: 1, y: -20, duration: 600, yoyo: true, hold: 1600, onComplete: () => title.destroy() });
    // 날씨
    this.particles.forEach((p) => p.o.destroy());
    this.particles = [];
    const weather = z.id === "world_boss" ? { c: 0xd8a0ff, n: 40, vy: -0.2, vx: 0.04, r: 2 } : z.id === "frost_canyon" ? { c: 0xffffff, n: 70, vy: 0.5, vx: 0.15, r: 2 } : z.id === "ancient_forest" ? { c: 0xc8e06a, n: 24, vy: 0.35, vx: 0.3, r: 2.5 } : z.id === "deep_mine" ? { c: 0xffd28a, n: 30, vy: -0.15, vx: 0.05, r: 1.5 } : { c: 0xfffbe0, n: 18, vy: -0.08, vx: 0.12, r: 1.5 };
    for (let k = 0; k < weather.n; k++) {
      const o = this.add.circle(rnd.between(-N * TW / 2, N * TW / 2), rnd.between(-120, N * TH + 40), weather.r, weather.c, 0.7).setDepth(8000);
      this.particles.push({ o, vx: weather.vx * (0.5 + rnd.frac()), vy: weather.vy * (0.5 + rnd.frac()) });
    }
    this.cameras.main.setBackgroundColor(z.id === "world_boss" ? "#160d1f" : z.id === "deep_mine" ? "#120f0d" : z.id === "frost_canyon" ? "#1b2a3a" : "#13202a");
    this.actKey = "";
  }

  // ───────── 내 캐릭터의 활동 연출 ─────────
  private buildActivity() {
    this.loopTimer?.remove();
    this.hero?.destroy(); this.target?.destroy(); this.targetHp?.destroy(); this.bossHp?.destroy();
    this.actFx.forEach((a) => a.destroy());
    this.actFx = [];
    this.hero = this.target = undefined; this.targetHp = undefined; this.bossHp = undefined;
    const self = this.state.self;
    if (!self) return;
    const center = iso(N / 2, N / 2);
    this.hero = this.unit(`hero_${self.classId}`, self.name, `Lv.${self.level}`, "#ffe29a");
    this.hero.setPosition(center.x - 50, center.y + 10).setDepth(center.y + 10);
    // 함께하는 펫: 캐릭터 옆에서 따라다니며 통통 튄다
    if (self.pet && PET_MAP[self.pet]) {
      const pet = this.sprite(-30, 6, `pet_${self.pet}`).setOrigin(0.5, 0.9);
      this.hero.add(pet);
      this.tweens.add({ targets: pet, y: 0, duration: 380 + Math.random() * 120, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    }
    this.world.add(this.hero);
    const aura = this.fx.aura(this.hero, self.classId, self.level);
    if (aura) this.actFx.push(aura);
    const heroTex = `hero_${self.classId}`;
    const a = this.state.activity;
    if (!a) {
      const camp = this.add.image(center.x + 30, center.y + 20, "camp").setDepth(center.y + 20);
      this.world.add(camp);
      this.target = this.add.container(0, 0, [camp]);
      this.tweens.add({ targets: camp, scaleY: 1.08, duration: 300, yoyo: true, repeat: -1 });
      this.bob(this.hero);
      return;
    }
    if (a.type === "boss") {
      this.buildBoss(center);
    } else if (a.type === "hunt") {
      const m = MONSTERS[a.monsterId];
      this.target = this.unit(`mon_${m.id}`, m.name, `Lv.${m.level}`, "#ffb4b4");
      this.target.setPosition(center.x + 46, center.y - 4).setDepth(center.y);
      this.world.add(this.target);
      this.targetHp = this.add.graphics().setDepth(9);
      this.target.add(this.targetHp);
      this.bob(this.target);
      // 연출용 대략적인 타수 (실제 결과는 서버)
      const hits = Phaser.Math.Clamp(Math.ceil(m.hp / Math.max(1, self.atk - m.def * 0.5)), 2, 12);
      let left = hits;
      const drawHp = () => { this.targetHp!.clear().fillStyle(0x000000, 0.6).fillRect(-22, -58, 44, 6).fillStyle(0xe74c3c).fillRect(-21, -57, 42 * (left / hits), 4); };
      drawHp();
      this.loopTimer = this.time.addEvent({
        delay: Math.max(450, self.interval * 1000), loop: true, callback: () => {
          if (!this.hero || !this.target || left <= 0) return;
          const tg = this.target, hero = this.hero;
          this.lunge(hero, 1);
          const feet = { x: tg.x, y: tg.y }, body = { x: tg.x, y: tg.y - 22 };
          const onHit = () => {
            if (this.target !== tg || !tg.active) return;
            this.tweens.add({ targets: tg, alpha: 0.5, duration: 70, yoyo: true });
            this.recoil(tg);
            left--;
            if (left <= 0) {
              this.floatText(tg.x, tg.y - 70, `+${m.exp} EXP`, "#8fe3ff", 16);
              this.fx.kill(body, m.color, { x: hero.x, y: hero.y });
              sfx.kill();
              this.tweens.add({ targets: tg, alpha: 0, scale: 0.6, duration: 220, onComplete: () => { if (tg.active) { tg.setAlpha(1).setScale(1); left = hits; drawHp(); } } });
            }
            drawHp();
          };
          if (!this.strikeNow(self, heroTex, feet, body, self.atk, onHit)) {
            const crit = Math.random() < 0.15;
            this.fx.hit(self.classId, heroTex, { x: hero.x, y: hero.y }, body, crit, () => {
              sfx.hit(crit);
              this.floatText(tg.x, tg.y - 50, crit ? `${Math.round(self.atk * 1.8)}!` : `${self.atk}`, crit ? "#ffd75e" : "#ffffff", crit ? 22 : 17);
              onHit();
            });
          }
        },
      });
    } else if (a.type === "gather") {
      const node = NODES[a.nodeId];
      const key = node.skill === "woodcutting" ? (a.nodeId === "frost_pine" ? "pine" : a.nodeId === "elder" ? "oldtree" : "tree") : node.skill === "mining" ? (a.nodeId === "mithril" ? "crystal" : "ore") : node.skill === "fishing" ? "pond" : "herb";
      const img = this.add.image(0, 0, key).setOrigin(0.5, 0.9);
      this.target = this.add.container(center.x + 50, center.y + (key === "pond" ? 16 : 4), [img]).setDepth(center.y);
      const label = this.add.text(0, -img.height * 0.9 - 6, node.name, { fontFamily: "Noto Sans KR", fontSize: "12px", color: "#dff7d0", stroke: "#000", strokeThickness: 3 }).setResolution(DPR).setOrigin(0.5);
      this.target.add(label);
      this.world.add(this.target);
      this.loopTimer = this.time.addEvent({
        delay: Math.max(1200, node.actionSec * 330), loop: true, callback: () => {
          if (!this.hero || !this.target) return;
          this.lunge(this.hero, 0.5);
          this.tweens.add({ targets: img, angle: { from: -3, to: 3 }, duration: 90, yoyo: true, repeat: 1 });
          sfx.gather();
          this.floatText(this.target.x, this.target.y - 40, `+1 ${node.name.includes("광맥") ? "광석" : ""}`.trim(), "#c8ffb0", 15);
          const kind = node.skill === "woodcutting" ? "wood" : node.skill === "mining" ? "ore" : node.skill === "fishing" ? "water" : "herb";
          this.fx.gather(kind, { x: this.target.x - 10, y: this.target.y - (kind === "water" ? 6 : 20) });
        },
      });
    }
    this.world.sort("depth");
  }

  /** 월드 보스: 화면의 피해 숫자는 연출, 체력 막대는 서버 값 */
  private buildBoss(center: { x: number; y: number }) {
    const self = this.state.self!;
    const heroTex = `hero_${self.classId}`;
    const b = this.state.boss;
    this.hero!.setPosition(center.x - 70, center.y + 34).setDepth(center.y + 34);
    if (!b) {
      const rune = this.add.image(center.x + 30, center.y + 6, "rune").setDepth(center.y - 20);
      const t = this.add.text(center.x + 30, center.y - 40, "보스 등장 대기 중", { fontFamily: "Noto Sans KR", fontSize: "15px", color: "#e3ccff", stroke: "#000", strokeThickness: 4 }).setResolution(DPR).setOrigin(0.5);
      this.target = this.add.container(0, 0, [rune, t]);
      this.world.add(this.target);
      this.tweens.add({ targets: rune, alpha: 0.35, duration: 900, yoyo: true, repeat: -1 });
      this.bob(this.hero!);
      return;
    }
    const def = WORLD_BOSS_MAP[b.bossId];
    const img = this.sprite(0, 0, `boss_${b.bossId}`).setOrigin(0.5, 0.92);
    const name = this.add.text(0, -170, `${b.name}  Lv.${b.level}`, { fontFamily: "Noto Sans KR", fontStyle: "800", fontSize: "16px", color: "#ffd0d0", stroke: "#000", strokeThickness: 5 }).setResolution(DPR).setOrigin(0.5);
    this.bossHp = this.add.graphics();
    this.target = this.add.container(center.x + 50, center.y + 10, [img, this.bossHp, name]).setDepth(center.y + 10);
    this.world.add(this.target);
    this.drawBossHp();
    this.tweens.add({ targets: img, scaleY: 1.03, scaleX: 0.99, duration: 1400, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    const embers = this.fx.bossAura(this.target.x, this.target.y - 20, def?.color ?? 0xd06bff);
    if (embers) this.actFx.push(embers);
    const per = Math.max(1, Math.round(bossDps({ atk: self.atk, interval: self.interval, crit: 0.1, def: 0, maxHp: 1, power: 0 }, def?.def ?? 0) * self.interval));
    this.loopTimer = this.time.addEvent({
      delay: Math.max(450, self.interval * 1000), loop: true, callback: () => {
        if (!this.hero || !this.target) return;
        const tg = this.target, hero = this.hero;
        this.lunge(hero, 1.3);
        const body = { x: tg.x - 24, y: tg.y - 60 };
        const onHit = () => { if (img.active) this.tweens.add({ targets: img, alpha: 0.7, duration: 60, yoyo: true }); };
        if (!this.strikeNow(self, heroTex, { x: tg.x - 30, y: tg.y }, body, per, onHit)) {
          const crit = Math.random() < 0.15;
          this.fx.hit(self.classId, heroTex, { x: hero.x, y: hero.y }, body, crit, () => {
            sfx.hit(crit);
            this.floatText(tg.x + Phaser.Math.Between(-30, 30), tg.y - 110, crit ? `${Math.round(per * 1.8)}!` : `${per}`, crit ? "#ffd75e" : "#ffffff", crit ? 24 : 18);
            onHit();
          });
        }
        // 가끔 보스의 광역 공격 연출
        if (Math.random() < 0.12) {
          this.attack(img); this.fx.bossSlam({ x: tg.x, y: tg.y }); sfx.slam();
          // 맞는 쪽 반응: 몸(첫 자식)만 밀려났다 돌아옴 — 컨테이너는 lunge가 움직이므로 건드리지 않음
          const hb = hero.list[0];
          if (hb instanceof Phaser.GameObjects.Sprite) {
            hb.setTint(0xff6a6a); this.time.delayedCall(220, () => hb.active && hb.clearTint());
            this.tweens.add({ targets: hb, x: -14, duration: 110, yoyo: true, ease: "Quad.easeOut" });
          }
        }
      },
    });
  }

  private drawBossHp() {
    if (!this.bossHp) return;
    const w = 150;
    this.bossHp.clear().fillStyle(0x000000, 0.7).fillRect(-w / 2 - 2, -152, w + 4, 10).fillStyle(0xc0392b).fillRect(-w / 2, -150, w * this.bossRatio, 6);
  }

  private unit(tex: string, name: string, sub: string, color: string) {
    const img = this.sprite(0, 0, tex).setOrigin(0.5, 0.92);
    const label = this.add.text(0, -img.height * 0.92 - 10, name, { fontFamily: "Noto Sans KR", fontSize: "13px", color, stroke: "#000", strokeThickness: 4 }).setResolution(DPR).setOrigin(0.5);
    const lv = this.add.text(0, -img.height * 0.92 + 4, sub, { fontFamily: "Noto Sans KR", fontSize: "10px", color: "#cfd6ff", stroke: "#000", strokeThickness: 3 }).setResolution(DPR).setOrigin(0.5);
    return this.add.container(0, 0, [img, label, lv]);
  }

  private bob(o: Phaser.GameObjects.Container) {
    const img = o.list[0] as Phaser.GameObjects.Image;
    if (img instanceof Phaser.GameObjects.Sprite && img.anims.isPlaying) return;   // 시트가 숨쉬고 있다
    this.tweens.add({ targets: img, scaleY: 1.04, y: -1, duration: 700 + Math.random() * 300, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
  }

  private lunge(o: Phaser.GameObjects.Container, f: number) {
    this.attack(o.list[0]);
    this.tweens.add({ targets: o, x: o.x + 16 * f, y: o.y - 6 * f, duration: 90, yoyo: true, ease: "Quad.easeOut" });
  }

  /** 강타 스킬 연출: 재사용 대기마다 한 번 (실제 피해는 서버 정산) */
  private hitNo = 0;
  private strikeNow(self: NonNullable<WorldSync["self"]>, heroTex: string, feet: { x: number; y: number }, body: { x: number; y: number }, base: number, onHit: () => void) {
    const s = self.strike;
    if (!s || !this.hero) return false;
    const every = Math.max(1, Math.round(s.cd / Math.max(0.45, self.interval)));
    if (++this.hitNo % every !== 0) return false;
    const y = body.y - 28;
    this.floatText(this.hero.x, this.hero.y - 84, `${s.icon} ${s.name}`, "#ff9e5e", 16, true);
    this.fx.strike(self.classId, heroTex, { x: this.hero.x, y: this.hero.y }, body, feet, () => {
      this.floatText(body.x, y, `${Math.round(base * s.mult)}!!`, "#ff6b3d", 28, true);
      onHit();
    });
    return true;
  }

  /** 맞은 쪽이 살짝 밀려났다 돌아온다 */
  private recoil(o: Phaser.GameObjects.Container) {
    const img = o.list[0] as Phaser.GameObjects.Image;
    if (!img) return;
    this.tweens.add({ targets: img, x: 6, duration: 60, yoyo: true, ease: "Quad.easeOut" });
  }

  /** top: 이펙트·화면 번쩍임 위에 그리고 오래 남김 — 레벨 업, 스킬 이름·피해처럼 꼭 읽혀야 하는 글 */
  private floatText(x: number, y: number, text: string, color: string, size: number, top = false) {
    const t = this.add.text(x + (top ? 0 : Phaser.Math.Between(-10, 10)), y, text, { fontFamily: "Noto Sans KR", fontStyle: "800", fontSize: `${size}px`, color, stroke: "#000", strokeThickness: top ? Math.max(4, Math.round(size / 4)) : 4 }).setResolution(DPR).setOrigin(0.5).setDepth(9600);
    if (!top) this.world.add(t); // world 컨테이너는 (0,0) 고정이라 좌표는 같음; 밖에 두면 vfx 깊이(9100)보다 위
    this.tweens.add({ targets: t, y: y - 34, alpha: 0, delay: top ? 900 : 0, duration: 900, ease: "Cubic.easeOut", onComplete: () => t.destroy() });
  }

  // ───────── 같은 지역의 다른 플레이어 ─────────
  private syncOthers() {
    const want = new Map(this.state.players.filter((p) => p.name !== this.state.self?.name).slice(0, 14).map((p) => [p.id, p]));
    for (const [id, o] of this.others) if (!want.has(id)) { o.destroy(); this.others.delete(id); }
    for (const [id, p] of want) {
      if (this.others.has(id)) continue;
      const u = this.unit(`hero_${p.classId in CLASSES ? p.classId : "warrior"}`, p.name, `Lv.${p.level} · ${p.doing}`, "#bfe6ff");
      this.world.add(u);
      this.others.set(id, u);
      if (this.zoneId === BOSS_ARENA.id) {
        // 보스를 둘러싸고 함께 공격
        // 내 캐릭터가 서는 왼쪽 아래(각도 π 부근)는 비워 두고 정해진 자리에 세운다
        const c = iso(N / 2, N / 2);
        const used = new Set([...this.others.values()].map((o) => o.getData("slot")));
        const slot = ARENA_SLOTS.findIndex((_, k) => !used.has(k));
        u.setData("slot", slot);
        const ang = Math.PI * ARENA_SLOTS[Math.max(0, slot)];
        u.setPosition(c.x + 50 + Math.cos(ang) * 150, c.y + 10 + Math.sin(ang) * 80).setDepth(c.y + Math.sin(ang) * 60).setAlpha(0.92).setScale(0.85);
        this.time.addEvent({ delay: 1200 + Math.random() * 900, loop: true, callback: () => { if (u.active) this.tweens.add({ targets: u, x: u.x + 10, duration: 90, yoyo: true }); } });
      } else {
        const i = Phaser.Math.Between(2, N - 3), j = Phaser.Math.Between(2, N - 3);
        const pos = iso(i, j);
        u.setPosition(pos.x, pos.y + TH / 2).setDepth(pos.y).setAlpha(0.92).setScale(0.9);
        this.wander(u);
      }
    }
    this.world.sort("depth");
  }

  private wander(u: Phaser.GameObjects.Container) {
    const i = Phaser.Math.Between(1, N - 2), j = Phaser.Math.Between(1, N - 2);
    const p = iso(i, j);
    this.tweens.add({
      targets: u, x: p.x, y: p.y + TH / 2, duration: Phaser.Math.Between(2500, 5000), delay: Phaser.Math.Between(500, 3000), ease: "Sine.easeInOut",
      onUpdate: () => u.setDepth(u.y), onComplete: () => { if (u.active) this.wander(u); },
    });
  }

  update(_t: number, dt: number) {
    const w = (N * TW) / 2;
    // 날씨 입자: VFXManager 의 fixedTimeStep · maxDeltaTime 규칙으로 고정 간격 갱신
    this.fx.fixedUpdate(dt, (step) => {
      const k = step * 1000 * 0.06;
      for (const p of this.particles) {
        p.o.x += p.vx * k; p.o.y += p.vy * k;
        if (p.o.y > N * TH + 60) p.o.y = -120;
        if (p.o.y < -130) p.o.y = N * TH + 50;
        if (p.o.x > w) p.o.x = -w;
      }
    });
    // 낮과 밤 (한국 시간)
    const h = (new Date().getUTCHours() + 9) % 24 + new Date().getUTCMinutes() / 60;
    const dark = h >= 20 || h < 5 ? 0.38 : h >= 18 ? (h - 18) / 2 * 0.38 : h < 7 ? (7 - h) / 2 * 0.38 : 0;
    this.night.setFillStyle(0x0a0f2e, this.zoneId === "deep_mine" || this.zoneId === BOSS_ARENA.id ? 0.3 : dark);
  }
}

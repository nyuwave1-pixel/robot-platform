/**
 * 장비 강화 · 길드 · 월드 보스 (실제 PostgreSQL). TEST_DATABASE_URL 이 없으면 건너뛴다.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as game from "../server/game";
import { WORLD_BOSSES, enhanceCost, guildBonus } from "../shared/data";
import { bossDamage } from "../shared/engine";
import { ADMIN, Clock, TEST_DB, makeApp, resetDb } from "./helpers";

const run = TEST_DB ? describe : describe.skip;

run("강화 · 길드 · 월드 보스", () => {
  const clock = new Clock();
  let t: Awaited<ReturnType<typeof makeApp>>;
  const call = (...a: Parameters<typeof t.call>) => t.call(...a);

  beforeAll(async () => { await resetDb(); t = await makeApp(clock); });
  afterAll(async () => { await t.app.close(); await t.db.end(); });
  beforeEach(() => { clock.ms = Date.parse("2026-06-01T03:00:00Z"); });

  let n = 0;
  async function newPlayer(opts: { level?: number; gold?: number; classId?: string } = {}) {
    const g = await call("POST", "/api/auth/guest", { body: {} });
    const name = `모험${++n}${String(Date.now()).slice(-4)}`.slice(0, 12);
    const c = await call("POST", "/api/characters", { token: g.body.token, body: { name, classId: opts.classId ?? "warrior" } });
    expect(c.status).toBe(200);
    const me = await call("GET", "/api/me", { token: g.body.token });
    if (opts.level || opts.gold !== undefined) {
      await t.db.query("update ew.characters set level = coalesce($2, level), gold = coalesce($3, gold) where id = $1", [c.body.id, opts.level ?? null, opts.gold ?? null]);
    }
    return { token: g.body.token as string, charId: c.body.id as string, accountId: me.body.account.id as string, name };
  }
  const giveMat = (charId: string, item: string, qty: number) =>
    t.db.query("insert into ew.character_materials(character_id, item_id, qty) values ($1, $2, $3) on conflict (character_id, item_id) do update set qty = $3", [charId, item, qty]);
  const view = async (p: { token: string; charId: string }) => (await call("GET", `/api/characters/${p.charId}`, { token: p.token })).body.character;

  // ───────────────────────── 강화 ─────────────────────────
  describe("장비 강화", () => {
    it("성공하면 단계 · 능력치 · 전투력이 오르고 비용이 정확히 빠진다", async () => {
      const p = await newPlayer({ gold: 10_000 });
      await giveMat(p.charId, "copper_bar", 5);
      const before = await view(p);
      const weapon = before.items.find((i: { equippedSlot: string }) => i.equippedSlot === "weapon");
      const cost = enhanceCost(1, 0);
      const r = await call("POST", `/api/characters/${p.charId}/enhance`, { token: p.token, body: { itemUid: weapon.uid } });
      expect(r.status).toBe(200);
      expect(r.body.success).toBe(true); // +1 은 100%
      expect(r.body.level).toBe(1);
      const after = r.body.character;
      expect(after.gold).toBe(10_000 - cost.gold);
      expect(after.materials.copper_bar).toBe(5 - cost.bars);
      expect(after.derived.atk).toBeGreaterThan(before.derived.atk);
      expect(after.derived.power).toBeGreaterThan(before.derived.power);
      const logs = await t.db.query("select success, from_level from ew.enhance_logs where character_id = $1", [p.charId]);
      expect(logs.rows).toEqual([{ success: true, from_level: 0 }]);
    });

    it("실패해도 단계가 내려가거나 장비가 사라지지 않고, 다음 성공률이 오른다", async () => {
      const p = await newPlayer({ gold: 100_000 });
      await giveMat(p.charId, "copper_bar", 20);
      const uid = (await view(p)).items[0].uid;
      await t.db.query("update ew.character_items set enhance = 3 where id = $1", [uid]);
      const fail = await game.enhance(t.db, p.accountId, p.charId, uid, clock.now, () => 0.999);
      expect(fail.success).toBe(false);
      expect(fail.level).toBe(3);
      const it1 = fail.character.items.find((i) => i.uid === uid)!;
      expect(it1.enhance).toBe(3);
      expect(it1.enhanceFails).toBe(1);
      const ok = await game.enhance(t.db, p.accountId, p.charId, uid, clock.now, () => 0);
      expect(ok.success).toBe(true);
      expect(ok.rate).toBeCloseTo(0.8 + 0.05); // 기본 80% + 실패 1회 보너스
      expect(ok.character.items.find((i) => i.uid === uid)!.enhanceFails).toBe(0);
    });

    it("재료가 모자라면 아무것도 빠지지 않는다 · +7 부터 거신의 핵 · 최대 +10", async () => {
      const p = await newPlayer({ gold: 1_000_000 });
      const uid = (await view(p)).items[0].uid;
      const r = await call("POST", `/api/characters/${p.charId}/enhance`, { token: p.token, body: { itemUid: uid } });
      expect(r.body.error).toBe("not_enough_materials");
      expect((await view(p)).gold).toBe(1_000_000); // 트랜잭션 전체가 되돌려짐
      await giveMat(p.charId, "copper_bar", 50);
      await t.db.query("update ew.character_items set enhance = 6 where id = $1", [uid]);
      expect((await call("POST", `/api/characters/${p.charId}/enhance`, { token: p.token, body: { itemUid: uid } })).body.error).toBe("not_enough_materials");
      await giveMat(p.charId, "boss_core", 1);
      await game.enhance(t.db, p.accountId, p.charId, uid, clock.now, () => 0);
      expect((await view(p)).materials.boss_core).toBeUndefined();
      await t.db.query("update ew.character_items set enhance = 10 where id = $1", [uid]);
      expect((await call("POST", `/api/characters/${p.charId}/enhance`, { token: p.token, body: { itemUid: uid } })).body.error).toBe("max_enhance");
      // 남의 장비는 강화할 수 없다
      const other = await newPlayer();
      expect((await call("POST", `/api/characters/${other.charId}/enhance`, { token: other.token, body: { itemUid: uid } })).status).toBe(404);
    });
  });

  // ───────────────────────── 길드 ─────────────────────────
  describe("길드", () => {
    it("창설 조건 · 비용 · 이름 중복", async () => {
      const low = await newPlayer({ level: 5, gold: 10_000 });
      expect((await call("POST", `/api/characters/${low.charId}/guild/create`, { token: low.token, body: { name: "새벽기사단" } })).body.error).toBe("level_too_low");
      const poor = await newPlayer({ level: 12, gold: 100 });
      expect((await call("POST", `/api/characters/${poor.charId}/guild/create`, { token: poor.token, body: { name: "새벽기사단" } })).body.error).toBe("not_enough_gold");
      const a = await newPlayer({ level: 12, gold: 6000 });
      const r = await call("POST", `/api/characters/${a.charId}/guild/create`, { token: a.token, body: { name: "새벽기사단" } });
      expect(r.status).toBe(200);
      expect(r.body.guild.myRole).toBe("leader");
      expect((await view(a)).gold).toBe(1000);
      const b = await newPlayer({ level: 12, gold: 6000 });
      expect((await call("POST", `/api/characters/${b.charId}/guild/create`, { token: b.token, body: { name: "새벽기사단" } })).body.error).toBe("guild_name_taken");
      expect((await call("POST", `/api/characters/${a.charId}/guild/create`, { token: a.token, body: { name: "다른길드" } })).body.error).toBe("already_in_guild");
    });

    it("길드원의 방치 사냥에 길드 보너스 · 길드 경험치 · 기부", async () => {
      const a = await newPlayer({ level: 12, gold: 6000 });
      const g = await call("POST", `/api/characters/${a.charId}/guild/create`, { token: a.token, body: { name: "보너스길드" } });
      const b = await newPlayer();
      expect((await call("POST", `/api/characters/${b.charId}/guild/join`, { token: b.token, body: { guildId: g.body.guild.id } })).status).toBe(200);
      await call("POST", `/api/characters/${b.charId}/activity`, { token: b.token, body: { activity: { type: "hunt", zoneId: "aether_plains", monsterId: "slime" } } });
      clock.advance(1800);
      const s = (await call("POST", `/api/characters/${b.charId}/claim`, { token: b.token })).body.summary;
      expect(s.kills).toBeGreaterThan(0);
      expect(s.guildExp).toBe(s.kills);
      expect(s.guildBonusExp).toBe(Math.floor((s.exp - s.guildBonusExp) * guildBonus(1)));
      await t.db.query("update ew.characters set gold = 5000 where id = $1", [b.charId]);
      const d = await call("POST", `/api/characters/${b.charId}/guild/donate`, { token: b.token, body: { gold: 1000 } });
      expect(d.body.guildExp).toBe(100);
      const me = d.body.guild.members.find((m: { id: string }) => m.id === b.charId);
      expect(me.contribution).toBe(s.kills + 100);
      expect(d.body.guild.exp).toBe(s.kills + 100);
      expect((await view(b)).gold).toBe(4000);
    });

    it("권한: 일반 길드원은 추방 불가, 부길드장은 일반만, 길드장 위임 후 탈퇴 · 재가입 대기", async () => {
      const a = await newPlayer({ level: 12, gold: 6000 });
      const gid = (await call("POST", `/api/characters/${a.charId}/guild/create`, { token: a.token, body: { name: "권한길드" } })).body.guild.id;
      const b = await newPlayer();
      const c = await newPlayer();
      for (const p of [b, c]) await call("POST", `/api/characters/${p.charId}/guild/join`, { token: p.token, body: { guildId: gid } });
      expect((await call("POST", `/api/characters/${c.charId}/guild/kick`, { token: c.token, body: { characterId: b.charId } })).status).toBe(403);
      expect((await call("POST", `/api/characters/${b.charId}/guild/role`, { token: b.token, body: { characterId: c.charId, role: "officer" } })).status).toBe(403);
      await call("POST", `/api/characters/${a.charId}/guild/role`, { token: a.token, body: { characterId: b.charId, role: "officer" } });
      expect((await call("POST", `/api/characters/${b.charId}/guild/kick`, { token: b.token, body: { characterId: a.charId } })).status).toBe(403);
      expect((await call("POST", `/api/characters/${b.charId}/guild/kick`, { token: b.token, body: { characterId: c.charId } })).status).toBe(200);
      // 추방된 사람은 1시간 동안 다시 가입 못함
      expect((await call("POST", `/api/characters/${c.charId}/guild/join`, { token: c.token, body: { guildId: gid } })).body.error).toBe("guild_cooldown");
      clock.advance(61 * 60);
      expect((await call("POST", `/api/characters/${c.charId}/guild/join`, { token: c.token, body: { guildId: gid } })).status).toBe(200);
      // 길드원이 남아 있으면 길드장은 바로 못 나감 → 위임
      expect((await call("POST", `/api/characters/${a.charId}/guild/leave`, { token: a.token })).body.error).toBe("leader_must_transfer");
      const tr = await call("POST", `/api/characters/${a.charId}/guild/role`, { token: a.token, body: { characterId: b.charId, role: "leader" } });
      expect(tr.body.guild.members.filter((m: { role: string }) => m.role === "leader").map((m: { id: string }) => m.id)).toEqual([b.charId]);
      expect((await call("POST", `/api/characters/${a.charId}/guild/leave`, { token: a.token })).status).toBe(200);
      // 마지막 한 명이 나가면 해산
      await call("POST", `/api/characters/${b.charId}/guild/kick`, { token: b.token, body: { characterId: c.charId } });
      const last = await call("POST", `/api/characters/${b.charId}/guild/leave`, { token: b.token });
      expect(last.body.dissolved).toBe(true);
      expect((await t.db.query("select 1 from ew.guilds where id = $1", [gid])).rowCount).toBe(0);
    });
  });

  // ───────────────────────── 월드 보스 ─────────────────────────
  describe("월드 보스", () => {
    it("공유 체력 · 등장 이후 시간만 인정 · 처치 보상 1회 · 재등장", async () => {
      await call("PUT", "/api/admin/config/boss_hp_scale", { admin: ADMIN.game, body: { value: 0.05 } });
      const low = await newPlayer({ level: 5 });
      expect((await call("POST", `/api/characters/${low.charId}/activity`, { token: low.token, body: { activity: { type: "boss" } } })).body.error).toBe("level_too_low");

      const a = await newPlayer({ level: 40 });
      const b = await newPlayer({ level: 40 });
      const v0 = await call("GET", `/api/boss?characterId=${a.charId}`, { token: a.token });
      expect(v0.body.boss.bossId).toBe(WORLD_BOSSES[0].id);
      const maxHp = v0.body.boss.maxHp;
      expect(v0.body.boss.hp).toBe(maxHp);

      for (const p of [a, b]) await call("POST", `/api/characters/${p.charId}/activity`, { token: p.token, body: { activity: { type: "boss" } } });
      // b 는 보스 등장 3시간 전부터 기다린 것처럼 만들어도, 등장 이후 시간만 인정된다
      await t.db.query("update ew.characters set last_settled_at = $2 where id = $1", [b.charId, new Date(clock.ms - 3 * 3600_000)]);
      clock.advance(60);
      const ra = (await call("POST", `/api/characters/${a.charId}/claim`, { token: a.token })).body;
      const rb = (await call("POST", `/api/characters/${b.charId}/claim`, { token: b.token })).body;
      const expected = bossDamage(ra.character.derived, WORLD_BOSSES[0].def, 60);
      expect(ra.summary.bossDamage).toBe(expected);
      expect(rb.summary.bossDamage).toBe(bossDamage(rb.character.derived, WORLD_BOSSES[0].def, 60));
      const v1 = (await call("GET", "/api/boss", { token: a.token })).body;
      expect(v1.boss.hp).toBe(maxHp - ra.summary.bossDamage - rb.summary.bossDamage);
      expect(v1.top.length).toBe(2);

      // 처치될 때까지 a 만 계속
      let killed = false;
      for (let i = 0; i < 40 && !killed; i++) {
        clock.advance(600);
        killed = (await call("POST", `/api/characters/${a.charId}/claim`, { token: a.token })).body.summary?.bossKilled ?? false;
      }
      expect(killed).toBe(true);
      const dmgSum = Number((await t.db.query("select sum(damage) s from ew.boss_damage where boss_instance = $1", [v0.body.boss.instance])).rows[0].s);
      expect(dmgSum).toBe(maxHp); // 넘친 피해는 들어가지 않는다
      const rewards = (await t.db.query("select character_id, rank from ew.boss_rewards where boss_instance = $1 order by rank", [v0.body.boss.instance])).rows;
      expect(rewards).toEqual([{ character_id: a.charId, rank: 1 }, { character_id: b.charId, rank: 2 }]);

      // 보스가 없는 동안에는 피해가 쌓이지 않는다
      const v2 = (await call("GET", "/api/boss", { token: a.token })).body;
      expect(v2.boss).toBeNull();
      expect(v2.lastKill.killer).toBe(a.name);
      clock.advance(600);
      expect((await call("POST", `/api/characters/${b.charId}/claim`, { token: b.token })).body.summary).toBeNull();

      // 보상은 한 번만
      const before = await view(a);
      const cl = await call("POST", `/api/characters/${a.charId}/boss/claim`, { token: a.token });
      expect(cl.status).toBe(200);
      expect(cl.body.cores).toBe(4);
      expect(cl.body.gp).toBe(5);
      // 보스 GP 도 하루 GP 상한에 들어간다
      const me = (await call("GET", "/api/me", { token: a.token })).body;
      expect(me.gpToday).toBe(5);
      expect(cl.body.gear.length).toBe(1); // 1위는 장비 확정
      expect(cl.body.character.gold).toBe(before.gold + cl.body.gold);
      expect(cl.body.character.materials.boss_core).toBe(4);
      expect((await call("POST", `/api/characters/${a.charId}/boss/claim`, { token: a.token })).body.error).toBe("no_boss_rewards");

      // 재등장 시간이 지나면 다음 보스
      clock.advance(60 * 60);
      const v3 = (await call("GET", "/api/boss", { token: a.token })).body;
      expect(v3.boss.bossId).toBe(WORLD_BOSSES[1].id);
    });

    it("관리자: 즉시 소환은 game 역할만", async () => {
      expect((await call("POST", "/api/admin/boss/spawn", { admin: ADMIN.sales })).status).toBe(403);
      const r = await call("POST", "/api/admin/boss/spawn", { admin: ADMIN.game });
      expect(r.status).toBe(200);
      const audit = await call("GET", "/api/admin/audit", { admin: ADMIN.super });
      expect(audit.body.logs.some((l: { action: string }) => l.action === "boss.spawn")).toBe(true);
    });
  });
});

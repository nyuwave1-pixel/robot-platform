/**
 * 던전 · 펫 (실제 PostgreSQL). TEST_DATABASE_URL 이 없으면 건너뛴다.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as dungeon from "../server/dungeon";
import * as pets from "../server/pets";
import { DUNGEON_MAP, PETS, PET_LIMIT, PET_MAX_LEVEL, petBonusValue, petExpToNext } from "../shared/data";
import { createRng, runDungeon } from "../shared/engine";
import { Clock, TEST_DB, makeApp, resetDb } from "./helpers";

const run = TEST_DB ? describe : describe.skip;

run("던전 · 펫", () => {
  const clock = new Clock();
  let t: Awaited<ReturnType<typeof makeApp>>;
  const call = (...a: Parameters<typeof t.call>) => t.call(...a);

  beforeAll(async () => { await resetDb(); t = await makeApp(clock); });
  afterAll(async () => { await t.app.close(); await t.db.end(); });
  beforeEach(() => { clock.ms = Date.parse("2026-06-01T03:00:00Z"); });

  let n = 0;
  async function newPlayer(opts: { level?: number; gold?: number } = {}) {
    const g = await call("POST", "/api/auth/guest", { body: {} });
    const name = `던펫${++n}${String(Date.now()).slice(-4)}`.slice(0, 12);
    const c = await call("POST", "/api/characters", { token: g.body.token, body: { name, classId: "warrior" } });
    expect(c.status).toBe(200);
    if (opts.level || opts.gold !== undefined) {
      await t.db.query("update ew.characters set level = coalesce($2, level), gold = coalesce($3, gold) where id = $1", [c.body.id, opts.level ?? null, opts.gold ?? null]);
    }
    const me = await call("GET", "/api/me", { token: g.body.token });
    return { token: g.body.token as string, charId: c.body.id as string, accountId: me.body.account.id as string };
  }
  const giveMat = (charId: string, item: string, qty: number) =>
    t.db.query("insert into ew.character_materials(character_id, item_id, qty) values ($1, $2, $3) on conflict (character_id, item_id) do update set qty = $3", [charId, item, qty]);
  const view = async (p: { token: string; charId: string }) => (await call("GET", `/api/characters/${p.charId}`, { token: p.token })).body.character;

  // ───────────────────────── 던전 ─────────────────────────
  describe("던전", () => {
    it("입장 레벨 · 하루 입장 횟수 · 다음 날 초기화", async () => {
      const low = await newPlayer({ level: 5 });
      expect((await call("POST", `/api/characters/${low.charId}/dungeons/goblin_den/enter`, { token: low.token })).body.error).toBe("level_too_low");
      expect((await call("POST", `/api/characters/${low.charId}/dungeons/nope/enter`, { token: low.token })).body.error).toBe("bad_dungeon");

      const p = await newPlayer({ level: 40 });
      for (let i = 0; i < 3; i++) {
        const r = await call("POST", `/api/characters/${p.charId}/dungeons/goblin_den/enter`, { token: p.token });
        expect(r.status).toBe(200);
        expect(r.body.entriesLeft).toBe(2 - i);
      }
      const over = await call("POST", `/api/characters/${p.charId}/dungeons/goblin_den/enter`, { token: p.token });
      expect(over.status).toBe(409);
      expect(over.body.error).toBe("no_dungeon_entries");
      const info = (await call("GET", `/api/characters/${p.charId}/dungeons`, { token: p.token })).body;
      expect(info).toMatchObject({ entriesPerDay: 3, used: 3, left: 0 });
      expect(info.recent.length).toBe(3);

      // KST 다음 날
      clock.advance(24 * 3600);
      expect((await call("POST", `/api/characters/${p.charId}/dungeons/goblin_den/enter`, { token: p.token })).status).toBe(200);

      // 다른 사람의 캐릭터로는 볼 수 없다
      expect((await call("GET", `/api/characters/${p.charId}/dungeons`, { token: low.token })).status).toBe(404);
    });

    it("완주 보상 · 첫 완주 알 확정 · 서버 시드로 재현 가능", async () => {
      const p = await newPlayer({ level: 40, gold: 0 });
      const before = await view(p);
      const r = await call("POST", `/api/characters/${p.charId}/dungeons/goblin_den/enter`, { token: p.token });
      expect(r.status).toBe(200);
      expect(r.body.cleared).toBe(true);
      expect(r.body.stagesCleared).toBe(5);
      expect(r.body.firstClear).toBe(true);
      expect(r.body.egg).toBe(true);
      expect(r.body.gear).not.toBeNull();
      const after = r.body.character;
      expect(after.gold).toBe(r.body.gold + r.body.soldGold);
      expect(after.materials.pet_egg).toBe(1);
      expect(after.materials.goblin_ear).toBe(r.body.items.goblin_ear);
      expect(after.items.length).toBe(before.items.length + 1);
      const clears = (await t.db.query("select clears from ew.dungeon_clears where character_id = $1", [p.charId])).rows;
      expect(clears).toEqual([{ clears: 1 }]);

      // 기록된 시드 · 능력치로 같은 결과를 다시 계산할 수 있다 (감사)
      const row = (await t.db.query("select seed, stages_cleared, result from ew.dungeon_runs where id = $1", [r.body.runId])).rows[0];
      const again = runDungeon(createRng(`dungeon:${row.seed}`), before.derived, DUNGEON_MAP.goblin_den, { potion_small: 5, potion_large: 0 }, "warrior", true);
      expect(again.stagesCleared).toBe(row.stages_cleared);
      expect(again.gold).toBe(row.result.gold);
      expect(again.exp).toBe(row.result.exp);

      // 두 번째 완주부터는 알이 확정이 아니다 (25%)
      const fixed = (s: string) => () => s;
      const second = await dungeon.enterDungeon(t.db, p.accountId, p.charId, "goblin_den", clock.now, fixed("aaaa"));
      expect(second.firstClear).toBe(false);
      const expectEgg = runDungeon(createRng("dungeon:aaaa"), second.character.derived, DUNGEON_MAP.goblin_den, { potion_small: 5, potion_large: 0 }, "warrior", false).egg;
      expect(second.egg).toBe(expectEgg);
    });

    it("약하면 중간에 끝나고 깬 단계 보상만 받는다 · 물약은 실제로 줄어든다", async () => {
      const p = await newPlayer({ level: 8, gold: 0 });
      await giveMat(p.charId, "potion_small", 3);
      const r = await call("POST", `/api/characters/${p.charId}/dungeons/goblin_den/enter`, { token: p.token });
      expect(r.status).toBe(200);
      expect(r.body.cleared).toBe(false);
      expect(r.body.stagesCleared).toBeLessThan(5);
      expect(r.body.egg).toBe(false);
      expect(r.body.gear).toBeNull();
      const won = r.body.stages.filter((s: { win: boolean }) => s.win);
      expect(r.body.gold).toBe(won.reduce((a: number, s: { gold: number }) => a + s.gold, 0));
      expect(r.body.character.materials.potion_small ?? 0).toBe(3 - r.body.potionsUsed.potion_small);
      expect((await t.db.query("select 1 from ew.dungeon_clears where character_id = $1", [p.charId])).rowCount).toBe(0);
    });

    it("운영 설정으로 입장 횟수 변경", async () => {
      const ADMIN_GAME = "game-key-0123456789abcdef";
      expect((await call("PUT", "/api/admin/config/dungeon_daily_entries", { admin: ADMIN_GAME, body: { value: 1 } })).status).toBe(200);
      const p = await newPlayer({ level: 40 });
      expect((await call("POST", `/api/characters/${p.charId}/dungeons/goblin_den/enter`, { token: p.token })).status).toBe(200);
      expect((await call("POST", `/api/characters/${p.charId}/dungeons/goblin_den/enter`, { token: p.token })).body.error).toBe("no_dungeon_entries");
      await call("PUT", "/api/admin/config/dungeon_daily_entries", { admin: ADMIN_GAME, body: { value: 3 } });
    });
  });

  // ───────────────────────── 펫 ─────────────────────────
  describe("펫", () => {
    it("알 부화 → 첫 펫은 바로 함께하고 능력치가 오른다 · 해제하면 원래대로", async () => {
      const p = await newPlayer({ level: 10 });
      expect((await call("POST", `/api/characters/${p.charId}/pets/hatch`, { token: p.token })).body.error).toBe("not_enough_materials");
      await giveMat(p.charId, "pet_egg", 2);
      const base = (await view(p)).derived;
      const fox = await pets.hatchEgg(t.db, p.accountId, p.charId, clock.now, () => 0); // 첫 번째 = 불꽃 여우 (공격력)
      expect(fox.pet.species).toBe(PETS[0].id);
      const c1 = fox.character;
      expect(c1.materials.pet_egg).toBe(1);
      expect(c1.pets).toHaveLength(1);
      expect(c1.pets[0].active).toBe(true);
      expect(c1.derived.atk).toBe(Math.round(base.atk * (1 + petBonusValue("atk", 1))));
      expect(c1.derived.power).toBeGreaterThan(base.power);
      const stored = (await t.db.query("select power from ew.characters where id = $1", [p.charId])).rows[0].power;
      expect(stored).toBe(c1.derived.power);

      // 두 번째 펫은 함께하지 않는다
      const second = await pets.hatchEgg(t.db, p.accountId, p.charId, clock.now, () => 0.999);
      expect(second.pet.species).toBe(PETS[PETS.length - 1].id);
      expect(second.character.pets.filter((x: { active: boolean }) => x.active)).toHaveLength(1);

      // 해제 → 원래 능력치, 다른 펫으로 교체
      const off = await call("POST", `/api/characters/${p.charId}/pets/${fox.pet.id}/active`, { token: p.token, body: { active: false } });
      expect(off.body.character.derived.atk).toBe(base.atk);
      const sw = await call("POST", `/api/characters/${p.charId}/pets/${second.pet.id}/active`, { token: p.token, body: { active: true } });
      expect(sw.body.character.pets.find((x: { id: string }) => x.id === second.pet.id).active).toBe(true);
      // 다른 사람의 펫은 건드릴 수 없다
      const other = await newPlayer();
      expect((await call("POST", `/api/characters/${other.charId}/pets/${fox.pet.id}/active`, { token: other.token, body: { active: true } })).status).toBe(404);
    });

    it("먹이: 재료 판매가만큼 경험치 · 레벨 업 · 먹일 수 없는 재료 · 최대 레벨", async () => {
      const p = await newPlayer();
      await giveMat(p.charId, "pet_egg", 1);
      const { pet } = await pets.hatchEgg(t.db, p.accountId, p.charId, clock.now, () => 0);
      await giveMat(p.charId, "goblin_ear", 100); // 판매가 6
      await giveMat(p.charId, "boss_core", 1);
      expect((await call("POST", `/api/characters/${p.charId}/pets/${pet.id}/feed`, { token: p.token, body: { materials: { boss_core: 1 } } })).body.error).toBe("not_pet_food");
      expect((await call("POST", `/api/characters/${p.charId}/pets/${pet.id}/feed`, { token: p.token, body: { materials: { goblin_ear: 0 } } })).body.error).toBe("bad_quantity");
      expect((await call("POST", `/api/characters/${p.charId}/pets/${pet.id}/feed`, { token: p.token, body: { materials: { goblin_ear: 101 } } })).body.error).toBe("not_enough_materials");

      const before = (await view(p)).derived.atk;
      const r = await call("POST", `/api/characters/${p.charId}/pets/${pet.id}/feed`, { token: p.token, body: { materials: { goblin_ear: 100 } } });
      expect(r.status).toBe(200);
      expect(r.body.gained).toBe(600);
      let lv = 1, xp = 600;
      while (xp >= petExpToNext(lv)) { xp -= petExpToNext(lv); lv++; }
      expect(r.body.level).toBe(lv);
      const mine = r.body.character.pets[0];
      expect(mine).toMatchObject({ level: lv, exp: xp });
      expect(r.body.character.materials.goblin_ear ?? 0).toBe(0);
      expect(r.body.character.derived.atk).toBeGreaterThanOrEqual(before);

      await t.db.query("update ew.character_pets set level = $2 where id = $1", [pet.id, PET_MAX_LEVEL]);
      await giveMat(p.charId, "goblin_ear", 1);
      expect((await call("POST", `/api/characters/${p.charId}/pets/${pet.id}/feed`, { token: p.token, body: { materials: { goblin_ear: 1 } } })).body.error).toBe("pet_max_level");
    });

    it(`펫은 최대 ${PET_LIMIT}마리`, async () => {
      const p = await newPlayer();
      for (let i = 0; i < PET_LIMIT; i++) await t.db.query("insert into ew.character_pets(character_id, species, source) values ($1, 'ember_fox', 'test')", [p.charId]);
      await giveMat(p.charId, "pet_egg", 1);
      expect((await call("POST", `/api/characters/${p.charId}/pets/hatch`, { token: p.token })).body.error).toBe("pet_limit");
      expect((await view(p)).materials.pet_egg).toBe(1); // 알은 그대로
    });

    it("경험치 펫: 방치 사냥 경험치에 보너스", async () => {
      const p = await newPlayer({ level: 10 });
      await giveMat(p.charId, "pet_egg", 1);
      const jelly = PETS.findIndex((x) => x.bonus === "exp");
      const before = PETS.slice(0, jelly).reduce((s, x) => s + x.weight, 0);
      const total = PETS.reduce((s, x) => s + x.weight, 0);
      const h = await pets.hatchEgg(t.db, p.accountId, p.charId, clock.now, () => (before + 0.5) / total);
      expect(h.pet.species).toBe(PETS[jelly].id);
      await call("POST", `/api/characters/${p.charId}/activity`, { token: p.token, body: { activity: { type: "hunt", zoneId: "aether_plains", monsterId: "slime" } } });
      clock.advance(1800);
      const r = (await call("POST", `/api/characters/${p.charId}/claim`, { token: p.token })).body.summary;
      expect(r.kills).toBeGreaterThan(0);
      const baseExp = r.exp - r.petBonusExp;
      expect(r.petBonusExp).toBe(Math.floor(baseExp * petBonusValue("exp", 1)));
      expect(r.petBonusExp).toBeGreaterThan(0);
      expect(r.petBonusGold).toBe(0);
    });
  });
});

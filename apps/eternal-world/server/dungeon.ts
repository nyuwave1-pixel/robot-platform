/**
 * 던전: 하루 입장 횟수 안에서 즉시 진행. 결과는 서버가 만든 무작위 시드로만 계산하고, 시드와 결과를 dungeon_runs 에 남긴다.
 * 잠금: 캐릭터 행 하나만 (던전은 공유 자원이 없다).
 */
import { randomBytes } from "node:crypto";
import type { Db } from "./db";
import { GameError, tx } from "./db";
import { kstDay } from "./ledger";
import {
  activePetOf, addGold, addMaterial, bagCount, checkLevelAchievements, derivedOf, itemsOf, lockCharacter, materialsOf, refreshPower, useMaterial,
} from "./charcore";
import { Clock, characterView, settleLocked } from "./game";
import { loadSettings } from "./settings";
import { DUNGEON_MAP, INVENTORY_LIMIT } from "../shared/data";
import { applyExp, createRng, gearSellPrice, runDungeon } from "../shared/engine";

const CHAR_ID = /^[0-9a-f-]{36}$/;

/** 던전 화면: 오늘 남은 입장 · 던전별 완주 횟수 · 최근 기록 */
export async function dungeonInfo(db: Db, accountId: string, charId: string, clock: Clock) {
  if (!CHAR_ID.test(charId)) throw new GameError("character_not_found", 404);
  return tx(db, async (c) => {
    const now = clock();
    const own = await c.query("select 1 from characters where id = $1 and account_id = $2", [charId, accountId]);
    if (!own.rowCount) throw new GameError("character_not_found", 404);
    const settings = await loadSettings(c);
    const used = Number((await c.query("select count(*) n from dungeon_runs where character_id = $1 and day = $2", [charId, kstDay(now)])).rows[0].n);
    const clears = (await c.query("select dungeon_id, clears from dungeon_clears where character_id = $1", [charId])).rows;
    const recent = (await c.query(
      "select id, dungeon_id, stages_cleared, cleared, result, created_at from dungeon_runs where character_id = $1 order by id desc limit 10",
      [charId],
    )).rows;
    return {
      entriesPerDay: settings.dungeon_daily_entries, used, left: Math.max(0, settings.dungeon_daily_entries - used),
      clears: Object.fromEntries(clears.map((r) => [r.dungeon_id, r.clears])),
      recent: recent.map((r) => ({ id: Number(r.id), dungeonId: r.dungeon_id, stagesCleared: r.stages_cleared, cleared: r.cleared, exp: r.result.exp, gold: r.result.gold, at: r.created_at })),
    };
  });
}

/** 던전 입장 1회 (seed 는 테스트에서만 바꿔 끼운다) */
export async function enterDungeon(db: Db, accountId: string, charId: string, dungeonId: unknown, clock: Clock, seed: () => string = () => randomBytes(12).toString("hex")) {
  const d = typeof dungeonId === "string" ? DUNGEON_MAP[dungeonId] : undefined;
  if (!d) throw new GameError("bad_dungeon");
  return tx(db, async (c) => {
    const now = clock();
    const settings = await loadSettings(c);
    const ch = await lockCharacter(c, accountId, charId);
    // 지금까지의 방치 활동을 먼저 정산 (물약 · 레벨이 그 뒤 상태로 던전에 들어간다)
    await settleLocked(c, ch, now, settings);
    if (ch.level < d.reqLevel) throw new GameError("level_too_low");
    const day = kstDay(now);
    const used = Number((await c.query("select count(*) n from dungeon_runs where character_id = $1 and day = $2", [ch.id, day])).rows[0].n);
    if (used >= settings.dungeon_daily_entries) throw new GameError("no_dungeon_entries", 409);
    const firstClear = !(await c.query("select 1 from dungeon_clears where character_id = $1 and dungeon_id = $2", [ch.id, d.id])).rowCount;

    const items = await itemsOf(c, ch.id);
    const mats = await materialsOf(c, ch.id);
    const p = derivedOf(ch, items, await activePetOf(c, ch.id));
    const s = seed();
    const run = runDungeon(createRng(`dungeon:${s}`), p, d, { potion_small: mats.potion_small ?? 0, potion_large: mats.potion_large ?? 0 }, ch.class_id, firstClear);

    // 보상 반영
    if (run.potionsUsed.potion_small) await useMaterial(c, ch.id, "potion_small", run.potionsUsed.potion_small);
    if (run.potionsUsed.potion_large) await useMaterial(c, ch.id, "potion_large", run.potionsUsed.potion_large);
    for (const [item, qty] of Object.entries(run.items)) await addMaterial(c, ch.id, item, qty);
    let gear: { uid: string; itemId: string; rarity: string } | null = null;
    let sold = 0;
    if (run.gear) {
      if ((await bagCount(c, ch.id)) < INVENTORY_LIMIT) {
        const ins = await c.query("insert into character_items(character_id, item_id, rarity, stats, source) values ($1, $2, $3, $4, 'dungeon') returning id", [ch.id, run.gear.itemId, run.gear.rarity, run.gear.stats]);
        gear = { uid: ins.rows[0].id, itemId: run.gear.itemId, rarity: run.gear.rarity };
      } else sold = gearSellPrice(run.gear.itemId, run.gear.rarity);
    }
    const lv = applyExp(ch.level, Number(ch.exp), run.exp);
    await c.query("update characters set level = $2, exp = $3, updated_at = now() where id = $1", [ch.id, lv.level, lv.exp]);
    ch.level = lv.level;
    await addGold(c, ch, run.gold + sold, "dungeon", { dungeon: d.id, stages: run.stagesCleared });
    if (run.cleared) {
      await c.query(
        `insert into dungeon_clears(character_id, dungeon_id, first_cleared_at) values ($1, $2, $3)
         on conflict (character_id, dungeon_id) do update set clears = dungeon_clears.clears + 1`,
        [ch.id, d.id, now],
      );
    }
    const result = { ...run, gear, soldGold: sold, firstClear: run.cleared && firstClear, levelsGained: lv.levelsGained };
    const ins = await c.query(
      "insert into dungeon_runs(character_id, dungeon_id, day, seed, power, stages_cleared, cleared, result, created_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id",
      [ch.id, d.id, day, s, p.power, run.stagesCleared, run.cleared, result, now],
    );
    const achievements = lv.levelsGained ? await checkLevelAchievements(c, ch, now, settings) : [];
    if (lv.levelsGained || gear) await refreshPower(c, ch.id);
    return {
      runId: Number(ins.rows[0].id), dungeonId: d.id, ...result, achievements, entriesLeft: Math.max(0, settings.dungeon_daily_entries - used - 1),
      character: await characterView(c, accountId, charId, now, settings),
    };
  });
}

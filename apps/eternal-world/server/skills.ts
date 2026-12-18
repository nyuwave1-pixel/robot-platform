/**
 * 전투 스킬: 레벨 업으로 받은 스킬 포인트로 배우고, 골드로 초기화한다.
 * 스킬은 전투 결과(정산)를 바꾸므로, 바꾸기 전까지의 시간을 먼저 예전 능력치로 정산한다.
 */
import type { Db } from "./db";
import { GameError, tx } from "./db";
import { addGold, lockCharacter, refreshPower } from "./charcore";
import { Clock, characterView, settleLocked } from "./game";
import { loadSettings } from "./settings";
import { COMBAT_SKILL_MAP, combatSkillResetCost } from "../shared/data";
import { canLearnSkill } from "../shared/engine";

/** 스킬 1레벨 올리기 */
export async function learnSkill(db: Db, accountId: string, charId: string, skillId: unknown, clock: Clock) {
  return tx(db, async (c) => {
    const now = clock();
    const settings = await loadSettings(c);
    const ch = await lockCharacter(c, accountId, charId);
    await settleLocked(c, ch, now, settings);
    // 정산으로 레벨이 올랐을 수 있으니 다시 읽는다
    const cur = (await c.query("select level, class_id, combat_skills from characters where id = $1", [ch.id])).rows[0];
    const levels: Record<string, number> = { ...(cur.combat_skills ?? {}) };
    const err = canLearnSkill(cur.class_id, cur.level, levels, skillId);
    if (err) throw new GameError(err, err === "bad_skill" ? 400 : 409);
    const id = skillId as string;
    levels[id] = (levels[id] ?? 0) + 1;
    await c.query("update characters set combat_skills = $2, updated_at = now() where id = $1", [ch.id, levels]);
    await c.query("insert into game_transactions(character_id, kind, gold_delta, detail) values ($1, 'skill_learn', 0, $2)", [ch.id, { skill: id, level: levels[id] }]);
    await refreshPower(c, ch.id);
    return { skill: id, level: levels[id], name: COMBAT_SKILL_MAP[id].name, character: await characterView(c, accountId, charId, now, settings) };
  });
}

/** 전부 초기화 (포인트 반환, 골드 = 레벨 × 100) */
export async function resetSkills(db: Db, accountId: string, charId: string, clock: Clock) {
  return tx(db, async (c) => {
    const now = clock();
    const settings = await loadSettings(c);
    const ch = await lockCharacter(c, accountId, charId);
    const used = Object.values(ch.combat_skills ?? {}).reduce((a, b) => a + Number(b), 0);
    if (used <= 0) throw new GameError("no_skills", 409);
    await settleLocked(c, ch, now, settings);
    const fresh = await lockCharacter(c, accountId, charId);
    const cost = combatSkillResetCost(fresh.level);
    await addGold(c, fresh, -cost, "skill_reset", { skills: fresh.combat_skills });
    await c.query("update characters set combat_skills = '{}'::jsonb, updated_at = now() where id = $1", [ch.id]);
    await refreshPower(c, ch.id);
    return { cost, character: await characterView(c, accountId, charId, now, settings) };
  });
}

/**
 * 펫: 던전에서 얻은 알을 부화 · 함께하기 · 재료 먹이기.
 * 알은 게임 플레이(던전)로만 얻는다 — 현금 · GP 로 알이나 펫을 사는 기능은 없다 (확률형 상품 아님).
 */
import { randomInt } from "node:crypto";
import type { Db } from "./db";
import { GameError, tx } from "./db";
import { lockCharacter, refreshPower, useMaterial } from "./charcore";
import { Clock, characterView, settleLocked } from "./game";
import { loadSettings } from "./settings";
import { ITEMS, PETS, PET_LIMIT, PET_MAP, PET_MAX_LEVEL, petExpToNext, petFoodValue } from "../shared/data";

const UUID = /^[0-9a-f-]{36}$/;

/** 알 부화 (roll: 0 이상 1 미만, 테스트에서만 바꿔 끼움) */
export async function hatchEgg(db: Db, accountId: string, charId: string, clock: Clock, roll: () => number = () => randomInt(1_000_000) / 1_000_000) {
  return tx(db, async (c) => {
    const now = clock();
    const settings = await loadSettings(c);
    const ch = await lockCharacter(c, accountId, charId);
    const n = Number((await c.query("select count(*) n from character_pets where character_id = $1", [ch.id])).rows[0].n);
    if (n >= PET_LIMIT) throw new GameError("pet_limit", 409);
    await useMaterial(c, ch.id, "pet_egg", 1);
    const total = PETS.reduce((s, p) => s + p.weight, 0);
    let x = roll() * total;
    const species = PETS.find((p) => (x -= p.weight) < 0) ?? PETS[PETS.length - 1];
    const hasActive = (await c.query("select 1 from character_pets where character_id = $1 and active", [ch.id])).rowCount;
    // 첫 펫은 바로 함께한다 (능력치가 바뀌므로 그 전까지를 먼저 정산)
    if (!hasActive) await settleLocked(c, ch, now, settings);
    const ins = await c.query(
      "insert into character_pets(character_id, species, active, source, created_at) values ($1, $2, $3, 'egg', $4) returning id",
      [ch.id, species.id, !hasActive, now],
    );
    await c.query("insert into game_transactions(character_id, kind, gold_delta, detail) values ($1, 'pet_hatch', 0, $2)", [ch.id, { pet: ins.rows[0].id, species: species.id }]);
    if (!hasActive) await refreshPower(c, ch.id);
    return { pet: { id: ins.rows[0].id as string, species: species.id }, character: await characterView(c, accountId, charId, now, settings) };
  });
}

/** 함께할 펫 바꾸기 (active=false 면 아무도 데려가지 않음) */
export async function setActivePet(db: Db, accountId: string, charId: string, petId: unknown, active: unknown, clock: Clock) {
  if (typeof petId !== "string" || !UUID.test(petId)) throw new GameError("pet_not_found", 404);
  if (typeof active !== "boolean") throw new GameError("bad_request");
  return tx(db, async (c) => {
    const now = clock();
    const settings = await loadSettings(c);
    const ch = await lockCharacter(c, accountId, charId);
    const pet = (await c.query("select * from character_pets where id = $1 and character_id = $2 for update", [petId, ch.id])).rows[0];
    if (!pet) throw new GameError("pet_not_found", 404);
    await settleLocked(c, ch, now, settings); // 바뀌기 전 능력치로 지금까지 정산
    await c.query("update character_pets set active = false where character_id = $1 and active", [ch.id]);
    if (active) await c.query("update character_pets set active = true where id = $1", [pet.id]);
    await refreshPower(c, ch.id);
    return { character: await characterView(c, accountId, charId, now, settings) };
  });
}

/** 재료 먹이기: { 재료 id: 개수 }. 재료 판매가 1 = 펫 경험치 1 */
export async function feedPet(db: Db, accountId: string, charId: string, petId: unknown, materials: unknown, clock: Clock) {
  if (typeof petId !== "string" || !UUID.test(petId)) throw new GameError("pet_not_found", 404);
  if (!materials || typeof materials !== "object" || Array.isArray(materials)) throw new GameError("bad_request");
  const list = Object.entries(materials as Record<string, unknown>);
  if (!list.length || list.length > 40) throw new GameError("bad_request");
  for (const [id, qty] of list) {
    if (!ITEMS[id] || !petFoodValue(id)) throw new GameError("not_pet_food");
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 1 || qty > 100_000) throw new GameError("bad_quantity");
  }
  return tx(db, async (c) => {
    const now = clock();
    const settings = await loadSettings(c);
    const ch = await lockCharacter(c, accountId, charId);
    const pet = (await c.query("select * from character_pets where id = $1 and character_id = $2 for update", [petId, ch.id])).rows[0];
    if (!pet) throw new GameError("pet_not_found", 404);
    if (pet.level >= PET_MAX_LEVEL) throw new GameError("pet_max_level", 409);
    if (pet.active) await settleLocked(c, ch, now, settings); // 보너스가 오르기 전까지 정산
    let gain = 0;
    for (const [id, qty] of list as [string, number][]) {
      await useMaterial(c, ch.id, id, qty);
      gain += petFoodValue(id) * qty;
    }
    let level = pet.level as number;
    let exp = Number(pet.exp) + gain;
    while (level < PET_MAX_LEVEL && exp >= petExpToNext(level)) {
      exp -= petExpToNext(level);
      level++;
    }
    if (level >= PET_MAX_LEVEL) exp = 0; // 최대 레벨에서 남은 경험치는 버린다
    await c.query("update character_pets set level = $2, exp = $3 where id = $1", [pet.id, level, exp]);
    await c.query("insert into game_transactions(character_id, kind, gold_delta, detail) values ($1, 'pet_feed', 0, $2)", [ch.id, { pet: pet.id, materials, exp: gain, from: pet.level, to: level }]);
    if (pet.active && level !== pet.level) await refreshPower(c, ch.id);
    return { gained: gain, level, levelsGained: level - pet.level, species: PET_MAP[pet.species]?.id, character: await characterView(c, accountId, charId, now, settings) };
  });
}

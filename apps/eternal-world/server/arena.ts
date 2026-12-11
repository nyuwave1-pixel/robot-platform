/**
 * 아레나 (비동기 PvP): 상대 캐릭터의 현재 능력치 · 스킬 · 펫으로 서버가 대결을 계산한다.
 * - 상대는 접속해 있지 않아도 된다 (방어는 자동).
 * - 보상은 골드뿐 (GP · SP 없음). 하루 도전 횟수 · 같은 상대 도전 횟수 제한.
 * - 잠금: 도전자 캐릭터 행 → 두 레이팅 행 (character_id 순). 방어자 캐릭터 행은 잠그지 않고 읽기만 한다.
 * - 시드를 arena_battles 에 남겨 결과를 재현할 수 있다.
 */
import { randomBytes } from "node:crypto";
import type { Db, Tx } from "./db";
import { GameError, tx } from "./db";
import { kstDay } from "./ledger";
import { CharRow, activePetOf, addGold, derivedOf, itemsOf, lockCharacter } from "./charcore";
import { Clock, characterView } from "./game";
import { loadSettings } from "./settings";
import { ARENA_MIN_LEVEL, ARENA_SAME_TARGET_PER_DAY, ARENA_START_RATING, arenaDelta, arenaGold, arenaTier } from "../shared/data";
import { createRng, duel } from "../shared/engine";

const UUID = /^[0-9a-f-]{36}$/;

async function ratingOf(c: Tx, charId: string) {
  const r = (await c.query("select rating, wins, losses from arena_ratings where character_id = $1", [charId])).rows[0];
  return { rating: r?.rating ?? ARENA_START_RATING, wins: r?.wins ?? 0, losses: r?.losses ?? 0 };
}

async function usedToday(c: Tx, charId: string, now: Date) {
  return Number((await c.query("select count(*) n from arena_battles where attacker_id = $1 and day = $2", [charId, kstDay(now)])).rows[0].n);
}

/**
 * 도전할 만한 상대 3명: 레이팅과 전투력이 가까운 순 + 약간의 무작위
 * (내 계정 캐릭터 · 정지 계정 · 레벨 미달 제외). 전투력 차이 10% ≈ 레이팅 30점으로 본다.
 */
async function opponentsFor(c: Tx, ch: CharRow, rating: number) {
  const r = await c.query(
    `select ch.id, ch.name, ch.class_id, ch.level, ch.power, coalesce(r.rating, $3) rating
       from characters ch join accounts a on a.id = ch.account_id
       left join arena_ratings r on r.character_id = ch.id
      where ch.account_id <> $1 and a.status = 'active' and ch.level >= $2
      order by abs(coalesce(r.rating, $3) - $4) + abs(ch.power - $5)::float / greatest($5, 1) * 300 + random() * 100, ch.id
      limit 3`,
    [ch.account_id, ARENA_MIN_LEVEL, ARENA_START_RATING, rating, ch.power],
  );
  return r.rows.map((o) => ({ id: o.id as string, name: o.name as string, classId: o.class_id as string, level: o.level as number, power: o.power as number, rating: o.rating as number, tier: arenaTier(o.rating) }));
}

async function recentOf(c: Tx, charId: string) {
  const r = await c.query(
    `select b.id, b.attacker_id, b.defender_id, b.attacker_won, b.rating_delta, b.gold, b.created_at, a.name an, d.name dn
       from arena_battles b join characters a on a.id = b.attacker_id join characters d on d.id = b.defender_id
      where b.attacker_id = $1 or b.defender_id = $1 order by b.id desc limit 10`,
    [charId],
  );
  return r.rows.map((b) => {
    const attack = b.attacker_id === charId;
    return {
      id: Number(b.id), attack, opponent: attack ? b.dn : b.an, win: attack ? b.attacker_won : !b.attacker_won,
      delta: attack ? b.rating_delta : -b.rating_delta, gold: attack ? b.gold : 0, at: b.created_at,
    };
  });
}

/** 아레나 화면 */
export async function arenaInfo(db: Db, accountId: string, charId: string, clock: Clock) {
  return tx(db, async (c) => {
    const now = clock();
    const settings = await loadSettings(c);
    const ch = await lockCharacter(c, accountId, charId);
    const me = await ratingOf(c, ch.id);
    const used = await usedToday(c, ch.id, now);
    return {
      minLevel: ARENA_MIN_LEVEL, ...me, tier: arenaTier(me.rating), entriesPerDay: settings.arena_daily_entries, used,
      left: Math.max(0, settings.arena_daily_entries - used),
      opponents: ch.level >= ARENA_MIN_LEVEL ? await opponentsFor(c, ch, me.rating) : [],
      recent: await recentOf(c, ch.id),
    };
  });
}

/** 도전 1회 */
export async function challenge(db: Db, accountId: string, charId: string, targetId: unknown, clock: Clock, seed: () => string = () => randomBytes(12).toString("hex")) {
  if (typeof targetId !== "string" || !UUID.test(targetId)) throw new GameError("arena_bad_target", 404);
  return tx(db, async (c) => {
    const now = clock();
    const settings = await loadSettings(c);
    const ch = await lockCharacter(c, accountId, charId);
    if (ch.level < ARENA_MIN_LEVEL) throw new GameError("level_too_low", 409);
    const target: (CharRow & { status: string }) | undefined = (await c.query(
      "select ch.*, a.status from characters ch join accounts a on a.id = ch.account_id where ch.id = $1", [targetId],
    )).rows[0];
    if (!target || target.status !== "active" || target.level < ARENA_MIN_LEVEL) throw new GameError("arena_bad_target", 404);
    if (target.account_id === accountId) throw new GameError("arena_self", 409);
    const used = await usedToday(c, ch.id, now);
    if (used >= settings.arena_daily_entries) throw new GameError("no_arena_entries", 409);
    const same = Number((await c.query("select count(*) n from arena_battles where attacker_id = $1 and defender_id = $2 and day = $3", [ch.id, target.id, kstDay(now)])).rows[0].n);
    if (same >= ARENA_SAME_TARGET_PER_DAY) throw new GameError("arena_same_target", 409);

    // 레이팅 행: 없으면 만들고, character_id 순서로 잠근다
    const ids = [ch.id, target.id].sort();
    for (const id of ids) await c.query("insert into arena_ratings(character_id) values ($1) on conflict do nothing", [id]);
    const rows = (await c.query("select character_id, rating from arena_ratings where character_id = any($1::uuid[]) order by character_id for update", [ids])).rows;
    const ra = rows.find((r) => r.character_id === ch.id)!.rating as number;
    const rb = rows.find((r) => r.character_id === target.id)!.rating as number;

    const A = derivedOf(ch, await itemsOf(c, ch.id), await activePetOf(c, ch.id));
    const B = derivedOf(target, await itemsOf(c, target.id), await activePetOf(c, target.id));
    const s = seed();
    const d = duel(createRng(`arena:${s}`), A, B, [ch.class_id, target.class_id]);
    const win = d.winner === 0;
    const delta = arenaDelta(ra, rb, win);
    const na = Math.max(0, ra + delta);
    const nb = Math.max(0, rb - delta);
    await c.query("update arena_ratings set rating = $2, wins = wins + $3, losses = losses + $4, updated_at = now() where character_id = $1", [ch.id, na, win ? 1 : 0, win ? 0 : 1]);
    await c.query("update arena_ratings set rating = $2, wins = wins + $3, losses = losses + $4, updated_at = now() where character_id = $1", [target.id, nb, win ? 0 : 1, win ? 1 : 0]);
    const gold = arenaGold(ch.level, win);
    await addGold(c, ch, gold, "arena", { opponent: target.id, win });
    const ins = await c.query(
      `insert into arena_battles(attacker_id, defender_id, day, seed, attacker_power, defender_power, attacker_won, rating_delta, attacker_rating, defender_rating, gold, result, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id`,
      [ch.id, target.id, kstDay(now), s, A.power, B.power, win, delta, na, nb, gold, d, now],
    );
    return {
      battleId: Number(ins.rows[0].id), win, delta, rating: na, tier: arenaTier(na), gold, duel: d,
      me: { name: ch.name, classId: ch.class_id, level: ch.level, power: A.power, maxHp: A.maxHp },
      opponent: { id: target.id, name: target.name, classId: target.class_id, level: target.level, power: B.power, maxHp: B.maxHp, rating: nb },
      entriesLeft: Math.max(0, settings.arena_daily_entries - used - 1),
      character: await characterView(c, accountId, charId, now, settings),
    };
  });
}

/** 레이팅 순위 (한 번이라도 대결한 캐릭터) */
export async function arenaRanking(db: Db) {
  const r = await db.query(
    `select ch.id, ch.name, ch.class_id, ch.level, r.rating, r.wins, r.losses
       from arena_ratings r join characters ch on ch.id = r.character_id join accounts a on a.id = ch.account_id
      where r.wins + r.losses > 0 and a.status = 'active' order by r.rating desc, r.wins desc, ch.name limit 20`,
  );
  return { ranking: r.rows.map((x) => ({ id: x.id, name: x.name, classId: x.class_id, level: x.level, rating: x.rating, wins: x.wins, losses: x.losses, tier: arenaTier(x.rating) })) };
}

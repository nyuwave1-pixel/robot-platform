/**
 * 길드: 캐릭터 단위로 하나만 가입. 길드 레벨에 따라 길드원의 방치 사냥 · 채집 경험치 · 골드 보너스.
 * 잠금 순서: 캐릭터 → 길드. (길드를 잡은 채로 캐릭터를 잠그지 않는다)
 */
import type { Db, Tx } from "./db";
import { GameError, tx } from "./db";
import { addGold, lockCharacter } from "./charcore";
import { cleanName } from "./auth";
import {
  GUILD_CREATE_GOLD, GUILD_GOLD_PER_EXP, GUILD_MAX_LEVEL, GUILD_MIN_LEVEL, GUILD_REJOIN_COOLDOWN_MIN, guildBonus, guildExpToNext, guildMemberLimit,
} from "../shared/data";
import type { Clock } from "./game";

export type GuildRole = "leader" | "officer" | "member";
interface Membership { guild_id: string; role: GuildRole; level: number; exp: string; name: string }

const UUID = /^[0-9a-f-]{36}$/;

/** 내 길드 (길드 행을 잠근다) */
export async function lockMyGuild(c: Tx, charId: string): Promise<Membership | null> {
  const r = await c.query(
    `select m.guild_id, m.role, g.level, g.exp, g.name from guild_members m join guilds g on g.id = m.guild_id
     where m.character_id = $1 for update of g`,
    [charId],
  );
  return r.rows[0] ?? null;
}

/** 길드 경험치 (레벨업 포함) + 내 기여도. 길드 행이 잠겨 있어야 한다 */
export async function addGuildExp(c: Tx, m: Membership, charId: string, amount: number) {
  const n = Math.floor(amount);
  if (n <= 0) return 0;
  let level = m.level;
  let exp = Number(m.exp) + n;
  while (level < GUILD_MAX_LEVEL && exp >= guildExpToNext(level)) {
    exp -= guildExpToNext(level);
    level++;
  }
  if (level >= GUILD_MAX_LEVEL) exp = Math.min(exp, guildExpToNext(GUILD_MAX_LEVEL));
  await c.query("update guilds set level = $2, exp = $3 where id = $1", [m.guild_id, level, exp]);
  await c.query("update guild_members set contribution = contribution + $2 where character_id = $1", [charId, n]);
  m.level = level;
  m.exp = String(exp);
  return n;
}

export async function guildView(c: Tx, charId: string, now: Date) {
  const left = (await c.query("select guild_left_at from characters where id = $1", [charId])).rows[0]?.guild_left_at as Date | null;
  const cooldownUntil = left ? new Date(left.getTime() + GUILD_REJOIN_COOLDOWN_MIN * 60_000) : null;
  const m = (await c.query("select guild_id, role from guild_members where character_id = $1", [charId])).rows[0];
  if (!m) return { guild: null, cooldownUntil: cooldownUntil && cooldownUntil > now ? cooldownUntil.toISOString() : null };
  const g = (await c.query("select * from guilds where id = $1", [m.guild_id])).rows[0];
  const members = (await c.query(
    `select ch.id, ch.name, ch.class_id, ch.level, ch.power, ch.activity, m.role, m.contribution, m.joined_at
     from guild_members m join characters ch on ch.id = m.character_id where m.guild_id = $1
     order by case m.role when 'leader' then 0 when 'officer' then 1 else 2 end, m.contribution desc, m.joined_at`,
    [m.guild_id],
  )).rows;
  return {
    guild: {
      id: g.id as string, name: g.name as string, notice: g.notice as string, level: g.level as number, exp: Number(g.exp), expToNext: guildExpToNext(g.level),
      bonus: guildBonus(g.level), memberLimit: guildMemberLimit(g.level), myRole: m.role as GuildRole, createdAt: (g.created_at as Date).toISOString(),
      members: members.map((x) => ({
        id: x.id as string, name: x.name as string, classId: x.class_id as string, level: x.level as number, power: x.power as number,
        role: x.role as GuildRole, contribution: Number(x.contribution), activity: x.activity?.type ?? null,
      })),
    },
    cooldownUntil: null,
  };
}

export async function listGuilds(db: Db, q: unknown) {
  const term = typeof q === "string" ? q.trim().slice(0, 20) : "";
  const r = await db.query(
    `select g.id, g.name, g.level, g.notice, ch.name leader, (select count(*) from guild_members m where m.guild_id = g.id) members
     from guilds g join characters ch on ch.id = g.leader_id
     where ($1 = '' or g.name ilike '%' || $1 || '%') order by g.level desc, g.exp desc, g.created_at limit 30`,
    [term.replace(/[%_\\]/g, "")],
  );
  return {
    guilds: r.rows.map((g) => ({
      id: g.id as string, name: g.name as string, level: g.level as number, leader: g.leader as string, notice: (g.notice as string).slice(0, 60),
      members: Number(g.members), memberLimit: guildMemberLimit(g.level),
    })),
  };
}

function checkCooldown(left: Date | null, now: Date) {
  if (left && now.getTime() - left.getTime() < GUILD_REJOIN_COOLDOWN_MIN * 60_000) throw new GameError("guild_cooldown", 409);
}

async function notInGuild(c: Tx, charId: string) {
  if ((await c.query("select 1 from guild_members where character_id = $1", [charId])).rowCount) throw new GameError("already_in_guild", 409);
}

/** 길드 요청 공통: 캐릭터 잠금 → 처리 → 최신 길드 화면 */
function guildTx<T extends object>(db: Db, accountId: string, charId: string, clock: Clock, fn: (c: Tx, ch: Awaited<ReturnType<typeof lockCharacter>>, now: Date) => Promise<T>) {
  return tx(db, async (c) => {
    const now = clock();
    const ch = await lockCharacter(c, accountId, charId);
    const extra = await fn(c, ch, now);
    return { ...extra, ...(await guildView(c, ch.id, now)) };
  });
}

export function createGuild(db: Db, accountId: string, charId: string, nameRaw: unknown, clock: Clock) {
  const name = cleanName(nameRaw, 12);
  if (!name || name.length < 2) throw new GameError("bad_guild_name");
  return guildTx(db, accountId, charId, clock, async (c, ch, now) => {
    if (ch.level < GUILD_MIN_LEVEL) throw new GameError("level_too_low");
    checkCooldown(ch.guild_left_at, now);
    await notInGuild(c, ch.id);
    if ((await c.query("select 1 from guilds where lower(name) = lower($1)", [name])).rowCount) throw new GameError("guild_name_taken", 409);
    await addGold(c, ch, -GUILD_CREATE_GOLD, "guild_create", { name });
    const g = await c.query("insert into guilds(name, leader_id, created_at) values ($1, $2, $3) returning id", [name, ch.id, now]);
    await c.query("insert into guild_members(character_id, guild_id, role, joined_at) values ($1, $2, 'leader', $3)", [ch.id, g.rows[0].id, now]);
    return {};
  });
}

export function joinGuild(db: Db, accountId: string, charId: string, guildId: unknown, clock: Clock) {
  if (typeof guildId !== "string" || !UUID.test(guildId)) throw new GameError("guild_not_found", 404);
  return guildTx(db, accountId, charId, clock, async (c, ch, now) => {
    checkCooldown(ch.guild_left_at, now);
    await notInGuild(c, ch.id);
    const g = (await c.query("select id, level from guilds where id = $1 for update", [guildId])).rows[0];
    if (!g) throw new GameError("guild_not_found", 404);
    const n = Number((await c.query("select count(*) n from guild_members where guild_id = $1", [g.id])).rows[0].n);
    if (n >= guildMemberLimit(g.level)) throw new GameError("guild_full", 409);
    await c.query("insert into guild_members(character_id, guild_id, role, joined_at) values ($1, $2, 'member', $3)", [ch.id, g.id, now]);
    return {};
  });
}

export function leaveGuild(db: Db, accountId: string, charId: string, clock: Clock) {
  return guildTx(db, accountId, charId, clock, async (c, ch, now) => {
    const m = await lockMyGuild(c, ch.id);
    if (!m) throw new GameError("not_in_guild", 409);
    const n = Number((await c.query("select count(*) n from guild_members where guild_id = $1", [m.guild_id])).rows[0].n);
    if (m.role === "leader" && n > 1) throw new GameError("leader_must_transfer", 409);
    await c.query("delete from guild_members where character_id = $1", [ch.id]);
    if (n === 1) await c.query("delete from guilds where id = $1", [m.guild_id]); // 마지막 길드원이 나가면 해산
    await c.query("update characters set guild_left_at = $2 where id = $1", [ch.id, now]);
    return { dissolved: n === 1 };
  });
}

/** 길드장 · 부길드장만. 부길드장은 일반 길드원만 내보낼 수 있다 */
export function kickMember(db: Db, accountId: string, charId: string, targetId: unknown, clock: Clock) {
  if (typeof targetId !== "string" || !UUID.test(targetId)) throw new GameError("member_not_found", 404);
  return guildTx(db, accountId, charId, clock, async (c, ch, now) => {
    const m = await lockMyGuild(c, ch.id);
    if (!m) throw new GameError("not_in_guild", 409);
    if (targetId === ch.id) throw new GameError("cannot_kick_self");
    const t = (await c.query("select role from guild_members where character_id = $1 and guild_id = $2", [targetId, m.guild_id])).rows[0];
    if (!t) throw new GameError("member_not_found", 404);
    const allowed = m.role === "leader" || (m.role === "officer" && t.role === "member");
    if (!allowed) throw new GameError("guild_forbidden", 403);
    await c.query("delete from guild_members where character_id = $1", [targetId]);
    await c.query("update characters set guild_left_at = $2 where id = $1", [targetId, now]);
    return {};
  });
}

/** 길드장만: 부길드장 임명 · 해제, 길드장 위임 (role = "leader") */
export function setRole(db: Db, accountId: string, charId: string, targetId: unknown, roleRaw: unknown, clock: Clock) {
  if (typeof targetId !== "string" || !UUID.test(targetId)) throw new GameError("member_not_found", 404);
  if (roleRaw !== "leader" && roleRaw !== "officer" && roleRaw !== "member") throw new GameError("bad_role");
  const role = roleRaw as GuildRole;
  return guildTx(db, accountId, charId, clock, async (c, ch) => {
    const m = await lockMyGuild(c, ch.id);
    if (!m) throw new GameError("not_in_guild", 409);
    if (m.role !== "leader") throw new GameError("guild_forbidden", 403);
    if (targetId === ch.id) throw new GameError("bad_target");
    const t = await c.query("select 1 from guild_members where character_id = $1 and guild_id = $2", [targetId, m.guild_id]);
    if (!t.rowCount) throw new GameError("member_not_found", 404);
    if (role === "leader") {
      await c.query("update guild_members set role = 'officer' where character_id = $1", [ch.id]);
      await c.query("update guild_members set role = 'leader' where character_id = $1", [targetId]);
      await c.query("update guilds set leader_id = $2 where id = $1", [m.guild_id, targetId]);
    } else {
      await c.query("update guild_members set role = $2 where character_id = $1", [targetId, role]);
    }
    return {};
  });
}

export function setNotice(db: Db, accountId: string, charId: string, textRaw: unknown, clock: Clock) {
  const text = typeof textRaw === "string" ? textRaw.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 200) : "";
  return guildTx(db, accountId, charId, clock, async (c, ch) => {
    const m = await lockMyGuild(c, ch.id);
    if (!m) throw new GameError("not_in_guild", 409);
    if (m.role === "member") throw new GameError("guild_forbidden", 403);
    await c.query("update guilds set notice = $2 where id = $1", [m.guild_id, text]);
    return {};
  });
}

/** 골드 기부 → 길드 경험치 (10골드 = 1) */
export function donate(db: Db, accountId: string, charId: string, goldRaw: unknown, clock: Clock) {
  if (!Number.isInteger(goldRaw) || (goldRaw as number) < GUILD_GOLD_PER_EXP || (goldRaw as number) > 10_000_000) throw new GameError("bad_amount");
  const gold = Math.floor((goldRaw as number) / GUILD_GOLD_PER_EXP) * GUILD_GOLD_PER_EXP;
  return guildTx(db, accountId, charId, clock, async (c, ch) => {
    const m = await lockMyGuild(c, ch.id);
    if (!m) throw new GameError("not_in_guild", 409);
    await addGold(c, ch, -gold, "guild_donate", { guild: m.guild_id });
    const exp = await addGuildExp(c, m, ch.id, gold / GUILD_GOLD_PER_EXP);
    return { donated: gold, guildExp: exp };
  });
}

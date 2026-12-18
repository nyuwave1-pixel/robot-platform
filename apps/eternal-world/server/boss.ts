/**
 * 월드 보스: 서버 전체가 체력 하나를 함께 깎는다.
 * - 살아 있는 보스는 항상 한 마리 (DB 부분 유니크 인덱스 + 행 잠금 + 소환 시 advisory lock)
 * - 캐릭터는 보스가 등장한 뒤의 시간만큼만 피해를 줄 수 있다 → 오래 방치한 시간을 한 번에 쏟아붓지 못한다
 * - 처치 순간 기여도별 보상을 계산해 두고(boss_rewards), 각자 받는다 (받은 시각이 기록되면 다시 못 받음)
 */
import type { Tx } from "./db";
import type { Settings } from "./settings";
import { WORLD_BOSSES, WORLD_BOSS_MAP } from "../shared/data";
import { bossRewardFactor } from "../shared/engine";

export interface BossRow {
  id: string; boss_id: string; generation: number; max_hp: string; hp: string; spawned_at: Date; killed_at: Date | null; killer_id: string | null;
}

const SPAWN_LOCK = 0x45574253; // 'EWBS'

/** 다음 보스의 체력 (같은 보스가 돌아올 때마다 10%씩, 최대 5배) */
export function bossHp(generation: number, scale: number) {
  const def = WORLD_BOSSES[generation % WORLD_BOSSES.length];
  const growth = Math.min(5, Math.pow(1.1, Math.floor(generation / WORLD_BOSSES.length)));
  return Math.max(1, Math.round(def.hp * growth * scale));
}

/**
 * 살아 있는 보스를 잠가서 돌려준다. 없고 재등장 시각이 지났으면 그 시각에 등장한 것으로 소환한다.
 * 잠금 순서: (캐릭터 →) 보스. 보스를 잡은 채로 캐릭터를 잠그는 곳은 없다.
 */
export async function ensureBoss(c: Tx, now: Date, settings: Settings, force = false): Promise<{ boss: BossRow | null; respawnAt: Date | null }> {
  const alive = await c.query("select * from world_bosses where killed_at is null for update");
  if (alive.rowCount) return { boss: alive.rows[0], respawnAt: null };
  await c.query("select pg_advisory_xact_lock($1)", [SPAWN_LOCK]);
  const again = await c.query("select * from world_bosses where killed_at is null for update");
  if (again.rowCount) return { boss: again.rows[0], respawnAt: null };
  const last = (await c.query("select killed_at, generation from world_bosses order by id desc limit 1")).rows[0] as { killed_at: Date; generation: number } | undefined;
  let spawnAt = now;
  if (last) {
    const due = new Date(last.killed_at.getTime() + settings.boss_respawn_minutes * 60_000);
    if (due > now && !force) return { boss: null, respawnAt: due };
    spawnAt = force ? now : due;
  }
  if (!settings.boss_enabled && !force) return { boss: null, respawnAt: null };
  const generation = last ? last.generation + 1 : 0;
  const def = WORLD_BOSSES[generation % WORLD_BOSSES.length];
  const hp = bossHp(generation, settings.boss_hp_scale);
  const r = await c.query(
    "insert into world_bosses(boss_id, generation, max_hp, hp, spawned_at) values ($1, $2, $3, $3, $4) returning *",
    [def.id, generation, hp, spawnAt],
  );
  return { boss: r.rows[0], respawnAt: null };
}

/** 피해 적용 (보스 행은 ensureBoss 로 이미 잠겨 있어야 한다). 실제로 들어간 피해와 처치 여부를 돌려준다 */
export async function applyBossDamage(c: Tx, boss: BossRow, charId: string, damage: number, now: Date) {
  const hp = Number(boss.hp);
  const applied = Math.max(0, Math.min(hp, Math.floor(damage)));
  if (applied === 0) return { applied: 0, killed: false };
  const left = hp - applied;
  await c.query(
    `insert into boss_damage(boss_instance, character_id, damage, updated_at) values ($1, $2, $3, $4)
     on conflict (boss_instance, character_id) do update set damage = boss_damage.damage + $3, updated_at = $4`,
    [boss.id, charId, applied, now],
  );
  if (left > 0) {
    await c.query("update world_bosses set hp = $2 where id = $1", [boss.id, left]);
    boss.hp = String(left);
    return { applied, killed: false };
  }
  await c.query("update world_bosses set hp = 0, killed_at = $2, killer_id = $3 where id = $1", [boss.id, now, charId]);
  boss.hp = "0";
  boss.killed_at = now;
  await distributeRewards(c, boss);
  return { applied, killed: true };
}

/** 처치 보상 계산: 순위 · 피해 비중에 따라 (참여만 해도 20%) */
async function distributeRewards(c: Tx, boss: BossRow) {
  const def = WORLD_BOSS_MAP[boss.boss_id];
  const maxHp = Number(boss.max_hp);
  const rows = (await c.query(
    "select character_id, damage from boss_damage where boss_instance = $1 and damage > 0 order by damage desc, updated_at",
    [boss.id],
  )).rows as { character_id: string; damage: string }[];
  for (let i = 0; i < rows.length; i++) {
    const dmg = Number(rows[i].damage);
    const share = dmg / maxHp;
    const f = bossRewardFactor(share);
    const cores = i === 0 ? 4 : i < 3 ? 3 : 1;
    const gearChance = i === 0 ? 1 : i < 3 ? 0.5 : Math.min(0.3, 0.05 + share * 2);
    await c.query(
      `insert into boss_rewards(boss_instance, character_id, rank, damage, share, gold, exp, cores, gear_chance)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [boss.id, rows[i].character_id, i + 1, dmg, share, Math.round(def.gold * f), Math.round(def.exp * f), cores, gearChance],
    );
  }
}

/** 화면용: 현재 보스 · 순위 · 내 기여 */
export async function bossView(c: Tx, now: Date, settings: Settings, charId: string | null) {
  const { boss, respawnAt } = await ensureBoss(c, now, settings);
  const last = (await c.query(
    `select b.id, b.boss_id, b.killed_at, ch.name killer from world_bosses b left join characters ch on ch.id = b.killer_id
     where b.killed_at is not null order by b.id desc limit 1`,
  )).rows[0];
  const instance = boss?.id ?? last?.id ?? null;
  const top = instance
    ? (await c.query(
      `select ch.name, ch.class_id, d.damage from boss_damage d join characters ch on ch.id = d.character_id
       where d.boss_instance = $1 order by d.damage desc, d.updated_at limit 10`,
      [instance],
    )).rows.map((r) => ({ name: r.name as string, classId: r.class_id as string, damage: Number(r.damage) }))
    : [];
  const participants = instance ? Number((await c.query("select count(*) n from boss_damage where boss_instance = $1", [instance])).rows[0].n) : 0;
  let mine = { damage: 0, pending: 0 };
  if (charId) {
    const d = instance ? (await c.query("select damage from boss_damage where boss_instance = $1 and character_id = $2", [instance, charId])).rows[0] : null;
    const p = Number((await c.query("select count(*) n from boss_rewards where character_id = $1 and claimed_at is null", [charId])).rows[0].n);
    mine = { damage: Number(d?.damage ?? 0), pending: p };
  }
  const def = boss ? WORLD_BOSS_MAP[boss.boss_id] : null;
  return {
    enabled: settings.boss_enabled,
    boss: boss && def ? {
      instance: Number(boss.id), bossId: boss.boss_id, name: def.name, level: def.level, def: def.def, color: def.color,
      maxHp: Number(boss.max_hp), hp: Number(boss.hp), spawnedAt: boss.spawned_at.toISOString(),
    } : null,
    respawnAt: respawnAt?.toISOString() ?? null,
    lastKill: last ? { bossId: last.boss_id as string, name: WORLD_BOSS_MAP[last.boss_id]?.name ?? last.boss_id, killer: last.killer as string | null, killedAt: (last.killed_at as Date).toISOString() } : null,
    top, participants, mine, serverNow: now.toISOString(),
  };
}

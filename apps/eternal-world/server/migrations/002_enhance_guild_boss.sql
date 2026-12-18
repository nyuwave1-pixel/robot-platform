-- 장비 강화 · 길드 · 월드 보스
set search_path = ew, public;

-- ───────── 장비 강화 ─────────
alter table character_items
  add column enhance int not null default 0 check (enhance between 0 and 10),
  add column enhance_fails int not null default 0 check (enhance_fails >= 0);

-- 강화 시도 기록 (성공 · 실패 모두, 감사용)
create table enhance_logs (
  id bigserial primary key,
  character_id uuid not null references characters(id) on delete cascade,
  item_uid uuid not null,
  item_id text not null,
  from_level int not null,
  success boolean not null,
  rate numeric not null,
  cost jsonb not null,
  created_at timestamptz not null default now()
);
create index enhance_logs_char_idx on enhance_logs(character_id, created_at desc);

-- ───────── 길드 ─────────
create table guilds (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  notice text not null default '',
  leader_id uuid not null references characters(id),
  level int not null default 1 check (level between 1 and 10),
  exp bigint not null default 0 check (exp >= 0),
  created_at timestamptz not null default now()
);
create unique index guilds_name_uniq on guilds(lower(name));

-- 캐릭터는 길드 하나에만 (기본 키)
create table guild_members (
  character_id uuid primary key references characters(id) on delete cascade,
  guild_id uuid not null references guilds(id) on delete cascade,
  role text not null check (role in ('leader', 'officer', 'member')),
  contribution bigint not null default 0,
  joined_at timestamptz not null default now()
);
create index guild_members_guild_idx on guild_members(guild_id);
-- 길드마다 길드장은 정확히 한 명
create unique index guild_members_one_leader on guild_members(guild_id) where role = 'leader';

alter table characters add column guild_left_at timestamptz;

-- ───────── 월드 보스 ─────────
create table world_bosses (
  id bigserial primary key,
  boss_id text not null,
  generation int not null,
  max_hp bigint not null check (max_hp > 0),
  hp bigint not null check (hp >= 0),
  spawned_at timestamptz not null,
  killed_at timestamptz,
  killer_id uuid references characters(id)
);
-- 살아 있는 보스는 한 마리만
create unique index world_bosses_one_alive on world_bosses((true)) where killed_at is null;

create table boss_damage (
  boss_instance bigint not null references world_bosses(id) on delete cascade,
  character_id uuid not null references characters(id) on delete cascade,
  damage bigint not null default 0 check (damage >= 0),
  updated_at timestamptz not null default now(),
  primary key (boss_instance, character_id)
);
create index boss_damage_rank_idx on boss_damage(boss_instance, damage desc);

-- 처치 보상 (처치 순간 계산해 두고, 각자 받기 — 받은 시각이 있으면 다시 못 받음)
create table boss_rewards (
  boss_instance bigint not null references world_bosses(id) on delete cascade,
  character_id uuid not null references characters(id) on delete cascade,
  rank int not null,
  damage bigint not null,
  share numeric not null,
  gold bigint not null,
  exp bigint not null,
  cores int not null,
  gear_chance numeric not null,
  claimed_at timestamptz,
  primary key (boss_instance, character_id)
);
create index boss_rewards_pending_idx on boss_rewards(character_id) where claimed_at is null;

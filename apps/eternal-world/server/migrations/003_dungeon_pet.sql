-- 던전 · 펫
set search_path = ew, public;

-- ───────── 던전 ─────────
-- 입장 1회 = 1행. 시드는 서버가 무작위로 만들어 남긴다 (결과 재현 · 감사용)
create table dungeon_runs (
  id bigserial primary key,
  character_id uuid not null references characters(id) on delete cascade,
  dungeon_id text not null,
  day text not null,                          -- KST 날짜 (YYYY-MM-DD), 하루 입장 횟수 계산
  seed text not null,
  power int not null,
  stages_cleared int not null check (stages_cleared between 0 and 5),
  cleared boolean not null,
  result jsonb not null,
  created_at timestamptz not null default now()
);
create index dungeon_runs_char_day_idx on dungeon_runs(character_id, day);

-- 던전별 완주 기록 (첫 완주 보상 판단)
create table dungeon_clears (
  character_id uuid not null references characters(id) on delete cascade,
  dungeon_id text not null,
  first_cleared_at timestamptz not null,
  clears int not null default 1 check (clears >= 1),
  primary key (character_id, dungeon_id)
);

-- ───────── 펫 ─────────
create table character_pets (
  id uuid primary key default gen_random_uuid(),
  character_id uuid not null references characters(id) on delete cascade,
  species text not null,
  level int not null default 1 check (level between 1 and 30),
  exp bigint not null default 0 check (exp >= 0),
  active boolean not null default false,
  source text not null,
  created_at timestamptz not null default now()
);
create index character_pets_char_idx on character_pets(character_id);
-- 함께하는 펫은 캐릭터당 1마리
create unique index character_pets_one_active on character_pets(character_id) where active;

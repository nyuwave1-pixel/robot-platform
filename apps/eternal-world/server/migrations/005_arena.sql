-- 아레나 (비동기 PvP)
set search_path = ew, public;

-- 캐릭터별 레이팅. 대결할 때 두 행을 character_id 순서로 잠근다 (교착 방지)
create table arena_ratings (
  character_id uuid primary key references characters(id) on delete cascade,
  rating int not null default 1000 check (rating >= 0),
  wins int not null default 0 check (wins >= 0),
  losses int not null default 0 check (losses >= 0),
  updated_at timestamptz not null default now()
);
create index arena_ratings_rating on arena_ratings(rating desc);

-- 대결 1회 = 1행. 시드는 서버가 무작위로 만들어 남긴다 (결과 재현 · 감사용)
create table arena_battles (
  id bigserial primary key,
  attacker_id uuid not null references characters(id) on delete cascade,
  defender_id uuid not null references characters(id) on delete cascade,
  day text not null,                           -- KST 날짜, 하루 도전 횟수 계산
  seed text not null,
  attacker_power int not null,
  defender_power int not null,
  attacker_won boolean not null,
  rating_delta int not null,                   -- 도전자 기준 (방어자는 반대)
  attacker_rating int not null,                -- 대결 뒤 레이팅
  defender_rating int not null,
  gold int not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  check (attacker_id <> defender_id)
);
create index arena_battles_attacker_day on arena_battles(attacker_id, day);
create index arena_battles_defender on arena_battles(defender_id, created_at desc);

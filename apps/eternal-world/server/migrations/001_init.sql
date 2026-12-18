-- BITPARK ETERNAL WORLD — 초기 스키마 (PostgreSQL 14+)
-- 게임 데이터는 독립 스키마(ew)에 둔다: 같은 DB(예: 비트파크 Supabase)에 있어도 기존 테이블과 섞이지 않는다.
create schema if not exists ew;
set search_path = ew, public;

-- ───────── 계정 (비트파크 회원 = 기본 식별자, 게스트는 연결 전 임시 계정) ─────────
create table accounts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('guest', 'bitpark')),
  bitpark_user_id text unique,                -- 비트파크 서버가 발급한 토큰의 sub
  guest_code text unique,                     -- 게스트 로그인 코드 (6자리)
  secret_hash text,                           -- 게스트 비밀값 해시 (sha256)
  display_name text not null check (char_length(display_name) between 1 and 24),
  referral_code text not null unique,         -- 내 추천 코드
  referred_by uuid references accounts(id),   -- 가입 때 등록한 추천인 (변경 불가)
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now(),
  last_login_at timestamptz,
  check (referred_by is null or referred_by <> id)
);

create table sessions (
  token_hash text primary key,
  account_id uuid not null references accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index sessions_account_idx on sessions(account_id);

-- ───────── 캐릭터 ─────────
create table characters (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references accounts(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 12),
  class_id text not null check (class_id in ('warrior', 'mage', 'ranger', 'assassin')),
  level int not null default 1 check (level between 1 and 100),
  exp bigint not null default 0 check (exp >= 0),
  gold bigint not null default 0 check (gold >= 0),
  stats jsonb not null,                       -- { str, dex, int, vit }
  activity jsonb,                             -- 진행 중인 방치 활동 (null = 휴식)
  last_settled_at timestamptz not null default now(),
  settle_seq int not null default 0,
  kills bigint not null default 0,
  deaths bigint not null default 0,
  power int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index characters_name_uniq on characters (lower(name));
create index characters_account_idx on characters(account_id);
create index characters_level_idx on characters(level desc, exp desc);

create table character_skills (
  character_id uuid not null references characters(id) on delete cascade,
  skill text not null,
  level int not null default 1,
  xp bigint not null default 0,
  primary key (character_id, skill)
);

create table character_materials (
  character_id uuid not null references characters(id) on delete cascade,
  item_id text not null,
  qty int not null check (qty >= 0),
  primary key (character_id, item_id)
);

create table character_items (
  id uuid primary key default gen_random_uuid(),
  character_id uuid not null references characters(id) on delete cascade,
  item_id text not null,
  rarity text not null,
  stats jsonb not null,
  equipped_slot text,
  locked boolean not null default false,
  source text not null,                       -- drop / craft / admin
  created_at timestamptz not null default now()
);
create index character_items_char_idx on character_items(character_id);
create unique index character_items_equipped_uniq on character_items(character_id, equipped_slot) where equipped_slot is not null;

-- 방치 정산 기록 (캐릭터별 순번은 한 번만 쓰인다 → 같은 정산의 중복 지급 방지)
create table offline_rewards (
  id bigserial primary key,
  character_id uuid not null references characters(id) on delete cascade,
  seq int not null,
  activity jsonb not null,
  settled_from timestamptz not null,
  settled_to timestamptz not null,
  elapsed_sec numeric not null,
  capped_sec numeric not null,
  used_sec numeric not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  unique (character_id, seq)
);

-- 골드 흐름 기록 (생성 · 소각 통계용)
create table game_transactions (
  id bigserial primary key,
  character_id uuid not null references characters(id) on delete cascade,
  kind text not null,                         -- settle / sell / craft / shop / quest / admin
  gold_delta bigint not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index game_transactions_created_idx on game_transactions(created_at);

-- ───────── 포인트 (GP 게임 포인트 · SP 세일즈 포인트, 원장 분리) ─────────
create table point_wallets (
  account_id uuid not null references accounts(id) on delete cascade,
  currency text not null check (currency in ('GP', 'SP')),
  balance bigint not null default 0,          -- SP 는 환불 회수로 음수(회수 대기)가 될 수 있다
  updated_at timestamptz not null default now(),
  primary key (account_id, currency)
);

create table point_ledger (
  id bigserial primary key,
  account_id uuid not null references accounts(id),
  currency text not null check (currency in ('GP', 'SP')),
  amount bigint not null check (amount <> 0),
  balance_after bigint not null,
  reason text not null,                       -- attendance / quest / achievement / shop / sales_buyer / sales_referrer / reversal / admin_adjust
  ref_type text,
  ref_id text,
  idempotency_key text not null unique,       -- 같은 지급 · 차감은 한 번만
  reverses_id bigint unique references point_ledger(id),
  test_mode boolean not null default false,   -- 테스트 주문에서 나온 포인트
  actor text not null,                        -- system / account:<id> / admin:<role>
  created_at timestamptz not null default now()
);
create index point_ledger_account_idx on point_ledger(account_id, currency, id desc);
create index point_ledger_created_idx on point_ledger(created_at);

-- 원장은 append-only: 수정 · 삭제 금지 (취소는 반대 거래로 기록)
create function ew.point_ledger_immutable() returns trigger language plpgsql as $$
begin
  raise exception 'point_ledger is append-only';
end $$;
create trigger point_ledger_no_update before update or delete on point_ledger
  for each row execute function ew.point_ledger_immutable();

-- ───────── 퀘스트 · 업적 · 출석 ─────────
create table quest_progress (
  character_id uuid not null references characters(id) on delete cascade,
  quest_id text not null,
  period text not null,                       -- KST 날짜 (YYYY-MM-DD)
  progress int not null default 0,
  claimed_at timestamptz,
  primary key (character_id, quest_id, period)
);

create table achievements (
  character_id uuid not null references characters(id) on delete cascade,
  achievement_id text not null,
  achieved_at timestamptz not null default now(),
  primary key (character_id, achievement_id)
);

create table attendance (
  account_id uuid not null references accounts(id) on delete cascade,
  day date not null,
  created_at timestamptz not null default now(),
  primary key (account_id, day)
);

-- ───────── 세일즈 (비트파크 주문 → 검증 → SP) ─────────
create table sales_events (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('webhook', 'admin_test')),
  order_id text not null unique,              -- 비트파크 주문 ID (중복 주문 차단)
  buyer_account_id uuid references accounts(id),
  referrer_account_id uuid references accounts(id),
  product text not null,
  amount_krw int not null check (amount_krw >= 0),
  status text not null check (status in ('pending', 'confirmed', 'refunded', 'rejected')),
  reject_reason text,
  test_mode boolean not null default false,
  buyer_sp int not null default 0,
  referrer_sp int not null default 0,
  ordered_at timestamptz not null,
  hold_until timestamptz not null,            -- 환불 가능 기간이 지나야 확정
  confirmed_at timestamptz,
  refunded_at timestamptz,
  created_at timestamptz not null default now(),
  check (referrer_account_id is null or referrer_account_id <> buyer_account_id)
);
create index sales_events_status_idx on sales_events(status, hold_until);
create index sales_events_buyer_idx on sales_events(buyer_account_id);
create index sales_events_referrer_idx on sales_events(referrer_account_id);

-- ───────── 운영 ─────────
create table game_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text not null default 'system'
);

create table audit_logs (
  id bigserial primary key,
  actor text not null,
  action text not null,
  target text,
  detail jsonb not null default '{}'::jsonb,
  ip text,
  created_at timestamptz not null default now()
);
create index audit_logs_created_idx on audit_logs(created_at desc);

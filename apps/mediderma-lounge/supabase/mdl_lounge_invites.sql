-- BEAUTY LIFE (뷰티 라이프): "놀러 와!" 라운지 초대
-- Supabase 프로젝트에 마이그레이션 "mdl_lounge_invites" 로 적용한 것과 같은 내용 (기록용).
--  - 내가 팔로우한 사람에게만 보낼 수 있다 (모르는 사람에게 스팸 금지)
--  - 같은 사람에게는 10분에 한 번, 하루 30번까지
--  - 받는 쪽은 30분 안의 안 읽은 초대만 받고, 받으면 읽음 처리
create table mdl_contest.invites (
  id bigint generated always as identity primary key,
  sender text not null references mdl_contest.players(code) on delete cascade,
  receiver text not null references mdl_contest.players(code) on delete cascade,
  sender_name text not null check (char_length(sender_name) between 1 and 12),
  created_at timestamptz not null default now(),
  seen boolean not null default false,
  check (sender <> receiver)
);
create index invites_receiver on mdl_contest.invites (receiver, created_at desc);
create index invites_sender on mdl_contest.invites (sender, created_at desc);
alter table mdl_contest.invites enable row level security;

create or replace function public.mdl_invite_send(p_code text, p_secret text, p_to text, p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n text; used int;
begin
  if not mdl_contest.auth(p_code, p_secret) then return jsonb_build_object('ok', false, 'error', 'auth'); end if;
  if p_to is null or p_to !~ '^[A-Z0-9]{6}$' or p_to = p_code then return jsonb_build_object('ok', false, 'error', 'bad'); end if;
  if not exists (select 1 from mdl_contest.follows where follower = p_code and followee = p_to) then return jsonb_build_object('ok', false, 'error', 'not_following'); end if;
  if exists (select 1 from mdl_contest.invites where sender = p_code and receiver = p_to and created_at > now() - interval '10 minutes') then
    return jsonb_build_object('ok', false, 'error', 'cooldown');
  end if;
  select count(*) into used from mdl_contest.invites where sender = p_code and created_at > now() - interval '1 day';
  if used >= 30 then return jsonb_build_object('ok', false, 'error', 'limit'); end if;
  n := left(regexp_replace(coalesce(p_name, ''), '[\x00-\x1f<>]', '', 'g'), 12);
  if char_length(trim(n)) = 0 then n := 'GUEST'; end if;
  insert into mdl_contest.invites (sender, receiver, sender_name) values (p_code, p_to, trim(n));
  return jsonb_build_object('ok', true);
end $$;

-- 받은 초대 (30분 안 · 안 읽은 것) → 읽음 처리
create or replace function public.mdl_invite_inbox(p_code text, p_secret text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare out jsonb;
begin
  if not mdl_contest.auth(p_code, p_secret) then return jsonb_build_object('ok', false, 'error', 'auth'); end if;
  with got as (
    update mdl_contest.invites set seen = true
     where receiver = p_code and not seen and created_at > now() - interval '30 minutes'
    returning sender, sender_name, created_at
  )
  select coalesce(jsonb_agg(jsonb_build_object('code', sender, 'name', sender_name, 'at', created_at) order by created_at desc), '[]'::jsonb) into out from got;
  return jsonb_build_object('ok', true, 'list', out);
end $$;

revoke all on function public.mdl_invite_send(text, text, text, text) from public;
revoke all on function public.mdl_invite_inbox(text, text) from public;
grant execute on function public.mdl_invite_send(text, text, text, text) to anon, authenticated;
grant execute on function public.mdl_invite_inbox(text, text) to anon, authenticated;

-- 전투 스킬 (레벨 업 스킬 포인트로 배우는 자동 발동 스킬)
set search_path = ew, public;

-- { "<스킬 id>": 레벨 } — 서버가 직업 · 요구 레벨 · 남은 포인트를 확인한 뒤에만 바꾼다
alter table characters add column combat_skills jsonb not null default '{}'::jsonb
  check (jsonb_typeof(combat_skills) = 'object');

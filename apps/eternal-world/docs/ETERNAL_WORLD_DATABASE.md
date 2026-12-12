# ETERNAL WORLD — 데이터베이스

PostgreSQL, 스키마 `ew`. 마이그레이션: `server/migrations/*.sql`, 적용 이력은 `public.ew_schema_migrations`. `npm run migrate` 또는 서버 시작 시 자동 적용.

| 테이블 | 용도 / 핵심 제약 |
|---|---|
| `accounts` | 게스트(6자 코드 + 비밀 해시) 또는 비트파크 사용자. `referral_code` 유니크, `referred_by <> id` 체크(자기추천 차단), `bitpark_user_id` 유니크, `status`(active/suspended) |
| `sessions` | 세션 토큰 **해시**만 저장, 만료 시각 |
| `characters` | 레벨·경험치·스탯·골드·활동(`activity_kind`, `activity_target`)·`last_settled_at`·`settle_seq`. 계정당 최대 3명 (서버 검증) |
| `character_skills` | 생활 스킬 레벨/경험치 |
| `character_materials` | 재료·소모품 수량 (`qty >= 0`) |
| `character_items` | 장비 인스턴스 (기본 id, 등급, 강화 수치, 잠금, 장착 슬롯). 슬롯당 장착 1개 부분 유니크 인덱스 |
| `offline_rewards` | 정산 1회 = 1행. **`(character_id, seq)` 유니크** → 중복 지급 차단. 사용 시간·처치·획득 내역 JSON |
| `game_transactions` | 판매·제작·구매·퀘스트 등 게임 내 변경 기록 |
| `point_wallets` | 계정×통화(GP/SP) 잔액 캐시 |
| `point_ledger` | GP/SP 원장. `idempotency_key` 유니크, `reverses_id`(회수 대상), `test_mode`, 사유·참조. **UPDATE/DELETE 차단 트리거** (append-only) |
| `quest_progress` | 계정×퀘스트×KST 날짜 진행도와 수령 여부 |
| `achievements` | 1회성 업적 (레벨 달성) |
| `attendance` | 계정×KST 날짜 유니크 |
| `sales_events` | 주문. `order_id` 유니크(중복 주문 차단), 상태 pending/confirmed/refunded/rejected, `hold_until`, 구매자/추천인 SP, `test_mode` |
| `game_config` | 운영 설정 (오프라인 상한, GP 일일 상한, 보류 일수, SP 비율, 세일즈 on/off) |
| `audit_logs` | 관리자·웹훅 행위자, 동작, 대상, 상세 JSON, IP |

### 002 — 강화 · 길드 · 월드 보스

| 테이블 / 컬럼 | 용도 / 핵심 제약 |
|---|---|
| `character_items.enhance`, `enhance_fails` | 강화 단계 `0..10` 체크, 연속 실패 수(성공 시 0) |
| `enhance_logs` | 강화 시도 1회 = 1행 (단계, 성공 여부, 확률, 비용 JSON) |
| `guilds` | 이름 `lower(name)` 유니크, 레벨 `1..10`, 경험치, 공지 |
| `guild_members` | `character_id` 기본키 → **캐릭터당 길드 1개**. 역할 leader/officer/member, 기여도. 길드당 길드장 1명 부분 유니크 인덱스 |
| `characters.guild_left_at` | 탈퇴 · 추방 시각 (재가입 대기 계산) |
| `world_bosses` | 보스 회차. **살아 있는 보스 1마리만** (`killed_at is null` 부분 유니크 인덱스), 최대/현재 체력, 등장 · 처치 시각, 마지막 일격 |
| `boss_damage` | 회차×캐릭터 누적 피해 |
| `boss_rewards` | 처치 순간 계산해 둔 순위별 보상. `claimed_at` 으로 1회만 수령 |
| `dungeon_runs` | 던전 입장 1회 = 1행. KST 날짜 `day`, 판정 시드 `seed`, 입장 전투력, 통과 단계 `0..5`, 결과 JSON. `(character_id, day)` 인덱스로 하루 횟수 계산 |
| `dungeon_clears` | 캐릭터×던전 첫 완주 시각 · 완주 수 (첫 완주 알 확정 판단) |
| `characters.combat_skills` | 전투 스킬 레벨 `{ 스킬 id: 레벨 }` (jsonb 객체 체크). 서버가 직업 · 요구 레벨 · 포인트를 검사한 뒤에만 바꿈, 변경은 `game_transactions` 의 `skill_learn` · `skill_reset` 으로 기록 |
| `arena_ratings` | 캐릭터별 레이팅(≥0) · 승 · 패. 대결 시 두 행을 `character_id` 순서로 잠금 |
| `arena_battles` | 대결 1회 = 1행. KST 날짜, 시드, 양쪽 전투력, 결과 JSON, 레이팅 변동 · 대결 후 레이팅, 골드. 자기 자신과의 대결 금지 체크 |
| `character_pets` | 펫. 레벨 `1..30`, 경험치, 출처. **동행 펫 1마리만** (`active` 부분 유니크 인덱스) |

## 정합성 규칙

- 잔액 = 원장 합계. 원장 기록과 지갑 갱신은 같은 트랜잭션, 지갑 행 `FOR UPDATE`.
- 회수는 원본을 고치지 않고 음수 반대 기록(`reverses_id`, 키 `reverse:<id>`)을 추가.
- 잠금 순서: 캐릭터 행 → 길드 행, 캐릭터 행 → 보스 행. 던전 · 펫은 캐릭터 행만 잠근다 (하루 입장 수 확인도 그 잠금 안에서). 아레나는 도전자 캐릭터 행 → 두 레이팅 행(id 순), 방어자 캐릭터 행은 읽기만. 캐릭터 잠금은 `FOR NO KEY UPDATE` (다른 테이블의 외래키 확인 KEY SHARE 와 충돌하지 않아 교착을 막는다). 보스 생성은 advisory lock 으로 한 번만. 길드 · 보스 잠금을 쥔 채 캐릭터를 잠그지 않는다 (교착 방지).
- 테스트 데이터는 `test_mode = true` 로 표시되어 실데이터와 구분된다. 테스트 주문 id 는 `TEST-` 접두사.

## 테스트 DB

```bash
createdb eternal_test
TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5432/eternal_test npm test
```
테스트는 매번 `ew` 스키마를 지우고 다시 만든다. **운영 DB 를 TEST_DATABASE_URL 로 지정하지 말 것.**

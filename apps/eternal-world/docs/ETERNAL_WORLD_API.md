# ETERNAL WORLD — API

모든 요청/응답은 JSON. 오류는 `{ "error": "<code>" }` + HTTP 상태. 인증 필요 API 는 `Authorization: Bearer <세션 토큰>`.

## 공개

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/health` | 상태 확인 |
| GET | `/api/meta` | 운영 설정 요약 (오프라인 상한, GP 일일 상한, 비트파크 로그인 여부, 테스트 모드). 게임 데이터 자체는 `shared/data.ts` 를 클라이언트가 번들로 포함 |
| GET | `/api/rankings` | 레벨/전투력 랭킹 |
| GET | `/api/arena/ranking` | 아레나 레이팅 순위 20 |

## 인증

| POST | 본문 | 결과 |
|---|---|---|
| `/api/auth/guest` | `{ referralCode? }` | 게스트 계정 생성 → `{ token, guest: { code, secret } }` |
| `/api/auth/login` | `{ code, secret }` | 게스트 재로그인 |
| `/api/auth/bitpark` | `{ token, referralCode? }` | 비트파크 JWT(HS256, `iss`·`exp`·`sub` 검증)로 로그인. `BITPARK_JWT_SECRET` 미설정 시 비활성 |
| `/api/auth/link-bitpark` | `{ token }` | 게스트 계정에 비트파크 계정 연결 |
| `/api/auth/logout` | — | 세션 폐기 |

## 계정·캐릭터 (인증 필요)

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/me` | 계정, 캐릭터 목록, GP/SP 잔액, 퀘스트 |
| POST | `/api/attendance` | 일일 출석 (KST 기준 1회, +10 GP) |
| GET | `/api/wallet/ledger` | 내 원장 내역 |
| GET | `/api/sales` | 추천 코드, 세일즈 미션, 내 실적 |
| POST | `/api/characters` | `{ name, classId }` 생성 |
| GET | `/api/characters/:id` | 상세 (`combatSkills`: 레벨 · 받은/쓴/남은 포인트 · 초기화 비용, `derived.skills`: 발동 스킬, `pets[]`: 종류 · 레벨 · 경험치 · 동행 여부 · 보너스 포함) |
| POST | `/api/characters/:id/claim` | 서버 시각 기준 정산 → 보상 요약 (5초 미만이면 null). 요약에 길드 보너스와 함께 `petBonusExp` · `petBonusGold` |
| POST | `/api/characters/:id/activity` | `{ activity: {type:"hunt",zoneId,monsterId} \| {type:"gather",nodeId} \| {type:"boss"} \| null }` — 먼저 정산 후 변경 |
| POST | `/api/characters/:id/stats` | `{ alloc: { str, dex, int, vit } }` 포인트 분배 |
| POST | `.../equip` `{ itemUid }`, `.../unequip` `{ slot }`, `.../lock` `{ itemUid, locked }`, `.../sell` `{ itemUids?, materials? }` | 장비 관리 (잠긴 장비는 판매 불가) |
| POST | `/api/characters/:id/craft` | `{ recipeId, times }` |
| POST | `/api/characters/:id/shop` | `{ shopId, qty, requestId }` — GP 상품은 `requestId` 로 멱등 |
| POST | `/api/characters/:id/quests/:quest/claim` | 일일 퀘스트 보상 수령 |
| POST | `/api/characters/:id/enhance` | `{ itemUid }` 강화 1회. 결과 `{ success, level, rate, character }` (`level` = 시도 뒤 단계). 장착 중이면 먼저 정산 |
| GET | `/api/guilds?q=` | 길드 목록 · 검색 |
| GET | `/api/characters/:id/guild` | 내 길드 (없으면 `guild: null`, 재가입 대기 `cooldownUntil`) |
| POST | `/api/characters/:id/guild/create` `{ name }`, `/join` `{ guildId }`, `/leave`, `/kick` `{ characterId }`, `/role` `{ characterId, role: member\|officer\|leader }`, `/notice` `{ text }`, `/donate` `{ gold }` | 길드 관리. 권한: 길드장 전부, 부길드장은 일반 길드원 추방 · 공지만 |
| POST | `/api/characters/:id/skills/learn` | `{ skillId }` 전투 스킬 1레벨 올리기 (먼저 정산). 오류 `bad_skill`, `level_too_low`, `skill_max_level`, `no_skill_points` |
| POST | `/api/characters/:id/skills/reset` | 전투 스킬 초기화 → `{ cost }` (골드 = 레벨 × 100). 오류 `no_skills`, `not_enough_gold` |
| GET | `/api/characters/:id/arena` | 내 레이팅 · 등급 · 승패, 오늘 남은 도전, 추천 상대 3명, 최근 대결 10개 (방어 포함) |
| POST | `/api/characters/:id/arena/challenge` | `{ targetId }` 대결 → `{ battleId, win, delta, rating, gold, duel: { winner, seconds, timeout, hp, maxHp, events[] }, me, opponent, entriesLeft, character }`. 오류 `level_too_low`, `arena_bad_target`(404), `arena_self`, `no_arena_entries`, `arena_same_target` |
| GET | `/api/characters/:id/dungeons` | 하루 입장 횟수 `entriesPerDay` · 사용 `used` · 남은 `left`, 던전별 완주 수 `clears`, 최근 기록 10개 |
| POST | `/api/characters/:id/dungeons/:dungeon/enter` | 입장 1회 소모 후 즉시 판정 → `{ runId, stages[], stagesCleared, cleared, exp, gold, items, potionsUsed, gear, egg, firstClear, levelsGained, entriesLeft, character }`. 오류 `bad_dungeon`, `level_too_low`, `no_dungeon_entries`(409). 먼저 정산 |
| POST | `/api/characters/:id/pets/hatch` | 신비한 알 1개로 부화 (첫 펫은 자동 동행). 오류 `not_enough_materials`, `pet_limit`(20마리) |
| POST | `/api/characters/:id/pets/:pet/active` | `{ active: boolean }` 동행 지정 · 해제 (1마리만). 먼저 정산 |
| POST | `/api/characters/:id/pets/:pet/feed` | `{ materials: { [재료id]: 수량 } }` 먹이 주기 → `{ gained, level, levelsGained, character }`. 오류 `not_pet_food`, `bad_quantity`, `pet_max_level` |
| GET | `/api/boss?characterId=` | 현재 보스(공유 체력) · 다음 등장 시각 · 피해 순위 10 · 내 피해 · 미수령 보상 |
| POST | `/api/characters/:id/boss/claim` | 처치 보상 수령 (보스 회차당 1회, 없으면 `no_boss_rewards`) |

WebSocket `/ws?token=<세션>`: 클라이언트 → `{t:"join",characterId}`, `{t:"chat",text,channel:"zone"|"guild"}` / 서버 → 같은 지역 `{t:"players"}`, `{t:"chat",channel}`. 길드 채팅은 보낼 때마다 DB 의 길드 소속으로 받는 사람을 정한다.

## 비트파크 주문 웹훅 (포털 → 게임)

`POST /api/sales/webhook`, 헤더 `x-bitpark-signature: <hex HMAC-SHA256(원본 본문, SALES_WEBHOOK_SECRET)>`

```json
{ "event": "order.paid", "orderId": "BP-20261210-0001", "bitparkUserId": "u123",
  "product": "상품명", "amountKrw": 50000, "orderedAt": "2026-12-10T09:00:00Z" }
{ "event": "order.refunded", "orderId": "BP-20261210-0001" }   // order.cancelled 도 동일
```
- 같은 `orderId` 재전송은 `duplicate: true` 로 무시 (멱등).
- 구매자가 게임 계정과 연결되지 않았거나 정지 계정이거나 `sales_enabled=false` 면 `rejected` (SP 없음). 추천인은 가입 시 등록된 활성 계정일 때만 SP.
- 보류 기간(`sales_hold_days`, 기본 7일) 후 확정 시 SP 지급. 확정 후 환불되면 지급분 회수.

## 관리자 (`x-admin-key` 헤더)

역할: `super`(전부), `game`, `economy`, `sales`, `support`.

| 경로 | 역할 |
|---|---|
| GET `/api/admin/whoami`, `/dashboard`, `/config`, `/accounts` | 모든 역할 |
| PUT `/api/admin/config/:key` | 설정별 역할 (오프라인 상한=game, GP 상한=economy, 세일즈 설정=sales) |
| POST `/api/admin/accounts/:id/status` | support |
| POST `/api/admin/points/adjust`, `/points/:entry/reverse` | economy |
| GET `/api/admin/ledger` | economy, sales, support |
| GET `/api/admin/sales`, POST `/sales/:id/confirm`, `/sales/:id/refund`, `/sales/confirm-due` | sales |
| POST `/api/admin/sales/test-order` | sales, `SALES_TEST_MODE=true` 일 때만 |
| GET `/api/admin/boss` | 모든 역할 |
| POST `/api/admin/boss/spawn` | game (보스가 없을 때 즉시 소환, 감사 로그 `boss.spawn`) |
| GET `/api/admin/audit` | super |

모든 관리자 변경은 `audit_logs` 에 기록된다.

## iframe 메시지 (포털 ↔ 게임)

게임 → 포털: `game_ready`, `game_event {name, data}`, `game_result {score, rp}` (최대 분당 1회).
포털 → 게임: `portal_session {token}` — 받으면 `/api/auth/bitpark` 로 자동 로그인. **포털 측 구현 필요.**

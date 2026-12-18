# ETERNAL WORLD — 아키텍처

```
비트파크 포털 (iframe 호스트)
   │ postMessage: portal_session{token} ▶   ◀ game_ready / game_event / game_result
   ▼
브라우저 클라이언트 (Vite + React 18 + Phaser 3 + zustand + Tailwind)
   │ REST /api/*  (Bearer 세션 토큰)        WebSocket /ws?token=
   ▼
게임 서버 (Fastify 5, Node 22, TypeScript/tsx)
   ├─ shared/engine.ts   결정적 전투·채집·정산 시뮬레이션 (서버만 결과를 확정)
   ├─ server/game.ts     캐릭터·아이템·퀘스트·상점·강화 (모든 변경은 트랜잭션 + 행 잠금)
   ├─ server/charcore.ts 캐릭터 잠금·재료·골드·능력치 공용 함수
   ├─ server/guild.ts    길드 (창설·가입·권한·기부·길드 경험치)
   ├─ server/boss.ts     월드 보스 (공유 체력·등장·처치 보상 계산)
   ├─ server/dungeon.ts  던전 (하루 입장 횟수, 즉시 판정, 시드 기록)
   ├─ server/pets.ts     펫 (부화·동행·먹이)
   ├─ server/skills.ts   전투 스킬 (배우기·초기화)
   ├─ server/arena.ts    아레나 (비동기 PvP, 레이팅)
   ├─ server/ledger.ts   GP/SP 원장 (append-only, 멱등 키)
   ├─ server/sales.ts    주문 → 보류 → 확정 → 환불 회수
   ├─ server/presence.ts 지역별 접속자·지역/길드 채팅 (메모리)
   └─ server/app.ts      라우트, 속도 제한, 관리자 RBAC, 감사 로그
   ▼
PostgreSQL (스키마 ew)          ◀ 비트파크 주문 웹훅 (HMAC-SHA256 서명)
```

## 핵심 원칙

1. **서버 권한**: 클라이언트는 "무엇을 할지(활동 선택, 장착, 제작 요청)"만 보낸다. 경험치·골드·아이템·GP·SP 수치는 절대 받지 않는다.
2. **결정적 시뮬레이션**: 정산 n번째 회차의 난수 시드 = `${characterId}:${seq}`. 같은 입력이면 같은 결과 → 재현·감사 가능.
3. **시간 정산**: `claim` 시 `characters` 행을 `FOR UPDATE` 로 잠그고, `last_settled_at` 부터 서버 시각까지(상한 `offline_cap_hours`) 계산. 실제 소비한 시간만큼만 `last_settled_at` 을 전진시키고 남은 몇 초는 다음 정산으로 이월, 상한 초과분은 버린다. `offline_rewards (character_id, seq)` 유니크로 이중 지급 차단.
4. **원장 분리**: 골드는 캐릭터 컬럼(게임 내 재화), GP·SP는 `point_ledger` 에 각각 `currency` 로 분리된 불변 기록 + `point_wallets` 잔액 캐시.
5. **독립 모듈**: 포털 코드·DB 를 건드리지 않는다. 연동은 (a) 서명 토큰 로그인 (b) 서명 웹훅 (c) iframe 메시지 세 가지뿐.

6. **공유 자원 동시성**: 잠금 순서는 항상 캐릭터 → 길드, 캐릭터 → 보스. 살아 있는 보스는 부분 유니크 인덱스로 1마리, 새 보스 생성은 advisory lock 안에서 다시 확인. 보스 피해는 보스 행을 잠근 채 남은 체력까지만 반영하고, 처치한 트랜잭션이 순위 보상을 `boss_rewards` 에 미리 계산해 둔다 (수령은 1회).

7. **던전 판정**: 입장 시 서버가 무작위 시드를 만들어 `createRng("dungeon:"+seed)` 로 5단계를 한 번에 계산하고, 시드와 결과를 `dungeon_runs` 에 남긴다. 클라이언트는 결과를 단계별로 연출만 한다.

## 클라이언트

- `client/src/game/WorldScene.ts`: 아이소메트릭 맵, 지역별 소품·날씨, 사냥/채집 애니메이션, 다른 플레이어, 낮/밤. 화면 연출일 뿐 결과는 서버 정산값을 표시.
- `client/src/game/vfx.ts`: 특수 효과 (직업별 타격 · 스킬 · 처치 · 레벨 업 · 오라). Unity VFXManager 개념(maxDeltaTime · fixedTimeStep · 묶음 재사용과 정리 · 상태 보고)을 따른 관리자. 품질 높음/낮음, 동작 줄이기 설정 존중.
- `unity/`: Unity 3D 클라이언트 (같은 API 사용). `tools/export-unity-data.ts` 가 `shared/data.ts` 를 `ew_data.json` 으로 내보냄. 서버는 `UNITY_WEBGL_DIR` 가 있으면 `/3d/` 에서 WebGL 빌드를 제공
- 60초마다 자동 정산, 접속 시 오프라인 보상 요약 모달.
- `client/src/platform.ts`: 비트파크 iframe 어댑터 (game id `eternal-world`).
- `#admin`: 같은 번들 안의 운영 화면 (관리자 키 입력).

## 배포 형태

`npm run build` → `dist/` 정적 파일, `npm start` → Fastify 가 API + 정적 파일 + WebSocket 을 한 포트(기본 3301)에서 제공. 시작 시 마이그레이션 자동 적용, 60초마다 보류 기간이 지난 주문 확정.

## 확장 시 바꿀 부분

- 속도 제한·접속자·채팅이 프로세스 메모리 → 다중 인스턴스 시 Redis 로 이전 필요.
- 확정 작업(confirmDue)이 모든 인스턴스에서 돈다 → 행 잠금으로 안전하지만, 스케일아웃 시 단일 워커로 분리 권장.

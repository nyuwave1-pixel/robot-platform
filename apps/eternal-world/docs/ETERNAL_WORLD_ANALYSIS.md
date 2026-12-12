# ETERNAL WORLD — 사전 분석

## 1. 기존 저장소 (robot-platform)

| 항목 | 내용 |
|---|---|
| 포털 | 루트 Next.js 15 + Firebase (`app/`, `lib/`) — 이번 작업에서 **수정하지 않음** |
| 기존 게임/앱 | `apps/mediderma-lounge`, `apps/mediderma-ai`, `apps/unicore-birthday` — 각 앱이 독립 `package.json` 을 가진 구조 |
| 비트파크 연동 방식 | `apps/mediderma-lounge/src/platform/bitpark.ts` — iframe `postMessage` (`game_ready`, `game_event`, `game_result`), 허용 출처 `airobotphysical.com` 계열 |
| CI | `.github/workflows/<app>.yml` — 앱 폴더 경로 필터, `npm ci → typecheck → test → build` |

결론: 기존 패턴대로 **`apps/eternal-world` 독립 모듈**로 추가하고, 포털과는 iframe 메시지 + 서명된 토큰/웹훅으로만 연결한다.
비트파크 포털 저장소(`airobotverse-`)는 이 세션에서 접근할 수 없어, 포털 쪽 작업은 "연동 계약(API)"으로만 정의했다 (→ `ETERNAL_WORLD_API.md`).

## 2. 참고 오픈소스 검토 (코드 복사 없음)

| 프로젝트 | 라이선스 | 판단 |
|---|---|---|
| RealmForge | MIT, Kenney 에셋 CC0 | 구조 참고만. 복사 안 함 |
| NJ MMO | MIT, 단 L2J 데이터 기반·에셋 라이선스 불명 | 데이터/에셋 사용 금지 |
| Biomes | MIT, 에셋 조건 불명 | 아키텍처 참고만 |
| Helbreath 리메이크 | 코드 MIT, `sp-client/public/assets` 는 Siementech 독점 | 에셋 상업 사용 불가 → 사용 안 함 |

**이 프로젝트의 모든 코드·데이터·그래픽은 새로 작성했다.** 그래픽은 Phaser 로 런타임에 그리는 절차적 아이소메트릭 도형이며 외부 이미지/폰트 파일이 없다.

## 3. 기획서 요구사항 대비 현황

| 요구 | 상태 |
|---|---|
| 서버 권한 방치 성장 (서버 시간, 오프라인 상한 8h·운영 변경, 중복 지급 차단, 트랜잭션 정산, 로그) | ✅ 구현·테스트 |
| 4직업, 사냥 4지역 12몬스터, 생활 4채집 + 제련/연금, 장비 6부위·6등급, 제작, 상점 | ✅ |
| 일일 퀘스트, 출석, 레벨 업적, 랭킹 | ✅ |
| 같은 지역 플레이어 표시 + 채팅 (WebSocket) | ✅ (단일 서버 메모리) |
| GP/SP 분리 원장, append-only, 멱등 키 | ✅ DB 트리거로 수정·삭제 차단 |
| SP: 검증된 주문 → 보류 → 확정 → 환불 회수, 자기추천·중복 주문 차단 | ✅ (테스트 모드 + 서명 웹훅) |
| 관리자 (역할, 감사 로그, 설정 변경, 포인트 조정/회수, 주문 확정/환불) | ✅ |
| 비트파크 SSO | ⚠️ 게임 서버 검증 로직만. 포털의 토큰 발급·`portal_session` 전달은 **미구현** |
| 실제 비트파크 주문 연동 | ⚠️ 웹훅 수신부만. 실 결제 데이터 없음 → 테스트 모드 |
| 길드·파티·거래소·던전·월드보스·펫·PvP·3D·수동 스킬·다국어 | ❌ 미구현 (→ ROADMAP) |
| 포인트 현금화/전환/양도, 유료 뽑기 | ❌ 의도적으로 없음 (법률 검토 전) |

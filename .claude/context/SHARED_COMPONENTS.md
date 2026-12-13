# SHARED_COMPONENTS — robot-platform
| 모듈 | 기능 | 호출법 | 의존성 | 적용 섹션 | 테스트 |
|---|---|---|---|---|---|
| `src/lib/firebase.ts` | Firebase 초기화 | import | firebase | 전 페이지 | 없음 |
| `public/data/robots.json` | 로봇 48개 | fetch | — | robots | 없음 |
| 다른 저장소 재사용 | 로봇 데이터·RP 원장은 `airobotverse-`(robots.ts 134, functions RP ledger). 게임 SDK는 bitpark-portal `public/sdk/bitpark-sdk.js`. 여기서 다시 만들지 않는다 | — | — | — | — |

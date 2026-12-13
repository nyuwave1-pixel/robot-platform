# API_INDEX — robot-platform
| 이름 | 종류 | 위치 | 인증 | 호출자 | 비고 |
|---|---|---|---|---|---|
| `/api/rp` | Next route | `src/app/api/rp/route.ts` | 없음 | 미확인 | userId·amount로 rpBalance 증가 시도. CRITICAL, 사용 금지 |
| 나머지 API 4개 | Next route | `src/app/api/*` | 없음 | 페이지 | 목업 응답 |
| Firestore `users`/`posts`/`market` | Firebase SDK | `src/lib/firebase.ts` | Firebase Auth | 페이지 | 샘플 데이터 폴백 |
| `public/data/robots.json` | 정적 JSON | public/data | — | robots 페이지 | 48개 |
| `/robot-platform/*` | Vercel rewrite | `../airobotverse-/vercel.json` | — | 공개 사이트 | 4개 규칙 |
| `docs/game-dev/bitpark/feed.json` | 파일 계약 schemaVersion 1 | PR #71 브랜치 | — | bitpark-portal `scripts/collect-lab.mjs` | main에 없음 |

# KNOWN_ISSUES — robot-platform
| # | 심각도 | 증상 | 위치 | 상태 | 참조 |
|---|---|---|---|---|---|
| 1 | H | 본인 `users.rpBalance`를 브라우저에서 임의로 쓸 수 있음(규칙에 필드 제한 없음, 가입 시 100 기록) | `firestore.rules`, 가입 코드 | 열림 — CRITICAL, 사용자 승인 필요 | TECH_DEBT §1 |
| 2 | H | `/api/rp` 인증 없음 | `src/app/api/rp/route.ts` | 열림 | |
| 3 | M | `/stats` 허위 수치(15,234 users, "500+" robots; 실제 48) | `src/app/stats` | 열림 — 정직성 규칙 위반 | TECH_DEBT §2.4 |
| 4 | M | RP 필드명 `rpBalance` vs `rpPoints` 19곳/8파일 | src, ARCHITECTURE.md | 열림 | |
| 5 | M | GAME DEV LAB feed가 main에 없음(PR #71, 183커밋·215파일 미병합) | `docs/game-dev/bitpark/` | 열림 — PR #71 병합 대기 | |
| 6 | L | 죽은 모듈 13개, `/auth` 가짜 로그인, `.bak` 레이아웃 | src | 열림 | |
| 7 | L | 하위 앱 포트 3200 충돌(mediderma-ai, mediderma-lounge) | apps/* | 열림 | |
| 8 | L | 로그아웃·관리자 화면 없음 | | 열림 | |

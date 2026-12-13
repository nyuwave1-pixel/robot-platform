# robot-platform

AI 로봇·피지털 플랫폼. Next.js 15 + React 19 + Firebase(Spark) + Tailwind, Vercel 배포. `npm run dev` (3001), `npm run build`, `npm run lint`.

- 소스: `src/app/*` 라우트(robots, market, leaderboard, dashboard, forum, blog, pricing, api …), `src/components`, `src/lib/firebase.ts`. 데이터 구조는 `ARCHITECTURE.md`(Firestore 컬렉션)만 읽는다.
- 서브 프로젝트: `apps/mediderma-ai`, `apps/mediderma-lounge`, `apps/unicore-birthday`. 기획·분석 문서는 `docs/mediderma-ai/` (MEDIDERMA), `docs/unicore-birthday-cream/` (UNI&CORE). 번호 순으로 필요한 파일만 읽는다.
- 루트 .md 17개 중 매 세션 읽을 것은 이 파일만. 배포 때만 `DEPLOYMENT.md`(DEPLOY_*.md, 배포_가이드_2단계.md는 중복 사본), 문제 때만 `TROUBLESHOOTING.md`, 방향 논의 때만 `ROADMAP.md`/`VISION.md`.
- bitpark-portal은 이 저장소의 `docs/game-dev/bitpark/feed.json`(GAME DEV LAB, 계약 `docs/game-dev/bitpark/README.md`, schemaVersion 1)을 읽는다. 2026-12-13 기준 이 파일은 main에 없고 미병합 브랜치 `claude/sharp-heisenberg-bd7pxt`(PR #71)에만 있다. 새로 만들지 말고 그 PR을 병합하거나 그 브랜치에서 갱신한다.
- 보호 파일: `firestore.rules`, `.firebaserc`, `.env*`, `vercel.json`. RP 포인트·결제·권한 변경은 CRITICAL(테스트 + 사용자 승인).
- 정직성: 실제 수치·스크린샷만. 없는 데이터는 "측정 전".
- 프로덕션 배포는 사용자에게 묻고 한다.
- 토큰 정책은 전역 `~/.claude/rules/token-policy.md`를 따른다(bitpark-portal `optimization/`).

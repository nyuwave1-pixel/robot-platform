# ARCHITECTURE — robot-platform
## 디렉터리 지도
- `src/app/*`: robots, market, leaderboard, dashboard, forum, blog, pricing, stats, signin, auth(가짜, signin과 중복), api(5개).
- `src/components`, `src/lib/firebase.ts`(유일한 실사용 초기화). 죽은 모듈 13개는 TECH_DEBT §2.4.
- `public/data/robots.json`: 로봇 48개(정적, 이 앱의 로봇 단일 소스). 메인 사이트 로봇 134개(`airobotverse-/src/data/robots.ts`)와 별개.
- `apps/mediderma-ai`(Postgres+Gemini, 포트 3200), `apps/mediderma-lounge`(BEAUTY LIFE, Supabase + BIT PARK SDK, 포트 3200 충돌), `apps/unicore-birthday`(포트 3100). 루트 앱과 코드·Firebase 공유 없음.
- `docs/`: mediderma-ai, unicore-birthday-cream 기획 문서. `docs/game-dev/`는 PR #71 브랜치에만 있음.
## 데이터 계층
- Firestore `users/{uid}`(rpBalance, 소유자 쓰기 필드 제한 없음), `posts`, `market`. 규칙 `firestore.rules`(보호 파일).
## 서버 코드
- `src/app/api/*/route.ts` 5개 중 4개 목업. `api/rp`는 인증 없이 rpBalance 증가 시도(규칙상 실패).
## 빌드·배포
- Vercel. `vercel.json`·`.firebaserc`·`.env*`·`firestore.rules`는 보호 파일. 배포 문서는 `DEPLOYMENT.md` 하나만(나머지 4종은 중복 사본).

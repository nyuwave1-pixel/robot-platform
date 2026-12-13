# PROJECT_OVERVIEW — robot-platform
- 무엇: AI 로봇·피지털 플랫폼(로봇 카탈로그, 마켓, 포럼, 리더보드, RP) + 하위 앱 3개 + GAME DEV LAB(미병합 PR #71).
- 공개 주소 / 배포: Vercel `robot-platform-parkjong-s-projects.vercel.app`. 공개 경로는 airobotverse- `vercel.json` rewrite로 `www.airobotphysical.com/robot-platform/*`(2026-12-13 200 확인). 프로덕션 배포는 사용자에게 묻는다.
- 스택: Next.js 15 + React 19 + Tailwind, Firebase(Spark) 프로젝트 `robot-platform-unicore`. `npm run dev`(3001) / `build` / `lint`.
- 계정·DB·재화: Firebase Auth + Firestore(`users`, `posts`, `market`). RP 필드가 `rpBalance`(코드)와 `rpPoints`(문서·types)로 갈림. 메인 RP 원장은 airobotverse- 쪽이며 이 저장소는 원장이 아니다.
- 다른 저장소와의 관계: airobotverse-가 rewrite로 노출. bitpark-portal이 `docs/game-dev/bitpark/feed.json`을 읽는다(현재 PR #71 브랜치에만 있음). 하위 앱 mediderma-lounge(BEAUTY LIFE)는 BIT PARK SDK postMessage 사용.
- 읽을 문서 순서: CLAUDE.md → 이 파일 → KNOWN_ISSUES → 작업 영역 문서(`ARCHITECTURE.md` 컬렉션, `docs/mediderma-ai/`, `docs/unicore-birthday-cream/`). 전체 비교는 `../airobotverse-/docs/architecture/`.

# 게임 개발 인수인계 — 어느 PC에서든 이어서 하기

마지막 갱신: 2026-11-25 · 작업 브랜치 `claude/relaxed-ramanujan-83okpi` (초안 PR #31, `main` 미병합)

이 문서 하나로 "지금 어디까지 왔고, 다른 PC에서 무엇부터 하면 되는지" 알 수 있게 합니다.
누가 어떤 파일을 고치는 중인지는 [STUDIO_HUB.md](STUDIO_HUB.md), 새 PC 설치는 [NEW_PC_SETUP.md](NEW_PC_SETUP.md).

## 1. 받기 (처음 한 번)
| 무엇 | 방법 |
|---|---|
| 이 저장소만 | `gh repo clone nyuwave1-pixel/robot-platform` → `git checkout claude/relaxed-ramanujan-83okpi` → `cd apps/special-soldier && npm ci` |
| **게임 전부 + BIT PARK 포털** | `gh repo clone nyuwave1-pixel/bitpark-portal C:\개발\bitpark-portal` → `scripts\setup.ps1` (macOS·Linux `bash scripts/setup.sh`). 게임 33종 저장소가 옆 폴더로 받아지고 설치됨. 목록: bitpark-portal `content/workspace.json`, 설명: bitpark-portal `docs/WORKSPACE.md` (PR #1 병합 후) |
| 설치 없이 | GitHub Codespaces (`.devcontainer/`) |
| 클라우드 세션 | 환경 `robot-platform` (설치 스크립트가 `pip install bpy==5.3.0` + `npm ci`) |

매일 시작: `git pull` (포털 폴더에서는 `npm run ws:status` → `npm run ws:pull` 로 모든 게임 저장소 한 번에).

## 2. 현재 상태
| 영역 | 위치 | 상태 | 확인 방법 |
|---|---|---|---|
| SPECIAL SOLDIER 웹 | `apps/special-soldier` | **v0.23**: 캠페인 5미션 + BOOT CAMP, 순서 자유 목표(미션 02·03), 정보 아이템 15개, 온라인 멀티(1v1·최대 15v15), HUD 표시 설정, 브리핑 작전 지도, 헬기 도어 거너(미션 05), **한국어 인터페이스**(설정 → 언어), **HOLDOUT 웨이브 생존 모드**(비행장 착륙장, 다섯 웨이브마다 규칙 변화, 보급 상자·박격포, 웨이브마다 오르는 가격, 전용 CC0 효과음, 한국어) | `npm test`(33), `node tests/e2e.mjs`(66), `CAMPAIGN_ONLY=1 node tests/e2e.mjs`(17), `node tests/mp.mjs`, `MP=supabase node tests/mp.mjs`, `node tests/mp-load.mjs`, `node tests/holdout.mjs`(27), `node tests/holdout-ko.mjs`(12) |
| 멀티 전용 서버 | `apps/special-soldier/server` | 코드·Docker·Fly.io 설정 완료, **인터넷에 아직 안 올림** | `npm run mp:server` → `ws://localhost:8787/health` |
| Unity판 | `apps/unity-studio` | **캠페인 미션 01–05 전부 이식**(웹 미션·구조물과 자동 대조), 브리핑·진행 저장·다음 미션(N)·일시정지 메뉴 미션 목록, 장갑차·보안 카메라·보스·헬기 탈출, 병사 애니메이션(Quaternius UAL), 공용 섬 지형·식생(GPU 인스턴싱), WebGL 빌드. 미션 인트로 컷신(M01 보트 포함)·분대원 SQUAD 07·전술 장비(야간투시·열상·드론 등). **M01·애니메이션은 PC 확인 완료, M02–M05·캠페인 흐름·장비·인트로는 PC 확인 대기(PC Unity 세션 보관됨 — 다시 열어야 함)**. 웹 v0.23 미션 05 문사수 장면도 이식(아웃트로 카메라 제외). HOLDOUT 은 규칙·가격만 `Core/Holdout.cs`(웹 대조 테스트), 플레이 부분은 PC 요청(STUDIO_HUB) | [UNITY_SETUP.md](UNITY_SETUP.md), `dotnet test "apps/unity-studio/CoreTests~"`(Unity 없이 320개), `run-batch.ps1` (Windows + Unity 라이선스), `?mission=m01…m05` |
| 공용 섬 | `apps/special-soldier/src/world/{terrain,vegetation}.js` | 웹이 원본, Unity가 같은 결과(픽스처 테스트) | 바꾼 뒤 `gen-terrain-fixture.mjs`·`gen-vegetation-fixture.mjs` → `dotnet test "apps/unity-studio/CoreTests~"` |
| 공개 사이트 | https://special-soldier.vercel.app | v0.20 표시 중. v0.21–v0.22는 Vercel 하루 배포 한도로 대기 → 11/26 09:12 UTC 자동 재배포 예약 | 사이트 메뉴 하단 버전 |
| airobotphysical.com | 저장소 `airobotverse-` | `/games/play/special-soldier/` + GAME DEV LAB 섹션 (PR #3 병합, 운영 반영) | 미션 완료 시 RP 적립(`game_result` postMessage) |
| BIT PARK 포털 | 저장소 `bitpark-portal` | GAME DEV LAB 피드 읽음. 모든 게임 작업 공간(`npm run ws:*`) PR #1 | 이 저장소 `docs/game-dev/bitpark/feed.json` — 게임 바꾼 뒤 `node tools/portal/export-bitpark-feed.mjs` |

## 3. 다음 할 일 (우선순위)
1. **결정 필요**: PR #31을 `main`에 병합할지 (코드 테스트는 통과, Vercel 쪽 실패는 배포 한도·다른 프로젝트).
2. **결정 필요**: 멀티 전용 서버 호스팅(Fly.io·Render·Railway 계정) — 공개 15v15에 필요. 그 전까지 공개 사이트는 Supabase 방식(최대 8명 권장).
3. 장르 벤치마크 로드맵(§10.3)은 v0.23으로 모두 완료. 다음 후보: 번역 검수(사람), 사람 플레이 테스트, 멀티 서버 호스팅.
4. 사람 플레이 테스트(실제 GPU·인터넷 2인 대전) — 자동 테스트는 SwiftShader·로컬에서만 함.
5. PC: 배포용 IL2CPP 빌드 `SliceBuilder.BuildReleaseIl2Cpp` 첫 실행(지금 Windows 빌드는 Mono 라 코드가 쉽게 역분석됨). 배경은 `UNITY_COMMUNITY_LESSONS.md`.
6. HOLDOUT 필드 모드·조합(웹): 완료 — `node tests/holdout.mjs` 27/27 PASS(클라우드, 2026-12-07; 모드 구매 3개 + 조합 발동 2개 확인 포함). 규칙: `src/config/fieldmods.js`, 단위 테스트 `tests/fieldmods.test.mjs`. 남은 것: PC에서 직접 플레이해 가격·효과 체감 밸런스 확인.
7. Unity 다음 작업 목록(PC/클라우드 구분, 우선순위): `docs/game-dev/unity-aaa/pipeline/DEVELOPMENT_ROADMAP.md` "Next order of work" 표.
8. 막힌 것: Gemini 키(400), Flow 영상, PC 원격 연결 없을 때의 Unity 작업.

## 4. 규칙 (요약)
- 작업 전 `git pull`, 끝나면 push. 다른 세션과 겹치는 파일은 STUDIO_HUB "작업 중" 표에 먼저 적기.
- 에셋은 무료·라이선스 대장과 같은 커밋 (`free-asset-pipeline` 스킬).
- SPECIAL SOLDIER 웹은 Three.js 유지, Unity는 별도 판.
- 비밀값(API 키)은 저장소·채팅에 넣지 않음 — 클라우드 환경의 Network secrets 또는 PC 환경 변수.
- `dist/`를 테스트 도중에 다시 빌드하지 않기 (E2E가 깨짐).

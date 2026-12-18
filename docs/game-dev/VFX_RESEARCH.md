# VFX 스킬·라이브러리 조사 (2026-12-04)

대상: GAME DEV LAB 게임 7종 — 번들러 없는 순수 ES 모듈. DOM 렌더링(ROGUE LEGENDS, HEARTHVALE, ARENA TACTICS),
Canvas 2D(BEAT LAB, TURBO LAP, RIFTWARD), three.js(SURVIVAL WORLD). Unity 프로젝트(apps/unity-studio)는 이번 범위가 아닙니다.

## 평가

| 저장소 | 내용 | 라이선스·상업 이용 | 우리 스택 호환 | 결정 |
|---|---|---|---|---|
| Xyloforge/claude-game-skills (`game-detail-bar`) | 장르 무관 게임 완성도 기준. SKILL.md 659줄 + 장르 가이드 8개 + reference.md(수치 예시) + `scripts/phone_perf.mjs`(Playwright·CPU 스로틀로 프레임 시간·캔버스 호출 측정) | MIT, 상업 이용 가능(저작권 표시 유지) | 엔진 무관 문서 → 완전 호환. 의존성 없음(스크립트만 Playwright, 이미 설치됨) | **설치** `.claude/skills/game-detail-bar/` (원본 그대로 + LICENSE + SOURCE.md) |
| mengto/skills | 웹 디자인·랜딩 페이지·three.js 인터랙션 스킬 모음(Video to Super Prompt, Image to Code, Hover Particle Dissolve 등) | MIT | 웹 UI용. 게임 타격감·VFX 스킬 없음 | 설치 안 함 (필요 기능 없음) |
| Unity-Technologies/VisualEffectGraph-Samples | Unity VFX Graph 샘플 프로젝트 | Unity Companion License — Unity 엔진 안에서만 사용 가능 | Unity 전용(HDRP/URP + VFX Graph 패키지). 웹 게임에 쓸 수 없음 | 설치 안 함. Unity FPS 쪽에서만 참고 |
| Unity-Technologies/VFXToolbox | Unity 에디터용 이미지 시퀀서 등 VFX 도구 | Unity Companion License | Unity 에디터 전용 | 설치 안 함 |
| pixijs/particle-emitter | PixiJS 파티클 이미터 | MIT | **pixi.js 필요** — 우리 게임은 Pixi 를 안 씀. 넣으면 게임마다 렌더러가 하나 더 생김 | 설치 안 함 (지시서: 호환 안 되는 엔진 패키지 무리하게 설치 금지) |
| pmndrs/postprocessing | three.js 후처리(블룸, 색수차 등) | zlib, 상업 이용 가능 | three.js 전용 → SURVIVAL WORLD 하나만 해당, npm/번들러 전제 | 지금은 설치 안 함. SURVIVAL WORLD 에 블룸이 필요해지면 vendor/ 로 넣는 것을 검토 |

다운로드한 코드 중 실행 파일은 `phone_perf.mjs` 하나이며, 설치 전에 읽고 Playwright 구동·캔버스 호출 계측만 하는 것을 확인했습니다.

## 그래서 만든 것

외부 엔진 없이 자체 경량 FX 엔진(Canvas 2D 오버레이)을 만들었습니다. 7개 게임 렌더러가 모두 달라도 같은 코드가 위에
덧그려지므로 한 벌로 충분합니다. 설계 규칙은 Xyloforge `game-detail-bar` 의 수치(트라우마 흔들림, 0.02–0.16초
히트스톱, 파티클·숫자 상한, 풀링, DPR 상한, 플래시 초당 3회, reduced-motion, 연출용 별도 난수)를 따랐습니다.
사용법: `docs/game-dev/VFX_GUIDE.md`.

외부 라이브러리 추가: **없음**. 외부 에셋 추가: **없음** (모든 효과는 코드로 그림).

## 성능 측정 (미리보기 페이지, headless Chromium, 2026-12-04 실측)

`tools/game-lab/fx-preview/` 에서 부하 시나리오를 각 2.5초 돌리며 rAF 간격을 측정.
모바일은 CPU 4배 스로틀(Playwright `Emulation.setCPUThrottlingRate`) 기준. headless 는 vsync 60Hz 에 묶여 있어 16.7ms 가 최저값입니다.

| 환경 | 품질 | 시나리오 | 평균 ms | p95 ms | 최악 ms | 파티클 최대 |
|---|---|---|---|---|---|---|
| 데스크톱 1280×800 | high | 연속 타격 30 / 동시 처치 40 / 중첩 x20 / 연쇄 폭발 12 | 16.6 | 16.7–16.8 | 16.8 | 640(상한) |
| 폰 세로 390×844 DPR3, CPU×4 | medium | 연속 타격 | 16.7 | 16.8 | 33.3 | 320(상한) |
| 〃 | medium | 동시 처치 40 | 18.0 | 33.3 | 50.1 | 320 |
| 〃 | medium | 중첩 x20 / 연쇄 폭발 | 17.1 / 18.1 | 16.7 / 33.3 | 33.4 | 320 |
| 폰 가로 844×390 DPR3, CPU×4 | low | 4개 시나리오 | 16.6–16.7 | 16.8 | 33.4 | 120(상한) |

60초 연속 부하(1.5초마다 처치 40 + 연속 타격 30, high):
3722프레임, 평균 16.66ms, p99 16.8ms, 파티클 풀 640 상한 유지(가장 오래된 것 재사용 92,090회), 숫자 풀 40 상한 유지.
GC 후 JS 힙: 워밍업 후 1.02MB → 60초 후 1.24MB. 효과가 끝난 뒤 4초: 루프 정지, 파티클·숫자·타이머 0.

기능 확인(같은 실행): 효과 종료 후 루프 정지 ✓, `?fx=off` 에서 파티클 0 ✓, FX off 에서도 `transition()` 의 mid() 실행 ✓, 페이지 오류 0.

단위 테스트(당시 평면 엔진, 기록용): `node --test tools/game-lab/test-fx.mjs` — 이 파일은 2026-12-04 병합 결정으로 삭제됐고, 현재 `fx/` 엔진 테스트는 `node --test tools/game-lab/fx-tests/*.test.mjs`, 사본 일치 확인은 `node tools/game-lab/sync-fx.mjs --check` — 풀 재사용·상한, 플래시 초당 3회, off 동작, 히트스톱·슬로모션 시계 복귀,
전환 정리, 프리셋 완비, FX 코드에 `Math.random` 없음(게임 시드 난수 미사용) — 7/7 통과.

측정하지 못한 것: 실제 휴대폰 기기(실측은 에뮬레이션뿐), 120Hz 화면, iOS Safari.

## 게임별 적용

각 게임 연결 내용과 테스트 결과는 아래 표에 기록합니다.

> 아래 결과는 2026-12-04 평면 파일 엔진(`src/fx*.js`)으로 측정한 기록입니다. 이 7종은 지금 `src/fx/` 엔진을 씁니다(`docs/game-dev/VFX_GUIDE.md` 맨 위 결정, 사용법 `docs/game-dev/VFX_SYSTEM.md`). `fx/` 엔진에는 떠 있는 설정 패널이 없고 게임마다 품질 순환 버튼(`cycleQuality`)을 쓰므로, 마지막 줄의 "설정 패널이 아래로 열림" 수정은 `fx/` 엔진에 옮길 대상이 없습니다(lumen·nightbloom·prismine·orbit-golf 등 자체 `src/fx.js` 게임에는 이미 들어 있음).

| 게임 | 기존 효과(유지) | 추가한 FX | 실행 검증(headless Chromium, 2026-12-04) |
|---|---|---|---|
| ROGUE LEGENDS | 데미지·방어·화상 숫자, 피격 흔들림, 맵 노드 펄스, 소리 | 타격 스파크(약/보통/강, 화상=불·부패=독), 방어·에코, 적·엘리트 처치, 보스 격파 연쇄, 회복, 영웅 사망 비네트+슬로, 전투 보상, 런 클리어 꽃가루·별 | 전체 런 1회 승리(390 행동, 보스 2), 폰·low·off 결과 동일, 파티클 상한 640·60fps, 오류 0. 18/18 |
| ARENA TACTICS | 적 턴 셀 테두리·피격/치유 깜빡임·±숫자, 토스트 | 내 공격 타격·데미지 숫자·넉백·처치, 메딕 회복, 적 턴 스파크, 승리 꽃가루·별, 패배 비네트 | 미션 1–4 점수 Node 봇과 동일(S 1660/B 1420/C 950/S 1460), 폰·low·off, 오류 0. 8/8 |
| RIFTWARD | 탄 궤적, 감속 링, HP 바, 토스트 | 대포 폭발·연기·범위 링, 냉기 얼음, 화살 스파크(흔들림·히트스톱 없음), 처치·보스 격파, 누출 비네트, 웨이브 클리어, 승패 | 보스맵 7웨이브 A·127킬 — 데스크톱·폰·low·off 동일, 평균 16.7ms, 오류 0. 6/6 |
| HEARTHVALE | 작물 흔들림, 고양이, 성장 바, 토스트 | 갈기 흙, 물방울, 수확 반짝임, 판매 동전 팝업, 잠 어두워짐, 하트·4하트 레벨업, 시즌 승리 꽃가루 (흔들림 없음) | 234행동 시즌 4144점 S — 4개 조건 동일, 오류 0. 9/9 |
| BEAT LAB | 레인 빛, 판정 글자, 놓친 노트 색 | PERFECT/GREAT 스파크·링, MISS 먼지, 25콤보 글자, 클리어 꽃가루, NEW BEST (흔들림·히트스톱 없음 — 판정 타이밍 보호, 입력 처리에서는 큐에만 넣고 다음 프레임에 그림) | 64노트 곡, 데스크톱·폰 탭·low·off 모두 7774점, 판정 수 동일, 오류 0. 10/10 |
| TURBO LAP | 스키드 자국, 드리프트 빛, 부스트 불꽃, HUD | GO!, 드리프트 단계·부스트 스파크, 잔디 이탈 먼지+흔들림(충돌 규칙이 없어 이것을 충돌로), LAP 글자, BEST LAP, 결승 꽃가루, NEW RECORD | 3랩 완주 2회(P4 2:15.40), 폰·low·off 같은 속도·시간, 최악 16.8ms. 8/8 |
| SURVIVAL WORLD | 토스트, 바, 모닥불, 하늘 조명 (카메라 흔들림 없음 → 흔들림은 WebGL 캔버스에만) | 채집 스파크·고갈 드롭, 늑대 타격·데미지 숫자·처치, 피격 비네트, 플레이어 사망, 제작 보상, 새 날, 설치 먼지 | 채집·제작·늑대 4타 처치·사망 — 4개 조건 결과 동일, 오류 0. 소프트웨어 WebGL 이 느려 FX 가 자동으로 low 까지 2번 낮춤(설계대로). 8/8 |

실행 안 된 경로(정직하게): 적 메딕 회복, 포털 안 `+RP` 팝업·깃털 부활, TURBO LAP 의 BEST LAP·P1–3 꽃가루(봇이 항상 P4)와 드리프트·부스트 스파크(발생 확인 못 함), SURVIVAL WORLD 의 새 날·설치·바위/덤불 채집, HEARTHVALE 이어하기, 실제 폰·실제 GPU·게임패드.
알려진 점: RIFTWARD 는 보스가 죽는 프레임에 결과 화면이 떠서 보스 격파 연출이 결과 카드 위로 약 1초 보임(게임 흐름 미변경 원칙으로 유지). 설정 패널은 버튼이 화면 위쪽 절반에 있으면 아래로 열림(엔진에서 수정·확인).

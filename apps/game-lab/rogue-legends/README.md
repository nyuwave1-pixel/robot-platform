# ROGUE LEGENDS

오리지널 **덱빌딩 로그라이크** · 장르 게임 랩 하부 섹션 · NEXT-GEN INDIE STUDIO 첫 게임 (2026-11-27, 규칙 v2: 2막).
한국어 / English (첫 화면 버튼, 브라우저 언어로 자동) · 키보드 · 마우스 · **게임패드/Steam Deck**.
기획서: [`docs/indie-studio/GAME_DESIGN_DOCUMENTS/ROGUE_LEGENDS.md`](../../../docs/indie-studio/GAME_DESIGN_DOCUMENTS/ROGUE_LEGENDS.md)

## 실행

```bash
cd apps/game-lab/rogue-legends
python3 -m http.server 5180            # 브라우저에서 http://localhost:5180  (?seed=123&hero=arcanist&level=1 로 고정 시드)
node --test tests/*.test.mjs           # 규칙·리플레이 테스트 (설치 없음)
node tools/sim.mjs 300                 # 밸런스 시뮬레이터: 봇이 영웅·난이도별 300판
node tools/playtest-report.mjs a.json  # 테스터가 보낸 플레이 기록(첫 화면 「기록 내보내기」)을 재생해 리포트
```

## 구조

| 경로 | 내용 |
|---|---|
| `src/logic.js` | 규칙 전부(지도·전투·카드·유물·비약·적·상점·사건). 순수·결정론적 — `newRun` · `legal` · `apply` · `encode/decode` |
| `src/levels.js` | 영웅 × 난이도 6개 (BIT PARK 레벨 번호) |
| `src/verify.js` | 리플레이 검증: (seed, 행동 목록) → 결과. BIT PARK 점수 서버가 그대로 씀 |
| `src/bot.js` · `tools/sim.mjs` | 탐욕 봇과 밸런스 시뮬레이터 (게임 화면은 안 씀) |
| `src/main.js` · `src/style.css` · `src/art.js` · `src/i18n.js` | 화면(DOM·CSS), 원본 SVG 그림, Web Audio 효과음, 영어 문구(화면 전용 — 검증기는 안 읽음) |
| `src/music.js` | 생성형 배경음악(Web Audio, 파일 없음) — 지도/전투/보스 분위기, M 키로 끔 |
| 규칙 변형 | 기본 · 메아리 · 밀물 — A/B 플레이 테스트용 (`docs/indie-studio/RULE_TWISTS.md`) |
| `tools/playtest-report.mjs` | 플레이 테스트 리포트: 내보낸 기록을 규칙으로 다시 재생해 승률·끝난 위치·카드 선택률 집계 — 안내 `docs/indie-studio/PLAYTEST_GUIDE.md` |
| `src/portal.js` | airobotphysical RP(`game_result`) + BIT PARK SDK v1(`levelStart`/`levelClear` + proof) |

**저장 = 증명**: 원정은 `(seed, 영웅, 난이도) + 행동 목록`으로만 저장됩니다(localStorage). 불러올 때 행동을 다시 재생하고,
같은 목록이 포털로 가는 proof 입니다. 브라우저에서 끝까지 친 원정의 목록을 `verify.js`로 돌리면 화면과 같은 점수가 나옵니다.

## 조작

카드 클릭(대상이 여럿이면 적 클릭) · 숫자키 1–9 카드 · Tab 대상 바꾸기 · E 턴 종료 · D 덱 보기 · Esc 취소.
게임패드(표준 배치): 십자키/스틱 포커스 이동 · A 선택 · B 취소 · X 턴 종료 · Y 덱 · LB/RB 대상.

비약: Z · X · C (벨트 1–3번 칸, 겨냥하는 비약은 강조된 적에게) · 뽑을 카드 A · 버린 카드 S. 게임패드는 포커스를 비약으로 옮겨 A.

## 비약 · 받을 피해 미리보기 (0.8.0, 2026-12-12)

장르 벤치마크([`BENCHMARK.md`](BENCHMARK.md))에서 가장 큰 빈칸이던 두 가지를 넣었습니다.

- **비약(소모품)** 6종 · 벨트 3칸. 전투 중 에너지 없이 마십니다. 영웅마다 1개로 시작, 정예·보스·보물은 항상, 일반 전투는 35 %, 상점에서 1개 판매.
  나오는 비약은 시드와 진행도로 정해지고 기존 난수 흐름을 쓰지 않으므로, 비약을 안 쓴 기록은 예전과 똑같이 재생됩니다.
  기록 토큰: `f칸.대상`(사용) · `bf`(상점 구매). `legal()` 은 그대로이고 비약 행동은 `flaskActions()` 가 알려 줍니다(봇은 비약을 쓰지 않음).
- **받을 피해 미리보기**: 영웅 위에 `⚔️ 합계 → ❤️ −잃을 체력`, 죽는 턴이면 빨간 경고. `logic.js` `incoming()` 이 적 턴과 같은 순서로 계산합니다.
- **더미 보기**: 뽑을 카드(이름순) · 버린 카드 · 소멸 더미를 눌러서 확인.

확인 방법: `node --test tests/*.test.mjs` (`tests/flasks.test.mjs` 8개 포함) → 브라우저에서 `?seed=77&hero=warden` 로 열어 첫 전투에서 Z(철갑 비약 → 방어 +12), A/S, 영웅 위 피해 표시를 확인.

## 밸런스 (탐욕 봇 300판, 규칙 v2, 2026-11-27)

`node tools/sim.mjs 300` — 1막 돌파율 / 2막까지 최종 승률:

| 레벨 | 1막 돌파 | 최종 승리 |
|---|---|---|
| WARDEN 0 / ARCANIST 0 | 34% / 31% | 7% / 5% |
| 난이도 1 | 11% / 18% | 2% / 2% |
| 난이도 2 | 3% / 3% | 0% / 0% |

봇은 다음 수를 내다보지 않으므로 사람의 승률은 이보다 높아야 정상입니다. 사람 플레이 테스트 후 조정합니다.

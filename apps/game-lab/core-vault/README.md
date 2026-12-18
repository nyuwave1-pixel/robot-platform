# CORE VAULT — BIT PARK 오리지널 던전 잠입

Patch.gg에서 찾은 **MIT 던전 생성기 + CC0 해골 모델**을 엔진·재료로 쓰고, 게임 규칙·화면·조작은 새로 만든 BIT PARK 게임입니다 (2026-12-14).
출처·라이선스: [`THIRD_PARTY.md`](THIRD_PARTY.md), [`ASSET_LICENSES.md`](ASSET_LICENSES.md). 발굴 경로: bitpark-portal `docs/PATCH_GG_INTEGRATION.md`.

## 실행
```bash
cd apps/game-lab/core-vault
python3 -m http.server 5181          # http://localhost:5181
node --test tests/*.test.mjs         # 규칙 테스트 (설치 없음)
```
조작: 화면 클릭(마우스 잠금) · WASD/방향키 · Shift 달리기 · Space 또는 클릭 펄스 · M 소리 켜기/끄기. 휴대폰: 왼쪽 반 끌기 이동(멀리 끌면 달리기), 오른쪽 반 끌기 둘러보기, PULSE 버튼.

## 규칙
- 층마다 시드가 정해진 던전(같은 층 = 모든 기기에서 같은 지도). 1층 코어 3개 … 5층 7개, 파수꾼 5 … 13명(방마다 한 명씩 먼저).
- 파수꾼은 9 m 안에서 직선 시야가 열리면 쫓아옵니다. 닿으면 하트 1개(1.5초 무적, 밀려남). 하트 0 = 실패.
- 펄스(Space): 3.4 m 안 파수꾼 3초 기절, 재사용 5초.
- 코어를 다 모으면 게이트(링)가 보라색으로 열립니다. 들어가면 층 클리어.
- 점수 = (코어×100 + 남은 시간 보너스 최대 600 + 하트×150) × (1 + 0.25×(층−1)). 등급 S/A/B/C는 그 층 최고점 대비 80/62/45%.

## 구조
| 경로 | 내용 |
|---|---|
| `src/logic.js` | 규칙: 층 구성(코어·게이트·파수꾼), 걷기 판정, 시야, 점수·등급 — Node에서 테스트 |
| `src/generator.js` | 던전 생성기 (MIT, 수정 없음) |
| `src/main.js` | three.js 화면(인스턴싱 벽·바닥, 코드로 그린 돌 무늬), 파수꾼 AI·애니메이션, HUD·미니맵, 입력(키보드·마우스·터치), Web Audio |
| `src/portal.js` | 포털 다리(airobotphysical RP, BIT PARK SDK 이벤트) |

## 지금 되는 것 / 아직 안 되는 것
- 됨: 5개 층, 코어·게이트·파수꾼·펄스·하트, 점수·등급, 최고 층 기억(localStorage), 미니맵, 터치 조작, 포털 결과 전송(RP).
- 리플레이 검증: 규칙은 `src/logic.js` `stepRun`이 1/60초 고정 틱으로 돌리고, 페이지는 3틱마다 입력(이동 반 단위·달리기·펄스·방향 1024단계)을 기록해 클리어 때 proof로 보냄. `src/verify.js`가 같은 규칙으로 다시 돌려 확인(삼각함수는 `dsin`: 덧셈·곱셈만 써서 브라우저와 서버가 같은 값). 테스트 봇(`tests/bot.mjs`)이 1~5층을 모두 깨고 검증 통과, 실제 페이지(Chromium)에서 같은 입력 → 같은 proof·같은 결과 확인.
- 안 됨(다음): BIT PARK 점수 서버 등록·운영 배포(포털 PR). Safari 등 다른 엔진에서의 같은 결과는 실기기 확인 전(생성기는 원본 그대로라 Math.sin/cos 사용). 파수꾼 길찾기(지금은 직선 시야 추적), 음악, 횃불·소품 배치(생성기의 `props`·`torches` 미사용), 실제 휴대폰 기기 확인.

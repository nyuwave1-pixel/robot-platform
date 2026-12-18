# SCRAP ARENA

장르: **brawler** · 만든 날: 2026-12-18 · 상태: playable · 출처: Patch `babbler/chickenz`(MIT)의 시뮬레이션·봇을 BIT PARK 게임으로 내재화

2D 픽셀 아레나 난투. 총(권총·샷건·저격·로켓·SMG)을 줍고, 2단 점프·벽 타기로 움직이고, 상대 머리를 밟아 흔들어 떨어뜨립니다.
시드가 고정된 봇을 상대로 **먼저 3라운드를 이기면** 스테이지 클리어. 30초가 지나면 서든 데스로 벽이 좁혀집니다.

| 스테이지 | 상대 |
|---|---|
| 1 SCRAPYARD | 봇 1 (쉬움) |
| 2 TWIN TOWERS | 봇 1 (보통) |
| 3 THE CHAMP | 봇 1 (어려움) |
| 4 CROSSFIRE | 봇 2 |
| 5 FREE FOR ALL | 봇 3 |

조작: 이동 A/D·←/→ · 점프 W/↑/Space(2단) · 사격 J/X/마우스 · 일시정지 P · 소리 M · 휴대폰은 화면 버튼.
사람 기준 난이도·클리어율: **측정 전**(현재 값은 봇이 사람 자리에서 친 결과로 맞춤).

## 실행

```bash
cd apps/game-lab/scrap-arena
python3 -m http.server 5180        # 브라우저에서 http://localhost:5180
node --test tests/*.test.mjs       # 규칙·검증 테스트 (설치 없음)
node tools/build-sim.mjs --check   # Rust 시뮬레이션을 다시 빌드해 커밋된 wasm 과 같은지 확인 (cargo, wasm32 타깃, wasm-bindgen-cli 0.2.110 필요)
```

## 구조

| 경로 | 내용 |
|---|---|
| `sim-rs/` | Chickenz Rust 고정소수점 시뮬레이션(바꾸지 않음). `BUILD.json` 에 빌드 기록 |
| `src/sim/` | 빌드된 wasm(`wasm-bytes.js`, base64)·바인딩·맵·상수 |
| `src/bot.js` | 봇 AI — 시드 난수라 서버가 똑같이 다시 둘 수 있음 |
| `src/logic.js` | 스테이지·라운드 진행·입력 기록 코덱·재생 |
| `src/verify.js` | BIT PARK 점수 서버용 재생 검증기 |
| `src/main.js` | 화면(Canvas 2D)·입력·메뉴·포털 연동 |
| `tests/` | `node --test` |

## 점수 검증

클리어하면 사람의 틱별 입력(`proof.rounds`)을 보냅니다. 서버는 같은 wasm 과 같은 시드의 봇으로 모든 라운드를 다시 돌려
사람이 3승에 도달했는지, 각 라운드가 마지막 입력에서 정확히 끝나는지 확인합니다. 별(3·2·1)은 진 라운드 수(0·1·그 이상)로 서버가 정합니다.

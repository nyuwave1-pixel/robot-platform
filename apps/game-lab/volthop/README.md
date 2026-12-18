# VOLTHOP

장르: **platformer** · 만든 날: 2026-12-11 · 생성기: `tools/game-lab/new-game.mjs`

오리지널 정밀 플랫포머. 작은 번개 로봇을 문까지 데려갑니다. 달리기 · 높이 조절 점프 · 벽 미끄러짐과 벽 점프 · 수평 대시(땅에 닿거나
스프링을 밟으면 다시 충전) · 스프링 · 밟으면 무너지는 다리. 방마다 에너지 코어를 모으고, 가시나 구덩이에 닿으면 0.5초 뒤 방 처음에서 다시 시작합니다.

## 실행

```bash
cd apps/game-lab/volthop
python3 -m http.server 5184               # 브라우저에서 http://localhost:5184 (?debug=1 · ?lang=en · ?fx=off)
node --test tests/*.test.mjs              # 규칙·검증 테스트 (설치 없음)
node tools/solve-rooms.mjs                # 방을 바꾼 뒤: 풀이를 다시 찾아 tests/solutions.json 과 기준 시간 제안
```

## 규칙

- 고정 1/120초 틱, 난수 없음 — 같은 입력이면 같은 판이 됩니다.
- 조작: ←→ / A D 이동, Z · Space · ↑ · W 점프(길게 누르면 높이), X · Shift 대시(바라보는 쪽으로 수평), R 다시, P 일시정지, G 고스트, M 소리, Esc 처음 화면. 게임패드도 됩니다(아래).
  휴대폰: 화면 아래 ◀ ▶ / ⚡ ⤒ 버튼(여러 손가락 동시에). 가로 화면에서는 카메라가 방 양 끝을 버튼 바깥까지 보여 줍니다.
- 손맛 보정: 코요테 타임 0.1초(발판에서 떨어진 직후에도 점프), 점프 입력 버퍼 0.1초, 꼭대기 근처 중력 절반, 점프 키를 일찍 떼면 낮게.
- 점수 = 1000 + 코어 × 300 + 기준 시간보다 빠른 초 × 20 − 죽은 횟수 × 60(최대 600), 최소 100.
- 등급: 코어 전부 · 한 번도 안 죽음 · 기준 시간 안 = S, (코어 전부 또는 기준 시간 안) 그리고 3번까지 죽음 = A, 나머지 클리어 = B. 방 하나는 최대 5분.
- 방 10개. 기준 시간은 탐색 풀이(`src/solver.js`, 코어 전부) 시간 × 2 + 3초를 올림한 값입니다 — 모든 방이 코어를 다 모아 풀린다는 증거가 `tests/solutions.json` 입니다.
- 증명: `{ inputs: "<문자><횟수>,…" }` — 틱마다 입력 비트(왼 1 · 오른 2 · 점프 4 · 대시 8, 문자 a~p)를 연속 길이로 묶은 것.
  `src/verify.js` 가 처음부터 다시 돌려 **마지막 입력에서** 문에 들어갔는지 확인합니다(metric = 점수, **높을수록 좋음**).

## 고스트 · 게임패드 (0.8.0, `BENCHMARK.md`)

- **고스트**: 순위에 드는 클리어 중 점수가 가장 높은 판의 입력을 이 기기(`localStorage` `volthop.ghost`)에 저장하고, 다음 판에 같은 규칙으로
  다시 돌려 보라색 점선 로봇으로 함께 달립니다. HUD `👻 4.8s`, 결과 화면 "고스트보다 0.50초 빠름/느림", 방 목록 최고 시간. `G` · 첫 화면 👻 버튼으로 켬/끔.
  규칙·점수·증명은 그대로입니다(`ghostTrack` · `ghostAt` · `ghostDelta` · `beatsGhost` in `src/logic.js`). 클라우드에는 올리지 않습니다.
- **게임패드**(표준 배치): 스틱/십자키 이동 · A 점프 · X/B/RB/RT 대시 · Start 일시정지 · Back 다시 · 메뉴는 십자키로 고르고 A (`padCode` in `src/logic.js`, `pollPad` in `src/main.js`).
- 시험: `node --test tests/*.test.mjs` (`tests/ghost-pad.test.mjs`). 브라우저: 방 1을 한 번 깨고 "다시" → 고스트가 함께 달리는지, 패드를 꽂고 A 로 방을 고르는지 확인.

## 포털 연동

- airobotphysical RP: 등급 S30 · A22 · B15(`portal.result`, 방마다).
- BIT PARK: `verify-ready (not registered)` — 등록 요청은 `docs/game-dev/STUDIO_HUB.md`.
- PP 아이템(첫 화면 상점): 황금 볼트 150 · 무지개 대시 120(꾸미기) · **실드 40**(소모품 — 한 방에서 가시 한 번을 막음. 구덩이는 못 막음.
  실드를 켠 방은 연습이라 결과·증명을 보내지 않습니다. `useGameItem` ref = `방:틱`).

## 파일

| 경로 | 내용 |
|---|---|
| `src/logic.js` | 규칙(타일·이동·충돌·코어·점수·등급) — 브라우저 없이 동작 |
| `src/rooms.js` | 방 10개(문자 지도) |
| `src/verify.js`, `src/levels.js` | 리플레이 검증기, BIT PARK 레벨 목록(뒤에만 추가) |
| `src/solver.js`, `tools/solve-rooms.mjs` | 방이 풀리는지 찾는 탐색기, 풀이·기준 시간 생성 |
| `src/main.js` | 화면·입력·HUD·FX·포털·상점 |
| `tests/` | `node --test` |
| `ASSET_LICENSES.md`, `THIRD_PARTY.md` | 들여온 에셋·코드 없음(그래픽·소리는 코드로 생성) |

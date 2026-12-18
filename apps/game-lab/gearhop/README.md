# GEARHOP

장르: **platformer** · 만든 날: 2026-12-04 · 생성기: `tools/game-lab/new-game.mjs`

오리지널 2D 액션 플랫포머. 태엽 로봇이 시계탑을 오릅니다. 그림은 모두 코드로 그리고(이미지 파일 없음), 소리는 Web Audio 합성입니다.

## 실행

```bash
cd apps/game-lab/gearhop
python3 -m http.server 5180       # 또는 npx --yes serve . -l 5180 — http://localhost:5180
node --test tests/*.test.mjs      # 규칙·검증 테스트 (설치 없음)
```

조작: ←→/A D 이동 · Space/Z/↑ 점프(길게 = 높이) · ↓ 발판 아래로 · 벽에 붙어 점프 · P/Esc 일시정지 · R 다시 · G 고스트 · L 언어 · M 소리 · V 효과 단계.
게임패드(십자키/스틱, A·B 점프, Start 일시정지)와 터치 버튼(휴대폰에서 자동, `?touch=1` 로 강제)도 됩니다.

## 구조

| 경로 | 내용 |
|---|---|
| `src/logic.js` | 규칙. 위치·속도는 정수 서브픽셀(1 px = 16), 1/60 s 고정 스텝, 틱마다 입력 코드 1개(1 왼쪽 · 2 오른쪽 · 4 점프 · 8 아래). DOM·시간·난수 없음 |
| `src/maps.js` | 8개 스테이지(그리기 명령 → ASCII 행). **뒤에만 추가** — BIT PARK 가 스테이지 번호로 기록을 저장 |
| `src/verify.js` | 리플레이 검증: 입력 목록을 처음부터 다시 돌려 출구에 닿아야 통과. metric = 틱(낮을수록 좋음) |
| `src/bot.js` | 테스트 전용 탐색 봇(빔 서치). 스테이지마다 톱니 3개를 모으고 클리어할 수 있음을 실제 규칙으로 증명 |
| `src/main.js` | 메뉴·루프·입력·그리기·포털 호출 (브라우저 전용) |
| `src/game-fx.js` | 공용 FX 엔진(`src/fx/`) 연결 — 규칙이 낸 이벤트만 읽음 |
| `scripts/solve.mjs` | 스테이지 점검: 봇이 모든 스테이지를 클리어하고 verify 가 받아들이는지 |
| `tests/solutions.json` | 봇이 찾은 8개 스테이지 클리어 입력(검증 테스트가 사용) |

## 포털

- 클리어하면 `levelClear { level, stars, seconds, proof: { inputs } }`, 결과는 `game_result`(등급 S/A/B → RP). 서버가 `verify.js` 로 다시 재생해 확인합니다.
- 별: 클리어 1 + 톱니 3개 1 + 기준 시간 안 1. 등급: ★3 S · ★2 A · ★1 B.
- PP 아이템(포털 확인 창 → 서버 결제): 구리 도색 200 · 네온 잔상 150(꾸미기) · 연습 태엽 120(0.6배 속도 연습, **그 판은 시작·결과·증명을 보내지 않음**). 어떤 아이템도 규칙과 증명에 들어가지 않습니다.
- BIT PARK 등록(게임 행, 아이템 행, score 함수 `REALTIME_FPS` 에 `'gearhop': 60`)은 아직 하지 않았습니다.

## 스테이지 추가

`src/maps.js` 끝에 추가 → `node scripts/solve.mjs <id>` 로 봇이 클리어(톱니 3개)하는지 확인 → `WRITE=1 node scripts/solve.mjs` 로 `tests/solutions.json` 갱신 → `node --test tests/*.test.mjs`.

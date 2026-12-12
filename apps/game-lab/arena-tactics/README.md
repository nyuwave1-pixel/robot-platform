# ARENA TACTICS

오리지널 턴제 분대 전술(PvE). 선봉·사수·의무병 3명으로 8×8 전장에서 AI 분대와 싸우는 10개 임무(2부: 수리 공방·좁은 협곡·두 갈래 공격·감시 기계 II, 적을 고치는 수리병 등장). 확률이 없어서 같은 명령이면 언제나 같은 결과가 나오고,
그 명령 목록이 곧 저장 파일이자 BIT PARK 검증 기록입니다. 지형: 벽(이동·시야 차단), 상자(원거리 피해 −2), 고지(사거리·피해 +1).

- 실행: 정적 서버로 `index.html` · 테스트: `node --test tests/*.test.mjs`
- 규칙 `src/logic.js` · 임무 `src/levels.js`(뒤에만 추가 — BIT PARK 는 임무 번호로 기록을 저장) · 검증 `src/verify.js` (metric = 승리까지 턴, 낮을수록 좋음) · 테스트 봇 `src/bot.js`
- 포털: `src/portal.js` (RP 등급·PP 검증 클리어) + `src/shop.js` PP 꾸미기(진홍 분대 깃발 200, 야간 전장 150) — `docs/game-dev/PORTAL_ECONOMY.md`
- 조작: 아군 클릭 → 파란 칸 이동, 붉은 적 공격(의무병은 초록 아군 치료) · 적 클릭 → 다음 턴 닿는 범위 · 1–3 아군 선택 · Z 되돌리기(이번 턴) · E 턴 종료 · M 소리 끄기 · L 한국어/English — 소리는 `src/sfx.js`(Web Audio 합성)

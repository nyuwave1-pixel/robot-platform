# STARFALL

오리지널 세로 슈팅(탄막) 게임. 3개 스테이지, 스테이지마다 다단 페이즈 보스.

- 실행: 저장소 루트에서 `python3 -m http.server 8080` → `http://localhost:8080/apps/game-lab/starfall/`
- 조작: ←↑→↓/WASD 이동 · Shift 집중(느리게, 판정점 표시) · X 폭탄 · P/Esc 일시정지 · M 소리. 터치: 화면을 끌어서 이동, 오른쪽 버튼 폭탄·집중. 자동 사격.
- 규칙 `src/logic.js`: 60 Hz 고정 틱, 확률 없음(스테이지별 고정 시드 난수), Math.sin/cos 대신 자체 급수 → 어떤 JS 엔진에서도 같은 결과.
- 점수: 격추, 그레이즈(탄 스침) +20, 아이템, 보스 페이즈 돌파 보너스(빨리 깰수록 큼), 클리어 시 남은 목숨·폭탄·노미스 보너스.
- 검증 `src/verify.js`: 매 틱 입력을 런길이로 압축한 `proof.inputs` 를 처음부터 다시 돌려 점수 확인(BIT PARK, airobotphysical).
- 포털: 등급 RP(airobotphysical), levelStart/levelClear(BIT PARK), PP 아이템 — 오로라 기체·플라즈마 탄(외형), 이어하기 토큰(소모품, 이어한 판은 순위·포인트 제외).
- 효과: 공용 FX 엔진(`src/fx*.js`, 원본 `tools/game-lab/templates/common/src/`). 연기는 탄을 가리므로 쓰지 않음.
- 테스트: `npm test` — 봇이 세 스테이지를 깨고 그 입력이 검증을 통과하는지 확인.

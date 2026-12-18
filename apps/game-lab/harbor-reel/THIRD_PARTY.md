# HARBOR REEL — 제3자 코드와 출처

HARBOR REEL은 BIT PARK 오리지널 게임입니다. 화면, 게임 흐름(스테이지·제한 시간·던지기·챔질·점수), 소리(Web Audio 합성), 물고기 그림, 검증기는 새로 만들었습니다.
아래 세 파일만 원본을 **수정 없이** 가져왔습니다.

| 파일 | 원본 | 라이선스 | 무엇 |
|---|---|---|---|
| `src/tidewater/FishTable.js` | Tidewater, Dan Greenheck (DRG Software Solutions LLC) | MIT | 18종 어종 데이터(무게·가격·힘·체력·활동 시간), 가격·길이 계산 |
| `src/tidewater/Bites.js` | 〃 | MIT | 장소·시간별 입질 확률, 무게, 입질까지 걸리는 시간 |
| `src/tidewater/CatchMinigame.js` | 〃 | MIT | 줄 장력 싸움(초록 칸, 돌진, 끊김, 바늘 빠짐) |

- 받은 곳: patch.gg `blendi/tidewater`(Patch 포트), 커밋 `1a57291e2bd0ab9a03e58ba2472706bb3bb38b6b`. 원작 저장소 https://github.com/dgreenheck/tidewater (커밋 `4811ba48d795197de5621985f404e765c0b7c0ef`).
- 라이선스 전문: [`licenses/LICENSE-tidewater.txt`](licenses/LICENSE-tidewater.txt) — Copyright (c) 2026 DRG Software Solutions LLC.
- sha256(줄바꿈을 LF로 맞춘 내용 — 원본은 CRLF이고 이 저장소는 LF로 저장함. 내용은 같음. 테스트가 매번 확인): FishTable `d57d3df458aed23488b2d5b15c3ac369009afeb7f9b53d95f646b4ab50ed4b03`, Bites `c0b22e5e2ac324556950c5829007e550c51bb49cfc929be441653fa196199512`, CatchMinigame `d1d0d6e4db854bdefa5a5b40a7a4ddc210ac52f8fd2396e1c8389cca0619a4d2`.
- 원본의 그래픽 엔진, 3D 모델(Poly Haven CC0, Microsoft Rocketbox MIT), 소리(Freesound CC0), 폰트는 **쓰지 않았습니다**.
- 어종의 한국어 이름과 물고기 색은 우리가 붙였습니다(`src/logic.js` `KO`, `src/main.js` `PAL`).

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
- sha256(테스트가 매번 확인): FishTable `a65386507d31588ef2a1a389cf4625d73d961c8fb1a2c493b042acee2f75def5`, Bites `6b4937f91e6f615c5db0ccda4de13fe70a953296d98aca714d9c35fde9831461`, CatchMinigame `f3e18628b60c782daf2cd5f8a6ab888820e071789aaa390bf3494c0a2180326a`.
- 원본의 그래픽 엔진, 3D 모델(Poly Haven CC0, Microsoft Rocketbox MIT), 소리(Freesound CC0), 폰트는 **쓰지 않았습니다**.
- 어종의 한국어 이름과 물고기 색은 우리가 붙였습니다(`src/logic.js` `KO`, `src/main.js` `PAL`).

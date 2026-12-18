# Asset ledger — CORE VAULT

벽·바닥 돌 무늬는 `src/main.js`의 `stoneTexture()`가 코드로 그립니다(이미지 파일 없음). 효과음은 Web Audio 발진기로 만듭니다.
외부 에셋은 아래 두 모델뿐입니다. `free-asset-pipeline` 절차: 라이선스 확인 → 이 대장 → 게임 화면에서 확인(헤드리스 Chrome 스크린샷, 2026-12-14).

| 에셋 | 출처 | 만든 이 | 라이선스 | 받은 날 | 파일 · SHA-256 | 쓰는 곳 |
|---|---|---|---|---|---|---|
| Skeleton Minion | KayKit Skeletons (https://kaylousberg.itch.io/kaykit-skeletons). Patch가 다시 묶음(GLB, 피벗·크기 조정, KayKit Character Animations 클립 132개 추가) — `creamy/dungeon-crawler` 커밋 84255003 `assets/Skeleton_Minion.glb` | Kay Lousberg | CC0 1.0 (`licenses/CC0-1.0.txt`, GLB 안 `asset.extras.license`에도 기록) | 2026-12-14 | `assets/skeleton_minion.glb` 66fcb31eed50d1c9312644f31a8a6065f9e1555584f4ec6c556449acf1bb9c7a | 1단계 파수꾼 |
| Skeleton Warrior | 같은 팩, 같은 커밋 `assets/Skeleton_Warrior.glb` | Kay Lousberg | CC0 1.0 | 2026-12-14 | `assets/skeleton_warrior.glb` 2645ff6fb34974d6cfd01394d8d772ebc91333e45c89eaea806b96892b040fbd | 2·3단계 파수꾼 |

가져오지 않은 것: 원본의 무기 모델 중 `gothic_*`, `falchion`, `rondel_dagger`, `flanged_mace`는 출처 표기가 "게임 주인 제공"·".blend에서"뿐이라 제외했습니다.

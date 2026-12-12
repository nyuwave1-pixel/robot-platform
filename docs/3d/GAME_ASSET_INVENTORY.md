# 게임별 3D 에셋 현황 (Phase 1)

전체 목록과 상태의 원본은 `assets3d/registry.json`입니다(`node tools/asset-library/cli.mjs search`). 아래는 2026-12-12 기준 요약입니다. **승인된 에셋은 아직 0개**입니다. 승인은 사람이 이름을 남겨서 합니다.

| 게임 | 엔진 | 등록된 3D 에셋 | 상태 |
|---|---|---|---|
| SPECIAL SOLDIER (웹) | Three.js 0.170 | 섬 키트 `assets.glb` 1개(53개 모델, 104,528 삼각형) · Higgsfield 병사 7개 | 섬 키트: 미리보기 없음, 하나의 GLB라 `prop` 예산 초과 → 게임 단위 묶음으로 관리 · 병사: **약관 확인 전(Service-Terms 검토)**, 리그 없음(코드로 노드 애니메이션) |
| SPECIAL SOLDIER (Unity) | Unity 6 URP | SK_Operator, 소품 5종, FX 메시 6종, Quaternius UAL1 애니메이션 | 소품 5종 승인 가능(차단 없음) · SK_Operator: fps 필수 클립 Fire·Aim·Reload·Hit·Death 없음 · FX 메시: 미리보기 없음 |
| SURVIVAL WORLD | Three.js r170 | `survival.glb` 키트 | 미리보기 없음 |
| TEAM UP (포털) | Three.js | Quaternius Cute Animated Monsters (CC0) — 포털 저장소 | 이 라이브러리에는 아직 미등록(포털 저장소 파일) |
| 나머지 game-lab 13개 | Canvas2D / DOM | 없음(코드로 그림) | 3D 불필요 — Unity로 옮기지 않음 |

## 새로 받은 무료 모델

| ID | 이름 | 출처 | 라이선스 | 상태 |
|---|---|---|---|---|
| BP-PRP-000001 | Wooden Crate 01 | Poly Haven | CC0 | 처리 완료, 차단 없음 → 승인 대기 |
| BP-PET-000001 | Fox | Khronos glTF-Sample-Assets | CC-BY 4.0(표시 문구 기록) | 처리됐지만 차단: casual 필수 클립(Idle·Jump·Celebrate·Emote) 없음, 원본이 cm 단위라 높이 79 m |
| BP-CHR-000001 | Cesium Man | Khronos | 메시 CC-BY + **Cesium 로고 상표** | 격리(처리 거부) |

Kenney 사이트는 이 환경에서 403(봇 차단)이라 받지 못했습니다. PC에서 받아 `cli.mjs add`로 등록하면 같은 검사를 거칩니다.

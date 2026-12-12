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

## 측정값 상세 (2026-12-12, `lib/glb.mjs` · 파이프라인 manifest)

### SPECIAL SOLDIER 웹판 (`apps/special-soldier`, Three.js)

| 파일 | 크기 | 삼각형(그려지는 수) | 메시 | 재질 | 텍스처 | 높이·폭 (m) | 라이브러리 ID | 라이선스 |
|---|---|---|---|---|---|---|---|---|
| `src/assets/assets.glb` | 6.79 MB | 104,528 | 117 | 150 | 0 | 419 × 48.6 × 96 | BP-ENV-000001 | 자체 제작 |
| `soldier_hf.glb` | 1.40 MB | 16,638 | 5 | 1 | 4 × 1024² | 0.68 × 1.84 × 0.61 | BP-CHR-000002 | Higgsfield 약관 확인 필요 |
| `soldier_hf_guard.glb` | 0.97 MB | 12,486 | 5 | 1 | 4 × 768² | 1.84 m | BP-CHR-000003 | 〃 |
| `soldier_hf_assault.glb` | 0.98 MB | 12,496 | 5 | 1 | 4 × 768² | 1.84 m | BP-CHR-000004 | 〃 |
| `soldier_hf_sniper.glb` | 1.14 MB | 12,437 | 5 | 1 | 4 × 768² | 1.84 m | BP-CHR-000005 | 〃 |
| `soldier_hf_heavy.glb` | 1.01 MB | 12,454 | 5 | 1 | 4 × 768² | 1.84 m | BP-CHR-000006 | 〃 |
| `soldier_hf_elite.glb` | 0.98 MB | 12,453 | 5 | 1 | 4 × 768² | 1.84 m | BP-CHR-000007 | 〃 |
| `soldier_hf_boss.glb` | 0.99 MB | 12,336 | 5 | 1 | 4 × 768² | 1.84 m | BP-CHR-000008 | 〃 |

- 병사 GLB 에는 **뼈가 없습니다**(스킨 0, 애니메이션 0). 웹판은 코드로 자세를 만듭니다. 그래서 FPS 프로필의 필수 동작은 "다른 원천에서 온다"로 표시됩니다.
- `assets.glb` 는 한 에셋이 아니라 키트(53개 모델)라서 웹 한 에셋 예산을 넘는 게 정상입니다. 게임이 노드 이름으로 골라 씁니다.
- 원본 `blender/special_soldier_assets.blend`(1.8 MB).

### SPECIAL SOLDIER Unity판 (`apps/unity-studio`)

Blender 파이프라인 결과(`Assets/_Project/Art/Pipeline/`):

| 에셋 | LOD 삼각형 | 충돌체 | 재질 | 뼈 / 클립 | ID |
|---|---|---|---|---|---|
| SK_Operator | 2,176 / 1,088 | 없음 | 4 | 21 뼈(Humanoid) / 7 (Idle·Walk·Run·CrouchIdle·CrouchWalk·ProneIdle·Crawl) | BP-CHR-000009 |
| SM_SupplyCrate | 180 / 90 / 64 | convex | 1 | — | BP-PRP-000002 |
| SM_SteelDrum | 276 / 138 / 68 | convex | 1 | — | BP-PRP-000003 |
| SM_SandbagWall | 1,188 / 594 / 296 / 116 | mesh | 1 | — | BP-PRP-000004 |
| SM_JerseyBarrier | 28 | mesh | 1 | — | BP-PRP-000005 |
| SM_BasaltRock | 1,280 / 640 / 320 / 128 | mesh | 1 | — | BP-ENV-000003 |
| FX_MuzzleCone, FX_ShockwaveRing, FX_ShellCasing, FX_Debris{Metal,Rock,Wood} | 6–96 | 없음 | 1 | — | BP-FX-000001…6 |

- `Assets/ThirdParty/Quaternius/UAL/UAL1_Standard.fbx` 23.8 MB, CC0(동봉 License.txt) — BP-ANM-000001. Humanoid 동작 원천(U3).
- SK_Operator 에는 사격·조준·재장전 클립이 없습니다 → FPS 프로필로는 아직 승인 불가(라이브러리가 막음).

### 게임 랩 (`apps/game-lab`)

| 게임 | 엔진 | 3D 파일 | ID |
|---|---|---|---|
| survival-world | three.js r170 | `assets/survival.glb` 0.12 MB, 1,262 삼각형, 72 메시, 15 재질(자체 제작, `survival.blend`) — Unity에도 복사본 | BP-ENV-000002 |
| 나머지 13개 | Canvas 2D / DOM | 없음 | — |

### 다른 저장소 (읽기만, 이번 작업에서 파일을 옮기지 않음)

| 저장소 | 3D 파일 | 엔진 |
|---|---|---|
| bitpark-portal | `public/media/bp/3d/trophy_{gold,neon}.glb`(각 약 391 KB, 3dj.app 제작) — 상점 `trophy3d` | 포털 Three.js 장면(`store3d.js`, `community3d.js`, `podium3d.js`)은 코드로 그린 도형 |
| bitpark-portal 게임 카드 67개 | 각 게임 저장소에 있음(`content/workspace.json` 참고) | Three.js 약 38, Unity 3, Phaser 3, React/R3F 나머지 |
| airobotverse- | 없음 | 약 656개 게임, 대부분 Canvas 2D |

### 추가로 보이는 문제

- 병사 GLB 7종에 리그가 없어 다른 게임으로 재사용하려면 리그가 필요합니다(Tripo rig 또는 Blender).

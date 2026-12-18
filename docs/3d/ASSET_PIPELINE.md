# BITPARK 3D 에셋 파이프라인

모든 게임이 같은 길로 3D 에셋을 들이고, 같은 대장에서 찾습니다.

```
찾기(find/get) → 등록(add, 라이선스 판정) → 가공(process, Blender) → 미리보기(preview)
  → 사람 승인(approve --by) → 카탈로그(catalog.json) → 게임/Unity가 읽음
```

| 무엇 | 어디 |
|---|---|
| 대장(모든 에셋, 상태·라이선스·해시·측정값·버전) | `asset-library/registry.json` (`bp-asset-registry/1`) |
| 게임·Unity가 읽는 목록(전체 + 차단 사유, `shippable: true` 만 사용) | `asset-library/catalog.json` (`bitpark-3d-catalog/1`) |
| 크레딧 | `asset-library/CREDITS.md` (`cli.mjs credits --write`) |
| 원본·가공 파일 | `asset-library/AssetSource/{Original,Licensed,Generated,Processed,Approved,Rejected}/<ID>/` — Approved만 커밋 |
| 미리보기 | `asset-library/previews/<ID>.png` (커밋) |
| 라이브러리 화면(검색·필터·3D 회전/확대·동작 재생) | `node tools/asset3d/serve.mjs` → http://127.0.0.1:5320/asset-library/ |
| CLI | `node tools/asset3d/cli.mjs help` |
| 라이선스 정책 코드 | `tools/asset3d/policy.mjs` ([ASSET_LICENSE_POLICY.md](ASSET_LICENSE_POLICY.md)) |
| 프로필·예산(하나뿐) | `tools/asset3d/profiles.json` — Blender 가공기, CLI, Unity가 같이 읽음 |
| Blender 가공 | `tools/asset3d/blender/process.py` ([BLENDER_WORKFLOW.md](BLENDER_WORKFLOW.md)) |
| Unity 메뉴 | `BITPARK > Asset Manager / Import 3D Model / Character Setup / Animation Setup / Optimize Model / Build Asset Bundle` ([UNITY_INTEGRATION.md](UNITY_INTEGRATION.md)) |
| Tripo 생성 | `cli.mjs tripo estimate`, `cli.mjs tripo text ... --plan paid\|free [--dry-run]` ([TRIPO_PLAN.md](TRIPO_PLAN.md)) |

## ID

`BP-<분류>-<6자리>`. 분류: CHR 캐릭터, MON 몬스터, NPC, WPN 무기, ARM 방어구, PET, MNT 탈것(생물), VEH 차량, BLD 건물, ENV 환경, PRP 소품, ITM 아이템, FX 이펙트, ANM 애니메이션, MAT 재질, UI.
번호는 다시 쓰지 않습니다(반려·삭제된 번호도 비워 둠).

## 상태

`candidate`(찾음) → `licensed`(라이선스 통과) → `processed`(가공 끝) → `approved`(사람 승인) / `rejected`.
라이선스 근거가 없으면 `quarantine`. 승인은 반드시 사람 이름(`--by`)이 필요하고, 도구가 대신 승인하지 않습니다.

## 검사

```bash
node tools/asset3d/cli.mjs validate
```

```bash
node --test tools/asset3d/test/*.test.mjs
```

```bash
python3 tools/asset3d/blender/test_process.py
```

validate는 ID 형식·중복, 상태와 라이선스 판정의 모순, 승인자 누락, 크레딧 누락, 파일 존재와 SHA-256 변경을 검사하고 오류가 있으면 exit 1 입니다.
단, 이 체크아웃에 없는 곳의 파일은 오류가 아니라 경고입니다: 옆에 받아 두지 않은 다른 저장소(`files.x.repo`), 그리고 게임 폴더 `apps/special-soldier`·`apps/unity-studio`·`apps/game-lab`(`GAME_APPS`, main 에는 아직 없음). 그 밖의 폴더(오타 포함)나 폴더가 있는데 파일만 없으면 오류입니다.

크기(`sizeMeters`)는 `tools/asset3d/gltf.mjs` 가 GLB 를 직접 읽어 잽니다. 양자화된 위치(KHR_mesh_quantization)와
gltfpack 의 meshopt 압축(EXT_meshopt_compression, ATTRIBUTES·필터 없음)은 풀어서 재고, 풀 수 없는 형식이면
크기를 비워 두고 `boundsNote` 에 이유를 적습니다(틀린 값을 적지 않음). 다른 저장소 파일은 `<repo>:<경로>` 로 기록하고,
그 저장소를 이 폴더 옆에 체크아웃해 두면 `inspect <ID>` 로 다시 잴 수 있습니다.

미리보기(`preview`)는 Blender 로 그립니다. pip 의 `bpy` 에는 meshopt 라이브러리가 없어서 gltfpack 파일을 못 여는데,
그때는 `tools/asset3d/meshopt-unpack.mjs` 가 압축을 푼 임시 GLB 를 만들어 그것을 그립니다(디코더는 three.js 에 들어 있는
meshoptimizer 기준 디코더 — `apps/special-soldier` 에서 `npm ci` 가 되어 있어야 함).

## 다른 문서

[ASSET_LICENSE_POLICY](ASSET_LICENSE_POLICY.md) · [BLENDER_WORKFLOW](BLENDER_WORKFLOW.md) · [UNITY_WORKFLOW](UNITY_WORKFLOW.md) · [CHARACTER_STANDARD](CHARACTER_STANDARD.md) · [GAME_ASSET_GUIDE](GAME_ASSET_GUIDE.md) · [PERFORMANCE_STANDARD](PERFORMANCE_STANDARD.md) · [NEW_GAME_CHECKLIST](NEW_GAME_CHECKLIST.md) · [TRIPO_PLAN](TRIPO_PLAN.md) · [AVATAR_ECONOMY_DESIGN](AVATAR_ECONOMY_DESIGN.md)(제안, 미적용) · 조사: [EXISTING_ARCHITECTURE](EXISTING_ARCHITECTURE.md), [GAME_ASSET_INVENTORY](GAME_ASSET_INVENTORY.md), [UNITY_INTEGRATION](UNITY_INTEGRATION.md), [ASSET_MIGRATION_PLAN](ASSET_MIGRATION_PLAN.md)

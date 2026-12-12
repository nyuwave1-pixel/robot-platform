# Blender 가공

`node tools/asset3d/cli.mjs process <ID> --profile <casual|idle|mmorpg|fps|prop> [--height 1.8] [--fit-budget]`

Blender 찾는 순서: `--blender <exe>` → `BLENDER_EXE` → bpy가 깔린 python → PATH의 blender. PC 경로를 코드에 적지 않습니다.

## 하는 일

`tools/asset3d/blender/process.py` 가 기존 `apps/unity-studio/BlenderPipeline~/` 의 `pipeline.py`·`rig_pipeline.py` 를 그대로 불러 씁니다.

1. 가져오기(GLB/glTF/FBX/OBJ), 메시 합치기, 중복 정점·빈 면 정리
2. 피벗을 바닥 중앙으로, `--height` 가 있으면 그 키(m)로 스케일
3. UV가 없으면 Smart UV
4. 리그가 있으면 `process_character`(Humanoid 본 이름 매핑, 정점 영향 4개 제한, 동작 테이크 유지) + 애니메이션 포함 GLB
5. LOD(`_LOD0.._LOD2`), 충돌체(`UCX_`), 텍스처 크기 제한
6. `--fit-budget`: LOD0이 예산을 넘으면 decimate로 예산 안으로
7. 출력: `Processed/<ID>/<Name>.glb`, `.fbx`, `preview.png`, `report.json`(`bp-asset-process/1`)

## 문제로 잡는 것 (report.json의 problems)

- 메시가 없음
- LOD0 삼각형이 프로필 예산의 2배 초과(`--fit-budget` 로 해결 가능)
- 휴머노이드 프로필(mmorpg·fps)에서 CHR/NPC인데 필수 Humanoid 본이 없음

경고(warnings): 프로필이 요구하는 동작이 없음(`clipsMissing`), 본 수 초과 등.

## 프로필 (`tools/asset3d/blender/profiles.json`)

| 프로필 | 캐릭터 LOD0 삼각형 | 텍스처 | LOD | 필수 동작 | 최대 본 |
|---|---|---|---|---|---|
| casual(퍼즐·캐주얼) | 8,000 | 512 | 2 | Idle, Move, Jump, Celebrate, Emote | 40 |
| idle(방치형) | 6,000 | 512 | 2 | Idle, Move, Attack, Hit, Death | 40 |
| mmorpg | 25,000 | 2048 | 3 | Idle, Walk, Run, Attack, Skill, Hit, Death, Jump, Victory | 75, Humanoid |
| fps | 30,000 (무기 12,000) | 2048 | 3 | Idle, Walk, Run, Hit, Death + 무기 Fire, Reload | 75, Humanoid |
| prop | 기존 `budgets.json` 그대로 | | | | |

## 테스트

`python3 tools/asset3d/blender/test_process.py` (6개: OBJ 소품, 리그 GLB, Humanoid 검사, FBX 왕복, 예산 맞춤, 메시 없음). 기존 `BlenderPipeline~/test_pipeline.py` 20개도 함께 돌립니다.

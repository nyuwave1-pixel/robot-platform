# Blender 가공

`node tools/asset3d/cli.mjs process <ID> --profile <casual|idle|mmorpg|fps|prop> [--platform pc|mobile|web] [--height 1.8] [--fit-budget]`

Blender 찾는 순서: `--blender <exe>` → `BLENDER_EXE` → 기본 설치 폴더(Windows `%ProgramFiles%\Blender Foundation\Blender <버전>\blender.exe` — `tools/dev-env/versions.json` 의 고정 버전 먼저, 없으면 최신; macOS `/Applications/Blender.app`) → bpy가 깔린 python → PATH의 blender. PC마다 다른 경로를 코드에 적지 않습니다.

## 하는 일

`tools/asset3d/blender/process.py` 가 기존 `apps/unity-studio/BlenderPipeline~/` 의 `pipeline.py`·`rig_pipeline.py` 를 그대로 불러 씁니다.

1. 가져오기(GLB/glTF/FBX/OBJ), 메시 합치기, 중복 정점·빈 면 정리
2. 피벗을 바닥 중앙으로, `--height` 가 있으면 그 키(m)로 스케일(리그 캐릭터는 동작의 이동 키도 같은 비율로)
3. UV가 없으면 Smart UV
4. 리그가 있으면 `process_character`(Humanoid 본 이름 매핑, 정점 영향 4개 제한, 동작 테이크 유지) + 애니메이션 포함 GLB
5. LOD(`_LOD0.._LOD2`), 충돌체(`UCX_`), 텍스처 크기 제한
6. `--fit-budget`: LOD0이 예산을 넘으면 decimate로 예산 안으로
7. 출력: `Processed/<ID>/<Name>.glb`, `.fbx`, `preview.png`, `report.json`(`bp-asset-process/1`)

## 문제로 잡는 것 (report.json의 problems)

- 메시가 없음
- LOD0 삼각형이 프로필 예산의 2배 초과(`--fit-budget` 로 해결 가능)
- 휴머노이드 프로필(mmorpg·fps)에서 CHR/NPC인데 필수 Humanoid 본이 없음
- 캐릭터 키가 프로필 범위(`heightM`) 밖 (`--height` 로 맞춤)

경고(warnings): 프로필이 요구하는 동작이 없음(`clipsMissing`), 본 수 초과 등.

## 프로필 (`tools/asset3d/profiles.json`, Unity와 같은 파일)

캐릭터 예산은 플랫폼별입니다(`--platform`, 기본 `pc`). 캐릭터 외 분류는 `budgets.json` 에 프로필의 `budgetsByCategory` 를 덮어 씁니다.

| 프로필 | 캐릭터 삼각형 pc / mobile / web | 텍스처 pc / mobile / web | LOD | 키(m) | 필수 동작 | 최대 본 |
|---|---|---|---|---|---|---|
| casual(퍼즐·캐주얼) | 8,000 / 4,000 / 5,000 | 1024 / 512 / 512 | 2 | 0.3–2.5 | Idle, Move, Jump, Celebrate, Emote | 40 |
| idle(방치형) | 10,000 / 5,000 / 6,000 | 1024 / 512 / 512 | 2 | 0.3–3.0 | Idle, Attack, Hit, Death | 40 |
| mmorpg | 30,000 / 12,000 / 15,000 | 2048 / 1024 / 1024 | 3 | 1.6–2.0 | Idle, Walk, Run, Attack, Skill, Hit, Death, Jump, Victory | 75, Humanoid |
| fps | 40,000 / 15,000 / 20,000 (무기 12,000) | 2048 / 1024 / 1024 | 3 | 1.7–1.95 | Idle, Walk, Run, Fire, Aim, Reload, Hit, Death (+ 무기 Fire, Reload) | 75, Humanoid |
| prop | `budgets.json` 그대로 (Unity 보고용 상한 10,000 / 3,000 / 5,000) | | | | | |

## 테스트

`python3 tools/asset3d/blender/test_process.py` (9개: OBJ 소품, 리그 GLB, Humanoid 검사, 키 범위, 리그 스케일과 이동 키, 플랫폼 예산, FBX 왕복, 예산 맞춤, 메시 없음). 기존 `BlenderPipeline~/test_pipeline.py` 20개도 함께 돌립니다.

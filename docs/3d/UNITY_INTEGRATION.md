# Unity 연동 현황과 계획

## 지금 있는 것 (조사)

- Unity 6000.6.9f1, URP 17.6, VFX Graph 17.6, glTFast 6.21, Input System, AI Navigation.
- **없는 것**: Addressables, Animation Rigging. 에셋은 `Resources.Load` 로 읽습니다.
- 메뉴: `Tools/Special Soldier/Control Center`, `Pipeline/Build Animators for all characters`, `VFX/...`, `Special Soldier/Build Island Slice Scene` 등 (조사 시점에는 BITPARK 메뉴가 없었음).
- Blender 결과는 `BlenderPipeline~` 이 FBX(테이크 포함)로 내보내고, Editor 스크립트가 Humanoid/Generic 애니메이터를 만듭니다.

## 라이브러리와 잇는 방법 (BITPARK 메뉴)

- Unity는 `asset-library/catalog.json`(`bitpark-3d-catalog/1`)을 읽습니다. 모든 에셋이 승인 상태·차단 사유(`blockers`)와 함께 들어 있고, `shippable: true` 인 것만 들일 수 있습니다. 각 항목에 FBX·GLB 경로, 리그 종류, 동작 목록, 삼각형·LOD·텍스처 크기, 크레딧이 있습니다. 카탈로그는 `node tools/asset3d/cli.mjs catalog` 이 만듭니다.
- 프로필·예산은 `tools/asset3d/profiles.json`(`bitpark-3d-profiles/1`) 하나입니다. Blender 가공기와 Unity가 같은 파일을 읽습니다.
- 메뉴 코드: `apps/unity-studio/Assets/Editor/Pipeline/Bitpark/`(창·메뉴), 로직 `Assets/Scripts/Core/Pipeline/AssetLibrary.cs`, 테스트 `Assets/Tests/EditMode/AssetLibraryTests.cs`.
  - `BITPARK > Asset Manager`: 검색(분류·게임·플랫폼·승인만), 미리보기, 차단 사유, 들이기.
  - `BITPARK > Import 3D Model`: 파일을 라이브러리에 등록(`cli.mjs add`, 라이선스 판정). 처리·승인은 CLI에서 사람 이름으로.
  - `Character Setup`: 캐릭터·NPC는 Humanoid, 몬스터·펫은 Generic. 아바타가 유효한지 보고.
  - `Animation Setup`: Idle·이동 동작 반복 설정, 프로필 필수 동작 중 빠진 것 보고.
  - `Optimize Model`: `_LOD0..n` 으로 LODGroup 프리팹, 플랫폼별 화면 높이, 프로필 예산 대비 삼각형 보고.
  - `Build Asset Bundle`: 게임·분류별 AssetBundle(`AssetBundles/<target>`, 커밋하지 않음). Addressables 패키지는 넣지 않았습니다(기존 빌드에 영향 → 사용자 승인 후).
- 들일 때 `Assets/BITPARK/3D/<분류>/<ID>/` 로 **복사**하고 `<ID>.bitpark.json`(ID·라이선스·크레딧·해시)을 옆에 둡니다.
- 확인한 것(2026-12-12, 클라우드): `dotnet build UnityCompileCheck~`(Editor 코드 포함) 경고 0·오류 0, `dotnet test CoreTests~` 의 AssetLibrary 테스트 3개 통과. **창 모습과 실제 들이기·번들 빌드는 PC 확인 전**입니다(이 환경에 Unity Editor 없음).
- 메뉴 코드는 다른 세션이 `assets3d/` 용으로 만든 것을 2026-12-12 라이브러리 통합 때 이 라이브러리로 옮겼습니다.

## 원칙

- SPECIAL SOLDIER 웹은 Three.js 그대로 둡니다. Unity 판은 별도 프로젝트입니다.
- 에셋 이동은 기존 씬·프리팹 GUID를 깨지 않도록 **복사**로만 하고, 기존 `Assets/_Project/` 경로는 옮기지 않습니다.

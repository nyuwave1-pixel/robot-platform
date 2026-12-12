# Unity 연동 현황과 계획

## 지금 있는 것 (조사)

- Unity 6000.6.9f1, URP 17.6, VFX Graph 17.6, glTFast 6.21, Input System, AI Navigation.
- **없는 것**: Addressables, Animation Rigging. 에셋은 `Resources.Load` 로 읽습니다.
- 메뉴: `Tools/Special Soldier/Control Center`, `Pipeline/Build Animators for all characters`, `VFX/...`, `Special Soldier/Build Island Slice Scene` 등. BITPARK 메뉴는 없습니다.
- Blender 결과는 `BlenderPipeline~` 이 FBX(테이크 포함)로 내보내고, Editor 스크립트가 Humanoid/Generic 애니메이터를 만듭니다.

## 라이브러리와 잇는 방법 (설계)

- Unity는 `asset-library/catalog.json`(`bp-asset-catalog/1`, **승인 에셋만**)을 읽습니다. 각 항목에 FBX·GLB 경로, 리그 종류(humanoid/generic/rigid/none), 동작 목록, 삼각형·텍스처 크기, 크레딧이 있습니다.
- 계획한 메뉴 `BITPARK > Asset Manager / Import 3D Model / Character Setup / Animation Setup / Optimize Model / Build Asset Bundle` 은 **아직 만들지 않았습니다**. 이 클라우드에는 Unity Editor가 없어 컴파일·화면 확인을 할 수 없기 때문입니다(PC 확인 전).
  - Import: catalog의 FBX를 `Assets/BITPARK/3D/<분류>/<ID>/` 로 복사하고, 리그 종류에 맞게 ModelImporter(`animationType = Human`/`Generic`)를 설정.
  - Character Setup: Humanoid 아바타 검사(필수 본), 기존 `Build Animators` 와 같은 방식으로 컨트롤러 생성.
  - Optimize: LOD Group(`_LOD0..2`), `UCX_` 메시는 MeshCollider로 바꾸고 렌더러 끄기.
  - Build Asset Bundle: Addressables를 넣을지는 결정이 필요합니다(패키지 추가는 기존 빌드에 영향 → 사용자 승인 후).
- 로직(카탈로그 파싱, 리그 판정, 예산 비교)은 `Core` 에 두고 `CoreTests~` 로 PC 없이 검사합니다. Editor UI만 PC에서 확인합니다.

## 원칙

- SPECIAL SOLDIER 웹은 Three.js 그대로 둡니다. Unity 판은 별도 프로젝트입니다.
- 에셋 이동은 기존 씬·프리팹 GUID를 깨지 않도록 **복사**로만 하고, 기존 `Assets/_Project/` 경로는 옮기지 않습니다.

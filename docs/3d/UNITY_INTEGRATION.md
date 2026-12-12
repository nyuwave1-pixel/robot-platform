# Unity 연동 (Phase 1 조사 + Phase 6 구현)

## 기존

- Unity 6000.6.9f1, URP, glTFast 6.21.0. Addressables 패키지는 **없음** → 번들은 `BuildPipeline.BuildAssetBundles`로 만듭니다(Addressables를 넣을 때 같은 묶음 이름을 그룹으로 옮기면 됨).
- `BlenderModelPostprocessor`는 `Assets/_Project/Art/Pipeline`만 처리합니다. BITPARK 에셋은 `Assets/BITPARK/3D/`로 들어오고 메뉴에서 설정합니다(기존 후처리기는 건드리지 않음).

## BITPARK 메뉴 (`Assets/Editor/Pipeline/Bitpark/`)

| 메뉴 | 하는 일 | 확인 |
|---|---|---|
| Asset Manager | `assets3d/catalog-all.json` 목록·검색·분류·게임·플랫폼·승인만 필터, 미리보기, 모든 차단 사유, **승인된 것만** "Import into project" | 컴파일 확인. 창 모습은 PC 확인 전 |
| Import 3D Model | 파일·이름·분류·라이선스·출처 입력 → `cli.mjs add` 실행(라이선스 게이트 먼저). 프로젝트에 직접 넣지 않음 | 컴파일 확인 |
| Character Setup | 캐릭터·NPC는 Humanoid, 몬스터·펫은 Generic. 아바타 valid/human 결과 출력 | 컴파일 확인 |
| Animation Setup | idle/walk/run/move/crawl 루프, 프로필 필수 클립 중 빠진 것 출력 | 컴파일 확인 |
| Optimize Model | `*_LOD0..n` 자식으로 LODGroup 프리팹, 플랫폼별 화면 높이(`profiles.json`), 프로필 예산 대비 보고, UCX 렌더러 끔 | 컴파일 확인 |
| Build Asset Bundle | 들여온 에셋을 게임×분류 묶음(`bitpark/<game>/<category>`)으로 빌드. 승인이 취소된 에셋은 거부 | 컴파일 확인 |

들여올 때 `<ID>.bitpark.json`(ID·라이선스·표시 문구·게임·해시)을 같이 써서 프로젝트 안 파일이 어디서 왔는지 항상 추적됩니다.

## 테스트

- `dotnet test apps/unity-studio/CoreTests~` — `AssetLibraryTests` 3개 포함 515 통과 / 1 건너뜀(라이브 서버 테스트).
- `dotnet build apps/unity-studio/UnityCompileCheck~ -p:UnityManaged=<Unity Editor/Data/Managed>` — 에디터 코드 포함 빌드 성공.
- **PC에서 할 일**: Unity를 열어 `BITPARK` 메뉴 6개 실행, 승인된 에셋 1개 들여오기 → Optimize → 번들 빌드 → 스크린샷. 이 환경에는 Unity 에디터가 없어 창 동작은 확인하지 못했습니다.

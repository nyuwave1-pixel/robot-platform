# Unity 작업 흐름

Unity 6000.6.9f1, 프로젝트 `apps/unity-studio`. 코드: `Assets/Editor/Pipeline/Bitpark/`, `Assets/Scripts/Core/Pipeline/AssetLibrary.cs`.

## 순서

1. 저장소를 최신으로 받고 `node tools/asset-library/cli.mjs catalog --all` (카탈로그 갱신)
2. **BITPARK ▸ Asset Manager** — 검색·분류·게임·플랫폼으로 찾고, 차단 사유가 없는 승인 에셋만 "Import into project"
   → `Assets/BITPARK/3D/<분류>/<ID>/` + `<ID>.bitpark.json`
3. **BITPARK ▸ Character Setup** — 캐릭터·NPC Humanoid, 몬스터·펫 Generic. 콘솔에 아바타 결과
4. **BITPARK ▸ Animation Setup** — 루프 클립 지정, 빠진 필수 클립 목록
5. **BITPARK ▸ Optimize Model** — LODGroup 프리팹(`*_LOD` 자식), 플랫폼 예산 보고
6. **BITPARK ▸ Build Asset Bundle** — `bitpark/<게임>/<분류>` 묶음으로 `AssetBundles/<타깃>/`(커밋 안 함)
7. 새 모델 등록은 **BITPARK ▸ Import 3D Model**(라이브러리 `add`를 부름 — 프로젝트에 직접 넣지 않음)

## 폴더

`Assets/BITPARK/3D/{Characters, Monsters, NPC, Weapons, Armor, Pets, Vehicles, Buildings, Environment, Props, Items, Effects, Animations, UI}`

## 지키는 것

- 승인되지 않은 에셋은 들여오기·번들 빌드 모두 거부됩니다.
- `Library/`, `AssetBundles/`, 빌드 결과는 커밋하지 않습니다.
- API 키는 Unity 프로젝트에 넣지 않습니다(Tripo는 CLI/서버에서만).

## 확인 상태

컴파일과 Core 테스트는 이 환경에서 통과(`dotnet test CoreTests~`, `UnityCompileCheck~`). **에디터 창 동작은 PC에서 확인 전**입니다.

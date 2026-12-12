# Unity 작업 흐름

현재 상태와 설계는 [UNITY_INTEGRATION.md](UNITY_INTEGRATION.md) 에 있습니다. 요약:

1. 라이브러리에서 승인 에셋을 고릅니다(`cli.mjs search --ship --rig humanoid` 등).
2. Unity에서 `BITPARK > Asset Manager` 로 골라 들입니다. `catalog.json` 의 FBX가 `apps/unity-studio/Assets/BITPARK/3D/<분류>/<ID>/` 로 복사됩니다
   (`shippable` 이 아닌 에셋은 막힘). 메뉴 동작은 **PC 확인 전**입니다. 새 파일 등록은 `BITPARK > Import 3D Model` 또는 `cli.mjs add`.
3. ModelImporter: 리그가 humanoid면 `Human`, generic이면 `Generic`, 없으면 `None`. 스케일 1(가공에서 m 단위로 맞춤).
4. `_LOD0.._LOD2` 는 LOD Group, `UCX_` 메시는 MeshCollider(렌더러 끔).
5. 캐릭터는 기존 `Tools/Special Soldier/Pipeline/Build Animators for all characters` 방식으로 컨트롤러를 만듭니다.
6. 크레딧이 필요한 에셋은 게임의 크레딧 화면과 `ASSET_LICENSES.md` 에 같이 적습니다.

금지: Asset Store 에셋·`Library/`·빌드 결과 커밋, 기존 `Assets/_Project/` 파일 이동(GUID 깨짐), Addressables 같은 패키지 추가를 승인 없이 하는 것.

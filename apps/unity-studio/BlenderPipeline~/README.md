# BlenderPipeline~ (Blender → Unity)

`~` 로 끝나는 폴더라 Unity 는 이 안을 임포트하지 않습니다. 산출물 `exports/` 는 커밋하지 않고, Unity 에 복사된 파일(`Assets/Art/`)만 커밋합니다.

```
python3 scripts/pipeline.py build [--only SM_Crate,WP_Blade] [--no-preview] [--force]   # bpy 로 (pip install bpy==5.3.0)
blender -b --factory-startup -P scripts/pipeline.py -- build                             # 또는 Blender 로 ($BLENDER_EXE)
python3 scripts/pipeline.py process --blend props/SM_Chair.blend --name SM_Chair --category props
python3 scripts/verify_exports.py     # FBX/GLB 를 다시 읽어 LOD·콜라이더·본·클립·크기 확인
python3 scripts/sync_unity.py [--dry-run] [--prune]   # 바뀐 에셋만 Assets/Art/<Category>/<Name>/ 로 복사
```

- 바뀜 판단은 **소스 해시**(스펙 JSON + pipeline.py + .blend 바이트). Blender 의 UV 패킹과 PNG 기록이 실행마다 달라 결과 파일 해시는 못 씀.
- 이름: props `SM_`, characters `SK_`, weapons `WP_`, environments `ENV_` + PascalCase. 자식: `<Name>_LOD0..n`, `<Name>_Collider`, `Socket_*`.
- 축·단위: FBX `-Z forward, Y up`, 미터, 변환 굽기. 텍스처: `_BaseColor`(sRGB), `_Normal`, `_MetallicGloss`(R 금속, A 매끄러움), 최대 1024.
- 애드온: `addons/unity_pipeline.py` → Blender 3D 뷰 사이드바 › Unity (Check / Export to Unity).
- Unity 쪽: `Assets/Editor/Pipeline/BlenderAssetPostprocessor.cs`, 메뉴 `SPECIAL SOLDIER/Control Center`.
- 빈 폴더(characters, animations, materials, textures, simulations …)는 아티스트 .blend 와 소스 자리입니다.

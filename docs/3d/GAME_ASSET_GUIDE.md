# 게임 종류별 에셋 적용 가이드 (Phase 7, 10)

| 게임 종류 | 엔진 | 캐릭터 프로필 | 주로 쓰는 분류 | 메모 |
|---|---|---|---|---|
| MMORPG | Unity | mmorpg | CHR, MON, NPC, WPN, ARM, PET, BLD, ENV | 장비는 소켓에 붙이는 별도 모델, LOD 필수 |
| FPS | Unity / Three.js | fps | CHR, WPN, PRP, ENV, FX | 1인칭 팔은 별도, 무기는 `weapon` 경로 |
| 퍼즐·캐주얼 | 웹(Canvas/Three.js) | casual | CHR, PRP, ITM, FX | 2D 게임은 3D를 억지로 넣지 않음 |
| 방치형 | Unity / 웹 | idle | CHR, MON, PET, FX | 모바일 예산 우선 |

**웹 게임을 Unity로 다시 만들지 않습니다.** 웹은 승인된 GLB를 three.js `GLTFLoader`로 불러오고, 크레딧은 `assets3d/CREDITS.txt`를 씁니다.

## VFX / SFX 라이브러리 (Phase 10)

- VFX 메시·텍스처는 분류 `FX`로 등록(높이 검사 제외). 파티클 프리셋(Unity Shuriken / VFX Graph)은 기존 `VfxPrefabBuilder`와 `explosion-vfx`·`muzzle-vfx`·`impact-vfx` 스킬의 규칙을 따릅니다.
- 품질 단계: **PC** 풀 파티클·소프트 파티클·광원 / **모바일** 파티클 수 절반 이하, 광원 없음, 512 텍스처 아틀라스 / **웹** 모바일과 같거나 그 아래.
- SFX는 3D 라이브러리 밖이지만 같은 라이선스 정책(CC0 우선, CC-BY 표시)을 따르고, 출처를 `apps/special-soldier/docs/ASSET_LICENSES.md`에 적습니다.
- 현재 등록된 FX 메시 6개(BP-FX-000001..6)는 미리보기가 없어 승인 대기 전 단계입니다.

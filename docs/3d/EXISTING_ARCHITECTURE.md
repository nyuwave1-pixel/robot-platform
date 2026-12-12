# 기존 구조 조사 (Phase 1) — 2026-12-12

BITPARK 3D 에셋 파이프라인을 붙이기 전에 이미 있는 것을 정리했습니다. 원칙: **기존 게임·DB·사용자·포인트 시스템은 바꾸지 않고 옆에 붙인다.**

## 저장소와 역할

| 저장소 | 내용 | 3D와의 관계 |
|---|---|---|
| `robot-platform` (이 저장소) | `apps/special-soldier`(Three.js 웹 FPS), `apps/unity-studio`(Unity 6 FPS), `apps/game-lab`(웹 게임 14개), `tools/` | 3D 원본·처리·Unity 패키지가 모두 여기 |
| `bitpark-portal` | BIT PARK 포털(Vite + Three.js + GSAP, Supabase) | 계정·포인트(PP)·상점·인벤토리·관리자 콘솔·게임 SDK |

## 이미 있던 3D 도구

- **Blender 파이프라인** `apps/unity-studio/BlenderPipeline~/` (Blender 5.3 / `bpy`): 가져오기(.blend/.fbx/.glb/.gltf/.obj) → 합치기 → 검사 → 정리 → 피벗(바닥 중앙) → 스케일 → UV0/UV1 → 재질 이름 → 텍스처 한도 → LOD → UCX 충돌체 → FBX/GLB → `pipeline-manifest.json`(`ss-asset-manifest/1`). 캐릭터는 `rig_pipeline.py`(Mixamo·Rigify·Biped·CC 뼈 이름 → Humanoid, 뼈 75개·영향 4개 한도). 레시피 해시로 증분 빌드.
- **Unity 에디터** `Assets/Editor/Pipeline/`: `BlenderModelPostprocessor`(파이프라인 폴더만), `CharacterAnimatorBuilder`, `ControlCenterWindow`, `VfxPrefabBuilder` 등. Core: `AssetManifest`, `AssetRules`, `CharacterRules`, `LicenseRegistry`(`ASSET_SOURCE_REGISTRY.json`).
- **SPECIAL SOLDIER 웹**: three ^0.170, `src/assets/assets.glb`(자체 제작 53개), Higgsfield 병사 GLB 7개(약관 확인 필요), Blender 빌드 스크립트 `apps/special-soldier/tools/blender/`. 대장 `docs/ASSET_LICENSES.md`.
- **game-lab**: 대부분 Canvas2D/DOM. 3D는 `survival-world`(three r170, `assets/survival.glb`).

## 포털(bitpark-portal) — 계정·경제·아이템 (읽기만 함)

- 프로필 `public.profiles`: 아바타는 **2D WebP 프리셋**(`avatar_url` 정규식 제약), 무료 8종 + 상점 `shop_items` kind `avatar` 12종(200/300/450 PP). 바꾸기는 `profile_set_avatar` RPC만(SECURITY DEFINER, 소유 확인). 3D 아바타는 없음.
- `trophy3d`(프로필 쇼케이스 GLB, `<model-viewer>`)는 **운영 DB에만 있고 저장소 마이그레이션에 없음** — 재현 불가 상태(포털 `docs/admin/CURRENT_SYSTEM_AUDIT.md`).
- 포인트: `currencies`(PP·HEART·EVT·PREMIUM 비활성), `wallet_balances`, 추가 전용 `wallet_ledger`(멱등 키), 잔액은 `_wallet_apply` 한 함수만 씀. 상점 `shop_buy`, 장착 `equip_item`, 게임 아이템 `game_items`/`game_item_use`, 거래 `trade_*`.
- 관리자: `/admin.html` 해시 라우터, 역할·권한 `admin_can`, 모든 쓰기는 `audit_log`. **에셋 업로드·승인·스토리지 버킷 개념은 없음** — 에셋은 `public/media/...` 정적 파일.
- 게임 SDK `public/sdk/bitpark-sdk.js` v1.8.0: `getPlayer`는 닉네임·칭호 정도만 주고 **아바타·코스메틱은 게임에 전달하지 않음**.

## 이번 작업이 추가한 것

| 층 | 위치 | 하는 일 |
|---|---|---|
| 라이선스·라이브러리 | `tools/asset-library/` | 라이선스 게이트, BP ID, 등록부, Blender 처리 호출, 승인, 카탈로그, Tripo API |
| 데이터 | `assets3d/` | 등록부(`registry.json`)·원본·처리 결과·미리보기·카탈로그 |
| Unity | `Assets/Scripts/Core/Pipeline/AssetLibrary.cs`, `Assets/Editor/Pipeline/Bitpark/` | `BITPARK` 메뉴 6개 |
| 웹 미리보기 | `tools/asset-library/viewer/` | 검색·필터·회전/확대 뷰어 |

포털 DB·RPC·게임 코드는 이번에 **한 줄도 바꾸지 않았습니다.** 아바타·경제 연동은 [AVATAR_ECONOMY_DESIGN.md](AVATAR_ECONOMY_DESIGN.md)의 제안이며 사용자 승인 전에는 적용하지 않습니다.

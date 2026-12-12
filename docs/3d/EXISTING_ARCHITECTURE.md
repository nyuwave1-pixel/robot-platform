# 기존 구조 조사 (3D 에셋 파이프라인 1단계)

조사일 2026-12-12. 읽기만 했고 기존 파일은 고치지 않았습니다. 숫자는 저장소에서 직접 잰 값입니다.

## 저장소

| 저장소 | 역할 | 3D 관련 |
|---|---|---|
| `robot-platform` | 게임 개발(SPECIAL SOLDIER 웹, Unity 스튜디오, Game Lab 14종) | Three.js 게임, Unity 6, Blender→Unity 파이프라인 |
| `bitpark-portal` | BIT PARK 포털(Vite + Three.js + GSAP, Supabase, Cloudflare Worker) | TEAM UP 캐릭터 GLB 12종, 상점 3D 트로피 2종, 절차 생성 3D 장면 3개 |
| `airobotverse-` | Next.js 사이트 | 이번 작업 범위 밖(건드리지 않음) |

## robot-platform

- **SPECIAL SOLDIER (웹)**: `apps/special-soldier`, Three.js ^0.170 + Vite + Electron.
  `src/game/assets.js` 의 GLTFLoader가 `assets.glb?inline`(Blender 절차 생성 53개 모델)과 `soldier_hf*.glb`(Higgsfield 생성 7종)를 읽고, 실패하면 절차 모델로 대체합니다.
- **Unity 스튜디오**: `apps/unity-studio`, Unity 6000.6.9f1, URP 17.6, VFX Graph 17.6, glTFast 6.21.
  Addressables와 Animation Rigging은 **없습니다**(Resources.Load만 사용). 메뉴는 `Tools/Special Soldier/...`, `Special Soldier/...`, `Survival World/...` 이고 BITPARK 메뉴는 아직 없습니다.
  EditMode 로직은 `CoreTests~`(dotnet NUnit)로 PC 없이 검사합니다.
- **Blender→Unity 파이프라인**: `apps/unity-studio/BlenderPipeline~/`
  - `pipeline.py`: 가져오기·메시 합치기·정리·피벗(바닥 중앙)·스케일·UV·LOD·UCX 충돌체·텍스처 제한·FBX/GLB(WebP) 내보내기·Cycles 미리보기.
  - `rig_pipeline.py`: 캐릭터(Humanoid 본 매핑, 영향 4개 제한, 테이크 포함 FBX).
  - `budgets.json`(`ss-asset-budgets/1`): prop·hero·environment·character·weapon·vfx 예산.
  - 테스트 `test_pipeline.py` 20/20 통과(bpy 5.3, 2026-12-12).
- **Game Lab**: `apps/game-lab/` 14종. 13종은 2D 캔버스, `survival-world` 만 Three.js r170(벤더 복사본).
- **도구 버전**: `tools/dev-env/versions.json` — Blender 5.3, Unity 6000.6.9f1, Node 22, Python 3.13.
- **기존 에셋 대장**: `apps/special-soldier/docs/ASSET_LICENSES.md`, `apps/unity-studio/.../ASSET_SOURCE_REGISTRY.json`(`ss-asset-sources/1`).

## bitpark-portal

- three ^0.183.2, `@google/model-viewer` 4.4. 3D 장면 store3d·podium3d·community3d 는 코드로 만든 도형입니다(파일 에셋 없음).
- TEAM UP: `public/team-up/assets/chars/` 에 Quaternius "Cute Animated Monsters"(CC0) GLB 12종. `chars.js` 의 CHARS[12] 순서는 저장 데이터와 묶여 있어 바꾸면 안 됩니다.
- 상점 트로피 `public/media/bp/3d/trophy_{gold,neon}.glb`: 출처 기록이 "3dj.app" 뿐이고 라이선스 기록이 없습니다 → 라이브러리에서 **격리(quarantine)**.
- Supabase(`riibgvirrbcuujbsbase`): `profiles.avatar_url`(CHECK `^/media/bp/avatars/[a-z]{2,16}\.webp$`), `wallet_balances`, `wallet_ledger`(idempotency_key 유일, 추가만), `shop_items`(kind CHECK), `inventory`, RPC `shop_buy`·`_wallet_apply`·`equip_item`.
- **저장소와 DB의 차이(발견)**: 코드가 쓰는 `shop_items.kind = 'trophy3d'` 와 `profiles.showcase` 를 추가하는 마이그레이션이 저장소에 없습니다. 운영 DB에서 직접 바뀐 것으로 보이며, 3D 아바타·아이템 작업 전에 마이그레이션으로 기록해야 합니다(DB 변경이므로 사용자 승인 필요).

## 결론

- 공통 파이프라인은 **새로 만들지 않고** 기존 `BlenderPipeline~` 을 재사용하고(`tools/asset3d/blender/process.py` 가 import), 그 앞뒤(라이선스 판정, 대장, 미리보기, 카탈로그)를 추가했습니다.
- 웹 게임을 Unity로 다시 만들지 않습니다. 각 게임은 지금 엔진 그대로 `asset-library/catalog.json` 의 승인 에셋만 가져갑니다.

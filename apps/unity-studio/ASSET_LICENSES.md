# Unity 슬라이스 전용 에셋 라이선스 대장

웹 게임과 같이 쓰는 에셋(Freesound 소리, Poly Haven 사진 텍스처, Blender GLB)은 웹 게임 대장
[`apps/special-soldier/docs/ASSET_LICENSES.md`](../special-soldier/docs/ASSET_LICENSES.md)에 있습니다(웹 크레딧 화면 테스트가 그 대장을 검사함).
여기에는 **Unity 슬라이스에서만 쓰는 에셋**만 적습니다.

| 에셋 | 개수 | 라이선스 | 출처 표기 | 위치 | 받는 법 |
|---|---|---|---|---|---|
| Quaternius Universal Animation Library [Standard] (병사 애니메이션, 2026-11-25) | 1 파일(동작 43개, 9개 사용) | CC0 1.0 | 없음(작가 표기 권장: Quaternius) | `apps/unity-studio/Assets/ThirdParty/Quaternius/UAL/UAL1_Standard.fbx` + `License.txt` | `apps/unity-studio/Tools~/fetch-ual.mjs` (itch.io 무료 받기, SHA-256 검증) |
| Poly Haven HDRI 하늘 (Unity 슬라이스, 2026-11-25) | 5 | CC0 1.0 | 없음 | `apps/unity-studio/Assets/Resources/Sky/sky_*.hdr` (1K) | `apps/unity-studio/Tools~/fetch-hdris.mjs` (MD5 검증) |
| Kenney Impact Sounds 1.0 — 발소리 (2026-12-06) | 20 파일(concrete·grass·snow·wood 각 5) | CC0 1.0 | 없음(작가 표기 권장: Kenney) | `apps/unity-studio/Assets/Resources/Audio/Footsteps/footstep_*.ogg` + `License-Kenney.txt` | `apps/unity-studio/Tools~/fetch-kenney-footsteps.mjs` (SHA-256 검증, 레지스트리 id `kenney-impact-sounds`) |
| Blender 파이프라인 샘플 소품 5종 SM_SupplyCrate·SM_SteelDrum·SM_BasaltRock·SM_SandbagWall·SM_JerseyBarrier (2026-12-06) | 5 FBX | 자체 제작(코드로 생성, 외부 에셋 없음) | 없음 | `apps/unity-studio/Assets/_Project/Art/Pipeline/` | `BlenderPipeline~/run.py --samples` (`samples.py`) |
| Blender VFX 소스: 플립북 5장 T_FX_Explosion·Smoke·Fire·MuzzleFlash·Glow, 메시 6종 FX_ShockwaveRing·DebrisRock·DebrisMetal·DebrisWood·ShellCasing·MuzzleCone (2026-12-11) | 5 PNG + 6 FBX | 자체 제작(코드로 생성한 셰이더·메시, 외부 에셋 없음) | 없음 | `apps/unity-studio/Assets/_Project/Art/{VFX/Flipbooks,Pipeline/FX_*}/` | `BlenderPipeline~/run.py --vfx` (`vfx.py`) |

| 에셋 | 출처 | 작성자 | 라이선스 | 받은 날 | 검증 | 쓰임 |
|---|---|---|---|---|---|---|
| kloofendal_48d_partly_cloudy_puresky (HDRI 1K) | Poly Haven | Poly Haven | CC0 1.0 | 2026-11-25 | MD5 `c69498687e876bf68d2a8b8a62234eb9` | Unity 하늘 — 맑은 낮(day) |
| kloppenheim_06_puresky (HDRI 1K) | Poly Haven | Poly Haven | CC0 1.0 | 2026-11-25 | MD5 `995d68b1656f26452572645c0ffe898b` | Unity 하늘 — 새벽(dawn) |
| overcast_soil_puresky (HDRI 1K) | Poly Haven | Poly Haven | CC0 1.0 | 2026-11-25 | MD5 `7fbca6264f4618a787092b9e1679a578` | Unity 하늘 — 폭풍(storm) |
| belfast_sunset_puresky (HDRI 1K) | Poly Haven | Poly Haven | CC0 1.0 | 2026-11-25 | MD5 `38890f597727936a44d17a97f7f73354` | Unity 하늘 — 해 질 녘(dusk) |
| qwantani_night_puresky (HDRI 1K) | Poly Haven | Poly Haven | CC0 1.0 | 2026-11-25 | MD5 `e8691211295e505f77c8c3bdcf3055d9` | Unity 하늘 — 밤(night) |
| UAL1_Standard.fbx (Universal Animation Library [Standard], Unity용 FBX, 루트 모션 없음) | https://quaternius.itch.io/universal-animation-library (팩 소개 https://quaternius.com/packs/universalanimationlibrary.html) | Quaternius | CC0 1.0 (팩 안 `License.txt`, itch.io 페이지 "Creative Commons Zero v1.0 Universal") | 2026-11-25 | SHA-256 `21b32d912da3cb93426d974fb945e86f5b2e86970acd2ce89905e0fbf9f1dcc2` (zip `cc73fc4e495b82958207316596317a3f40b9fa38065bde1027937452da537724`) | Unity 적 병사 동작 — Idle·Walk·Jog·Sprint·Crouch Idle/Fwd·Hit Chest/Head·Death01 (`Runtime/SoldierAnimator.cs`) |

| footstep_{concrete,grass,snow,wood}_000–004.ogg (Impact Sounds 1.0) | https://kenney.nl/assets/impact-sounds (받은 곳: github.com/OmniTender-Systems/game-audio-assets `vendor/kenney/impact-sounds` @ `378269191f42`) | Kenney | CC0 1.0 (팩 안 `License.txt`) | 2026-12-06 | 파일마다 SHA-256 (`Tools~/fetch-kenney-footsteps.mjs`) | Unity 발소리 — 표면별(`Core/Audio/Footsteps.cs`). carpet 세트는 5개 중 2쌍이 같은 파일이라 제외 |

# LICENSE AUDIT — 조사 저장소 10 개

방법: 각 저장소를 `git clone --depth 1` 하여 README·LICENSE·소스를 읽음. 별·이슈 수는 이 세션에서 GitHub API 가 막혀 **확인 불가**(추측하지 않음).
분류 규칙은 `Core/Pipeline/AssetPipeline.cs` `LicenseClassifier` (EditMode 테스트 있음)와 같고, Control Center › Open Source 가 같은 규칙으로 새 저장소를 검사합니다.

| 저장소 | 마지막 커밋 | 라이선스 | 판정 | 실행 | 이번 사용 |
|---|---|---|---|---|---|
| maximilianfeix/plinkfx | 2026-11-15 | MIT 코드 + CC0 소리 | 사용 가능 | **실행함** (`npx plinkfx@0.3.0 export`) | 발소리 32 테이크 |
| soyturkardaburak/3d-asset-automation-toolkit | 2026-08-20 | MIT | 코드 사용 가능(고지) | 안 함 (Blender 5.0 바이너리 필요) | 아이디어만 |
| keijiro/VfxGraphAssets | 2025-12-04 | Unlicense | 사용 가능 | 안 함 (VFX Graph 미설치) | Phase 4 후보 |
| Unity-Technologies/VisualEffectGraph-Samples | 2024-11-19 | Unity Companion | Unity 안에서만, 통째 복사 안 함 | 안 함 (PC) | 참고만 |
| Unity-Technologies/SpaceshipDemo | 2025-10-24 | Unity Companion | 〃 | 안 함 (HDRP) | 참고만 |
| OmniTender-Systems/game-audio-assets | 2026-07-13 | MIT + CC0 팩 | 팩별 확인 후 | 안 함 | 아직 |
| TMHSDigital/Free-Game-Dev-Assets | 2026-12-05 | CC0 목록 | 링크마다 따로 확인 | — | 검색용 |
| MarsalekDesmotes/OPENSOURCE-UNITY | 2020-05-29 | Unlicense | 오래됨 | — | 안 씀 |
| gchibeni/OptiFlow | 2026-09-06 | GPL-3.0 | **학습만, 복사 금지** | 안 함 | 없음 |
| mrven/Blender-Asset-Creation-Toolset | 2026-07-29 | GPL-3.0 | **학습만, 복사 금지** | 안 함 | 없음 |

키워드 검색(“unity vfx cc0” 등)은 GitHub 검색 API 가 세션 범위 밖이라 하지 못했습니다. 비상업·불명 라이선스는 아무것도 들이지 않았습니다.

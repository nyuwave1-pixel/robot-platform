# 이번 작업으로 들인 에셋

Unity 전용 에셋 대장 본문은 [`apps/unity-studio/ASSET_LICENSES.md`](../../../apps/unity-studio/ASSET_LICENSES.md) 이고, 같은 줄을 거기에도 추가했습니다.

| 에셋 | 개수 | 출처 | 라이선스 | 받은 날 | 위치 | 재생성 |
|---|---|---|---|---|---|---|
| 발소리 (grass, mud, metal, sand, snow, stone, water, wood × 4 테이크) | 32 OGG | plinkfx 0.3.0 (npm), github.com/maximilianfeix/plinkfx @7e5f6a4 | CC0 1.0 (`LICENSE-SOUNDS`) | 2026-12-06 | `apps/unity-studio/Assets/Resources/Audio/Footsteps/` | `npx plinkfx@0.3.0 export out --variants --only footstep` → `ffmpeg -c:a libvorbis -q:a 5` |
| 파이프라인 시험 에셋 SM_Crate, SM_Barrel, ENV_Rock, WP_Blade, SK_Dummy | 5 FBX + 15 PNG + 미리보기 5 | 이 저장소 `BlenderPipeline~/scripts/pipeline.py` 가 절차적으로 생성 | 프로젝트 자체 제작 | 2026-12-06 | `apps/unity-studio/Assets/Art/` | `python3 scripts/pipeline.py build && python3 scripts/sync_unity.py` |

자갈(gravel) 발소리는 기존 Freesound 녹음(`step_gravel1-4`)을 그대로 씁니다.

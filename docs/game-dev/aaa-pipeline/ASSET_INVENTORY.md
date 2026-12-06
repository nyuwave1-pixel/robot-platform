# ASSET INVENTORY (2026-12-06)

| 종류 | 개수 | 위치 |
|---|---|---|
| 씬 | 8 | `Assets/Scenes`, `Assets/Survival` |
| FBX | 6 | UAL 애니메이션 1 (`ThirdParty/Quaternius`) + 파이프라인 5 (`Art/`) |
| GLB | 1 | 병사 (웹판과 공유) |
| 텍스처 PNG | 20 | 파이프라인 15 (BaseColor / Normal / MetallicGloss × 5) + 미리보기 5 |
| HDR 하늘 | 5 | `Resources/Sky` (Poly Haven CC0) |
| 오디오 | MP3 9 + OGG 32 | `Resources/Audio` (기존), `Resources/Audio/Footsteps` (신규 CC0) |
| 머티리얼 | 24 | 기존. 파이프라인 머티리얼은 Unity 에서 `Art/Materials/Generated/` 에 생성됨 (PC 에서 첫 임포트 때) |
| 프리팹 | 0 | 파이프라인이 `Assets/Prefabs/Generated/` 에 생성 (PC 에서 첫 임포트 때) |

## Blender 파이프라인 산출물 (bpy 5.3 실제 실행)
| 에셋 | 분류 | LOD 삼각형 | 콜라이더 | 리그 / 클립 | 텍스처 |
|---|---|---|---|---|---|
| SM_Crate | props | 204 / 102 / 50 | 볼록 껍질 | — | 512 |
| SM_Barrel | props | 428 / 214 / 106 | 볼록 껍질 | — | 512 |
| ENV_Rock | environments | 306 / 122 / 44 (고폴리 5120 → 노멀 베이크) | 볼록 껍질 | — | 512 |
| WP_Blade | weapons | 248 / 124 | 볼록 껍질 | 소켓 `Socket_Grip` | 256 |
| SK_Dummy | characters | 748 | 없음 | 본 18 / Idle Walk Run Attack HitReact Death (Footstep·AttackHit 이벤트) | 512 |

`python3 scripts/verify_exports.py` 가 FBX·GLB 를 다시 읽어 LOD 수·콜라이더·본 수·클립·스키닝·크기를 확인 → **verify: OK**.
이 5 개는 파이프라인 시험용 절차적 에셋입니다(아트 품질 목표 아님). 아티스트 .blend 는 `pipeline.py process --blend …` 로 같은 길을 탑니다.

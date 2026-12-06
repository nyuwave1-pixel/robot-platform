# PROJECT AUDIT — apps/unity-studio (2026-12-06)

클라우드 세션에서 저장소를 직접 세고 실행한 결과입니다. **Unity Editor 는 클라우드에 없어서** 씬 실행·PlayMode·빌드·프로파일은 하지 않았습니다.
이전 정밀 분석(시스템별 파일:줄)은 [`../unity-aaa/PHASE1_ANALYSIS.md`](../unity-aaa/PHASE1_ANALYSIS.md) 에 있고 여기서는 다시 쓰지 않습니다.

## 실측
- Unity `6000.6.9f1`, URP `17.6.0` (`ProjectSettings/ProjectVersion.txt`, `Packages/manifest.json`).
- `Assets/` 71 MB · C# 145 파일 · 씬 8 (IslandSlice, Mission01–05, SoldierImportTest + Survival) · 머티리얼 24 · FBX 6 · GLB 1 · HDR 5 · MP3 9 · OGG 32 (이번 추가) · 프리팹 0.
- 어셈블리: `SpecialSoldier.Core` (엔진 없음), `SpecialSoldier.Runtime`, `SpecialSoldier.Slice.Editor`, **신규** `SpecialSoldier.Pipeline.Editor`, 테스트 2.
- EditMode(Core) 테스트: **434 통과 / 1 건너뜀 / 0 실패** — `dotnet test "apps/unity-studio/CoreTests~"` 이 세션에서 실행 (이전 401 → 신규 33).
- PlayMode 테스트 18 파일: PC 전용. 마지막 PC 기록은 `docs/game-dev/HANDOFF.md`.

## 이번에 확인한 빈 곳 → 이번 작업
| 빈 곳 | 이번 작업 |
|---|---|
| Blender 에셋을 Unity 로 옮기는 자동 경로 없음 (GLB 1개를 손으로 임포트) | `BlenderPipeline~` (bpy 5.3) + `sync_unity.py` + `BlenderAssetPostprocessor` |
| 발소리 = 자갈 4 개 고정 | 표면 9종 판정(지형 레이어·물리 머티리얼·이름) + CC0 32 테이크 |
| 오디오 풀 16 개 라운드로빈 (중요한 소리가 잘릴 수 있음) | `VoiceLimiter` 우선순위·소리별 동시 수 제한 |
| 전투 음악이 적 상태에 따라 즉시 오르내림 | `MusicDirector` — 즉시 진입, 6 초 조용해야 복귀 |
| 프로젝트 상태를 볼 Editor 화면 없음 | `SPECIAL SOLDIER/Control Center` (15 탭) |

## 남은 구조적 빈 곳 (이번에 안 함)
1인칭 뷰모델·무기 애니메이션, VFX Graph (패키지 없음), 데칼, Addressables (패키지 없음), Cinemachine, 멀티플레이 — [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md).

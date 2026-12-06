# DEVELOPMENT ROADMAP — 단계별 상태 (2026-12-06)

표기: **완료(검증)** = 이 세션에서 실행해 확인 · **작성(PC 확인 전)** = 코드는 있으나 Unity 에서 아직 안 돌림 · **남음** = 안 함.

| 단계 | 상태 | 내용 / 근거 |
|---|---|---|
| 1 분석 문서 | 완료 | 이 폴더 6 문서 |
| 2 오픈소스 조사 | 완료(범위 제한) | 10 저장소 clone·LICENSE 판정, plinkfx 실제 실행. 별·이슈·키워드 검색은 API 막혀 못 함 |
| 3 Blender 자동화 | 완료(검증) | `pipeline.py` 정리·삼각화·UV·PBR 베이크·노멀 베이크·LOD·콜라이더·리그 검사·클립/이벤트·FBX/GLB·미리보기·사이드카·해시 증분. `verify_exports.py` OK. 애드온 패널: Check 검증, Export 는 Blender 바이너리 필요(PC 확인 전) |
| 3 Unity 자동 임포트 | 작성(PC 확인 전) | `BlenderAssetPostprocessor`: 임포트 설정·클립·이벤트·텍스처 타입·LODGroup·콜라이더·머티리얼·프리팹·AnimatorController, 해시로 바뀐 것만. Unity 2021 참조 DLL 로 컴파일 확인 |
| 3/10 Control Center | 작성(PC 확인 전) | `SPECIAL SOLDIER/Control Center` 15 탭, 모두 실제 동작(라이선스 fetch, Blender 실행, 검증, 통계, 빌드, 테스트, 리포트) |
| 4 VFX / 셰이더 | 남음 | 기존 `SliceFx` Shuriken + `VfxRules` 유지. VFX Graph 미설치 → PC 에서 설치 후 keijiro/VfxGraphAssets(Unlicense) 검토 |
| 5 SFX | 완료(규칙 검증) / 연결 작성(PC 확인 전) | Core `AudioRules` (표면 9, 보이스 제한·우선순위, 변주, 음악 히스테리시스, 감쇠) EditMode 테스트 통과. `SliceFx` 에 연결, CC0 발소리 32. 믹서 에셋·근/원거리 레이어는 남음 |
| 6 캐릭터 애니메이션 | 일부 | 파이프라인이 Idle·Walk·Run·Attack·HitReact·Death 클립과 컨트롤러(Speed/Attack/Hit/Dead) 생성. 실제 병사는 기존 UAL Animator 유지. 나머지 동작(점프·구르기 등) 남음 |
| 7 월드 | 남음 | 섬 지형은 웹판과 공유 규칙 그대로. 발소리 표면 판정이 지형 레이어 이름을 읽으므로 레이어 이름을 grass/sand/rock… 로 두면 바로 반영 |
| 8 게임플레이 SO | 남음 | Control Center › Gameplay Data 가 SO 목록을 보여 줌 |
| 9 렌더·최적화 | 측정 전 | [PERFORMANCE_BASELINE.md](PERFORMANCE_BASELINE.md) |
| 11 폴더 | 완료 | `BlenderPipeline~/{addons,scripts,templates,characters,environments,weapons,props,animations,materials,textures,simulations,exports}` |
| 12 자동 테스트 | 완료(EditMode) | 434/435 (1 skip). PlayMode·빌드는 PC |

## PC 에서 할 일 (순서대로)
1. `git pull` 후 Unity 열기 → 컴파일 오류 0 확인 (`SpecialSoldier.Pipeline.Editor`, `SliceFx`).
2. `Assets/Art` 임포트 확인 → `Assets/Prefabs/Generated/*` 프리팹 5 + `AC_SK_Dummy.controller` 가 생겼는지, Control Center › Blender 표가 imported · prefab 인지.
3. 섬 씬에서 걸어 보며 발소리 표면이 바뀌는지 (Control Center › SFX › `LastStepSurface`), PlayMode 테스트 전체.
4. Control Center › Performance 샘플 → Report 커밋.
5. VFX Graph / Addressables / Cinemachine 설치 여부 결정 (각각 컴파일·빌드 크기 확인).

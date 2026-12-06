# AAA 파이프라인 (Unity 6 + Blender + 오픈소스 + SFX)

2026-12-06 클라우드 세션 작업. 대상은 `apps/unity-studio` (SPECIAL SOLDIER Unity 판, 파일럿). 웹판은 Three.js 그대로.

| 문서 | 내용 |
|---|---|
| [PROJECT_AUDIT.md](PROJECT_AUDIT.md) | 현재 프로젝트 상태 (파일·테스트·패키지 실측) |
| [TECH_STACK.md](TECH_STACK.md) | 엔진·패키지·도구 버전, 설치 안 된 것 |
| [ASSET_INVENTORY.md](ASSET_INVENTORY.md) | 에셋 개수·위치, Blender 파이프라인 산출물 |
| [PERFORMANCE_BASELINE.md](PERFORMANCE_BASELINE.md) | 측정된 것만. 나머지는 "측정 전" |
| [LICENSE_AUDIT.md](LICENSE_AUDIT.md) | 조사한 10 저장소 라이선스 판정 |
| [ASSET_LICENSES.md](ASSET_LICENSES.md) · [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) · [ASSET_SOURCE_REGISTRY.json](ASSET_SOURCE_REGISTRY.json) | 이번에 들인 에셋·고지·출처 대장 |
| [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md) | 단계별 완료/남은 일, PC 에서 할 일 |

코드 위치: `apps/unity-studio/BlenderPipeline~/` (Blender 쪽), `Assets/Editor/Pipeline/` (Unity 임포트·Control Center),
`Assets/Scripts/Core/{Pipeline,Audio}/` (엔진 없는 규칙 + EditMode 테스트), `Assets/Scripts/Runtime/SliceFx.cs` (오디오 연결).

# TECH STACK

| 영역 | 사용 | 버전 | 근거 |
|---|---|---|---|
| 엔진 | Unity | 6000.6.9f1 | `ProjectSettings/ProjectVersion.txt`, `tools/dev-env/versions.json` |
| 렌더 | URP | 17.6.0 | `Packages/manifest.json` |
| 입력 / 내비 / glTF | Input System 1.20.2, AI Navigation 2.0.17, glTFast 6.21.0 | | manifest |
| 테스트 | Unity Test Framework 1.8.0 (PC), NUnit + `dotnet test` (Core, 어디서나) | .NET 8 SDK | `CoreTests~/CoreTests.csproj` |
| DCC | Blender | 5.3 (PC), `bpy` 5.3.0 (pip, 클라우드) | `versions.json`, `BlenderPipeline~/scripts/pipeline.py` |
| 오디오 생성 | plinkfx (CLI, MIT 코드 / CC0 소리) | 0.3.0 | `npx plinkfx@0.3.0 export … --variants --only footstep` |
| 변환 | ffmpeg (WAV → OGG Vorbis q5) | 시스템 | |
| 웹판 | Three.js (변경 없음) | | `apps/special-soldier` |

## 설치 안 됨 (PC 에서 패키지 설치 + 컴파일 확인 필요)
VFX Graph, Shader Graph 직접 사용 없음(간접 의존만), Animation Rigging, Cinemachine, Addressables, Timeline 패키지, Netcode 계열, FMOD/Wwise.
Control Center 의 Addressables 항목은 "미설치" 로 표시하고 아무것도 하지 않습니다.

## 경로 규칙
Blender 는 `BLENDER_EXE` → `Program Files/Blender Foundation/*/blender.exe` → macOS 기본 위치 순으로 찾고, 없으면 `python` + `bpy` 로 돌립니다.
PC 별 경로를 코드에 넣지 않습니다.

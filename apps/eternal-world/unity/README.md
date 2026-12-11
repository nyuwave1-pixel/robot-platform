# ETERNAL WORLD — Unity 3D 클라이언트 (7차, 진행 중)

웹 버전과 **같은 서버 · 같은 API · 같은 계정**을 쓰는 3D 클라이언트입니다. 서버 코드는 바꾸지 않았고
(WebGL 빌드를 `/3d/` 에서 제공하는 선택 옵션만 추가), 성장 · 보상은 지금처럼 서버만 계산합니다.
화면의 피해 숫자 · 처치는 연출이며 실제 결과는 정산(`/claim`)에서만 정해집니다.

## 상태 (정직하게)

| 항목 | 상태 |
|---|---|
| 게임 데이터 내보내기 (`npm run export:unity` → `Resources/ew_data.json`) | 완료 · 확인됨 |
| Blender 캐릭터 · 몬스터 생성 스크립트 (`Tools/blender/make_models.py`) | 작성 완료 · **작업 PC 에서 아직 실행 안 함** |
| C# 코드 (서버 연결 · 3D 월드 · 이펙트 · UI · 빌드 · 테스트) | 작성 완료 · **Unity 에서 아직 컴파일 안 함** |
| 서버 `/3d/` 정적 제공 (`UNITY_WEBGL_DIR`) | 완료 · 테스트 통과 |
| VFX Graph 에셋 | 없음 — 코드는 `Resources/VFX/<이름>` 에셋이 있고 컴퓨트 셰이더를 지원할 때만 사용. 지금은 Shuriken 파티클로 재생 |
| WebGL 에서 VFX Graph | **불가** (WebGL2 는 컴퓨트 셰이더 없음) → 웹에서는 항상 Shuriken |

작업 PC(Unity 6000.6.12f1 · Blender 5.3)가 연결되면 `Tools/setup-pc.ps1` 로 생성 · 컴파일 · 테스트 · 빌드 · 화면 캡처를 확인합니다.

## 구성

```
unity/
  EternalWorld/                 Unity 프로젝트 (Built-in 렌더 파이프라인)
    Assets/
      Resources/ew_data.json    웹과 같은 원본(shared/data.ts)에서 내보낸 데이터
      Resources/Shaders/        EW/Particle (가산·알파), EW/Toon (2단 명암 + 림)
      Resources/Models/         Blender 가 만든 FBX (hero_<직업>, mon_<몬스터>)
      Resources/Fonts/          Noto Sans KR (OFL) — setup-pc.ps1 이 내려받음
      Scripts/Data              EwData — 데이터 읽기
      Scripts/Net               EwApi · Dto — UnityWebRequest 로 서버 API 호출
      Scripts/Vfx               EwVfx · EwVfxSettings · EwFxTextures — 이펙트
      Scripts/World             WorldView — 쿼터뷰 3D 전투 · 채집 연출
      Scripts/UI                Hud · Ui · EwFont — 코드로 만든 uGUI
      Scripts/Boot              GameBoot — 시작점 (씬이 비어 있어도 자동 실행)
      Editor/EwBuild.cs         프로젝트 설정 · WebGL/Windows 빌드 (메뉴 · 배치 모드)
      Tests/EditMode            데이터 · API 파싱 · 이펙트 설정 테스트
  Tools/blender/make_models.py  기본 도형으로 저폴리 캐릭터 · 몬스터 생성 (외부 에셋 없음)
  Tools/setup-pc.ps1            작업 PC 에서 전체 과정 실행
  Builds/                       빌드 결과 (git 제외)
```

## 이펙트 (Unity VFXManager 기준)

- `VFXManager.fixedTimeStep` / `maxDeltaTime` 을 품질에 맞춰 설정 (높음 1/60 · 0.05초, 낮음 1/30 · 0.1초)
- 같은 텍스처 · 블렌드 · 중력 · 모양의 파티클은 ParticleSystem 하나(batch)에 `Emit` 으로 모아 뿌림 → 재사용
- 한동안 빈 배치는 `FlushEmptyBatches` 로 정리 (VFX Graph 쪽은 `VFXManager.FlushEmptyBatches()` 도 호출)
- 동시 파티클 상한 (높음 1200 / 낮음 300), 카메라 밖 생략, 화면 번쩍임 22% 상한, 낮음에서는 흔들림 · 번쩍임 끔
- 직업별 스킬: 워리어 베기 + 충격파, 메이지 마법탄 + 폭발, 레인저 화살, 어쌔신 X자 잔상
- 처치(연기 · 파편 · 고리 · 경험치 구슬), 레벨 업(빛기둥 · 고리 · 플레어), 채집, 보스 오라
- 화면 오른쪽 아래에 실시간 통계 (웹의 `__ewVfx()` 와 같은 항목)

## 실행

```powershell
# 작업 PC 에서 (처음 한 번)
powershell -ExecutionPolicy Bypass -File apps\eternal-world\unity\Tools\setup-pc.ps1
```

- 에디터: Unity Hub 에서 `apps/eternal-world/unity/EternalWorld` 열기 → Play (서버 주소 기본값 `http://localhost:3301`, PlayerPrefs `ew_server` 로 변경)
- 서버 없이 화면만: `EternalWorld.exe -ewDemo -ewClass mage` (보상 · 저장 없음)
- WebGL 을 서버에서: `UNITY_WEBGL_DIR=<Builds/WebGL 경로>` 로 서버 실행 → `https://<서버>/3d/`

## 라이선스

- 모델 · 텍스처는 코드로 생성 (외부 에셋 없음)
- 글꼴: Noto Sans KR — SIL Open Font License 1.1 (라이선스 파일 함께 내려받음). OS 글꼴(맑은 고딕 등)은 재배포 금지라 사용하지 않음

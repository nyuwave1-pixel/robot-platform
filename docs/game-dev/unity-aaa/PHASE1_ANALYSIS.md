# Unity AAA FPS 고도화 — PHASE 1 프로젝트 정밀 분석

대상: `apps/unity-studio` (SPECIAL SOLDIER Unity 판). 조사일 2026-12-04, 브랜치 `claude/relaxed-ramanujan-83okpi`.
이 문서는 클라우드 세션에서 저장소 파일을 직접 읽고 쓴 것입니다. **Unity Editor 실행·플레이·빌드·성능 측정은 이 문서 작성 중 하지 않았습니다**
(클라우드에는 Unity가 없음). Editor 쪽 최근 결과는 PC 세션 기록(`docs/game-dev/UNITY_SETUP.md`)을 그대로 옮겼습니다.

## 1. 요약

- Unity **6000.6.9f1**, URP **17.6.0**, Linear 색공간, 새 Input System 전용(`activeInputHandler: 2`).
- 현재 게임은 **싱글플레이 캠페인**(섬 슬라이스 + 미션 01–05 + SURVIVAL 프로토타입). Unity 쪽 **멀티플레이 코드와 네트워크 패키지는 없음**.
- 무기·탄도·체력·적 AI 규칙은 엔진 없는 `Core`(C#, `noEngineReferences: true`)에 있고 웹 게임(Three.js)과 **같은 숫자**를 씀(생성 코드 + 대조 테스트).
- 1인칭 **무기 모델(뷰모델)이 없음**: 총구 화염은 점광원 하나, 탄도는 `LineRenderer` 하나. 무기 애니메이션·IK·VFX Graph·Animation Rigging 없음.
- 테스트: EditMode(= Core) **351/351** — 오늘 클라우드에서 `dotnet test "apps/unity-studio/CoreTests~"`로 확인(ShopCatalogTests 경로 수정 후).
  PlayMode는 PC 전용, 마지막 기록 **40/42(2 건너뜀, 실패 0)**, WebGL 23.0 MB (`UNITY_SETUP.md`/`HANDOFF.md` 2026-12-04 PC 항목).

## 2. 엔진·패키지

`apps/unity-studio/ProjectSettings/ProjectVersion.txt`: `6000.6.9f1 (8c45277fb9c5)`.

`Packages/manifest.json` 직접 의존(모듈 제외): `com.unity.ai.navigation 2.0.17`, `com.unity.cloud.gltfast 6.21.0`, `com.unity.inputsystem 1.20.2`,
`com.unity.pipeline 1.0.1`(Unity 공식 Claude/에이전트 CLI 연동), `com.unity.render-pipelines.universal 17.6.0`, `com.unity.test-framework 1.8.0`, IDE 2종.
`packages-lock.json` 간접: burst, collections, mathematics, shadergraph, test-framework.performance, profiling.core, newtonsoft-json 등.

**설치되어 있지 않음**(manifest·lock 둘 다 확인): Netcode for GameObjects / Mirror / Fish-Net / Unity Transport, **VFX Graph**(`com.unity.visualeffectgraph`),
**Animation Rigging**, Cinemachine, Addressables, Timeline 패키지(`timelinefoundation` 모듈만 있음), FMOD.
→ 이들 설치는 Editor에서 패키지를 해석·컴파일해야 하므로 **PC 단계**입니다(`Assets/Editor/StudioBootstrap.cs` `AddPackages` 경로 활용).

빌드 설정 `ProjectSettings/EditorBuildSettings.asset:8-24`: `IslandSlice`, `Mission01`–`Mission05`(모두 enabled). 테스트 씬 `SoldierImportTest.unity`는 빌드 제외.
빌드·테스트 파이프라인: `apps/unity-studio/run-batch.ps1` (init → packages → GLB import + Windows 빌드 → 슬라이스 씬 생성 → EditMode → PlayMode, `-WebGL` 선택).
WebGL 포털 연동: `Assets/Plugins/WebGL/PortalBridge.jslib` + `Runtime/PortalBridge.cs`, `PortalShop.cs`.

## 3. 시스템별 현황 (파일:줄)

| 영역 | 현재 구현 | 근거 |
|---|---|---|
| 플레이어 컨트롤러 | `CharacterController` 기반 걷기·달리기(Shift)·앉기(C/Ctrl, 높이 보간)·점프. 슬라이드·포복·볼트 없음 | `Runtime/PlayerMotor.cs:8-9, 58-67` |
| 카메라 | `cameraPivot` 피치 회전, FOV는 무기 쪽에서 ADS 보간(설정 FOV / 무기 Zoom) | `PlayerMotor.cs:16, 50-54`, `WeaponController.cs` `Update` |
| 반동 | 카메라 피치에 즉시 더하고 `_recoilDebt` 를 초당 8배로 되돌림. **무기 모델 킥과 분리되지 않음**(모델 없음), 패턴 없음(수평 무작위) | `PlayerMotor.cs:27-29, 52-53`, `WeaponController.cs` `Fire` 끝 |
| 입력 | Input System 장치 직접 폴링(`Keyboard.current`, `Mouse.current`). Input Action 에셋·리바인딩 없음, 패드 없음 | `WeaponController.cs` `Update`, `PlayerMotor.cs:58-67` |
| 무기 | `WeaponController` 히트스캔(산탄 펠릿), 슬롯 1/2/3, R 장전, V 사격 모드, 우클릭 ADS. 상태는 `Core/WeaponState.cs`(탄약·연사·점사·장전·샷건 한 발씩), 수치는 `Core/WeaponTable.g.cs` | `Runtime/WeaponController.cs`, `Core/WeaponState.cs`, `Core/WeaponStats.cs` |
| 무기 데이터 원본 | 웹 `apps/special-soldier/src/config/weapons.js` → `Tools~/gen-core-data.mjs` 가 `WeaponTable.g.cs` + `BalanceFixture.g.cs` 생성, `BalanceParityTests` 로 대조 | `Core/WeaponTable.g.cs:1`, `Tests/EditMode/BalanceParityTests.cs` |
| 탄퍼짐 | 기본/ADS 퍼짐 + 연사 블룸(최대 3.5°, 감쇠 3+2b °/s), 앉으면 −0.2°. 이동·점프 보정 없음 | `WeaponController.cs` `Fire`·`Update` |
| 피격 판정 | `Physics.Raycast` 600 m → `HitZone`(부위) 또는 `Damageable` | `WeaponController.cs` `Fire`, `Runtime/HitZone.cs:7-9` |
| 피해 | `Ballistics.DamageAt`(거리 감쇠) × `BodyMultiplier`(머리 2.6, 몸 1, 팔다리 0.72), `Damageable.ApplyDamage`, 체력 규칙 `HealthModel` | `Core/Ballistics.cs:11-25`, `Runtime/Damageable.cs:39-45`, `Core/HealthModel.cs` |
| 캐릭터 애니메이션 | 적·분대: Quaternius UAL(CC0) 투명 마네킹의 Animator(Speed/Crouch/Dead/Hit/HitHead) → 웹 병사 관절로 옮김, 없으면 절차적 포즈 `Core/SoldierPose.cs` | `Runtime/SoldierAnimator.cs:16-26, 54, 106`, `Assets/Animation/Soldier.controller`, `Editor/Slice/SoldierAnimBuilder.cs` |
| 1인칭 무기 애니메이션 | **없음**(뷰모델·손 없음) | — |
| 멀티플레이 | **Unity 없음.** 웹판은 서버 권한 JS `Authority`(`apps/special-soldier/src/net/authority.js`) — 브라우저 호스트(Supabase) 또는 `server/mp-server.mjs` WebSocket 전용 서버, 히트 클레임 검증·지연 보상 0.6 s·벽/지형 시야·수류탄·파괴 오브젝트 동기화 | 웹 `src/net/*`, `server/mp-server.mjs` |
| UI | UI Toolkit: HUD(`Hud.cs`, `HudToolkit.cs`, `UI/SliceHud.uss`), 일시정지·설정(`PauseMenu.cs`, `PauseMenu.uss`), 브리핑(`BriefingScreen.cs`), PP 상점 칸 | `Runtime/PauseMenu.cs:12-59` |
| 맵 | 웹과 공유하는 섬 지형·식생(`Core/IslandTerrain.cs`, `IslandVegetation.cs`, 픽스처 테스트), 미션 씬 5 + 슬라이스, 씬은 `Editor/Slice/SliceBuilder.cs` 가 생성 | `Scenes/*.unity` |
| VFX | `SliceFx`(코드로 만든 Shuriken 2개: 먼지/불꽃 `maxParticles 400`, 총구 점광원 0.05 s, 표면은 오브젝트 **이름**으로 추정), `ExplosionFade`, `SmokeColumn`, 트레이서 `LineRenderer` 0.04 s. VFX Graph·데칼·풀링 매니저 없음 | `Runtime/SliceFx.cs:26, 56, 82-96, 150-179`, `WeaponController.cs` `Awake`/`Fire` |
| 오디오 | `SliceFx` 의 AudioSource 풀 16개(선형 감쇠 4–140 m), 합성음 `Core/SfxSynth.cs`(무기 클래스별 총성 몸통, 장전·클릭·피격 등), CC0/Freesound 녹음 일부(`Resources/Audio`), 음악 크로스페이드. 실내/실외·반사·근/원거리 레이어 없음 | `Runtime/SliceFx.cs:20-40, 110-146`, `Core/SfxSynth.cs:16, 66-81` |
| 테스트 | EditMode 30여 파일(웹 대조 픽스처 포함), PlayMode 18 파일(미션·HUD·상점·애니메이션·탈것 방향 등) | `Assets/Tests/*`, `CoreTests~/CoreTests.csproj` |

## 4. 요청 16 단계 대비 차이

| 단계 | 현재 | 판정 |
|---|---|---|
| 1 분석 | 이 문서 | 완료(클라우드 범위) |
| 2 전문 에이전트·스킬 | `.claude/agents/fps-*.md` 12, `.claude/skills/*` 16 작성 | 작성됨(실사용 검증은 이후 작업에서) |
| 3 데이터 무기 시스템 | `WeaponStats`/`WeaponTable.g.cs`(코드 생성), ScriptableObject 없음 | 부분 — Core 데이터 모델·SO 신설 진행 중 |
| 4 건플레이 | 연사/점사/단발, ADS, 블룸, 카메라 반동·복원, 장전, 교체 | 부분 — 반동 패턴·카메라/무기 분리·이동/점프 퍼짐 없음 |
| 5 무기 애니메이션 | 없음 | 없음(뷰모델·Animation Rigging 필요) |
| 6 VFX 매니저 | `SliceFx` 단일 클래스 | 없음(레지스트리·풀·LOD·통계) |
| 7 총구·탄도 | 점광원 + 트레이서 | 부분 — 탄피·연기·표면별 데칼 없음 |
| 8 폭발·환경 | 폭발 소리·연기 기둥·페이드 | 부분 |
| 9 캐릭터·피격 | 적 Hit/HitHead/Death | 부분 — 방향별 반응·포복·슬라이드·볼트 없음 |
| 10 게임 모드 | 캠페인·서바이벌 | 웹 Authority 에 8개 경쟁 모드 규칙 완료(아래 진행 현황), Unity 쪽 없음 |
| 11 멀티·서버 권한 | Unity 없음 | 클라이언트 데이터 모델 완료(웹 프로토콜 그대로), Runtime 전송·화면 없음 |
| 12 오디오 | 풀 + 합성 | 부분 |
| 13 UI/UX | HUD·일시정지·설정·상점 | 부분 — 로비·매치메이킹·커스터마이즈 없음 |
| 14 성능 | 식생 GPU 인스턴싱(`InstancedVegetation.cs`) | 부분 — 프리셋·Addressables·측정 기록 없음 |
| 15 에디터 도구 | 씬 빌더·배치 스크립트 | 없음(FPS VFX Studio) |
| 16 QA | EditMode 351, PlayMode 40/42 | 부분 — 신규 시스템 테스트는 시스템과 함께 추가 |

## 5. 제약

- **Unity Editor는 사용자 PC에만 있음**(DESKTOP-J2TGMBL / UNINCORE). 이 클라우드 세션은 Remote Control 폴더가 `not_available` 이라 PC에 붙을 수 없음.
  따라서 컴파일(Runtime/Editor), PlayMode, 빌드, 프로파일러·프레임 측정, 패키지 설치는 **PC 세션이 `run-batch.ps1` 로 실행하고 기록**해야 합니다.
- 클라우드에서 검증 가능한 것: `Core`(엔진 없는 C#) + EditMode 테스트(`dotnet test "apps/unity-studio/CoreTests~"`, C# 9, .NET SDK 필요), 웹판 멀티 서버(`node`).
- 외부 에셋은 `free-asset-pipeline` 스킬(라이선스 대장 `apps/unity-studio/ASSET_LICENSES.md`)을 거쳐야 함. 참고 게임(CoD·BF·CF·SF·R6)의 에셋·코드는 쓰지 않음.

## 6. 백업·브랜치

작업 브랜치 `claude/relaxed-ramanujan-83okpi`(CLAUDE.md 지정). 백업은 git 이력 자체(강제 푸시 금지). 여러 세션이 같은 브랜치를 쓰므로
편집 전 `docs/game-dev/STUDIO_HUB.md` "작업 중" 표에 파일을 등록합니다. 기존 씬·데이터는 지우지 않고 새 폴더(`Core/Weapons`, `Runtime/Weapons`, `Assets/Game/VFX`)에 추가합니다.

## 7. 결정이 필요한 것

1. **Unity 멀티플레이 방식**: (A) Unity 클라이언트가 웹과 같은 WebSocket 프로토콜로 `server/mp-server.mjs`(JS Authority)에 접속 — 서버·규칙 재사용, 웹·Unity 교차 플레이 가능, Unity 쪽은 `ClientWebSocket` 전송만 필요.
   (B) Netcode for GameObjects + 전용 Unity 서버 — Unity 생태계 표준이지만 서버 규칙을 C#로 다시 써야 함. 기존 구조 존중 원칙상 **(A) 권장**, 사용자 확인 필요.
2. 1인칭 무기·손 모델 출처(CC0 팩 vs Blender 자체 제작) — 라이선스 게이트 대상.
3. VFX Graph·Animation Rigging·Cinemachine·Addressables 설치 시점(PC).

## 8. 단계별 로드맵 (검증 장소)

| 순서 | 작업 | 클라우드에서 검증 | PC에서 검증 |
|---|---|---|---|
| A | 데이터 무기 시스템: `Core/Weapons`(카테고리·반동·퍼짐·피해·ADS 프로필, `RecoilModel`, `SpreadModel`) + `WeaponDefinition` ScriptableObject | Core 단위 테스트(dotnet) | SO 컴파일·에셋 생성·`WeaponController` 연결 PlayMode |
| B | 반동 카메라/무기 킥 분리, 이동·점프·앉기 퍼짐 | Core 모델 테스트 | 조작감 플레이, 프레임 측정 |
| C | 패키지 설치(VFX Graph, Animation Rigging, Cinemachine), VFX 매니저(레지스트리·풀·LOD·통계), 표면 정의 | 순수 규칙(풀 크기·LOD 거리 선택) 테스트 | 효과 재생, 오버드로·드로콜 측정 |
| D | 뷰모델 + IK 그립, 무기별 애니메이션 프로필 | 상태기계 규칙 테스트 | 시각 확인·스크린샷 |
| E | Unity 멀티(결정 7-1 후): 전송·예측·보정, 웹 Authority 재사용 | `node` 서버 + 프로토콜 계약 테스트 | 2클라이언트 PlayMode·지연 시뮬레이션 |
| F | 경쟁 모드(TDM·FFA·S&D·점령·CTF·섬멸·훈련·커스텀), 로비 UI | 모드 규칙 테스트(서버) | UI·흐름 |
| G | 그래픽 프리셋, Addressables, 프로파일 기록, FPS VFX Studio 에디터 창 | — | 측정값 기록 |

완료 보고는 단계마다 증거(테스트 출력, PC 로그 경로, 스크린샷, 측정값)와 함께 하며, Editor에서 확인하지 않은 것은 "PC 확인 전"으로 적습니다.

## 진행 현황 (2026-12-04, 클라우드 세션)

| 단계 | 결과 | 검증 |
|---|---|---|
| Phase 1 분석 | 이 문서 | — |
| Phase 2 전문 환경 | `.claude/agents/fps-*.md` 12개, `.claude/skills/` FPS 스킬 16개 | 문서 |
| Phase 3 데이터 무기 시스템 | `Core/Weapons/`(WeaponDefinitionData·WeaponDefinitions·RecoilModel·SpreadModel·WeaponHandling), `Runtime/Weapons/WeaponDefinition.cs`(ScriptableObject), `WeaponController`·`PlayerMotor`·`Hud*` 연결 | Core: `dotnet test` 통과. **Unity 컴파일·PlayMode 미확인**(PC 요청: STUDIO_HUB "요청") |
| Phase 6–8 VFX 규칙(일부) | `Core/Vfx/VfxRules.cs`: 표면 정의, 효과 레지스트리, 품질 프리셋 예산, 거리 LOD·컬링, 풀, 폭발 타임라인, 총구 화염 가독성 규칙 | `dotnet test` 통과. 실제 이펙트 프리팹·VfxManager·VFX Graph 는 아직 없음 |
| Phase C VFX Manager 연결 (2026-12-11, 클라우드) | Unity 6000.0 스크립트 레퍼런스 `UnityEngine.VFX.VFXManager` 기준. `Packages/manifest.json`에 **`com.unity.visualeffectgraph` 17.6.0**(URP 17.6.0과 같은 버전) 추가, Runtime asmdef에 `SS_HAS_VFXGRAPH`(패키지가 있을 때만 컴파일). 새 `Core/Vfx/VfxManagerRules.cs`: 품질별 VFX 시계(`fixedTimeStep`/`maxDeltaTime` — Low 1/30 s·0.1 s, Medium~Ultra 프로젝트 기본 1/60 s·0.05 s, Cinematic 1/120 s·1/30 s; 스텝 ≤ 상한·상한 ≤ 0.25 s 검사), `FlushEmptyBatches` 시점(씬 해제·미션 끝·품질 낮춤만, 일시정지·품질 올림은 안 함), `GetBatchedEffectInfos` 요약(유휴 배치 과다·배치 안 된 인스턴스 경고). 새 `Runtime/Vfx/VfxManagerDriver.cs`: 시작 시·`SetQuality` 때 VFXManager에 값 적용, 씬 해제 때 비우기, `Report()`. URP가 `PrepareCamera`/`ProcessCameraCommand`를 이미 호출하므로 렌더링 호출은 넣지 않음(레퍼런스: HDRP·URP가 구현). | `dotnet test CoreTests~` 435 통과(새 5개), `UnityCompileCheck~`로 실제 Unity 6000.6.9f1 DLL에 대해 드라이버 컴파일 성공(경고 0). **PC 확인 전**: 패키지 내려받기·에디터 열기·PlayMode, VFX Graph 이펙트 에셋은 아직 없음. 주의: VFX Graph는 컴퓨트 셰이더가 필요해 **WebGL 빌드에서는 동작하지 않음** — WebGL은 지금처럼 Shuriken(SliceFx) 유지 |

| Phase 10 경쟁 모드(규칙) | `apps/special-soldier/src/net/modes.js` + `authority.js`: 8개 모드 — 듀얼·TDM·FFA·섬멸(라운드)·폭파(S&D: E 길게 눌러 설치 3초/해체 6초, 신관 40초)·점령(A/B/C)·깃발 뺏기·훈련, 커스텀 룸 규칙(범위 제한), 어시스트, 지붕 위에서는 목표 불인정 | node 단위 64/64, 웹 브라우저 2인(전용 서버) `tests/mp-modes.mjs` 13/13·`tests/mp.mjs` 19/19. **Unity 클라이언트는 아직 없음**(Phase 11) |

| Phase 11 멀티(클라이언트 모델) | `Core/Net/`: MiniJson(JS 와 같은 숫자 출력)·NetModes(모드표 거울)·NetMessages(보낼 메시지)·NetEvents(받는 이벤트, 모르는 종류는 무시)·MatchState(mp.js onEvent 와 같은 순서로 상태 적용)·SnapshotBuffer(보간·25 % 외삽). 실제 Authority 로 만든 이벤트 기록 `Tests/EditMode/NetFixture.g.cs` (`node "apps/unity-studio/Tools~/gen-net-fixture.mjs"` 로 다시 생성, 실서버에 메시지를 보내 확인) | `dotnet test` 395/395. **Unity 컴파일·WebSocket 연결(Runtime)·PlayMode 미확인** — 전송 계층·좌표 변환(ToWorld)·원격 병사 그리기는 다음 단계 |

| Phase 11 멀티(연결 Core) | `Core/Net/`: INetTransport(메인 스레드에서 꺼내 읽는 방식)·WsTransport(ClientWebSocket, WebGL 제외)·NetCoords(섬↔Unity 위치, 방향 −yaw, 피치 부호)·NetSession(수신→상태, `st` 20 Hz 송신, 공격 주장 보내기) | dotnet 401/401 + **실서버 접속 테스트 통과**(`SS_LIVE_SERVER=ws://localhost:PORT`, `--filter Category=Live`: Unity 클라이언트 2개가 듀얼 참가→시작→스폰→서로 위치·방향 확인→명중 주장 수락, 체력 70). Runtime(화면·원격 병사·WebGL 소켓)은 아직 없음 |

CoreTests~ 전체: 401/401 + Live 1 (dotnet, 2026-12-04). 성능·프레임 수치는 측정 전.

### 멀티 모드 프로토콜 (Unity 클라이언트가 따를 것)

권한은 JS Authority 하나(호스트 브라우저 또는 `server/mp-server.mjs`). 클라이언트는 아래만 보냅니다.

| 클라이언트 → 서버 | 뜻 |
|---|---|
| `{k:'use', on}` | 상호작용 키(E) 누름/뗌 — S&D 설치·해체 |
| `{k:'rules', rules}` | 방장, 로비에서만: `scoreLimit, timeLimit, roundsToWin, roundTime, respawn, perTeam` (서버가 범위로 자름) |

| 서버 → 클라이언트 | 내용 |
|---|---|
| `start` | `mode, endsAt, left(0=시계 없음), rules{kind, perTeam, scoreLimit, timeLimit, roundsToWin, roundTime, respawn, custom}` |
| `round` | `t:'start'` → `n, endsAt, left, score` / `t:'end'` → `n, winner('blue'|'red'|'draw'), why(eliminated/wipe/time/defused/detonated), score` |
| `obj` | `t:'use'|'cancel'|'plant'|'defuse'|'detonate'` (S&D), `t:'cap'|'dom'` (점령), `t:'flag'|'return'|'capture'` (깃발) |
| `score` | `score{blue, red}` (점령 점수) |
| `kill` | 기존 + `as:[어시스트 id]`, `respawn` 0 = 다음 라운드까지 대기 |
| `end` | `winner` 는 팀(`blue`/`red`/`draw`) 또는 FFA 에서는 플레이어 id |
| `roster` | 기존 + `rules, custom, round{n, over, left}, obj(스냅샷)`, 선수별 `a`(어시스트) |


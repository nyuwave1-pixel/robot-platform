# BITPARK 3D 에셋 파이프라인

`출처(무료 · Tripo · 직접 제작) → 라이선스 게이트 → 등록(BP ID) → Blender 처리 → 자동 검사 → 사람 승인 → 카탈로그 → Unity / 웹 게임`

이 저장소 하나에서 모두 돌아갑니다. 명령은 저장소 루트에서 실행합니다.

## 1. 등록

```bash
node tools/asset-library/cli.mjs add --file <경로.glb|.fbx|.gltf|.obj> --name "Wooden Crate" --category PRP \
  --license CC0-1.0 --kind download --author "작가" --url <출처 페이지> --evidence <라이선스 페이지> \
  [--attribution "표시 문구"] [--games special-soldier] [--profile prop]
```

- 라이선스 게이트가 먼저 돕니다([ASSET_LICENSE_POLICY.md](ASSET_LICENSE_POLICY.md)). NC·Tripo 무료·불명확한 것은 `quarantine` 폴더로 갑니다.
- ID는 `BP-<분류>-000001`부터, 지운 번호는 다시 쓰지 않습니다. 같은 파일(sha256)은 두 번 등록되지 않습니다.
- 파일은 `assets3d/source/<단계>/<ID>/`로 복사됩니다. 이미 저장소에 있는 에셋은 `library/sources.json`에 적고 `scan`으로 제자리 등록합니다.

## 2. Tripo AI (공식 API만)

```bash
node tools/asset-library/cli.mjs tripo estimate            # 비용 추정 (--image --rig --animations n)
node tools/asset-library/cli.mjs tripo text --prompt "..." --name "Chest" --category PRP --plan paid
```

- 키는 **`TRIPO_API_KEY` 환경변수에서만** 읽습니다(서버나 PC의 비밀 저장소). 저장소·Unity 클라이언트·로그에 쓰지 않습니다. 키가 없으면 네트워크 호출 전에 멈춥니다.
- `--plan free`로 만든 결과는 `Tripo-Free`로 기록되어 상업용 자동 적용에서 빠집니다. 유료 플랜 결과만 `Tripo-Paid`.
- 결과는 `.incoming`에 받은 뒤 `add`와 같은 검사를 거칩니다(생성물도 사람 승인 필요).

## 3. Blender 처리

```bash
node tools/asset-library/cli.mjs process BP-PRP-000001 [--height 1.8] [--force]
```

기존 `apps/unity-studio/BlenderPipeline~/run.py`를 부릅니다(정리·피벗·UV·LOD·충돌체·FBX/GLB·미리보기). 결과는 `assets3d/processed/<ID>/`, 수치는 등록부 `stats`. 프로필은 등록할 때 `--profile` 또는 `set <id> profile=fps`로 정합니다. 자세한 단계는 [BLENDER_WORKFLOW.md](BLENDER_WORKFLOW.md).

제자리 등록(`scan`)한 에셋처럼 처리를 거치지 않은 것은 `node tools/asset-library/previews.mjs [--id <ID>] [--force]`로 같은 카메라·조명의 검토용 미리보기만 만듭니다(`assets3d/previews/<ID>.png`, 원본 파일은 그대로). 2026-12-18에 16개를 만들어 미리보기 없는 에셋은 격리된 Cesium Man 하나만 남았습니다.

## 4. 자동 검사

```bash
node tools/asset-library/cli.mjs blockers          # 전체
node tools/asset-library/cli.mjs show BP-PET-000001 # 한 개
```

라이선스·표시 문구·파일 해시·처리 여부·삼각형 예산·리그·필수 애니메이션·키(높이)·미리보기를 봅니다. 하나라도 걸리면 승인 명령이 거부됩니다.

## 5. 사람 승인 (관리자 3D Asset Manager)

```bash
node tools/asset-library/viewer/serve.mjs      # http://127.0.0.1:8173
```

뷰어(`tools/asset-library/viewer/`)에서 검색·분류·상태·게임·플랫폼으로 거르고, 모델을 돌려보고 확대해 확인합니다. 차단 사유가 없으면 화면에 승인 명령이 나옵니다.

```bash
node tools/asset-library/cli.mjs approve BP-PRP-000001 --by "<승인자 이름>"
node tools/asset-library/cli.mjs reject  BP-CHR-000001 --by "<이름>" --note "상표"
```

**승인은 사람만 합니다.** Claude는 승인 명령을 실행하지 않습니다. 승인 전 에셋은 카탈로그(`catalog.json`)에 없으므로 Unity·게임이 가져갈 수 없습니다.

![뷰어](img/viewer-crate.png)

## 6. 카탈로그와 사용

```bash
node tools/asset-library/cli.mjs catalog --all   # catalog.json(승인만) + catalog-all.json + CREDITS.txt
node tools/asset-library/cli.mjs check           # 등록부·파일 일치 검사 (CI에서도 실행 가능)
```

- Unity: `BITPARK ▸ Asset Manager`에서 승인된 것만 들여오기([UNITY_WORKFLOW.md](UNITY_WORKFLOW.md)).
- 웹 게임: `catalog.json`의 `processed-glb`를 three.js `GLTFLoader`로. 크레딧은 `CREDITS.txt`를 게임 크레딧 화면에 넣습니다.

## 테스트

```bash
node --test tools/asset-library/test.mjs
```

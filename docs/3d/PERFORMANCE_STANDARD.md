# 성능 기준

예산은 `tools/asset3d/profiles.json`(장르·플랫폼별 캐릭터 예산, 플랫폼 드로우콜·텍스처 한도, LOD 화면 높이) + `apps/unity-studio/BlenderPipeline~/budgets.json`(캐릭터 외 분류의 공통 예산)에 있고, 가공 단계와 Unity `Optimize Model` 이 같은 숫자로 검사합니다.

| 대상 | 한 프레임 목표 |
|---|---|
| 웹 캐주얼(모바일) | 화면 삼각형 10만 이하, 드로우콜 100 이하, 텍스처 512 위주 |
| 웹 FPS(데스크톱) | 화면 삼각형 50만 이하, 드로우콜 300 이하 |
| Unity PC | URP 기준 60 fps, 캐릭터 LOD 3단계 |

## 재는 방법 (실측만 기록)

- 에셋: `cli.mjs inspect <ID>` → 삼각형, 정점, 재질, 텍스처 크기·용량, 본, 동작.
- 라이브러리 화면은 3D 보기 아래에 실제 렌더러의 draw calls·화면 삼각형을 보여줍니다(LOD1+·UCX 숨김 후 값).
- 게임: 각 게임의 기존 측정 스크립트(웹 `tests/shots.mjs`, Unity Control Center)로 재고, 못 잰 값은 "측정 전"으로 적습니다.

## 규칙

- LOD0 예산 2배 초과는 가공 실패(problem)로 막고, `--fit-budget` 으로 줄인 뒤 미리보기로 모양을 확인합니다.
- 웹 GLB 텍스처는 WebP. 큰 텍스처는 `limit_textures` 로 프로필 크기까지 줄입니다.
- 같은 모델 여러 개는 인스턴싱(three `InstancedMesh`, Unity GPU Instancing).

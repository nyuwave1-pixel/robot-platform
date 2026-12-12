# Blender 작업 흐름

기존 파이프라인 `apps/unity-studio/BlenderPipeline~/run.py`(Blender 5.3 또는 `bpy`)를 그대로 씁니다. 라이브러리의 `process` 명령이 이를 호출합니다.

```bash
node tools/asset-library/cli.mjs set <ID> profile=<mmorpg|fps|casual|idle|prop>
node tools/asset-library/cli.mjs process <ID> [--height m] [--force]
# 직접 실행
python3 apps/unity-studio/BlenderPipeline~/run.py --source <파일> --category <character|weapon|prop|environment|hero|vfx> \
  --name <이름> --out <폴더> --glb --previews <폴더>
```

## 단계

1. 가져오기(.blend/.fbx/.glb/.gltf/.obj) → 메시 합치기
2. 검사: 비다양체·뒤집힌 면·빈 UV·과도한 재질
3. 정리 → 피벗을 바닥 중앙으로 → 미터 단위 스케일(소품·환경)
4. UV0 / 라이트맵 UV1, 재질 이름 규칙(`M_<이름>`)
5. 텍스처 크기 한도(프로필의 `texture`)
6. LOD(`*_LOD0..2`), UCX 충돌체
7. 캐릭터: `rig_pipeline.py` — Mixamo·Rigify·Biped·CC 뼈 이름을 Humanoid로, 뼈 75개·영향 4개 한도, 클립 목록 기록
8. FBX(Unity) + GLB(웹) + 미리보기 PNG + `pipeline-manifest.json`

## 프로필 (`tools/asset-library/profiles.json`)

| 프로필 | 용도 | 리그 |
|---|---|---|
| mmorpg | MMORPG 캐릭터 | Humanoid |
| fps | FPS 병사(3인칭) | Humanoid |
| casual | 퍼즐·캐주얼 | Generic |
| idle | 방치형 유닛·몬스터·펫 | Generic |
| prop | 소품·건물·아이템 | 없음 |

## 알려진 한계 (미해결)

- **캐릭터 경로는 스케일을 맞추지 않습니다.** cm 단위 원본(예: Fox)은 높이 79 m로 기록되고, 라이브러리가 키 검사로 승인을 막습니다. 해결 전까지는 Blender에서 미터로 맞춘 뒤 다시 등록하세요.
- 캐릭터 경로는 GLB를 내보내지 않습니다(FBX만). 웹 게임용 캐릭터는 원본 GLB를 쓰거나 이후 작업으로 추가.
- 리타깃(다른 리그의 애니메이션 옮기기)은 자동화되어 있지 않습니다.

## 테스트

```bash
python3 apps/unity-studio/BlenderPipeline~/test_pipeline.py
```

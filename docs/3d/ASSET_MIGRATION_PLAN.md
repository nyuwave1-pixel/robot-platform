# 에셋 이전 계획 (Phase 1 → 7)

기존 에셋을 **옮기지 않고 등록**하는 것이 1단계입니다(`cli.mjs scan`, 파일은 제자리, 경로·해시만 기록). 게임 코드는 이전이 끝나고 사람이 승인한 뒤에만 바꿉니다.

| 단계 | 할 일 | 상태 |
|---|---|---|
| 1 | 기존 에셋 22개를 제자리 등록(`library/sources.json` → `scan`) | 완료 |
| 2 | 미리보기 없는 것 렌더(파이프라인 `--previews`) | 완료(2026-12-18, `previews.mjs`로 16개 추가 — 격리된 Cesium Man 제외) |
| 3 | Higgsfield 병사 7개 약관 확인 → `license.reviewedBy` 기록 | **사람 확인 필요** |
| 4 | 승인 가능 6개(크레이트·바위·보급상자·드럼·모래주머니·방호벽) 사람 승인 | 승인 대기 |
| 5 | Unity: 승인된 소품을 `BITPARK ▸ Asset Manager`로 들여와 기존 `_Project/Art/Pipeline` 사본과 비교 후 교체 여부 결정 | PC 확인 전 |
| 6 | SK_Operator에 fps 클립(Fire·Aim·Reload·Hit·Death) 추가 — Quaternius UAL 리타깃 또는 Tripo 리타깃 | 남음 |
| 7 | 게임별 적용(아래) | 남음 |

## 게임별 적용 원칙 (Phase 7)

- **웹 게임은 Unity로 다시 만들지 않습니다.** 웹 게임은 승인된 GLB를 three.js `GLTFLoader`로 씁니다(`catalog.json`의 `processed-glb`).
- MMORPG·FPS: `mmorpg`/`fps` 프로필(Humanoid, 필수 클립), PC/모바일/웹 예산.
- 퍼즐·캐주얼: `casual` 프로필(Generic 허용, 4천~8천 삼각형).
- 방치형: `idle` 프로필(공격·피격·사망 중심, 모바일 5천 삼각형).
- 소품·건물: `prop` 프로필.

되돌리기: 등록부만 바뀌고 게임 파일은 그대로라 `git revert`로 돌아갑니다.

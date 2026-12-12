# 성능 기준 (Phase 11)

수치 원본: `tools/asset-library/profiles.json`의 `platforms`와 프로필별 `triangles`·`texture`.

| 플랫폼 | 최대 드로콜 | 텍스처 메모리 | LOD 화면 높이(0→1→2→컬) | 기타 |
|---|---|---|---|---|
| PC | 2,500 | 1,024 MB | 0.5 / 0.2 / 0.05 | |
| 모바일 | 300 | 256 MB | 0.6 / 0.3 / 0.1 | |
| 웹 | 500 | 192 MB | 0.6 / 0.3 / 0.1 | GLB 한 개 8 MB 이하 |

## 자동으로 보는 것

- 라이브러리: 삼각형·텍스처 최대 크기를 프로필 예산과 비교해 에셋마다 `platforms`(pc/mobile/web 통과 여부) 기록. 모든 플랫폼 초과면 승인 차단.
- Unity `Optimize Model`: LODGroup 화면 높이를 위 표로 설정, 예산 보고 출력.

## 사람이 보는 것 (게임에 넣은 뒤)

- PC: Unity Profiler / 웹 게임은 기존 `tests/shots.mjs`·`web-game-qa` 스킬로 프레임 시간.
- 모바일: 실제 폰 또는 Chrome 모바일 에뮬레이션, 60 fps 목표(최소 30).
- 측정 전 수치는 "측정 전"으로 적습니다(가짜 수치 금지).

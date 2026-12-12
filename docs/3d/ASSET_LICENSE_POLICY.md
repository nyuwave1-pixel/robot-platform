# 3D 에셋 라이선스 정책

코드: `tools/asset-library/lib/license.mjs`의 `gate()`. 이 표와 코드가 다르면 코드를 고치고 표를 맞춥니다.

| 라이선스 | 판정 | 상업 게임 | 수정 | 비고 |
|---|---|---|---|---|
| CC0-1.0 | ship | 가능 | 가능 | 크레딧 권장 |
| CC-BY-3.0 / 4.0 | ship-credit | 가능 | 가능 | **표시 문구(`attribution`) 없으면 승인 불가**. `CREDITS.txt`에 자동 포함 |
| CC-BY-SA | review | 검토 후 | 가능 | 수정본도 같은 라이선스 — `set <id> license.reviewedBy="이름"` 필요 |
| CC-BY-ND | no-modify / excluded | 원본 그대로만 | 불가 | 파이프라인 처리(LOD 등)를 하면 수정이므로 제외 |
| CC-BY-NC 계열 | excluded | 불가 | — | 격리 |
| Proprietary-Own (직접 제작) | ship | 가능 | 가능 | |
| Tripo-Paid | ship | 가능 | 가능 | 유료 플랜 결과만 |
| Tripo-Free / Community | excluded | 불가 | — | 무료 플랜 결과는 분리 보관 |
| Service-Terms (Higgsfield 등 생성 서비스) | review | 약관 확인 후 | | 약관 URL과 확인자 기록 |
| Store-Licence (에셋 스토어) | review | 확인 후 | | 저장소 커밋 금지 대상인지 확인 |
| Unknown / 상표 포함 | quarantine | 불가 | — | 자동 적용 안 함 |

## 규칙

1. 등록할 때 출처 URL과 **라이선스 근거 URL**(`--evidence`)을 남깁니다. 근거가 없으면 경고가 붙습니다.
2. 라이선스를 바꾸면(`cli.mjs set <id> license=...`) 게이트가 다시 돌고 폴더가 옮겨집니다.
3. 확인되지 않은 모델은 상업용 게임에 자동으로 들어가지 않습니다 — 카탈로그에는 승인된 것만 있고, 승인은 게이트를 통과해야 합니다.
4. 로고·상표·실존 브랜드가 들어간 모델은 라이선스와 별개로 격리합니다(예: Cesium Man).
5. 기존 대장 `apps/special-soldier/docs/ASSET_LICENSES.md`, `ASSET_SOURCE_REGISTRY.json`과 함께 씁니다. 새 3D 에셋은 이 라이브러리가 원본입니다.

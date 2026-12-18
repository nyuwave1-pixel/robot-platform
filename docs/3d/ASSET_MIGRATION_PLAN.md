# 기존 에셋 이전 계획

원칙: **파일을 옮기지 않습니다.** 기존 게임이 읽는 경로는 그대로 두고, 라이브러리 대장(`asset-library/registry.json`)이 그 파일을 가리키며 해시로 변경을 감지합니다.
그래서 이전 작업이 기존 게임·DB·포인트 시스템에 주는 영향은 없습니다.

| 단계 | 내용 | 상태 |
|---|---|---|
| 1 | 기존 파일 30개를 대장에 등록(`node tools/asset3d/seed-existing.mjs`, 다시 돌려도 중복 없음) | 완료 |
| 2 | 각 파일 측정(삼각형·본·동작·텍스처)과 미리보기 생성(`cli.mjs preview --all`) | 완료(32개) |
| 3 | 라이선스 판정: 기존 대장에서 승인된 것은 `approval.by = "existing ledger"` 로 기록, 근거가 없는 것은 processed/quarantine 유지 | 완료 |
| 4 | 사람 확인: Higgsfield 7종 약관, 트로피 2종 출처 | **사용자 결정 대기** |
| 5 | 게임이 catalog.json을 읽도록 바꾸기 | 하지 않음: 지금 게임은 잘 돌아가므로 새 에셋을 넣을 때 게임별로 진행(회귀 테스트 포함) |
| 6 | Unity `Assets/BITPARK/3D/` 로 복사하는 메뉴(`BITPARK > Asset Manager`) | 코드·컴파일 확인 완료, 동작은 PC 확인 전 |
| 7 | 포털 DB 차이(`trophy3d`, `profiles.showcase`)를 마이그레이션으로 기록 | 사용자 승인 필요(운영 DB) |

되돌리기: 대장·미리보기·도구는 모두 새 파일입니다. `asset-library/` 와 `tools/asset3d/` 를 지우면 원래 상태입니다.

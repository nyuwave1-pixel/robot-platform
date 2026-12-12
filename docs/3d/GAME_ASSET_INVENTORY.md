# 게임별 3D 에셋 목록

원본은 `asset-library/registry.json`(32개, 2026-12-12). 이 표는 `node tools/asset3d/cli.mjs search` 결과를 옮긴 것이며, 대장이 바뀌면 대장이 맞습니다.
삼각형 수는 `cli.mjs inspect`/`preview` 로 잰 값입니다.

| ID | 이름 | 게임 | 상태 | 라이선스 | 삼각형 | 리그 |
|---|---|---|---|---|---|---|
| BP-ENV-000001 | SPECIAL SOLDIER 월드 팩(53개) | special-soldier | approved | BITPARK-Original | 104,528 | 없음 |
| BP-CHR-000001~007 | SoldierHF 7종(대원·적 5종·보스) | special-soldier | **processed(사람 검토 필요)** | Higgsfield-Generated | 12,336~16,638 | 본 없음(코드 포즈) |
| BP-ENV-000002 | SURVIVAL WORLD 팩 | survival-world, unity-island-slice | approved | BITPARK-Original | 1,262 | 없음 |
| BP-CHR-000008 | SK_Operator | unity-island-slice | approved | BITPARK-Original | 2,176 | Humanoid 21본, 7동작 |
| BP-ANM-000001 | Universal Animation Library [Standard] | unity-island-slice | approved | CC0-1.0 | 13,744 | Humanoid 65본, 43동작 |
| BP-ENV-000003, BP-PRP-000003~006 | SM_BasaltRock, SandbagWall, SteelDrum, SupplyCrate, JerseyBarrier | unity-island-slice | approved | BITPARK-Original | 28~1,280 | 없음 |
| BP-CHR-000009~020 | Cute Animated Monsters 12종 | team-up(포털) | approved | CC0-1.0 | 868~1,820 | Generic 5~8본, 6동작 |
| BP-ITM-000001/2 | 상점 3D 트로피 금·네온 | bitpark-portal | **quarantine** | 기록 없음 | 13,360 | 없음 |
| BP-PRP-000001 | Steel Barrel (Poly Haven) | 미연결 | processed | CC0-1.0 | 2,682 | 없음 |
| BP-PRP-000002 | Wooden Chair (Poly Haven) | 미연결 | processed | CC0-1.0 | 4,899(원본 19,992 → 예산 맞춤) | 없음 |

## 사람이 결정할 일

1. **Higgsfield 병사 7종**: 이미 게임에서 쓰이지만 `ASSET_LICENSES.md` 에 "약관 확인 필요"로 남아 있습니다. 플랜 약관을 확인한 사람이 `approve --by 이름 --license-note "..."` 로 승인해야 배포 가능 목록에 들어갑니다.
2. **포털 트로피 2종**: 출처(3dj.app)의 약관과 생성 계정을 확인하기 전까지 격리 상태입니다.
3. **Poly Haven 소품 2종**: CC0이고 가공도 끝났습니다. 쓰려는 게임이 정해지면 승인자 이름으로 승인합니다.

Game Lab의 2D 게임 13종은 3D 에셋을 쓰지 않습니다.

# PERFORMANCE BASELINE

측정한 것만 적습니다. 클라우드에는 Unity 가 없으므로 **게임 프레임 시간·드로우콜·메모리는 측정 전**입니다.

| 항목 | 값 | 어디서 |
|---|---|---|
| Blender 파이프라인 전체 빌드 (5 에셋, 베이크 포함) | 약 7 s | 클라우드 CPU, bpy 5.3 |
| 변경 없는 재빌드 | 0 s (5 개 모두 소스 해시로 건너뜀) | 〃 |
| Unity 동기화 (변경 없음) | 0 복사 | `sync_unity.py` |
| 발소리 OGG 32 개 합계 | 276 KB | `du` |
| WebGL 빌드 크기 (참고, 이전 PC 기록) | 23.0 MB | `docs/game-dev/HANDOFF.md` |
| 게임 FPS / 프레임 시간 / 드로우콜 / SetPass / 메모리 | **측정 전** | PC: Control Center › Performance › Record sample, 또는 Profiler |

PC 에서 할 일: 각 미션 씬을 Play 한 상태로 Control Center › Performance 에서 샘플을 남기고 › Report 로 `CONTROL_CENTER_REPORT.md` 를 써서 커밋.
그 숫자가 생긴 뒤에만 최적화 작업을 정합니다.

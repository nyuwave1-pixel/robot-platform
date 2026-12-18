# 새 게임 3D 에셋 체크리스트

새 게임(또는 새 캐릭터·소품)에 3D가 필요하면 이 순서를 지킵니다.

1. **라이브러리 검색** — `node tools/asset3d/cli.mjs search --q <단어> --ship` (또는 라이브러리 화면).
2. **재사용** — 승인된 것이 있으면 `cli.mjs link <ID> --game <slug>` 하고 그대로 씁니다.
3. **무료 소스 검색** — `cli.mjs find --site polyhaven|sketchfab --q <단어>` (Kenney, Quaternius, ambientCG, KayKit은 사이트에서 직접).
4. **라이선스 확인** — `cli.mjs decide --license <ID> --verified-from <페이지>`. NC·ND(수정 시)·GPL은 쓰지 않고, 근거가 없으면 격리.
5. **없으면 Tripo 생성 제안** — 비용 견적과 함께 사용자에게 제안([TRIPO_PLAN.md](TRIPO_PLAN.md)). 유료 API 계정의 결과만 상업용. 승인 없이 크레딧을 쓰지 않습니다.
6. **Blender 가공** — `cli.mjs add ...` 후 `cli.mjs process <ID> --profile <장르>`. report.json의 problems가 0이어야 합니다.
7. **엔진 연결** — 웹은 GLB, Unity는 FBX([UNITY_WORKFLOW.md](UNITY_WORKFLOW.md)). 기존 게임 파일은 회귀 테스트와 함께 바꿉니다.
8. **애니메이션·VFX** — 프로필의 필수 동작이 다 있는지(`clipsMissing`), 이펙트는 각 게임의 기존 VFX 규칙으로.
9. **연결 + 성능** — 게임 안에서 실제로 보이고 움직이는지 스크린샷, 성능은 [PERFORMANCE_STANDARD.md](PERFORMANCE_STANDARD.md) 대로 실측.
10. **등록** — 사람이 `cli.mjs approve <ID> --by <이름>`, `cli.mjs catalog`, `cli.mjs credits --write`, `cli.mjs validate` 통과 후 커밋.

작동하지 않는 것은 완료로 적지 않습니다. PC에서만 확인할 수 있는 것은 "PC 확인 전"으로 적습니다.

# assets3d — BIT PARK 3D 에셋 라이브러리 데이터

이 폴더는 `tools/asset-library/cli.mjs` 만 고칩니다. `registry.json` 이 라이선스 대장입니다(파일마다 sha256, 출처, 저자, 라이선스, 근거 URL, 이력).

| 폴더 | 뜻 |
|---|---|
| `source/licensed/<ID>/` | 상업 사용·수정이 확인된 다운로드 원본 |
| `source/generated/<ID>/` | 자체 제작·유료 Tripo 생성 원본 |
| `source/quarantine/<ID>/` | 라이선스 불명·비상업·변경 금지·상표 문제 — 처리·승인 불가 |
| `source/approved/<ID>/`, `source/rejected/<ID>/` | 사람이 승인/거절한 원본 |
| `processed/<ID>/` | Blender 파이프라인 출력(FBX·GLB·LOD·충돌체·manifest) |
| `previews/` | 3/4 시점 미리보기 PNG |
| `catalog.json` | 승인된 에셋만(게임·Unity가 읽는 목록) · `catalog-all.json` 은 전체 |
| `CREDITS.txt` | 승인된 CC-BY 등 저작자 표시 문구 |

검사: `node tools/asset-library/cli.mjs check` (등록 안 된 파일, 해시 불일치, 격리 위반을 잡습니다).

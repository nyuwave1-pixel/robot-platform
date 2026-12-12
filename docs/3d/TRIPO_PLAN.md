# Tripo AI 연동 계획

조사일 2026-12-12 (developers.tripo3d.ai, 가격·약관 페이지). **클라이언트는 준비됐지만 실제 API는 한 번도 호출하지 않았습니다**: API 키가 없습니다.

## 사실

- API v3: `https://openapi.tripo3d.ai/v3`, `Authorization: Bearer <키>`. 작업을 만들고 `GET /v3/tasks/{id}` 로 확인.
  text-to-model, image-to-model, texture, rig, retarget, segment, convert, 파일 업로드(`POST /v3/files`).
- 결과 파일은 7일 보관(2026-12-01부터) → 받은 즉시 라이브러리에 등록하고 해시를 남겨야 합니다.
- 가격(종량제, 1 크레딧 = $0.01): text→3D $0.10/텍스처 $0.20, image→3D $0.20/$0.30, 자동 리그 $0.25, 리타깃 동작당 $0.10.
- 약관(개발자 약관 §5.2): 무료 사용자의 결과물은 Tripo가 권리 보유, 유료 사용자는 결과물을 소유.
- Studio 구독과 API 크레딧이 같은지는 **확인하지 못했습니다**(Studio 페이지 403). 같다고 가정하지 않습니다.
- 공식 SDK: npm `@vastai/tripo-sdk`, PyPI `tripo3d`.

## 연동 방식 (키를 받으면)

- 키는 서버 환경변수 또는 이 클라우드 환경의 비밀 저장소에만(`TRIPO_API_KEY`). Unity 클라이언트·웹 번들·GitHub에 넣지 않습니다.
  채팅에 붙여넣지 말고, 클라우드 세션의 자격 증명 양식이나 서버 환경변수로 넣습니다.
- 로그인·생성·다운로드는 공식 API로만. 웹사이트 자동 로그인·스크래핑은 하지 않습니다.
- 생성 전 비용 견적을 보여주고 사용자 승인 후 실행. 결과는 `cli.mjs add --origin tripo --license Tripo-Generated --plan paid|free` 로 등록 → 일반 파이프라인(가공·승인).
- 클라이언트: `tools/asset3d/tripo.mjs` (다른 세션이 만든 것을 2026-12-12 통합 때 옮김). 명령:
  - `node tools/asset3d/cli.mjs tripo estimate [--image --rig --animations N --convert]` — 비용만 계산(네트워크 없음)
  - `node tools/asset3d/cli.mjs tripo text --prompt "..." --name N --category C --plan paid|free [--dry-run]` — 생성 → 받기 → `Tripo-Generated` 로 등록
- 테스트(모의 서버, 네트워크 없음): 키가 없으면 호출 전에 거부, `--dry-run` 은 아무것도 보내지 않음, 429 재시도와 작업 폴링, 무료 플랜 결과는 라이선스 정책에서 exclude, 유료는 allow.
- 실제 키로 생성·리그·리타깃이 되는지는 **키를 받은 뒤 확인 전**입니다.

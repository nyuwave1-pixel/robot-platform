# 에셋 라이선스 정책

코드가 정책입니다: `tools/asset3d/policy.mjs` 의 `decide(license, use)`. 이 문서와 코드가 다르면 코드를 고치고 테스트(`tools/asset3d/test`)를 함께 고칩니다.

## 판정

| 판정 | 뜻 | 배포 |
|---|---|---|
| allow | 그대로 사용 가능 | 승인 후 가능 |
| attribute | 크레딧 표기 필수(`license.credit`) | 승인 + CREDITS.md 후 가능 |
| review | 사람이 조건을 확인해야 함 | 승인자 이름 + `--license-note` 가 있어야 가능 |
| exclude | 이 용도로 쓸 수 없음 | 불가 |
| quarantine | 라이선스 근거(`verifiedFrom`)가 없음 | 불가 |

## 라이선스별

| 라이선스 | 상업 게임 | 수정 | 판정 |
|---|---|---|---|
| CC0-1.0, Unlicense, Public Domain | 가능 | 가능 | allow |
| CC-BY 3.0/4.0, OGA-BY | 가능 | 가능 | attribute |
| CC-BY-SA 3.0/4.0 | 가능 | 가능(같은 라이선스로 공유) | review |
| CC-BY-NC* | **불가** | — | exclude |
| CC-BY-ND | 가능 | **불가** | 수정하면 exclude |
| GPL-2.0/3.0 | 코드 전염 위험 | — | exclude (공부용만) |
| MIT, Apache-2.0, BSD-3-Clause, Zlib | 가능 | 가능 | attribute |
| Quaternius QAL | 가능 | 가능 | review |
| Sketchfab Standard, Fab Standard | 조건부 | 조건부 | review |
| Sketchfab Editorial | 불가 | — | exclude |
| Higgsfield / 3DJ 생성물 | 플랜 약관에 따름 | — | review |
| Tripo 생성물 | 유료 플랜: 소유권 사용자(개발자 약관 §5.2.2) | 가능 | `--plan paid` → allow |
| Tripo 생성물 | 무료 플랜: Tripo가 권리 보유(§5.2.1) | — | `--plan free` → exclude |
| Tripo 생성물 | 플랜 기록 없음 | — | review |
| 기록 없음 | — | — | quarantine |

## 규칙

- 출처 페이지(`--verified-from`)와 내려받은 파일의 SHA-256을 대장에 남깁니다. 파일이 바뀌면 validate가 잡습니다.
- 다운로드 원본은 커밋하지 않습니다(`AssetSource/Original` 등은 .gitignore). 필요하면 `cli.mjs fetch <ID>` 가 같은 해시로 다시 받습니다.
- 판정을 사람 대신 바꾸지 않습니다. review는 사람이 조건을 읽고 `approve --by 이름 --license-note "확인한 내용"` 으로만 통과합니다.
- 코드(셰이더·스크립트)는 별도 규칙: MIT/BSD/Zlib/Apache/CC0만(`docs/game-dev/genres/OPEN_SOURCE_CATALOG.md`).

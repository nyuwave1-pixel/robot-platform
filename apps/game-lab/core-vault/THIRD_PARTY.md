# Third-party code — CORE VAULT

| 파일 | 출처 | 라이선스 | 고지 |
|---|---|---|---|
| `src/generator.js` | Patch.gg `creamy/dungeon-crawler` 저장소의 `src/generator.js` (커밋 842550032003061b7e1397536bb51488f5d98fc8, 2026-12-03), **수정 없음**. SHA-256 ccfa2369f0816fe1891902afabd47290f7ce40f8ac3097dae711bcfe7633f6cd | MIT — © 2026 Patch, Dungeon Forge 부분 © 2026 Majid Manzarpour | `licenses/LICENSE-patch-dungeons.txt`, `licenses/LICENSE-dungeon-forge.txt` (원문 그대로) |
| `vendor/three/` | three.js r186 (`build/three.module.js`, `build/three.core.js`, `examples/jsm/loaders/GLTFLoader.js`, `examples/jsm/utils/*`), 같은 저장소에서 복사, 수정 없음 | MIT | `vendor/three/LICENSE.txt` |
| `src/portal.js` | 이 저장소 `apps/game-lab/survival-world/src/portal.js` 그대로 | 자체 | — |

새로 쓴 코드: `src/logic.js`(코어·게이트·파수꾼 배치, 점수·등급, 충돌·시야), `src/main.js`(화면·입력·파수꾼 AI·HUD·미니맵·소리·터치),
`src/style.css`, `index.html`, `tests/`. 원본 게임의 `game.js`(6,315줄) 등 나머지 코드는 가져오지 않았습니다.

Patch.gg 카탈로그 등급: A (코드 MIT · 아트 MIT, 소스 공개) — bitpark-portal `content/patch/catalog.json`, `docs/PATCH_GG_INTEGRATION.md`.

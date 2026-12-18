# SCRAP ARENA — 가져온 오픈소스 코드

허용: MIT · BSD · Zlib · Apache-2.0 · Unlicense · CC0 (라이선스 전문 또는 고지를 아래에). GPL·AGPL 코드는 복사하지 않습니다(학습만).

| 코드 | 저장소 | 라이선스 | 가져온 부분 | 고지 |
|---|---|---|---|---|
| Chickenz 시뮬레이션 (Rust 고정소수점 `sim-rs/core`, wasm 래퍼 `sim-rs/wasm`) | `git.patch.gg/babbler/chickenz` 커밋 2953e019d518ee152782cd3e1c30fb4860aeb904 | MIT, Copyright (c) 2026 Ash Francis | `sim-rs/` 를 바꾸지 않고 복사. `tools/build-sim.mjs` 가 wasm 으로 빌드해 `src/sim/chickenz_wasm.js`·`src/sim/wasm-bytes.js` 생성(재현 빌드, `--check`) | `licenses/LICENSE-chickenz.txt` |
| Chickenz 봇 AI (`src/bot/BotAI.ts`) | 같은 커밋 | MIT | `src/bot.js` — JS 로 변환, 시드 난수·`Math.hypot` 교체 등 4곳만 수정(파일 머리말) | `licenses/LICENSE-chickenz.txt` |
| Chickenz 맵·상수 (`src/game/map.ts`, 상수) | 같은 커밋 | MIT | `src/sim/maps.js`, `src/sim/constants.js` | `licenses/LICENSE-chickenz.txt` |

쓰지 않은 것: Phaser 렌더러·네트워크/서버 코드·`@patchgg/game` SDK — 화면(`src/main.js`, Canvas 2D)과 라운드 진행(`src/logic.js`)은 새로 썼습니다.

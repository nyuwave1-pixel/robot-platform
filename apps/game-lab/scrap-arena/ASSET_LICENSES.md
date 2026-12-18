# SCRAP ARENA — 에셋 라이선스 대장

`free-asset-pipeline` 절차: 라이선스 확인 → 이 대장 → 게임 화면에서 확인(헤드리스 Chromium 스크린샷, 2026-12-18).
효과음은 `src/sfx.js`의 Web Audio 발진기로 만들고, 총·탄환·파편은 `src/main.js`가 도형으로 그립니다(이미지 파일 없음).

| 에셋 | 출처 | 만든 이 | 라이선스 | 받은 날 | 파일 · SHA-256 | 쓰는 곳 |
|---|---|---|---|---|---|---|
| Pixel Adventure 1 — 캐릭터 4종(ninja-frog, mask-dude, pink-man, virtual-guy)의 idle·run·jump·fall·hit·double-jump 시트, terrain, 배경 7종, dust, collected | https://pixelfrog-assets.itch.io/pixel-adventure-1 — Chickenz(`git.patch.gg/babbler/chickenz`, 커밋 2953e019) `public/sprites/` 에서 그대로 복사, CREDITS.md 에 "Pixel Frog, CC0 1.0" 표기 | Pixel Frog | CC0 1.0 (`licenses/CC0-1.0.txt`) | 2026-12-18 | `assets/sprites/**` 34개 — 파일별 해시는 `assets/SHA256SUMS` | 플레이어·봇, 발판, 배경 |

가져오지 않은 것:
- Chickenz 의 `gun-*.png` 5개: 출처 표기가 없어 제외하고 도형으로 다시 그렸습니다.
- 음악(Pixabay Content Licence, 저장소에 없음)·도발 효과음·트레일러: 가져오지 않았습니다.
- Kenney Interface Sounds(CC0): 쓰지 않습니다(효과음은 코드로 생성).

사람 승인: **승인 전** — 이 대장의 에셋은 사람이 확인하고 승인해야 출시 목록에 오릅니다.

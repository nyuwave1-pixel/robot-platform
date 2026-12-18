# AI 게임 개발 도구

BEAUTY LIFE 개발에 쓰는 AI 도구 10종. 라이선스·버전은 2026-12-18 에 각 저장소에서 확인했다.

- **저장소에 들어 있는 것** (clone 만 하면 바로 사용): Sculta MCP · Blender MCP 설정(`.mcp.json`), pixelcore · MengTo 스킬(`.claude/skills/`, 버전은 `skills-lock.json`)
- **PC 마다 설치하는 것**: `bash scripts/setup.sh --ai` (Windows: `scripts\setup.ps1 -Ai`)

| # | 도구 | 라이선스 | 이 게임에서 쓰는 방법 | 설치 |
|---|---|---|---|---|
| 1 | [Claude Code Game Studios](https://github.com/Donchitos/Claude-Code-Game-Studios) | MIT | 새 미니게임 기획·프로토타입. `tools/game-studios` 에서 `claude` → `/prototype …`. 작업 규칙은 이미 `STUDIO_PRACTICES.md` 에 반영 | `--ai` (clone) |
| 2 | [Game-Anything](https://github.com/HKUDS/Game-Anything) | MIT | 이벤트용 미니게임을 별도 폴더에서 만들어 볼 때: `npx --yes game-anything@latest init` → `npx --no-install ga serve <이름>` | 설치 없음 (npx) |
| 3 | [Godot AI](https://github.com/hi-godot/godot-ai) | MIT | **Godot 프로젝트 전용**. 이 게임은 Vite + three.js 라 해당 없음. Godot 4.7+ 에서 AssetLib → "Godot AI" 애드온 → 플러그인 켜기 (uv 필요) | Godot 에디터에서 |
| 4 | [raea](https://github.com/shinyobjectz/raea) | FSL-1.1-ALv2 (도구 사용은 자유, 경쟁 제품 재배포 금지) | 홍보 영상·모션·컷신 렌더. `raea guide` 로 작업 기준 확인 | `--ai` (DirectX 12/Vulkan GPU 필요) |
| 5 | [pixelcore](https://github.com/xikhar/pixelcore) | MIT | 픽셀 아트 장면·UI·루프 애니메이션 (Claude Code 가 스킬로 자동 사용) | 저장소에 포함 |
| 6 | [Sculta](https://github.com/wrong-nebula/sculta) | GPL-3.0-or-later (도구. 만든 모델에는 적용 안 됨) | 코드로 가구·소품 3D 모델링. 예: `tools/sculta/furn_trolley.sculta` → `public/models/furn_trolley.glb` | 저장소에 포함 (`.mcp.json`, npx) |
| 7 | [Blender MCP](https://github.com/ahujasid/mcp-for-blender) (커뮤니티, 공식 아님) | GPL-3.0-or-later (일부 MIT) | Claude 가 Blender 를 직접 조작해 모델 수정. Blender 를 켜 둔 상태에서 사용 | `--ai` (`uvx mcp-for-blender setup`) |
| 8 | [Just Add Z](https://github.com/lurkar/just-add-z) | MIT | `/3d` 스튜디오: GLB 열기, Mixamo 동작 붙이기, 이펙트 시트. **Windows 10/11 정식, Mac 베타** | `--ai` (Claude Code 플러그인) |
| 9 | [MengTo Skills](https://github.com/MengTo/Skills) | MIT | three.js 게임 스킬 7종: optimize-threejs-games · build-mobile-threejs-games · build-game-audio-feedback · test-playable-web-games · build-ultra-realistic-game-interiors · design-glass-game-hud · ship-web-games | 저장소에 포함 |
| 10 | [ACE-Step 1.5](https://github.com/ACE-Step/ACE-Step-1.5) | MIT (모델 가중치는 HuggingFace 카드 따름) | 배경음악 생성. 아래 예시 참고 | `--ai` (`tools/ace-step`, NVIDIA GPU 권장) |

## 새 가구를 Sculta 로 만들기

```bash
cd tools/sculta
npx -y sculta-3d@0.4.7 eval --strict --scene --out ../../public/models/furn_<id>.glb --render furn_<id>.png furn_<id>.sculta
cd ../.. && npm run optimize:models
```
그다음 `src/three/Props.tsx` 의 `FURN_GLB` 와 `src/data/game.ts` 의 `INTERIOR` 에 `<id>` 를 추가한다.
Sculta 는 Z-up 으로 모델링하고 GLB 로 내보낼 때 Y-up(게임 좌표)으로 바꿔 준다. 바닥 중앙을 원점에 둔다.

## ACE-Step 으로 BGM 만들기

`tools/ace-step` 에서 `uv run python cli.py --config bgm.toml`. 예시 설정(라운지 BGM):

```toml
caption = "Soft lo-fi bossa nova lounge music for a cozy pastel beauty salon game. Warm nylon guitar, gentle rhodes piano, brushed drums, soft upright bass, light shaker, airy and relaxing, seamless loop feel, no vocals."
instrumental = true
lyrics = "[Instrumental]"
duration = 60
bpm = 92
keyscale = "F major"
timesignature = "4"
thinking = false
audio_format = "mp3"
```
결과는 `tools/ace-step/output/` 에 저장된다. 메모리가 16GB 이하인 PC(GPU 없음)에서는 `ACESTEP_VAE_DECODE_CHUNK_SIZE=32` 를 앞에 붙이고, LM 을 끄도록 `use_cot_metas/caption/lyrics/language = false` 를 함께 넣는다 (`public/audio/bgm_salon.mp3` 를 이 방법으로 CPU 에서 만들었다). 게임에 넣을 때는 `public/audio/bgm_*.mp3` 로 복사하고 `docs/ASSET_LICENSES.md` 에 기록한다.

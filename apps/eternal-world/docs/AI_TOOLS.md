# AI 게임 개발 도구

ETERNAL WORLD 개발에 쓰는 AI 도구 10종 (BEAUTY LIFE 와 같은 묶음). 라이선스·버전은 2026-12-18 에 각 저장소에서 확인했다.

- **저장소에 들어 있는 것** (clone 만 하면 바로 사용): Sculta MCP · Blender MCP 설정(`.mcp.json`), pixelcore · MengTo 스킬(`.claude/skills/`, 버전은 `skills-lock.json`)
- **PC 마다 설치하는 것** (Windows): `powershell -ExecutionPolicy Bypass -File unity\Tools\setup-pc.ps1 -Steps ai`

| # | 도구 | 라이선스 | 이 게임에서 쓰는 방법 | 설치 |
|---|---|---|---|---|
| 1 | [Claude Code Game Studios](https://github.com/Donchitos/Claude-Code-Game-Studios) | MIT | 새 콘텐츠(던전·이벤트) 기획·프로토타입. `tools/game-studios` 에서 `claude` → `/prototype …` | `ai` 단계 (clone) |
| 2 | [Game-Anything](https://github.com/HKUDS/Game-Anything) | MIT | 이벤트용 미니게임을 별도 폴더에서 만들어 볼 때: `npx --yes game-anything@latest init` → `npx --no-install ga serve <이름>` | 설치 없음 (npx) |
| 3 | [Godot AI](https://github.com/hi-godot/godot-ai) | MIT | **Godot 전용**. 이 게임은 웹(Phaser) + Unity 라 해당 없음 | — |
| 4 | [raea](https://github.com/shinyobjectz/raea) | FSL-1.1-ALv2 (도구 사용은 자유, 경쟁 제품 재배포 금지) | 홍보 영상·컷신 렌더. `raea guide` 로 작업 기준 확인 | `ai` 단계 (DirectX 12/Vulkan GPU) |
| 5 | [pixelcore](https://github.com/xikhar/pixelcore) | MIT | 웹 클라이언트 픽셀 스프라이트 (직업 · 몬스터 · 보스 · 펫). 아래 "픽셀 스프라이트" 참고 | 저장소에 포함 |
| 6 | [Sculta](https://github.com/wrong-nebula/sculta) | GPL-3.0-or-later (도구. 만든 모델에는 적용 안 됨) | Unity 지형 장식 3D 모델. 아래 "Unity 장식 모델" 참고 | 저장소에 포함 (`.mcp.json`, npx) |
| 7 | [Blender MCP](https://github.com/ahujasid/mcp-for-blender) (커뮤니티, 공식 아님) | GPL-3.0-or-later (일부 MIT) | Claude 가 Blender 를 직접 조작해 모델 수정. Blender 를 켜 둔 상태에서 사용 | `ai` 단계 (`uvx mcp-for-blender setup`) |
| 8 | [Just Add Z](https://github.com/lurkar/just-add-z) | MIT | `/3d` 스튜디오: FBX/GLB 열기, Mixamo 동작 붙이기 (Unity 캐릭터 애니메이션). **Windows 10/11 정식** | `ai` 단계 (Claude Code 플러그인) |
| 9 | [MengTo Skills](https://github.com/MengTo/Skills) | MIT | 웹 게임 스킬 3종: build-game-audio-feedback · test-playable-web-games · ship-web-games | 저장소에 포함 |
| 10 | [ACE-Step 1.5](https://github.com/ACE-Step/ACE-Step-1.5) | MIT (모델 가중치는 HuggingFace 카드 따름. 생성물 상업 이용 가능) | 배경음악. 아래 "BGM" 참고 | `ai` 단계 (`tools/ace-step`, NVIDIA GPU 권장) |

## 픽셀 스프라이트 (pixelcore)

`client/public/sprites/` — 실제 픽셀을 2배로 키운 PNG. 한 장이 **4칸 가로 시트**: 0 쉼 · 1 들숨 · 2 공격 준비 · 3 공격. 게임은 0↔1 을 숨쉬기로 반복하고, 공격 때 2→3→0 을 한 번 튼다 (영웅은 때릴 때마다, 월드 보스는 내려찍기 때). 원본 페이지는 `tools/pixelcore/` 의 `heroes.js` (직업 4) 와 `creatures.js` (몬스터 12 · 월드 보스 3 · 펫 6, `?set=mon|boss|pet`). 프레임은 `&f=0..3` 으로 고른다.

| 묶음 | 칸 (실제 픽셀) | 한 칸 텍스처 | 방향 |
|---|---|---|---|
| hero | 25×33 | 50×66 | 오른쪽 (몬스터를 봄) |
| mon · boss | 30×28 · 80×80 | 60×56 · 160×160 | 왼쪽 (주인공을 봄) |
| pet | 20×20 | 40×40 | 오른쪽 |

```bash
S=$PWD/.claude/skills/pixelcore P=/tmp/ew_px
node $S/scripts/new-project.mjs $P --kind character && cp tools/pixelcore/creatures.js $P/main.js
for f in 0 1 2 3; do (cd $P && node $S/scripts/shot.mjs "index.html?set=mon&f=$f" --out shots/mon_f$f.png --view final,depth --scale 1 --t 0); done
python3 tools/pixelcore/cutout.py $P/shots/mon client/public/sprites mon 30 28 keep slime boar goblin wolf treant shade_archer cave_bat kobold golem frost_wolf ice_troll frost_wyrm
```
직업은 `heroes.js` 를 main.js 로 두고 `cutout.py $P/shots/hero … hero 25 33 flip warrior mage ranger assassin`. id 순서는 각 페이지의 목록과 같아야 한다.
스프라이트를 못 불러오면 `WorldScene.makeTextures` 의 코드 그림이 대신 쓰인다 (동작 없이 위아래로만 흔들림).

### 지역 장식 · 바닥 타일

`tools/pixelcore/scenery.js` 한 페이지: `?set=props` 는 장식 12칸 (46×56 실제 픽셀, 발끝 51행: 나무 · 고목 · 전나무 · 바위 · 광석 · 수정 · 꽃 · 약초 · 연못 · 횃불 · 얼음 · 모닥불), `?set=tiles` 는 바닥 15칸 (36×18 픽셀 마름모, 지역 5곳 × 3가지). 프레임이 없으니 한 번만 찍는다.

```bash
cp tools/pixelcore/scenery.js $P/main.js
for s in props tiles; do (cd $P && node $S/scripts/shot.mjs "index.html?set=$s" --out shots/$s.png --view final,depth --scale 1 --t 0); done
python3 tools/pixelcore/cutout.py $P/shots/props client/public/sprites prop 46 56 trim tree oldtree pine rock ore crystal flower herb pond torch ice camp
python3 tools/pixelcore/cutout.py $P/shots/tiles client/public/sprites tile 36 18 keep $(for z in aether_plains ancient_forest deep_mine frost_canyon world_boss; do echo ${z}_0 ${z}_1 ${z}_2; done)
```
`trim` 은 그림만 남기되 발끝을 높이의 0.92 에 둔다 (게임의 origin · 이름표 높이와 맞음). 장식은 코드 그림과 같은 키 (`tree` …) 로, 타일은 `tile_<지역>_<0..2>` 로 불러오고, 없으면 이전 코드 그림 · 단색 마름모가 쓰인다.

## 아이콘 (픽셀): 아이템 · 스킬 · 생활 · 아레나 등급 · 펫

`python3 tools/pixelcore/icons.py` 가 아이템마다 16×16 PNG `client/public/sprites/item_<id>.png` 를 그린다 (PIL 도형 + 자동 음영 · 외곽선, 장비는 단계별 금속색).
같은 스크립트가 `skill_<id>` · `life_<id>` · `tier_<id>` · 하단 탭 `tab_<id>` · 패널 틀 `ui_frame` (index.css 의 `.panel` border-image) 도 그리고, 펫 시트 `pet_<id>.png` 첫 칸을 잘라 `peticon_<id>` 를 만든다.
UI 의 `Pix` (`ItemIcon` 도 이걸 씀) 가 이 그림을 pixelated 로 키워 쓰고, 파일이 없으면 `shared/data.ts` 의 이모지를 쓴다. 아이템을 새로 넣으면 이 스크립트의 표에도 넣는다 (`tests/item_icons.test.ts` 가 빠진 그림을 잡는다).

## Unity 장식 모델 (Sculta)

`unity/Tools/sculta/prop_*.sculta` → `prop_*.glb` (저장소에 포함) → `setup-pc.ps1 -Steps models` 가 Blender 로 FBX 로 바꿔 `Assets/Resources/Models/` 에 넣는다.
재질 이름 `leaf`(나무 잎) · `stone`(바위)은 `WorldView` 가 지역 색으로 바꾼다. 모델이 없으면 기본 도형을 쓴다.

```bash
cd unity/Tools/sculta
npx -y sculta-3d@0.4.7 eval --strict --scene --out prop_tree.glb --render prop_tree.png prop_tree.sculta
```
Sculta 기본 도형은 중심이 원점이라 `move(0, 0, 높이/2)` 로 바닥에 올린다.

## BGM (ACE-Step)

`client/public/audio/bgm_field.mp3` (필드·던전), `bgm_boss.mp3` (월드 보스). 효과음은 `client/src/game/audio.ts` 에서 WebAudio 로 합성한다 (파일 없음).
`tools/ace-step` 에서 `uv run python cli.py --config bgm.toml`. 필드 BGM 설정:

```toml
caption = "Heroic orchestral fantasy adventure field theme for a pixel MMORPG. Bright strings, french horn melody, harp arpeggios, light snare and timpani, hopeful and adventurous, seamless loop feel, no vocals."
instrumental = true
lyrics = "[Instrumental]"
duration = 60
bpm = 110
keyscale = "D major"
timesignature = "4"
thinking = false
audio_format = "mp3"
```
보스 BGM 은 caption 을 `"Epic dark fantasy boss battle music. Driving low strings ostinato, pounding taiko and orchestral drums, brass stabs, choir pads, tense and powerful, seamless loop feel, no vocals."`, `bpm = 140`, `keyscale = "D minor"` 로 바꾼다.
GPU 없이 16GB 이하 PC 에서는 `ACESTEP_VAE_DECODE_CHUNK_SIZE=32` 를 앞에 붙이고 `use_cot_metas/caption/lyrics/language = false`, `use_format = false`, `device = "cpu"` 를 넣는다 (지금 들어 있는 두 곡을 이렇게 CPU 에서 만들었다).

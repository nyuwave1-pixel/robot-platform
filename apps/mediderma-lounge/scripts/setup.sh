#!/usr/bin/env bash
# BEAUTY LIFE(뷰티 라이프) 개발 환경 한 번에 준비 (macOS · Linux · WSL)
#   bash scripts/setup.sh            # 게임 개발만 (Node 의존성)
#   bash scripts/setup.sh --blender  # + Blender 파이프라인 (Python 3.13 가상환경 .bl)
#   bash scripts/setup.sh --assets   # + 무료 에셋 원본 내려받기 (수백 MB, Blender 로 다시 만들 때만 필요)
#   bash scripts/setup.sh --smoke    # + 헤드리스 브라우저 점검용 Playwright
#   bash scripts/setup.sh --ai       # + AI 게임 개발 도구 (docs/AI_TOOLS.md): raea · Blender MCP · Just Add Z · ACE-Step · Game Studios
set -euo pipefail
cd "$(dirname "$0")/.."
want() { [[ " ${ARGS[*]-} " == *" $1 "* ]]; }
ARGS=("$@")

echo "▶ Node $(node -v 2>/dev/null || echo '없음')"
node -e 'process.exit(+process.versions.node.split(".")[0] >= 20 ? 0 : 1)' || { echo "Node 20 이상이 필요합니다 (.nvmrc = 22). https://nodejs.org"; exit 1; }
npm ci

if want --blender || want --assets; then
  PY=${PYTHON:-python3.13}
  command -v "$PY" >/dev/null || { echo "Python 3.13 이 필요합니다 (bpy 5.3). PYTHON=경로 로 지정할 수 있습니다."; exit 1; }
  [ -d .bl ] || "$PY" -m venv .bl
  .bl/bin/pip install -q -r tools/blender/requirements.txt
  echo "▶ Blender(bpy) 준비됨: .bl/bin/python tools/blender/<스크립트>.py"
fi
if want --assets; then
  .bl/bin/python tools/assets/fetch_free_assets.py
fi
if want --smoke; then
  npm i --no-save playwright
  npx playwright install chromium
fi
if want --ai; then
  # Sculta · pixelcore · MengTo 스킬은 저장소(.mcp.json · .claude/skills)에 이미 들어 있다
  command -v uv >/dev/null || curl -LsSf https://astral.sh/uv/install.sh | sh
  export PATH="$HOME/.local/bin:$PATH"
  curl -fsSL https://raea.io/install | sh                          # raea (GPU: DirectX 12 / Vulkan)
  uvx mcp-for-blender setup                                         # Blender MCP 애드온 + AI 앱 연결
  command -v claude >/dev/null && claude plugin install just-add-z --marketplace lurkar/just-add-z || echo "Just Add Z: Claude Code 에서 /plugin install just-add-z --marketplace lurkar/just-add-z"
  [ -d tools/ace-step ] || git clone --depth 1 https://github.com/ACE-Step/ACE-Step-1.5.git tools/ace-step
  (cd tools/ace-step && uv sync)                                    # BGM 생성 (NVIDIA GPU 권장)
  [ -d tools/game-studios ] || git clone --depth 1 https://github.com/Donchitos/Claude-Code-Game-Studios.git tools/game-studios
  echo "▶ AI 도구 준비됨 — 사용법: docs/AI_TOOLS.md"
fi
npm run -s setup

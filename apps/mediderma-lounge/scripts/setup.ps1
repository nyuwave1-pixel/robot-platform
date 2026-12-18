# BEAUTY LIFE(뷰티 라이프) 개발 환경 한 번에 준비 (Windows PowerShell)
#   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1            # 게임 개발만
#   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Blender   # + Blender 파이프라인 (.bl)
#   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Assets    # + 무료 에셋 원본 (수백 MB)
#   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Smoke     # + Playwright
#   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Ai        # + AI 게임 개발 도구 (docs/AI_TOOLS.md)
param([switch]$Blender, [switch]$Assets, [switch]$Smoke, [switch]$Ai)
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

$nodeMajor = [int]((node -v).TrimStart("v").Split(".")[0])
if ($nodeMajor -lt 20) { throw "Node 20 이상이 필요합니다 (.nvmrc = 22). https://nodejs.org" }
npm ci

if ($Blender -or $Assets) {
  if (-not (Test-Path .bl)) { py -3.13 -m venv .bl }
  .\.bl\Scripts\pip.exe install -q -r tools\blender\requirements.txt
  Write-Host "Blender(bpy) 준비됨: .\.bl\Scripts\python.exe tools\blender\<스크립트>.py"
}
if ($Assets) { .\.bl\Scripts\python.exe tools\assets\fetch_free_assets.py }
if ($Smoke) {
  npm i --no-save playwright
  npx playwright install chromium
}
if ($Ai) {
  # Sculta · pixelcore · MengTo 스킬은 저장소(.mcp.json · .claude/skills)에 이미 들어 있다
  if (-not (Get-Command uv -ErrorAction SilentlyContinue)) { winget install --id=astral-sh.uv -e; $env:Path += ";$HOME\.local\bin" }
  irm https://raea.io/install.ps1 | iex                             # raea (GPU: DirectX 12 / Vulkan)
  uvx mcp-for-blender setup                                         # Blender MCP 애드온 + AI 앱 연결
  if (Get-Command claude -ErrorAction SilentlyContinue) { claude plugin install just-add-z --marketplace lurkar/just-add-z } else { Write-Host "Just Add Z: Claude Code 에서 /plugin install just-add-z --marketplace lurkar/just-add-z" }
  if (-not (Test-Path tools\ace-step)) { git clone --depth 1 https://github.com/ACE-Step/ACE-Step-1.5.git tools\ace-step }
  Push-Location tools\ace-step; uv sync; Pop-Location             # BGM 생성 (NVIDIA GPU 권장)
  if (-not (Test-Path tools\game-studios)) { git clone --depth 1 https://github.com/Donchitos/Claude-Code-Game-Studios.git tools\game-studios }
  Write-Host "AI 도구 준비됨 — 사용법: docs/AI_TOOLS.md"
}
npm run -s setup

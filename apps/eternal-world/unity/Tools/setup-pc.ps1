# ETERNAL WORLD Unity 클라이언트 — 작업 PC 설정 · 확인 스크립트 (Windows PowerShell 5.1 / 7)
# 하는 일 (단계별로 -Steps 로 골라 실행 가능):
#   worktree : C:\개발\robot-platform 에서 이 브랜치를 별도 폴더(worktree)로 꺼낸다 (기존 체크아웃 브랜치는 건드리지 않음)
#   packages : Unity 내장 패키지(uGUI · Test Framework · 엔진 모듈)로 Packages\manifest.json 작성
#   font     : Noto Sans KR (SIL OFL 1.1) 과 라이선스 파일을 내려받는다
#   models   : Blender 로 캐릭터 · 몬스터 FBX 와 미리보기 PNG 생성
#   setup    : Unity 배치 모드로 프로젝트 설정 · 씬 생성
#   test     : EditMode 테스트
#   win      : Windows 빌드 + 데모 화면 캡처 (서버 없이 이펙트 · 모델 확인)
#   webgl    : WebGL 빌드
#   ai       : AI 게임 개발 도구 (raea · Blender MCP · Just Add Z · ACE-Step · Game Studios) — 기본 단계에는 없음, -Steps ai 로 실행
# 예) powershell -ExecutionPolicy Bypass -File setup-pc.ps1
#     powershell -ExecutionPolicy Bypass -File setup-pc.ps1 -Steps models,setup,test
param(
  [string]$RepoMain = "C:\개발\robot-platform",
  [string]$Root = "C:\개발\eternal-world-unity",
  [string]$Branch = "claude/intelligent-curie-zpqkfm",
  [string]$Unity = "C:\Program Files\Unity\Hub\Editor\6000.6.12f1\Editor\Unity.exe",
  [string]$Blender = "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe",
  [string[]]$Steps = @("worktree", "packages", "font", "models", "setup", "test", "win", "webgl")
)
$ErrorActionPreference = "Stop"
# 진행 표시줄이 켜져 있으면 Windows PowerShell 5.1 의 내려받기가 매우 느려진다
$ProgressPreference = "SilentlyContinue"
[Console]::OutputEncoding = [Text.Encoding]::UTF8

$App = Join-Path $Root "apps\eternal-world"
$Proj = Join-Path $App "unity\EternalWorld"
$Builds = Join-Path $App "unity\Builds"
$Logs = Join-Path $Builds "logs"

# -File 로 실행하면 "a,b" 가 한 문자열로 들어오므로 쉼표로 나눈다
$Steps = @($Steps | ForEach-Object { $_ -split "," } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
function Step($name) { return $Steps -contains $name }
function Say($msg) { Write-Host "[EW] $msg" -ForegroundColor Cyan }

function Run-Unity($label, [string[]]$unityArgs) {
  New-Item -ItemType Directory -Force -Path $Logs | Out-Null
  $log = Join-Path $Logs "$label.log"
  Say "Unity $label ... (로그: $log)"
  $p = Start-Process -FilePath $Unity -ArgumentList (@("-batchmode", "-nographics", "-projectPath", "`"$Proj`"", "-logFile", "`"$log`"") + $unityArgs) -Wait -PassThru -NoNewWindow
  Select-String -Path $log -Pattern "\[EW-BUILD\]|error CS|Exception|Test run|Tests? (passed|failed)" -ErrorAction SilentlyContinue | Select-Object -Last 40 | ForEach-Object { $_.Line }
  if ($p.ExitCode -ne 0) { throw "Unity $label 실패 (exit $($p.ExitCode)) — $log 확인" }
}

# 1) worktree
if (Step "worktree") {
  if (Test-Path (Join-Path $Root ".git")) {
    Say "worktree 있음 → 최신으로"
    git -C $Root pull --ff-only
  } else {
    Say "worktree 만들기: $Root ($Branch)"
    git -C $RepoMain fetch origin "+refs/heads/${Branch}:refs/remotes/origin/${Branch}"
    git -C $RepoMain worktree add --track -b $Branch $Root "origin/$Branch"
  }
}

# 2) 패키지 (Unity 에 들어 있는 버전을 그대로 씀)
if (Step "packages") {
  $builtin = Join-Path (Split-Path $Unity) "Data\Resources\PackageManager\BuiltInPackages"
  $deps = [ordered]@{}
  Get-ChildItem $builtin -Directory | ForEach-Object {
    $pj = Join-Path $_.FullName "package.json"
    if (Test-Path $pj) {
      $info = Get-Content $pj -Raw -Encoding UTF8 | ConvertFrom-Json
      if ($info.name -like "com.unity.modules.*" -or $info.name -in @("com.unity.ugui", "com.unity.test-framework")) { $deps[$info.name] = $info.version }
    }
  }
  if (-not $deps.Contains("com.unity.ugui")) { Write-Warning "com.unity.ugui 를 내장 패키지에서 찾지 못했습니다" }
  if (-not $deps.Contains("com.unity.test-framework")) { Write-Warning "com.unity.test-framework 를 내장 패키지에서 찾지 못했습니다" }
  New-Item -ItemType Directory -Force -Path (Join-Path $Proj "Packages") | Out-Null
  $manifest = Join-Path $Proj "Packages\manifest.json"
  if (-not (Test-Path $manifest)) {
    # Unity 의 JSON 파서는 BOM 을 받지 않는다 → BOM 없는 UTF-8 로 쓴다 (PS 5.1 의 -Encoding UTF8 은 BOM 을 붙임)
    $json = @{ dependencies = $deps; testables = @() } | ConvertTo-Json -Depth 4
    [IO.File]::WriteAllText($manifest, $json, (New-Object Text.UTF8Encoding($false)))
    Say "manifest.json 작성 ($($deps.Count) 패키지)"
  } else {
    $bytes = [IO.File]::ReadAllBytes($manifest)
    if ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF) {
      [IO.File]::WriteAllBytes($manifest, $bytes[3..($bytes.Length - 1)])
      Say "manifest.json 의 BOM 제거"
    } else { Say "manifest.json 있음 (그대로 둠)" }
  }
}

# 3) 글꼴 — Noto Sans KR (OFL). 맑은 고딕 등 OS 글꼴은 재배포 금지라 쓰지 않음
if (Step "font") {
  $fonts = Join-Path $Proj "Assets\Resources\Fonts"
  New-Item -ItemType Directory -Force -Path $fonts | Out-Null
  $ttf = Join-Path $fonts "NotoSansKR.ttf"
  if (-not (Test-Path $ttf)) {
    Say "Noto Sans KR 내려받기"
    Invoke-WebRequest -UseBasicParsing "https://github.com/google/fonts/raw/main/ofl/notosanskr/NotoSansKR%5Bwght%5D.ttf" -OutFile $ttf
    Invoke-WebRequest -UseBasicParsing "https://github.com/google/fonts/raw/main/ofl/notosanskr/OFL.txt" -OutFile (Join-Path $fonts "NotoSansKR-OFL.txt")
  }
  Say ("글꼴: {0:N1} MB" -f ((Get-Item $ttf).Length / 1MB))
}

# AI 도구 — Sculta · pixelcore · MengTo 스킬은 저장소(.mcp.json · .claude/skills)에 이미 들어 있다. 사용법: docs/AI_TOOLS.md
if (Step "ai") {
  Push-Location $App
  if (-not (Get-Command uv -ErrorAction SilentlyContinue)) { winget install --id=astral-sh.uv -e; $env:Path += ";$HOME\.local\bin" }
  irm https://raea.io/install.ps1 | iex                             # raea (GPU: DirectX 12 / Vulkan)
  uvx mcp-for-blender setup                                         # Blender MCP 애드온 + AI 앱 연결
  if (Get-Command claude -ErrorAction SilentlyContinue) { claude plugin install just-add-z --marketplace lurkar/just-add-z } else { Say "Just Add Z: Claude Code 에서 /plugin install just-add-z --marketplace lurkar/just-add-z" }
  if (-not (Test-Path tools\ace-step)) { git clone --depth 1 https://github.com/ACE-Step/ACE-Step-1.5.git tools\ace-step }
  Push-Location tools\ace-step; uv sync; Pop-Location             # BGM 생성 (NVIDIA GPU 권장)
  if (-not (Test-Path tools\game-studios)) { git clone --depth 1 https://github.com/Donchitos/Claude-Code-Game-Studios.git tools\game-studios }
  Pop-Location
  Say "AI 도구 준비됨"
}

# 4) 모델 — Blender (화면 없이)
if (Step "models") {
  $py = Join-Path $App "unity\Tools\blender\make_models.py"
  $data = Join-Path $Proj "Assets\Resources\ew_data.json"
  $out = Join-Path $Proj "Assets\Resources\Models"
  $prev = Join-Path $Builds "model-previews"
  Say "Blender 모델 생성"
  # Blender 는 경고를 stderr 로 내보낸다: Stop 상태면 PowerShell 이 그걸 오류로 보고 멈추므로 잠시 Continue
  $prevEap = $ErrorActionPreference; $ErrorActionPreference = "Continue"
  & $Blender -b --factory-startup --python $py -- --data $data --out $out --preview $prev 2>&1 | ForEach-Object { "$_" } | Where-Object { $_ -match "\[EW\]|Error|Traceback" }
  $ErrorActionPreference = $prevEap
  if ($LASTEXITCODE -ne 0) { throw "Blender 실패 (exit $LASTEXITCODE)" }
}

# 5~8) Unity
if (Step "setup") { Run-Unity "setup" @("-quit", "-executeMethod", "EternalWorld.EditorTools.EwBuild.Setup") }
if (Step "test") {
  $xml = Join-Path $Logs "editmode-results.xml"
  Run-Unity "test" @("-runTests", "-testPlatform", "EditMode", "-testResults", "`"$xml`"")
  [xml]$r = Get-Content $xml
  $t = $r.'test-run'
  Say "EditMode 테스트: 통과 $($t.passed) / 실패 $($t.failed) / 전체 $($t.total)"
}
if (Step "win") {
  Run-Unity "build-win" @("-quit", "-executeMethod", "EternalWorld.EditorTools.EwBuild.BuildWindows")
  $exe = Join-Path $Builds "Win\EternalWorld.exe"
  $shots = Join-Path $Builds "shots"
  New-Item -ItemType Directory -Force -Path $shots | Out-Null
  foreach ($cls in @("warrior", "mage", "ranger", "assassin")) {
    Say "데모 캡처: $cls"
    $plog = Join-Path $Logs "demo-$cls.log"
    $p = Start-Process -FilePath $exe -ArgumentList @("-ewDemo", "-ewClass", $cls, "-ewShot", "`"$(Join-Path $shots $cls)`"", "-ewShotDelay", "7", "-ewLevelUp", "-screen-width", "1280", "-screen-height", "720", "-screen-fullscreen", "0", "-logFile", "`"$plog`"") -PassThru
    if (-not $p.WaitForExit(60000)) { $p.Kill(); Write-Warning "$cls 데모가 60초 안에 끝나지 않음" }
    Select-String -Path $plog -Pattern "\[EW\]|Exception" | ForEach-Object { $_.Line }
  }
}
if (Step "webgl") { Run-Unity "build-webgl" @("-quit", "-executeMethod", "EternalWorld.EditorTools.EwBuild.BuildWebGL") }
Say "끝"

$ErrorActionPreference = "Continue"
$ascii = "C:\ewu"
git -C $ascii status --short 2>&1 | ForEach-Object { "[before] $_" }
git -C $ascii checkout -- apps/eternal-world/unity/EternalWorld/Packages/manifest.json 2>&1 | ForEach-Object { "$_" }
git -C $ascii pull --ff-only 2>&1 | ForEach-Object { "$_" }
git -C $ascii log --oneline -1
$ps = Join-Path $ascii "apps\eternal-world\unity\Tools\setup-pc.ps1"
& powershell -NoProfile -ExecutionPolicy Bypass -File $ps -Root $ascii -Steps "win" 2>&1 | ForEach-Object { "$_" }
Write-Output "[RUN] EXIT $LASTEXITCODE"
git -C $ascii status --short 2>&1 | ForEach-Object { "[after] $_" }

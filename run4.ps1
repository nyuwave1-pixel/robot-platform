$ErrorActionPreference = "Continue"
$ascii = "C:\ewu"
$ps = Join-Path $ascii "apps\eternal-world\unity\Tools\setup-pc.ps1"
& powershell -NoProfile -ExecutionPolicy Bypass -File $ps -Root $ascii -Steps "win" 2>&1 | ForEach-Object { "$_" }
Write-Output "[RUN] EXIT $LASTEXITCODE"
git -C $ascii status --short 2>&1 | ForEach-Object { "$_" }

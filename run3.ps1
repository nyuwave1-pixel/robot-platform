$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$ascii = "C:\ewu"
# stop ONLY this project's Unity (other Unity projects stay open) and earlier runners
Get-CimInstance Win32_Process -Filter "Name='Unity.exe'" | Where-Object { $_.CommandLine -like "*eternal-world-unity*" -or $_.CommandLine -like "*C:\ewu*" } | ForEach-Object { Write-Output "[RUN] stop Unity $($_.ProcessId)"; Stop-Process -Id $_.ProcessId -Force }
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like "*setup-pc.ps1*" -or $_.CommandLine -like "*run2.ps1*" } | ForEach-Object { Write-Output "[RUN] stop runner $($_.ProcessId)"; Stop-Process -Id $_.ProcessId -Force }
Start-Sleep 5
# ASCII-only path for Unity tools (junction to the Korean-named folder)
if (-not (Test-Path $ascii)) { cmd /c mklink /J $ascii $root | ForEach-Object { "$_" } }
$proj = Join-Path $root "apps\eternal-world\unity\EternalWorld"
Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $proj "Packages\packages-lock.json")
git -C $root checkout -- apps/eternal-world/unity/EternalWorld/Packages/manifest.json 2>&1 | ForEach-Object { "$_" }
git -C $root pull --ff-only 2>&1 | ForEach-Object { "$_" }
git -C $root log --oneline -1
$ps = Join-Path $ascii "apps\eternal-world\unity\Tools\setup-pc.ps1"
& powershell -NoProfile -ExecutionPolicy Bypass -File $ps -Root $ascii -Steps "setup,test" 2>&1 | ForEach-Object { "$_" }
Write-Output "[RUN] EXIT $LASTEXITCODE"

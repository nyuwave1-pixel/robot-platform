$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
# stop ONLY this project's Unity (other Unity projects stay open), and the previous runner
Get-CimInstance Win32_Process -Filter "Name='Unity.exe'" | Where-Object { $_.CommandLine -like "*eternal-world-unity*" } | ForEach-Object { Write-Output "[RUN] stop Unity $($_.ProcessId)"; Stop-Process -Id $_.ProcessId -Force }
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like "*setup-pc.ps1*" -or ($_.CommandLine -like "*run2.ps1*" -and $_.ProcessId -ne $PID) } | ForEach-Object { Write-Output "[RUN] stop runner $($_.ProcessId)"; Stop-Process -Id $_.ProcessId -Force }
Start-Sleep 5
$proj = Join-Path $root "apps\eternal-world\unity\EternalWorld"
Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $proj "Packages\manifest.json"), (Join-Path $proj "Packages\packages-lock.json")
Write-Output "[RUN] git pull"
git -C $root pull --ff-only 2>&1 | ForEach-Object { "$_" }
git -C $root log --oneline -1
$ps = Join-Path $root "apps\eternal-world\unity\Tools\setup-pc.ps1"
& powershell -NoProfile -ExecutionPolicy Bypass -File $ps -Steps "setup,test" 2>&1 | ForEach-Object { "$_" }
Write-Output "[RUN] EXIT $LASTEXITCODE"

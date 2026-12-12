param([string]$Steps = "packages,font,models,setup,test")
$list = @($Steps -split "," | ForEach-Object { $_.Trim() } | Where-Object { $_ })
& (Join-Path $PSScriptRoot "setup-pc.ps1") -Steps $list

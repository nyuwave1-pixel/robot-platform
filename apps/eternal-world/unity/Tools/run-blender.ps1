$app = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$proj = Join-Path $app "unity\EternalWorld"
$b = "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"
& $b -b --factory-startup --python (Join-Path $PSScriptRoot "blender\make_models.py") -- --data (Join-Path $proj "Assets\Resources\ew_data.json") --out (Join-Path $proj "Assets\Resources\Models") --preview (Join-Path $app "unity\Builds\model-previews") 2>&1
"EXIT $LASTEXITCODE"

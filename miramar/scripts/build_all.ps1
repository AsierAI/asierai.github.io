# Miramar 3D - pipeline completo + compilacion del visor
# Uso:  powershell -ExecutionPolicy Bypass -File scripts\build_all.ps1
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

if (-not (Test-Path '.venv\Scripts\python.exe')) {
    Write-Host 'No existe .venv. Creandolo...'
    python -m venv .venv
    & '.\.venv\Scripts\python.exe' -m pip install --disable-pip-version-check -r requirements.txt
}

& '.\.venv\Scripts\python.exe' scripts\build_all.py
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Push-Location viewer
if (-not (Test-Path 'node_modules')) {
    & npm.cmd install --no-audit --no-fund
}
& npm.cmd run build
$code = $LASTEXITCODE
Pop-Location
exit $code

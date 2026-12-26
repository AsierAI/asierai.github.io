@echo off
setlocal
cd /d "%~dp0"

if not exist "viewer\dist\index.html" (
  echo No existe viewer\dist\index.html.
  echo Compila primero el visor:
  echo    cd viewer
  echo    npm install
  echo    npm run build
  pause
  exit /b 1
)

if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" scripts\serve_viewer.py %*
) else (
  python scripts\serve_viewer.py %*
)
endlocal

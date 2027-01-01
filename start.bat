@echo off
cd /d "%~dp0"
start "" cmd /c "timeout /t 2 >nul & start http://localhost:8080"
where node >nul 2>nul
if %errorlevel%==0 (
  node tools\serve.js 8080
) else (
  echo Node.js not found - using the built-in Windows PowerShell server instead.
  powershell -NoProfile -ExecutionPolicy Bypass -File tools\serve.ps1 8080
)
pause

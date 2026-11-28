@echo off
cd /d "%~dp0"
title Photo & Video Overlay Studio (HEIC + All Formats)
echo ===================================================
echo   Photo ^& Video Overlay Studio - All Ratios ^& HEIC
echo ===================================================
echo Starting Smart Media Studio Server...
echo Opening in your browser in a moment...
rem Open the browser after the server has had time to start
start "" cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:8080/"
python studio_server.py
pause

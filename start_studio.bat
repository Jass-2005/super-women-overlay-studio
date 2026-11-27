@echo off
title Photo Overlay Studio (4:5 & 9:16)
echo ===================================================
echo     Photo Overlay Studio - 4:5 and 9:16
echo ===================================================
echo Starting local web server...
echo Opening in your browser...
start http://localhost:8080/
python -m http.server 8080
pause

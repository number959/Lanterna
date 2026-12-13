@echo off
rem Avvia inventario-veloce.ps1 dalla stessa cartella (per esempio la penna).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0inventario-veloce.ps1"
echo.
pause

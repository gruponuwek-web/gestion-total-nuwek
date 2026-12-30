@echo off
cd /d "%~dp0"
if not exist data mkdir data
echo.> data\detener.flag
if exist data\server.pid (
  for /f %%p in (data\server.pid) do taskkill /pid %%p /t /f >nul 2>nul
)
echo Grupo Nuwek se detuvo.
timeout /t 3 >nul

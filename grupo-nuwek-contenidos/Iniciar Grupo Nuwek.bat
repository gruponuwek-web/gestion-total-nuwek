@echo off
title Grupo Nuwek (no cierres esta ventana)
cd /d "%~dp0"
where node >nul 2>nul || (echo Necesitas instalar Node.js desde https://nodejs.org & pause & exit /b)
if not exist node_modules (echo Instalando por primera vez... & call npm install)
if not exist .env copy .env.example .env >nul
if exist data\detener.flag del data\detener.flag
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 60;$i++){try{Invoke-WebRequest -UseBasicParsing http://localhost:3010/api/me -TimeoutSec 2 | Out-Null; break}catch{Start-Sleep 1}}; Start-Process http://localhost:3010"
:loop
node server.js
if %errorlevel%==2 (pause & exit /b)
if exist data\detener.flag (del data\detener.flag & exit /b)
echo.
echo El servidor se detuvo. Se reinicia en 5 segundos (cierra esta ventana para apagarlo)...
timeout /t 5 >nul
goto loop

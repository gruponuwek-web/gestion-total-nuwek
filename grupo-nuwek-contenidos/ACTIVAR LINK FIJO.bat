@echo off
rem Activa el link fijo y gratuito de Grupo Nuwek con Tailscale Funnel.
rem Si en esta computadora ya hay otros paneles con link fijo (puertos 443 y 8443),
rem Nuwek usa el puerto 10000: https://<tu-computadora>.<tu-red>.ts.net:10000
net session >nul 2>&1 || (powershell -NoProfile -Command "Start-Process -Verb RunAs -FilePath '%~f0'" & exit /b)
setlocal EnableDelayedExpansion
cd /d "%~dp0"
title Link fijo - Grupo Nuwek
set "TS=%ProgramFiles%\Tailscale\tailscale.exe"
set "R=%~dp0data\diagnostico-link.txt"
if not exist data mkdir data
echo Reporte %date% %time% > "%R%"

echo.
echo ===== PASO 1 de 4: Instalar Tailscale =====
if not exist "%TS%" (
  echo Instalando Tailscale...
  winget install -e --id Tailscale.Tailscale --accept-package-agreements --accept-source-agreements >> "%R%" 2>&1
)
if not exist "%TS%" (
  echo No se pudo instalar solo. Descarga Tailscale para Windows, instalalo y vuelve a abrir este archivo.
  start https://tailscale.com/download/windows
  pause & exit /b
)

echo.
echo ===== PASO 2 de 4: Entrar a tu cuenta de Tailscale =====
echo Si se abre el navegador, entra con la misma cuenta de los otros paneles. Luego regresa aqui.
"%TS%" up --unattended
"%TS%" status >nul 2>&1 || (echo No se pudo conectar Tailscale. & pause & exit /b)

echo.
echo ===== PASO 3 de 4: Encender el link publico (Funnel) =====
echo Si aparece "Funnel is not enabled", abre el link, presiona "Enable" y regresa.
set "PUERTO=443"
for /f "usebackq delims=" %%p in (`powershell -NoProfile -Command "$s = (& '%TS%' funnel status 2>$null) -join [char]10; if ($s -match 'ts\.net \(Funnel on\)\s*\n\|-- / proxy http://127\.0\.0\.1:(\d+)' -and $matches[1] -ne '3010') { '10000' } else { '443' }"`) do set "PUERTO=%%p"
echo Puerto elegido para Nuwek: %PUERTO%
if "%PUERTO%"=="443" ("%TS%" funnel --bg 3010) else ("%TS%" funnel --bg --https=10000 3010)
"%TS%" funnel status >> "%R%" 2>&1
for /f "usebackq delims=" %%h in (`powershell -NoProfile -Command "((& '%TS%' status --json | ConvertFrom-Json).Self.DNSName).TrimEnd('.')"`) do set "HOST=%%h"
if "%HOST%"=="" (echo No se pudo leer el nombre de la computadora en Tailscale. & pause & exit /b)
if "%PUERTO%"=="443" (set "URL=https://%HOST%") else (set "URL=https://%HOST%:10000")
echo [link] %URL% >> "%R%"

echo.
echo ===== PASO 4 de 4: Configurar Grupo Nuwek =====
set "F=%~dp0data\settings.json"
if exist "%F%" copy /y "%F%" "%F%.antes-link-fijo" >nul
powershell -NoProfile -Command "$f='%F%'; $o=[ordered]@{}; if (Test-Path $f) { (Get-Content $f -Raw | ConvertFrom-Json).PSObject.Properties | ForEach-Object { $o[$_.Name] = $_.Value } }; $o['PUBLIC_URL']='%URL%'; $o['TUNNEL']=''; [IO.File]::WriteAllText($f, ($o | ConvertTo-Json), (New-Object Text.UTF8Encoding $false))" >> "%R%" 2>&1
rem Se apaga el proceso actual: el inicio automatico (servidor-oculto.bat) lo vuelve a encender en 5 segundos
if exist data\server.pid for /f %%p in (data\server.pid) do taskkill /pid %%p /t /f >nul 2>&1
echo Esperando 30 segundos a que encienda...
timeout /t 30 >nul
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 20 '%URL%/api/me'; '[prueba] OK ' + $r.StatusCode } catch { '[prueba] ' + $_.Exception.Message }" >> "%R%" 2>&1
(
 echo LINK FIJO DE GRUPO NUWEK - no cambia aunque se vaya la luz o el internet
 echo.
 echo   %URL%
 echo.
 echo Agrega en tu app de Meta la URI: %URL%/oauth/callback/meta
) > "%~dp0MI LINK FIJO.txt"
cls
type "%~dp0MI LINK FIJO.txt"
echo.
echo Si el panel no abre, revisa que el inicio automatico este activado o abre "Iniciar Grupo Nuwek.bat".
pause

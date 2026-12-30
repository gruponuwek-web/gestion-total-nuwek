@echo off
rem Instala el sistema de contenidos de Grupo Nuwek en esta computadora.
net session >nul 2>&1 || (powershell -NoProfile -Command "Start-Process -Verb RunAs -FilePath '%~f0'" & exit /b)
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\instalar-windows.ps1" -Agencias 1

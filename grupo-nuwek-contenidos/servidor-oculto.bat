@echo off
rem Lo usa el inicio automatico: corre el panel sin ventana y lo reinicia si se cae.
cd /d "%~dp0"
if not exist data mkdir data
if exist data\detener.flag del data\detener.flag
if not exist node_modules call npm install >> data\servidor.log 2>&1
:loop
node server.js >> data\servidor.log 2>&1
if %errorlevel%==2 exit /b
if exist data\detener.flag (del data\detener.flag & exit /b)
timeout /t 5 >nul
goto loop

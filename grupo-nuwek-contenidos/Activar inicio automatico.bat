@echo off
cd /d "%~dp0"
set "VBS=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Grupo Nuwek.vbs"
> "%VBS%" echo Set s = CreateObject("WScript.Shell")
>> "%VBS%" echo s.CurrentDirectory = "%~dp0"
>> "%VBS%" echo s.Run "cmd /c ""%~dp0servidor-oculto.bat""", 0, False
echo.
echo Listo. Grupo Nuwek se encendera solo (sin ventanas) cada vez que entres a Windows.
echo Para encenderlo ahora mismo sin reiniciar, se abrira en segundo plano.
wscript "%VBS%"
timeout /t 6 >nul
start "" http://localhost:3010
pause

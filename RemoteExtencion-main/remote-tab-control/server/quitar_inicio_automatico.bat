@echo off
REM Desactiva el inicio automatico del servidor (borra el acceso directo).
set "LNK=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\RemoteTab Server.lnk"
if exist "%LNK%" del "%LNK%"
echo Inicio automatico desactivado.
pause

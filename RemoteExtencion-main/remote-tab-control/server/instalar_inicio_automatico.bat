@echo off
REM Hace que el servidor se inicie solo al encender la PC (al iniciar sesion).
REM Crea un acceso directo a start_server.bat en la carpeta Inicio de Windows.
REM No necesita permisos de administrador.
setlocal
set "BASE=%~dp0"
set "LNK=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\RemoteTab Server.lnk"

powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:LNK); $s.TargetPath=$env:BASE+'start_server.bat'; $s.WorkingDirectory=$env:BASE; $s.WindowStyle=7; $s.Save()"

if not exist "%LNK%" goto error
echo.
echo Listo. El servidor se iniciara solo cada vez que inicies sesion en Windows.
echo Si mueves la carpeta del proyecto, vuelve a ejecutar este archivo.
echo Para desactivarlo usa quitar_inicio_automatico.bat
pause
exit /b 0

:error
echo.
echo No se pudo crear el acceso directo en la carpeta Inicio.
pause
exit /b 1

@echo off
chcp 65001 >nul
title Écoute à l'aveugle
cd /d "%~dp0entrainement"
set PYTHONUTF8=1
rem Le Python de base, avec les paquets de l'environnement : Windows (Contrôle intelligent des applications) bloque le python.exe de l'environnement.
set PYTHONPATH=%USERPROFILE%\jam-ia\venv\Lib\site-packages
"%USERPROFILE%\.local\share\uv\python\cpython-3.12-windows-x86_64-none\python.exe" comparer.py %*
pause

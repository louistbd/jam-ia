@echo off
chcp 65001 >nul
title Écoute à l'aveugle
cd /d "%~dp0entrainement"
set PYTHONUTF8=1
"%USERPROFILE%\jam-ia\venv\Scripts\python.exe" comparer.py %*
pause

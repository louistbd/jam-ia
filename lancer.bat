@echo off
cd /d "%~dp0"
if not exist node_modules call npm install
rem Le cerveau du groupe (modèle de Stanford sur la carte graphique), dans une fenêtre réduite.
set CERVEAU=%LOCALAPPDATA%\jam-ia\venv\Scripts\python.exe
if exist "%CERVEAU%" start "Cerveau du groupe" /min /d "%~dp0entrainement" "%CERVEAU%" serveur.py
call npm run dev
pause

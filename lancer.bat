@echo off
cd /d "%~dp0"
if not exist node_modules call npm install
rem Le cerveau du groupe (modèle de Stanford sur la carte graphique), dans une fenêtre réduite.
rem Le Python de base, avec les paquets de l'environnement : Windows (Contrôle intelligent des applications) bloque le python.exe de l'environnement.
set PYTHONPATH=%USERPROFILE%\jam-ia\venv\Lib\site-packages
set CERVEAU=%USERPROFILE%\.local\share\uv\python\cpython-3.12-windows-x86_64-none\python.exe
if exist "%CERVEAU%" start "Cerveau du groupe" /min /d "%~dp0entrainement" "%CERVEAU%" serveur.py
call npm run dev
pause

@echo off
chcp 65001 >nul
title Entraînement du cerveau du groupe
cd /d "%~dp0entrainement"
set PYTHONUTF8=1
rem Le Python de base, avec les paquets de l'environnement : Windows (Contrôle intelligent des applications) bloque le python.exe de l'environnement.
set PYTHONPATH=%USERPROFILE%\jam-ia\venv\Lib\site-packages
set PYTHON=%USERPROFILE%\.local\share\uv\python\cpython-3.12-windows-x86_64-none\python.exe
if not exist "%PYTHON%" (
  echo L'environnement Python n'est pas installé : voir entrainement\LISEZMOI.md.
  goto fin
)
echo.
echo  Ta carte graphique va apprendre au cerveau à jouer la contrebasse et le piano.
echo  Laisse l'ordinateur branché sur secteur et l'écran ouvert : capot fermé, Windows le met en veille.
echo  Tu peux fermer cette fenêtre à tout moment :
echo  relancé, l'entraînement reprend où il en était.
echo.
echo === 1. L'usine : préparer les exemples (une dizaine de minutes, la première fois) ===
"%PYTHON%" usine.py
if errorlevel 1 goto erreur
echo.
echo === 2. L'atelier : l'entraînement (quelques heures) ===
"%PYTHON%" atelier.py %*
if errorlevel 1 goto erreur
echo.
echo C'est fini : relance l'appli avec lancer.bat pour jouer avec la nouvelle version.
goto fin
:erreur
echo.
echo Quelque chose s'est arrêté : le message ci-dessus dit pourquoi.
:fin
pause

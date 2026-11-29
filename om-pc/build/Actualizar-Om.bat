@echo off
title Actualizar Om
echo.
echo  Actualizacion ligera de Om
echo  --------------------------
set "OM="
if exist "%LOCALAPPDATA%\Programs\Om\resources\app.asar" set "OM=%LOCALAPPDATA%\Programs\Om"
if not defined OM if exist "%ProgramFiles%\Om\resources\app.asar" set "OM=%ProgramFiles%\Om"
if not defined OM (
  echo  No encuentro Om instalado en este PC.
  echo  Si lo instalaste en otra carpeta, copia el archivo app.asar
  echo  dentro de la carpeta "resources" de Om, sustituyendo el que hay.
  echo.
  pause
  exit /b 1
)
if not exist "%~dp0app.asar" (
  echo  Falta el archivo app.asar junto a este programa. Descomprime todo el zip primero.
  pause
  exit /b 1
)
echo  Om esta en: %OM%
echo  Cerrando Om...
taskkill /IM Om.exe /F >nul 2>&1
timeout /t 2 /nobreak >nul
copy /Y "%OM%\resources\app.asar" "%OM%\resources\app.asar.anterior" >nul
copy /Y "%~dp0app.asar" "%OM%\resources\app.asar" >nul
if errorlevel 1 (
  echo.
  echo  No pude copiar la actualizacion.
  echo  Haz clic derecho en Actualizar-Om.bat y elige "Ejecutar como administrador".
  pause
  exit /b 1
)
echo  Listo: Om actualizado. Tus datos no se tocan.
echo  Abriendo Om...
start "" "%OM%\Om.exe"
timeout /t 3 >nul

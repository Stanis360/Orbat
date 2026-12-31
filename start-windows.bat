@echo off
title Baustellen-Server
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js fehlt. Bitte von https://nodejs.org installieren. & pause & exit /b)
set INSTALLIEREN=
if not exist "node_modules\nodemailer" set INSTALLIEREN=1
if defined INSTALLIEREN (
  echo Installiere Zusatzpaket fuer E-Mail ^(einmalig, braucht Internet^) ...
  call npm install --omit=dev --no-audit --no-fund
  if errorlevel 1 echo Hinweis: Installation fehlgeschlagen - der Server laeuft trotzdem, nur das Senden von E-Mails ist aus.
)
node server.js
pause

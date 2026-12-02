@echo off
title Baustellen-Server
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js fehlt. Bitte von https://nodejs.org installieren. & pause & exit /b)
if not exist "node_modules\@anthropic-ai\sdk" (
  echo Installiere das KI-Paket ^(einmalig, braucht Internet^) ...
  call npm install --omit=dev --no-audit --no-fund
  if errorlevel 1 echo Hinweis: Installation fehlgeschlagen - der Server laeuft trotzdem, nur der KI-Assistent ist aus.
)
node server.js
pause

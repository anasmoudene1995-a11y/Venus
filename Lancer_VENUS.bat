@echo off
title VENUS - Serveur local
cd /d "%~dp0"

netstat -ano | findstr ":3000 " | findstr "LISTENING" >nul
if %ERRORLEVEL% NEQ 0 (
  start "VENUS Server" /min cmd /c "node dist\server\index.js"
  timeout /t 2 /nobreak >nul
)

start "" "http://127.0.0.1:3000/"

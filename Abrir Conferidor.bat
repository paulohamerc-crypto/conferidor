@echo off
title Conferidor
cd /d "%~dp0"
if not exist programa\node.exe (echo Extraia o ZIP inteiro antes de abrir: botao direito, Extrair tudo. & goto fim)
programa\node.exe --use-system-ca programa\busca.js
:fim
echo.
pause

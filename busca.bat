@echo off
cd /d "%~dp0"
echo === Busca de notas (versao de teste) ===
where node >nul 2>nul || (echo Instale o Node.js em https://nodejs.org e abra este arquivo de novo. & goto fim)
if not exist busca.js (echo Falta o busca.js nesta pasta. Extraia o ZIP inteiro antes de abrir. & goto fim)
if not exist index.html (echo Falta o index.html nesta pasta. Extraia o ZIP inteiro. & goto fim)
node --use-system-ca busca.js
:fim
echo.
pause

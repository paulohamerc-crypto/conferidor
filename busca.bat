@echo off
cd /d "%~dp0"
echo === Busca de notas (versao de teste) ===
where node >nul 2>nul || (echo Instale o Node.js em https://nodejs.org e abra este arquivo de novo. & goto fim)
if not exist busca.js (echo Falta o busca.js nesta pasta. Extraia o ZIP inteiro antes de abrir. & goto fim)
set "CERT="
for %%f in (*.pfx *.p12) do set "CERT=%%f"
if not defined CERT (echo Coloque o certificado A1 ^(.pfx^) nesta pasta: %cd% & goto fim)
echo Certificado encontrado: "%CERT%"
set /p "CNPJ=CNPJ (so numeros): "
set /p "UF=Estado (ex: MS): "
node --use-system-ca busca.js "%CERT%" "%CNPJ%" "%UF%"
:fim
echo.
pause

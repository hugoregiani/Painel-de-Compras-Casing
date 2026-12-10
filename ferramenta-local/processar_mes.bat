@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo ERRO: Node.js nao foi encontrado neste computador.
  echo Baixe e instale em https://nodejs.org e tente de novo.
  echo.
  pause
  exit /b 1
)

if not "%~1"=="" (
  set "PASTA=%~1"
) else (
  for /f "delims=" %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd"') do set "DATAATUAL=%%i"
  echo Data de referencia do snapshot - formato AAAA-MM-DD.
  set /p "DATASNAP=Digite a data, ou aperte Enter para usar !DATAATUAL!: "
  if "!DATASNAP!"=="" set "DATASNAP=!DATAATUAL!"
  set "PASTA=entrada\!DATASNAP!"
)

echo.
echo Processando pasta: !PASTA!
echo.
node processar_snapshot.js "!PASTA!"
set "RC=!ERRORLEVEL!"

echo.
if "!RC!"=="0" (
  echo Pronto! O arquivo foi gerado na pasta saida\
  echo Va no painel: aba Carregar Dados - card Importar snapshot pre-processado - selecione esse arquivo .json
) else (
  echo Deu erro no processamento - veja a mensagem acima. Corrija e rode de novo.
)
echo.
pause

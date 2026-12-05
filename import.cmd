@echo off
setlocal enableextensions enabledelayedexpansion

rem ============================================================
rem  IMPORT stack Docker "Tombolata" <- cartella .\export
rem  Da lanciare nella cartella del progetto (dove c'e'
rem  docker-compose.yml), con accanto la cartella "export".
rem
rem  Ripristina immagini, DATI MongoDB (mongorestore) e uploads.
rem ============================================================

pushd "%~dp0"

set "PROJECT=tombolata"
set "MONGO_CT=tombolata-mongo"
set "OUTDIR=%cd%\export"

echo.
echo === IMPORT Tombolata ===
echo Cartella export: %OUTDIR%
echo.

rem --- Docker attivo? ---
docker info >nul 2>&1
if errorlevel 1 (
  echo ERRORE: Docker non risponde. Avvia Docker Desktop e riprova.
  goto :error
)

if not exist "%OUTDIR%\tombolata-images.tar" (
  echo ERRORE: manca "%OUTDIR%\tombolata-images.tar".
  echo Copia qui la cartella "export" prodotta da export.cmd.
  goto :error
)

echo [1/6] Carico le immagini...
docker load -i "%OUTDIR%\tombolata-images.tar"
if errorlevel 1 goto :error
echo.

echo [2/6] Creo i volumi (se mancano)...
docker volume create tombolata_mongodb_data >nul
docker volume create tombolata_uploads_data >nul
echo.

echo [3/6] Ripristino il volume uploads...
if exist "%OUTDIR%\uploads_data.tar.gz" (
  docker run --rm -v tombolata_uploads_data:/data -v "%OUTDIR%:/backup" alpine sh -c "tar xzf /backup/uploads_data.tar.gz -C /data"
  if errorlevel 1 goto :error
) else (
  echo    ATTENZIONE: uploads_data.tar.gz assente, salto.
)
echo.

rem --- Avvio solo Mongo per il restore dei dati ---
echo [4/6] Avvio il container MongoDB...
docker compose -p "%PROJECT%" up -d mongo
if errorlevel 1 goto :error

echo       Attendo che MongoDB sia pronto...
set /a _tries=0
:waitmongo
docker exec "%MONGO_CT%" mongosh --quiet --eval "db.adminCommand('ping')" >nul 2>&1
if not errorlevel 1 goto mongoready
set /a _tries+=1
if !_tries! geq 40 (
  echo ERRORE: MongoDB non pronto dopo 40 secondi.
  goto :error
)
ping -n 2 127.0.0.1 >nul
goto waitmongo
:mongoready
echo.

rem --- Ripristino i DATI da mongodump ---
echo [5/6] Ripristino i DATI di MongoDB (mongorestore)...
if exist "%OUTDIR%\mongo-tombolata.archive.gz" (
  docker cp "%OUTDIR%\mongo-tombolata.archive.gz" "%MONGO_CT%:/tmp/tombolata.archive.gz"
  if errorlevel 1 goto :error
  docker exec "%MONGO_CT%" mongorestore --archive=/tmp/tombolata.archive.gz --gzip --drop
  if errorlevel 1 goto :error
  docker exec "%MONGO_CT%" rm -f /tmp/tombolata.archive.gz >nul 2>&1
) else (
  echo    ATTENZIONE: mongo-tombolata.archive.gz assente, salto i dati DB.
)
echo.

echo [6/6] Avvio lo stack (senza --build: uso le immagini caricate)...
docker compose -p "%PROJECT%" up -d
if errorlevel 1 goto :error
echo.

echo ============================================================
echo  FATTO. Verifica con:
echo    docker compose -p %PROJECT% ps
echo.
echo  Frontend:  http://localhost:8080
echo  Backend :  http://localhost:3001
echo ============================================================
popd
exit /b 0

:error
echo.
echo *** IMPORT INTERROTTO PER ERRORE ***
popd
exit /b 1

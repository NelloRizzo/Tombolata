@echo off
setlocal enableextensions enabledelayedexpansion

rem ============================================================
rem  EXPORT stack Docker "Tombolata" -> cartella .\export
rem  Da lanciare nella cartella del progetto (dove c'e'
rem  docker-compose.yml).
rem
rem  Esporta:
rem    - tombolata-images.tar        (immagini backend/frontend/mongo)
rem    - mongo-tombolata.archive.gz  (DATI dentro MongoDB via mongodump)
rem    - uploads_data.tar.gz         (volume uploads)
rem ============================================================

pushd "%~dp0"

set "PROJECT=tombolata"
set "MONGO_CT=tombolata-mongo"
set "OUTDIR=%cd%\export"

echo.
echo === EXPORT Tombolata ===
echo Cartella export: %OUTDIR%
echo.

rem --- Docker attivo? ---
docker info >nul 2>&1
if errorlevel 1 (
  echo ERRORE: Docker non risponde. Avvia Docker Desktop e riprova.
  goto :error
)

rem --- Verifica immagini presenti ---
docker image inspect tombolata-backend:latest >nul 2>&1
if errorlevel 1 (
  echo ERRORE: manca l'immagine tombolata-backend:latest.
  echo Esegui prima:  docker compose -p %PROJECT% up -d --build
  goto :error
)
docker image inspect tombolata-frontend:latest >nul 2>&1
if errorlevel 1 (
  echo ERRORE: manca l'immagine tombolata-frontend:latest.
  goto :error
)
docker image inspect mongo:7 >nul 2>&1
if errorlevel 1 (
  echo ERRORE: manca l'immagine mongo:7.
  goto :error
)

if not exist "%OUTDIR%" mkdir "%OUTDIR%"

rem --- Avvio (o riavvio) solo Mongo per poter fare mongodump ---
echo [1/5] Avvio il container MongoDB...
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

rem --- Dump logico di TUTTI i database in un archivio compresso ---
echo [2/5] Esporto i DATI di MongoDB (mongodump)...
docker exec "%MONGO_CT%" rm -f /tmp/tombolata.archive.gz >nul 2>&1
docker exec "%MONGO_CT%" mongodump --archive=/tmp/tombolata.archive.gz --gzip
if errorlevel 1 goto :error
docker cp "%MONGO_CT%:/tmp/tombolata.archive.gz" "%OUTDIR%\mongo-tombolata.archive.gz"
if errorlevel 1 goto :error
docker exec "%MONGO_CT%" rm -f /tmp/tombolata.archive.gz >nul 2>&1
echo.

rem --- Fermo lo stack per copiare il volume uploads in sicurezza ---
echo [3/5] Fermo i container (i volumi restano intatti)...
docker compose -p "%PROJECT%" stop
echo.

echo [4/5] Salvo le 3 immagini in un unico tar...
docker save -o "%OUTDIR%\tombolata-images.tar" tombolata-backend:latest tombolata-frontend:latest mongo:7
if errorlevel 1 goto :error
echo.

echo [5/5] Salvo il volume uploads...
docker run --rm -v tombolata_uploads_data:/data -v "%OUTDIR%:/backup" alpine tar czf /backup/uploads_data.tar.gz -C /data .
if errorlevel 1 goto :error
echo.

echo ============================================================
echo  FATTO.
echo.
echo  Cartella export creata:
echo    %OUTDIR%
echo      - tombolata-images.tar
echo      - mongo-tombolata.archive.gz   ^<- dati MongoDB
echo      - uploads_data.tar.gz
echo.
echo  Copia sul target:
echo    - la cartella  "export"
echo    - tutta questa cartella progetto (docker-compose*.yml + app\)
echo.
echo  Sulla macchina di arrivo lancia:  import.cmd
echo ============================================================
popd
exit /b 0

:error
echo.
echo *** EXPORT INTERROTTO PER ERRORE ***
popd
exit /b 1

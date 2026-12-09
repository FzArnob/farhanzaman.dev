@echo off
setlocal
title farhanzaman.dev 1.10 - local

rem  Runs the whole site on this machine:
rem    1. MySQL (the MySQL80 Windows service)        - visitor tracking, messages
rem    2. Apache from XAMPP                          - PHP backend API and /admin
rem    3. The Vite front end on http://localhost:3050, pointed at the local API
rem  SyncBot answers still come from the live Cloudflare Worker (frontend\.env.local).
rem  Close this window or press Ctrl+C to stop the front end; Apache keeps running
rem  in its own minimised window until you close it.

set "ROOT=%~dp0"
set "XAMPP=C:\xampp"
set "MYSQL_SERVICE=MySQL80"
set "API=http://localhost/farhanzaman.dev/version_1.10/backend/api"
set "ADMIN=http://localhost/farhanzaman.dev/version_1.10/admin/"

echo.
echo [1/3] MySQL
sc query %MYSQL_SERVICE% | find "RUNNING" >nul
if errorlevel 1 (
  echo       starting %MYSQL_SERVICE% ...
  net start %MYSQL_SERVICE% >nul 2>&1
  sc query %MYSQL_SERVICE% | find "RUNNING" >nul
  if errorlevel 1 (
    echo       Could not start %MYSQL_SERVICE%. Right-click this file and choose
    echo       "Run as administrator" once, or start it from Services.
    goto :fail
  )
)
echo       running

echo [2/3] Apache - PHP backend and admin
netstat -ano | find ":80 " | find "LISTENING" >nul
if errorlevel 1 (
  echo       starting Apache ...
  start "Apache - farhanzaman.dev" /min /d "%XAMPP%\apache" "%XAMPP%\apache\bin\httpd.exe"
  timeout /t 3 /nobreak >nul
  netstat -ano | find ":80 " | find "LISTENING" >nul
  if errorlevel 1 (
    echo       Apache did not start. Is another program using port 80?
    goto :fail
  )
)
echo       running  API:   %API%
echo                admin: %ADMIN%

echo [3/3] Front end on http://localhost:3050
netstat -ano | find ":3050 " | find "LISTENING" >nul
if not errorlevel 1 (
  echo       Port 3050 is already in use: close the other front end first.
  goto :fail
)
cd /d "%ROOT%frontend"
if not exist node_modules (
  echo       installing packages ...
  call npm install || goto :fail
)
rem  Vite gives variables already set in the environment priority over .env files.
set "VITE_API_HOST=%API%"
call npm run dev -- --open
goto :eof

:fail
echo.
pause
exit /b 1

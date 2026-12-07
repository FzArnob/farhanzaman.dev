@echo off
rem Serves this folder so the page can read profile.json. Close this window to stop.
cd /d "%~dp0"
start "" http://127.0.0.1:8731/
python -m http.server 8731 --bind 127.0.0.1

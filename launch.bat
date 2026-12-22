@echo off
cd /d "%~dp0"
if not exist "venv\Scripts\python.exe" (
    python -m venv venv
    venv\Scripts\pip install -r requirements.txt
)
if not exist "data" mkdir data
if not exist "data\league_ledger.db" venv\Scripts\python.exe scripts\init_db.py
start "" /b venv\Scripts\python.exe main.py
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:4180"

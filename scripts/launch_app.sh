#!/usr/bin/env bash
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_DIR" || exit 1

if [ ! -x "$PROJECT_DIR/venv/bin/python" ]; then
    python3 -m venv "$PROJECT_DIR/venv"
    "$PROJECT_DIR/venv/bin/pip" install -r "$PROJECT_DIR/requirements.txt"
fi

PYTHON_BIN="$PROJECT_DIR/venv/bin/python"
mkdir -p "$PROJECT_DIR/data"
[ ! -f "$PROJECT_DIR/data/league_ledger.db" ] && "$PYTHON_BIN" "$PROJECT_DIR/scripts/init_db.py"

PORT=$("$PYTHON_BIN" -c "import sqlite3; c=sqlite3.connect('data/league_ledger.db'); r=c.execute(\"SELECT value FROM app_settings WHERE key='app_port'\").fetchone(); print(r[0] if r else 4180)" 2>/dev/null || echo 4180)
URL="http://127.0.0.1:${PORT}"

if ! curl -s "$URL/api/settings" >/dev/null 2>&1; then
    nohup "$PYTHON_BIN" "$PROJECT_DIR/main.py" > "$PROJECT_DIR/data/server.log" 2>&1 &
    for _ in {1..20}; do
        sleep 0.3
        curl -s "$URL/api/settings" >/dev/null 2>&1 && break
    done
fi

if command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$URL" >/dev/null 2>&1 &
elif command -v open >/dev/null 2>&1; then
    open "$URL" >/dev/null 2>&1 &
fi

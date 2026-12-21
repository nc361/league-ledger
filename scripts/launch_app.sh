#!/usr/bin/env bash
PROJECT_DIR="$HOME/league-ledger"
PYTHON_BIN="$PROJECT_DIR/venv/bin/python"
URL="http://127.0.0.1:4180"

cd "$PROJECT_DIR" || exit 1

# Start server in background if port 4180 is not already listening
if ! curl -s "$URL/api/settings" >/dev/null 2>&1; then
    nohup "$PYTHON_BIN" "$PROJECT_DIR/main.py" > "$PROJECT_DIR/data/server.log" 2>&1 &
    for _ in {1..20}; do
        sleep 0.3
        curl -s "$URL/api/settings" >/dev/null 2>&1 && break
    done
fi

xdg-open "$URL" >/dev/null 2>&1 &

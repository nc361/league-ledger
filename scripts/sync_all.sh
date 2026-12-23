#!/usr/bin/env bash
set -u

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [ -x "$PROJECT_DIR/venv/bin/python" ]; then
    PYTHON_BIN="$PROJECT_DIR/venv/bin/python"
else
    PYTHON_BIN="$(command -v python3)"
fi
LOG_FILE="$PROJECT_DIR/data/sync.log"

mkdir -p "$PROJECT_DIR/data"
cd "$PROJECT_DIR" || exit 1

echo "==========================================" >> "$LOG_FILE"
echo "[$(date '+%Y-%m-%d %H:%M:%S %Z')] Starting League Ledger batch sync..." >> "$LOG_FILE"

if [ -f "$PROJECT_DIR/data/league_ledger.db" ]; then
    echo "[$(date '+%H:%M:%S')] Creating 2-slot rolling .bak database snapshot..." >> "$LOG_FILE"
    [ -f "$PROJECT_DIR/data/league_ledger.db.bak1" ] && cp -f "$PROJECT_DIR/data/league_ledger.db.bak1" "$PROJECT_DIR/data/league_ledger.db.bak2"
    cp -f "$PROJECT_DIR/data/league_ledger.db" "$PROJECT_DIR/data/league_ledger.db.bak1"
fi

if git rev-parse --is-inside-work-tree >/dev/null 2>&1 && git remote get-url origin >/dev/null 2>&1; then
    if git diff --quiet && git diff --cached --quiet; then
        echo "[$(date '+%H:%M:%S')] Checking GitHub for updates..." >> "$LOG_FILE"
        git pull --ff-only >> "$LOG_FILE" 2>&1 || echo "[$(date '+%H:%M:%S')] WARN: git pull skipped" >> "$LOG_FILE"
    else
        echo "[$(date '+%H:%M:%S')] INFO: Local uncommitted edits present; skipping git pull" >> "$LOG_FILE"
    fi
fi

for script in fetch_nba.py fetch_nfl.py fetch_wnba.py; do
    echo "[$(date '+%H:%M:%S')] Running $script..." >> "$LOG_FILE"
    if "$PYTHON_BIN" "$PROJECT_DIR/scripts/$script" >> "$LOG_FILE" 2>&1; then
        echo "[$(date '+%H:%M:%S')] OK: $script" >> "$LOG_FILE"
    else
        echo "[$(date '+%H:%M:%S')] ERROR: $script failed (exit $?)" >> "$LOG_FILE"
    fi
done

"$PYTHON_BIN" - << 'PYEOF' >> "$LOG_FILE" 2>&1
import sqlite3
from datetime import datetime, timezone
conn = sqlite3.connect("data/league_ledger.db", timeout=15.0)
conn.execute("CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT)")
now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
conn.execute(
    "INSERT INTO app_settings (key, value) VALUES ('last_sync_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    (now_iso,)
)
conn.commit()
conn.close()
PYEOF

tail -n 500 "$LOG_FILE" > "$LOG_FILE.tmp" && mv "$LOG_FILE.tmp" "$LOG_FILE"
echo "[$(date '+%Y-%m-%d %H:%M:%S %Z')] Batch sync finished." >> "$LOG_FILE"

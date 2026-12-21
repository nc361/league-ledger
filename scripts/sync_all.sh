#!/usr/bin/env bash
set -u

PROJECT_DIR="$HOME/league-ledger"
PYTHON_BIN="$PROJECT_DIR/venv/bin/python"
LOG_FILE="$PROJECT_DIR/data/sync.log"

cd "$PROJECT_DIR" || exit 1

echo "==========================================" >> "$LOG_FILE"
echo "[$(date '+%Y-%m-%d %H:%M:%S %Z')] Starting League Ledger batch sync..." >> "$LOG_FILE"

# Safe, non-blocking GitHub fast-forward pull (skips cleanly if local edits exist or no remote)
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
conn = sqlite3.connect("data/league_ledger.db")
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

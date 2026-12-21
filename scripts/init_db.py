import sqlite3
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent.parent / "data" / "league_ledger.db"

def init_db():
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()

    cur.executescript("""
    CREATE TABLE IF NOT EXISTS teams (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sport TEXT NOT NULL,
        team_code TEXT NOT NULL,
        city TEXT NOT NULL,
        name TEXT NOT NULL,
        conference TEXT,
        division TEXT,
        wins INTEGER DEFAULT 0,
        losses INTEGER DEFAULT 0,
        ties INTEGER DEFAULT 0,
        UNIQUE(sport, team_code)
    );

    CREATE TABLE IF NOT EXISTS players (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sport TEXT NOT NULL,
        player_ext_id TEXT,
        team_code TEXT,
        full_name TEXT NOT NULL,
        position TEXT,
        jersey_number TEXT,
        stats_json TEXT,
        UNIQUE(sport, player_ext_id)
    );

    CREATE TABLE IF NOT EXISTS games (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sport TEXT NOT NULL,
        game_ext_id TEXT,
        season TEXT NOT NULL,
        game_date TEXT NOT NULL,
        home_team TEXT NOT NULL,
        away_team TEXT NOT NULL,
        home_score INTEGER,
        away_score INTEGER,
        status TEXT DEFAULT 'scheduled',
        box_score_json TEXT,
        UNIQUE(sport, game_ext_id)
    );

    CREATE TABLE IF NOT EXISTS user_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
    );

    INSERT OR IGNORE INTO user_settings (key, value) VALUES
        ('theme', 'dark_slate'),
        ('favorite_teams', '[]'),
        ('favorite_players', '[]'),
        ('show_favorites_btn', 'false');
    """)

    conn.commit()
    conn.close()
    print(f"Database initialized at {DB_PATH}")

if __name__ == "__main__":
    init_db()

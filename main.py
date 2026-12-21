import json
import sqlite3
from pathlib import Path
from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel

DB_PATH = Path(__file__).resolve().parent / "data" / "league_ledger.db"

app = FastAPI(title="League Ledger")

app.mount("/static", StaticFiles(directory="static"), name="static")
templates = Jinja2Templates(directory="templates")

VALID_SPORTS = {
    "nba": "NBA",
    "nfl": "NFL",
    "wnba": "WNBA",
    "favorites": "Favorites"
}

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

class NotePayload(BaseModel):
    note_text: str

class OverridePayload(BaseModel):
    field_name: str
    field_value: str

@app.get("/", response_class=HTMLResponse)
async def home(request: Request):
    return templates.TemplateResponse(request=request, name="index.html")

@app.get("/sport/{league}", response_class=HTMLResponse)
async def sport_hub(request: Request, league: str):
    key = league.lower()
    if key not in VALID_SPORTS:
        raise HTTPException(status_code=404, detail="League not found")
    return templates.TemplateResponse(
        request=request,
        name="sport.html",
        context={"league_key": key, "league_name": VALID_SPORTS[key]}
    )

@app.get("/api/{league}/scores")
async def api_scores(league: str):
    key = league.lower()
    conn = get_db()
    teams = {}
    for r in conn.execute("SELECT * FROM teams WHERE sport = ?", (key,)).fetchall():
        d = dict(r)
        d["stats"] = json.loads(d["stats_json"]) if d.get("stats_json") else {}
        teams[d["team_code"]] = d

    games = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM games WHERE sport = ? ORDER BY game_date ASC", (key,)
        ).fetchall()
    ]
    conn.close()
    for g in games:
        g["home_info"] = teams.get(g["home_team"], {})
        g["away_info"] = teams.get(g["away_team"], {})
        g["meta"] = json.loads(g["box_score_json"]) if g.get("box_score_json") else {}
    return {"games": games}

@app.get("/api/{league}/standings")
async def api_standings(league: str):
    key = league.lower()
    conn = get_db()
    rows = []
    for r in conn.execute(
        """
        SELECT * FROM teams
        WHERE sport = ?
        ORDER BY conference ASC, playoff_seed ASC, win_pct DESC
        """,
        (key,)
    ).fetchall():
        d = dict(r)
        d["stats"] = json.loads(d["stats_json"]) if d.get("stats_json") else {}
        rows.append(d)
    conn.close()
    return {"teams": rows}

@app.get("/api/{league}/teams")
async def api_teams(league: str):
    key = league.lower()
    conn = get_db()
    teams = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM teams WHERE sport = ? ORDER BY city ASC, name ASC", (key,)
        ).fetchall()
    ]
    inj_counts = dict(
        conn.execute(
            """
            SELECT team_code, COUNT(*) FROM players
            WHERE sport = ? AND injury_status IS NOT NULL AND injury_status != ''
            GROUP BY team_code
            """,
            (key,)
        ).fetchall()
    )
    conn.close()
    for t in teams:
        t["stats"] = json.loads(t["stats_json"]) if t.get("stats_json") else {}
        t["injured_count"] = inj_counts.get(t["team_code"], 0)
    return {"teams": teams}

@app.get("/api/{league}/players")
async def api_players(league: str):
    key = league.lower()
    conn = get_db()
    players = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM players WHERE sport = ? ORDER BY full_name ASC", (key,)
        ).fetchall()
    ]
    notes = dict(
        conn.execute(
            "SELECT player_ext_id, note_text FROM player_notes WHERE sport = ?", (key,)
        ).fetchall()
    )
    overrides_rows = conn.execute(
        "SELECT player_ext_id, field_name, field_value FROM player_overrides WHERE sport = ?",
        (key,)
    ).fetchall()
    conn.close()

    overrides_map = {}
    for row in overrides_rows:
        overrides_map.setdefault(row["player_ext_id"], {})[row["field_name"]] = row["field_value"]

    for p in players:
        pid = p["player_ext_id"]
        p["bio"] = json.loads(p["bio_json"]) if p.get("bio_json") else {}
        p["note_text"] = notes.get(pid, "")
        p["has_note"] = bool(p["note_text"].strip())
        p["overrides"] = overrides_map.get(pid, {})

    return {"players": players}

@app.post("/api/{league}/players/{player_id}/note")
async def save_player_note(league: str, player_id: str, payload: NotePayload):
    key = league.lower()
    words = payload.note_text.strip().split()
    trimmed = " ".join(words[:120]) if len(words) > 120 else payload.note_text.strip()

    conn = get_db()
    conn.execute(
        """
        INSERT INTO player_notes (sport, player_ext_id, note_text, updated_at)
        VALUES (?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(sport, player_ext_id) DO UPDATE SET
            note_text = excluded.note_text,
            updated_at = CURRENT_TIMESTAMP
        """,
        (key, player_id, trimmed)
    )
    conn.commit()
    conn.close()
    return {"ok": True, "note_text": trimmed, "word_count": len(trimmed.split()) if trimmed else 0}

@app.post("/api/{league}/players/{player_id}/override")
async def save_player_override(league: str, player_id: str, payload: OverridePayload):
    key = league.lower()
    conn = get_db()
    if not payload.field_value.strip():
        conn.execute(
            "DELETE FROM player_overrides WHERE sport = ? AND player_ext_id = ? AND field_name = ?",
            (key, player_id, payload.field_name)
        )
    else:
        conn.execute(
            """
            INSERT INTO player_overrides (sport, player_ext_id, field_name, field_value, updated_at)
            VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(sport, player_ext_id, field_name) DO UPDATE SET
                field_value = excluded.field_value,
                updated_at = CURRENT_TIMESTAMP
            """,
            (key, player_id, payload.field_name, payload.field_value.strip())
        )
    conn.commit()
    conn.close()
    return {"ok": True}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=4180, reload=True)

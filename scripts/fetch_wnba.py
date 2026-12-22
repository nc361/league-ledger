from ytd_helper import sync_ytd_stats_for_sport
import json
import sqlite3
import time
from datetime import datetime, timedelta
from pathlib import Path
import requests

DB_PATH = Path(__file__).resolve().parent.parent / "data" / "league_ledger.db"
HEADERS = {"User-Agent": "LeagueLedger/1.0 (Local Personal Tracker)"}

HOST = "https://" + "site.api.espn.com"
BASE_SITE = f"{HOST}/apis/site/v2/sports/basketball/wnba"
BASE_V2 = f"{HOST}/apis/v2/sports/basketball/wnba"

TEAMS_URL = f"{BASE_SITE}/teams"
STANDINGS_URL = f"{BASE_V2}/standings"
SCOREBOARD_URL = f"{BASE_SITE}/scoreboard"
ROSTER_URL = f"{BASE_SITE}/teams/{{team_id}}/roster"


def fetch_json(url, params=None):
    resp = requests.get(url, params=params, headers=HEADERS, timeout=15)
    resp.raise_for_status()
    return resp.json()


def sync_teams_and_standings(cur):
    print("Fetching WNBA teams...")
    data = fetch_json(TEAMS_URL)
    sports = data.get("sports", [])
    leagues = sports[0].get("leagues", []) if sports else []
    raw_teams = leagues[0].get("teams", []) if leagues else []

    espn_id_map = {}
    for entry in raw_teams:
        t = entry.get("team", {})
        espn_id = str(t.get("id", ""))
        code = t.get("abbreviation", "").upper()
        city = t.get("location", "")
        name = t.get("name", "")
        logos = t.get("logos", [])
        logo_url = logos[0].get("href", "") if logos else ""

        if not code:
            continue

        espn_id_map[code] = espn_id
        cur.execute("""
            INSERT INTO teams (sport, team_code, city, name, logo_url)
            VALUES ('wnba', ?, ?, ?, ?)
            ON CONFLICT(sport, team_code) DO UPDATE SET
                city = excluded.city,
                name = excluded.name,
                logo_url = excluded.logo_url
        """, (code, city, name, logo_url))

    print("Fetching WNBA standings...")
    try:
        st_data = fetch_json(STANDINGS_URL)
        for conf in st_data.get("children", []):
            conf_name = conf.get("name", "WNBA")
            entries = conf.get("standings", {}).get("entries", [])
            for idx, item in enumerate(entries, start=1):
                team_info = item.get("team", {})
                code = team_info.get("abbreviation", "").upper()
                if not code:
                    continue

                stats_map = {}
                for s in item.get("stats", []):
                    stats_map[s.get("name")] = s.get("displayValue", s.get("value"))

                wins = int(float(stats_map.get("wins", 0) or 0))
                losses = int(float(stats_map.get("losses", 0) or 0))
                win_pct = float(stats_map.get("winPercent", 0.0) or 0.0)
                streak = str(stats_map.get("streak", ""))
                seed_val = stats_map.get("playoffSeed")
                seed = int(float(seed_val)) if seed_val is not None else idx

                cur.execute("""
                    UPDATE teams
                    SET conference = ?, wins = ?, losses = ?, win_pct = ?, streak = ?, playoff_seed = ?, stats_json = ?
                    WHERE sport = 'wnba' AND team_code = ?
                """, (conf_name, wins, losses, win_pct, streak, seed, json.dumps(stats_map), code))
    except Exception as exc:
        print(f"  Note: WNBA standings endpoint returned partial/off-season data: {exc}")

    return espn_id_map


def sync_games(cur):
    print("Fetching WNBA scoreboard (yesterday, today, tomorrow)...")
    today = datetime.now()
    dates = [
        (today - timedelta(days=1)).strftime("%Y%m%d"),
        today.strftime("%Y%m%d"),
        (today + timedelta(days=1)).strftime("%Y%m%d"),
    ]

    total_games = 0
    for d_str in dates:
        try:
            sb = fetch_json(SCOREBOARD_URL, params={"dates": d_str})
        except Exception:
            continue
        season_year = str(sb.get("season", {}).get("year", today.year))

        for ev in sb.get("events", []):
            game_id = str(ev.get("id", ""))
            game_date = ev.get("date", d_str)
            comps = ev.get("competitions", [])
            if not comps:
                continue
            comp = comps[0]

            status_type = comp.get("status", {}).get("type", {})
            state = status_type.get("state", "pre")
            detail = status_type.get("shortDetail", "")
            status_label = f"{state}|{detail}"

            venue = comp.get("venue", {}).get("fullName", "")
            broadcasts = comp.get("broadcasts", [])
            broadcast = ""
            if broadcasts and broadcasts[0].get("names"):
                broadcast = ", ".join(broadcasts[0]["names"])

            home_team = ""
            away_team = ""
            home_score = None
            away_score = None

            for c in comp.get("competitors", []):
                abbr = c.get("team", {}).get("abbreviation", "").upper()
                score_raw = c.get("score")
                score_val = int(score_raw) if score_raw not in (None, "") else None
                if c.get("homeAway") == "home":
                    home_team = abbr
                    home_score = score_val
                else:
                    away_team = abbr
                    away_score = score_val

            cur.execute("""
                INSERT INTO games (sport, game_ext_id, season, game_date, home_team, away_team, home_score, away_score, status, venue, broadcast)
                VALUES ('wnba', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(sport, game_ext_id) DO UPDATE SET
                    game_date = excluded.game_date,
                    home_team = excluded.home_team,
                    away_team = excluded.away_team,
                    home_score = excluded.home_score,
                    away_score = excluded.away_score,
                    status = excluded.status,
                    venue = excluded.venue,
                    broadcast = excluded.broadcast
            """, (game_id, season_year, game_date, home_team, away_team, home_score, away_score, status_label, venue, broadcast))
            total_games += 1

    return total_games


def sync_rosters(cur, espn_id_map):
    print("Fetching WNBA rosters, rookie status, and injury flags...")
    total_players = 0

    for code, espn_id in sorted(espn_id_map.items()):
        if not espn_id:
            continue
        try:
            r_data = fetch_json(ROSTER_URL.format(team_id=espn_id))
        except Exception as exc:
            print(f"  Warning: failed roster for {code}: {exc}")
            continue

        athletes = r_data.get("athletes", [])
        for ath in athletes:
            p_id = str(ath.get("id", ""))
            full_name = ath.get("fullName", "")
            if not p_id or not full_name:
                continue

            pos = ath.get("position", {}).get("abbreviation", "")
            jersey = str(ath.get("jersey", ""))
            headshot = ath.get("headshot", {}).get("href", "")

            injuries = ath.get("injuries", [])
            injury_status = ""
            injury_detail = ""
            if injuries:
                injury_status = injuries[0].get("status", "Questionable")
                injury_detail = injuries[0].get("shortComment") or injuries[0].get("longComment") or injury_status

            exp_years = ath.get("experience", {}).get("years", 0)
            is_rookie = (exp_years == 0)

            bio = {
                "height_in": ath.get("height"),
                "display_height": ath.get("displayHeight", ""),
                "weight_lbs": ath.get("weight"),
                "display_weight": ath.get("displayWeight", ""),
                "age": ath.get("age"),
                "experience": exp_years,
                "is_rookie": is_rookie,
                "college": ath.get("college", {}).get("name", ""),
                "last_college_game": "",
                "offseason_league": ""
            }

            cur.execute("""
                INSERT INTO players (sport, player_ext_id, team_code, full_name, position, jersey_number, injury_status, injury_detail, headshot_url, bio_json)
                VALUES ('wnba', ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(sport, player_ext_id) DO UPDATE SET
                    team_code = excluded.team_code,
                    full_name = excluded.full_name,
                    position = excluded.position,
                    jersey_number = excluded.jersey_number,
                    injury_status = excluded.injury_status,
                    injury_detail = excluded.injury_detail,
                    headshot_url = excluded.headshot_url,
                    bio_json = excluded.bio_json
            """, (p_id, code, full_name, pos, jersey, injury_status, injury_detail, headshot, json.dumps(bio)))
            total_players += 1

        time.sleep(0.15)

    return total_players


def main():
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()
    try:
        id_map = sync_teams_and_standings(cur)
        game_count = sync_games(cur)
        player_count = sync_rosters(cur, id_map)
        sync_ytd_stats_for_sport(cur, "wnba")

        summary = f"Synced {len(id_map)} WNBA teams, {game_count} games, {player_count} players."
        cur.execute("INSERT INTO sync_log (sport, status, details) VALUES ('wnba', 'success', ?)", (summary,))
        conn.commit()
        print("Done!", summary)
    except Exception as e:
        conn.rollback()
        cur.execute("INSERT INTO sync_log (sport, status, details) VALUES ('wnba', 'error', ?)", (str(e),))
        conn.commit()
        print("Sync failed:", e)
        raise
    finally:
        conn.close()


if __name__ == "__main__":
    main()

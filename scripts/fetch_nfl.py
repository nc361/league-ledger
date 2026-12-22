from ytd_helper import sync_ytd_stats_for_sport
import json
import sqlite3
import time
from datetime import datetime
from pathlib import Path
import requests

DB_PATH = Path(__file__).resolve().parent.parent / "data" / "league_ledger.db"
HEADERS = {"User-Agent": "LeagueLedger/1.0 (Local Personal Tracker)"}

HOST = "https://" + "site" + ".api." + "espn.com"
BASE_SITE = f"{HOST}/apis/site/v2/sports/football/nfl"
BASE_V2 = f"{HOST}/apis/v2/sports/football/nfl"

TEAMS_URL = f"{BASE_SITE}/teams"
STANDINGS_URL = f"{BASE_V2}/standings"
SCOREBOARD_URL = f"{BASE_SITE}/scoreboard"
ROSTER_URL = f"{BASE_SITE}/teams/{{team_id}}/roster"

def fetch_json(url, params=None):
    resp = requests.get(url, params=params, headers=HEADERS, timeout=15)
    resp.raise_for_status()
    return resp.json()

def compute_playoff_tier(seed, win_pct, games_played, clincher=""):
    clincher_str = str(clincher or "").lower()
    if "e" in clincher_str:
        return "0 P"
    if any(k in clincher_str for k in ("x", "y", "z", "*")):
        return "GREEN P"
    if seed and seed <= 7 and win_pct >= 0.55:
        return "GREEN P"
    if seed and seed <= 10 and win_pct >= 0.42:
        return "YELLOW P"
    if games_played >= 14 and win_pct < 0.35:
        return "0 P"
    return "RED P"

def sync_teams_and_standings(cur):
    print("Fetching NFL teams...")
    data = fetch_json(TEAMS_URL, params={"limit": 40})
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
            VALUES ('nfl', ?, ?, ?, ?)
            ON CONFLICT(sport, team_code) DO UPDATE SET
                city = excluded.city,
                name = excluded.name,
                logo_url = excluded.logo_url
        """, (code, city, name, logo_url))

    print("Fetching NFL standings & playoff tiers...")
    st_data = fetch_json(STANDINGS_URL)
    for conf in st_data.get("children", []):
        conf_name = conf.get("name", "")
        # NFL standings can be nested under divisions or directly under conference
        division_groups = conf.get("children", [])
        if not division_groups and conf.get("standings"):
            division_groups = [{"name": "", "standings": conf.get("standings")}]

        for div_block in division_groups:
            div_name = div_block.get("name", "")
            entries = div_block.get("standings", {}).get("entries", [])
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
                ties = int(float(stats_map.get("ties", 0) or 0))
                win_pct = float(stats_map.get("winPercent", 0.0) or 0.0)
                streak = str(stats_map.get("streak", ""))
                seed_val = stats_map.get("playoffSeed")
                seed = int(float(seed_val)) if seed_val is not None else idx
                clincher = stats_map.get("clincher", "")

                gp = wins + losses + ties
                stats_map["playoff_badge"] = compute_playoff_tier(seed, win_pct, gp, clincher)

                cur.execute("""
                    UPDATE teams
                    SET conference = ?, division = ?, wins = ?, losses = ?, ties = ?,
                        win_pct = ?, streak = ?, playoff_seed = ?, stats_json = ?
                    WHERE sport = 'nfl' AND team_code = ?
                """, (conf_name, div_name, wins, losses, ties, win_pct, streak, seed, json.dumps(stats_map), code))

    return espn_id_map

def sync_games(cur):
    print("Fetching NFL current week scoreboard, lines, and weather...")
    sb = fetch_json(SCOREBOARD_URL)
    season_year = str(sb.get("season", {}).get("year", datetime.now().year))
    week_num = sb.get("week", {}).get("number", "")

    total_games = 0
    for ev in sb.get("events", []):
        game_id = str(ev.get("id", ""))
        game_date = ev.get("date", "")
        comps = ev.get("competitions", [])
        if not comps:
            continue
        comp = comps[0]

        status_type = comp.get("status", {}).get("type", {})
        state = status_type.get("state", "pre")
        detail = status_type.get("shortDetail", "")
        status_label = f"{state}|{detail}"

        venue_obj = comp.get("venue", {})
        venue = venue_obj.get("fullName", "")
        is_indoor = bool(venue_obj.get("indoor", False))

        broadcasts = comp.get("broadcasts", [])
        broadcast = ", ".join(broadcasts[0]["names"]) if broadcasts and broadcasts[0].get("names") else ""

        odds_list = comp.get("odds", [])
        spread_line = ""
        over_under = ""
        if odds_list:
            spread_line = odds_list[0].get("details", "")
            ou_val = odds_list[0].get("overUnder")
            over_under = f"O/U {ou_val}" if ou_val is not None else ""

        weather_obj = ev.get("weather", {})
        if is_indoor:
            weather_str = "N/A (Indoor)"
        elif weather_obj:
            temp = weather_obj.get("temperature")
            disp = weather_obj.get("displayValue", "")
            weather_str = f"{temp}°F {disp}".strip() if temp is not None else (disp or "Outdoor TBD")
        else:
            weather_str = "Outdoor TBD"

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

        meta = {
            "week": week_num,
            "indoor": is_indoor,
            "weather": weather_str,
            "spread": spread_line,
            "over_under": over_under
        }

        cur.execute("""
            INSERT INTO games (sport, game_ext_id, season, game_date, home_team, away_team, home_score, away_score, status, venue, broadcast, box_score_json)
            VALUES ('nfl', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(sport, game_ext_id) DO UPDATE SET
                game_date = excluded.game_date,
                home_team = excluded.home_team,
                away_team = excluded.away_team,
                home_score = excluded.home_score,
                away_score = excluded.away_score,
                status = excluded.status,
                venue = excluded.venue,
                broadcast = excluded.broadcast,
                box_score_json = excluded.box_score_json
        """, (game_id, season_year, game_date, home_team, away_team, home_score, away_score, status_label, venue, broadcast, json.dumps(meta)))
        total_games += 1

    return total_games

def sync_rosters(cur, espn_id_map):
    print("Fetching NFL rosters, positional units, and injury flags...")
    total_players = 0

    for code, espn_id in sorted(espn_id_map.items()):
        if not espn_id:
            continue
        try:
            r_data = fetch_json(ROSTER_URL.format(team_id=espn_id))
        except Exception as exc:
            print(f"  Warning: failed roster for {code}: {exc}")
            continue

        # NFL roster endpoint groups athletes under offense/defense/specialTeams buckets
        groups = r_data.get("athletes", [])
        flat_athletes = []
        for g in groups:
            if isinstance(g, dict) and "items" in g:
                unit_name = g.get("position", "")
                for item in g["items"]:
                    item["_unit_group"] = unit_name
                    flat_athletes.append(item)
            elif isinstance(g, dict):
                flat_athletes.append(g)

        for ath in flat_athletes:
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

            bio = {
                "unit_group": ath.get("_unit_group", ""),
                "height_in": ath.get("height"),
                "display_height": ath.get("displayHeight", ""),
                "weight_lbs": ath.get("weight"),
                "display_weight": ath.get("displayWeight", ""),
                "age": ath.get("age"),
                "experience": ath.get("experience", {}).get("years", 0),
                "college": ath.get("college", {}).get("name", ""),
            }

            cur.execute("""
                INSERT INTO players (sport, player_ext_id, team_code, full_name, position, jersey_number, injury_status, injury_detail, headshot_url, bio_json)
                VALUES ('nfl', ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
        sync_ytd_stats_for_sport(cur, "nfl")

        summary = f"Synced {len(id_map)} NFL teams, {game_count} games, {player_count} players."
        cur.execute("INSERT INTO sync_log (sport, status, details) VALUES ('nfl', 'success', ?)", (summary,))
        conn.commit()
        print("Done!", summary)
    except Exception as e:
        conn.rollback()
        cur.execute("INSERT INTO sync_log (sport, status, details) VALUES ('nfl', 'error', ?)", (str(e),))
        conn.commit()
        print("Sync failed:", e)
        raise
    finally:
        conn.close()

if __name__ == "__main__":
    main()

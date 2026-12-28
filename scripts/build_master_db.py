import os
import re
import json
import math
import sqlite3
import hashlib
import unicodedata
from datetime import datetime, timedelta
from collections import defaultdict
import pandas as pd
import numpy as np

BASE_DIR = r"C:\Users\HP\.gemini\antigravity\scratch\football-manager"
TM_DIR = os.path.join(BASE_DIR, "data_raw", "transfermarkt")
OF_DIR = os.path.join(BASE_DIR, "data_raw", "football.json")
OUT_DB = os.path.join(BASE_DIR, "data", "master.db")
os.makedirs(os.path.dirname(OUT_DB), exist_ok=True)

SEASONS = list(range(2010, 2026))  # 2010 (10/11) .. 2025 (25/26)

LEAGUE_META = {
    "GB1": {"name": "Premier League", "name_zh": "英超联赛", "country": "England", "tier": 1, "of_code": "en.1", "tv_base_m": 120.0, "ucl_spots": 4, "rel_spots": 3},
    "ES1": {"name": "La Liga", "name_zh": "西甲联赛", "country": "Spain", "tier": 1, "of_code": "es.1", "tv_base_m": 85.0, "ucl_spots": 4, "rel_spots": 3},
    "IT1": {"name": "Serie A", "name_zh": "意甲联赛", "country": "Italy", "tier": 1, "of_code": "it.1", "tv_base_m": 75.0, "ucl_spots": 4, "rel_spots": 3},
    "L1":  {"name": "Bundesliga", "name_zh": "德甲联赛", "country": "Germany", "tier": 1, "of_code": "de.1", "tv_base_m": 78.0, "ucl_spots": 4, "rel_spots": 3},
    "FR1": {"name": "Ligue 1", "name_zh": "法甲联赛", "country": "France", "tier": 1, "of_code": "fr.1", "tv_base_m": 52.0, "ucl_spots": 3, "rel_spots": 3},
    "GB2": {"name": "Championship", "name_zh": "英冠联赛", "country": "England", "tier": 2, "of_code": None, "tv_base_m": 22.0, "ucl_spots": 0, "rel_spots": 0},
    "ES2": {"name": "LaLiga2", "name_zh": "西乙联赛", "country": "Spain", "tier": 2, "of_code": None, "tv_base_m": 12.0, "ucl_spots": 0, "rel_spots": 0},
    "IT2": {"name": "Serie B", "name_zh": "意乙联赛", "country": "Italy", "tier": 2, "of_code": None, "tv_base_m": 10.0, "ucl_spots": 0, "rel_spots": 0},
    "L2":  {"name": "2. Bundesliga", "name_zh": "德乙联赛", "country": "Germany", "tier": 2, "of_code": None, "tv_base_m": 14.0, "ucl_spots": 0, "rel_spots": 0},
    "FR2": {"name": "Ligue 2", "name_zh": "法乙联赛", "country": "France", "tier": 2, "of_code": None, "tv_base_m": 8.0, "ucl_spots": 0, "rel_spots": 0},
}

BIG5_CODES = {"GB1", "ES1", "IT1", "L1", "FR1"}
SECOND_TIER_CODES = {"GB2", "ES2", "IT2", "L2", "FR2"}
TRACKED_LEAGUES = BIG5_CODES | SECOND_TIER_CODES

# Era TV / macro inflation multiplier relative to 2024 = 1.0
ERA_ECON_MULT = {
    2010: 0.42, 2011: 0.45, 2012: 0.48, 2013: 0.52, 2014: 0.57,
    2015: 0.63, 2016: 0.72, 2017: 0.80, 2018: 0.86, 2019: 0.90,
    2020: 0.82, 2021: 0.88, 2022: 0.95, 2023: 0.98, 2024: 1.00, 2025: 1.03,
}

POS_MAP = {
    "Goalkeeper": "GK",
    "Defender - Centre-Back": "CB",
    "Defender - Left-Back": "LB",
    "Defender - Right-Back": "RB",
    "Defender - Sweeper": "CB",
    "Midfield - Defensive Midfield": "DM",
    "Midfield - Central Midfield": "CM",
    "Midfield - Attacking Midfield": "AM",
    "Midfield - Left Midfield": "LW",
    "Midfield - Right Midfield": "RW",
    "Attack - Left Winger": "LW",
    "Attack - Right Winger": "RW",
    "Attack - Centre-Forward": "ST",
    "Attack - Second Striker": "ST",
}

def map_position(pos_str, main_pos_str):
    if isinstance(pos_str, str) and pos_str in POS_MAP:
        return POS_MAP[pos_str]
    s = str(pos_str or main_pos_str or "").lower()
    if "goal" in s:
        return "GK"
    if "left-back" in s or "left back" in s:
        return "LB"
    if "right-back" in s or "right back" in s:
        return "RB"
    if "defend" in s or "centre-back" in s:
        return "CB"
    if "defensive mid" in s:
        return "DM"
    if "attacking mid" in s:
        return "AM"
    if "left wing" in s or "left mid" in s:
        return "LW"
    if "right wing" in s or "right mid" in s:
        return "RW"
    if "midfield" in s:
        return "CM"
    return "ST"

def clean_name(name):
    if not isinstance(name, str):
        return ""
    return re.sub(r"\s*\(\d+\)\s*$", "", name).strip()

def parse_season_name(sn):
    """Convert '10/11' or '2010' -> 2010 (int), or None."""
    if not isinstance(sn, str):
        return None
    sn = sn.strip()
    m = re.match(r"^(\d{2})/(\d{2})$", sn)
    if m:
        y = int(m.group(1))
        return 2000 + y if y < 50 else 1900 + y
    m2 = re.match(r"^(\d{4})$", sn)
    if m2:
        return int(m2.group(1))
    return None

def parse_date_year(d):
    if not isinstance(d, str) or len(d) < 4:
        return None
    try:
        return int(d[:4])
    except Exception:
        return None

def norm_team(s):
    if not isinstance(s, str):
        return ""
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode("ascii").lower()
    s = re.sub(r"\([^)]*\)", "", s)
    s = re.sub(r"[^a-z0-9\s]", " ", s)
    stop = {
        "fc", "cf", "sc", "ac", "as", "rc", "ud", "cd", "sd", "ca", "ss", "us", "uc",
        "sv", "tsg", "vfb", "vfl", "fsv", "rb", "ssc", "afc", "ogc", "osc", "aj", "ea",
        "sm", "es", "rcd", "real", "club", "de", "la", "le", "les", "du", "des", "el",
        "calcio", "sport", "sporting", "athletic", "atletico", "olympique", "stade",
        "racing", "borussia", "eintracht", "spvgg", "1", "1899", "1909", "1907", "1910",
        "1900", "1860", "04", "05", "07", "96", "98", "bc", "bv", "fk", "sk", "if",
        "united", "city", "town", "albion", "wanderers", "rovers", "hotspur", "athletic",
        "football", "balompie", "sad", "spa", "srl", "co"
    }
    toks = [t for t in s.split() if t]
    # Keep full normalized and core tokens
    return " ".join(toks)

def core_tokens(s):
    if not isinstance(s, str):
        return set()
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode("ascii").lower()
    s = re.sub(r"\([^)]*\)", "", s)
    s = re.sub(r"[^a-z0-9\s]", " ", s)
    stop = {
        "fc", "cf", "sc", "ac", "as", "rc", "ud", "cd", "sd", "ca", "ss", "us", "uc",
        "sv", "tsg", "vfb", "vfl", "fsv", "ssc", "afc", "ogc", "osc", "aj", "ea",
        "sm", "es", "rcd", "club", "de", "la", "le", "les", "du", "des", "el",
        "calcio", "1", "04", "05", "07", "1899", "1909", "1907", "1910", "1900",
        "football", "sad", "spa", "srl", "spvgg", "ev", "bc"
    }
    return {t for t in s.split() if len(t) >= 2 and t not in stop}

MANUAL_ALIASES = {
    "man utd": "manchester united",
    "man united": "manchester united",
    "man city": "manchester city",
    "spurs": "tottenham hotspur",
    "wolves": "wolverhampton wanderers",
    "west brom": "west bromwich albion",
    "qpr": "queens park rangers",
    "nott m forest": "nottingham forest",
    "nottm forest": "nottingham forest",
    "sheff utd": "sheffield united",
    "sheff wed": "sheffield wednesday",
    "brighton": "brighton hove albion",
    "bayern": "bayern munich",
    "bayern munchen": "bayern munich",
    "m gladbach": "borussia monchengladbach",
    "monchengladbach": "borussia monchengladbach",
    "koln": "fc koln",
    "cologne": "fc koln",
    "nurnberg": "fc nurnberg",
    "dusseldorf": "fortuna dusseldorf",
    "frankfurt": "eintracht frankfurt",
    "hertha bsc": "hertha berlin",
    "hertha": "hertha berlin",
    "st pauli": "fc st pauli",
    "inter": "inter milan",
    "internazionale": "inter milan",
    "milan": "ac milan",
    "hellas verona": "verona",
    "chievo": "chievo verona",
    "spal": "spal",
    "atletico": "atletico de madrid",
    "atletico madrid": "atletico de madrid",
    "ath bilbao": "athletic bilbao",
    "athletic club": "athletic bilbao",
    "celta": "celta de vigo",
    "celta vigo": "celta de vigo",
    "betis": "real betis",
    "espanol": "rcd espanyol",
    "espanyol": "rcd espanyol",
    "deportivo": "deportivo de la coruna",
    "la coruna": "deportivo de la coruna",
    "sporting gijon": "sporting de gijon",
    "rayo": "rayo vallecano",
    "alaves": "deportivo alaves",
    "psg": "paris saint germain",
    "paris sg": "paris saint germain",
    "marseille": "olympique de marseille",
    "lyon": "olympique lyonnais",
    "st etienne": "as saint etienne",
    "saint etienne": "as saint etienne",
    "clermont": "clermont foot",
    "troyes": "estac troyes",
    "strasbourg": "rc strasbourg alsace",
    "reims": "stade de reims",
    "rennes": "stade rennais",
    "brest": "stade brestois",
    "lens": "rc lens",
    "nimes": "nimes olympique",
    "dijon": "dijon fco",
    "amiens": "amiens sc",
    "bastia": "sc bastia",
    "ajaccio": "ac ajaccio",
    "gfc ajaccio": "gfc ajaccio",
    "evian": "evian thonon gaillard",
    "evian tg": "evian thonon gaillard",
    "arles": "arles avignon",
    "arles avignon": "arles avignon",
}

def deterministic_jitter(pid, salt, span=4):
    h = hashlib.md5(f"{pid}:{salt}".encode()).digest()
    val = int.from_bytes(h[:2], "big") / 65535.0  # [0, 1]
    return (val * 2.0 - 1.0) * span

def compute_attributes(pid, pos, ovr, age, height, g_p90, a_p90, cs_rate):
    # Base templates relative to OVR
    templates = {
        "GK": (-22, -28, -8, -16, -24, 2),
        "CB": (-6, -24, -8, -14, 5, 6),
        "LB": (4, -14, -1, 0, 2, 1),
        "RB": (4, -14, -1, 0, 2, 1),
        "DM": (-4, -12, 2, -2, 4, 4),
        "CM": (-1, -5, 4, 2, 0, 1),
        "AM": (1, 1, 5, 5, -18, -5),
        "LW": (6, 1, 1, 5, -24, -6),
        "RW": (6, 1, 1, 5, -24, -6),
        "ST": (2, 5, -6, 0, -28, 3),
    }
    pac_d, sho_d, pas_d, dri_d, def_d, phy_d = templates.get(pos, (0, 0, 0, 0, 0, 0))

    # Age adjustments
    if age <= 22:
        pac_d += 3
        phy_d -= 3
    elif age >= 31:
        pac_d -= min(14, (age - 30) * 2.4)
        pas_d += min(4, (age - 30) * 0.8)
        def_d += min(3, (age - 30) * 0.5)

    # Height adjustments
    if height and height > 150:
        if height >= 188:
            phy_d += 4
            pac_d -= 2
        elif height <= 173:
            pac_d += 2
            dri_d += 3
            phy_d -= 4

    # Performance-driven adjustments
    if pos != "GK":
        sho_d += min(8.0, g_p90 * 9.0)
        pas_d += min(7.0, a_p90 * 11.0)
        dri_d += min(5.0, (g_p90 + a_p90) * 4.5)
    else:
        # For GK, repurpose PAC=Reflex, SHO=Handling, PAS=Kicking, DRI=Positioning, DEF=Diving, PHY=Physical
        # Keep GK stats balanced around OVR so UI & engine read cleanly
        pac_d = 1 + min(4.0, cs_rate * 4.0)
        sho_d = 0
        pas_d = -3
        dri_d = 1
        def_d = 2 + min(4.0, cs_rate * 4.0)
        phy_d = 0

    def clamp_attr(val):
        return int(max(25, min(99, round(val))))

    pac = clamp_attr(ovr + pac_d + deterministic_jitter(pid, "pac", 3.5))
    sho = clamp_attr(ovr + sho_d + deterministic_jitter(pid, "sho", 3.5))
    pas = clamp_attr(ovr + pas_d + deterministic_jitter(pid, "pas", 3.5))
    dri = clamp_attr(ovr + dri_d + deterministic_jitter(pid, "dri", 3.5))
    dfn = clamp_attr(ovr + def_d + deterministic_jitter(pid, "def", 3.5))
    phy = clamp_attr(ovr + phy_d + deterministic_jitter(pid, "phy", 3.5))
    return pac, sho, pas, dri, dfn, phy

def generate_berger_schedule(club_ids, season_year, league_code):
    """Generate a realistic 2-round double round-robin schedule on historical Aug-May weekend dates."""
    teams = list(club_ids)
    n = len(teams)
    if n % 2 == 1:
        teams.append(None)
        n += 1
    half = n // 2
    rounds = []
    arr = list(teams)
    for r in range(n - 1):
        pairs = []
        for i in range(half):
            t1, t2 = arr[i], arr[n - 1 - i]
            if t1 is not None and t2 is not None:
                if r % 2 == 0:
                    pairs.append((t1, t2))
                else:
                    pairs.append((t2, t1))
        rounds.append(pairs)
        arr = [arr[0]] + [arr[-1]] + arr[1:-1]
    # Second half (reverse home/away)
    second_half = [[(b, a) for (a, b) in rd] for rd in rounds]
    all_rounds = rounds + second_half

    # Spread matchdays from mid-August to mid-May
    start_dt = datetime(season_year, 8, 15)
    # Adjust to Saturday
    days_to_sat = (5 - start_dt.weekday()) % 7
    start_dt += timedelta(days=days_to_sat)
    end_dt = datetime(season_year + 1, 5, 20)
    total_days = (end_dt - start_dt).days
    num_rounds = len(all_rounds)

    fixtures = []
    for idx, pairs in enumerate(all_rounds):
        md = idx + 1
        frac = idx / max(1, num_rounds - 1)
        d = start_dt + timedelta(days=int(round(frac * total_days)))
        # Snap to weekend (Sat/Sun) unless midweek round
        if idx % 7 != 3:
            d -= timedelta(days=(d.weekday() - 5) % 7 if d.weekday() >= 5 else (d.weekday() + 2))
        date_str = d.strftime("%Y-%m-%d")
        for h, a in pairs:
            fixtures.append((season_year, league_code, md, date_str, int(h), int(a)))
    return fixtures

def main():
    t0 = datetime.now()
    print("[1/7] Loading Transfermarkt team tables...", flush=True)
    tc = pd.read_csv(os.path.join(TM_DIR, "team_children.csv"), low_memory=False)
    child_to_parent = {}
    youth_team_ids = set()
    for r in tc.itertuples(index=False):
        cid = int(r.child_team_id)
        pid = int(r.parent_team_id)
        child_to_parent[cid] = pid
        if cid != pid:
            youth_team_ids.add(cid)

    td = pd.read_csv(os.path.join(TM_DIR, "team_details.csv"), low_memory=False)
    club_logos = {}
    club_countries = {}
    club_names = {}
    for r in td.itertuples(index=False):
        cid = int(r.club_id)
        if isinstance(r.logo_url, str) and r.logo_url.startswith("http"):
            club_logos[cid] = r.logo_url
        if isinstance(r.country_name, str):
            club_countries[cid] = r.country_name
        if isinstance(r.club_name, str):
            club_names[cid] = clean_name(r.club_name)

    tcs = pd.read_csv(os.path.join(TM_DIR, "team_competitions_seasons.csv"), low_memory=False)
    tcs_recent = tcs[tcs["season_id"].between(2009, 2025)].copy()

    # Build club registry and season league memberships
    club_season_league = {}  # (club_id, season) -> (comp_id, rank, points, manager_name)
    league_season_clubs = defaultdict(list)  # (comp_id, season) -> list of club_ids
    all_clubs = {}  # club_id -> {name, country, logo, primary_comp}

    for r in tcs_recent.itertuples(index=False):
        cid = int(r.club_id)
        sid = int(r.season_id)
        comp = str(r.competition_id) if pd.notna(r.competition_id) else ""
        tname = clean_name(r.team_name) if pd.notna(r.team_name) else club_names.get(cid, f"Club {cid}")
        if cid not in all_clubs or comp in TRACKED_LEAGUES:
            country = club_countries.get(cid)
            if not country and comp in LEAGUE_META:
                country = LEAGUE_META[comp]["country"]
            all_clubs[cid] = {
                "club_id": cid,
                "name": tname,
                "country": country or "Other",
                "logo_url": club_logos.get(cid, ""),
                "latest_comp": comp,
            }
        if sid in SEASONS and comp in TRACKED_LEAGUES:
            rank = int(r.season_rank) if pd.notna(r.season_rank) else 10
            pts = int(r.season_points) if pd.notna(r.season_points) else 45
            mgr = str(r.season_manager_manager_name) if pd.notna(r.season_manager_manager_name) else ""
            club_season_league[(cid, sid)] = (comp, rank, pts, mgr)
            league_season_clubs[(comp, sid)].append(cid)

    # Deduplicate league_season_clubs
    for k in list(league_season_clubs.keys()):
        league_season_clubs[k] = sorted(set(league_season_clubs[k]))

    print(f"    Loaded {len(all_clubs)} clubs, {len(club_season_league)} Big5+2nd club-seasons.", flush=True)

    print("[2/7] Loading player profiles & injuries...", flush=True)
    pp = pd.read_csv(os.path.join(TM_DIR, "player_profiles.csv"), low_memory=False)
    inj = pd.read_csv(os.path.join(TM_DIR, "player_injuries.csv"), low_memory=False)
    # Injury proneness per player: total days missed / seasons with injuries
    inj["days_num"] = pd.to_numeric(inj["days_missed"], errors="coerce").fillna(0)
    inj_agg = inj.groupby("player_id").agg(total_days=("days_num", "sum"), inj_cnt=("days_num", "count"))
    inj_map = {}
    for pid, row in inj_agg.iterrows():
        # 1..20 scale (default 6)
        score = min(20, max(2, int(4 + row["inj_cnt"] * 0.9 + row["total_days"] / 90.0)))
        inj_map[int(pid)] = score

    players_meta = {}
    for r in pp.itertuples(index=False):
        pid = int(r.player_id)
        dob = str(r.date_of_birth) if pd.notna(r.date_of_birth) else ""
        byear = parse_date_year(dob)
        if not byear or byear < 1968 or byear > 2010:
            continue
        name = clean_name(r.player_name)
        if not name:
            continue
        pos = map_position(r.position, r.main_position)
        height = int(r.height) if pd.notna(r.height) and r.height > 100 else 178
        foot = str(r.foot).lower() if pd.notna(r.foot) else "right"
        if foot not in ("right", "left", "both"):
            foot = "right"
        nat = str(r.citizenship).split(",")[0].strip() if pd.notna(r.citizenship) else "Unknown"
        img = str(r.player_image_url) if pd.notna(r.player_image_url) else ""
        cur_cid = int(r.current_club_id) if pd.notna(r.current_club_id) else 0
        cur_cname = clean_name(r.current_club_name) if pd.notna(r.current_club_name) else ""
        players_meta[pid] = {
            "player_id": pid,
            "name": name,
            "dob": dob,
            "birth_year": byear,
            "pos": pos,
            "height": height,
            "foot": foot,
            "nationality": nat,
            "image_url": img,
            "injury_proneness": inj_map.get(pid, 6),
            "current_club_id": cur_cid,
            "current_club_name": cur_cname,
        }
    print(f"    Loaded {len(players_meta)} valid players (born 1968-2010).", flush=True)

    print("[3/7] Processing historical market values (901k rows)...", flush=True)
    mv = pd.read_csv(os.path.join(TM_DIR, "player_market_value.csv"), low_memory=False)
    mv["player_id"] = pd.to_numeric(mv["player_id"], errors="coerce")
    mv["value"] = pd.to_numeric(mv["value"], errors="coerce")
    mv = mv.dropna(subset=["player_id", "date_unix", "value"])
    mv["player_id"] = mv["player_id"].astype(int)
    mv = mv[mv["player_id"].isin(players_meta)]
    mv["year"] = mv["date_unix"].str.slice(0, 4).astype(int)
    mv["month"] = mv["date_unix"].str.slice(5, 7).astype(int)
    # Assign to football season: Jul-Dec of year Y -> season Y; Jan-Jun of year Y -> season Y-1
    mv["season"] = np.where(mv["month"] >= 7, mv["year"], mv["year"] - 1)
    mv = mv[mv["season"].between(2007, 2026)]

    # Keep max valuation per (player_id, season)
    mv_ps = mv.groupby(["player_id", "season"], as_index=False)["value"].max()

    # Compute year-specific top market benchmark (top 30 median) to remove macro inflation
    year_top_mv = {}
    for s in range(2007, 2027):
        vals = mv_ps.loc[mv_ps["season"] == s, "value"].nlargest(30)
        if len(vals) >= 10:
            year_top_mv[s] = float(vals.median())
        else:
            year_top_mv[s] = 60_000_000.0
    # Guard against partial latest-year scrapes (e.g. mid-2025 snapshot)
    for s in (2025, 2026):
        if year_top_mv.get(s, 0) < year_top_mv.get(2024, 100_000_000.0) * 0.7:
            year_top_mv[s] = year_top_mv.get(2024, 115_000_000.0) * 1.02
    print("    Year top-30 median MV (€M):", {s: round(year_top_mv[s]/1e6, 1) for s in [2010, 2014, 2018, 2021, 2024, 2025]}, flush=True)

    # Index player -> sorted list of (season, value)
    player_mv_series = defaultdict(dict)
    for r in mv_ps.itertuples(index=False):
        player_mv_series[int(r.player_id)][int(r.season)] = float(r.value)

    print("[4/7] Processing player performances (1.88M rows)...", flush=True)
    perf_cols = ["player_id", "season_name", "competition_id", "team_id", "team_name", "nb_on_pitch", "goals", "assists", "minutes_played", "clean_sheets"]
    perf = pd.read_csv(os.path.join(TM_DIR, "player_performances.csv"), usecols=perf_cols, low_memory=False)
    perf["season"] = perf["season_name"].map(parse_season_name)
    perf = perf.dropna(subset=["player_id", "season", "team_id"])
    perf["player_id"] = perf["player_id"].astype(int)
    perf["season"] = perf["season"].astype(int)
    perf["team_id"] = perf["team_id"].astype(int)
    perf = perf[(perf["season"].between(2008, 2025)) & (perf["player_id"].isin(players_meta))]

    for col in ["nb_on_pitch", "goals", "assists", "minutes_played", "clean_sheets"]:
        perf[col] = pd.to_numeric(perf[col], errors="coerce").fillna(0.0)

    # Record team names for non-Big5 clubs too
    team_name_lookup = {}
    for tid, tname in zip(perf["team_id"], perf["team_name"]):
        if tid not in team_name_lookup and isinstance(tname, str):
            team_name_lookup[tid] = clean_name(tname)

    # Map child/youth team to parent
    perf["parent_team_id"] = perf["team_id"].map(lambda x: child_to_parent.get(x, x))
    perf["is_youth_app"] = perf["team_id"].isin(youth_team_ids) | perf["competition_id"].astype(str).str.contains("J|U19|U18|U21|YL", case=False, na=False)
    perf["is_big5"] = perf["competition_id"].isin(BIG5_CODES)
    perf["is_ucl"] = perf["competition_id"].isin({"CL", "EL", "ECL", "CLQ"})

    # Aggregate per (player_id, season)
    # 1. Primary club per (player_id, season): club with most minutes (prefer non-youth if >= 90 mins)
    perf["sort_mins"] = perf["minutes_played"] + perf["nb_on_pitch"] * 15.0 + np.where(~perf["is_youth_app"], 50.0, 0.0)
    club_mins = perf.groupby(["player_id", "season", "parent_team_id"], as_index=False).agg(
        sort_mins=("sort_mins", "sum"),
        only_youth=("is_youth_app", "all"),
    )
    club_mins = club_mins.sort_values(["player_id", "season", "sort_mins"], ascending=[True, True, False])
    primary_club_df = club_mins.drop_duplicates(subset=["player_id", "season"], keep="first")

    perf_club_map = {}  # (pid, season) -> (parent_team_id, only_youth)
    for r in primary_club_df.itertuples(index=False):
        perf_club_map[(int(r.player_id), int(r.season))] = (int(r.parent_team_id), bool(r.only_youth))

    # 2. Season stats per (player_id, season) — fully vectorized!
    perf["big5_m"] = np.where(perf["is_big5"], perf["minutes_played"], 0.0)
    perf["ucl_a"] = np.where(perf["is_ucl"], perf["nb_on_pitch"], 0.0)
    perf_agg = perf.groupby(["player_id", "season"], as_index=False).agg(
        apps=("nb_on_pitch", "sum"),
        mins=("minutes_played", "sum"),
        goals=("goals", "sum"),
        assists=("assists", "sum"),
        clean_sheets=("clean_sheets", "sum"),
        big5_mins=("big5_m", "sum"),
        ucl_apps=("ucl_a", "sum"),
    )
    perf_stats_map = {}
    player_perf_seasons = defaultdict(list)
    for r in perf_agg.itertuples(index=False):
        pid, s = int(r.player_id), int(r.season)
        perf_stats_map[(pid, s)] = (
            float(r.apps), float(r.mins), float(r.goals), float(r.assists),
            float(r.clean_sheets), float(r.big5_mins), float(r.ucl_apps)
        )
        player_perf_seasons[pid].append(s)
    del perf, club_mins, primary_club_df, perf_agg

    print("[5/7] Processing transfer histories (1.1M rows) & historical club spending...", flush=True)
    th = pd.read_csv(os.path.join(TM_DIR, "transfer_history.csv"), low_memory=False)
    th["season"] = th["season_name"].map(parse_season_name)
    th["player_id"] = pd.to_numeric(th["player_id"], errors="coerce")
    th["from_team_id"] = pd.to_numeric(th["from_team_id"], errors="coerce").fillna(0).astype(int)
    th["to_team_id"] = pd.to_numeric(th["to_team_id"], errors="coerce").fillna(0).astype(int)
    th["transfer_fee"] = pd.to_numeric(th["transfer_fee"], errors="coerce").fillna(0.0)
    th = th.dropna(subset=["player_id"])
    th["player_id"] = th["player_id"].astype(int)

    # Record club names from transfers too
    for tid, tname in zip(th["to_team_id"], th["to_team_name"]):
        if tid not in team_name_lookup and isinstance(tname, str):
            team_name_lookup[tid] = clean_name(tname)

    # Historical club spending & income per (parent_club_id, season)
    th_spend = th[(th["season"].isin(SEASONS)) & (th["transfer_fee"] > 0)].copy()
    th_spend["to_parent"] = th_spend["to_team_id"].map(lambda x: child_to_parent.get(x, x))
    th_spend["from_parent"] = th_spend["from_team_id"].map(lambda x: child_to_parent.get(x, x))
    club_spend_map = th_spend.groupby(["to_parent", "season"])["transfer_fee"].sum().to_dict()
    club_sales_map = th_spend.groupby(["from_parent", "season"])["transfer_fee"].sum().to_dict()

    # Build chronological transfer timeline for each valid player
    th_valid = th[th["player_id"].isin(players_meta)].copy()
    th_valid["transfer_date"] = th_valid["transfer_date"].fillna("")
    th_valid = th_valid.sort_values(["player_id", "transfer_date"])

    player_transfers = defaultdict(list)  # pid -> list of (date_str, season, from_parent, to_parent, to_raw_is_youth, to_raw)
    player_retired_season = {}
    player_earliest_club = {}

    for r in th_valid.itertuples(index=False):
        pid = int(r.player_id)
        dstr = str(r.transfer_date)
        s = int(r.season) if pd.notna(r.season) else (parse_date_year(dstr) or 2010)
        to_raw = int(r.to_team_id)
        from_raw = int(r.from_team_id)
        if to_raw == 123:  # Retired
            player_retired_season[pid] = min(player_retired_season.get(pid, 9999), s)
        to_p = child_to_parent.get(to_raw, to_raw)
        from_p = child_to_parent.get(from_raw, from_raw)
        is_y = to_raw in youth_team_ids
        player_transfers[pid].append((dstr, s, from_p, to_p, is_y, to_raw))
        if pid not in player_earliest_club:
            if from_p not in (0, 123, 515, 75):
                player_earliest_club[pid] = from_p
            elif to_p not in (0, 123, 515, 75):
                player_earliest_club[pid] = to_p
    del th, th_spend, th_valid

    print("[6/7] Computing player trajectories, youth emergence, yearly ratings & club budgets...", flush=True)
    # Determine active players (2010-2025) & build player_season_snapshots
    # To keep DB snappy yet truly comprehensive (~50k-85k active players 2010-2025),
    # include every player who has ANY performance, market value, or transfer between 2010 and 2025!
    player_rows = []
    snapshot_rows = []
    club_squad_mv = defaultdict(float)  # (club_id, season) -> sum of squad market values

    def estimate_mv(pid, s):
        series = player_mv_series.get(pid)
        if not series:
            return 0.0
        if s in series:
            return series[s]
        keys = sorted(series.keys())
        if s < keys[0]:
            # Before first valuation: decay gracefully for youth
            gap = keys[0] - s
            if gap <= 3:
                return series[keys[0]] * (0.45 ** gap)
            return 0.0
        if s > keys[-1]:
            gap = s - keys[-1]
            if s == 2025 and keys[-1] == 2024:
                return series[2024]  # Partial 2025 scrape: carry forward 2024 MV
            if gap <= 2:
                return series[keys[-1]] * (0.78 ** gap)
            return 0.0
        # Linear interpolation between nearest before & after
        lo = max(k for k in keys if k < s)
        hi = min(k for k in keys if k > s)
        frac = (s - lo) / (hi - lo)
        return series[lo] + frac * (series[hi] - series[lo])

    def club_from_transfers(pid, s):
        tlist = player_transfers.get(pid)
        if not tlist:
            return None, False
        cutoff = f"{s}-09-15"
        chosen = None
        chosen_y = False
        for dstr, ts, from_p, to_p, is_y, to_raw in tlist:
            if dstr and dstr <= cutoff:
                chosen = to_p
                chosen_y = is_y
            elif not dstr and ts <= s:
                chosen = to_p
                chosen_y = is_y
        if chosen in (123, 515, 0):  # Retired / Without Club
            return (0 if chosen == 515 else None), False
        return chosen, chosen_y

    active_player_ids = set()
    for pid, meta in players_meta.items():
        has_mv = any(2009 <= s <= 2026 for s in player_mv_series.get(pid, {}))
        has_perf = any(2009 <= s <= 2025 for s in player_perf_seasons.get(pid, []))
        has_tr = any(2009 <= t[1] <= 2025 for t in player_transfers.get(pid, []))
        if not (has_mv or has_perf or has_tr):
            continue

        byear = meta["birth_year"]
        # Youth entry season: strictly >= birth_year + 15!
        # E.g. Mbappé (1998) -> 2013 (13/14 Monaco U19), Yamal (2007) -> 2022 (22/23 Barca U19)
        earliest_perf = min(player_perf_seasons[pid]) if player_perf_seasons.get(pid) else 9999
        earliest_tr = min((t[1] for t in player_transfers.get(pid, []) if t[3] not in (0, 123, 515)), default=9999)
        earliest_mv = min(player_mv_series[pid].keys()) if player_mv_series.get(pid) else 9999
        earliest_any = min(earliest_perf, earliest_tr, earliest_mv)

        youth_entry = max(byear + 15, min(earliest_any, byear + 17))
        if youth_entry > 2025:
            continue

        # Retired season
        last_perf = max(player_perf_seasons[pid]) if player_perf_seasons.get(pid) else 0
        last_mv = max(player_mv_series[pid].keys()) if player_mv_series.get(pid) else 0
        last_active = max(last_perf, last_mv)
        ret_s = player_retired_season.get(pid, 9999)
        if ret_s == 9999:
            if meta["current_club_id"] == 123:
                ret_s = max(last_active + 1, byear + 33)
            elif last_active > 0 and last_active < 2023 and (last_active - byear) >= 31:
                ret_s = last_active + 1
            else:
                ret_s = byear + 39
        if ret_s < 2010:
            continue

        # Determine youth club
        youth_club_id = player_earliest_club.get(pid, 0)
        if not youth_club_id and earliest_perf < 9999:
            c_info = perf_club_map.get((pid, earliest_perf))
            if c_info:
                youth_club_id = c_info[0]
        if not youth_club_id:
            youth_club_id = meta["current_club_id"] if meta["current_club_id"] not in (123, 515) else 0

        # Compute season-by-season OVR & attributes for seasons in [max(2010, youth_entry), min(2025, ret_s)]
        start_s = max(2010, youth_entry)
        end_s = min(2025, ret_s)
        if start_s > end_s:
            continue

        snaps = []
        peak_ovr = 55
        last_known_club = youth_club_id

        for s in range(start_s, end_s + 1):
            age = s - byear
            if age < 15 or age > 43:
                continue

            # Club assignment for season s
            p_club = perf_club_map.get((pid, s))
            if p_club and p_club[0] not in (0, 123, 515):
                cid, is_youth = p_club
            else:
                tc_id, tc_y = club_from_transfers(pid, s)
                if tc_id is not None:
                    cid, is_youth = tc_id, tc_y
                elif s < earliest_perf and youth_club_id:
                    cid, is_youth = youth_club_id, True
                else:
                    cid, is_youth = last_known_club, (age <= 18)

            if cid and cid not in (0, 123, 515):
                last_known_club = cid
            if age <= 16:
                is_youth = True

            # Market value & performance
            mv_val = estimate_mv(pid, s)
            apps, mins, goals, assists, cs, big5_mins, ucl_apps = perf_stats_map.get((pid, s), (0, 0, 0, 0, 0, 0, 0))
            # Blend previous season performance slightly for start-of-season rating realism
            p_apps, p_mins, p_goals, p_assists, p_cs, p_b5, p_ucl = perf_stats_map.get((pid, s - 1), (0, 0, 0, 0, 0, 0, 0))

            eff_mins = max(mins, p_mins * 0.85)
            eff_b5 = max(big5_mins, p_b5 * 0.85)
            eff_ucl = max(ucl_apps, p_ucl * 0.85)
            g_p90 = (goals + p_goals * 0.6) / max(1.0, (mins + p_mins * 0.6) / 90.0) if (mins + p_mins) >= 270 else 0.0
            a_p90 = (assists + p_assists * 0.6) / max(1.0, (mins + p_mins * 0.6) / 90.0) if (mins + p_mins) >= 270 else 0.0
            cs_rate = (cs / max(1.0, apps)) if apps >= 5 else 0.25

            # Veteran age-adjusted MV compensation (so 34yo Modric/CR7/Messi/Scholes keep true playing OVR!)
            adj_mv = mv_val
            if age >= 30 and (eff_b5 >= 700 or eff_ucl >= 2 or eff_mins >= 1400):
                age_mult = min(3.6, 1.0 + 0.26 * (age - 29))
                adj_mv = mv_val * age_mult
            elif age >= 30 and mv_val > 0:
                adj_mv = mv_val * min(2.0, 1.0 + 0.14 * (age - 29))

            # Normalize MV against that specific year's top-30 market benchmark
            top_bench = year_top_mv.get(s, 80_000_000.0)
            if adj_mv > 0:
                mv_ratio = adj_mv / top_bench
                # Calibrated logarithmic mapping:
                # mv_ratio = 2.0 (Messi 100M in 2010 or Mbappe 180M in 2024) -> ~91
                # mv_ratio = 1.0 -> ~87
                # mv_ratio = 0.5 -> ~83
                # mv_ratio = 0.2 -> ~78
                # mv_ratio = 0.05 -> ~72
                # mv_ratio = 0.01 -> ~65
                # mv_ratio = 0.002 -> ~58
                base_ovr = 87.0 + 5.7 * math.log(max(0.0005, mv_ratio))
            else:
                # Youth or unvalued player
                base_ovr = 56.0 + min(6.0, (age - 15) * 1.1)
                if eff_b5 >= 500:
                    base_ovr += 11.0
                elif eff_mins >= 900:
                    base_ovr += 5.0

            # Performance & competition prestige bonus
            perf_bonus = 0.0
            if eff_b5 >= 2000:
                perf_bonus += 2.2
            elif eff_b5 >= 900:
                perf_bonus += 1.2
            if eff_ucl >= 6:
                perf_bonus += 1.5
            elif eff_ucl >= 2:
                perf_bonus += 0.7

            if meta["pos"] in ("ST", "LW", "RW", "AM"):
                ga90 = g_p90 + a_p90
                if ga90 >= 0.85 and eff_b5 >= 1000:
                    perf_bonus += 2.5
                elif ga90 >= 0.55 and eff_b5 >= 800:
                    perf_bonus += 1.2
            elif meta["pos"] == "GK" and cs_rate >= 0.38 and eff_b5 >= 1500:
                perf_bonus += 1.5

            # Hard realism caps for very young academy players
            ovr = base_ovr + perf_bonus
            if age == 15:
                ovr = min(ovr, 66.0)
            elif age == 16:
                ovr = min(ovr, 74.0)
            elif age == 17:
                ovr = min(ovr, 82.0)

            ovr_int = int(max(48, min(94, round(ovr))))
            if ovr_int > peak_ovr:
                peak_ovr = ovr_int

            pac, sho, pas, dri, dfn, phy = compute_attributes(
                pid, meta["pos"], ovr_int, age, meta["height"], g_p90, a_p90, cs_rate
            )

            # Fair market value in €M for that era if missing
            if mv_val <= 0:
                est_ratio = math.exp((ovr_int - 87.0) / 5.7)
                mv_val = max(50_000.0, est_ratio * top_bench * (1.2 if age <= 21 else 0.7 if age >= 31 else 1.0))

            snaps.append((
                pid, s, int(cid or 0), int(is_youth), ovr_int,
                pac, sho, pas, dri, dfn, phy,
                int(round(mv_val)), int(apps), int(goals), int(assists)
            ))
            if cid:
                club_squad_mv[(int(cid), s)] += mv_val

        if not snaps:
            continue

        # Potential: peak historical OVR (slightly boosted for young active 2024/2025 wonderkids born >= 2003)
        pot = peak_ovr
        if byear >= 2004 and peak_ovr >= 75:
            pot = min(94, peak_ovr + 5)
        elif byear >= 2002 and peak_ovr >= 78:
            pot = min(93, peak_ovr + 3)

        active_player_ids.add(pid)
        player_rows.append((
            pid, meta["name"], meta["dob"], byear, meta["pos"], meta["height"],
            meta["foot"], meta["nationality"], meta["image_url"],
            meta["injury_proneness"], int(youth_entry), int(ret_s),
            int(youth_club_id or 0), int(pot)
        ))
        snapshot_rows.extend(snaps)

    print(f"    Built {len(player_rows)} active players and {len(snapshot_rows)} player-season snapshots!", flush=True)

    # Ensure every club referenced by snapshots exists in all_clubs
    ref_club_ids = {row[2] for row in snapshot_rows if row[2] > 0} | {row[12] for row in player_rows if row[12] > 0}
    for cid in ref_club_ids:
        if cid not in all_clubs:
            all_clubs[cid] = {
                "club_id": cid,
                "name": team_name_lookup.get(cid) or club_names.get(cid) or f"Club {cid}",
                "country": club_countries.get(cid, "Other"),
                "logo_url": club_logos.get(cid, ""),
                "latest_comp": "OTHER",
            }

    # Build club_seasons rows with historical budgets, wages & reputation
    club_season_rows = []
    for (cid, sid), (comp, rank, pts, mgr) in club_season_league.items():
        lmeta = LEAGUE_META[comp]
        era_m = ERA_ECON_MULT.get(sid, 0.8)
        squad_mv = club_squad_mv.get((cid, sid), 30_000_000.0)

        # Rolling 3-year transfer spend from Transfermarkt
        spends = [club_spend_map.get((cid, y), 0.0) for y in (sid - 1, sid, sid + 1)]
        cur_spend = club_spend_map.get((cid, sid), 0.0)
        avg_spend = (cur_spend * 0.55 + sum(spends) / 3.0 * 0.45)

        # Historical Transfer Budget (in €): anchor to real spending + squad value + TV base
        tv_rev = lmeta["tv_base_m"] * 1e6 * era_m * (1.28 - 0.024 * min(rank, 20))
        if avg_spend > 5_000_000:
            transfer_budget = avg_spend * 0.85 + tv_rev * 0.22
        else:
            transfer_budget = tv_rev * 0.30 + squad_mv * 0.14

        # Cap reasonable floor/ceiling per tier
        if lmeta["tier"] == 1:
            transfer_budget = max(8_000_000 * era_m, min(280_000_000 * max(0.75, era_m), transfer_budget))
        else:
            transfer_budget = max(1_500_000 * era_m, min(45_000_000 * era_m, transfer_budget))

        # Reputation (1-99) based on squad MV relative to year top & rank
        top_bench = year_top_mv.get(sid, 80_000_000.0)
        squad_ratio = squad_mv / max(1.0, top_bench * 8.0)  # ~1.0 for elite superclub
        if lmeta["tier"] == 1:
            rep = int(max(62, min(96, round(72 + 12 * math.log1p(squad_ratio * 2.5) + (10 - min(rank, 20)) * 0.45))))
        else:
            rep = int(max(48, min(72, round(56 + 6 * math.log1p(squad_ratio * 2.0) + (12 - min(rank, 24)) * 0.3))))

        wage_budget_weekly = max(80_000.0, (squad_mv * 0.0042) + tv_rev * 0.006)
        balance = transfer_budget * 1.45

        club_season_rows.append((
            cid, sid, comp, int(rank), int(pts), mgr,
            int(round(transfer_budget)), int(round(wage_budget_weekly)),
            int(round(balance)), int(round(tv_rev)), rep, int(round(cur_spend))
        ))

    print(f"    Computed historical finances for {len(club_season_rows)} club-seasons.", flush=True)

    print("[7/7] Parsing OpenFootball real schedules & writing master.db...", flush=True)
    fixture_rows = []
    matched_of = 0
    fallback_gen = 0

    for sid in SEASONS:
        s_folder = f"{sid}-{str(sid + 1)[-2:]}"
        for comp in BIG5_CODES:
            clubs_in_league = league_season_clubs.get((comp, sid), [])
            if len(clubs_in_league) < 10:
                continue

            of_code = LEAGUE_META[comp]["of_code"]
            of_path = os.path.join(OF_DIR, s_folder, f"{of_code}.json")
            used_of = False

            if os.path.exists(of_path):
                try:
                    with open(of_path, encoding="utf-8") as f:
                        data = json.load(f)
                    matches = data.get("matches", [])
                    # Build matcher against the exact clubs_in_league
                    cand_norm = {cid: norm_team(all_clubs[cid]["name"]) for cid in clubs_in_league}
                    cand_toks = {cid: core_tokens(all_clubs[cid]["name"]) for cid in clubs_in_league}

                    def match_of_team(raw_name):
                        n = norm_team(raw_name)
                        n_alias = MANUAL_ALIASES.get(n, n)
                        # Exact normalized
                        for cid, cn in cand_norm.items():
                            if n_alias == cn or n == cn:
                                return cid
                        # Substring match
                        for cid, cn in cand_norm.items():
                            if (len(n_alias) >= 4 and (n_alias in cn or cn in n_alias)):
                                return cid
                        # Token overlap
                        rt = core_tokens(n_alias) | core_tokens(raw_name)
                        best_cid, best_score = None, 0.0
                        for cid, ct in cand_toks.items():
                            if not ct or not rt:
                                continue
                            inter = len(rt & ct)
                            score = inter / max(1, min(len(rt), len(ct)))
                            if inter > 0 and score > best_score:
                                best_score = score
                                best_cid = cid
                        return best_cid if best_score >= 0.5 else None

                    parsed = []
                    unmatched = set()
                    for m in matches:
                        t1 = m.get("team1")
                        t2 = m.get("team2")
                        c1 = match_of_team(t1)
                        c2 = match_of_team(t2)
                        if not c1:
                            unmatched.add(t1)
                        if not c2:
                            unmatched.add(t2)
                        if c1 and c2 and c1 != c2:
                            rd_str = str(m.get("round", "Matchday 1"))
                            md_m = re.search(r"(\d+)", rd_str)
                            md = int(md_m.group(1)) if md_m else 1
                            dt = str(m.get("date", f"{sid}-08-20"))[:10]
                            parsed.append((sid, comp, md, dt, int(c1), int(c2)))

                    expected_min = len(clubs_in_league) * (len(clubs_in_league) - 1) * 0.90
                    if len(parsed) >= expected_min:
                        fixture_rows.extend(parsed)
                        used_of = True
                        matched_of += 1
                    else:
                        if unmatched:
                            print(f"    [WARN] {s_folder} {comp}: unmatched {unmatched} ({len(parsed)}/{len(matches)}), using Berger fallback", flush=True)
                except Exception as e:
                    print(f"    [WARN] {s_folder} {comp} parse err: {e}", flush=True)

            if not used_of:
                fixture_rows.extend(generate_berger_schedule(clubs_in_league, sid, comp))
                fallback_gen += 1

    print(f"    Schedules ready: {matched_of} real OpenFootball league-seasons, {fallback_gen} historical-team Berger schedules ({len(fixture_rows)} total fixtures).", flush=True)

    # Write SQLite master.db
    if os.path.exists(OUT_DB):
        os.remove(OUT_DB)
    conn = sqlite3.connect(OUT_DB)
    cur = conn.cursor()
    cur.executescript("""
        PRAGMA journal_mode = OFF;
        PRAGMA synchronous = OFF;
        CREATE TABLE leagues (
            code TEXT PRIMARY KEY,
            name TEXT,
            name_zh TEXT,
            country TEXT,
            tier INTEGER,
            tv_base_m REAL,
            ucl_spots INTEGER,
            rel_spots INTEGER
        );
        CREATE TABLE clubs (
            club_id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            country TEXT,
            logo_url TEXT,
            latest_comp TEXT
        );
        CREATE TABLE club_seasons (
            club_id INTEGER NOT NULL,
            season INTEGER NOT NULL,
            league_code TEXT NOT NULL,
            hist_rank INTEGER,
            hist_points INTEGER,
            hist_manager TEXT,
            transfer_budget INTEGER,
            wage_budget_weekly INTEGER,
            balance INTEGER,
            tv_revenue INTEGER,
            reputation INTEGER,
            hist_spend INTEGER,
            PRIMARY KEY (club_id, season)
        );
        CREATE TABLE players (
            player_id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            dob TEXT,
            birth_year INTEGER,
            pos TEXT,
            height INTEGER,
            foot TEXT,
            nationality TEXT,
            image_url TEXT,
            injury_proneness INTEGER,
            youth_entry_season INTEGER,
            retired_season INTEGER,
            youth_club_id INTEGER,
            potential INTEGER
        );
        CREATE TABLE player_seasons (
            player_id INTEGER NOT NULL,
            season INTEGER NOT NULL,
            club_id INTEGER NOT NULL,
            is_youth INTEGER DEFAULT 0,
            base_ovr INTEGER NOT NULL,
            pac INTEGER, sho INTEGER, pas INTEGER, dri INTEGER, def INTEGER, phy INTEGER,
            market_value INTEGER,
            hist_apps INTEGER,
            hist_goals INTEGER,
            hist_assists INTEGER,
            PRIMARY KEY (player_id, season)
        );
        CREATE TABLE fixtures_template (
            season INTEGER NOT NULL,
            league_code TEXT NOT NULL,
            matchday INTEGER NOT NULL,
            match_date TEXT NOT NULL,
            home_club_id INTEGER NOT NULL,
            away_club_id INTEGER NOT NULL
        );
    """)

    cur.executemany(
        "INSERT INTO leagues VALUES (?,?,?,?,?,?,?,?)",
        [(k, v["name"], v["name_zh"], v["country"], v["tier"], v["tv_base_m"], v["ucl_spots"], v["rel_spots"]) for k, v in LEAGUE_META.items()]
    )
    cur.executemany(
        "INSERT INTO clubs VALUES (?,?,?,?,?)",
        [(c["club_id"], c["name"], c["country"], c["logo_url"], c["latest_comp"]) for c in all_clubs.values()]
    )
    cur.executemany(
        "INSERT INTO club_seasons VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        club_season_rows
    )
    cur.executemany(
        "INSERT INTO players VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        player_rows
    )
    cur.executemany(
        "INSERT INTO player_seasons VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        snapshot_rows
    )
    cur.executemany(
        "INSERT INTO fixtures_template VALUES (?,?,?,?,?,?)",
        fixture_rows
    )

    print("    Creating indexes...", flush=True)
    cur.executescript("""
        CREATE INDEX idx_cs_season_league ON club_seasons(season, league_code);
        CREATE INDEX idx_ps_season_club ON player_seasons(season, club_id);
        CREATE INDEX idx_ps_season_ovr ON player_seasons(season, base_ovr DESC);
        CREATE INDEX idx_players_youth ON players(youth_entry_season, youth_club_id);
        CREATE INDEX idx_players_name ON players(name);
        CREATE INDEX idx_fix_season_league ON fixtures_template(season, league_code, matchday);
    """)
    conn.commit()

    # Quick sanity verification!
    print("\n=== MASTER DB VERIFICATION ===", flush=True)
    for pname in ["Lionel Messi", "Kylian Mbappé", "Lamine Yamal", "Erling Haaland", "Wayne Rooney", "Cristiano Ronaldo"]:
        row = cur.execute("SELECT player_id, name, dob, youth_entry_season, retired_season, potential FROM players WHERE name LIKE ? LIMIT 1", (f"%{pname}%",)).fetchone()
        if row:
            pid = row[0]
            snaps = cur.execute("""
                SELECT ps.season, c.name, ps.is_youth, ps.base_ovr, ps.market_value
                FROM player_seasons ps LEFT JOIN clubs c ON ps.club_id = c.club_id
                WHERE ps.player_id = ? ORDER BY ps.season
            """, (pid,)).fetchall()
            brief = [(s, cn, ("U19" if iy else "1st"), ovr, f"€{mv/1e6:.1f}M") for s, cn, iy, ovr, mv in snaps if s in (2010, 2013, 2015, 2016, 2018, 2022, 2024, 2025)]
            print(f"  {row[1]} (DOB {row[2]}, YouthEntry={row[3]}, POT={row[5]}): {brief}", flush=True)

    print("\n=== SAMPLE CLUB HISTORICAL BUDGETS ===", flush=True)
    for cname in ["Manchester United", "Brentford", "Paris Saint-Germain", "Real Madrid", "Manchester City"]:
        rows = cur.execute("""
            SELECT c.name, cs.season, cs.league_code, cs.transfer_budget, cs.reputation
            FROM club_seasons cs JOIN clubs c ON cs.club_id = c.club_id
            WHERE c.name LIKE ? AND cs.season IN (2010, 2015, 2022, 2024)
            ORDER BY cs.season
        """, (f"%{cname}%",)).fetchall()
        print(f"  {cname}: {[(s, lg, f'€{tb/1e6:.1f}M', f'Rep {rep}') for _, s, lg, tb, rep in rows]}", flush=True)

    conn.close()
    dt_sec = (datetime.now() - t0).total_seconds()
    size_mb = os.path.getsize(OUT_DB) / 1e6
    print(f"\nDONE! Built master.db ({size_mb:.1f} MB) in {dt_sec:.1f}s.", flush=True)

if __name__ == "__main__":
    main()

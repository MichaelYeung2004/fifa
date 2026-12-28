"""Core Football Manager World Simulation Engine.

Handles:
- Career creation in any season 2010..2025 with any Big 5 club
- Complete historical rosters (only players active in that year; future stars emerge via Youth Intake!)
- Historical base ratings + persistent player-decision dynamic modifiers
- Dynamic club finances (historical baseline + UCL glory windfall / relegation crash)
- Transfer market (buy, sell, loan, AI transfer offers, negotiations)
- Weekly training & individual focus development
- Real historical fixtures + UEFA Champions League + Domestic Cup
- Season-end rollover (promotion/relegation, awards, retirements, historical youth intake, budget recalculation)
"""

import json
import math
import random
import sqlite3
import uuid
from datetime import datetime, timedelta
from typing import Dict, List, Optional, Tuple

from ..db import get_master_conn, get_save_conn, get_save_path, SAVES_DIR
from .formations import FORMATIONS, auto_pick_lineup, pos_fit
from .match_sim import (
    LiveMatchSession,
    build_team_match_state,
    quick_simulate_match,
)

BIG5_CODES = ["GB1", "ES1", "IT1", "L1", "FR1"]
SECOND_TIER_MAP = {
    "GB1": "GB2",
    "ES1": "ES2",
    "IT1": "IT2",
    "L1": "L2",
    "FR1": "FR2",
}
CUP_NAMES = {
    "GB1": "英格兰足总杯",
    "GB2": "英格兰足总杯",
    "ES1": "西班牙国王杯",
    "ES2": "西班牙国王杯",
    "IT1": "意大利杯",
    "IT2": "意大利杯",
    "L1": "德国杯",
    "L2": "德国杯",
    "FR1": "法国杯",
    "FR2": "法国杯",
}

TRAINING_FOCUSES = {
    "balanced": {"name": "均衡综合训练", "attrs": ["pac", "sho", "pas", "dri", "def", "phy"], "growth": 1.0, "fatigue": 1.0},
    "attacking": {"name": "进攻与终结", "attrs": ["sho", "dri", "pac"], "growth": 1.15, "fatigue": 1.1},
    "playmaking": {"name": "传控与组织", "attrs": ["pas", "dri"], "growth": 1.12, "fatigue": 0.95},
    "defending": {"name": "防守与站位", "attrs": ["def", "phy"], "growth": 1.15, "fatigue": 1.15},
    "physical": {"name": "体能与高位逼抢", "attrs": ["pac", "phy"], "growth": 1.10, "fatigue": 1.4},
    "youth": {"name": "青训重点打磨", "attrs": ["pac", "sho", "pas", "dri"], "growth": 1.35, "fatigue": 1.05},
    "recovery": {"name": "恢复与理疗", "attrs": [], "growth": 0.3, "fatigue": 0.35},
}

# Active in-memory live match sessions keyed by (save_id, match_id)
ACTIVE_MATCHES: Dict[Tuple[str, int], LiveMatchSession] = {}


def _fmt_eur(val: float) -> str:
    if abs(val) >= 1e8:
        return f"€{val/1e6:.0f}M"
    if abs(val) >= 1e6:
        return f"€{val/1e6:.1f}M"
    if abs(val) >= 1e3:
        return f"€{val/1e3:.0f}K"
    return f"€{int(val)}"


def _generate_berger(club_ids: List[int], season: int, comp_code: str) -> List[Tuple]:
    teams = list(club_ids)
    random.shuffle(teams)
    if len(teams) % 2 == 1:
        teams.append(None)
    n = len(teams)
    half = n // 2
    rounds = []
    arr = list(teams)
    for r in range(n - 1):
        pairs = []
        for i in range(half):
            t1, t2 = arr[i], arr[n - 1 - i]
            if t1 is not None and t2 is not None:
                pairs.append((t1, t2) if r % 2 == 0 else (t2, t1))
        rounds.append(pairs)
        arr = [arr[0]] + [arr[-1]] + arr[1:-1]
    all_rounds = rounds + [[(b, a) for (a, b) in rd] for rd in rounds]

    start_dt = datetime(season, 8, 16)
    start_dt += timedelta(days=(5 - start_dt.weekday()) % 7)
    end_dt = datetime(season + 1, 5, 19)
    total_days = (end_dt - start_dt).days
    num_r = len(all_rounds)

    rows = []
    for idx, pairs in enumerate(all_rounds):
        frac = idx / max(1, num_r - 1)
        d = start_dt + timedelta(days=int(round(frac * total_days)))
        ds = d.strftime("%Y-%m-%d")
        for h, a in pairs:
            rows.append((season, comp_code, f"第 {idx+1} 轮", idx + 1, ds, int(h), int(a), 0))
    return rows


def _generate_cup_knockout(club_ids: List[int], season: int, comp_code: str, comp_label: str, start_month: int, round_dates: List[str]) -> List[Tuple]:
    """Create initial Round-of-16 fixtures (subsequent rounds spawn automatically when completed)."""
    pool = list(club_ids)
    random.shuffle(pool)
    pool = pool[:16]
    if len(pool) < 16:
        return []
    rows = []
    d0 = round_dates[0]
    for i in range(0, 16, 2):
        rows.append((season, comp_code, f"{comp_label} 16强", 1, d0, int(pool[i]), int(pool[i + 1]), 1))
    return rows


def _calc_wage(mv: int, ovr: int) -> int:
    # Weekly wage in €
    base = max(1500, int((mv / 1e6) * 2600 + max(0, ovr - 65) * 1400))
    return min(450000, base)


def _create_save_schema(conn: sqlite3.Connection):
    conn.executescript("""
        PRAGMA journal_mode = WAL;
        CREATE TABLE meta (
            key TEXT PRIMARY KEY,
            value TEXT
        );
        CREATE TABLE clubs (
            club_id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            country TEXT,
            logo_url TEXT,
            league_code TEXT NOT NULL,
            reputation INTEGER NOT NULL,
            transfer_budget INTEGER NOT NULL,
            wage_budget_weekly INTEGER NOT NULL,
            balance INTEGER NOT NULL,
            tv_revenue INTEGER NOT NULL,
            commercial_revenue INTEGER NOT NULL,
            matchday_revenue INTEGER NOT NULL,
            hist_base_budget INTEGER NOT NULL,
            season_transfer_spend INTEGER DEFAULT 0,
            season_transfer_income INTEGER DEFAULT 0,
            season_prize_money INTEGER DEFAULT 0,
            formation TEXT DEFAULT '4-3-3',
            tactics_json TEXT DEFAULT '{"mentality":0,"pressing":1,"tempo":1,"width":1}',
            lineup_json TEXT DEFAULT '{"starters":[],"bench":[]}',
            ucl_status TEXT DEFAULT 'NONE',
            titles_league INTEGER DEFAULT 0,
            titles_ucl INTEGER DEFAULT 0,
            titles_cup INTEGER DEFAULT 0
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
            potential INTEGER,
            club_id INTEGER NOT NULL,
            is_youth INTEGER DEFAULT 0,
            base_ovr INTEGER NOT NULL,
            dynamic_delta REAL DEFAULT 0.0,
            ovr INTEGER NOT NULL,
            pac INTEGER, sho INTEGER, pas INTEGER, dri INTEGER, def INTEGER, phy INTEGER,
            d_pac REAL DEFAULT 0.0, d_sho REAL DEFAULT 0.0, d_pas REAL DEFAULT 0.0,
            d_dri REAL DEFAULT 0.0, d_def REAL DEFAULT 0.0, d_phy REAL DEFAULT 0.0,
            market_value INTEGER NOT NULL,
            wage INTEGER NOT NULL,
            contract_until INTEGER NOT NULL,
            fitness REAL DEFAULT 96.0,
            morale REAL DEFAULT 76.0,
            injured_days INTEGER DEFAULT 0,
            transfer_listed INTEGER DEFAULT 0,
            loaned_from_club_id INTEGER DEFAULT 0,
            individual_focus TEXT DEFAULT '',
            season_apps INTEGER DEFAULT 0,
            season_starts INTEGER DEFAULT 0,
            season_goals INTEGER DEFAULT 0,
            season_assists INTEGER DEFAULT 0,
            season_rating_sum REAL DEFAULT 0.0,
            season_rating_cnt INTEGER DEFAULT 0,
            retired INTEGER DEFAULT 0
        );
        CREATE TABLE fixtures (
            match_id INTEGER PRIMARY KEY AUTOINCREMENT,
            season INTEGER NOT NULL,
            competition TEXT NOT NULL,
            round_label TEXT NOT NULL,
            round_num INTEGER NOT NULL,
            match_date TEXT NOT NULL,
            home_club_id INTEGER NOT NULL,
            away_club_id INTEGER NOT NULL,
            is_knockout INTEGER DEFAULT 0,
            played INTEGER DEFAULT 0,
            home_goals INTEGER DEFAULT 0,
            away_goals INTEGER DEFAULT 0,
            scorers_json TEXT DEFAULT '[]'
        );
        CREATE TABLE transfers (
            transfer_id INTEGER PRIMARY KEY AUTOINCREMENT,
            season INTEGER NOT NULL,
            transfer_date TEXT NOT NULL,
            player_id INTEGER NOT NULL,
            player_name TEXT NOT NULL,
            from_club_id INTEGER,
            from_club_name TEXT,
            to_club_id INTEGER,
            to_club_name TEXT,
            fee INTEGER NOT NULL,
            transfer_type TEXT DEFAULT 'Transfer'
        );
        CREATE TABLE transfer_offers (
            offer_id INTEGER PRIMARY KEY AUTOINCREMENT,
            created_date TEXT NOT NULL,
            player_id INTEGER NOT NULL,
            player_name TEXT NOT NULL,
            from_club_id INTEGER NOT NULL,
            from_club_name TEXT NOT NULL,
            to_club_id INTEGER NOT NULL,
            fee INTEGER NOT NULL,
            status TEXT DEFAULT 'PENDING'
        );
        CREATE TABLE inbox (
            msg_id INTEGER PRIMARY KEY AUTOINCREMENT,
            msg_date TEXT NOT NULL,
            category TEXT NOT NULL,
            title TEXT NOT NULL,
            body TEXT NOT NULL,
            is_read INTEGER DEFAULT 0
        );
        CREATE TABLE finance_history (
            season INTEGER PRIMARY KEY,
            league_code TEXT,
            league_rank INTEGER,
            ucl_result TEXT,
            transfer_budget INTEGER,
            hist_base_budget INTEGER,
            balance INTEGER,
            tv_revenue INTEGER,
            commercial_revenue INTEGER,
            prize_money INTEGER,
            reputation INTEGER
        );
        CREATE TABLE training_plan (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            team_focus TEXT DEFAULT 'balanced',
            intensity TEXT DEFAULT 'normal',
            coach_level INTEGER DEFAULT 3
        );
        CREATE INDEX idx_p_club ON players(club_id, retired, is_youth);
        CREATE INDEX idx_p_ovr ON players(retired, ovr DESC);
        CREATE INDEX idx_p_name ON players(name);
        CREATE INDEX idx_f_date ON fixtures(season, played, match_date);
        CREATE INDEX idx_f_comp ON fixtures(season, competition, played);
    """)


def _set_meta(conn: sqlite3.Connection, key: str, value: str):
    conn.execute("INSERT OR REPLACE INTO meta(key, value) VALUES (?, ?)", (key, str(value)))


def _get_meta(conn: sqlite3.Connection, key: str, default: str = "") -> str:
    row = conn.execute("SELECT value FROM meta WHERE key = ?", (key,)).fetchone()
    return row["value"] if row else default


def _add_inbox(conn: sqlite3.Connection, msg_date: str, category: str, title: str, body: str):
    conn.execute(
        "INSERT INTO inbox(msg_date, category, title, body, is_read) VALUES (?, ?, ?, ?, 0)",
        (msg_date, category, title, body),
    )


def _club_team_ovr(conn: sqlite3.Connection, club_id: int) -> float:
    rows = conn.execute(
        "SELECT ovr FROM players WHERE club_id = ? AND retired = 0 AND is_youth = 0 ORDER BY ovr DESC LIMIT 11",
        (club_id,),
    ).fetchall()
    if len(rows) < 7:
        rows = conn.execute(
            "SELECT ovr FROM players WHERE club_id = ? AND retired = 0 ORDER BY ovr DESC LIMIT 11",
            (club_id,),
        ).fetchall()
    if not rows:
        return 66.0
    return sum(r["ovr"] for r in rows) / len(rows)


def _ensure_club_lineup(conn: sqlite3.Connection, club_id: int) -> Tuple[str, dict, List[dict], List[dict]]:
    club = conn.execute("SELECT * FROM clubs WHERE club_id = ?", (club_id,)).fetchone()
    formation = club["formation"] or "4-3-3"
    tactics = json.loads(club["tactics_json"] or '{"mentality":0,"pressing":1,"tempo":1,"width":1}')
    lineup = json.loads(club["lineup_json"] or '{"starters":[],"bench":[]}')

    squad_rows = conn.execute(
        "SELECT * FROM players WHERE club_id = ? AND retired = 0 ORDER BY ovr DESC",
        (club_id,),
    ).fetchall()
    squad = [dict(r) for r in squad_rows]
    by_id = {p["player_id"]: p for p in squad}

    starters = [by_id[pid] for pid in lineup.get("starters", []) if pid in by_id and by_id[pid]["injured_days"] == 0]
    bench = [by_id[pid] for pid in lineup.get("bench", []) if pid in by_id and by_id[pid]["injured_days"] == 0 and pid not in {s["player_id"] for s in starters}]

    if len(starters) < 11:
        s_ids, b_ids = auto_pick_lineup(squad, formation)
        starters = [by_id[pid] for pid in s_ids if pid in by_id]
        bench = [by_id[pid] for pid in b_ids if pid in by_id]
        conn.execute(
            "UPDATE clubs SET lineup_json = ? WHERE club_id = ?",
            (json.dumps({"starters": s_ids, "bench": b_ids}), club_id),
        )
    return formation, tactics, starters, bench


def list_saves() -> List[dict]:
    saves = []
    for p in sorted(SAVES_DIR.glob("*.db"), key=lambda x: x.stat().st_mtime, reverse=True):
        try:
            conn = sqlite3.connect(str(p))
            conn.row_factory = sqlite3.Row
            m = {r["key"]: r["value"] for r in conn.execute("SELECT key, value FROM meta").fetchall()}
            club_id = int(m.get("player_club_id", 0))
            club = conn.execute("SELECT name, league_code, transfer_budget, reputation FROM clubs WHERE club_id = ?", (club_id,)).fetchone()
            conn.close()
            if club:
                saves.append({
                    "save_id": p.stem,
                    "manager_name": m.get("manager_name", "主教练"),
                    "club_id": club_id,
                    "club_name": club["name"],
                    "league_code": club["league_code"],
                    "season": int(m.get("current_season", 2010)),
                    "start_season": int(m.get("start_season", 2010)),
                    "current_date": m.get("current_date", "2010-07-01"),
                    "transfer_budget": club["transfer_budget"],
                    "reputation": club["reputation"],
                })
        except Exception:
            continue
    return saves


def create_new_career(season: int, club_id: int, manager_name: str = "主教练") -> dict:
    if season < 2010 or season > 2025:
        raise ValueError("Season must be between 2010 and 2025")

    mconn = get_master_conn()
    # Verify club exists in season
    chosen_cs = mconn.execute(
        "SELECT cs.*, c.name, c.country, c.logo_url FROM club_seasons cs JOIN clubs c ON cs.club_id = c.club_id WHERE cs.club_id = ? AND cs.season = ?",
        (club_id, season),
    ).fetchone()
    if not chosen_cs:
        mconn.close()
        raise ValueError(f"Club {club_id} not found in tracked leagues for season {season}")

    save_id = f"save_{season}_{club_id}_{uuid.uuid4().hex[:6]}"
    s_path = get_save_path(save_id)
    if s_path.exists():
        s_path.unlink()
    conn = sqlite3.connect(str(s_path))
    conn.row_factory = sqlite3.Row
    _create_save_schema(conn)

    start_date = f"{season}-07-01"
    _set_meta(conn, "save_id", save_id)
    _set_meta(conn, "manager_name", manager_name or "主教练")
    _set_meta(conn, "player_club_id", str(club_id))
    _set_meta(conn, "start_season", str(season))
    _set_meta(conn, "current_season", str(season))
    _set_meta(conn, "current_date", start_date)
    _set_meta(conn, "season_finished", "0")
    conn.execute("INSERT INTO training_plan(id, team_focus, intensity, coach_level) VALUES (1, 'balanced', 'normal', 3)")

    # 1. Load all tracked clubs (Big 5 + 2nd tiers) for this season
    cs_rows = mconn.execute(
        """SELECT cs.*, c.name, c.country, c.logo_url
           FROM club_seasons cs JOIN clubs c ON cs.club_id = c.club_id
           WHERE cs.season = ?""",
        (season,),
    ).fetchall()

    loaded_club_ids = set()
    club_insert = []
    for r in cs_rows:
        cid = r["club_id"]
        loaded_club_ids.add(cid)
        tv = r["tv_revenue"]
        comm = int(tv * (0.55 + (r["reputation"] - 65) * 0.025))
        comm = max(2_000_000, comm)
        matchday = int(max(1_500_000, tv * 0.25))
        club_insert.append((
            cid, r["name"], r["country"], r["logo_url"], r["league_code"],
            r["reputation"], r["transfer_budget"], r["wage_budget_weekly"],
            r["balance"], tv, comm, matchday, r["transfer_budget"]
        ))

    # Also load all other global clubs referenced by players in this season so players from Eredivisie, Brasileirao, Portugal, etc. have real club names!
    other_clubs = mconn.execute(
        """SELECT DISTINCT c.club_id, c.name, c.country, c.logo_url, c.latest_comp
           FROM clubs c
           JOIN player_seasons ps ON ps.club_id = c.club_id
           WHERE ps.season = ?""",
        (season,),
    ).fetchall()
    for r in other_clubs:
        cid = r["club_id"]
        if cid in loaded_club_ids or cid == 0:
            continue
        loaded_club_ids.add(cid)
        club_insert.append((
            cid, r["name"], r["country"] or "Other", r["logo_url"] or "", "OTHER",
            62, 12_000_000, 120_000, 18_000_000, 8_000_000, 5_000_000, 3_000_000, 12_000_000
        ))

    # Add Free Agents pseudo-club (club_id = 0)
    club_insert.append((0, "自由球员", "World", "", "FREE", 50, 0, 0, 0, 0, 0, 0, 0))

    conn.executemany(
        """INSERT INTO clubs(
            club_id, name, country, logo_url, league_code, reputation,
            transfer_budget, wage_budget_weekly, balance, tv_revenue,
            commercial_revenue, matchday_revenue, hist_base_budget
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        club_insert,
    )

    # 2. Load ALL active real players for `season` (strictly youth_entry_season <= season <= retired_season!)
    p_rows = mconn.execute(
        """SELECT p.player_id, p.name, p.dob, p.birth_year, p.pos, p.height, p.foot,
                  p.nationality, p.image_url, p.injury_proneness, p.youth_entry_season, p.potential,
                  ps.club_id, ps.is_youth, ps.base_ovr, ps.pac, ps.sho, ps.pas, ps.dri, ps.def, ps.phy,
                  ps.market_value
           FROM players p
           JOIN player_seasons ps ON p.player_id = ps.player_id
           WHERE ps.season = ? AND p.youth_entry_season <= ?""",
        (season, season),
    ).fetchall()

    player_insert = []
    for r in p_rows:
        cid = r["club_id"] if r["club_id"] in loaded_club_ids else 0
        mv = max(50_000, int(r["market_value"] or 100_000))
        ovr = int(r["base_ovr"])
        wage = _calc_wage(mv, ovr)
        contract_len = random.randint(2, 5)
        player_insert.append((
            r["player_id"], r["name"], r["dob"], r["birth_year"], r["pos"],
            r["height"], r["foot"], r["nationality"], r["image_url"],
            r["injury_proneness"], r["youth_entry_season"], r["potential"],
            cid, r["is_youth"], ovr, 0.0, ovr,
            r["pac"], r["sho"], r["pas"], r["dri"], r["def"], r["phy"],
            mv, wage, season + contract_len
        ))

    conn.executemany(
        """INSERT INTO players(
            player_id, name, dob, birth_year, pos, height, foot, nationality, image_url,
            injury_proneness, youth_entry_season, potential, club_id, is_youth,
            base_ovr, dynamic_delta, ovr, pac, sho, pas, dri, def, phy,
            market_value, wage, contract_until
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        player_insert,
    )

    # 3. Load exact historical fixtures for ALL Big 5 leagues (+ generate 2nd tier if player starts in 2nd tier)
    fix_rows = mconn.execute(
        """SELECT season, league_code, matchday, match_date, home_club_id, away_club_id
           FROM fixtures_template WHERE season = ? ORDER BY match_date, matchday""",
        (season,),
    ).fetchall()
    fix_insert = [
        (r["season"], r["league_code"], f"第 {r['matchday']} 轮", r["matchday"], r["match_date"], r["home_club_id"], r["away_club_id"], 0)
        for r in fix_rows
    ]

    # Generate 2nd tier league fixtures so promotion/relegation is real every season!
    for sec_code in SECOND_TIER_MAP.values():
        sec_clubs = [r["club_id"] for r in conn.execute("SELECT club_id FROM clubs WHERE league_code = ?", (sec_code,)).fetchall()]
        if len(sec_clubs) >= 12:
            fix_insert.extend(_generate_berger(sec_clubs, season, sec_code))

    # 4. Generate UEFA Champions League (Top 16 clubs: top-3/4 from Big 5 by historical reputation/rank)
    ucl_clubs = []
    for lg, spots in [("GB1", 4), ("ES1", 4), ("IT1", 3), ("L1", 3), ("FR1", 2)]:
        top_c = mconn.execute(
            """SELECT club_id FROM club_seasons
               WHERE season = ? AND league_code = ?
               ORDER BY hist_rank ASC LIMIT ?""",
            (season, lg, spots),
        ).fetchall()
        ucl_clubs.extend([r["club_id"] for r in top_c])
    # Mark UCL participants
    for ucid in ucl_clubs:
        conn.execute("UPDATE clubs SET ucl_status = 'R16' WHERE club_id = ?", (ucid,))
    ucl_dates = [f"{season}-10-22", f"{season+1}-02-18", f"{season+1}-04-15", f"{season+1}-05-28"]
    fix_insert.extend(_generate_cup_knockout(ucl_clubs, season, "UCL", "欧冠", 10, ucl_dates))

    # 5. Generate Domestic Cup for player's country (16 clubs from player's league)
    player_lg = chosen_cs["league_code"]
    cup_pool = [r["club_id"] for r in conn.execute("SELECT club_id FROM clubs WHERE league_code = ? ORDER BY reputation DESC LIMIT 16", (player_lg,)).fetchall()]
    if club_id not in cup_pool and cup_pool:
        cup_pool[-1] = club_id
    cup_dates = [f"{season+1}-01-11", f"{season+1}-02-26", f"{season+1}-04-05", f"{season+1}-05-24"]
    fix_insert.extend(_generate_cup_knockout(cup_pool, season, "CUP", CUP_NAMES.get(player_lg, "国内杯赛"), 1, cup_dates))

    conn.executemany(
        """INSERT INTO fixtures(season, competition, round_label, round_num, match_date, home_club_id, away_club_id, is_knockout)
           VALUES (?,?,?,?,?,?,?,?)""",
        fix_insert,
    )

    # Record baseline finance snapshot for season
    conn.execute(
        """INSERT INTO finance_history(season, league_code, league_rank, ucl_result, transfer_budget, hist_base_budget, balance, tv_revenue, commercial_revenue, prize_money, reputation)
           SELECT ?, league_code, 0, ucl_status, transfer_budget, hist_base_budget, balance, tv_revenue, commercial_revenue, 0, reputation
           FROM clubs WHERE club_id = ?""",
        (season, club_id),
    )

    # Auto-pick initial starting XI for player's club
    _ensure_club_lineup(conn, club_id)

    # Welcome Inbox messages
    squad_cnt = conn.execute("SELECT COUNT(*) FROM players WHERE club_id = ? AND retired = 0 AND is_youth = 0", (club_id,)).fetchone()[0]
    youth_cnt = conn.execute("SELECT COUNT(*) FROM players WHERE club_id = ? AND retired = 0 AND is_youth = 1", (club_id,)).fetchone()[0]
    _add_inbox(
        conn, start_date, "board",
        f"欢迎执教 {chosen_cs['name']}（{season}/{str(season+1)[-2:]} 赛季）！",
        f"董事会正式任命 {manager_name} 为 {chosen_cs['name']} 主教练。\n"
        f"本赛季历史真实转会预算：{_fmt_eur(chosen_cs['transfer_budget'])}，周薪预算：{_fmt_eur(chosen_cs['wage_budget_weekly'])}/周。\n"
        f"一线队现有 {squad_cnt} 名注册球员，青训梯队 {youth_cnt} 名小将。\n"
        f"提示：球队未来资金将完全取决于你的战绩——夺得欧冠将带来巨额奖金与赞助翻倍，降级则会引发财政危机！"
    )
    _add_inbox(
        conn, start_date, "scout",
        f"球探报告：{season} 年转会市场已开启",
        f"全球数据库已同步至 {season} 年夏季窗口（共 {len(player_insert):,} 名真实活跃球员）。"
        f"尚未达到青训年龄的未来巨星（如后续年代的新星）将在其真实青训年份陆续涌现。"
    )

    conn.commit()
    conn.close()
    mconn.close()
    return {"save_id": save_id, "club_name": chosen_cs["name"], "season": season, "current_date": start_date}


def get_league_standings(conn: sqlite3.Connection, league_code: str, season: int) -> List[dict]:
    clubs = conn.execute(
        "SELECT club_id, name, logo_url, reputation FROM clubs WHERE league_code = ?",
        (league_code,),
    ).fetchall()
    table = {
        c["club_id"]: {
            "club_id": c["club_id"],
            "name": c["name"],
            "logo_url": c["logo_url"],
            "reputation": c["reputation"],
            "p": 0, "w": 0, "d": 0, "l": 0, "gf": 0, "ga": 0, "gd": 0, "pts": 0,
            "form": [],
        }
        for c in clubs
    }
    matches = conn.execute(
        """SELECT home_club_id, away_club_id, home_goals, away_goals
           FROM fixtures
           WHERE season = ? AND competition = ? AND played = 1
           ORDER BY match_date, match_id""",
        (season, league_code),
    ).fetchall()
    for m in matches:
        h, a = m["home_club_id"], m["away_club_id"]
        hg, ag = m["home_goals"], m["away_goals"]
        if h not in table or a not in table:
            continue
        th, ta = table[h], table[a]
        th["p"] += 1; ta["p"] += 1
        th["gf"] += hg; th["ga"] += ag
        ta["gf"] += ag; ta["ga"] += hg
        if hg > ag:
            th["w"] += 1; th["pts"] += 3; th["form"].append("W")
            ta["l"] += 1; ta["form"].append("L")
        elif hg < ag:
            ta["w"] += 1; ta["pts"] += 3; ta["form"].append("W")
            th["l"] += 1; th["form"].append("L")
        else:
            th["d"] += 1; th["pts"] += 1; th["form"].append("D")
            ta["d"] += 1; ta["pts"] += 1; ta["form"].append("D")

    rows = list(table.values())
    for r in rows:
        r["gd"] = r["gf"] - r["ga"]
        r["form"] = r["form"][-5:]
    rows.sort(key=lambda r: (r["pts"], r["gd"], r["gf"], r["reputation"]), reverse=True)
    for idx, r in enumerate(rows, 1):
        r["rank"] = idx
    return rows


def _advance_knockout_if_ready(conn: sqlite3.Connection, season: int, comp: str):
    """If all fixtures in current knockout round are played, generate next round (QF -> SF -> Final)."""
    max_r = conn.execute(
        "SELECT MAX(round_num) as mr FROM fixtures WHERE season = ? AND competition = ?",
        (season, comp),
    ).fetchone()["mr"]
    if not max_r or max_r >= 4:
        return
    unplayed = conn.execute(
        "SELECT COUNT(*) FROM fixtures WHERE season = ? AND competition = ? AND round_num = ? AND played = 0",
        (season, comp, max_r),
    ).fetchone()[0]
    if unplayed > 0:
        return

    # Collect winners
    prev_matches = conn.execute(
        "SELECT * FROM fixtures WHERE season = ? AND competition = ? AND round_num = ? ORDER BY match_id",
        (season, comp, max_r),
    ).fetchall()
    winners = []
    for m in prev_matches:
        winners.append(m["home_club_id"] if m["home_goals"] >= m["away_goals"] else m["away_club_id"])
    if len(winners) < 2:
        return

    next_r = max_r + 1
    stage_names = {2: "8强", 3: "半决赛", 4: "决赛"}
    ucl_status_map = {2: "QF", 3: "SF", 4: "FINAL"}
    ucl_dates = {2: f"{season+1}-02-18", 3: f"{season+1}-04-15", 4: f"{season+1}-05-28"}
    cup_dates = {2: f"{season+1}-02-26", 3: f"{season+1}-04-05", 4: f"{season+1}-05-24"}

    label_prefix = "欧冠" if comp == "UCL" else "国内杯赛"
    rdate = (ucl_dates if comp == "UCL" else cup_dates).get(next_r, f"{season+1}-05-25")
    cur_date = _get_meta(conn, "current_date", f"{season}-08-01")
    if rdate <= cur_date:
        rdate = (datetime.strptime(cur_date, "%Y-%m-%d") + timedelta(days=10)).strftime("%Y-%m-%d")

    if comp == "UCL":
        for wid in winners:
            conn.execute("UPDATE clubs SET ucl_status = ? WHERE club_id = ?", (ucl_status_map[next_r], wid))

    new_rows = []
    for i in range(0, len(winners) - 1, 2):
        new_rows.append((season, comp, f"{label_prefix} {stage_names[next_r]}", next_r, rdate, winners[i], winners[i + 1], 1))
    conn.executemany(
        """INSERT INTO fixtures(season, competition, round_label, round_num, match_date, home_club_id, away_club_id, is_knockout)
           VALUES (?,?,?,?,?,?,?,?)""",
        new_rows,
    )


def _record_final_trophy_if_done(conn: sqlite3.Connection, match_row: dict, hg: int, ag: int):
    comp = match_row["competition"]
    if match_row["round_num"] != 4:
        return
    winner = match_row["home_club_id"] if hg >= ag else match_row["away_club_id"]
    loser = match_row["away_club_id"] if hg >= ag else match_row["home_club_id"]
    w_name = conn.execute("SELECT name FROM clubs WHERE club_id = ?", (winner,)).fetchone()["name"]
    player_club_id = int(_get_meta(conn, "player_club_id", "0"))
    cur_date = match_row["match_date"]

    if comp == "UCL":
        conn.execute("UPDATE clubs SET ucl_status = 'WINNER', titles_ucl = titles_ucl + 1, season_prize_money = season_prize_money + 115000000 WHERE club_id = ?", (winner,))
        conn.execute("UPDATE clubs SET ucl_status = 'RUNNER_UP', season_prize_money = season_prize_money + 72000000 WHERE club_id = ?", (loser,))
        _add_inbox(
            conn, cur_date, "trophy",
            f"🏆 欧冠冠军诞生！{w_name} 捧起大耳朵杯！",
            f"{w_name} 在欧冠决赛中力克对手夺冠！冠军奖金 €115M 将计入俱乐部财政，并在下赛季大幅提升商业赞助与转会预算！"
            + (" 恭喜你率队创造欧陆传奇！" if winner == player_club_id else "")
        )
    elif comp == "CUP":
        conn.execute("UPDATE clubs SET titles_cup = titles_cup + 1, season_prize_money = season_prize_money + 12000000 WHERE club_id = ?", (winner,))
        _add_inbox(
            conn, cur_date, "trophy",
            f"🏆 国内杯赛夺冠！{w_name} 问鼎冠军！",
            f"{w_name} 赢得国内杯赛冠军，斩获 €12M 冠军奖金！"
        )


def _apply_weekly_training_and_growth(conn: sqlite3.Connection, current_date: str):
    """Run every Monday: apply training focus to player's squad, recover fitness, heal injuries, and gently evolve world."""
    player_club_id = int(_get_meta(conn, "player_club_id", "0"))
    season = int(_get_meta(conn, "current_season", "2010"))
    tp = conn.execute("SELECT * FROM training_plan WHERE id = 1").fetchone()
    focus_key = tp["team_focus"] if tp else "balanced"
    intensity = tp["intensity"] if tp else "normal"
    focus = TRAINING_FOCUSES.get(focus_key, TRAINING_FOCUSES["balanced"])

    int_mult = {"light": 0.65, "normal": 1.0, "high": 1.42}.get(intensity, 1.0)
    fat_mult = {"light": 0.5, "normal": 1.0, "high": 1.55}.get(intensity, 1.0)

    # 1. Heal injuries & recover fitness across ALL players
    conn.execute("UPDATE players SET injured_days = MAX(0, injured_days - 7) WHERE injured_days > 0")
    conn.execute("UPDATE players SET fitness = MIN(100.0, fitness + 14.0) WHERE club_id != ? AND retired = 0", (player_club_id,))

    # 2. Detailed training effect for PLAYER'S squad!
    squad = conn.execute(
        "SELECT * FROM players WHERE club_id = ? AND retired = 0",
        (player_club_id,),
    ).fetchall()

    for p in squad:
        age = season - p["birth_year"]
        # Fitness recovery depends on training intensity & focus
        fit_rec = 16.0 - 7.5 * focus["fatigue"] * fat_mult
        new_fit = max(55.0, min(100.0, p["fitness"] + fit_rec))
        new_inj = p["injured_days"]

        # High intensity training injury risk if fatigued
        if new_inj == 0 and intensity == "high" and p["fitness"] < 72:
            risk = 0.015 * (p["injury_proneness"] / 8.0)
            if random.random() < risk:
                new_inj = random.randint(10, 28)
                _add_inbox(
                    conn, current_date, "medical",
                    f"🏥 训练伤病：{p['name']} 肌肉拉伤",
                    f"由于高强度训练负荷过大，{p['name']} 在训练中拉伤，预计缺阵约 {new_inj} 天。建议在密集赛程期适当调低训练强度或切换恢复训练。"
                )

        # Dynamic growth rate: heavily depends on age, potential headroom, playing time, match ratings, morale, and training!
        headroom = max(0, p["potential"] - p["ovr"])
        avg_rat = (p["season_rating_sum"] / p["season_rating_cnt"]) if p["season_rating_cnt"] > 0 else 6.6
        ind_focus = p["individual_focus"] or ""

        weekly_delta = 0.0
        if new_inj == 0:
            # Base training gain
            age_factor = 1.45 if age <= 21 else (1.0 if age <= 26 else (0.45 if age <= 30 else -0.15))
            if focus_key == "youth" and age <= 21:
                age_factor *= 1.4
            perf_factor = (avg_rat - 6.5) * 0.14  # Good match performances directly boost growth!
            morale_factor = (p["morale"] - 70.0) / 180.0
            playtime_bonus = 0.05 if p["season_apps"] >= 5 else (-0.03 if age <= 23 and p["is_youth"] == 0 and season_month(current_date) >= 11 else 0.0)
            ind_bonus = 0.06 if ind_focus else 0.0

            raw_step = (0.045 * age_factor * focus["growth"] * int_mult) + perf_factor * 0.25 + morale_factor * 0.05 + playtime_bonus + ind_bonus
            # Cap upward progress softly near potential, but allow player decisions to BREAK historical peak by up to +6!
            if p["dynamic_delta"] >= 6.5 and raw_step > 0:
                raw_step *= 0.2
            elif headroom <= 0 and raw_step > 0:
                raw_step *= 0.35
            weekly_delta = max(-0.18, min(0.24, raw_step))
        else:
            # Injured players slightly regress
            weekly_delta = -0.05

        new_dyn = max(-8.0, min(9.0, p["dynamic_delta"] + weekly_delta))
        new_ovr = int(max(45, min(99, round(p["base_ovr"] + new_dyn))))

        # Attribute deltas from team focus + individual focus
        d_attrs = {a: p[f"d_{a}"] for a in ("pac", "sho", "pas", "dri", "def", "phy")}
        target_attrs = set(focus["attrs"])
        if ind_focus in d_attrs:
            target_attrs.add(ind_focus)
        for a in target_attrs:
            step_a = weekly_delta * (1.35 if a == ind_focus else 0.85)
            d_attrs[a] = max(-8.0, min(10.0, d_attrs[a] + step_a))

        conn.execute(
            """UPDATE players SET
                fitness = ?, injured_days = ?, dynamic_delta = ?, ovr = ?,
                d_pac = ?, d_sho = ?, d_pas = ?, d_dri = ?, d_def = ?, d_phy = ?,
                pac = MIN(99, MAX(25, pac + CAST(ROUND(? - d_pac) AS INTEGER))),
                sho = MIN(99, MAX(25, sho + CAST(ROUND(? - d_sho) AS INTEGER))),
                pas = MIN(99, MAX(25, pas + CAST(ROUND(? - d_pas) AS INTEGER))),
                dri = MIN(99, MAX(25, dri + CAST(ROUND(? - d_dri) AS INTEGER))),
                def = MIN(99, MAX(25, def + CAST(ROUND(? - d_def) AS INTEGER))),
                phy = MIN(99, MAX(25, phy + CAST(ROUND(? - d_phy) AS INTEGER)))
               WHERE player_id = ?""",
            (
                new_fit, new_inj, new_dyn, new_ovr,
                d_attrs["pac"], d_attrs["sho"], d_attrs["pas"], d_attrs["dri"], d_attrs["def"], d_attrs["phy"],
                d_attrs["pac"], d_attrs["sho"], d_attrs["pas"], d_attrs["dri"], d_attrs["def"], d_attrs["phy"],
                p["player_id"],
            ),
        )


def season_month(date_str: str) -> int:
    try:
        return int(date_str[5:7])
    except Exception:
        return 8


def _maybe_generate_ai_offer(conn: sqlite3.Connection, current_date: str):
    """During Summer (Jul-Aug) or Winter (Jan) transfer windows, AI clubs bid for listed or standout players."""
    m = season_month(current_date)
    if m not in (7, 8, 1):
        return
    if random.random() > 0.22:
        return
    player_club_id = int(_get_meta(conn, "player_club_id", "0"))
    pending_cnt = conn.execute("SELECT COUNT(*) FROM transfer_offers WHERE to_club_id = ? AND status = 'PENDING'", (player_club_id,)).fetchone()[0]
    if pending_cnt >= 3:
        return

    # Prefer transfer-listed players, otherwise standout players
    cands = conn.execute(
        """SELECT * FROM players
           WHERE club_id = ? AND retired = 0 AND is_youth = 0
           ORDER BY transfer_listed DESC, ovr DESC LIMIT 8""",
        (player_club_id,),
    ).fetchall()
    if not cands:
        return
    target = random.choice(cands[:4])
    # Pick a wealthy AI Big 5 buyer
    buyers = conn.execute(
        """SELECT club_id, name, transfer_budget FROM clubs
           WHERE club_id != ? AND league_code IN ('GB1','ES1','IT1','L1','FR1') AND transfer_budget >= ?
           ORDER BY RANDOM() LIMIT 1""",
        (player_club_id, int(target["market_value"] * 0.75)),
    ).fetchone()
    if not buyers:
        return
    fee = int(target["market_value"] * random.uniform(0.92, 1.28))
    fee = min(fee, int(buyers["transfer_budget"] * 0.9))
    if fee < 500_000:
        return
    conn.execute(
        """INSERT INTO transfer_offers(created_date, player_id, player_name, from_club_id, from_club_name, to_club_id, fee, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING')""",
        (current_date, target["player_id"], target["name"], buyers["club_id"], buyers["name"], player_club_id, fee),
    )
    _add_inbox(
        conn, current_date, "transfer",
        f"💰 转会报价：{buyers['name']} 报价求购 {target['name']}",
        f"{buyers['name']} 正式向我方提交了一份价值 {_fmt_eur(fee)} 的报价，希望签下 {target['name']}（当前身价 {_fmt_eur(target['market_value'])}）。请前往「转会市场」查看并决定接受或拒绝。"
    )


def _sim_ai_fixture(conn: sqlite3.Connection, m: dict, club_ovr_cache: Dict[int, float], att_cache: Optional[Dict[int, list]] = None):
    h, a = m["home_club_id"], m["away_club_id"]
    if h not in club_ovr_cache:
        club_ovr_cache[h] = _club_team_ovr(conn, h)
    if a not in club_ovr_cache:
        club_ovr_cache[a] = _club_team_ovr(conn, a)
    hg, ag = quick_simulate_match(club_ovr_cache[h], club_ovr_cache[a], bool(m["is_knockout"]))

    # Assign realistic goalscorers & update player season stats for Golden Boot race!
    scorers = []
    for side_cid, gcount, side_str in [(h, hg, "home"), (a, ag, "away")]:
        if gcount <= 0:
            continue
        if att_cache is not None and side_cid in att_cache:
            atts = att_cache[side_cid]
        else:
            atts = [dict(r) for r in conn.execute(
                """SELECT player_id, name, pos, ovr FROM players
                   WHERE club_id = ? AND retired = 0 AND is_youth = 0
                   ORDER BY CASE WHEN pos IN ('ST','LW','RW','AM') THEN 1 ELSE 2 END, ovr DESC LIMIT 6""",
                (side_cid,),
            ).fetchall()]
            if att_cache is not None:
                att_cache[side_cid] = atts
        if not atts:
            continue
        weights = [4.0 if p["pos"] == "ST" else (2.5 if p["pos"] in ("LW", "RW", "AM") else 1.0) for p in atts]
        for _ in range(gcount):
            sc = random.choices(atts, weights=weights, k=1)[0]
            scorers.append({"minute": random.randint(3, 89), "side": side_str, "club_id": side_cid, "player_id": sc["player_id"], "player_name": sc["name"]})
            conn.execute("UPDATE players SET season_goals = season_goals + 1 WHERE player_id = ?", (sc["player_id"],))
            if len(atts) > 1 and random.random() < 0.72:
                ass = random.choice([x for x in atts if x["player_id"] != sc["player_id"]])
                conn.execute("UPDATE players SET season_assists = season_assists + 1 WHERE player_id = ?", (ass["player_id"],))

    conn.execute(
        "UPDATE fixtures SET played = 1, home_goals = ?, away_goals = ?, scorers_json = ? WHERE match_id = ?",
        (hg, ag, json.dumps(scorers), m["match_id"]),
    )
    if m["competition"] in ("UCL", "CUP"):
        _record_final_trophy_if_done(conn, m, hg, ag)


def advance_until_next_match(save_id: str, max_days: int = 35) -> dict:
    """Advance calendar day-by-day, simulating AI matches & weekly training until player's next matchday or season end."""
    conn = get_save_conn(save_id)
    player_club_id = int(_get_meta(conn, "player_club_id", "0"))
    season = int(_get_meta(conn, "current_season", "2010"))
    cur_dt = datetime.strptime(_get_meta(conn, "current_date"), "%Y-%m-%d")

    club_ovr_cache: Dict[int, float] = {}
    days_passed = 0
    next_player_match = None

    for _ in range(max_days):
        ds = cur_dt.strftime("%Y-%m-%d")

        # Check if player has an unplayed match TODAY
        pm = conn.execute(
            """SELECT f.*, h.name as home_name, a.name as away_name
               FROM fixtures f
               JOIN clubs h ON f.home_club_id = h.club_id
               JOIN clubs a ON f.away_club_id = a.club_id
               WHERE f.season = ? AND f.played = 0 AND f.match_date <= ?
                 AND (f.home_club_id = ? OR f.away_club_id = ?)
               ORDER BY f.match_date ASC LIMIT 1""",
            (season, ds, player_club_id, player_club_id),
        ).fetchone()
        if pm:
            # Simulate all OTHER matches up to today first
            ai_ms = conn.execute(
                """SELECT * FROM fixtures
                   WHERE season = ? AND played = 0 AND match_date <= ?
                     AND home_club_id != ? AND away_club_id != ?""",
                (season, ds, player_club_id, player_club_id),
            ).fetchall()
            for m in ai_ms:
                _sim_ai_fixture(conn, dict(m), club_ovr_cache)
            _advance_knockout_if_ready(conn, season, "UCL")
            _advance_knockout_if_ready(conn, season, "CUP")
            next_player_match = dict(pm)
            break

        # Simulate all AI matches on today's date
        ai_ms = conn.execute(
            "SELECT * FROM fixtures WHERE season = ? AND played = 0 AND match_date <= ?",
            (season, ds),
        ).fetchall()
        for m in ai_ms:
            _sim_ai_fixture(conn, dict(m), club_ovr_cache)
        if ai_ms:
            _advance_knockout_if_ready(conn, season, "UCL")
            _advance_knockout_if_ready(conn, season, "CUP")

        # Weekly training on Mondays
        if cur_dt.weekday() == 0:
            _apply_weekly_training_and_growth(conn, ds)
            _maybe_generate_ai_offer(conn, ds)

        # Check if season is completely finished (all player matches done & date >= May 30)
        rem_all = conn.execute("SELECT COUNT(*) FROM fixtures WHERE season = ? AND played = 0", (season,)).fetchone()[0]
        if rem_all == 0 and cur_dt >= datetime(season + 1, 5, 29):
            _set_meta(conn, "season_finished", "1")
            _set_meta(conn, "current_date", ds)
            conn.commit()
            conn.close()
            return {"status": "season_finished", "current_date": ds, "days_passed": days_passed, "next_match": None}

        cur_dt += timedelta(days=1)
        days_passed += 1

    final_ds = cur_dt.strftime("%Y-%m-%d")
    _set_meta(conn, "current_date", final_ds)
    conn.commit()
    conn.close()
    return {
        "status": "matchday" if next_player_match else "advanced",
        "current_date": final_ds,
        "days_passed": days_passed,
        "next_match": next_player_match,
    }


def start_live_match(save_id: str, match_id: int) -> dict:
    key = (save_id, match_id)
    if key in ACTIVE_MATCHES:
        return ACTIVE_MATCHES[key].get_state()

    conn = get_save_conn(save_id)
    player_club_id = int(_get_meta(conn, "player_club_id", "0"))
    m = conn.execute(
        """SELECT f.*, h.name as home_name, a.name as away_name
           FROM fixtures f
           JOIN clubs h ON f.home_club_id = h.club_id
           JOIN clubs a ON f.away_club_id = a.club_id
           WHERE f.match_id = ?""",
        (match_id,),
    ).fetchone()
    if not m:
        conn.close()
        raise ValueError("Match not found")

    h_form, h_tac, h_st, h_bn = _ensure_club_lineup(conn, m["home_club_id"])
    a_form, a_tac, a_st, a_bn = _ensure_club_lineup(conn, m["away_club_id"])
    conn.commit()
    conn.close()

    home_state = build_team_match_state(m["home_club_id"], m["home_name"], h_form, h_tac, h_st, h_bn, is_away=False)
    away_state = build_team_match_state(m["away_club_id"], m["away_name"], a_form, a_tac, a_st, a_bn, is_away=True)
    player_side = "home" if m["home_club_id"] == player_club_id else "away"

    session = LiveMatchSession(
        match_id=match_id,
        save_id=save_id,
        competition=m["competition"],
        match_date=m["match_date"],
        home=home_state,
        away=away_state,
        player_side=player_side,
        is_knockout=bool(m["is_knockout"]),
    )
    ACTIVE_MATCHES[key] = session
    return session.get_state()


def commit_finished_match(save_id: str, match_id: int) -> dict:
    key = (save_id, match_id)
    session = ACTIVE_MATCHES.get(key)
    if not session:
        raise ValueError("No active match session")
    if not session.finished:
        while not session.finished:
            session.step_minute()
    if session.committed:
        return session.get_state()

    conn = get_save_conn(save_id)
    player_club_id = int(_get_meta(conn, "player_club_id", "0"))
    season = int(_get_meta(conn, "current_season", "2010"))

    m = dict(conn.execute("SELECT * FROM fixtures WHERE match_id = ?", (match_id,)).fetchone())
    conn.execute(
        "UPDATE fixtures SET played = 1, home_goals = ?, away_goals = ?, scorers_json = ? WHERE match_id = ?",
        (session.home.goals, session.away.goals, json.dumps(session.goal_scorers), match_id),
    )

    # Update player stats, stamina, morale, and match-driven dynamic rating delta!
    h_res = 1 if session.home.goals > session.away.goals else (-1 if session.home.goals < session.away.goals else 0)
    for team, res in [(session.home, h_res), (session.away, -h_res)]:
        morale_delta = 5.0 if res > 0 else (-5.0 if res < 0 else 1.0)
        for p in team.starters:
            # Match performance directly feeds into dynamic_delta for the player's managed club!
            perf_delta = 0.0
            if team.club_id == player_club_id:
                if p.rating >= 8.0:
                    perf_delta = 0.22
                elif p.rating >= 7.2:
                    perf_delta = 0.10
                elif p.rating <= 5.7:
                    perf_delta = -0.10
            conn.execute(
                """UPDATE players SET
                    fitness = ?,
                    morale = MIN(99.0, MAX(25.0, morale + ?)),
                    season_apps = season_apps + 1,
                    season_starts = season_starts + 1,
                    season_goals = season_goals + ?,
                    season_assists = season_assists + ?,
                    season_rating_sum = season_rating_sum + ?,
                    season_rating_cnt = season_rating_cnt + 1,
                    dynamic_delta = MIN(9.0, MAX(-8.0, dynamic_delta + ?)),
                    ovr = MIN(99, MAX(45, CAST(ROUND(base_ovr + MIN(9.0, MAX(-8.0, dynamic_delta + ?))) AS INTEGER)))
                   WHERE player_id = ?""",
                (max(35.0, p.stamina), morale_delta, p.goals, p.assists, p.rating, perf_delta, perf_delta, p.player_id),
            )

    # Matchday gate revenue for home club
    conn.execute("UPDATE clubs SET balance = balance + CAST(matchday_revenue / 19 AS INTEGER) WHERE club_id = ?", (session.home.club_id,))

    if m["competition"] in ("UCL", "CUP"):
        _record_final_trophy_if_done(conn, m, session.home.goals, session.away.goals)
        _advance_knockout_if_ready(conn, season, m["competition"])

    # Match report in inbox
    p_won = (session.player_side == "home" and h_res > 0) or (session.player_side == "away" and h_res < 0)
    p_draw = h_res == 0
    tag = "胜利" if p_won else ("平局" if p_draw else "失利")
    _add_inbox(
        conn, session.match_date, "match",
        f"赛果（{tag}）：{session.home.club_name} {session.home.goals} - {session.away.goals} {session.away.club_name}",
        f"赛事：{m['competition']} {m['round_label']} | 射门 {session.home.shots}:{session.away.shots} | "
        f"控球 {session.get_state()['home']['possession']}%:{session.get_state()['away']['possession']}% | "
        f"xG {session.home.xg:.2f}:{session.away.xg:.2f}"
    )

    # Advance current date by 1 day after match
    next_dt = (datetime.strptime(session.match_date, "%Y-%m-%d") + timedelta(days=1)).strftime("%Y-%m-%d")
    _set_meta(conn, "current_date", next_dt)

    # Check if season is completely done
    rem_player = conn.execute(
        "SELECT COUNT(*) FROM fixtures WHERE season = ? AND played = 0 AND (home_club_id = ? OR away_club_id = ?)",
        (season, player_club_id, player_club_id),
    ).fetchone()[0]
    if rem_player == 0:
        # Finish any remaining AI matches in season
        rem_ai = conn.execute("SELECT * FROM fixtures WHERE season = ? AND played = 0", (season,)).fetchall()
        ovr_c: Dict[int, float] = {}
        for rm in rem_ai:
            _sim_ai_fixture(conn, dict(rm), ovr_c)
        _advance_knockout_if_ready(conn, season, "UCL")
        _advance_knockout_if_ready(conn, season, "CUP")
        # Finish any newly spawned final rounds if player wasn't in them
        rem_ai2 = conn.execute(
            "SELECT * FROM fixtures WHERE season = ? AND played = 0 AND home_club_id != ? AND away_club_id != ?",
            (season, player_club_id, player_club_id),
        ).fetchall()
        for rm in rem_ai2:
            _sim_ai_fixture(conn, dict(rm), ovr_c)
        rem_final = conn.execute(
            "SELECT COUNT(*) FROM fixtures WHERE season = ? AND played = 0 AND (home_club_id = ? OR away_club_id = ?)",
            (season, player_club_id, player_club_id),
        ).fetchone()[0]
        if rem_final == 0:
            _set_meta(conn, "season_finished", "1")

    conn.commit()
    conn.close()
    session.committed = True
    state = session.get_state()
    ACTIVE_MATCHES.pop(key, None)
    return state


def process_season_rollover(save_id: str) -> dict:
    """End-of-season processing:
    1. Final standings, League Champions, Promotion & Relegation (bottom 3 down, top 3 up!)
    2. Dynamic Club Finances recalculation (UCL glory windfall vs Relegation crash!)
    3. Player progression: pull next season historical base_ovr from master.db + KEEP player's dynamic_delta!
    4. Retirements for veterans
    5. HISTORICAL YOUTH ACADEMY INTAKE: real players whose youth_entry_season == new_season emerge!
    6. Generate next season schedules (real OpenFootball if league composition matches, else Berger) + new UCL & Cup!
    """
    conn = get_save_conn(save_id)
    mconn = get_master_conn()
    player_club_id = int(_get_meta(conn, "player_club_id", "0"))
    old_season = int(_get_meta(conn, "current_season", "2010"))
    new_season = old_season + 1

    # Ensure all remaining matches of old_season are finished
    rem_ai = conn.execute("SELECT * FROM fixtures WHERE season = ? AND played = 0", (old_season,)).fetchall()
    ovr_c: Dict[int, float] = {}
    att_c: Dict[int, list] = {}
    for rm in rem_ai:
        _sim_ai_fixture(conn, dict(rm), ovr_c, att_c)
    for _ in range(3):
        _advance_knockout_if_ready(conn, old_season, "UCL")
        _advance_knockout_if_ready(conn, old_season, "CUP")
        rem2 = conn.execute("SELECT * FROM fixtures WHERE season = ? AND played = 0", (old_season,)).fetchall()
        for rm in rem2:
            _sim_ai_fixture(conn, dict(rm), ovr_c, att_c)

    # 1. Final Standings, Champions, Promotion/Relegation & Next Season UCL Qualifiers
    next_ucl_clubs = []
    league_ranks: Dict[int, Tuple[str, int, int]] = {}  # club_id -> (league_code, rank, total_teams)
    player_summary_lines = []

    for lg in BIG5_CODES:
        st = get_league_standings(conn, lg, old_season)
        sec = SECOND_TIER_MAP[lg]
        st2 = get_league_standings(conn, sec, old_season)
        n_teams = len(st)

        if st:
            champ = st[0]
            conn.execute("UPDATE clubs SET titles_league = titles_league + 1 WHERE club_id = ?", (champ["club_id"],))
            for r in st:
                league_ranks[r["club_id"]] = (lg, r["rank"], n_teams)
            # UCL qualifiers (Top 4 for GB1/ES1, Top 3 for IT1/L1, Top 2 for FR1 -> 16 teams)
            ucl_spots = 4 if lg in ("GB1", "ES1") else (3 if lg in ("IT1", "L1") else 2)
            next_ucl_clubs.extend([r["club_id"] for r in st[:ucl_spots]])

            # Relegation (Bottom 3 go down) & Promotion (Top 3 of 2nd tier go up!)
            relegated = [r["club_id"] for r in st[-3:]]
            promoted = [r["club_id"] for r in st2[:3]]
            for r in st2:
                league_ranks[r["club_id"]] = (sec, r["rank"], len(st2))

            if len(relegated) == 3 and len(promoted) == 3:
                for cid in relegated:
                    conn.execute("UPDATE clubs SET league_code = ? WHERE club_id = ?", (sec, cid))
                for cid in promoted:
                    conn.execute("UPDATE clubs SET league_code = ? WHERE club_id = ?", (lg, cid))
                if player_club_id in relegated:
                    player_summary_lines.append(f"⚠️ 惨遭降级！球队跌入 {sec}，转播收入与赞助合同暴跌！")
                elif player_club_id in promoted:
                    player_summary_lines.append(f"🎉 成功冲级！球队升入 {lg} 顶级联赛，财政收入大幅飙升！")

    # Ensure UCL Winner always qualifies for next UCL!
    ucl_winner_row = conn.execute("SELECT club_id FROM clubs WHERE ucl_status = 'WINNER' LIMIT 1").fetchone()
    if ucl_winner_row and ucl_winner_row["club_id"] not in next_ucl_clubs:
        next_ucl_clubs[-1] = ucl_winner_row["club_id"]

    # 2. Dynamic Club Finances Recalculation!
    all_tracked = conn.execute("SELECT * FROM clubs WHERE league_code != 'OTHER' AND league_code != 'FREE'").fetchall()
    # Fetch real historical base budgets for new_season from master.db
    hist_new = {
        r["club_id"]: dict(r)
        for r in mconn.execute("SELECT * FROM club_seasons WHERE season = ?", (min(2025, new_season),)).fetchall()
    }

    player_finance_report = {}
    for c in all_tracked:
        cid = c["club_id"]
        old_lg, old_rank, n_teams = league_ranks.get(cid, (c["league_code"], 10, 20))
        new_lg = c["league_code"]
        ucl_st = c["ucl_status"]
        old_rep = c["reputation"]

        # Reputation shift based on sporting results!
        rep_delta = 0
        if old_lg in BIG5_CODES:
            if old_rank == 1:
                rep_delta += 5
            elif old_rank <= 4:
                rep_delta += 2
            elif old_rank > n_teams - 3:
                rep_delta -= 12  # Relegation hit!
        else:
            if new_lg in BIG5_CODES:
                rep_delta += 9   # Promotion boost!
            else:
                rep_delta -= 1

        ucl_prize = 0
        if ucl_st == "WINNER":
            rep_delta += 14
            ucl_prize = 115_000_000
        elif ucl_st == "RUNNER_UP":
            rep_delta += 8
            ucl_prize = 72_000_000
        elif ucl_st == "SF":
            rep_delta += 5
            ucl_prize = 48_000_000
        elif ucl_st == "QF":
            rep_delta += 3
            ucl_prize = 32_000_000
        elif ucl_st == "R16":
            rep_delta += 1
            ucl_prize = 18_000_000

        new_rep = max(48, min(99, old_rep + rep_delta))

        # League finish prize money
        tier1 = new_lg in BIG5_CODES
        era_mult = min(1.08, 0.42 + max(0, new_season - 2010) * 0.042)
        league_prize = int((max(1, 21 - old_rank) * 2_600_000) * era_mult) if old_lg in BIG5_CODES else int(3_000_000 * era_mult)

        # TV & Commercial revenue strictly driven by CURRENT league tier & reputation (NOT blindly historical!)
        if tier1:
            base_tv = {"GB1": 130e6, "ES1": 90e6, "IT1": 78e6, "L1": 82e6, "FR1": 56e6}.get(new_lg, 70e6)
            new_tv = int(base_tv * era_mult * (1.26 - 0.022 * min(old_rank, 18)))
            # Commercial revenue surges exponentially when reputation jumps (e.g. Brentford winning UCL!)
            rep_surge = 1.0 + max(0, new_rep - 78) * 0.075
            new_comm = int(max(8_000_000, new_tv * 0.50 * rep_surge))
            if ucl_st == "WINNER":
                new_comm = int(new_comm * 1.65)
            elif ucl_st in ("RUNNER_UP", "SF"):
                new_comm = int(new_comm * 1.25)
        else:
            # RELEGATION CRASH! (e.g. Man Utd relegated -> TV drops ~65%, sponsors drop ~45%!)
            new_tv = int(18_000_000 * era_mult)
            new_comm = int(max(4_000_000, c["commercial_revenue"] * 0.52))

        # Historical anchor for new_season (if club didn't diverge)
        h_info = hist_new.get(cid)
        hist_base_bud = h_info["transfer_budget"] if h_info else c["hist_base_budget"]
        hist_rep = h_info["reputation"] if h_info else old_rep

        # Performance divergence multiplier relative to real history!
        # If Brentford won UCL -> rep is +16 above historical -> budget surges 2.5x-3.5x above historical!
        # If Man Utd got relegated -> tier1 is False & rep is -14 below historical -> budget collapses ~80%!
        if not tier1:
            perf_mult = 0.16 if hist_base_bud > 80_000_000 else 0.45
        else:
            rep_diff = new_rep - hist_rep
            perf_mult = max(0.55, min(3.4, 1.0 + rep_diff * 0.075))
            if ucl_st == "WINNER":
                perf_mult = max(perf_mult, 2.2)

        net_trading = c["season_transfer_income"] - c["season_transfer_spend"]
        total_prize = ucl_prize + league_prize + c["season_prize_money"]
        new_balance = int(max(5_000_000, c["balance"] + (new_tv + new_comm + total_prize) * 0.35 + net_trading * 0.3))

        # New transfer budget blends performance-adjusted historical base + UCL/league prize cash + net profit!
        new_budget = int(hist_base_bud * perf_mult + ucl_prize * 0.72 + league_prize * 0.45 + max(0, net_trading) * 0.65)
        if not tier1:
            new_budget = min(new_budget, int(35_000_000 * era_mult))
        new_budget = max(int(3_000_000 * era_mult), min(int(380_000_000), new_budget))
        new_wage_budget = int(max(80_000, c["wage_budget_weekly"] * (1.28 if ucl_st == "WINNER" else (0.58 if not tier1 else 1.04))))

        conn.execute(
            """UPDATE clubs SET
                reputation = ?, transfer_budget = ?, wage_budget_weekly = ?, balance = ?,
                tv_revenue = ?, commercial_revenue = ?, hist_base_budget = ?,
                season_transfer_spend = 0, season_transfer_income = 0, season_prize_money = 0,
                ucl_status = 'NONE'
               WHERE club_id = ?""",
            (new_rep, new_budget, new_wage_budget, new_balance, new_tv, new_comm, hist_base_bud, cid),
        )

        if cid == player_club_id:
            player_finance_report = {
                "old_rank": old_rank,
                "old_league": old_lg,
                "new_league": new_lg,
                "ucl_result": ucl_st,
                "old_budget": c["transfer_budget"],
                "new_budget": new_budget,
                "hist_base_budget": hist_base_bud,
                "new_rep": new_rep,
                "old_rep": old_rep,
                "prize_money": total_prize,
                "new_tv": new_tv,
                "new_comm": new_comm,
            }
            conn.execute(
                """INSERT OR REPLACE INTO finance_history(
                    season, league_code, league_rank, ucl_result, transfer_budget,
                    hist_base_budget, balance, tv_revenue, commercial_revenue, prize_money, reputation
                ) VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
                (new_season, new_lg, old_rank, ucl_st, new_budget, hist_base_bud, new_balance, new_tv, new_comm, total_prize, new_rep),
            )

    # 3. Evolve all existing players to new_season (real historical base_ovr curve + persistent dynamic_delta!)
    hist_p_snaps = {
        r["player_id"]: dict(r)
        for r in mconn.execute(
            "SELECT player_id, base_ovr, pac, sho, pas, dri, def, phy, market_value FROM player_seasons WHERE season = ?",
            (min(2025, new_season),),
        ).fetchall()
    }
    cur_players = conn.execute("SELECT * FROM players WHERE retired = 0").fetchall()
    retired_names = []
    retire_ids = []
    batch_updates = []
    for p in cur_players:
        pid = p["player_id"]
        age = new_season - p["birth_year"]
        # Natural retirement check
        if age >= 38 or (age >= 35 and random.random() < (age - 34) * 0.28):
            retire_ids.append((pid,))
            if p["club_id"] == player_club_id:
                retired_names.append(p["name"])
            continue

        hsnap = hist_p_snaps.get(pid)
        if hsnap and new_season <= 2025:
            new_base_ovr = hsnap["base_ovr"]
            bpac, bsho, bpas, bdri, bdef, bphy = hsnap["pac"], hsnap["sho"], hsnap["pas"], hsnap["dri"], hsnap["def"], hsnap["phy"]
            hist_mv = hsnap["market_value"]
        else:
            if age <= 23 and p["base_ovr"] < p["potential"]:
                step = random.randint(1, 3)
            elif age >= 32:
                step = -random.randint(1, 3)
            else:
                step = random.randint(-1, 1)
            new_base_ovr = max(48, min(94, p["base_ovr"] + step))
            bpac = max(30, min(99, p["pac"] + step))
            bsho = max(30, min(99, p["sho"] + step))
            bpas = max(30, min(99, p["pas"] + step))
            bdri = max(30, min(99, p["dri"] + step))
            bdef = max(30, min(99, p["def"] + step))
            bphy = max(30, min(99, p["phy"] + step))
            hist_mv = int(p["market_value"] * (1.12 if step > 0 else 0.88))

        dyn = p["dynamic_delta"]
        if p["club_id"] == player_club_id:
            avg_r = (p["season_rating_sum"] / p["season_rating_cnt"]) if p["season_rating_cnt"] > 0 else 6.5
            if p["season_apps"] >= 20 and avg_r >= 7.1:
                dyn = min(9.0, dyn + 1.0)
            elif age <= 22 and p["is_youth"] == 0 and p["season_apps"] < 5:
                dyn = max(-8.0, dyn - 1.5)

        new_ovr = int(max(45, min(99, round(new_base_ovr + dyn))))
        mv_adj = hist_mv * (1.16 ** (new_ovr - new_base_ovr))
        new_mv = int(max(50_000, min(260_000_000, mv_adj)))
        new_youth = 0 if (p["is_youth"] == 1 and age >= 20) else p["is_youth"]
        new_contract = max(new_season + 1, p["contract_until"])

        batch_updates.append((
            new_base_ovr, dyn, new_ovr,
            min(99, max(25, bpac + int(round(p["d_pac"])))),
            min(99, max(25, bsho + int(round(p["d_sho"])))),
            min(99, max(25, bpas + int(round(p["d_pas"])))),
            min(99, max(25, bdri + int(round(p["d_dri"])))),
            min(99, max(25, bdef + int(round(p["d_def"])))),
            min(99, max(25, bphy + int(round(p["d_phy"])))),
            new_mv, new_youth, new_contract, pid,
        ))

    if retire_ids:
        conn.executemany("UPDATE players SET retired = 1 WHERE player_id = ?", retire_ids)
    if batch_updates:
        conn.executemany(
            """UPDATE players SET
                base_ovr = ?, dynamic_delta = ?, ovr = ?,
                pac = ?, sho = ?, pas = ?, dri = ?, def = ?, phy = ?,
                market_value = ?, is_youth = ?, contract_until = ?,
                fitness = 96.0, injured_days = 0,
                season_apps = 0, season_starts = 0, season_goals = 0, season_assists = 0,
                season_rating_sum = 0.0, season_rating_cnt = 0
               WHERE player_id = ?""",
            batch_updates,
        )

    # 4. HISTORICAL YOUTH ACADEMY INTAKE (真实历史青训涌现！e.g. 2013 Mbappé, 2015 Haaland, 2022 Yamal!)
    existing_pids = {r[0] for r in conn.execute("SELECT player_id FROM players").fetchall()}
    existing_cids = {r[0] for r in conn.execute("SELECT club_id FROM clubs").fetchall()}
    new_youths = mconn.execute(
        """SELECT p.player_id, p.name, p.dob, p.birth_year, p.pos, p.height, p.foot,
                  p.nationality, p.image_url, p.injury_proneness, p.youth_entry_season, p.potential,
                  ps.club_id, ps.base_ovr, ps.pac, ps.sho, ps.pas, ps.dri, ps.def, ps.phy, ps.market_value
           FROM players p
           JOIN player_seasons ps ON p.player_id = ps.player_id
           WHERE p.youth_entry_season = ? AND ps.season = ?""",
        (new_season, new_season),
    ).fetchall()

    youth_insert = []
    notable_wonderkids = []
    my_new_youths = []
    for r in new_youths:
        if r["player_id"] in existing_pids:
            continue
        cid = r["club_id"] if r["club_id"] in existing_cids else 0
        mv = max(50_000, int(r["market_value"] or 100_000))
        wage = max(1000, _calc_wage(mv, r["base_ovr"]) // 3)
        youth_insert.append((
            r["player_id"], r["name"], r["dob"], r["birth_year"], r["pos"],
            r["height"], r["foot"], r["nationality"], r["image_url"],
            r["injury_proneness"], r["youth_entry_season"], r["potential"],
            cid, 1, r["base_ovr"], 0.0, r["base_ovr"],
            r["pac"], r["sho"], r["pas"], r["dri"], r["def"], r["phy"],
            mv, wage, new_season + 4
        ))
        if r["potential"] >= 86:
            cname = conn.execute("SELECT name FROM clubs WHERE club_id = ?", (cid,)).fetchone()
            notable_wonderkids.append((r["potential"], r["name"], r["pos"], cname["name"] if cname else "自由青训"))
        if cid == player_club_id:
            my_new_youths.append(f"{r['name']} ({r['pos']}, 潜力 {r['potential']})")

    if youth_insert:
        conn.executemany(
            """INSERT INTO players(
                player_id, name, dob, birth_year, pos, height, foot, nationality, image_url,
                injury_proneness, youth_entry_season, potential, club_id, is_youth,
                base_ovr, dynamic_delta, ovr, pac, sho, pas, dri, def, phy,
                market_value, wage, contract_until
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            youth_insert,
        )

    # 5. Generate new_season fixtures!
    fix_insert = []
    for lg in BIG5_CODES:
        cur_lg_clubs = [r["club_id"] for r in conn.execute("SELECT club_id FROM clubs WHERE league_code = ?", (lg,)).fetchall()]
        # Check if exact historical template matches our current league membership!
        tmpl = mconn.execute(
            "SELECT matchday, match_date, home_club_id, away_club_id FROM fixtures_template WHERE season = ? AND league_code = ?",
            (new_season, lg),
        ).fetchall()
        tmpl_clubs = {r["home_club_id"] for r in tmpl} | {r["away_club_id"] for r in tmpl}
        if tmpl and tmpl_clubs == set(cur_lg_clubs):
            for r in tmpl:
                fix_insert.append((new_season, lg, f"第 {r['matchday']} 轮", r["matchday"], r["match_date"], r["home_club_id"], r["away_club_id"], 0))
        else:
            fix_insert.extend(_generate_berger(cur_lg_clubs, new_season, lg))

    for sec in SECOND_TIER_MAP.values():
        sec_clubs = [r["club_id"] for r in conn.execute("SELECT club_id FROM clubs WHERE league_code = ?", (sec,)).fetchall()]
        if len(sec_clubs) >= 12:
            fix_insert.extend(_generate_berger(sec_clubs, new_season, sec))

    # New UCL with THIS save's actual qualifiers!
    next_ucl_clubs = list(dict.fromkeys(next_ucl_clubs))[:16]
    for ucid in next_ucl_clubs:
        conn.execute("UPDATE clubs SET ucl_status = 'R16' WHERE club_id = ?", (ucid,))
    ucl_dates = [f"{new_season}-10-22", f"{new_season+1}-02-18", f"{new_season+1}-04-15", f"{new_season+1}-05-28"]
    fix_insert.extend(_generate_cup_knockout(next_ucl_clubs, new_season, "UCL", "欧冠", 10, ucl_dates))

    # New Domestic Cup
    my_new_lg = conn.execute("SELECT league_code FROM clubs WHERE club_id = ?", (player_club_id,)).fetchone()["league_code"]
    cup_pool = [r["club_id"] for r in conn.execute("SELECT club_id FROM clubs WHERE league_code = ? ORDER BY reputation DESC LIMIT 16", (my_new_lg,)).fetchall()]
    if player_club_id not in cup_pool and cup_pool:
        cup_pool[-1] = player_club_id
    cup_dates = [f"{new_season+1}-01-11", f"{new_season+1}-02-26", f"{new_season+1}-04-05", f"{new_season+1}-05-24"]
    fix_insert.extend(_generate_cup_knockout(cup_pool, new_season, "CUP", CUP_NAMES.get(my_new_lg, "国内杯赛"), 1, cup_dates))

    conn.executemany(
        """INSERT INTO fixtures(season, competition, round_label, round_num, match_date, home_club_id, away_club_id, is_knockout)
           VALUES (?,?,?,?,?,?,?,?)""",
        fix_insert,
    )

    new_date = f"{new_season}-07-01"
    _set_meta(conn, "current_season", str(new_season))
    _set_meta(conn, "current_date", new_date)
    _set_meta(conn, "season_finished", "0")

    # Send rich Season Summary & Youth Intake news!
    pfr = player_finance_report
    diff_pct = ((pfr["new_budget"] - pfr["hist_base_budget"]) / max(1, pfr["hist_base_budget"])) * 100
    sign = "+" if diff_pct >= 0 else ""
    _add_inbox(
        conn, new_date, "board",
        f"📊 {new_season}/{str(new_season+1)[-2:]} 赛季董事会财政与目标通报",
        f"上赛季回顾：联赛第 {pfr['old_rank']} 名 | 欧冠战绩：{pfr['ucl_result']} | 赛季奖金：{_fmt_eur(pfr['prize_money'])}\n"
        f"本赛季转会预算：{_fmt_eur(pfr['new_budget'])}（相比该队真实历史同年预算 {_fmt_eur(pfr['hist_base_budget'])}：{sign}{diff_pct:.0f}%！）\n"
        f"俱乐部声望：{pfr['old_rep']} → {pfr['new_rep']} | 转播收入：{_fmt_eur(pfr['new_tv'])} | 商业赞助：{_fmt_eur(pfr['new_comm'])}\n"
        + ("\n".join(player_summary_lines) if player_summary_lines else "")
        + (f"\n退役球员：{', '.join(retired_names)}" if retired_names else "")
    )

    notable_wonderkids.sort(reverse=True)
    top_wk_str = "、".join([f"{n}（{pos}，{cn}）" for _, n, pos, cn in notable_wonderkids[:6]])
    _add_inbox(
        conn, new_date, "youth",
        f"🌱 {new_season} 届全球真实历史青训营开启（新增 {len(youth_insert)} 名新星）",
        (f"本俱乐部青训营新提拔：{', '.join(my_new_youths[:6])}\n" if my_new_youths else "本俱乐部青训营已完成年度评估。\n")
        + (f"全球最受瞩目的 {new_season} 届超级新星：{top_wk_str}！" if top_wk_str else "")
    )

    _ensure_club_lineup(conn, player_club_id)
    conn.commit()
    conn.close()
    mconn.close()
    return {
        "new_season": new_season,
        "current_date": new_date,
        "finance_report": player_finance_report,
        "new_youth_count": len(youth_insert),
        "notable_wonderkids": [{"potential": pot, "name": n, "pos": pos, "club": cn} for pot, n, pos, cn in notable_wonderkids[:8]],
    }

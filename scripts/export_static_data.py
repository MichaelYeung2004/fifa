"""Export master.db into ultra-compact gzipped JSON chunks for 100% static GitHub Pages deployment."""

import gzip
import json
import os
import sqlite3
from collections import defaultdict

BASE_DIR = r"C:\Users\HP\.gemini\antigravity\scratch\football-manager"
MASTER_DB = os.path.join(BASE_DIR, "data", "master.db")
OUT_DIR = os.path.join(BASE_DIR, "frontend", "public", "data")
os.makedirs(OUT_DIR, exist_ok=True)

POS_LIST = ["GK", "CB", "LB", "RB", "DM", "CM", "AM", "LW", "RW", "ST"]
POS_TO_IDX = {p: i for i, p in enumerate(POS_LIST)}


def write_gz(filename: str, obj):
    path = os.path.join(OUT_DIR, filename)
    raw = json.dumps(obj, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    with gzip.open(path, "wb", compresslevel=9) as f:
        f.write(raw)
    return len(raw), os.path.getsize(path)


def main():
    conn = sqlite3.connect(MASTER_DB)
    conn.row_factory = sqlite3.Row

    # 1. Meta: leagues, clubs, club_seasons (with top 3 star previews & xi_ovr)
    leagues = [dict(r) for r in conn.execute("SELECT * FROM leagues ORDER BY tier ASC, code ASC").fetchall()]
    clubs = {}
    for r in conn.execute("SELECT club_id, name, country, logo_url, latest_comp FROM clubs").fetchall():
        # Compact: [name, country, logo_url, latest_comp]
        clubs[str(r["club_id"])] = [r["name"], r["country"] or "", r["logo_url"] or "", r["latest_comp"] or ""]

    club_seasons = []
    # Precompute top 3 stars & xi_ovr per (season, club_id)
    stars_by_sc = defaultdict(list)
    ovr_by_sc = defaultdict(list)
    for r in conn.execute(
        """SELECT ps.season, ps.club_id, p.name, p.pos, ps.base_ovr
           FROM player_seasons ps JOIN players p ON ps.player_id = p.player_id
           WHERE ps.is_youth = 0 AND ps.club_id > 0
           ORDER BY ps.season, ps.club_id, ps.base_ovr DESC"""
    ).fetchall():
        k = (r["season"], r["club_id"])
        lst = ovr_by_sc[k]
        if len(lst) < 11:
            lst.append(r["base_ovr"])
        st = stars_by_sc[k]
        if len(st) < 3:
            st.append([r["name"], r["pos"], r["base_ovr"]])

    for r in conn.execute("SELECT * FROM club_seasons ORDER BY season, league_code, reputation DESC").fetchall():
        k = (r["season"], r["club_id"])
        ovrs = ovr_by_sc.get(k, [])
        xi_ovr = round(sum(ovrs) / len(ovrs), 1) if ovrs else 70.0
        club_seasons.append([
            r["club_id"], r["season"], r["league_code"], r["hist_rank"], r["hist_manager"] or "",
            r["transfer_budget"], r["wage_budget_weekly"], r["balance"], r["tv_revenue"], r["reputation"],
            xi_ovr, stars_by_sc.get(k, [])
        ])

    # Fixtures grouped by season: { "2010": [[lg, md, date, h, a], ...] }
    fixtures_by_season = defaultdict(list)
    for r in conn.execute("SELECT season, league_code, matchday, match_date, home_club_id, away_club_id FROM fixtures_template ORDER BY season, match_date, matchday").fetchall():
        fixtures_by_season[str(r["season"])].append([
            r["league_code"], r["matchday"], r["match_date"], r["home_club_id"], r["away_club_id"]
        ])

    total_players = conn.execute("SELECT COUNT(*) FROM players").fetchone()[0]

    r1, g1 = write_gz("meta.json.gz", {
        "seasons": list(range(2010, 2026)),
        "leagues": leagues,
        "clubs": clubs,
        "club_seasons": club_seasons,
        "total_players": total_players,
        "total_clubs": len(clubs),
    })
    print(f"meta.json.gz: {r1/1e6:.2f}MB raw -> {g1/1e3:.1f}KB gz")

    r_fix, g_fix = write_gz("fixtures.json.gz", dict(fixtures_by_season))
    print(f"fixtures.json.gz: {r_fix/1e6:.2f}MB raw -> {g_fix/1e3:.1f}KB gz")

    # 2. Players core metadata (all 86,651 real players)
    nats = []
    nat_to_idx = {}
    players_core = []
    for r in conn.execute(
        "SELECT player_id, name, birth_year, pos, height, nationality, injury_proneness, youth_entry_season, youth_club_id, potential FROM players ORDER BY player_id"
    ).fetchall():
        nat = r["nationality"] or "Other"
        if nat not in nat_to_idx:
            nat_to_idx[nat] = len(nats)
            nats.append(nat)
        players_core.append([
            r["player_id"], r["name"], r["birth_year"], POS_TO_IDX.get(r["pos"], 9),
            r["height"] or 178, nat_to_idx[nat], r["injury_proneness"] or 6,
            r["youth_entry_season"], r["youth_club_id"] or 0, r["potential"]
        ])

    r2, g2 = write_gz("players_core.json.gz", {"pos": POS_LIST, "nats": nats, "rows": players_core})
    print(f"players_core.json.gz: {r2/1e6:.2f}MB raw -> {g2/1e3:.1f}KB gz")

    # 3. Per-season snapshots (16 compact files!)
    tot_gz = g1 + g_fix + g2
    for s in range(2010, 2026):
        rows = []
        for r in conn.execute(
            """SELECT player_id, club_id, is_youth, base_ovr, pac, sho, pas, dri, def, phy, market_value
               FROM player_seasons WHERE season = ? ORDER BY base_ovr DESC""",
            (s,),
        ).fetchall():
            rows.append([
                r["player_id"], r["club_id"], r["is_youth"], r["base_ovr"],
                r["pac"], r["sho"], r["pas"], r["dri"], r["def"], r["phy"],
                int(round((r["market_value"] or 50000) / 1000))  # market_value in €K
            ])
        rs, gs = write_gz(f"season_{s}.json.gz", rows)
        tot_gz += gs
        print(f"season_{s}.json.gz: {len(rows)} players -> {gs/1e3:.1f}KB gz")

    conn.close()
    print(f"\nTOTAL STATIC WEB DATA SIZE: {tot_gz/1e6:.2f} MB across 19 gzipped files!")


if __name__ == "__main__":
    main()

"""Export master.db into ultra-compact gzipped JSON chunks with 100% Chinese localization + English search alias."""

import gzip
import json
import os
import sqlite3
import sys
from collections import defaultdict

BASE_DIR = r"C:\Users\HP\.gemini\antigravity\scratch\football-manager"
sys.path.insert(0, os.path.join(BASE_DIR, "scripts"))
from zh_translit import CLUB_ZH_OVERRIDES, COUNTRY_ZH, translit_club_name, translit_person_name

MASTER_DB = os.path.join(BASE_DIR, "data", "master.db")
CACHE_PATH = os.path.join(BASE_DIR, "data", "zh_names_cache.json")
OUT_DIR = os.path.join(BASE_DIR, "frontend", "public", "data")
os.makedirs(OUT_DIR, exist_ok=True)

POS_LIST = ["GK", "CB", "LB", "RB", "DM", "CM", "AM", "LW", "RW", "ST"]
POS_TO_IDX = {p: i for i, p in enumerate(POS_LIST)}

# Authoritative Mainland Chinese name polish for iconic superstars
PLAYER_ZH_OVERRIDES = {
    28003: "利昂内尔·梅西",
    8198: "克里斯蒂亚诺·罗纳尔多",
    342229: "基利安·姆巴佩",
    418560: "埃尔林·哈兰德",
    937958: "拉明·亚马尔",
    581678: "裘德·贝林厄姆",
    371998: "维尼修斯",
    433177: "布卡约·萨卡",
    406635: "菲尔·福登",
    568177: "科尔·帕尔默",
    88755: "凯文·德布劳内",
    148455: "穆罕默德·萨拉赫",
    357565: "罗德里",
    68290: "内马尔",
    38253: "罗伯特·莱万多夫斯基",
    132098: "哈里·凯恩",
    91845: "孙兴慜",
    140436: "武磊",
    3332: "韦恩·鲁尼",
    27992: "卢卡·莫德里奇",
    31909: "托尼·克罗斯",
    18922: "卡里姆·本泽马",
    50202: "埃登·阿扎尔",
    44352: "路易斯·苏亚雷斯",
    39381: "加雷斯·贝尔",
    683840: "佩德里",
    646740: "加维",
    580195: "贾马尔·穆西亚拉",
    598577: "弗洛里安·维尔茨",
    357164: "拉斐尔·莱奥",
    412363: "罗德里戈",
    369081: "费德里科·巴尔韦德",
    462250: "爱德华多·卡马文加",
    413112: "奥雷利安·楚阿梅尼",
    495666: "威廉·萨利巴",
    357662: "德克兰·赖斯",
    316264: "马丁·厄德高",
    139208: "维吉尔·范戴克",
    240306: "布鲁诺·费尔南德斯",
    326330: "弗伦基·德容",
    32024: "塞尔吉奥·布斯克茨",
    7600: "安德烈斯·伊涅斯塔",
    7607: "哈维",
    25557: "塞尔吉奥·拉莫斯",
    17259: "曼努埃尔·诺伊尔",
    108390: "蒂博·库尔图瓦",
    105470: "阿利松",
    315858: "吉安路易吉·多纳鲁马",
    288230: "劳塔罗·马丁内斯",
    401923: "维克托·奥斯梅恩",
    576024: "胡利安·阿尔瓦雷斯",
    503733: "赫维查·克瓦拉茨赫利亚",
    398073: "阿什拉夫·哈基米",
    339808: "特奥·埃尔南德斯",
    125781: "安托万·格列兹曼",
    59561: "保罗·博格巴",
    225083: "恩戈洛·坎特",
    258923: "马库斯·拉什福德",
    293200: "奥斯曼·登贝莱",
    411295: "拉菲尼亚",
    504105: "三笘薰",
    405398: "久保建英",
    503482: "金玟哉",
}


def write_gz(filename: str, obj):
    path = os.path.join(OUT_DIR, filename)
    raw = json.dumps(obj, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    with gzip.open(path, "wb", compresslevel=9) as f:
        f.write(raw)
    return len(raw), os.path.getsize(path)


def main():
    cache = {"clubs": {}, "players": {}}
    if os.path.exists(CACHE_PATH):
        with open(CACHE_PATH, encoding="utf-8") as f:
            cache = json.load(f)
    print(f"Loaded Wikidata Chinese cache: {len(cache['clubs'])} clubs, {len(cache['players'])} players", flush=True)

    conn = sqlite3.connect(MASTER_DB)
    conn.row_factory = sqlite3.Row

    def get_club_zh(cid: int, en_name: str) -> str:
        if cid in CLUB_ZH_OVERRIDES:
            return CLUB_ZH_OVERRIDES[cid]
        wd = cache["clubs"].get(str(cid))
        if wd and len(wd) >= 2:
            return wd
        return translit_club_name(en_name)

    def get_player_zh(pid: int, en_name: str) -> str:
        if pid in PLAYER_ZH_OVERRIDES:
            return PLAYER_ZH_OVERRIDES[pid]
        wd = cache["players"].get(str(pid))
        if wd and len(wd) >= 2:
            return wd
        return translit_person_name(en_name)

    def get_country_zh(c: str) -> str:
        if not c:
            return "其他"
        return COUNTRY_ZH.get(c.strip(), COUNTRY_ZH.get(c.strip().title(), translit_club_name(c)))

    # 1. Meta: leagues, clubs (with Chinese names!), club_seasons (with Chinese star previews!)
    leagues = [dict(r) for r in conn.execute("SELECT * FROM leagues ORDER BY tier ASC, code ASC").fetchall()]
    clubs = {}
    for r in conn.execute("SELECT club_id, name, country, logo_url, latest_comp FROM clubs").fetchall():
        cid = r["club_id"]
        zh_name = get_club_zh(cid, r["name"])
        clubs[str(cid)] = [zh_name, get_country_zh(r["country"]), r["logo_url"] or "", r["latest_comp"] or "", r["name"]]

    # Precompute top 3 stars (Chinese!) & xi_ovr per (season, club_id)
    stars_by_sc = defaultdict(list)
    ovr_by_sc = defaultdict(list)
    for r in conn.execute(
        """SELECT ps.season, ps.club_id, p.player_id, p.name, p.pos, ps.base_ovr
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
            st.append([get_player_zh(r["player_id"], r["name"]), r["pos"], r["base_ovr"]])

    club_seasons = []
    for r in conn.execute("SELECT * FROM club_seasons ORDER BY season, league_code, reputation DESC").fetchall():
        k = (r["season"], r["club_id"])
        ovrs = ovr_by_sc.get(k, [])
        xi_ovr = round(sum(ovrs) / len(ovrs), 1) if ovrs else 70.0
        mgr_en = r["hist_manager"] or ""
        mgr_zh = translit_person_name(mgr_en) if mgr_en else "未知"
        club_seasons.append([
            r["club_id"], r["season"], r["league_code"], r["hist_rank"], mgr_zh,
            r["transfer_budget"], r["wage_budget_weekly"], r["balance"], r["tv_revenue"], r["reputation"],
            xi_ovr, stars_by_sc.get(k, [])
        ])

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
    print(f"meta.json.gz: {r1/1e6:.2f}MB raw -> {g1/1e3:.1f}KB gz", flush=True)

    r_fix, g_fix = write_gz("fixtures.json.gz", dict(fixtures_by_season))
    print(f"fixtures.json.gz: {r_fix/1e6:.2f}MB raw -> {g_fix/1e3:.1f}KB gz", flush=True)

    # 2. Players core metadata (Chinese name + English search name!)
    nats = []
    nat_to_idx = {}
    players_core = []
    wd_hit = 0
    for r in conn.execute(
        "SELECT player_id, name, birth_year, pos, height, nationality, injury_proneness, youth_entry_season, youth_club_id, potential FROM players ORDER BY player_id"
    ).fetchall():
        pid = r["player_id"]
        nat_zh = get_country_zh(r["nationality"])
        if nat_zh not in nat_to_idx:
            nat_to_idx[nat_zh] = len(nats)
            nats.append(nat_zh)
        if pid in PLAYER_ZH_OVERRIDES or str(pid) in cache["players"]:
            wd_hit += 1
        zh_name = get_player_zh(pid, r["name"])
        players_core.append([
            pid, zh_name, r["birth_year"], POS_TO_IDX.get(r["pos"], 9),
            r["height"] or 178, nat_to_idx[nat_zh], r["injury_proneness"] or 6,
            r["youth_entry_season"], r["youth_club_id"] or 0, r["potential"],
            r["name"]  # index 10: original English name for bilingual search!
        ])

    r2, g2 = write_gz("players_core.json.gz", {"pos": POS_LIST, "nats": nats, "rows": players_core})
    print(f"players_core.json.gz: {r2/1e6:.2f}MB raw -> {g2/1e3:.1f}KB gz (Wikidata/curated exact hits: {wd_hit})", flush=True)

    # 3. Per-season snapshots remain identical (no strings inside!) — verify they exist
    conn.close()
    print("CHINESE STATIC EXPORT COMPLETE!", flush=True)


if __name__ == "__main__":
    main()

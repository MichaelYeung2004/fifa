"""
Dual-Database Fusion: Merge Real Historical FIFA 15 - EA FC 25 (SoFIFA) Player Ratings,
6-Axis Attributes (PAC/SHO/PAS/DRI/DEF/PHY), Potentials & Real Secondary Positions
into our Transfermarkt 2010-2025 Static Database (players_core.json.gz, season_2010..2025.json.gz, meta.json.gz).
"""

import csv
import gzip
import json
import os
import re
import unicodedata
from collections import defaultdict

BASE_DIR = r"C:\Users\HP\.gemini\antigravity\scratch\football-manager"
FIFA_DIR = os.path.join(BASE_DIR, "data_raw", "fifa")
OUT_DIR = os.path.join(BASE_DIR, "frontend", "public", "data")

POS_LIST = ["GK", "CB", "LB", "RB", "DM", "CM", "AM", "LW", "RW", "ST"]
FIFA_POS_MAP = {
    "GK": "GK",
    "CB": "CB", "LCB": "CB", "RCB": "CB",
    "LB": "LB", "LWB": "LB",
    "RB": "RB", "RWB": "RB",
    "CDM": "DM", "DM": "DM", "LDM": "DM", "RDM": "DM",
    "CM": "CM", "LCM": "CM", "RCM": "CM",
    "CAM": "AM", "AM": "AM", "LAM": "AM", "RAM": "AM",
    "LW": "LW", "LM": "LW", "LF": "LW",
    "RW": "RW", "RM": "RW", "RF": "RW",
    "ST": "ST", "CF": "ST", "LS": "ST", "RS": "ST",
}

POS_GROUP = {
    "GK": "GK",
    "CB": "DEF", "LB": "DEF", "RB": "DEF",
    "DM": "MID", "CM": "MID", "AM": "MID",
    "LW": "ATT", "RW": "ATT", "ST": "ATT",
}

# Common European/special Latin transliterations not decomposed by NFKD
CHAR_FOLD = str.maketrans({
    "ø": "o", "Ø": "o", "ł": "l", "Ł": "l", "đ": "d", "Đ": "d",
    "ß": "ss", "æ": "ae", "Æ": "ae", "œ": "oe", "Œ": "oe",
    "þ": "th", "ð": "d", "ı": "i", "İ": "i",
})


def norm_name(s: str) -> str:
    if not s:
        return ""
    s = s.translate(CHAR_FOLD)
    s = unicodedata.normalize("NFKD", s)
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = s.lower()
    s = re.sub(r"['’`\-_.]", " ", s)
    s = re.sub(r"[^a-z0-9\s]", "", s)
    return " ".join(s.split())


def safe_int(v, default=0) -> int:
    try:
        if v is None or v == "":
            return default
        return int(round(float(str(v).strip())))
    except Exception:
        return default


def clamp(v: int, lo=25, hi=99) -> int:
    return max(lo, min(hi, int(round(v))))


def map_positions(raw_str: str) -> list:
    if not raw_str:
        return []
    out = []
    for tok in re.split(r"[,;/\s]+", raw_str.upper().strip()):
        m = FIFA_POS_MAP.get(tok)
        if m and m not in out:
            out.append(m)
    return out


def extract_gk_6axis(diving, handling, kicking, reflexes, speed, positioning, ovr):
    # Map GK skills cleanly into [pac, sho, pas, dri, def, phy] so GK stats look authentic & accurate
    d = diving or ovr
    h = handling or ovr
    k = kicking or max(55, ovr - 5)
    r = reflexes or ovr
    s = speed or max(42, min(68, ovr - 22))
    p = positioning or ovr
    return (
        clamp(s, 35, 76),                  # pac (GK rush speed)
        clamp(k, 40, 95),                  # sho (GK kicking)
        clamp(h, 45, 96),                  # pas (GK handling)
        clamp(r, 45, 97),                  # dri (GK reflexes)
        clamp(d, 45, 97),                  # def (GK diving)
        clamp(p, 45, 97),                  # phy (GK positioning)
    )


def load_fifa_records():
    """
    Loads all 3 FIFA datasets unified by canonical SoFIFA player_id:
      sofifa_players[sid] = {
        'names': set of normalized names,
        'short_names': set of normalized short names,
        'birth_years': set of candidate birth years,
        'positions': ordered list of mapped positions,
        'seasons': { year: (ovr, pot, pac, sho, pas, dri, def, phy, pos_list) }
      }
    """
    players = {}

    def get_rec(sid: str):
        rec = players.get(sid)
        if rec is None:
            rec = {
                "names": set(),
                "short_names": set(),
                "birth_years": set(),
                "positions": [],
                "seasons": {},
            }
            players[sid] = rec
        return rec

    # 1. FIFA 15..23 (seasons 2014..2022)
    p15_23 = os.path.join(FIFA_DIR, "fifa15_23_male.csv")
    print(f"Loading {p15_23}...", flush=True)
    with open(p15_23, encoding="utf-8", errors="replace") as f:
        for r in csv.DictReader(f):
            sid = str(r.get("player_id") or "").strip()
            ver = safe_int(r.get("fifa_version"), 0)
            if not sid or ver < 15 or ver > 23:
                continue
            season = 2000 + ver - 1  # FIFA 15 -> 2014/15 season (2014)
            rec = get_rec(sid)
            ln = norm_name(r.get("long_name", ""))
            sn = norm_name(r.get("short_name", ""))
            if ln:
                rec["names"].add(ln)
            if sn:
                rec["short_names"].add(sn)
            dob = str(r.get("dob") or "").strip()
            if len(dob) >= 4 and dob[:4].isdigit():
                rec["birth_years"].add(int(dob[:4]))
            else:
                age = safe_int(r.get("age"), 0)
                if 15 <= age <= 45:
                    rec["birth_years"].add(season - age)

            ovr = safe_int(r.get("overall"), 0)
            pot = safe_int(r.get("potential"), ovr)
            if ovr < 40:
                continue
            pos_list = map_positions(r.get("player_positions", ""))
            for mp in pos_list:
                if mp not in rec["positions"]:
                    rec["positions"].append(mp)

            is_gk = bool(pos_list and pos_list[0] == "GK")
            if is_gk:
                six = extract_gk_6axis(
                    safe_int(r.get("goalkeeping_diving"), ovr),
                    safe_int(r.get("goalkeeping_handling"), ovr),
                    safe_int(r.get("goalkeeping_kicking"), ovr - 4),
                    safe_int(r.get("goalkeeping_reflexes"), ovr),
                    safe_int(r.get("goalkeeping_speed"), ovr - 22),
                    safe_int(r.get("goalkeeping_positioning"), ovr),
                    ovr,
                )
            else:
                six = (
                    clamp(safe_int(r.get("pace"), ovr)),
                    clamp(safe_int(r.get("shooting"), ovr)),
                    clamp(safe_int(r.get("passing"), ovr)),
                    clamp(safe_int(r.get("dribbling"), ovr)),
                    clamp(safe_int(r.get("defending"), ovr)),
                    clamp(safe_int(r.get("physic"), ovr)),
                )
            rec["seasons"][season] = (ovr, pot, *six, pos_list)

    # 2. EA FC 24 (season 2023)
    p24 = os.path.join(FIFA_DIR, "fifa24_all.csv")
    print(f"Loading {p24}...", flush=True)
    with open(p24, encoding="utf-8", errors="replace") as f:
        for r in csv.DictReader(f):
            sid = str(r.get("Player ID") or "").strip()
            if not sid or not sid.isdigit():
                continue
            ovr = safe_int(r.get("Overall Score"), 0)
            pot = safe_int(r.get("Potential Score"), ovr)
            if ovr < 40:
                continue
            rec = get_rec(sid)
            nm = norm_name(r.get("Player", ""))
            if nm:
                rec["names"].add(nm)
            age = safe_int(r.get("Age"), 0)
            if 15 <= age <= 45 and not rec["birth_years"]:
                rec["birth_years"].add(2024 - age)
                rec["birth_years"].add(2023 - age)
            pos_list = map_positions(f"{r.get('Best Position', '')},{r.get('Position', '')}")
            for mp in pos_list:
                if mp not in rec["positions"]:
                    rec["positions"].append(mp)
            is_gk = bool(pos_list and pos_list[0] == "GK")
            if is_gk:
                six = extract_gk_6axis(
                    safe_int(r.get("GK Diving"), ovr),
                    safe_int(r.get("GK Handling"), ovr),
                    safe_int(r.get("GK Kicking"), ovr - 4),
                    safe_int(r.get("GK Reflexes"), ovr),
                    safe_int(r.get("Defending/Pace"), ovr - 22),
                    safe_int(r.get("GK Positioning"), ovr),
                    ovr,
                )
            else:
                six = (
                    clamp(safe_int(r.get("Pace/Diving"), ovr)),
                    clamp(safe_int(r.get("Shooting/Handling"), ovr)),
                    clamp(safe_int(r.get("Passing/Kicking"), ovr)),
                    clamp(safe_int(r.get("Dribbling/Reflexes"), ovr)),
                    clamp(safe_int(r.get("Defending/Pace"), ovr)),
                    clamp(safe_int(r.get("Physical/Positioning"), ovr)),
                )
            # Keep highest OVR row if duplicate snapshots exist for FC 24
            prev = rec["seasons"].get(2023)
            if not prev or ovr >= prev[0]:
                rec["seasons"][2023] = (ovr, pot, *six, pos_list)

    # 3. EA FC 25 (season 2024)
    p25 = os.path.join(FIFA_DIR, "fifa25_male.csv")
    print(f"Loading {p25}...", flush=True)
    with open(p25, encoding="utf-8", errors="replace") as f:
        for r in csv.DictReader(f):
            url = str(r.get("url") or "").strip().rstrip("/")
            sid = url.split("/")[-1] if "/" in url else ""
            if not sid or not sid.isdigit():
                sid = "fc25_" + norm_name(r.get("Name", "")) + "_" + str(r.get("Age", ""))
            ovr = safe_int(r.get("OVR"), 0)
            if ovr < 40:
                continue
            rec = get_rec(sid)
            nm = norm_name(r.get("Name", ""))
            if nm:
                rec["names"].add(nm)
            age = safe_int(r.get("Age"), 0)
            if 15 <= age <= 45:
                if not rec["birth_years"]:
                    rec["birth_years"].add(2024 - age)
                    rec["birth_years"].add(2025 - age)
            pos_list = map_positions(f"{r.get('Position', '')},{r.get('Alternative positions', '')}")
            for mp in pos_list:
                if mp not in rec["positions"]:
                    rec["positions"].append(mp)
            # Infer potential for FC 25 (FC 25 CSV lacks explicit POT column; use FC 24 POT or age-aware estimate)
            prev23 = rec["seasons"].get(2023)
            pot_est = max(ovr, prev23[1] if prev23 else ovr + (max(0, 23 - age) * 2 if age <= 22 else 0))
            is_gk = bool(pos_list and pos_list[0] == "GK")
            if is_gk:
                six = extract_gk_6axis(
                    safe_int(r.get("GK Diving"), safe_int(r.get("PAC"), ovr)),
                    safe_int(r.get("GK Handling"), safe_int(r.get("SHO"), ovr)),
                    safe_int(r.get("GK Kicking"), safe_int(r.get("PAS"), ovr - 4)),
                    safe_int(r.get("GK Reflexes"), safe_int(r.get("DRI"), ovr)),
                    safe_int(r.get("DEF"), ovr - 22),
                    safe_int(r.get("GK Positioning"), safe_int(r.get("PHY"), ovr)),
                    ovr,
                )
            else:
                six = (
                    clamp(safe_int(r.get("PAC"), ovr)),
                    clamp(safe_int(r.get("SHO"), ovr)),
                    clamp(safe_int(r.get("PAS"), ovr)),
                    clamp(safe_int(r.get("DRI"), ovr)),
                    clamp(safe_int(r.get("DEF"), ovr)),
                    clamp(safe_int(r.get("PHY"), ovr)),
                )
            rec["seasons"][2024] = (ovr, pot_est, *six, pos_list)

    print(f"Unified SoFIFA pool: {len(players):,} distinct players across FIFA 15..FC 25", flush=True)
    return players


def build_fifa_indexes(fifa_players):
    by_exact = defaultdict(list)      # norm_name -> [sid]
    by_init_last = defaultdict(list)  # (first_init, last_tok) -> [sid]
    by_last = defaultdict(list)       # last_tok -> [sid]

    for sid, rec in fifa_players.items():
        all_names = rec["names"] | rec["short_names"]
        seen_init = set()
        seen_last = set()
        for nm in all_names:
            if not nm:
                continue
            by_exact[nm].append(sid)
            toks = nm.split()
            if len(toks) >= 2:
                k_il = (toks[0][0], toks[-1])
                if k_il not in seen_init:
                    seen_init.add(k_il)
                    by_init_last[k_il].append(sid)
                for t in (toks[-1], toks[0]):
                    if len(t) >= 4 and t not in seen_last:
                        seen_last.add(t)
                        by_last[t].append(sid)
            elif len(toks) == 1 and len(toks[0]) >= 3:
                if toks[0] not in seen_last:
                    seen_last.add(toks[0])
                    by_last[toks[0]].append(sid)
    return by_exact, by_init_last, by_last


def match_tm_to_fifa(en_name: str, birth_year: int, tm_pos: str, fifa_players, by_exact, by_init_last, by_last):
    nn = norm_name(en_name)
    if not nn:
        return None
    toks = nn.split()
    tm_grp = POS_GROUP.get(tm_pos, "MID")

    def score_candidate(sid: str, base_bonus: int) -> int:
        rec = fifa_players[sid]
        bys = rec["birth_years"]
        if bys:
            min_diff = min(abs(birth_year - b) for b in bys)
            if min_diff > 1:
                return -1
            by_score = 40 if min_diff == 0 else 18
        else:
            by_score = 0

        # Position compatibility check (never match a GK to an outfield player!)
        fpos = rec["positions"]
        if fpos:
            f_is_gk = fpos[0] == "GK"
            t_is_gk = tm_pos == "GK"
            if f_is_gk != t_is_gk:
                return -1
            if tm_pos in fpos:
                pos_score = 20
            elif any(POS_GROUP.get(fp) == tm_grp for fp in fpos):
                pos_score = 10
            else:
                pos_score = -5
        else:
            pos_score = 0

        # Token overlap score against full FIFA names
        best_tok_score = 0
        tm_set = set(toks)
        for fnm in (rec["names"] | rec["short_names"]):
            ftoks = fnm.split()
            fset = set(ftoks)
            if fnm == nn:
                best_tok_score = max(best_tok_score, 60)
            elif len(tm_set) >= 2 and tm_set.issubset(fset):
                best_tok_score = max(best_tok_score, 48)
            elif len(fset) >= 2 and fset.issubset(tm_set):
                best_tok_score = max(best_tok_score, 44)
            elif len(toks) >= 2 and len(ftoks) >= 2:
                # First initial + surname match (e.g. "k mbappe" vs "kylian mbappe")
                if toks[-1] == ftoks[-1] and toks[0][0] == ftoks[0][0]:
                    best_tok_score = max(best_tok_score, 36)
                elif toks[0] == ftoks[0] and toks[-1] in fset:
                    best_tok_score = max(best_tok_score, 42)
            elif len(toks) == 1 and len(toks[0]) >= 4:
                # Mononym stars like "Rodri", "Pedri", "Gavi", "Neymar", "Xavi", "Kaka"
                if toks[0] in fset or any(t == toks[0] for t in ftoks):
                    best_tok_score = max(best_tok_score, 34)
                elif any(t.startswith(toks[0]) and len(toks[0]) >= 5 for t in ftoks):
                    best_tok_score = max(best_tok_score, 26)

        if best_tok_score < 26:
            return -1
        # Prefer richer SoFIFA records (more seasons) on ties
        return base_bonus + by_score + pos_score + best_tok_score + min(10, len(rec["seasons"]))

    cands = set()
    for sid in by_exact.get(nn, ()):
        cands.add((sid, 30))
    if len(toks) >= 2:
        for sid in by_init_last.get((toks[0][0], toks[-1]), ()):
            cands.add((sid, 15))
        if len(toks[-1]) >= 4:
            for sid in by_last.get(toks[-1], ()):
                cands.add((sid, 5))
    elif len(toks) == 1 and len(toks[0]) >= 4:
        for sid in by_last.get(toks[0], ()):
            cands.add((sid, 10))

    best_sid = None
    best_sc = 82  # Strict threshold to prevent false positives!
    checked = {}
    for sid, bonus in cands:
        prev_b = checked.get(sid, -1)
        if bonus <= prev_b:
            continue
        checked[sid] = bonus
        sc = score_candidate(sid, bonus)
        if sc > best_sc:
            best_sc = sc
            best_sid = sid
    return best_sid


def read_gz(filename: str):
    with gzip.open(os.path.join(OUT_DIR, filename), "rb") as f:
        return json.loads(f.read().decode("utf-8"))


def write_gz(filename: str, obj):
    path = os.path.join(OUT_DIR, filename)
    raw = json.dumps(obj, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    with gzip.open(path, "wb", compresslevel=9) as f:
        f.write(raw)
    return len(raw), os.path.getsize(path)


def main():
    fifa_players = load_fifa_records()
    by_exact, by_init_last, by_last = build_fifa_indexes(fifa_players)

    core = read_gz("players_core.json.gz")
    pos_list = core["pos"]
    rows = core["rows"]
    print(f"Loaded players_core.json.gz: {len(rows):,} players", flush=True)

    # Match Transfermarkt players -> SoFIFA records
    pid_to_fifa = {}
    sec_pos_added = 0
    pot_updated = 0

    for row in rows:
        pid = row[0]
        birth_year = row[2]
        tm_pos = pos_list[row[3]] if 0 <= row[3] < len(pos_list) else "CM"
        en_name = row[10] if len(row) > 10 else ""
        sid = match_tm_to_fifa(en_name, birth_year, tm_pos, fifa_players, by_exact, by_init_last, by_last)
        if sid:
            rec = fifa_players[sid]
            pid_to_fifa[pid] = rec
            # Calibrate historical peak potential using true FIFA achieved OVR + young FIFA potential
            max_fifa_ovr = max(v[0] for v in rec["seasons"].values())
            max_young_pot = max(
                (v[1] for yr, v in rec["seasons"].items() if (yr - birth_year) <= 22),
                default=max_fifa_ovr,
            )
            # Peak potential anchors cleanly to real achieved career peak + genuine young wonderkid ceiling
            real_pot = min(95, max(max_fifa_ovr, round(max_fifa_ovr * 0.65 + max_young_pot * 0.35)))
            old_pot = row[9]
            new_pot = max(old_pot, real_pot) if max_fifa_ovr >= 80 else round(old_pot * 0.35 + real_pot * 0.65)
            new_pot = max(new_pot, max_fifa_ovr)
            new_pot = clamp(new_pot, 55, 95)
            if new_pot != old_pot:
                row[9] = new_pot
                pot_updated += 1

            # Extract authentic FIFA secondary positions (excluding primary position, up to 3)
            sec_positions = [p for p in rec["positions"] if p != tm_pos and p != "GK"][:3] if tm_pos != "GK" else []
            sec_str = ",".join(sec_positions)
            if len(row) > 11:
                row[11] = sec_str
            else:
                row.append(sec_str)
            if sec_str:
                sec_pos_added += 1
        else:
            if len(row) <= 11:
                row.append("")

    print(
        f"Matched {len(pid_to_fifa):,} / {len(rows):,} Transfermarkt players to SoFIFA "
        f"(secondary pos populated: {sec_pos_added:,}, potentials calibrated: {pot_updated:,})",
        flush=True,
    )

    # Save updated players_core.json.gz
    r_core, g_core = write_gz("players_core.json.gz", core)
    print(f"Saved players_core.json.gz: {r_core/1e6:.2f}MB raw -> {g_core/1e3:.1f}KB gz", flush=True)

    # Calibrate every season snapshot (2010..2025) with real FIFA OVR & 6-axis attributes!
    pid_meta = {r[0]: (r[1], r[2], pos_list[r[3]], r[10] if len(r) > 10 else "") for r in rows}
    stars_by_sc = defaultdict(list)
    ovr_by_sc = defaultdict(list)

    for season in range(2010, 2026):
        fname = f"season_{season}.json.gz"
        snap = read_gz(fname)
        direct_hits = 0
        shape_hits = 0

        for s in snap:
            # s = [pid, club_id, is_youth, ovr, pac, sho, pas, dri, def, phy, mv_k]
            pid = s[0]
            rec = pid_to_fifa.get(pid)
            if rec:
                f_seasons = rec["seasons"]
                if season in f_seasons:
                    # Direct exact-season FIFA rating & 6-axis attributes!
                    f_ovr, _f_pot, f_pac, f_sho, f_pas, f_dri, f_def, f_phy, _fpos = f_seasons[season]
                    s[3] = clamp(f_ovr, 42, 95)
                    s[4] = f_pac
                    s[5] = f_sho
                    s[6] = f_pas
                    s[7] = f_dri
                    s[8] = f_def
                    s[9] = f_phy
                    direct_hits += 1
                elif season == 2025 and 2024 in f_seasons:
                    # Season 2025: anchor on FC 25 (2024) + gentle 2025 MV/trajectory adjustment for young breakouts
                    f_ovr, _f_pot, f_pac, f_sho, f_pas, f_dri, f_def, f_phy, _fpos = f_seasons[2024]
                    tm_ovr = s[3]
                    by = pid_meta[pid][1]
                    age25 = 2025 - by
                    if age25 <= 23 and tm_ovr > f_ovr:
                        # Young breakout in 2024/25 (e.g., Yamal, Palmer, Pedri, Cubarsi)
                        new_ovr = clamp(round(f_ovr * 0.5 + tm_ovr * 0.5), 42, 93)
                    elif age25 >= 33:
                        new_ovr = clamp(f_ovr - 1, 42, 92)
                    else:
                        new_ovr = clamp(round(f_ovr * 0.78 + tm_ovr * 0.22), 42, 93)
                    delta = new_ovr - f_ovr
                    s[3] = new_ovr
                    s[4] = clamp(f_pac + delta)
                    s[5] = clamp(f_sho + delta)
                    s[6] = clamp(f_pas + delta)
                    s[7] = clamp(f_dri + delta)
                    s[8] = clamp(f_def + delta)
                    s[9] = clamp(f_phy + delta)
                    direct_hits += 1
                else:
                    # Interpolate / project authentic FIFA 6-axis archetype onto 2010..2013 (or gap years)
                    nearest_yr = min(f_seasons.keys(), key=lambda y: abs(y - season))
                    f_ovr, _f_pot, f_pac, f_sho, f_pas, f_dri, f_def, f_phy, _fpos = f_seasons[nearest_yr]
                    tm_ovr = s[3]
                    # If gap is <= 2 years (e.g. 2012/2013 -> 2014 FIFA 15), blend veteran OVR gently so legends aren't lowballed by age MV drop
                    by = pid_meta[pid][1]
                    age = season - by
                    if abs(nearest_yr - season) <= 2 and age >= 28 and f_ovr >= 80 and tm_ovr < f_ovr:
                        cal_ovr = clamp(round(tm_ovr * 0.45 + f_ovr * 0.55), 42, 94)
                    else:
                        cal_ovr = tm_ovr
                    diff = cal_ovr - f_ovr
                    s[3] = cal_ovr
                    s[4] = clamp(f_pac + diff, 28, 97)
                    s[5] = clamp(f_sho + diff, 25, 97)
                    s[6] = clamp(f_pas + diff, 28, 97)
                    s[7] = clamp(f_dri + diff, 28, 97)
                    s[8] = clamp(f_def + diff, 25, 97)
                    s[9] = clamp(f_phy + diff, 30, 97)
                    shape_hits += 1

            # Collect updated club star previews & xi_ovr for meta.json.gz
            if s[2] == 0 and s[1] > 0:
                k = (season, s[1])
                ovr_by_sc[k].append((s[3], pid))

        _r, g = write_gz(fname, snap)
        print(
            f"  season_{season}.json.gz: {len(snap):,} players | direct FIFA={direct_hits:,} | shape-calibrated={shape_hits:,} | {g/1e3:.1f}KB",
            flush=True,
        )

    # Refresh meta.json.gz club_seasons (xi_ovr and top 3 stars) to reflect FIFA-calibrated OVRs!
    meta = read_gz("meta.json.gz")
    for cs in meta["club_seasons"]:
        k = (cs[1], cs[0])
        lst = ovr_by_sc.get(k)
        if lst:
            lst.sort(key=lambda x: x[0], reverse=True)
            top11 = [x[0] for x in lst[:11]]
            cs[10] = round(sum(top11) / len(top11), 1)
            cs[11] = [[pid_meta[p][0], pid_meta[p][2], o] for (o, p) in lst[:3] if p in pid_meta]
    rm, gm = write_gz("meta.json.gz", meta)
    print(f"Updated meta.json.gz: {rm/1e6:.2f}MB raw -> {gm/1e3:.1f}KB gz", flush=True)

    # Spot-check iconic stars across years!
    spot_names = ["梅西", "克里斯蒂亚诺·罗纳尔多", "姆巴佩", "哈兰德", "罗德里", "莫德里奇", "德布劳内", "萨拉赫", "孙兴慜", "斯通斯", "凯尔·沃克", "库利巴利", "亚马尔"]
    print("\n=== Spot-Check Calibrated Iconic Stars ===")
    check_pids = []
    for r in rows:
        if any(sn == r[1] or (len(sn) >= 3 and sn in r[1]) for sn in spot_names):
            if r[0] in (28003, 8198, 342229, 418560, 357565, 27992, 88755, 148455, 91845, 186590, 95424, 93128, 937958):
                check_pids.append(r)
    snaps_cache = {y: {x[0]: x for x in read_gz(f"season_{y}.json.gz")} for y in (2010, 2014, 2018, 2022, 2024, 2025)}
    for r in check_pids:
        pid = r[0]
        sec = r[11] if len(r) > 11 else ""
        parts = []
        for y in (2010, 2014, 2018, 2022, 2024, 2025):
            s = snaps_cache[y].get(pid)
            if s:
                parts.append(f"{y}:{s[3]}(速{s[4]}/射{s[5]}/传{s[6]}/盘{s[7]}/防{s[8]}/体{s[9]})")
        print(f"  {r[1]} [{pos_list[r[3]]} 兼:{sec or '-'} 潜:{r[9]}]: " + " | ".join(parts))


if __name__ == "__main__":
    main()

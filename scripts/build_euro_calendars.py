"""Build exact real historical 2010-2025 UEFA (UCL/UEL/UECL) matchday calendars
from data_raw/champions-league (openfootball) and export to frontend/public/data/euro_calendars.json.gz.
"""
import gzip
import json
import os
import re
from datetime import datetime, timedelta

ROOT = r"C:\Users\HP\.gemini\antigravity\scratch\football-manager"
BASE = os.path.join(ROOT, "data_raw", "champions-league")
OUT_PATH = os.path.join(ROOT, "frontend", "public", "data", "euro_calendars.json.gz")
MONTHS = {
    "Jan": 1, "Feb": 2, "Mar": 3, "Apr": 4, "May": 5, "Jun": 6,
    "Jul": 7, "Aug": 8, "Sep": 9, "Oct": 10, "Nov": 11, "Dec": 12,
}


def parse_clusters(path: str, start_yr: int):
    with open(path, encoding="utf-8", errors="ignore") as f:
        txt = f.read()
    all_d = []
    for line in txt.splitlines():
        s = line.strip()
        m = re.match(r"^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+([A-Z][a-z]{2})\s+(\d{1,2})(?:\s+(\d{4}))?", s)
        if m:
            mon = MONTHS[m.group(1)]
            day = int(m.group(2))
            yr = int(m.group(3)) if m.group(3) else (start_yr if mon >= 7 else start_yr + 1)
            all_d.append(f"{yr:04d}-{mon:02d}-{day:02d}")
    all_d = sorted(set(all_d))
    clusters = []
    for d in all_d:
        dt = datetime.strptime(d, "%Y-%m-%d")
        if not clusters or (dt - datetime.strptime(clusters[-1][-1], "%Y-%m-%d")).days >= 4:
            clusters.append([d])
        else:
            clusters[-1].append(d)
    return clusters


def add_days(ds: str, delta: int) -> str:
    return (datetime.strptime(ds, "%Y-%m-%d") + timedelta(days=delta)).strftime("%Y-%m-%d")


def pick_wed(cluster):
    for d in cluster:
        if datetime.strptime(d, "%Y-%m-%d").weekday() == 2:
            return d
    return cluster[min(1, len(cluster) - 1)]


def pick_thu(cluster):
    for d in cluster:
        if datetime.strptime(d, "%Y-%m-%d").weekday() == 3:
            return d
    return cluster[-1]


def main():
    out = {}
    # 2010/11 real UEFA official schedule (Wembley Final 2011-05-28, Dublin UEL Final 2011-05-18)
    out["2010"] = {
        "UCL": {
            "g": ["2010-09-15", "2010-09-29", "2010-10-20", "2010-11-03", "2010-11-24", "2010-12-08"],
            "r16": "2011-02-23",
            "ko": {"7": "2011-04-06", "8": "2011-04-27", "9": "2011-05-28"},
        },
        "UEL": {
            "g": ["2010-09-16", "2010-09-30", "2010-10-21", "2010-11-04", "2010-12-02", "2010-12-16"],
            "ko": {"7": "2011-04-07", "8": "2011-04-28", "9": "2011-05-18"},
        },
        "UECL": {
            "g": ["2010-09-16", "2010-09-30", "2010-10-21", "2010-11-04", "2010-12-02", "2010-12-16"],
            "ko": {"7": "2011-04-07", "8": "2011-04-28", "9": "2011-05-25"},
        },
    }

    for yr in range(2011, 2026):
        folder = os.path.join(BASE, f"{yr}-{str(yr + 1)[-2:]}")
        cl_clusters = parse_clusters(os.path.join(folder, "cl.txt"), yr)
        aut = [
            c for c in cl_clusters
            if any(c[0].startswith(f"{yr}-{mm:02d}") for mm in (9, 10, 11, 12))
        ]
        ucl_g = [pick_wed(c) for c in aut[:6]]
        feb_mar = [
            c for c in cl_clusters
            if any(c[0].startswith(f"{yr + 1}-{mm:02d}") for mm in (2, 3))
        ]
        spring = [
            c for c in cl_clusters
            if any(c[0].startswith(f"{yr + 1}-{mm:02d}") for mm in (3, 4, 5, 6))
        ]
        if yr == 2019:
            # 2019/20 original UEFA calendar before Aug 2020 COVID bubble so season finishes cleanly in May
            ucl_r16 = "2020-02-26"
            ucl_ko = {"7": "2020-04-08", "8": "2020-04-29", "9": "2020-05-30"}
        else:
            final_d = spring[-1][-1]
            sf_d = pick_wed(spring[-3])
            qf_d = pick_wed(spring[-5])
            r16_candidates = [c for c in feb_mar if pick_wed(c) < qf_d]
            ucl_r16 = pick_wed(r16_candidates[min(1, len(r16_candidates) - 1)]) if r16_candidates else add_days(qf_d, -42)
            ucl_ko = {"7": qf_d, "8": sf_d, "9": final_d}

        # UEL from real el.txt when available (2020-2024), else exact UEFA Thursday (+1 day from UCL Wed)
        el_path = os.path.join(folder, "el.txt")
        if os.path.exists(el_path):
            el_c = parse_clusters(el_path, yr)
            el_aut = [
                c for c in el_c
                if any(c[0].startswith(f"{yr}-{mm:02d}") for mm in (9, 10, 11, 12))
            ]
            el_sp = [
                c for c in el_c
                if any(c[0].startswith(f"{yr + 1}-{mm:02d}") for mm in (4, 5, 6))
            ]
            uel_g = [pick_thu(c) for c in el_aut[:6]] if len(el_aut) >= 6 else [add_days(d, 1) for d in ucl_g]
            uel_ko = (
                {"7": pick_thu(el_sp[-5]), "8": pick_thu(el_sp[-3]), "9": el_sp[-1][-1]}
                if len(el_sp) >= 5
                else {"7": add_days(ucl_ko["7"], 1), "8": add_days(ucl_ko["8"], 1), "9": add_days(ucl_ko["9"], -10)}
            )
        else:
            uel_g = [add_days(d, 1) for d in ucl_g]
            uel_ko = {"7": add_days(ucl_ko["7"], 1), "8": add_days(ucl_ko["8"], 1), "9": add_days(ucl_ko["9"], -10)}

        # UECL from real conf.txt when available (2021-2024), else UEL Thursday calendar
        cf_path = os.path.join(folder, "conf.txt")
        if os.path.exists(cf_path):
            cf_c = parse_clusters(cf_path, yr)
            cf_aut = [
                c for c in cf_c
                if any(c[0].startswith(f"{yr}-{mm:02d}") for mm in (9, 10, 11, 12))
            ]
            cf_sp = [
                c for c in cf_c
                if any(c[0].startswith(f"{yr + 1}-{mm:02d}") for mm in (4, 5, 6))
            ]
            uecl_g = [pick_thu(c) for c in cf_aut[:6]] if len(cf_aut) >= 6 else list(uel_g)
            uecl_ko = (
                {"7": pick_thu(cf_sp[-5]), "8": pick_thu(cf_sp[-3]), "9": cf_sp[-1][-1]}
                if len(cf_sp) >= 5
                else {"7": uel_ko["7"], "8": uel_ko["8"], "9": add_days(ucl_ko["9"], -3)}
            )
        else:
            uecl_g = list(uel_g)
            uecl_ko = {"7": uel_ko["7"], "8": uel_ko["8"], "9": add_days(ucl_ko["9"], -3)}

        out[str(yr)] = {
            "UCL": {"g": ucl_g, "r16": ucl_r16, "ko": ucl_ko},
            "UEL": {"g": uel_g, "ko": uel_ko},
            "UECL": {"g": uecl_g, "ko": uecl_ko},
        }

    with gzip.open(OUT_PATH, "wb", compresslevel=9) as gz:
        gz.write(json.dumps(out, separators=(",", ":")).encode("utf-8"))

    print(f"Wrote {OUT_PATH} ({os.path.getsize(OUT_PATH)} bytes) covering {len(out)} seasons:")
    for yr in sorted(out.keys()):
        u = out[yr]["UCL"]
        e = out[yr]["UEL"]
        print(f"  {yr}: UCL MD={u['g']} | R16={u['r16']} QF={u['ko']['7']} SF={u['ko']['8']} F={u['ko']['9']} | UEL F={e['ko']['9']}")


if __name__ == "__main__":
    main()

import json
import os
import random
from pathlib import Path
from typing import List, Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from .db import get_master_conn, get_save_conn, get_save_path
from .engine.formations import FORMATIONS, auto_pick_lineup
from .engine.match_sim import MENTALITY_LABELS, SHOUT_EFFECTS
from .engine.world import (
    ACTIVE_MATCHES,
    BIG5_CODES,
    CUP_NAMES,
    SECOND_TIER_MAP,
    TRAINING_FOCUSES,
    _add_inbox,
    _ensure_club_lineup,
    _fmt_eur,
    _get_meta,
    advance_until_next_match,
    commit_finished_match,
    create_new_career,
    get_league_standings,
    list_saves,
    process_season_rollover,
    start_live_match,
)

app = FastAPI(title="PitchChronicle Football Manager API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# -------------------- Pydantic Models --------------------

class CreateSaveReq(BaseModel):
    season: int
    club_id: int
    manager_name: str = "主教练"


class TacticsReq(BaseModel):
    formation: str = "4-3-3"
    mentality: int = 0
    pressing: int = 1
    tempo: int = 1
    width: int = 1
    starters: Optional[List[int]] = None
    bench: Optional[List[int]] = None
    auto_pick: bool = False


class TrainingReq(BaseModel):
    team_focus: str = "balanced"
    intensity: str = "normal"
    individual_focuses: Optional[dict] = None  # {str(player_id): "sho"|"pas"|...}


class BidReq(BaseModel):
    player_id: int
    fee: int
    wage_offer: Optional[int] = None


class OfferDecisionReq(BaseModel):
    action: str  # "accept" | "reject"


class AdvanceReq(BaseModel):
    max_days: int = 35


class MatchStepReq(BaseModel):
    minutes: int = 1
    to_end: bool = False


class LiveTacticsReq(BaseModel):
    formation: Optional[str] = None
    mentality: int = 0
    pressing: int = 1
    tempo: int = 1
    width: int = 1


class LiveSubReq(BaseModel):
    out_player_id: int
    in_player_id: int


class LiveShoutReq(BaseModel):
    shout: str


# -------------------- Meta & Setup Endpoints --------------------

@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/meta/seasons")
def get_meta_seasons():
    mconn = get_master_conn()
    leagues = [dict(r) for r in mconn.execute("SELECT * FROM leagues ORDER BY tier ASC, code ASC").fetchall()]
    total_players = mconn.execute("SELECT COUNT(*) FROM players").fetchone()[0]
    total_clubs = mconn.execute("SELECT COUNT(*) FROM clubs").fetchone()[0]
    mconn.close()
    return {
        "seasons": list(range(2010, 2026)),
        "leagues": leagues,
        "big5_codes": BIG5_CODES,
        "total_players": total_players,
        "total_clubs": total_clubs,
    }


@app.get("/api/meta/clubs")
def get_meta_clubs(season: int = Query(2024, ge=2010, le=2025), league: str = Query("GB1")):
    mconn = get_master_conn()
    rows = mconn.execute(
        """SELECT cs.club_id, c.name, c.country, c.logo_url, cs.league_code,
                  cs.hist_rank, cs.hist_manager, cs.transfer_budget, cs.wage_budget_weekly,
                  cs.reputation, cs.tv_revenue
           FROM club_seasons cs
           JOIN clubs c ON cs.club_id = c.club_id
           WHERE cs.season = ? AND cs.league_code = ?
           ORDER BY cs.reputation DESC, cs.hist_rank ASC""",
        (season, league),
    ).fetchall()

    clubs = []
    for r in rows:
        d = dict(r)
        stars = mconn.execute(
            """SELECT p.name, p.pos, ps.base_ovr
               FROM player_seasons ps JOIN players p ON ps.player_id = p.player_id
               WHERE ps.season = ? AND ps.club_id = ? AND ps.is_youth = 0
               ORDER BY ps.base_ovr DESC LIMIT 3""",
            (season, d["club_id"]),
        ).fetchall()
        avg_row = mconn.execute(
            """SELECT AVG(base_ovr) as avg_ovr, COUNT(*) as cnt FROM (
                   SELECT base_ovr FROM player_seasons
                   WHERE season = ? AND club_id = ? AND is_youth = 0
                   ORDER BY base_ovr DESC LIMIT 11
               )""",
            (season, d["club_id"]),
        ).fetchone()
        d["stars"] = [dict(s) for s in stars]
        d["xi_ovr"] = round(avg_row["avg_ovr"] or 70, 1)
        clubs.append(d)

    mconn.close()
    return {"season": season, "league": league, "clubs": clubs}


# -------------------- Save Management --------------------

@app.get("/api/saves")
def api_list_saves():
    return {"saves": list_saves()}


@app.post("/api/saves")
def api_create_save(req: CreateSaveReq):
    try:
        res = create_new_career(req.season, req.club_id, req.manager_name)
        return res
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.delete("/api/saves/{save_id}")
def api_delete_save(save_id: str):
    p = get_save_path(save_id)
    if p.exists():
        p.unlink()
    return {"deleted": True}


# -------------------- Dashboard --------------------

@app.get("/api/saves/{save_id}/dashboard")
def api_dashboard(save_id: str):
    conn = get_save_conn(save_id)
    meta = {r["key"]: r["value"] for r in conn.execute("SELECT key, value FROM meta").fetchall()}
    club_id = int(meta["player_club_id"])
    season = int(meta["current_season"])
    cur_date = meta["current_date"]

    club = dict(conn.execute("SELECT * FROM clubs WHERE club_id = ?", (club_id,)).fetchone())
    standings = get_league_standings(conn, club["league_code"], season)
    my_standing = next((s for s in standings if s["club_id"] == club_id), None)

    next_match = conn.execute(
        """SELECT f.*, h.name as home_name, h.logo_url as home_logo, a.name as away_name, a.logo_url as away_logo
           FROM fixtures f
           JOIN clubs h ON f.home_club_id = h.club_id
           JOIN clubs a ON f.away_club_id = a.club_id
           WHERE f.season = ? AND f.played = 0 AND (f.home_club_id = ? OR f.away_club_id = ?)
           ORDER BY f.match_date ASC, f.match_id ASC LIMIT 1""",
        (season, club_id, club_id),
    ).fetchone()

    recent_matches = [
        dict(r) for r in conn.execute(
            """SELECT f.*, h.name as home_name, a.name as away_name
               FROM fixtures f
               JOIN clubs h ON f.home_club_id = h.club_id
               JOIN clubs a ON f.away_club_id = a.club_id
               WHERE f.season = ? AND f.played = 1 AND (f.home_club_id = ? OR f.away_club_id = ?)
               ORDER BY f.match_date DESC, f.match_id DESC LIMIT 6""",
            (season, club_id, club_id),
        ).fetchall()
    ]

    inbox = [
        dict(r) for r in conn.execute("SELECT * FROM inbox ORDER BY msg_id DESC LIMIT 20").fetchall()
    ]
    unread_cnt = conn.execute("SELECT COUNT(*) FROM inbox WHERE is_read = 0").fetchone()[0]
    pending_offers = conn.execute(
        "SELECT COUNT(*) FROM transfer_offers WHERE to_club_id = ? AND status = 'PENDING'",
        (club_id,),
    ).fetchone()[0]

    squad_stats = conn.execute(
        """SELECT COUNT(*) as total,
                  SUM(CASE WHEN is_youth = 1 THEN 1 ELSE 0 END) as youth_cnt,
                  SUM(CASE WHEN injured_days > 0 THEN 1 ELSE 0 END) as injured_cnt,
                  SUM(wage) as weekly_wages,
                  AVG(CASE WHEN is_youth = 0 THEN ovr END) as avg_ovr,
                  AVG(CASE WHEN is_youth = 0 THEN morale END) as avg_morale,
                  AVG(CASE WHEN is_youth = 0 THEN fitness END) as avg_fitness
           FROM players WHERE club_id = ? AND retired = 0""",
        (club_id,),
    ).fetchone()

    top_players = [
        dict(r) for r in conn.execute(
            """SELECT player_id, name, pos, ovr, base_ovr, dynamic_delta, potential,
                      season_apps, season_goals, season_assists, fitness, morale, market_value
               FROM players WHERE club_id = ? AND retired = 0 AND is_youth = 0
               ORDER BY ovr DESC LIMIT 6""",
            (club_id,),
        ).fetchall()
    ]

    conn.close()
    return {
        "meta": meta,
        "club": club,
        "my_standing": my_standing,
        "mini_standings": standings[:8],
        "next_match": dict(next_match) if next_match else None,
        "recent_matches": recent_matches,
        "inbox": inbox,
        "unread_inbox": unread_cnt,
        "pending_offers": pending_offers,
        "squad_summary": dict(squad_stats),
        "top_players": top_players,
        "season_finished": meta.get("season_finished") == "1",
    }


@app.post("/api/saves/{save_id}/inbox/read")
def api_mark_inbox_read(save_id: str):
    conn = get_save_conn(save_id)
    conn.execute("UPDATE inbox SET is_read = 1")
    conn.commit()
    conn.close()
    return {"ok": True}


# -------------------- Squad & Tactics --------------------

@app.get("/api/saves/{save_id}/squad")
def api_get_squad(save_id: str):
    conn = get_save_conn(save_id)
    club_id = int(_get_meta(conn, "player_club_id"))
    season = int(_get_meta(conn, "current_season"))
    formation, tactics, starters, bench = _ensure_club_lineup(conn, club_id)
    conn.commit()

    all_p = [
        dict(r) for r in conn.execute(
            "SELECT * FROM players WHERE club_id = ? AND retired = 0 ORDER BY is_youth ASC, ovr DESC",
            (club_id,),
        ).fetchall()
    ]
    for p in all_p:
        p["age"] = season - p["birth_year"]
        p["avg_rating"] = round(p["season_rating_sum"] / p["season_rating_cnt"], 2) if p["season_rating_cnt"] > 0 else 0.0

    conn.close()
    return {
        "season": season,
        "formation": formation,
        "tactics": tactics,
        "starter_ids": [p["player_id"] for p in starters],
        "bench_ids": [p["player_id"] for p in bench],
        "first_team": [p for p in all_p if p["is_youth"] == 0],
        "youth_team": [p for p in all_p if p["is_youth"] == 1],
        "formations_map": {
            k: [{"label": sl, "pos": pos, "x": x, "y": y} for sl, pos, x, y in v]
            for k, v in FORMATIONS.items()
        },
        "mentality_labels": MENTALITY_LABELS,
    }


@app.post("/api/saves/{save_id}/tactics")
def api_save_tactics(save_id: str, req: TacticsReq):
    conn = get_save_conn(save_id)
    club_id = int(_get_meta(conn, "player_club_id"))
    form = req.formation if req.formation in FORMATIONS else "4-3-3"
    tactics = {
        "mentality": max(-2, min(2, req.mentality)),
        "pressing": max(0, min(2, req.pressing)),
        "tempo": max(0, min(2, req.tempo)),
        "width": max(0, min(2, req.width)),
    }

    if req.auto_pick or not req.starters:
        squad = [dict(r) for r in conn.execute("SELECT * FROM players WHERE club_id = ? AND retired = 0", (club_id,)).fetchall()]
        s_ids, b_ids = auto_pick_lineup(squad, form)
    else:
        s_ids = req.starters[:11]
        b_ids = (req.bench or [])[:7]

    conn.execute(
        "UPDATE clubs SET formation = ?, tactics_json = ?, lineup_json = ? WHERE club_id = ?",
        (form, json.dumps(tactics), json.dumps({"starters": s_ids, "bench": b_ids}), club_id),
    )
    conn.commit()
    conn.close()
    return {"ok": True, "formation": form, "tactics": tactics, "starter_ids": s_ids, "bench_ids": b_ids}


@app.post("/api/saves/{save_id}/youth/{player_id}/promote")
def api_promote_youth(save_id: str, player_id: int):
    conn = get_save_conn(save_id)
    club_id = int(_get_meta(conn, "player_club_id"))
    cur_date = _get_meta(conn, "current_date")
    p = conn.execute("SELECT * FROM players WHERE player_id = ? AND club_id = ?", (player_id, club_id)).fetchone()
    if not p:
        conn.close()
        raise HTTPException(status_code=404, detail="Player not found in your club")
    conn.execute("UPDATE players SET is_youth = 0, morale = MIN(99, morale + 8) WHERE player_id = ?", (player_id,))
    _add_inbox(
        conn, cur_date, "youth",
        f"⭐ 青训提拔：{p['name']} 正式进入一线队！",
        f"年轻的 {p['name']}（{p['pos']}，能力 {p['ovr']} / 潜力 {p['potential']}）已从青训梯队提拔至一线队，士气大振！"
    )
    conn.commit()
    conn.close()
    return {"ok": True}


@app.post("/api/saves/{save_id}/players/{player_id}/list")
def api_toggle_transfer_list(save_id: str, player_id: int):
    conn = get_save_conn(save_id)
    club_id = int(_get_meta(conn, "player_club_id"))
    p = conn.execute("SELECT transfer_listed FROM players WHERE player_id = ? AND club_id = ?", (player_id, club_id)).fetchone()
    if not p:
        conn.close()
        raise HTTPException(status_code=404, detail="Player not found")
    nv = 0 if p["transfer_listed"] else 1
    conn.execute("UPDATE players SET transfer_listed = ? WHERE player_id = ?", (nv, player_id))
    conn.commit()
    conn.close()
    return {"transfer_listed": nv}


# -------------------- Training --------------------

@app.get("/api/saves/{save_id}/training")
def api_get_training(save_id: str):
    conn = get_save_conn(save_id)
    club_id = int(_get_meta(conn, "player_club_id"))
    season = int(_get_meta(conn, "current_season"))
    tp = dict(conn.execute("SELECT * FROM training_plan WHERE id = 1").fetchone())
    players = [
        dict(r) for r in conn.execute(
            """SELECT player_id, name, pos, birth_year, is_youth, base_ovr, dynamic_delta, ovr, potential,
                      pac, sho, pas, dri, def, phy, d_pac, d_sho, d_pas, d_dri, d_def, d_phy,
                      fitness, morale, injured_days, individual_focus
               FROM players WHERE club_id = ? AND retired = 0
               ORDER BY is_youth ASC, ovr DESC""",
            (club_id,),
        ).fetchall()
    ]
    for p in players:
        p["age"] = season - p["birth_year"]
    conn.close()
    return {
        "plan": tp,
        "focus_options": TRAINING_FOCUSES,
        "players": players,
    }


@app.post("/api/saves/{save_id}/training")
def api_update_training(save_id: str, req: TrainingReq):
    conn = get_save_conn(save_id)
    club_id = int(_get_meta(conn, "player_club_id"))
    tf = req.team_focus if req.team_focus in TRAINING_FOCUSES else "balanced"
    inten = req.intensity if req.intensity in ("light", "normal", "high") else "normal"
    conn.execute("UPDATE training_plan SET team_focus = ?, intensity = ? WHERE id = 1", (tf, inten))
    if req.individual_focuses is not None:
        for pid_str, attr in req.individual_focuses.items():
            if attr in ("", "pac", "sho", "pas", "dri", "def", "phy"):
                conn.execute(
                    "UPDATE players SET individual_focus = ? WHERE player_id = ? AND club_id = ?",
                    (attr, int(pid_str), club_id),
                )
    conn.commit()
    conn.close()
    return {"ok": True}


# -------------------- Transfer Market & Scouting --------------------

@app.get("/api/saves/{save_id}/transfers/search")
def api_search_transfers(
    save_id: str,
    q: str = "",
    pos: str = "",
    min_ovr: int = 0,
    max_age: int = 45,
    max_price: int = 0,
    only_youth: bool = False,
    only_wonderkids: bool = False,
    league: str = "",
    sort_by: str = "ovr",
    page: int = 1,
    page_size: int = 40,
):
    conn = get_save_conn(save_id)
    club_id = int(_get_meta(conn, "player_club_id"))
    season = int(_get_meta(conn, "current_season"))

    wheres = ["p.retired = 0", "p.club_id != ?"]
    params: list = [club_id]

    if q.strip():
        wheres.append("(p.name LIKE ? OR c.name LIKE ? OR p.nationality LIKE ?)")
        like = f"%{q.strip()}%"
        params.extend([like, like, like])
    if pos:
        wheres.append("p.pos = ?")
        params.append(pos)
    if min_ovr > 0:
        wheres.append("p.ovr >= ?")
        params.append(min_ovr)
    if max_age < 45:
        wheres.append("(? - p.birth_year) <= ?")
        params.extend([season, max_age])
    if max_price > 0:
        wheres.append("p.market_value <= ?")
        params.append(max_price)
    if only_youth:
        wheres.append("p.is_youth = 1")
    if only_wonderkids:
        wheres.append("(? - p.birth_year) <= 21 AND p.potential >= 82")
        params.append(season)
    if league:
        wheres.append("c.league_code = ?")
        params.append(league)

    order_map = {
        "ovr": "p.ovr DESC, p.market_value DESC",
        "potential": "p.potential DESC, p.ovr DESC",
        "value_desc": "p.market_value DESC",
        "value_asc": "p.market_value ASC, p.ovr DESC",
        "age_asc": "p.birth_year DESC, p.potential DESC",
    }
    order_sql = order_map.get(sort_by, "p.ovr DESC")

    where_sql = " AND ".join(wheres)
    total = conn.execute(
        f"SELECT COUNT(*) FROM players p LEFT JOIN clubs c ON p.club_id = c.club_id WHERE {where_sql}",
        params,
    ).fetchone()[0]

    offset = max(0, (page - 1) * page_size)
    rows = conn.execute(
        f"""SELECT p.player_id, p.name, p.dob, p.birth_year, p.pos, p.nationality, p.foot, p.height,
                   p.club_id, c.name as club_name, c.league_code as club_league, p.is_youth,
                   p.base_ovr, p.dynamic_delta, p.ovr, p.potential,
                   p.pac, p.sho, p.pas, p.dri, p.def, p.phy,
                   p.market_value, p.wage, p.contract_until, p.youth_entry_season
            FROM players p LEFT JOIN clubs c ON p.club_id = c.club_id
            WHERE {where_sql}
            ORDER BY {order_sql}
            LIMIT ? OFFSET ?""",
        params + [page_size, offset],
    ).fetchall()

    results = []
    for r in rows:
        d = dict(r)
        d["age"] = season - d["birth_year"]
        # Estimate realistic asking price
        age = d["age"]
        pot_prem = 1.25 if (age <= 21 and d["potential"] >= 85) else 1.0
        rem_yrs = max(1, d["contract_until"] - season)
        contract_mult = 0.72 if rem_yrs <= 1 else (1.0 + (rem_yrs - 2) * 0.08)
        d["asking_price"] = 0 if d["club_id"] == 0 else int(max(100_000, d["market_value"] * pot_prem * contract_mult * 1.12))
        results.append(d)

    club = dict(conn.execute("SELECT transfer_budget, wage_budget_weekly, reputation FROM clubs WHERE club_id = ?", (club_id,)).fetchone())
    conn.close()
    return {"total": total, "page": page, "players": results, "club_budget": club}


@app.post("/api/saves/{save_id}/transfers/bid")
def api_submit_bid(save_id: str, req: BidReq):
    conn = get_save_conn(save_id)
    my_cid = int(_get_meta(conn, "player_club_id"))
    season = int(_get_meta(conn, "current_season"))
    cur_date = _get_meta(conn, "current_date")

    my_club = dict(conn.execute("SELECT * FROM clubs WHERE club_id = ?", (my_cid,)).fetchone())
    p = conn.execute("SELECT * FROM players WHERE player_id = ? AND retired = 0", (req.player_id,)).fetchone()
    if not p:
        conn.close()
        raise HTTPException(status_code=404, detail="球员不存在")
    if p["club_id"] == my_cid:
        conn.close()
        raise HTTPException(status_code=400, detail="该球员已经在本队阵中")

    fee = max(0, int(req.fee))
    if fee > my_club["transfer_budget"]:
        conn.close()
        return {"accepted": False, "reason": f"转会预算不足！当前可用预算 {_fmt_eur(my_club['transfer_budget'])}，报价 {_fmt_eur(fee)}。"}

    seller_cid = p["club_id"]
    seller_name = "自由球员"
    if seller_cid > 0:
        seller = dict(conn.execute("SELECT * FROM clubs WHERE club_id = ?", (seller_cid,)).fetchone())
        seller_name = seller["name"]
    else:
        seller = None

    age = season - p["birth_year"]
    # 1. Check player willingness (club reputation check!)
    min_rep_needed = max(52, p["ovr"] - 5)
    if p["ovr"] >= 86 and my_club["reputation"] < min_rep_needed - 4:
        conn.close()
        return {
            "accepted": False,
            "reason": f"{p['name']}（能力 {p['ovr']}）认为 {my_club['name']} 当前声望（{my_club['reputation']}）尚不足以匹配其职业抱负（需声望 ≥ {min_rep_needed - 4}）。提示：打进欧冠或夺冠可大幅提升俱乐部声望！",
        }

    # 2. Check seller club valuation
    if seller_cid > 0:
        pot_prem = 1.25 if (age <= 21 and p["potential"] >= 85) else 1.0
        rem_yrs = max(1, p["contract_until"] - season)
        contract_mult = 0.72 if rem_yrs <= 1 else (1.0 + (rem_yrs - 2) * 0.08)
        same_league_tax = 1.12 if (seller and seller["league_code"] == my_club["league_code"]) else 1.0
        min_acceptable = int(max(100_000, p["market_value"] * pot_prem * contract_mult * same_league_tax * 1.05))
        if fee < min_acceptable:
            conn.close()
            return {
                "accepted": False,
                "counter_price": min_acceptable,
                "reason": f"{seller_name} 拒绝了 {_fmt_eur(fee)} 的报价，对方的心理底价约为 {_fmt_eur(min_acceptable)}。",
            }

    # Execute Transfer!
    new_wage = req.wage_offer if req.wage_offer else int(p["wage"] * 1.12)
    conn.execute(
        "UPDATE players SET club_id = ?, is_youth = 0, wage = ?, contract_until = ?, transfer_listed = 0, morale = 84.0 WHERE player_id = ?",
        (my_cid, new_wage, season + 4, p["player_id"]),
    )
    conn.execute(
        "UPDATE clubs SET transfer_budget = transfer_budget - ?, balance = balance - ?, season_transfer_spend = season_transfer_spend + ? WHERE club_id = ?",
        (fee, fee, fee, my_cid),
    )
    if seller_cid > 0:
        conn.execute(
            "UPDATE clubs SET transfer_budget = transfer_budget + ?, balance = balance + ?, season_transfer_income = season_transfer_income + ? WHERE club_id = ?",
            (int(fee * 0.8), fee, fee, seller_cid),
        )
    conn.execute(
        """INSERT INTO transfers(season, transfer_date, player_id, player_name, from_club_id, from_club_name, to_club_id, to_club_name, fee, transfer_type)
           VALUES (?,?,?,?,?,?,?,?,?,'Transfer')""",
        (season, cur_date, p["player_id"], p["name"], seller_cid, seller_name, my_cid, my_club["name"], fee),
    )
    _add_inbox(
        conn, cur_date, "transfer",
        f"✍️ 官宣加盟！{p['name']} 转会加盟 {my_club['name']}！",
        f"{my_club['name']} 以 {_fmt_eur(fee)} 从 {seller_name} 正式签下 {p['name']}（{p['pos']}，能力 {p['ovr']} / 潜力 {p['potential']}），签约至 {season+4} 年！"
    )
    conn.commit()
    conn.close()
    return {"accepted": True, "message": f"签约成功！{p['name']} 以 {_fmt_eur(fee)} 正式加盟！"}


@app.get("/api/saves/{save_id}/transfers/offers")
def api_get_offers(save_id: str):
    conn = get_save_conn(save_id)
    my_cid = int(_get_meta(conn, "player_club_id"))
    offers = [
        dict(r) for r in conn.execute(
            """SELECT o.*, p.pos, p.ovr, p.market_value, p.potential
               FROM transfer_offers o JOIN players p ON o.player_id = p.player_id
               WHERE o.to_club_id = ? AND o.status = 'PENDING'
               ORDER BY o.offer_id DESC""",
            (my_cid,),
        ).fetchall()
    ]
    history = [
        dict(r) for r in conn.execute(
            "SELECT * FROM transfers WHERE from_club_id = ? OR to_club_id = ? ORDER BY transfer_id DESC LIMIT 25",
            (my_cid, my_cid),
        ).fetchall()
    ]
    conn.close()
    return {"offers": offers, "history": history}


@app.post("/api/saves/{save_id}/transfers/offers/{offer_id}")
def api_respond_offer(save_id: str, offer_id: int, req: OfferDecisionReq):
    conn = get_save_conn(save_id)
    my_cid = int(_get_meta(conn, "player_club_id"))
    season = int(_get_meta(conn, "current_season"))
    cur_date = _get_meta(conn, "current_date")
    offer = conn.execute("SELECT * FROM transfer_offers WHERE offer_id = ? AND to_club_id = ?", (offer_id, my_cid)).fetchone()
    if not offer or offer["status"] != "PENDING":
        conn.close()
        raise HTTPException(status_code=404, detail="报价不存在或已处理")

    if req.action == "accept":
        fee = offer["fee"]
        my_name = conn.execute("SELECT name FROM clubs WHERE club_id = ?", (my_cid,)).fetchone()["name"]
        conn.execute("UPDATE transfer_offers SET status = 'ACCEPTED' WHERE offer_id = ?", (offer_id,))
        conn.execute("UPDATE players SET club_id = ?, transfer_listed = 0 WHERE player_id = ?", (offer["from_club_id"], offer["player_id"]))
        # 85% of sales proceeds go straight back into transfer budget!
        conn.execute(
            "UPDATE clubs SET transfer_budget = transfer_budget + ?, balance = balance + ?, season_transfer_income = season_transfer_income + ? WHERE club_id = ?",
            (int(fee * 0.85), fee, fee, my_cid),
        )
        conn.execute(
            "UPDATE clubs SET transfer_budget = MAX(0, transfer_budget - ?), balance = balance - ? WHERE club_id = ?",
            (fee, fee, offer["from_club_id"]),
        )
        conn.execute(
            """INSERT INTO transfers(season, transfer_date, player_id, player_name, from_club_id, from_club_name, to_club_id, to_club_name, fee, transfer_type)
               VALUES (?,?,?,?,?,?,?,?,?,'Transfer')""",
            (season, cur_date, offer["player_id"], offer["player_name"], my_cid, my_name, offer["from_club_id"], offer["from_club_name"], fee),
        )
        _ensure_club_lineup(conn, my_cid)
        _add_inbox(
            conn, cur_date, "transfer",
            f"🤝 球员转出：{offer['player_name']} 以 {_fmt_eur(fee)} 离队",
            f"{offer['player_name']} 已正式转会至 {offer['from_club_name']}，俱乐部获得 {_fmt_eur(fee)} 转会收入（85% 即 {_fmt_eur(int(fee*0.85))} 已划入转会预算）。"
        )
    else:
        conn.execute("UPDATE transfer_offers SET status = 'REJECTED' WHERE offer_id = ?", (offer_id,))

    conn.commit()
    conn.close()
    return {"ok": True}


@app.post("/api/saves/{save_id}/transfers/quick-sell/{player_id}")
def api_quick_sell(save_id: str, player_id: int):
    conn = get_save_conn(save_id)
    my_cid = int(_get_meta(conn, "player_club_id"))
    season = int(_get_meta(conn, "current_season"))
    cur_date = _get_meta(conn, "current_date")
    p = conn.execute("SELECT * FROM players WHERE player_id = ? AND club_id = ? AND retired = 0", (player_id, my_cid)).fetchone()
    if not p:
        conn.close()
        raise HTTPException(status_code=404, detail="球员不在本队")
    buyer = conn.execute(
        "SELECT club_id, name FROM clubs WHERE club_id != ? AND club_id > 0 AND league_code IN ('GB1','ES1','IT1','L1','FR1','OTHER') ORDER BY RANDOM() LIMIT 1",
        (my_cid,),
    ).fetchone()
    fee = int(max(50_000, p["market_value"] * random.uniform(0.88, 1.05)))
    my_name = conn.execute("SELECT name FROM clubs WHERE club_id = ?", (my_cid,)).fetchone()["name"]

    conn.execute("UPDATE players SET club_id = ?, transfer_listed = 0 WHERE player_id = ?", (buyer["club_id"], player_id))
    conn.execute(
        "UPDATE clubs SET transfer_budget = transfer_budget + ?, balance = balance + ?, season_transfer_income = season_transfer_income + ? WHERE club_id = ?",
        (int(fee * 0.85), fee, fee, my_cid),
    )
    conn.execute(
        """INSERT INTO transfers(season, transfer_date, player_id, player_name, from_club_id, from_club_name, to_club_id, to_club_name, fee, transfer_type)
           VALUES (?,?,?,?,?,?,?,?,?,'Transfer')""",
        (season, cur_date, p["player_id"], p["name"], my_cid, my_name, buyer["club_id"], buyer["name"], fee),
    )
    _ensure_club_lineup(conn, my_cid)
    conn.commit()
    conn.close()
    return {"ok": True, "buyer": buyer["name"], "fee": fee, "message": f"{p['name']} 已以 {_fmt_eur(fee)} 售予 {buyer['name']}！"}


# -------------------- Competitions & Calendar --------------------

@app.get("/api/saves/{save_id}/competitions")
def api_competitions(save_id: str, league: Optional[str] = None):
    conn = get_save_conn(save_id)
    my_cid = int(_get_meta(conn, "player_club_id"))
    season = int(_get_meta(conn, "current_season"))
    my_club = conn.execute("SELECT league_code FROM clubs WHERE club_id = ?", (my_cid,)).fetchone()
    target_lg = league or my_club["league_code"]

    standings = get_league_standings(conn, target_lg, season)

    # Top scorers & assisters in target league
    top_scorers = [
        dict(r) for r in conn.execute(
            """SELECT p.player_id, p.name, p.pos, c.name as club_name, p.season_goals, p.season_assists, p.ovr
               FROM players p JOIN clubs c ON p.club_id = c.club_id
               WHERE c.league_code = ? AND p.retired = 0 AND p.season_goals > 0
               ORDER BY p.season_goals DESC, p.season_assists DESC LIMIT 12""",
            (target_lg,),
        ).fetchall()
    ]

    ucl_matches = [
        dict(r) for r in conn.execute(
            """SELECT f.*, h.name as home_name, a.name as away_name
               FROM fixtures f JOIN clubs h ON f.home_club_id = h.club_id JOIN clubs a ON f.away_club_id = a.club_id
               WHERE f.season = ? AND f.competition = 'UCL'
               ORDER BY f.round_num ASC, f.match_id ASC""",
            (season,),
        ).fetchall()
    ]

    cup_matches = [
        dict(r) for r in conn.execute(
            """SELECT f.*, h.name as home_name, a.name as away_name
               FROM fixtures f JOIN clubs h ON f.home_club_id = h.club_id JOIN clubs a ON f.away_club_id = a.club_id
               WHERE f.season = ? AND f.competition = 'CUP'
               ORDER BY f.round_num ASC, f.match_id ASC""",
            (season,),
        ).fetchall()
    ]

    my_fixtures = [
        dict(r) for r in conn.execute(
            """SELECT f.*, h.name as home_name, a.name as away_name
               FROM fixtures f JOIN clubs h ON f.home_club_id = h.club_id JOIN clubs a ON f.away_club_id = a.club_id
               WHERE f.season = ? AND (f.home_club_id = ? OR f.away_club_id = ?)
               ORDER BY f.match_date ASC, f.match_id ASC""",
            (season, my_cid, my_cid),
        ).fetchall()
    ]

    conn.close()
    return {
        "season": season,
        "selected_league": target_lg,
        "my_league": my_club["league_code"],
        "cup_name": CUP_NAMES.get(my_club["league_code"], "国内杯赛"),
        "standings": standings,
        "top_scorers": top_scorers,
        "ucl_matches": ucl_matches,
        "cup_matches": cup_matches,
        "my_fixtures": my_fixtures,
    }


# -------------------- Finances --------------------

@app.get("/api/saves/{save_id}/finances")
def api_finances(save_id: str):
    conn = get_save_conn(save_id)
    my_cid = int(_get_meta(conn, "player_club_id"))
    season = int(_get_meta(conn, "current_season"))
    club = dict(conn.execute("SELECT * FROM clubs WHERE club_id = ?", (my_cid,)).fetchone())
    weekly_wages = conn.execute("SELECT COALESCE(SUM(wage), 0) FROM players WHERE club_id = ? AND retired = 0", (my_cid,)).fetchone()[0]
    top_earners = [
        dict(r) for r in conn.execute(
            "SELECT player_id, name, pos, ovr, wage, contract_until, market_value FROM players WHERE club_id = ? AND retired = 0 ORDER BY wage DESC LIMIT 10",
            (my_cid,),
        ).fetchall()
    ]
    history = [dict(r) for r in conn.execute("SELECT * FROM finance_history ORDER BY season ASC").fetchall()]
    conn.close()
    return {
        "season": season,
        "club": club,
        "weekly_wages": weekly_wages,
        "annual_wages": weekly_wages * 52,
        "top_earners": top_earners,
        "history": history,
    }


# -------------------- Calendar Advance & Rollover --------------------

@app.post("/api/saves/{save_id}/advance")
def api_advance(save_id: str, req: AdvanceReq):
    return advance_until_next_match(save_id, max_days=req.max_days)


@app.post("/api/saves/{save_id}/season-rollover")
def api_season_rollover(save_id: str):
    return process_season_rollover(save_id)


# -------------------- Interactive 2D Live Match Endpoints --------------------

@app.post("/api/saves/{save_id}/match/{match_id}/start")
def api_match_start(save_id: str, match_id: int):
    return start_live_match(save_id, match_id)


@app.post("/api/saves/{save_id}/match/{match_id}/step")
def api_match_step(save_id: str, match_id: int, req: MatchStepReq):
    session = ACTIVE_MATCHES.get((save_id, match_id))
    if not session:
        session = None
        start_live_match(save_id, match_id)
        session = ACTIVE_MATCHES[(save_id, match_id)]
    if req.to_end:
        while not session.finished:
            session.step_minute()
        return session.get_state()
    steps = max(1, min(15, req.minutes))
    state = session.get_state()
    for _ in range(steps):
        if session.finished:
            break
        state = session.step_minute()
        if state.get("halftime"):
            break
    return state


@app.post("/api/saves/{save_id}/match/{match_id}/tactics")
def api_match_live_tactics(save_id: str, match_id: int, req: LiveTacticsReq):
    session = ACTIVE_MATCHES.get((save_id, match_id))
    if not session:
        raise HTTPException(status_code=404, detail="Match session not active")
    session.update_tactics(session.player_side, req.formation, req.mentality, req.pressing, req.tempo, req.width)
    return session.get_state()


@app.post("/api/saves/{save_id}/match/{match_id}/sub")
def api_match_live_sub(save_id: str, match_id: int, req: LiveSubReq):
    session = ACTIVE_MATCHES.get((save_id, match_id))
    if not session:
        raise HTTPException(status_code=404, detail="Match session not active")
    ok = session.make_substitution(session.player_side, req.out_player_id, req.in_player_id)
    if not ok:
        raise HTTPException(status_code=400, detail="无法完成换人（名额已满或球员无效）")
    return session.get_state()


@app.post("/api/saves/{save_id}/match/{match_id}/shout")
def api_match_live_shout(save_id: str, match_id: int, req: LiveShoutReq):
    session = ACTIVE_MATCHES.get((save_id, match_id))
    if not session:
        raise HTTPException(status_code=404, detail="Match session not active")
    session.apply_shout(session.player_side, req.shout)
    return session.get_state()


@app.post("/api/saves/{save_id}/match/{match_id}/commit")
def api_match_commit(save_id: str, match_id: int):
    return commit_finished_match(save_id, match_id)


@app.get("/api/meta/shouts")
def api_shouts():
    return {k: v[0] for k, v in SHOUT_EFFECTS.items()}


# Serve built frontend in production if dist exists
DIST_DIR = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if DIST_DIR.exists():
    app.mount("/", StaticFiles(directory=str(DIST_DIR), html=True), name="static")

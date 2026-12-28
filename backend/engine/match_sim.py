"""Interactive 2D minute-by-minute football match engine + fast AI match simulator."""

import math
import random
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple
from .formations import FORMATIONS, pos_fit


MENTALITY_LABELS = {
    -2: "铁桶阵",
    -1: "稳守反击",
    0: "攻守平衡",
    1: "积极进攻",
    2: "全力压上",
}

SHOUT_EFFECTS = {
    "encourage": ("鼓励士气", 0.04, 0.02, "教练在场边鼓掌激励，球员们士气提升！"),
    "focus": ("要求专注", 0.01, 0.06, "教练大喊要求保持专注，防线站位立刻紧凑起来。"),
    "attack": ("全军压上", 0.07, -0.04, "教练挥手示意前压，球队开始疯狂冲击对手防线！"),
    "tighten": ("收缩防线", -0.04, 0.07, "教练示意回收阵型，全队加强中后场保护。"),
    "berate": ("严厉训斥", 0.05, 0.03, "教练对松懈的表现大发雷霆，球员们立刻加快了逼抢节奏！"),
}


@dataclass
class PitchPlayer:
    player_id: int
    name: str
    pos: str
    slot_pos: str
    slot_label: str
    base_x: float
    base_y: float
    ovr: int
    pac: int
    sho: int
    pas: int
    dri: int
    dfn: int
    phy: int
    stamina: float = 95.0
    morale: float = 75.0
    rating: float = 6.5
    goals: int = 0
    assists: int = 0
    yellow: int = 0
    red: int = 0
    subbed_off: bool = False
    shirt_num: int = 10

    def eff_ovr(self) -> float:
        if self.red > 0:
            return 0.0
        fit = pos_fit(self.pos, self.slot_pos)
        stam_factor = 0.68 + 0.32 * min(1.0, max(0.25, self.stamina / 82.0))
        morale_factor = 0.94 + 0.12 * (self.morale / 100.0)
        return self.ovr * fit * stam_factor * morale_factor

    def to_dict(self, x: float, y: float) -> dict:
        return {
            "player_id": self.player_id,
            "name": self.name,
            "pos": self.pos,
            "slot_label": self.slot_label,
            "ovr": self.ovr,
            "stamina": round(self.stamina, 1),
            "rating": round(self.rating, 1),
            "goals": self.goals,
            "assists": self.assists,
            "yellow": self.yellow,
            "red": self.red,
            "shirt_num": self.shirt_num,
            "x": round(x, 1),
            "y": round(y, 1),
        }


@dataclass
class TeamMatchState:
    club_id: int
    club_name: str
    formation: str
    mentality: int  # -2..2
    pressing: int   # 0, 1, 2
    tempo: int      # 0, 1, 2
    width: int      # 0, 1, 2
    starters: List[PitchPlayer]
    bench: List[dict]
    subs_used: int = 0
    max_subs: int = 5
    shout_att: float = 0.0
    shout_def: float = 0.0
    shout_until_min: int = 0
    goals: int = 0
    shots: int = 0
    sot: int = 0
    xg: float = 0.0
    corners: int = 0
    fouls: int = 0
    poss_ticks: int = 0

    def active_players(self) -> List[PitchPlayer]:
        return [p for p in self.starters if p.red == 0]

    def strength_profile(self, minute: int) -> Tuple[float, float, float, float]:
        """Return (attack, midfield, defense, gk) strength ratings."""
        act = self.active_players()
        if not act:
            return 50.0, 50.0, 50.0, 50.0
        att_p, mid_p, def_p, gk_p = [], [], [], []
        for p in act:
            e = p.eff_ovr()
            if p.slot_pos == "GK":
                gk_p.append(e)
            elif p.slot_pos in ("CB", "LB", "RB"):
                def_p.append(e)
            elif p.slot_pos in ("DM", "CM", "AM"):
                mid_p.append(e)
            else:
                att_p.append(e)

        avg_all = sum(p.eff_ovr() for p in act) / len(act)
        att = (sum(att_p) / len(att_p)) if att_p else avg_all * 0.9
        mid = (sum(mid_p) / len(mid_p)) if mid_p else avg_all
        dfn = (sum(def_p) / len(def_p)) if def_p else avg_all * 0.9
        gk = gk_p[0] if gk_p else avg_all * 0.6

        # Red card penalty
        reds = 11 - len(act)
        if reds > 0:
            pen = max(0.55, 1.0 - reds * 0.13)
            att *= pen
            mid *= pen
            dfn *= pen

        # Tactical modifiers
        att *= 1.0 + self.mentality * 0.045 + (self.tempo - 1) * 0.015 + (self.pressing - 1) * 0.02
        dfn *= 1.0 - self.mentality * 0.040 + (self.pressing - 1) * 0.015
        mid *= 1.0 + (self.pressing - 1) * 0.025

        if minute <= self.shout_until_min:
            att *= 1.0 + self.shout_att
            dfn *= 1.0 + self.shout_def

        return att, mid, dfn, gk


def build_team_match_state(
    club_id: int,
    club_name: str,
    formation: str,
    tactics: dict,
    starters_raw: List[dict],
    bench_raw: List[dict],
    is_away: bool = False,
) -> TeamMatchState:
    slots = FORMATIONS.get(formation, FORMATIONS["4-3-3"])
    pitch_players: List[PitchPlayer] = []
    for idx, p in enumerate(starters_raw[:11]):
        sl_label, sl_pos, sx, sy = slots[idx] if idx < len(slots) else ("SUB", p["pos"], 50, 50)
        bx = (100.0 - sx) if is_away else sx
        by = (100.0 - sy) if is_away else sy
        pitch_players.append(
            PitchPlayer(
                player_id=p["player_id"],
                name=p["name"],
                pos=p["pos"],
                slot_pos=sl_pos,
                slot_label=sl_label,
                base_x=bx,
                base_y=by,
                ovr=int(p["ovr"]),
                pac=int(p.get("pac", p["ovr"])),
                sho=int(p.get("sho", p["ovr"])),
                pas=int(p.get("pas", p["ovr"])),
                dri=int(p.get("dri", p["ovr"])),
                dfn=int(p.get("def", p["ovr"])),
                phy=int(p.get("phy", p["ovr"])),
                stamina=float(p.get("fitness", 95.0)),
                morale=float(p.get("morale", 75.0)),
                shirt_num=idx + 1,
            )
        )
    return TeamMatchState(
        club_id=club_id,
        club_name=club_name,
        formation=formation,
        mentality=int(tactics.get("mentality", 0)),
        pressing=int(tactics.get("pressing", 1)),
        tempo=int(tactics.get("tempo", 1)),
        width=int(tactics.get("width", 1)),
        starters=pitch_players,
        bench=list(bench_raw),
    )


class LiveMatchSession:
    def __init__(
        self,
        match_id: int,
        save_id: str,
        competition: str,
        match_date: str,
        home: TeamMatchState,
        away: TeamMatchState,
        player_side: str,  # "home" | "away"
        is_knockout: bool = False,
    ):
        self.match_id = match_id
        self.save_id = save_id
        self.competition = competition
        self.match_date = match_date
        self.home = home
        self.away = away
        self.player_side = player_side
        self.is_knockout = is_knockout
        self.minute = 0
        self.finished = False
        self.halftime_paused = False
        self.ball_x = 50.0
        self.ball_y = 50.0
        self.poss_side = "home"
        self.momentum = 0.0  # -100 (away) .. +100 (home)
        self.events: List[dict] = []
        self.goal_scorers: List[dict] = []
        self.committed = False
        self.last_event_text = f"主裁判吹响开场哨！{home.club_name} 主场迎战 {away.club_name}！"
        self.last_event_type = "kickoff"
        self.ball_carrier_id: Optional[int] = None
        self.events.append({
            "minute": 0,
            "type": "kickoff",
            "side": "home",
            "text": self.last_event_text,
        })

    def _compute_player_coords(self) -> Tuple[List[dict], List[dict]]:
        """Compute smooth dynamic 2D coordinates for all 22 players based on ball & tactics."""
        def team_coords(team: TeamMatchState, is_away: bool, has_ball: bool):
            out = []
            dir_sign = -1.0 if is_away else 1.0
            ment_shift = team.mentality * 4.2 * dir_sign
            press_shift = (team.pressing - 1) * 3.0 * dir_sign if not has_ball else 2.5 * dir_sign
            width_scale = 0.88 if team.width == 0 else (1.12 if team.width == 2 else 1.0)

            for p in team.starters:
                if p.red > 0:
                    continue
                if p.slot_pos == "GK":
                    px = p.base_x + (self.ball_x - 50.0) * 0.08
                    py = 50.0 + (self.ball_y - 50.0) * 0.22
                else:
                    # Shift towards ball zone
                    ball_pull_x = (self.ball_x - 50.0) * (0.46 if has_ball else 0.42)
                    ball_pull_y = (self.ball_y - 50.0) * 0.30
                    px = p.base_x + ball_pull_x + ment_shift + press_shift + random.uniform(-1.4, 1.4)
                    py = 50.0 + (p.base_y - 50.0) * width_scale + ball_pull_y + random.uniform(-1.5, 1.5)
                    # Pull ball carrier right onto the ball!
                    if p.player_id == self.ball_carrier_id:
                        px = self.ball_x
                        py = self.ball_y
                px = max(4.0, min(96.0, px))
                py = max(5.0, min(95.0, py))
                out.append(p.to_dict(px, py))
            return out

        hc = team_coords(self.home, False, self.poss_side == "home")
        ac = team_coords(self.away, True, self.poss_side == "away")
        return hc, ac

    def _pick_weighted(self, players: List[PitchPlayer], role_weights: Dict[str, float], stat_attr: str = "ovr") -> PitchPlayer:
        weights = []
        for p in players:
            w = role_weights.get(p.slot_pos, 1.0) * max(10, getattr(p, stat_attr, p.ovr))
            weights.append(w)
        return random.choices(players, weights=weights, k=1)[0]

    def _ai_manage(self, team: TeamMatchState, opp: TeamMatchState):
        """Smart AI manager substitutions & tactical adaptation."""
        if self.minute >= 58 and team.subs_used < 4 and team.bench:
            # Find most tired or lowest rated outfield player
            cands = [p for p in team.active_players() if p.slot_pos != "GK"]
            cands.sort(key=lambda p: p.stamina + (p.rating - 6.0) * 18)
            if cands and (cands[0].stamina < 66 or (self.minute >= 72 and cands[0].stamina < 75)):
                out_p = cands[0]
                # Find best bench fit
                best_b = max(team.bench, key=lambda b: pos_fit(b["pos"], out_p.slot_pos) * b["ovr"])
                if pos_fit(best_b["pos"], out_p.slot_pos) >= 0.72:
                    self.make_substitution(
                        "home" if team is self.home else "away",
                        out_p.player_id,
                        best_b["player_id"],
                    )
        # Tactical push if losing late
        if self.minute >= 70:
            diff = team.goals - opp.goals
            if diff < 0:
                team.mentality = min(2, max(1, team.mentality + 1))
                team.pressing = 2
            elif diff > 0 and self.minute >= 80:
                team.mentality = max(-2, min(-1, team.mentality - 1))

    def update_tactics(self, side: str, formation: Optional[str], mentality: int, pressing: int, tempo: int, width: int):
        team = self.home if side == "home" else self.away
        is_away = side == "away"
        team.mentality = max(-2, min(2, int(mentality)))
        team.pressing = max(0, min(2, int(pressing)))
        team.tempo = max(0, min(2, int(tempo)))
        team.width = max(0, min(2, int(width)))
        if formation and formation in FORMATIONS and formation != team.formation:
            team.formation = formation
            slots = FORMATIONS[formation]
            for idx, p in enumerate(team.starters[:11]):
                sl_label, sl_pos, sx, sy = slots[idx]
                p.slot_label = sl_label
                p.slot_pos = sl_pos
                p.base_x = (100.0 - sx) if is_away else sx
                p.base_y = (100.0 - sy) if is_away else sy
            self.events.append({
                "minute": self.minute,
                "type": "tactic",
                "side": side,
                "text": f"{team.club_name} 临场变阵为 {formation}（{MENTALITY_LABELS[team.mentality]}）！",
            })

    def apply_shout(self, side: str, shout_key: str) -> str:
        team = self.home if side == "home" else self.away
        label, att_b, def_b, msg = SHOUT_EFFECTS.get(shout_key, SHOUT_EFFECTS["encourage"])
        team.shout_att = att_b
        team.shout_def = def_b
        team.shout_until_min = self.minute + 12
        for p in team.active_players():
            p.morale = min(99.0, p.morale + 4.0)
        self.events.append({
            "minute": self.minute,
            "type": "shout",
            "side": side,
            "text": f"【场边喊话·{label}】{msg}",
        })
        return msg

    def make_substitution(self, side: str, out_player_id: int, in_player_id: int) -> bool:
        team = self.home if side == "home" else self.away
        if team.subs_used >= team.max_subs:
            return False
        out_idx = next((i for i, p in enumerate(team.starters) if p.player_id == out_player_id and p.red == 0), None)
        in_idx = next((i for i, b in enumerate(team.bench) if b["player_id"] == in_player_id), None)
        if out_idx is None or in_idx is None:
            return False

        out_p = team.starters[out_idx]
        in_raw = team.bench.pop(in_idx)
        new_p = PitchPlayer(
            player_id=in_raw["player_id"],
            name=in_raw["name"],
            pos=in_raw["pos"],
            slot_pos=out_p.slot_pos,
            slot_label=out_p.slot_label,
            base_x=out_p.base_x,
            base_y=out_p.base_y,
            ovr=int(in_raw["ovr"]),
            pac=int(in_raw.get("pac", in_raw["ovr"])),
            sho=int(in_raw.get("sho", in_raw["ovr"])),
            pas=int(in_raw.get("pas", in_raw["ovr"])),
            dri=int(in_raw.get("dri", in_raw["ovr"])),
            dfn=int(in_raw.get("def", in_raw["ovr"])),
            phy=int(in_raw.get("phy", in_raw["ovr"])),
            stamina=min(100.0, float(in_raw.get("fitness", 96.0))),
            morale=float(in_raw.get("morale", 78.0)),
            rating=6.5,
            shirt_num=12 + team.subs_used,
        )
        team.starters[out_idx] = new_p
        team.subs_used += 1
        self.events.append({
            "minute": self.minute,
            "type": "sub",
            "side": side,
            "text": f"🔄 {team.club_name} 换人调整：{new_p.name} 替补登场，换下 {out_p.name}。",
        })
        return True

    def step_minute(self) -> dict:
        if self.finished:
            return self.get_state()

        self.minute += 1
        # AI management on opponent side
        if self.player_side == "home":
            self._ai_manage(self.away, self.home)
        else:
            self._ai_manage(self.home, self.away)

        # Stamina drain per minute
        for team in (self.home, self.away):
            drain_mult = 0.28 + team.pressing * 0.08 + max(0, team.tempo) * 0.04
            for p in team.active_players():
                if p.slot_pos == "GK":
                    p.stamina = max(65.0, p.stamina - 0.08)
                else:
                    phy_save = max(0.7, 1.25 - p.phy / 160.0)
                    p.stamina = max(22.0, p.stamina - drain_mult * phy_save * random.uniform(0.85, 1.15))

        # Halftime marker
        if self.minute == 45 and not self.halftime_paused:
            self.halftime_paused = True
            self.ball_x, self.ball_y = 50.0, 50.0
            self.last_event_type = "halftime"
            self.last_event_text = f"半场结束！{self.home.club_name} {self.home.goals} - {self.away.goals} {self.away.club_name}。"
            self.events.append({"minute": 45, "type": "halftime", "side": "neutral", "text": self.last_event_text})
            # Small halftime stamina recovery
            for team in (self.home, self.away):
                for p in team.active_players():
                    p.stamina = min(100.0, p.stamina + 5.5)
            return self.get_state()

        # Compute strengths (home gets +2.5% home advantage)
        h_att, h_mid, h_def, h_gk = self.home.strength_profile(self.minute)
        a_att, a_mid, a_def, a_gk = self.away.strength_profile(self.minute)
        h_att *= 1.025
        h_mid *= 1.025
        h_def *= 1.02

        # Possession roll for this minute
        mid_diff = h_mid - a_mid
        home_poss_prob = 1.0 / (1.0 + math.exp(-mid_diff / 8.5))
        home_poss_prob = max(0.24, min(0.76, home_poss_prob))
        if random.random() < home_poss_prob:
            self.poss_side = "home"
            att_team, def_team = self.home, self.away
            att_str, def_str, gk_str = h_att, a_def, a_gk
            self.home.poss_ticks += 1
            self.momentum = min(100.0, self.momentum * 0.85 + 8.0)
            attack_dir = 1.0
        else:
            self.poss_side = "away"
            att_team, def_team = self.away, self.home
            att_str, def_str, gk_str = a_att, h_def, h_gk
            self.away.poss_ticks += 1
            self.momentum = max(-100.0, self.momentum * 0.85 - 8.0)
            attack_dir = -1.0

        att_players = att_team.active_players()
        def_players = def_team.active_players()

        # Determine event type this minute
        tempo_boost = 1.0 + (att_team.tempo - 1) * 0.08 + att_team.mentality * 0.05
        edge = (att_str - def_str) / 16.0
        chance_prob = max(0.06, min(0.24, (0.125 + edge * 0.042) * tempo_boost))
        foul_prob = 0.045 + def_team.pressing * 0.012

        roll = random.random()
        event_type = "buildup"
        event_text = ""

        if roll < chance_prob:
            # Dangerous attacking move!
            shooter = self._pick_weighted(
                att_players,
                {"ST": 4.2, "LW": 2.8, "RW": 2.8, "AM": 2.5, "CM": 1.4, "DM": 0.6, "LB": 0.5, "RB": 0.5, "CB": 0.4, "GK": 0.0},
                "sho",
            )
            assister_cands = [p for p in att_players if p.player_id != shooter.player_id and p.slot_pos != "GK"]
            assister = self._pick_weighted(
                assister_cands,
                {"AM": 3.2, "CM": 2.8, "LW": 2.6, "RW": 2.6, "LB": 1.8, "RB": 1.8, "DM": 1.5, "ST": 1.3, "CB": 0.6},
                "pas",
            ) if assister_cands else shooter

            self.ball_carrier_id = shooter.player_id
            self.ball_x = 87.0 if attack_dir > 0 else 13.0
            self.ball_y = random.uniform(28.0, 72.0)

            att_team.shots += 1
            shot_quality = max(0.04, min(0.52, 0.12 + (shooter.sho - gk_str) * 0.0045 + (att_str - def_str) * 0.005 + random.uniform(-0.04, 0.09)))
            att_team.xg += shot_quality

            # On target?
            on_target_prob = max(0.28, min(0.68, 0.42 + (shooter.sho - 70) * 0.006))
            if random.random() < on_target_prob:
                att_team.sot += 1
                goal_prob = max(0.07, min(0.36, shot_quality * 1.08 * (1.0 - (gk_str - 75) * 0.010)))
                if random.random() < goal_prob:
                    # GOAL!!
                    att_team.goals += 1
                    shooter.goals += 1
                    shooter.rating = min(10.0, shooter.rating + 1.1)
                    if assister and assister.player_id != shooter.player_id:
                        assister.assists += 1
                        assister.rating = min(10.0, assister.rating + 0.6)
                    # Penalize opposing GK & defenders slightly
                    for dp in def_players:
                        if dp.slot_pos in ("GK", "CB"):
                            dp.rating = max(4.2, dp.rating - 0.35)
                    self.ball_x = 97.5 if attack_dir > 0 else 2.5
                    self.ball_y = random.uniform(44.0, 56.0)
                    event_type = "goal"
                    assist_txt = f"（{assister.name} 送出精准助攻）" if assister and assister.player_id != shooter.player_id else ""
                    event_text = f"⚽ 球进了！！第 {self.minute} 分钟，{att_team.club_name} 的 {shooter.name} 冷静破门{assist_txt}！比分 {self.home.goals}-{self.away.goals}！"
                    self.goal_scorers.append({
                        "minute": self.minute,
                        "side": self.poss_side,
                        "club_id": att_team.club_id,
                        "player_id": shooter.player_id,
                        "player_name": shooter.name,
                        "assist_id": assister.player_id if assister and assister.player_id != shooter.player_id else None,
                        "assist_name": assister.name if assister and assister.player_id != shooter.player_id else None,
                    })
                    self.momentum = 70.0 if self.poss_side == "home" else -70.0
                else:
                    # Saved by GK!
                    gk = next((p for p in def_players if p.slot_pos == "GK"), def_players[0])
                    gk.rating = min(9.8, gk.rating + 0.35)
                    shooter.rating = min(9.5, shooter.rating + 0.1)
                    if random.random() < 0.42:
                        att_team.corners += 1
                        event_type = "corner"
                        event_text = f"🧤 {shooter.name} 禁区内劲射，被 {def_team.club_name} 门将 {gk.name} 飞身扑出底线，获得角球！"
                    else:
                        event_type = "shot_saved"
                        event_text = f"🧤 {shooter.name} 尝试一脚射门，{gk.name} 反应神速将球稳稳没收。"
            else:
                event_type = "shot_missed"
                event_text = f"💨 {assister.name} 传球找到 {shooter.name}，后者起脚打门稍稍偏出立柱！"
        elif roll < chance_prob + foul_prob:
            # Foul / card
            fouler = self._pick_weighted(def_players, {"CB": 2.5, "DM": 2.6, "LB": 2.0, "RB": 2.0, "CM": 1.8, "ST": 0.8}, "phy")
            def_team.fouls += 1
            self.ball_x = random.uniform(30.0, 70.0)
            self.ball_y = random.uniform(18.0, 82.0)
            self.ball_carrier_id = fouler.player_id
            card_roll = random.random()
            if card_roll < 0.24:
                fouler.yellow += 1
                fouler.rating = max(4.0, fouler.rating - 0.35)
                if fouler.yellow >= 2:
                    fouler.red = 1
                    fouler.rating = max(3.5, fouler.rating - 1.2)
                    event_type = "red"
                    event_text = f"🟥 两黄变一红！{def_team.club_name} 的 {fouler.name} 被罚出场！"
                else:
                    event_type = "yellow"
                    event_text = f"🟨 {def_team.club_name} 的 {fouler.name} 战术犯规拉人，吃到一张黄牌。"
            elif card_roll < 0.265:
                fouler.red = 1
                fouler.rating = max(3.5, fouler.rating - 1.5)
                event_type = "red"
                event_text = f"🟥 严重犯规！主裁判直接向 {def_team.club_name} 的 {fouler.name} 出示红牌！"
            else:
                event_type = "foul"
                event_text = f"哨响，{fouler.name} 中场拼抢犯规，{att_team.club_name} 获得任意球。"
        else:
            # Normal midfield buildup / passing / tackle
            carrier = self._pick_weighted(att_players, {"CM": 3.0, "DM": 2.5, "AM": 2.4, "LW": 2.0, "RW": 2.0, "LB": 1.6, "RB": 1.6, "CB": 1.5, "ST": 1.2}, "pas")
            self.ball_carrier_id = carrier.player_id
            zone = random.uniform(38.0, 76.0) if attack_dir > 0 else random.uniform(24.0, 62.0)
            self.ball_x = zone
            self.ball_y = random.uniform(15.0, 85.0)
            carrier.rating = min(9.2, carrier.rating + random.uniform(-0.02, 0.04))
            event_type = "buildup"

        if event_text:
            self.last_event_text = event_text
            self.last_event_type = event_type
            self.events.append({
                "minute": self.minute,
                "type": event_type,
                "side": self.poss_side,
                "text": event_text,
            })

        # Full-time check (minute 90)
        if self.minute >= 90:
            if self.is_knockout and self.home.goals == self.away.goals:
                # Penalty shootout resolution for knockouts!
                h_pen = random.randint(3, 5)
                a_pen = random.randint(3, 5)
                while h_pen == a_pen:
                    h_pen += random.randint(0, 1)
                    a_pen += random.randint(0, 1)
                if h_pen > a_pen:
                    self.home.goals += 1
                    winner_name = self.home.club_name
                else:
                    self.away.goals += 1
                    winner_name = self.away.club_name
                self.events.append({
                    "minute": 90,
                    "type": "fulltime",
                    "side": "neutral",
                    "text": f"🎯 常规时间战平！点球大战 {self.home.club_name} {h_pen}-{a_pen} {self.away.club_name}，{winner_name} 惊险晋级！",
                })
            else:
                self.events.append({
                    "minute": 90,
                    "type": "fulltime",
                    "side": "neutral",
                    "text": f"⏱️ 全场比赛结束！{self.home.club_name} {self.home.goals} - {self.away.goals} {self.away.club_name}。",
                })
            self.finished = True
            self.last_event_type = "fulltime"
            self.last_event_text = self.events[-1]["text"]

        return self.get_state()

    def get_state(self) -> dict:
        hc, ac = self._compute_player_coords()
        tot_ticks = max(1, self.home.poss_ticks + self.away.poss_ticks)
        h_poss = round(100.0 * self.home.poss_ticks / tot_ticks)
        return {
            "match_id": self.match_id,
            "competition": self.competition,
            "match_date": self.match_date,
            "minute": self.minute,
            "finished": self.finished,
            "halftime": self.minute == 45 and self.halftime_paused,
            "player_side": self.player_side,
            "ball": {"x": round(self.ball_x, 1), "y": round(self.ball_y, 1), "poss": self.poss_side, "carrier_id": self.ball_carrier_id},
            "momentum": round(self.momentum, 1),
            "last_event_type": self.last_event_type,
            "last_event_text": self.last_event_text,
            "events": self.events[-40:],
            "goal_scorers": self.goal_scorers,
            "home": {
                "club_id": self.home.club_id,
                "club_name": self.home.club_name,
                "formation": self.home.formation,
                "mentality": self.home.mentality,
                "pressing": self.home.pressing,
                "tempo": self.home.tempo,
                "width": self.home.width,
                "goals": self.home.goals,
                "shots": self.home.shots,
                "sot": self.home.sot,
                "xg": round(self.home.xg, 2),
                "corners": self.home.corners,
                "fouls": self.home.fouls,
                "possession": h_poss,
                "subs_used": self.home.subs_used,
                "max_subs": self.home.max_subs,
                "players": hc,
                "bench": self.home.bench,
            },
            "away": {
                "club_id": self.away.club_id,
                "club_name": self.away.club_name,
                "formation": self.away.formation,
                "mentality": self.away.mentality,
                "pressing": self.away.pressing,
                "tempo": self.away.tempo,
                "width": self.away.width,
                "goals": self.away.goals,
                "shots": self.away.shots,
                "sot": self.away.sot,
                "xg": round(self.away.xg, 2),
                "corners": self.away.corners,
                "fouls": self.away.fouls,
                "possession": 100 - h_poss,
                "subs_used": self.away.subs_used,
                "max_subs": self.away.max_subs,
                "players": ac,
                "bench": self.away.bench,
            },
        }


def quick_simulate_match(home_ovr: float, away_ovr: float, is_knockout: bool = False) -> Tuple[int, int]:
    """Fast Poisson-based match score simulator calibrated to Big 5 football averages."""
    diff = (home_ovr + 1.8) - away_ovr
    lam_h = max(0.35, min(3.8, 1.38 * math.exp(diff * 0.055)))
    lam_a = max(0.28, min(3.4, 1.12 * math.exp(-diff * 0.055)))

    def poisson(lam: float) -> int:
        L = math.exp(-lam)
        k, p = 0, 1.0
        while p > L:
            k += 1
            p *= random.random()
        return min(8, k - 1)

    hg = poisson(lam_h)
    ag = poisson(lam_a)
    if is_knockout and hg == ag:
        if random.random() < (0.5 + diff * 0.015):
            hg += 1
        else:
            ag += 1
    return hg, ag

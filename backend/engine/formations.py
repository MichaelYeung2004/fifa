"""Formations, 2D pitch coordinates, position fit matrix, and Auto-Pick Best XI."""

from typing import Dict, List, Tuple

# Coordinates: x in [0..100] (left=own goal 0, right=opp goal 100), y in [0..100] (top=0, bottom=100)
# Each formation has 11 slots: (slot_label, natural_pos, x, y)
FORMATIONS: Dict[str, List[Tuple[str, str, float, float]]] = {
    "4-3-3": [
        ("GK", "GK", 7, 50),
        ("LB", "LB", 24, 15),
        ("LCB", "CB", 22, 38),
        ("RCB", "CB", 22, 62),
        ("RB", "RB", 24, 85),
        ("DM", "DM", 42, 50),
        ("LCM", "CM", 54, 30),
        ("RCM", "CM", 54, 70),
        ("LW", "LW", 76, 17),
        ("ST", "ST", 82, 50),
        ("RW", "RW", 76, 83),
    ],
    "4-2-3-1": [
        ("GK", "GK", 7, 50),
        ("LB", "LB", 24, 15),
        ("LCB", "CB", 22, 38),
        ("RCB", "CB", 22, 62),
        ("RB", "RB", 24, 85),
        ("LDM", "DM", 42, 36),
        ("RDM", "DM", 42, 64),
        ("LW", "LW", 66, 17),
        ("AM", "AM", 65, 50),
        ("RW", "RW", 66, 83),
        ("ST", "ST", 83, 50),
    ],
    "4-4-2": [
        ("GK", "GK", 7, 50),
        ("LB", "LB", 24, 15),
        ("LCB", "CB", 22, 38),
        ("RCB", "CB", 22, 62),
        ("RB", "RB", 24, 85),
        ("LM", "LW", 52, 16),
        ("LCM", "CM", 48, 39),
        ("RCM", "CM", 48, 61),
        ("RM", "RW", 52, 84),
        ("LST", "ST", 80, 38),
        ("RST", "ST", 80, 62),
    ],
    "3-5-2": [
        ("GK", "GK", 7, 50),
        ("LCB", "CB", 22, 24),
        ("CCB", "CB", 20, 50),
        ("RCB", "CB", 22, 76),
        ("LWB", "LB", 46, 12),
        ("DM", "DM", 41, 50),
        ("LCM", "CM", 55, 32),
        ("RCM", "CM", 55, 68),
        ("RWB", "RB", 46, 88),
        ("LST", "ST", 80, 38),
        ("RST", "ST", 80, 62),
    ],
    "3-4-2-1": [
        ("GK", "GK", 7, 50),
        ("LCB", "CB", 22, 24),
        ("CCB", "CB", 20, 50),
        ("RCB", "CB", 22, 76),
        ("LWB", "LB", 48, 12),
        ("LCM", "CM", 45, 38),
        ("RCM", "CM", 45, 62),
        ("RWB", "RB", 48, 88),
        ("LAM", "AM", 69, 32),
        ("RAM", "AM", 69, 68),
        ("ST", "ST", 83, 50),
    ],
    "4-1-4-1": [
        ("GK", "GK", 7, 50),
        ("LB", "LB", 24, 15),
        ("LCB", "CB", 22, 38),
        ("RCB", "CB", 22, 62),
        ("RB", "RB", 24, 85),
        ("DM", "DM", 39, 50),
        ("LM", "LW", 58, 15),
        ("LCM", "CM", 56, 38),
        ("RCM", "CM", 56, 62),
        ("RM", "RW", 58, 85),
        ("ST", "ST", 82, 50),
    ],
    "5-3-2": [
        ("GK", "GK", 7, 50),
        ("LWB", "LB", 28, 12),
        ("LCB", "CB", 20, 31),
        ("CCB", "CB", 18, 50),
        ("RCB", "CB", 20, 69),
        ("RWB", "RB", 28, 88),
        ("DM", "DM", 44, 50),
        ("LCM", "CM", 54, 31),
        ("RCM", "CM", 54, 69),
        ("LST", "ST", 79, 38),
        ("RST", "ST", 79, 62),
    ],
}

POS_COMPAT = {
    "GK": {"GK": 1.00},
    "CB": {"CB": 1.00, "DM": 0.86, "LB": 0.84, "RB": 0.84, "CM": 0.72},
    "LB": {"LB": 1.00, "RB": 0.88, "CB": 0.84, "LW": 0.82, "DM": 0.78, "CM": 0.74},
    "RB": {"RB": 1.00, "LB": 0.88, "CB": 0.84, "RW": 0.82, "DM": 0.78, "CM": 0.74},
    "DM": {"DM": 1.00, "CM": 0.94, "CB": 0.86, "AM": 0.80, "LB": 0.76, "RB": 0.76},
    "CM": {"CM": 1.00, "DM": 0.94, "AM": 0.92, "LW": 0.80, "RW": 0.80, "LB": 0.74, "RB": 0.74},
    "AM": {"AM": 1.00, "CM": 0.92, "LW": 0.89, "RW": 0.89, "ST": 0.86, "DM": 0.78},
    "LW": {"LW": 1.00, "RW": 0.94, "AM": 0.88, "ST": 0.87, "CM": 0.78, "LB": 0.76},
    "RW": {"RW": 1.00, "LW": 0.94, "AM": 0.88, "ST": 0.87, "CM": 0.78, "RB": 0.76},
    "ST": {"ST": 1.00, "LW": 0.87, "RW": 0.87, "AM": 0.85, "CM": 0.68},
}


def pos_fit(player_pos: str, slot_pos: str) -> float:
    if player_pos == slot_pos:
        return 1.0
    if slot_pos == "GK" or player_pos == "GK":
        return 0.35
    return POS_COMPAT.get(slot_pos, {}).get(player_pos, 0.58)


def auto_pick_lineup(players: List[dict], formation: str = "4-3-3") -> Tuple[List[int], List[int]]:
    """Return (starter_ids[11], bench_ids[<=7]) maximizing effective rating & position fit."""
    slots = FORMATIONS.get(formation, FORMATIONS["4-3-3"])
    available = [p for p in players if not p.get("injured_days", 0) and not p.get("is_youth", 0)]
    if len(available) < 11:
        available = [p for p in players if not p.get("injured_days", 0)]
    if len(available) < 11:
        available = list(players)

    used = set()
    starters: List[int] = []

    # Greedy assignment: GK first, then narrowest natural positions
    order = list(range(len(slots)))
    slot_result = [0] * len(slots)

    for idx in order:
        _, need_pos, _, _ = slots[idx]
        best_p = None
        best_score = -1.0
        for p in available:
            pid = p["player_id"]
            if pid in used:
                continue
            fit = pos_fit(p["pos"], need_pos)
            eff = p["ovr"] * fit * (0.72 + 0.28 * (p.get("fitness", 95) / 100.0))
            if eff > best_score:
                best_score = eff
                best_p = p
        if best_p:
            used.add(best_p["player_id"])
            slot_result[idx] = best_p["player_id"]

    starters = [pid for pid in slot_result if pid]
    remaining = [p for p in available if p["player_id"] not in used]
    remaining.sort(key=lambda p: (1 if p["pos"] == "GK" else 0, p["ovr"]), reverse=True)
    # Pick 1 GK + 6 best outfielders for bench
    bench: List[int] = []
    gks = [p for p in remaining if p["pos"] == "GK"]
    outfield = sorted([p for p in remaining if p["pos"] != "GK"], key=lambda p: p["ovr"], reverse=True)
    if gks:
        bench.append(gks[0]["player_id"])
    for p in outfield[: 7 - len(bench)]:
        bench.append(p["player_id"])
    return starters, bench

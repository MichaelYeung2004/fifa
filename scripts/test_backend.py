import sys
sys.path.insert(0, r"C:\Users\HP\.gemini\antigravity\scratch\football-manager")

from backend.engine.world import (
    ACTIVE_MATCHES,
    advance_until_next_match,
    commit_finished_match,
    create_new_career,
    process_season_rollover,
    start_live_match,
)
from backend.db import get_save_conn, get_save_path

def run():
    # Test 1: 2010 Manchester United (club_id=985)
    r2010 = create_new_career(2010, 985, "Alex Test")
    sid = r2010["save_id"]
    print("Created 2010 save:", r2010)
    c = get_save_conn(sid)
    mb = c.execute("SELECT name, ovr, is_youth FROM players WHERE name LIKE '%Mbapp%'").fetchall()
    rn = c.execute("SELECT name, ovr, club_id FROM players WHERE name LIKE '%Wayne Rooney%'").fetchall()
    tot_p = c.execute("SELECT COUNT(*) FROM players").fetchone()[0]
    print("2010 total active players:", tot_p)
    print("  Mbappe in 2010 (expect EMPTY):", [dict(x) for x in mb])
    print("  Rooney in 2010:", [dict(x) for x in rn])
    assert len(mb) == 0, "Mbappe must NOT exist in 2010!"
    assert len(rn) >= 1, "Rooney must exist in 2010!"
    c.close()

    # Test 2: Advance to matchday & play 2D live match!
    adv = advance_until_next_match(sid, max_days=60)
    print("Advanced to:", adv["status"], adv["current_date"], adv["next_match"]["home_name"], "vs", adv["next_match"]["away_name"])
    mid = adv["next_match"]["match_id"]
    start_live_match(sid, mid)
    sess = ACTIVE_MATCHES[(sid, mid)]
    sess.apply_shout(sess.player_side, "encourage")
    for _ in range(95):
        if sess.finished:
            break
        sess.step_minute()
    fin = commit_finished_match(sid, mid)
    print("2D Match result:", fin["home"]["club_name"], fin["home"]["goals"], "-", fin["away"]["goals"], fin["away"]["club_name"], "| events:", len(fin["events"]))

    # Test 3: Season rollovers 2010 -> 2011 -> 2012 -> 2013 (Mbappe enters Monaco U19 in 2013!)
    roll1 = process_season_rollover(sid)
    roll2 = process_season_rollover(sid)
    roll3 = process_season_rollover(sid)
    print("Rolled to 2013! New youth count:", roll3["new_youth_count"])
    print("  Top 2013 wonderkids:", roll3["notable_wonderkids"][:5])
    c = get_save_conn(sid)
    mb13 = c.execute(
        "SELECT p.name, p.ovr, p.potential, p.is_youth, c.name as cname FROM players p LEFT JOIN clubs c ON p.club_id=c.club_id WHERE p.name LIKE '%Mbapp%'"
    ).fetchall()
    print("  Mbappe in 2013 after 3 seasons:", [dict(x) for x in mb13])
    assert len(mb13) >= 1, "Mbappe MUST emerge in 2013 youth intake!"
    c.close()

    # Test 4: Verify dynamic finance divergence (simulate Brentford winning UCL vs Man Utd relegated!)
    c = get_save_conn(sid)
    c.execute("UPDATE clubs SET ucl_status = 'WINNER' WHERE club_id = 985")
    c.commit()
    c.close()
    roll_ucl = process_season_rollover(sid)
    print("After UCL win, Man Utd budget report:", roll_ucl["finance_report"])
    assert roll_ucl["finance_report"]["new_budget"] > roll_ucl["finance_report"]["hist_base_budget"], "UCL winner should be richer than historical baseline!"

    get_save_path(sid).unlink()
    print("ALL BACKEND ENGINE TESTS PASSED 100%!")

if __name__ == "__main__":
    run()

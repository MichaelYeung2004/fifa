/**
 * Complete Client-Side PitchChronicle Football Manager Engine.
 * Runs 100% in the browser (GitHub Pages compatible!) using:
 * - Gzip-compressed real 2010-2025 Transfermarkt + OpenFootball dataset (86,651 real players)
 * - IndexedDB save persistence
 * - Exact historical youth emergence, dynamic player growth, dynamic club finances,
 *   transfer negotiations, weekly training, real schedules, UCL/Cup, and 2D Live Match Engine!
 */

import { FORMATIONS, autoPickLineup } from './formations';
import { fetchGzipJson, idbDeleteSave, idbGetSave, idbListSaves, idbPutSave } from './idbStore';
import { LiveMatchSession, MENTALITY_LABELS, buildTeamMatchState, quickSimulateMatch } from './matchSim';

const BIG5_CODES = ['GB1', 'ES1', 'IT1', 'L1', 'FR1'];
const SECOND_TIER_MAP: Record<string, string> = {
  GB1: 'GB2',
  ES1: 'ES2',
  IT1: 'IT2',
  L1: 'L2',
  FR1: 'FR2',
};
const CUP_NAMES: Record<string, string> = {
  GB1: '英格兰足总杯',
  GB2: '英格兰足总杯',
  ES1: '西班牙国王杯',
  ES2: '西班牙国王杯',
  IT1: '意大利杯',
  IT2: '意大利杯',
  L1: '德国杯',
  L2: '德国杯',
  FR1: '法国杯',
  FR2: '法国杯',
};

export const TRAINING_FOCUSES: Record<string, { name: string; attrs: string[]; growth: number; fatigue: number }> = {
  balanced: { name: '均衡综合训练', attrs: ['pac', 'sho', 'pas', 'dri', 'def', 'phy'], growth: 1.0, fatigue: 1.0 },
  attacking: { name: '进攻与终结', attrs: ['sho', 'dri', 'pac'], growth: 1.15, fatigue: 1.1 },
  playmaking: { name: '传控与组织', attrs: ['pas', 'dri'], growth: 1.12, fatigue: 0.95 },
  defending: { name: '防守与站位', attrs: ['def', 'phy'], growth: 1.15, fatigue: 1.15 },
  physical: { name: '体能与高位逼抢', attrs: ['pac', 'phy'], growth: 1.1, fatigue: 1.4 },
  youth: { name: '青训重点打磨', attrs: ['pac', 'sho', 'pas', 'dri'], growth: 1.35, fatigue: 1.05 },
  recovery: { name: '恢复与理疗', attrs: [], growth: 0.3, fatigue: 0.35 },
};

// In-memory active save cache + live match sessions
const saveCache = new Map<string, any>();
const activeMatches = new Map<string, LiveMatchSession>();

function fmtEurLocal(val: number): string {
  if (Math.abs(val) >= 1e8) return `€${(val / 1e6).toFixed(0)}M`;
  if (Math.abs(val) >= 1e6) return `€${(val / 1e6).toFixed(1)}M`;
  if (Math.abs(val) >= 1e3) return `€${(val / 1e3).toFixed(0)}K`;
  return `€${Math.round(val)}`;
}

function calcWage(mv: number, ovr: number): number {
  const base = Math.max(1500, Math.round((mv / 1e6) * 2600 + Math.max(0, ovr - 65) * 1400));
  return Math.min(450000, base);
}

function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function dayOfWeek(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 1 = Monday
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function generateBerger(clubIds: number[], season: number, comp: string, nextMid: () => number): any[] {
  const teams: (number | null)[] = shuffle(clubIds);
  if (teams.length % 2 === 1) teams.push(null);
  const n = teams.length;
  const half = n / 2;
  const arr = [...teams];
  const rounds: [number, number][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [number, number][] = [];
    for (let i = 0; i < half; i++) {
      const t1 = arr[i];
      const t2 = arr[n - 1 - i];
      if (t1 !== null && t2 !== null) {
        pairs.push(r % 2 === 0 ? [t1, t2] : [t2, t1]);
      }
    }
    rounds.push(pairs);
    const last = arr.pop()!;
    arr.splice(1, 0, last);
  }
  const allRounds = [...rounds, ...rounds.map((rd) => rd.map(([a, b]) => [b, a] as [number, number]))];
  const startDt = new Date(Date.UTC(season, 7, 16));
  const endDt = new Date(Date.UTC(season + 1, 4, 19));
  const totalDays = Math.round((endDt.getTime() - startDt.getTime()) / 86400000);
  const out: any[] = [];
  allRounds.forEach((pairs, idx) => {
    const frac = idx / Math.max(1, allRounds.length - 1);
    const dt = new Date(startDt.getTime() + Math.round(frac * totalDays) * 86400000);
    const ds = dt.toISOString().slice(0, 10);
    for (const [h, a] of pairs) {
      out.push({
        match_id: nextMid(),
        season,
        competition: comp,
        round_label: `第 ${idx + 1} 轮`,
        round_num: idx + 1,
        match_date: ds,
        home_club_id: h,
        away_club_id: a,
        is_knockout: 0,
        played: 0,
        home_goals: 0,
        away_goals: 0,
        scorers: [],
      });
    }
  });
  return out;
}

function generateCupR16(clubIds: number[], season: number, comp: string, label: string, dateStr: string, nextMid: () => number): any[] {
  const pool = shuffle(clubIds).slice(0, 16);
  if (pool.length < 16) return [];
  const out: any[] = [];
  for (let i = 0; i < 16; i += 2) {
    out.push({
      match_id: nextMid(),
      season,
      competition: comp,
      round_label: `${label} 16强`,
      round_num: 1,
      match_date: dateStr,
      home_club_id: pool[i],
      away_club_id: pool[i + 1],
      is_knockout: 1,
      played: 0,
      home_goals: 0,
      away_goals: 0,
      scorers: [],
    });
  }
  return out;
}

async function loadSave(saveId: string): Promise<any> {
  if (saveCache.has(saveId)) return saveCache.get(saveId);
  const s = await idbGetSave(saveId);
  if (!s) throw new Error(`Save ${saveId} not found`);
  saveCache.set(saveId, s);
  return s;
}

async function persistSave(save: any): Promise<void> {
  saveCache.set(save.save_id, save);
  await idbPutSave(save);
}

function addInbox(save: any, msg_date: string, category: string, title: string, body: string) {
  save.next_msg_id = (save.next_msg_id || 1) + 1;
  save.inbox.unshift({ msg_id: save.next_msg_id, msg_date, category, title, body, is_read: 0 });
  if (save.inbox.length > 60) save.inbox.length = 60;
}

function ensureClubLineup(save: any, clubId: number) {
  const club = save.clubs[String(clubId)];
  if (!club) return { formation: '4-3-3', tactics: { mentality: 0, pressing: 1, tempo: 1, width: 1 }, starters: [], bench: [] };
  const formation = club.formation || '4-3-3';
  const tactics = club.tactics || { mentality: 0, pressing: 1, tempo: 1, width: 1 };
  const squad = save.players.filter((p: any) => p.club_id === clubId && !p.retired);
  const byId = new Map<number, any>(squad.map((p: any) => [p.player_id, p]));

  let starters = (club.lineup?.starters || []).map((id: number) => byId.get(id)).filter((p: any) => p && !p.injured_days);
  const stSet = new Set(starters.map((p: any) => p.player_id));
  let bench = (club.lineup?.bench || []).map((id: number) => byId.get(id)).filter((p: any) => p && !p.injured_days && !stSet.has(p.player_id));

  if (starters.length < 11) {
    const picked = autoPickLineup(squad, formation);
    starters = picked.starters.map((id) => byId.get(id)).filter(Boolean);
    bench = picked.bench.map((id) => byId.get(id)).filter(Boolean);
    club.lineup = { starters: picked.starters, bench: picked.bench };
  }
  return { formation, tactics, starters, bench };
}

function computeStandings(save: any, leagueCode: string, season: number): any[] {
  const table = new Map<number, any>();
  for (const c of Object.values(save.clubs) as any[]) {
    if (c.league_code === leagueCode) {
      table.set(c.club_id, {
        club_id: c.club_id,
        name: c.name,
        logo_url: c.logo_url,
        reputation: c.reputation,
        p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: 0, pts: 0,
        form: [] as string[],
      });
    }
  }
  for (const m of save.fixtures) {
    if (m.season !== season || m.competition !== leagueCode || !m.played) continue;
    const th = table.get(m.home_club_id);
    const ta = table.get(m.away_club_id);
    if (!th || !ta) continue;
    th.p++; ta.p++;
    th.gf += m.home_goals; th.ga += m.away_goals;
    ta.gf += m.away_goals; ta.ga += m.home_goals;
    if (m.home_goals > m.away_goals) {
      th.w++; th.pts += 3; th.form.push('W');
      ta.l++; ta.form.push('L');
    } else if (m.home_goals < m.away_goals) {
      ta.w++; ta.pts += 3; ta.form.push('W');
      th.l++; th.form.push('L');
    } else {
      th.d++; th.pts += 1; th.form.push('D');
      ta.d++; ta.pts += 1; ta.form.push('D');
    }
  }
  const rows = Array.from(table.values());
  for (const r of rows) {
    r.gd = r.gf - r.ga;
    r.form = r.form.slice(-5);
  }
  rows.sort((a, b) => (b.pts - a.pts) || (b.gd - a.gd) || (b.gf - a.gf) || (b.reputation - a.reputation));
  rows.forEach((r, i) => { r.rank = i + 1; });
  return rows;
}

function advanceKnockoutIfReady(save: any, season: number, comp: string) {
  const compMatches = save.fixtures.filter((f: any) => f.season === season && f.competition === comp);
  if (!compMatches.length) return;
  const maxR = Math.max(...compMatches.map((f: any) => f.round_num));
  if (maxR >= 4) return;
  const curRound = compMatches.filter((f: any) => f.round_num === maxR);
  if (curRound.some((f: any) => !f.played)) return;

  const winners = curRound.map((m: any) => (m.home_goals >= m.away_goals ? m.home_club_id : m.away_club_id));
  if (winners.length < 2) return;
  const nextR = maxR + 1;
  const stageNames: Record<number, string> = { 2: '8强', 3: '半决赛', 4: '决赛' };
  const uclStMap: Record<number, string> = { 2: 'QF', 3: 'SF', 4: 'FINAL' };
  const dates: Record<number, string> =
    comp === 'UCL'
      ? { 2: `${season + 1}-02-18`, 3: `${season + 1}-04-15`, 4: `${season + 1}-05-28` }
      : { 2: `${season + 1}-02-26`, 3: `${season + 1}-04-05`, 4: `${season + 1}-05-24` };
  let rdate = dates[nextR] || `${season + 1}-05-25`;
  if (rdate <= save.meta.current_date) rdate = addDays(save.meta.current_date, 10);

  if (comp === 'UCL') {
    for (const wid of winners) {
      if (save.clubs[String(wid)]) save.clubs[String(wid)].ucl_status = uclStMap[nextR];
    }
  }
  const prefix = comp === 'UCL' ? '欧冠' : '国内杯赛';
  for (let i = 0; i < winners.length - 1; i += 2) {
    save.next_match_id += 1;
    save.fixtures.push({
      match_id: save.next_match_id,
      season,
      competition: comp,
      round_label: `${prefix} ${stageNames[nextR]}`,
      round_num: nextR,
      match_date: rdate,
      home_club_id: winners[i],
      away_club_id: winners[i + 1],
      is_knockout: 1,
      played: 0,
      home_goals: 0,
      away_goals: 0,
      scorers: [],
    });
  }
}

function recordFinalTrophy(save: any, m: any) {
  if (m.round_num !== 4) return;
  const winnerId = m.home_goals >= m.away_goals ? m.home_club_id : m.away_club_id;
  const loserId = m.home_goals >= m.away_goals ? m.away_club_id : m.home_club_id;
  const wClub = save.clubs[String(winnerId)];
  const lClub = save.clubs[String(loserId)];
  if (!wClub) return;

  if (m.competition === 'UCL') {
    wClub.ucl_status = 'WINNER';
    wClub.titles_ucl = (wClub.titles_ucl || 0) + 1;
    wClub.season_prize_money = (wClub.season_prize_money || 0) + 115_000_000;
    if (lClub) {
      lClub.ucl_status = 'RUNNER_UP';
      lClub.season_prize_money = (lClub.season_prize_money || 0) + 72_000_000;
    }
    addInbox(
      save, m.match_date, 'trophy',
      `🏆 欧冠冠军诞生！${wClub.name} 捧起大耳朵杯！`,
      `${wClub.name} 在欧冠决赛中力克对手夺冠！冠军奖金 €115M 将计入俱乐部财政，并在下赛季大幅提升商业赞助与转会预算！`
    );
  } else if (m.competition === 'CUP') {
    wClub.titles_cup = (wClub.titles_cup || 0) + 1;
    wClub.season_prize_money = (wClub.season_prize_money || 0) + 12_000_000;
    addInbox(save, m.match_date, 'trophy', `🏆 国内杯赛夺冠！${wClub.name} 问鼎冠军！`, `${wClub.name} 赢得国内杯赛冠军，斩获 €12M 冠军奖金！`);
  }
}

function simAiFixture(save: any, m: any, ovrCache: Map<number, number>, attCache: Map<number, any[]>) {
  const getOvr = (cid: number) => {
    if (ovrCache.has(cid)) return ovrCache.get(cid)!;
    const ps = save.players.filter((p: any) => p.club_id === cid && !p.retired && !p.is_youth).sort((a: any, b: any) => b.ovr - a.ovr).slice(0, 11);
    const val = ps.length ? ps.reduce((s: number, p: any) => s + p.ovr, 0) / ps.length : 66;
    ovrCache.set(cid, val);
    return val;
  };
  const getAtts = (cid: number) => {
    if (attCache.has(cid)) return attCache.get(cid)!;
    const ps = save.players
      .filter((p: any) => p.club_id === cid && !p.retired && !p.is_youth)
      .sort((a: any, b: any) => {
        const aA = ['ST', 'LW', 'RW', 'AM'].includes(a.pos) ? 1 : 0;
        const bA = ['ST', 'LW', 'RW', 'AM'].includes(b.pos) ? 1 : 0;
        return bA - aA || b.ovr - a.ovr;
      })
      .slice(0, 6);
    attCache.set(cid, ps);
    return ps;
  };

  const [hg, ag] = quickSimulateMatch(getOvr(m.home_club_id), getOvr(m.away_club_id), Boolean(m.is_knockout));
  m.played = 1;
  m.home_goals = hg;
  m.away_goals = ag;
  m.scorers = [];

  for (const [cid, gc, side] of [[m.home_club_id, hg, 'home'], [m.away_club_id, ag, 'away']] as [number, number, string][]) {
    if (gc <= 0) continue;
    const atts = getAtts(cid);
    if (!atts.length) continue;
    for (let g = 0; g < gc; g++) {
      const sc = atts[Math.floor(Math.random() * Math.min(4, atts.length))];
      sc.season_goals = (sc.season_goals || 0) + 1;
      m.scorers.push({ minute: 5 + Math.floor(Math.random() * 83), side, club_id: cid, player_id: sc.player_id, player_name: sc.name });
      if (atts.length > 1 && Math.random() < 0.7) {
        const ass = atts.find((x: any) => x.player_id !== sc.player_id);
        if (ass) ass.season_assists = (ass.season_assists || 0) + 1;
      }
    }
  }
  if (m.competition === 'UCL' || m.competition === 'CUP') recordFinalTrophy(save, m);
}

function applyWeeklyTraining(save: any, curDate: string) {
  const myCid = Number(save.meta.player_club_id);
  const season = Number(save.meta.current_season);
  const plan = save.training_plan || { team_focus: 'balanced', intensity: 'normal', coach_level: 3 };
  const focus = TRAINING_FOCUSES[plan.team_focus] || TRAINING_FOCUSES.balanced;
  const intMult = plan.intensity === 'light' ? 0.65 : plan.intensity === 'high' ? 1.42 : 1.0;
  const fatMult = plan.intensity === 'light' ? 0.5 : plan.intensity === 'high' ? 1.55 : 1.0;
  const month = Number(curDate.slice(5, 7));

  for (const p of save.players) {
    if (p.retired) continue;
    if (p.injured_days > 0) p.injured_days = Math.max(0, p.injured_days - 7);
    if (p.club_id !== myCid) {
      p.fitness = Math.min(100, (p.fitness ?? 95) + 14);
      continue;
    }
    const age = season - p.birth_year;
    p.fitness = Math.max(55, Math.min(100, (p.fitness ?? 95) + (16 - 7.5 * focus.fatigue * fatMult)));
    if (p.injured_days === 0 && plan.intensity === 'high' && p.fitness < 72) {
      if (Math.random() < 0.015 * ((p.injury_proneness || 6) / 8)) {
        p.injured_days = 10 + Math.floor(Math.random() * 18);
        addInbox(save, curDate, 'medical', `🏥 训练伤病：${p.name} 肌肉拉伤`, `由于高强度训练负荷过大，${p.name} 拉伤预计缺阵 ${p.injured_days} 天。`);
      }
    }

    const headroom = Math.max(0, p.potential - p.ovr);
    const avgRat = p.season_rating_cnt > 0 ? p.season_rating_sum / p.season_rating_cnt : 6.6;
    const ind = p.individual_focus || '';
    let wDelta = 0;
    if (p.injured_days === 0) {
      let ageF = age <= 21 ? 1.45 : age <= 26 ? 1.0 : age <= 30 ? 0.45 : -0.15;
      if (plan.team_focus === 'youth' && age <= 21) ageF *= 1.4;
      const perfF = (avgRat - 6.5) * 0.14;
      const morF = ((p.morale ?? 75) - 70) / 180;
      const ptB = p.season_apps >= 5 ? 0.05 : age <= 23 && !p.is_youth && month >= 11 ? -0.03 : 0;
      let raw = 0.045 * ageF * focus.growth * intMult + perfF * 0.25 + morF * 0.05 + ptB + (ind ? 0.06 : 0);
      if (p.dynamic_delta >= 6.5 && raw > 0) raw *= 0.2;
      else if (headroom <= 0 && raw > 0) raw *= 0.35;
      wDelta = Math.max(-0.18, Math.min(0.24, raw));
    } else {
      wDelta = -0.05;
    }

    p.dynamic_delta = Math.max(-8, Math.min(9, (p.dynamic_delta || 0) + wDelta));
    p.ovr = Math.max(45, Math.min(99, Math.round(p.base_ovr + p.dynamic_delta)));
    const targets = new Set(focus.attrs);
    if (ind) targets.add(ind);
    for (const a of targets) {
      const dk = `d_${a}`;
      const oldD = p[dk] || 0;
      const newD = Math.max(-8, Math.min(10, oldD + wDelta * (a === ind ? 1.35 : 0.85)));
      p[dk] = newD;
      p[a] = Math.max(25, Math.min(99, Math.round(p[a] + (Math.round(newD) - Math.round(oldD)))));
    }
  }
}

function maybeGenerateAiOffer(save: any, curDate: string) {
  const m = Number(curDate.slice(5, 7));
  if (![7, 8, 1].includes(m) || Math.random() > 0.22) return;
  const myCid = Number(save.meta.player_club_id);
  const pending = save.transfer_offers.filter((o: any) => o.status === 'PENDING');
  if (pending.length >= 3) return;
  const cands = save.players
    .filter((p: any) => p.club_id === myCid && !p.retired && !p.is_youth)
    .sort((a: any, b: any) => (b.transfer_listed - a.transfer_listed) || (b.ovr - a.ovr))
    .slice(0, 6);
  if (!cands.length) return;
  const target = cands[Math.floor(Math.random() * Math.min(4, cands.length))];
  const buyers = (Object.values(save.clubs) as any[]).filter(
    (c) => c.club_id !== myCid && BIG5_CODES.includes(c.league_code) && c.transfer_budget >= target.market_value * 0.75
  );
  if (!buyers.length) return;
  const buyer = buyers[Math.floor(Math.random() * buyers.length)];
  const fee = Math.min(Math.round(buyer.transfer_budget * 0.9), Math.round(target.market_value * (0.92 + Math.random() * 0.36)));
  if (fee < 500_000) return;

  save.next_offer_id = (save.next_offer_id || 0) + 1;
  save.transfer_offers.unshift({
    offer_id: save.next_offer_id,
    created_date: curDate,
    player_id: target.player_id,
    player_name: target.name,
    from_club_id: buyer.club_id,
    from_club_name: buyer.name,
    to_club_id: myCid,
    fee,
    status: 'PENDING',
  });
  addInbox(
    save, curDate, 'transfer',
    `💰 转会报价：${buyer.name} 报价求购 ${target.name}`,
    `${buyer.name} 正式提交了一份 ${fmtEurLocal(fee)} 的报价求购 ${target.name}（当前身价 ${fmtEurLocal(target.market_value)}）。请前往「转会市场」处理。`
  );
}

// -------------------- Public API matching Backend Contract --------------------

export const localApi = {
  async getSeasons() {
    const meta = await fetchGzipJson('meta.json.gz');
    return {
      seasons: meta.seasons,
      leagues: meta.leagues,
      big5_codes: BIG5_CODES,
      total_players: meta.total_players,
      total_clubs: meta.total_clubs,
    };
  },

  async getClubs(season: number, league: string) {
    const meta = await fetchGzipJson('meta.json.gz');
    const clubs = meta.club_seasons
      .filter((r: any[]) => r[1] === season && r[2] === league)
      .map((r: any[]) => {
        const cinfo = meta.clubs[String(r[0])] || [`Club ${r[0]}`, '', '', ''];
        return {
          club_id: r[0],
          name: cinfo[0],
          country: cinfo[1],
          logo_url: cinfo[2],
          league_code: r[2],
          hist_rank: r[3],
          hist_manager: r[4],
          transfer_budget: r[5],
          wage_budget_weekly: r[6],
          balance: r[7],
          tv_revenue: r[8],
          reputation: r[9],
          xi_ovr: r[10],
          stars: (r[11] || []).map((s: any[]) => ({ name: s[0], pos: s[1], base_ovr: s[2] })),
        };
      })
      .sort((a: any, b: any) => b.reputation - a.reputation || a.hist_rank - b.hist_rank);
    return { season, league, clubs };
  },

  async getSaves() {
    const all = await idbListSaves();
    const saves = all
      .map((s) => {
        const cid = Number(s.meta.player_club_id);
        const club = s.clubs[String(cid)];
        return {
          save_id: s.save_id,
          manager_name: s.meta.manager_name,
          club_id: cid,
          club_name: club?.name || 'Unknown',
          league_code: club?.league_code || 'GB1',
          season: Number(s.meta.current_season),
          start_season: Number(s.meta.start_season),
          current_date: s.meta.current_date,
          transfer_budget: club?.transfer_budget || 0,
          reputation: club?.reputation || 75,
          updated_at: s.updated_at || 0,
        };
      })
      .sort((a, b) => b.updated_at - a.updated_at);
    return { saves };
  },

  async createSave(season: number, clubId: number, managerName: string) {
    const [meta, core, snap, fixAll] = await Promise.all([
      fetchGzipJson('meta.json.gz'),
      fetchGzipJson('players_core.json.gz'),
      fetchGzipJson(`season_${season}.json.gz`),
      fetchGzipJson('fixtures.json.gz'),
    ]);

    const chosenCs = meta.club_seasons.find((r: any[]) => r[0] === clubId && r[1] === season);
    if (!chosenCs) throw new Error(`Club ${clubId} not found in season ${season}`);

    const clubs: Record<string, any> = {};
    for (const r of meta.club_seasons) {
      if (r[1] !== season) continue;
      const cid = r[0];
      const ci = meta.clubs[String(cid)] || [`Club ${cid}`, '', '', ''];
      const tv = r[8];
      const comm = Math.max(2_000_000, Math.round(tv * (0.55 + (r[9] - 65) * 0.025)));
      const matchday = Math.max(1_500_000, Math.round(tv * 0.25));
      clubs[String(cid)] = {
        club_id: cid, name: ci[0], country: ci[1], logo_url: ci[2], league_code: r[2],
        reputation: r[9], transfer_budget: r[5], wage_budget_weekly: r[6], balance: r[7],
        tv_revenue: tv, commercial_revenue: comm, matchday_revenue: matchday, hist_base_budget: r[5],
        season_transfer_spend: 0, season_transfer_income: 0, season_prize_money: 0,
        formation: '4-3-3', tactics: { mentality: 0, pressing: 1, tempo: 1, width: 1 }, lineup: { starters: [], bench: [] },
        ucl_status: 'NONE', titles_league: 0, titles_ucl: 0, titles_cup: 0,
      };
    }

    // Add all other global clubs from meta.clubs
    for (const [cidStr, ci] of Object.entries(meta.clubs) as [string, any[]][]) {
      if (!clubs[cidStr]) {
        const cid = Number(cidStr);
        clubs[cidStr] = {
          club_id: cid, name: ci[0], country: ci[1] || 'Other', logo_url: ci[2] || '', league_code: 'OTHER',
          reputation: 62, transfer_budget: 12_000_000, wage_budget_weekly: 120_000, balance: 18_000_000,
          tv_revenue: 8_000_000, commercial_revenue: 5_000_000, matchday_revenue: 3_000_000, hist_base_budget: 12_000_000,
          season_transfer_spend: 0, season_transfer_income: 0, season_prize_money: 0,
          formation: '4-3-3', tactics: { mentality: 0, pressing: 1, tempo: 1, width: 1 }, lineup: { starters: [], bench: [] },
          ucl_status: 'NONE', titles_league: 0, titles_ucl: 0, titles_cup: 0,
        };
      }
    }
    clubs['0'] = {
      club_id: 0, name: '自由球员', country: 'World', logo_url: '', league_code: 'FREE',
      reputation: 50, transfer_budget: 0, wage_budget_weekly: 0, balance: 0,
      tv_revenue: 0, commercial_revenue: 0, matchday_revenue: 0, hist_base_budget: 0,
      season_transfer_spend: 0, season_transfer_income: 0, season_prize_money: 0,
      ucl_status: 'NONE', titles_league: 0, titles_ucl: 0, titles_cup: 0,
    };

    const coreMap = new Map<number, any[]>();
    for (const r of core.rows) coreMap.set(r[0], r);

    const players: any[] = [];
    for (const s of snap) {
      const pid = s[0];
      const cm = coreMap.get(pid);
      if (!cm || cm[7] > season) continue; // Strictly youth_entry_season <= season!
      const cid = clubs[String(s[1])] ? s[1] : 0;
      const mv = Math.max(50_000, (s[10] || 100) * 1000);
      const ovr = s[3];
      players.push({
        player_id: pid,
        name: cm[1],
        birth_year: cm[2],
        pos: core.pos[cm[3]] || 'ST',
        height: cm[4],
        nationality: core.nats[cm[5]] || 'Other',
        injury_proneness: cm[6],
        youth_entry_season: cm[7],
        potential: cm[9],
        club_id: cid,
        is_youth: s[2],
        base_ovr: ovr,
        dynamic_delta: 0,
        ovr,
        pac: s[4], sho: s[5], pas: s[6], dri: s[7], def: s[8], phy: s[9],
        d_pac: 0, d_sho: 0, d_pas: 0, d_dri: 0, d_def: 0, d_phy: 0,
        market_value: mv,
        wage: calcWage(mv, ovr),
        contract_until: season + 2 + (pid % 4),
        fitness: 96,
        morale: 76,
        injured_days: 0,
        transfer_listed: 0,
        individual_focus: '',
        season_apps: 0,
        season_starts: 0,
        season_goals: 0,
        season_assists: 0,
        season_rating_sum: 0,
        season_rating_cnt: 0,
        retired: 0,
      });
    }

    let mid = 0;
    const nextMid = () => ++mid;
    const fixtures: any[] = [];
    for (const f of fixAll[String(season)] || []) {
      fixtures.push({
        match_id: nextMid(),
        season,
        competition: f[0],
        round_label: `第 ${f[1]} 轮`,
        round_num: f[1],
        match_date: f[2],
        home_club_id: f[3],
        away_club_id: f[4],
        is_knockout: 0,
        played: 0,
        home_goals: 0,
        away_goals: 0,
        scorers: [],
      });
    }

    // 2nd tier Berger schedules
    for (const sec of Object.values(SECOND_TIER_MAP)) {
      const secClubs = (Object.values(clubs) as any[]).filter((c) => c.league_code === sec).map((c) => c.club_id);
      if (secClubs.length >= 12) fixtures.push(...generateBerger(secClubs, season, sec, nextMid));
    }

    // UCL Top 16
    const uclClubs: number[] = [];
    for (const [lg, sp] of [['GB1', 4], ['ES1', 4], ['IT1', 3], ['L1', 3], ['FR1', 2]] as [string, number][]) {
      const top = meta.club_seasons
        .filter((r: any[]) => r[1] === season && r[2] === lg)
        .sort((a: any[], b: any[]) => a[3] - b[3])
        .slice(0, sp)
        .map((r: any[]) => r[0]);
      uclClubs.push(...top);
    }
    uclClubs.forEach((id) => { if (clubs[String(id)]) clubs[String(id)].ucl_status = 'R16'; });
    fixtures.push(...generateCupR16(uclClubs, season, 'UCL', '欧冠', `${season}-10-22`, nextMid));

    // Domestic Cup
    const myClub = clubs[String(clubId)];
    const cupPool = (Object.values(clubs) as any[])
      .filter((c) => c.league_code === myClub.league_code)
      .sort((a, b) => b.reputation - a.reputation)
      .slice(0, 16)
      .map((c) => c.club_id);
    if (!cupPool.includes(clubId) && cupPool.length) cupPool[cupPool.length - 1] = clubId;
    fixtures.push(...generateCupR16(cupPool, season, 'CUP', CUP_NAMES[myClub.league_code] || '国内杯赛', `${season + 1}-01-11`, nextMid));

    const saveId = `save_${season}_${clubId}_${Math.random().toString(36).slice(2, 8)}`;
    const startDate = `${season}-07-01`;
    const save: any = {
      save_id: saveId,
      updated_at: Date.now(),
      next_match_id: mid,
      next_msg_id: 0,
      next_offer_id: 0,
      next_transfer_id: 0,
      meta: {
        save_id: saveId,
        manager_name: managerName || '主教练',
        player_club_id: String(clubId),
        start_season: String(season),
        current_season: String(season),
        current_date: startDate,
        season_finished: '0',
      },
      training_plan: { team_focus: 'balanced', intensity: 'normal', coach_level: 3 },
      clubs,
      players,
      fixtures,
      transfers: [],
      transfer_offers: [],
      inbox: [],
      finance_history: [
        {
          season,
          league_code: myClub.league_code,
          league_rank: 0,
          ucl_result: myClub.ucl_status,
          transfer_budget: myClub.transfer_budget,
          hist_base_budget: myClub.hist_base_budget,
          balance: myClub.balance,
          tv_revenue: myClub.tv_revenue,
          commercial_revenue: myClub.commercial_revenue,
          prize_money: 0,
          reputation: myClub.reputation,
        },
      ],
    };

    ensureClubLineup(save, clubId);
    const firstCnt = players.filter((p) => p.club_id === clubId && !p.is_youth).length;
    const youthCnt = players.filter((p) => p.club_id === clubId && p.is_youth).length;
    addInbox(
      save, startDate, 'board',
      `欢迎执教 ${myClub.name}（${season}/${String(season + 1).slice(-2)} 赛季）！`,
      `董事会正式任命 ${managerName} 为 ${myClub.name} 主教练。\n本赛季历史真实转会预算：${fmtEurLocal(myClub.transfer_budget)}，周薪预算：${fmtEurLocal(myClub.wage_budget_weekly)}/周。\n一线队现有 ${firstCnt} 名球员，青训梯队 ${youthCnt} 名小将。`
    );
    addInbox(
      save, startDate, 'scout',
      `球探报告：${season} 年转会市场已开启`,
      `全球真实数据库已同步至 ${season} 年夏窗（共 ${players.length.toLocaleString()} 名真实活跃球员）。尚未到青训年龄的未来巨星将在其真实年份陆续涌现！`
    );

    await persistSave(save);
    return { save_id: saveId, club_name: myClub.name, season, current_date: startDate };
  },

  async deleteSave(saveId: string) {
    saveCache.delete(saveId);
    await idbDeleteSave(saveId);
    return { deleted: true };
  },

  async getDashboard(saveId: string) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const club = save.clubs[String(cid)];
    const standings = computeStandings(save, club.league_code, season);
    const myStanding = standings.find((s) => s.club_id === cid) || null;

    const enrichFix = (f: any) => ({
      ...f,
      home_name: save.clubs[String(f.home_club_id)]?.name || 'Home',
      away_name: save.clubs[String(f.away_club_id)]?.name || 'Away',
    });

    const myUnplayed = save.fixtures
      .filter((f: any) => f.season === season && !f.played && (f.home_club_id === cid || f.away_club_id === cid))
      .sort((a: any, b: any) => a.match_date.localeCompare(b.match_date) || a.match_id - b.match_id);
    const myPlayed = save.fixtures
      .filter((f: any) => f.season === season && f.played && (f.home_club_id === cid || f.away_club_id === cid))
      .sort((a: any, b: any) => b.match_date.localeCompare(a.match_date) || b.match_id - a.match_id);

    const mySquad = save.players.filter((p: any) => p.club_id === cid && !p.retired);
    const first = mySquad.filter((p: any) => !p.is_youth).sort((a: any, b: any) => b.ovr - a.ovr);
    const youthCnt = mySquad.length - first.length;

    return {
      meta: save.meta,
      club,
      my_standing: myStanding,
      mini_standings: standings.slice(0, 8),
      next_match: myUnplayed[0] ? enrichFix(myUnplayed[0]) : null,
      recent_matches: myPlayed.slice(0, 6).map(enrichFix),
      inbox: save.inbox.slice(0, 20),
      unread_inbox: save.inbox.filter((m: any) => !m.is_read).length,
      pending_offers: save.transfer_offers.filter((o: any) => o.status === 'PENDING').length,
      squad_summary: {
        total: mySquad.length,
        youth_cnt: youthCnt,
        injured_cnt: mySquad.filter((p: any) => p.injured_days > 0).length,
        weekly_wages: mySquad.reduce((s: number, p: any) => s + p.wage, 0),
        avg_ovr: first.length ? first.reduce((s: number, p: any) => s + p.ovr, 0) / first.length : 70,
        avg_morale: first.length ? first.reduce((s: number, p: any) => s + p.morale, 0) / first.length : 75,
        avg_fitness: first.length ? first.reduce((s: number, p: any) => s + p.fitness, 0) / first.length : 95,
      },
      top_players: first.slice(0, 6),
      season_finished: save.meta.season_finished === '1',
    };
  },

  async markInboxRead(saveId: string) {
    const save = await loadSave(saveId);
    save.inbox.forEach((m: any) => { m.is_read = 1; });
    await persistSave(save);
    return { ok: true };
  },

  async getSquad(saveId: string) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const { formation, tactics, starters, bench } = ensureClubLineup(save, cid);
    const allP = save.players
      .filter((p: any) => p.club_id === cid && !p.retired)
      .map((p: any) => ({ ...p, age: season - p.birth_year }))
      .sort((a: any, b: any) => a.is_youth - b.is_youth || b.ovr - a.ovr);
    return {
      season,
      formation,
      tactics,
      starter_ids: starters.map((p: any) => p.player_id),
      bench_ids: bench.map((p: any) => p.player_id),
      first_team: allP.filter((p: any) => !p.is_youth),
      youth_team: allP.filter((p: any) => p.is_youth),
      formations_map: FORMATIONS,
      mentality_labels: MENTALITY_LABELS,
    };
  },

  async saveTactics(saveId: string, payload: any) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const club = save.clubs[String(cid)];
    const form = FORMATIONS[payload.formation] ? payload.formation : '4-3-3';
    club.formation = form;
    club.tactics = {
      mentality: Math.max(-2, Math.min(2, Number(payload.mentality ?? 0))),
      pressing: Math.max(0, Math.min(2, Number(payload.pressing ?? 1))),
      tempo: Math.max(0, Math.min(2, Number(payload.tempo ?? 1))),
      width: Math.max(0, Math.min(2, Number(payload.width ?? 1))),
    };
    if (payload.auto_pick || !payload.starters?.length) {
      const squad = save.players.filter((p: any) => p.club_id === cid && !p.retired);
      club.lineup = autoPickLineup(squad, form);
    } else {
      club.lineup = { starters: payload.starters.slice(0, 11), bench: (payload.bench || []).slice(0, 7) };
    }
    await persistSave(save);
    return { ok: true, formation: form, tactics: club.tactics, starter_ids: club.lineup.starters, bench_ids: club.lineup.bench };
  },

  async promoteYouth(saveId: string, playerId: number) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const p = save.players.find((x: any) => x.player_id === playerId && x.club_id === cid);
    if (!p) throw new Error('球员不在本队');
    p.is_youth = 0;
    p.morale = Math.min(99, p.morale + 8);
    addInbox(save, save.meta.current_date, 'youth', `⭐ 青训提拔：${p.name} 进入一线队！`, `${p.name}（${p.pos}，能力 ${p.ovr}/潜力 ${p.potential}）正式升入一线队！`);
    await persistSave(save);
    return { ok: true };
  },

  async toggleTransferList(saveId: string, playerId: number) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const p = save.players.find((x: any) => x.player_id === playerId && x.club_id === cid);
    if (!p) throw new Error('球员不在本队');
    p.transfer_listed = p.transfer_listed ? 0 : 1;
    await persistSave(save);
    return { transfer_listed: p.transfer_listed };
  },

  async getTraining(saveId: string) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const players = save.players
      .filter((p: any) => p.club_id === cid && !p.retired)
      .map((p: any) => ({ ...p, age: season - p.birth_year }))
      .sort((a: any, b: any) => a.is_youth - b.is_youth || b.ovr - a.ovr);
    return { plan: save.training_plan, focus_options: TRAINING_FOCUSES, players };
  },

  async updateTraining(saveId: string, payload: any) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    save.training_plan.team_focus = TRAINING_FOCUSES[payload.team_focus] ? payload.team_focus : 'balanced';
    save.training_plan.intensity = ['light', 'normal', 'high'].includes(payload.intensity) ? payload.intensity : 'normal';
    if (payload.individual_focuses) {
      for (const p of save.players) {
        if (p.club_id === cid && String(p.player_id) in payload.individual_focuses) {
          p.individual_focus = payload.individual_focuses[String(p.player_id)] || '';
        }
      }
    }
    await persistSave(save);
    return { ok: true };
  },

  async searchTransfers(saveId: string, params: Record<string, any>) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const q = String(params.q || '').trim().toLowerCase();
    const pos = String(params.pos || '');
    const minOvr = Number(params.min_ovr || 0);
    const maxAge = Number(params.max_age || 45);
    const league = String(params.league || '');
    const onlyYouth = Boolean(params.only_youth);
    const onlyWk = Boolean(params.only_wonderkids);
    const sortBy = String(params.sort_by || 'ovr');
    const page = Math.max(1, Number(params.page || 1));
    const pageSize = 40;

    const filtered: any[] = [];
    for (const p of save.players) {
      if (p.retired || p.club_id === cid) continue;
      if (pos && p.pos !== pos) continue;
      if (minOvr > 0 && p.ovr < minOvr) continue;
      const age = season - p.birth_year;
      if (maxAge < 45 && age > maxAge) continue;
      if (onlyYouth && !p.is_youth) continue;
      if (onlyWk && (age > 21 || p.potential < 82)) continue;
      const cl = save.clubs[String(p.club_id)];
      if (league && cl?.league_code !== league) continue;
      if (q) {
        const hay = `${p.name} ${cl?.name || ''} ${p.nationality}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      filtered.push(p);
    }

    if (sortBy === 'potential') filtered.sort((a, b) => b.potential - a.potential || b.ovr - a.ovr);
    else if (sortBy === 'value_desc') filtered.sort((a, b) => b.market_value - a.market_value);
    else if (sortBy === 'value_asc') filtered.sort((a, b) => a.market_value - b.market_value || b.ovr - a.ovr);
    else if (sortBy === 'age_asc') filtered.sort((a, b) => b.birth_year - a.birth_year || b.potential - a.potential);
    else filtered.sort((a, b) => b.ovr - a.ovr || b.market_value - a.market_value);

    const slice = filtered.slice((page - 1) * pageSize, page * pageSize).map((p) => {
      const cl = save.clubs[String(p.club_id)];
      const age = season - p.birth_year;
      const potPrem = age <= 21 && p.potential >= 85 ? 1.25 : 1.0;
      const remYrs = Math.max(1, p.contract_until - season);
      const cMult = remYrs <= 1 ? 0.72 : 1 + (remYrs - 2) * 0.08;
      return {
        ...p,
        age,
        club_name: cl?.name || '自由球员',
        club_league: cl?.league_code || 'FREE',
        asking_price: p.club_id === 0 ? 0 : Math.max(100_000, Math.round(p.market_value * potPrem * cMult * 1.12)),
      };
    });

    const myClub = save.clubs[String(cid)];
    return {
      total: filtered.length,
      page,
      players: slice,
      club_budget: { transfer_budget: myClub.transfer_budget, wage_budget_weekly: myClub.wage_budget_weekly, reputation: myClub.reputation },
    };
  },

  async submitBid(saveId: string, playerId: number, fee: number) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const curDate = save.meta.current_date;
    const myClub = save.clubs[String(cid)];
    const p = save.players.find((x: any) => x.player_id === playerId && !x.retired);
    if (!p) throw new Error('球员不存在');
    if (p.club_id === cid) throw new Error('该球员已在本队');
    if (fee > myClub.transfer_budget) {
      return { accepted: false, reason: `转会预算不足！当前可用预算 ${fmtEurLocal(myClub.transfer_budget)}，报价 ${fmtEurLocal(fee)}。` };
    }

    const seller = p.club_id > 0 ? save.clubs[String(p.club_id)] : null;
    const sellerName = seller?.name || '自由球员';
    const minRep = Math.max(52, p.ovr - 5);
    if (p.ovr >= 86 && myClub.reputation < minRep - 4) {
      return {
        accepted: false,
        reason: `${p.name}（能力 ${p.ovr}）认为 ${myClub.name} 当前声望（${myClub.reputation}）尚不足以匹配其抱负（需声望 ≥ ${minRep - 4}）。打进欧冠或夺冠可大幅提升俱乐部声望！`,
      };
    }

    if (seller) {
      const age = season - p.birth_year;
      const potPrem = age <= 21 && p.potential >= 85 ? 1.25 : 1.0;
      const remYrs = Math.max(1, p.contract_until - season);
      const cMult = remYrs <= 1 ? 0.72 : 1 + (remYrs - 2) * 0.08;
      const sameLg = seller.league_code === myClub.league_code ? 1.12 : 1.0;
      const minAcc = Math.max(100_000, Math.round(p.market_value * potPrem * cMult * sameLg * 1.05));
      if (fee < minAcc) {
        return { accepted: false, counter_price: minAcc, reason: `${sellerName} 拒绝了 ${fmtEurLocal(fee)} 的报价，对方的心理底价约为 ${fmtEurLocal(minAcc)}。` };
      }
    }

    p.club_id = cid;
    p.is_youth = 0;
    p.wage = Math.round(p.wage * 1.12);
    p.contract_until = season + 4;
    p.transfer_listed = 0;
    p.morale = 84;

    myClub.transfer_budget -= fee;
    myClub.balance -= fee;
    myClub.season_transfer_spend += fee;
    if (seller) {
      seller.transfer_budget += Math.round(fee * 0.8);
      seller.balance += fee;
      seller.season_transfer_income += fee;
    }
    save.next_transfer_id = (save.next_transfer_id || 0) + 1;
    save.transfers.unshift({
      transfer_id: save.next_transfer_id, season, transfer_date: curDate,
      player_id: p.player_id, player_name: p.name,
      from_club_id: seller?.club_id || 0, from_club_name: sellerName,
      to_club_id: cid, to_club_name: myClub.name, fee,
    });
    addInbox(save, curDate, 'transfer', `✍️ 官宣加盟！${p.name} 加盟 ${myClub.name}！`, `${myClub.name} 以 ${fmtEurLocal(fee)} 从 ${sellerName} 签下 ${p.name}（${p.pos}，能力 ${p.ovr}/潜力 ${p.potential}）！`);
    await persistSave(save);
    return { accepted: true, message: `签约成功！${p.name} 以 ${fmtEurLocal(fee)} 正式加盟！` };
  },

  async getOffers(saveId: string) {
    const save = await loadSave(saveId);
    const pMap = new Map<number, any>(save.players.map((p: any) => [p.player_id, p]));
    const offers = save.transfer_offers
      .filter((o: any) => o.status === 'PENDING')
      .map((o: any) => {
        const p = pMap.get(o.player_id);
        return { ...o, pos: p?.pos || 'ST', ovr: p?.ovr || 70, market_value: p?.market_value || 0, potential: p?.potential || 75 };
      });
    return { offers, history: save.transfers.slice(0, 25) };
  },

  async respondOffer(saveId: string, offerId: number, action: 'accept' | 'reject') {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const offer = save.transfer_offers.find((o: any) => o.offer_id === offerId && o.status === 'PENDING');
    if (!offer) throw new Error('报价不存在');
    if (action === 'accept') {
      offer.status = 'ACCEPTED';
      const p = save.players.find((x: any) => x.player_id === offer.player_id);
      const myClub = save.clubs[String(cid)];
      const buyer = save.clubs[String(offer.from_club_id)];
      if (p) { p.club_id = offer.from_club_id; p.transfer_listed = 0; }
      myClub.transfer_budget += Math.round(offer.fee * 0.85);
      myClub.balance += offer.fee;
      myClub.season_transfer_income += offer.fee;
      if (buyer) {
        buyer.transfer_budget = Math.max(0, buyer.transfer_budget - offer.fee);
        buyer.balance -= offer.fee;
      }
      save.next_transfer_id = (save.next_transfer_id || 0) + 1;
      save.transfers.unshift({
        transfer_id: save.next_transfer_id, season: Number(save.meta.current_season), transfer_date: save.meta.current_date,
        player_id: offer.player_id, player_name: offer.player_name,
        from_club_id: cid, from_club_name: myClub.name, to_club_id: offer.from_club_id, to_club_name: offer.from_club_name, fee: offer.fee,
      });
      ensureClubLineup(save, cid);
    } else {
      offer.status = 'REJECTED';
    }
    await persistSave(save);
    return { ok: true };
  },

  async quickSell(saveId: string, playerId: number) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const p = save.players.find((x: any) => x.player_id === playerId && x.club_id === cid && !x.retired);
    if (!p) throw new Error('球员不在本队');
    const buyers = (Object.values(save.clubs) as any[]).filter((c) => c.club_id !== cid && c.club_id > 0 && BIG5_CODES.includes(c.league_code));
    const buyer = buyers[Math.floor(Math.random() * buyers.length)];
    const fee = Math.max(50_000, Math.round(p.market_value * (0.88 + Math.random() * 0.17)));
    const myClub = save.clubs[String(cid)];
    p.club_id = buyer.club_id;
    p.transfer_listed = 0;
    myClub.transfer_budget += Math.round(fee * 0.85);
    myClub.balance += fee;
    myClub.season_transfer_income += fee;
    save.next_transfer_id = (save.next_transfer_id || 0) + 1;
    save.transfers.unshift({
      transfer_id: save.next_transfer_id, season: Number(save.meta.current_season), transfer_date: save.meta.current_date,
      player_id: p.player_id, player_name: p.name, from_club_id: cid, from_club_name: myClub.name,
      to_club_id: buyer.club_id, to_club_name: buyer.name, fee,
    });
    ensureClubLineup(save, cid);
    await persistSave(save);
    return { ok: true, buyer: buyer.name, fee, message: `${p.name} 已以 ${fmtEurLocal(fee)} 售予 ${buyer.name}！` };
  },

  async getCompetitions(saveId: string, league?: string) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const myLg = save.clubs[String(cid)].league_code;
    const targetLg = league || myLg;
    const standings = computeStandings(save, targetLg, season);

    const topScorers = save.players
      .filter((p: any) => !p.retired && p.season_goals > 0 && save.clubs[String(p.club_id)]?.league_code === targetLg)
      .sort((a: any, b: any) => b.season_goals - a.season_goals || b.season_assists - a.season_assists)
      .slice(0, 12)
      .map((p: any) => ({ ...p, club_name: save.clubs[String(p.club_id)]?.name || '' }));

    const enrich = (f: any) => ({
      ...f,
      home_name: save.clubs[String(f.home_club_id)]?.name || '',
      away_name: save.clubs[String(f.away_club_id)]?.name || '',
    });

    return {
      season,
      selected_league: targetLg,
      my_league: myLg,
      cup_name: CUP_NAMES[myLg] || '国内杯赛',
      standings,
      top_scorers: topScorers,
      ucl_matches: save.fixtures.filter((f: any) => f.season === season && f.competition === 'UCL').map(enrich),
      cup_matches: save.fixtures.filter((f: any) => f.season === season && f.competition === 'CUP').map(enrich),
      my_fixtures: save.fixtures
        .filter((f: any) => f.season === season && (f.home_club_id === cid || f.away_club_id === cid))
        .sort((a: any, b: any) => a.match_date.localeCompare(b.match_date))
        .map(enrich),
    };
  },

  async getFinances(saveId: string) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const club = save.clubs[String(cid)];
    const mySquad = save.players.filter((p: any) => p.club_id === cid && !p.retired);
    const weeklyWages = mySquad.reduce((s: number, p: any) => s + p.wage, 0);
    const topEarners = [...mySquad].sort((a, b) => b.wage - a.wage).slice(0, 10);
    return {
      season: Number(save.meta.current_season),
      club,
      weekly_wages: weeklyWages,
      annual_wages: weeklyWages * 52,
      top_earners: topEarners,
      history: save.finance_history,
    };
  },

  async advance(saveId: string, maxDays = 45) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    let curDate = save.meta.current_date;
    const ovrCache = new Map<number, number>();
    const attCache = new Map<number, any[]>();
    let nextMatch: any = null;
    let daysPassed = 0;

    for (let i = 0; i < maxDays; i++) {
      const pm = save.fixtures.find(
        (f: any) => f.season === season && !f.played && f.match_date <= curDate && (f.home_club_id === cid || f.away_club_id === cid)
      );
      if (pm) {
        for (const m of save.fixtures) {
          if (m.season === season && !m.played && m.match_date <= curDate && m.home_club_id !== cid && m.away_club_id !== cid) {
            simAiFixture(save, m, ovrCache, attCache);
          }
        }
        advanceKnockoutIfReady(save, season, 'UCL');
        advanceKnockoutIfReady(save, season, 'CUP');
        nextMatch = pm;
        break;
      }

      let playedAny = false;
      for (const m of save.fixtures) {
        if (m.season === season && !m.played && m.match_date <= curDate) {
          simAiFixture(save, m, ovrCache, attCache);
          playedAny = true;
        }
      }
      if (playedAny) {
        advanceKnockoutIfReady(save, season, 'UCL');
        advanceKnockoutIfReady(save, season, 'CUP');
      }

      if (dayOfWeek(curDate) === 1) {
        applyWeeklyTraining(save, curDate);
        maybeGenerateAiOffer(save, curDate);
      }

      const rem = save.fixtures.some((f: any) => f.season === season && !f.played);
      if (!rem && curDate >= `${season + 1}-05-29`) {
        save.meta.season_finished = '1';
        save.meta.current_date = curDate;
        save.updated_at = Date.now();
        await persistSave(save);
        return { status: 'season_finished', current_date: curDate, days_passed: daysPassed, next_match: null };
      }

      curDate = addDays(curDate, 1);
      daysPassed++;
    }

    save.meta.current_date = curDate;
    save.updated_at = Date.now();
    await persistSave(save);
    return { status: nextMatch ? 'matchday' : 'advanced', current_date: curDate, days_passed: daysPassed, next_match: nextMatch };
  },

  async matchStart(saveId: string, matchId: number) {
    const key = `${saveId}:${matchId}`;
    if (activeMatches.has(key)) return activeMatches.get(key)!.getState();
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const m = save.fixtures.find((f: any) => f.match_id === matchId);
    if (!m) throw new Error('Match not found');
    const h = ensureClubLineup(save, m.home_club_id);
    const a = ensureClubLineup(save, m.away_club_id);
    const hState = buildTeamMatchState(m.home_club_id, save.clubs[String(m.home_club_id)].name, h.formation, h.tactics, h.starters, h.bench, false);
    const aState = buildTeamMatchState(m.away_club_id, save.clubs[String(m.away_club_id)].name, a.formation, a.tactics, a.starters, a.bench, true);
    const sess = new LiveMatchSession(matchId, saveId, m.competition, m.match_date, hState, aState, m.home_club_id === cid ? 'home' : 'away', Boolean(m.is_knockout));
    activeMatches.set(key, sess);
    return sess.getState();
  },

  async matchStep(saveId: string, matchId: number, minutes = 1, toEnd = false) {
    const key = `${saveId}:${matchId}`;
    if (!activeMatches.has(key)) await this.matchStart(saveId, matchId);
    const sess = activeMatches.get(key)!;
    if (toEnd) {
      while (!sess.finished) sess.stepMinute();
      return sess.getState();
    }
    let st = sess.getState();
    for (let i = 0; i < minutes; i++) {
      if (sess.finished) break;
      st = sess.stepMinute();
      if (st.halftime) break;
    }
    return st;
  },

  async matchLiveTactics(saveId: string, matchId: number, payload: any) {
    const sess = activeMatches.get(`${saveId}:${matchId}`);
    if (!sess) throw new Error('Match session not active');
    sess.updateTactics(sess.player_side, payload.formation, payload.mentality, payload.pressing, payload.tempo, payload.width);
    return sess.getState();
  },

  async matchLiveSub(saveId: string, matchId: number, outPid: number, inPid: number) {
    const sess = activeMatches.get(`${saveId}:${matchId}`);
    if (!sess) throw new Error('Match session not active');
    if (!sess.makeSubstitution(sess.player_side, outPid, inPid)) throw new Error('无法完成换人');
    return sess.getState();
  },

  async matchLiveShout(saveId: string, matchId: number, shout: string) {
    const sess = activeMatches.get(`${saveId}:${matchId}`);
    if (!sess) throw new Error('Match session not active');
    sess.applyShout(sess.player_side, shout);
    return sess.getState();
  },

  async matchCommit(saveId: string, matchId: number) {
    const key = `${saveId}:${matchId}`;
    const sess = activeMatches.get(key);
    if (!sess) throw new Error('Match session not active');
    while (!sess.finished) sess.stepMinute();
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const m = save.fixtures.find((f: any) => f.match_id === matchId);
    m.played = 1;
    m.home_goals = sess.home.goals;
    m.away_goals = sess.away.goals;
    m.scorers = sess.goal_scorers;

    const pMap = new Map<number, any>(save.players.map((p: any) => [p.player_id, p]));
    const hRes = sess.home.goals > sess.away.goals ? 1 : sess.home.goals < sess.away.goals ? -1 : 0;
    for (const [team, res] of [[sess.home, hRes], [sess.away, -hRes]] as [any, number][]) {
      const mDelta = res > 0 ? 5 : res < 0 ? -5 : 1;
      for (const sp of team.starters) {
        const dbp = pMap.get(sp.player_id);
        if (!dbp) continue;
        dbp.fitness = Math.max(35, sp.stamina);
        dbp.morale = Math.min(99, Math.max(25, dbp.morale + mDelta));
        dbp.season_apps += 1;
        dbp.season_starts += 1;
        dbp.season_goals += sp.goals;
        dbp.season_assists += sp.assists;
        dbp.season_rating_sum += sp.rating;
        dbp.season_rating_cnt += 1;
        if (team.club_id === cid) {
          const pd = sp.rating >= 8.0 ? 0.22 : sp.rating >= 7.2 ? 0.1 : sp.rating <= 5.7 ? -0.1 : 0;
          dbp.dynamic_delta = Math.min(9, Math.max(-8, dbp.dynamic_delta + pd));
          dbp.ovr = Math.min(99, Math.max(45, Math.round(dbp.base_ovr + dbp.dynamic_delta)));
        }
      }
    }

    const hClub = save.clubs[String(sess.home.club_id)];
    if (hClub) hClub.balance += Math.round(hClub.matchday_revenue / 19);
    if (m.competition === 'UCL' || m.competition === 'CUP') {
      recordFinalTrophy(save, m);
      advanceKnockoutIfReady(save, season, m.competition);
    }

    const pWon = (sess.player_side === 'home' && hRes > 0) || (sess.player_side === 'away' && hRes < 0);
    const tag = pWon ? '胜利' : hRes === 0 ? '平局' : '失利';
    const st = sess.getState();
    addInbox(
      save, sess.match_date, 'match',
      `赛果（${tag}）：${sess.home.club_name} ${sess.home.goals} - ${sess.away.goals} ${sess.away.club_name}`,
      `射门 ${sess.home.shots}:${sess.away.shots} | 控球 ${st.home.possession}%:${st.away.possession}% | xG ${sess.home.xg.toFixed(2)}:${sess.away.xg.toFixed(2)}`
    );

    save.meta.current_date = addDays(sess.match_date, 1);
    const remMine = save.fixtures.some((f: any) => f.season === season && !f.played && (f.home_club_id === cid || f.away_club_id === cid));
    if (!remMine) {
      const ovrC = new Map<number, number>();
      const attC = new Map<number, any[]>();
      for (const rm of save.fixtures) {
        if (rm.season === season && !rm.played) simAiFixture(save, rm, ovrC, attC);
      }
      advanceKnockoutIfReady(save, season, 'UCL');
      advanceKnockoutIfReady(save, season, 'CUP');
      for (const rm of save.fixtures) {
        if (rm.season === season && !rm.played && rm.home_club_id !== cid && rm.away_club_id !== cid) simAiFixture(save, rm, ovrC, attC);
      }
      const remFinal = save.fixtures.some((f: any) => f.season === season && !f.played && (f.home_club_id === cid || f.away_club_id === cid));
      if (!remFinal) save.meta.season_finished = '1';
    }

    save.updated_at = Date.now();
    await persistSave(save);
    activeMatches.delete(key);
    return st;
  },

  async seasonRollover(saveId: string) {
    const save = await loadSave(saveId);
    const myCid = Number(save.meta.player_club_id);
    const oldSeason = Number(save.meta.current_season);
    const newSeason = oldSeason + 1;
    const cappedSeason = Math.min(2025, newSeason);

    const [meta, core, newSnap, fixAll] = await Promise.all([
      fetchGzipJson('meta.json.gz'),
      fetchGzipJson('players_core.json.gz'),
      fetchGzipJson(`season_${cappedSeason}.json.gz`),
      fetchGzipJson('fixtures.json.gz'),
    ]);

    // Finish any remaining old-season matches
    const ovrC = new Map<number, number>();
    const attC = new Map<number, any[]>();
    for (let pass = 0; pass < 4; pass++) {
      for (const rm of save.fixtures) {
        if (rm.season === oldSeason && !rm.played) simAiFixture(save, rm, ovrC, attC);
      }
      advanceKnockoutIfReady(save, oldSeason, 'UCL');
      advanceKnockoutIfReady(save, oldSeason, 'CUP');
    }

    // 1. Final Standings, Promotion & Relegation, UCL qualifiers
    const nextUcl: number[] = [];
    const leagueRanks = new Map<number, [string, number, number]>();
    for (const lg of BIG5_CODES) {
      const st = computeStandings(save, lg, oldSeason);
      const sec = SECOND_TIER_MAP[lg];
      const st2 = computeStandings(save, sec, oldSeason);
      if (st.length) {
        const champ = save.clubs[String(st[0].club_id)];
        if (champ) champ.titles_league = (champ.titles_league || 0) + 1;
        st.forEach((r) => leagueRanks.set(r.club_id, [lg, r.rank, st.length]));
        const uclSpots = ['GB1', 'ES1'].includes(lg) ? 4 : ['IT1', 'L1'].includes(lg) ? 3 : 2;
        nextUcl.push(...st.slice(0, uclSpots).map((r) => r.club_id));
        st2.forEach((r) => leagueRanks.set(r.club_id, [sec, r.rank, st2.length]));
        const rel = st.slice(-3).map((r) => r.club_id);
        const pro = st2.slice(0, 3).map((r) => r.club_id);
        if (rel.length === 3 && pro.length === 3) {
          rel.forEach((id) => { save.clubs[String(id)].league_code = sec; });
          pro.forEach((id) => { save.clubs[String(id)].league_code = lg; });
        }
      }
    }

    const uclWinner = (Object.values(save.clubs) as any[]).find((c) => c.ucl_status === 'WINNER');
    if (uclWinner && !nextUcl.includes(uclWinner.club_id) && nextUcl.length) {
      nextUcl[nextUcl.length - 1] = uclWinner.club_id;
    }

    // 2. Dynamic Finances Recalculation
    const histMap = new Map<number, any[]>();
    for (const r of meta.club_seasons) {
      if (r[1] === cappedSeason) histMap.set(r[0], r);
    }

    let playerFinReport: any = {};
    for (const c of Object.values(save.clubs) as any[]) {
      if (c.league_code === 'OTHER' || c.league_code === 'FREE') continue;
      const [oldLg, oldRank, nTeams] = leagueRanks.get(c.club_id) || [c.league_code, 10, 20];
      const newLg = c.league_code;
      const uclSt = c.ucl_status;
      const oldRep = c.reputation;
      let repDelta = 0;
      if (BIG5_CODES.includes(oldLg)) {
        if (oldRank === 1) repDelta += 5;
        else if (oldRank <= 4) repDelta += 2;
        else if (oldRank > nTeams - 3) repDelta -= 12;
      } else if (BIG5_CODES.includes(newLg)) {
        repDelta += 9;
      }

      let uclPrize = 0;
      if (uclSt === 'WINNER') { repDelta += 14; uclPrize = 115_000_000; }
      else if (uclSt === 'RUNNER_UP') { repDelta += 8; uclPrize = 72_000_000; }
      else if (uclSt === 'SF') { repDelta += 5; uclPrize = 48_000_000; }
      else if (uclSt === 'QF') { repDelta += 3; uclPrize = 32_000_000; }
      else if (uclSt === 'R16') { repDelta += 1; uclPrize = 18_000_000; }

      const newRep = Math.max(48, Math.min(99, oldRep + repDelta));
      const tier1 = BIG5_CODES.includes(newLg);
      const eraM = Math.min(1.08, 0.42 + Math.max(0, newSeason - 2010) * 0.042);
      const lgPrize = BIG5_CODES.includes(oldLg) ? Math.round(Math.max(1, 21 - oldRank) * 2_600_000 * eraM) : Math.round(3_000_000 * eraM);

      let newTv = 0;
      let newComm = 0;
      if (tier1) {
        const baseTv: Record<string, number> = { GB1: 130e6, ES1: 90e6, IT1: 78e6, L1: 82e6, FR1: 56e6 };
        newTv = Math.round((baseTv[newLg] || 70e6) * eraM * (1.26 - 0.022 * Math.min(oldRank, 18)));
        const repSurge = 1 + Math.max(0, newRep - 78) * 0.075;
        newComm = Math.max(8_000_000, Math.round(newTv * 0.5 * repSurge));
        if (uclSt === 'WINNER') newComm = Math.round(newComm * 1.65);
        else if (uclSt === 'RUNNER_UP' || uclSt === 'SF') newComm = Math.round(newComm * 1.25);
      } else {
        newTv = Math.round(18_000_000 * eraM);
        newComm = Math.max(4_000_000, Math.round(c.commercial_revenue * 0.52));
      }

      const hInfo = histMap.get(c.club_id);
      const histBaseBud = hInfo ? hInfo[5] : c.hist_base_budget;
      const histRep = hInfo ? hInfo[9] : oldRep;

      let perfMult = 1.0;
      if (!tier1) perfMult = histBaseBud > 80_000_000 ? 0.16 : 0.45;
      else {
        perfMult = Math.max(0.55, Math.min(3.4, 1 + (newRep - histRep) * 0.075));
        if (uclSt === 'WINNER') perfMult = Math.max(perfMult, 2.2);
      }

      const netTr = c.season_transfer_income - c.season_transfer_spend;
      const totalPrize = uclPrize + lgPrize + (c.season_prize_money || 0);
      const newBal = Math.max(5_000_000, Math.round(c.balance + (newTv + newComm + totalPrize) * 0.35 + netTr * 0.3));
      let newBud = Math.round(histBaseBud * perfMult + uclPrize * 0.72 + lgPrize * 0.45 + Math.max(0, netTr) * 0.65);
      if (!tier1) newBud = Math.min(newBud, Math.round(35_000_000 * eraM));
      newBud = Math.max(Math.round(3_000_000 * eraM), Math.min(380_000_000, newBud));

      c.reputation = newRep;
      c.transfer_budget = newBud;
      c.wage_budget_weekly = Math.max(80_000, Math.round(c.wage_budget_weekly * (uclSt === 'WINNER' ? 1.28 : !tier1 ? 0.58 : 1.04)));
      c.balance = newBal;
      c.tv_revenue = newTv;
      c.commercial_revenue = newComm;
      c.hist_base_budget = histBaseBud;
      c.season_transfer_spend = 0;
      c.season_transfer_income = 0;
      c.season_prize_money = 0;
      c.ucl_status = 'NONE';

      if (c.club_id === myCid) {
        playerFinReport = { old_rank: oldRank, new_budget: newBud, hist_base_budget: histBaseBud, ucl_result: uclSt, new_rep: newRep, old_rep: oldRep, prize_money: totalPrize };
        save.finance_history.push({
          season: newSeason, league_code: newLg, league_rank: oldRank, ucl_result: uclSt,
          transfer_budget: newBud, hist_base_budget: histBaseBud, balance: newBal,
          tv_revenue: newTv, commercial_revenue: newComm, prize_money: totalPrize, reputation: newRep,
        });
      }
    }

    // 3. Evolve existing players (historical base_ovr + persistent dynamic_delta!)
    const snapMap = new Map<number, any[]>();
    for (const s of newSnap) snapMap.set(s[0], s);

    const existingPids = new Set<number>();
    for (const p of save.players) {
      existingPids.add(p.player_id);
      if (p.retired) continue;
      const age = newSeason - p.birth_year;
      if (age >= 38 || (age >= 35 && Math.random() < (age - 34) * 0.28)) {
        p.retired = 1;
        continue;
      }
      const hs = snapMap.get(p.player_id);
      let newBase = p.base_ovr;
      let histMv = p.market_value;
      if (hs && newSeason <= 2025) {
        newBase = hs[3];
        p.pac = Math.min(99, Math.max(25, hs[4] + Math.round(p.d_pac || 0)));
        p.sho = Math.min(99, Math.max(25, hs[5] + Math.round(p.d_sho || 0)));
        p.pas = Math.min(99, Math.max(25, hs[6] + Math.round(p.d_pas || 0)));
        p.dri = Math.min(99, Math.max(25, hs[7] + Math.round(p.d_dri || 0)));
        p.def = Math.min(99, Math.max(25, hs[8] + Math.round(p.d_def || 0)));
        p.phy = Math.min(99, Math.max(25, hs[9] + Math.round(p.d_phy || 0)));
        histMv = Math.max(50_000, (hs[10] || 100) * 1000);
      } else {
        const step = age <= 23 && p.base_ovr < p.potential ? 2 : age >= 32 ? -2 : 0;
        newBase = Math.max(48, Math.min(94, p.base_ovr + step));
      }

      if (p.club_id === myCid) {
        const avgR = p.season_rating_cnt > 0 ? p.season_rating_sum / p.season_rating_cnt : 6.5;
        if (p.season_apps >= 20 && avgR >= 7.1) p.dynamic_delta = Math.min(9, p.dynamic_delta + 1);
        else if (age <= 22 && !p.is_youth && p.season_apps < 5) p.dynamic_delta = Math.max(-8, p.dynamic_delta - 1.5);
      }
      p.base_ovr = newBase;
      p.ovr = Math.max(45, Math.min(99, Math.round(newBase + p.dynamic_delta)));
      p.market_value = Math.max(50_000, Math.min(260_000_000, Math.round(histMv * Math.pow(1.16, p.ovr - newBase))));
      if (p.is_youth && age >= 20) p.is_youth = 0;
      p.contract_until = Math.max(newSeason + 1, p.contract_until);
      p.fitness = 96;
      p.injured_days = 0;
      p.season_apps = 0; p.season_starts = 0; p.season_goals = 0; p.season_assists = 0; p.season_rating_sum = 0; p.season_rating_cnt = 0;
    }

    // 4. HISTORICAL YOUTH INTAKE! (e.g. 2013 Mbappé, 2015 Haaland, 2022 Yamal)
    const notableWk: any[] = [];
    let newYouthCnt = 0;
    if (newSeason <= 2025) {
      for (const cm of core.rows) {
        if (cm[7] !== newSeason || existingPids.has(cm[0])) continue;
        const s = snapMap.get(cm[0]);
        if (!s) continue;
        const cid = save.clubs[String(s[1])] ? s[1] : 0;
        const mv = Math.max(50_000, (s[10] || 100) * 1000);
        const posStr = core.pos[cm[3]] || 'ST';
        save.players.push({
          player_id: cm[0], name: cm[1], birth_year: cm[2], pos: posStr, height: cm[4],
          nationality: core.nats[cm[5]] || 'Other', injury_proneness: cm[6], youth_entry_season: cm[7], potential: cm[9],
          club_id: cid, is_youth: 1, base_ovr: s[3], dynamic_delta: 0, ovr: s[3],
          pac: s[4], sho: s[5], pas: s[6], dri: s[7], def: s[8], phy: s[9],
          d_pac: 0, d_sho: 0, d_pas: 0, d_dri: 0, d_def: 0, d_phy: 0,
          market_value: mv, wage: Math.max(1000, Math.round(calcWage(mv, s[3]) / 3)), contract_until: newSeason + 4,
          fitness: 96, morale: 78, injured_days: 0, transfer_listed: 0, individual_focus: '',
          season_apps: 0, season_starts: 0, season_goals: 0, season_assists: 0, season_rating_sum: 0, season_rating_cnt: 0, retired: 0,
        });
        newYouthCnt++;
        if (cm[9] >= 86) {
          notableWk.push({ potential: cm[9], name: cm[1], pos: posStr, club: save.clubs[String(cid)]?.name || '自由青训' });
        }
      }
    }
    notableWk.sort((a, b) => b.potential - a.potential);

    // 5. Next Season Fixtures (prune old fixtures to keep IndexedDB nimble!)
    save.fixtures = [];
    const nextMid = () => ++save.next_match_id;
    for (const lg of BIG5_CODES) {
      const lgClubs = (Object.values(save.clubs) as any[]).filter((c) => c.league_code === lg).map((c) => c.club_id);
      const tmpl = (fixAll[String(newSeason)] || []).filter((f: any[]) => f[0] === lg);
      const tmplSet = new Set<number>();
      tmpl.forEach((f: any[]) => { tmplSet.add(f[3]); tmplSet.add(f[4]); });
      if (tmpl.length && tmplSet.size === lgClubs.length && lgClubs.every((id) => tmplSet.has(id))) {
        for (const f of tmpl) {
          save.fixtures.push({
            match_id: nextMid(), season: newSeason, competition: lg, round_label: `第 ${f[1]} 轮`, round_num: f[1],
            match_date: f[2], home_club_id: f[3], away_club_id: f[4], is_knockout: 0, played: 0, home_goals: 0, away_goals: 0, scorers: [],
          });
        }
      } else {
        save.fixtures.push(...generateBerger(lgClubs, newSeason, lg, nextMid));
      }
    }
    for (const sec of Object.values(SECOND_TIER_MAP)) {
      const sc = (Object.values(save.clubs) as any[]).filter((c) => c.league_code === sec).map((c) => c.club_id);
      if (sc.length >= 12) save.fixtures.push(...generateBerger(sc, newSeason, sec, nextMid));
    }

    const uclFinal = Array.from(new Set(nextUcl)).slice(0, 16);
    uclFinal.forEach((id) => { if (save.clubs[String(id)]) save.clubs[String(id)].ucl_status = 'R16'; });
    save.fixtures.push(...generateCupR16(uclFinal, newSeason, 'UCL', '欧冠', `${newSeason}-10-22`, nextMid));

    const myNewLg = save.clubs[String(myCid)].league_code;
    const cupPool = (Object.values(save.clubs) as any[]).filter((c) => c.league_code === myNewLg).sort((a, b) => b.reputation - a.reputation).slice(0, 16).map((c) => c.club_id);
    if (!cupPool.includes(myCid) && cupPool.length) cupPool[cupPool.length - 1] = myCid;
    save.fixtures.push(...generateCupR16(cupPool, newSeason, 'CUP', CUP_NAMES[myNewLg] || '国内杯赛', `${newSeason + 1}-01-11`, nextMid));

    save.meta.current_season = String(newSeason);
    save.meta.current_date = `${newSeason}-07-01`;
    save.meta.season_finished = '0';
    save.updated_at = Date.now();

    addInbox(
      save, save.meta.current_date, 'board',
      `📊 ${newSeason}/${String(newSeason + 1).slice(-2)} 赛季董事会财政通报`,
      `上赛季联赛第 ${playerFinReport.old_rank} 名 | 欧冠：${playerFinReport.ucl_result}\n本赛季动态转会预算：${fmtEurLocal(playerFinReport.new_budget)}（历史同年基准 ${fmtEurLocal(playerFinReport.hist_base_budget)}）！`
    );
    if (newYouthCnt > 0) {
      addInbox(
        save, save.meta.current_date, 'youth',
        `🌱 ${newSeason} 届全球历史青训营开启（新增 ${newYouthCnt} 名新星）`,
        `本届最受瞩目超级新星：${notableWk.slice(0, 6).map((w) => `${w.name}(${w.pos},${w.club})`).join('、')}！`
      );
    }

    ensureClubLineup(save, myCid);
    await persistSave(save);
    return {
      new_season: newSeason,
      current_date: save.meta.current_date,
      finance_report: playerFinReport,
      new_youth_count: newYouthCnt,
      notable_wonderkids: notableWk.slice(0, 8),
    };
  },
};

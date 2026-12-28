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

const LCUP_CONFIG: Record<string, { name: string; teams: number; dates: (s: number) => Record<number, string> }> = {
  GB1: { name: '英格兰联赛杯', teams: 16, dates: (s) => ({ 1: `${s}-09-24`, 2: `${s}-11-01`, 3: `${s + 1}-01-14`, 4: `${s + 1}-02-26` }) },
  GB2: { name: '英格兰联赛杯', teams: 16, dates: (s) => ({ 1: `${s}-09-24`, 2: `${s}-11-01`, 3: `${s + 1}-01-14`, 4: `${s + 1}-02-26` }) },
  FR1: { name: '法国联赛杯', teams: 16, dates: (s) => ({ 1: `${s}-10-29`, 2: `${s}-12-18`, 3: `${s + 1}-01-22`, 4: `${s + 1}-03-30` }) },
  FR2: { name: '法国联赛杯', teams: 16, dates: (s) => ({ 1: `${s}-10-29`, 2: `${s}-12-18`, 3: `${s + 1}-01-22`, 4: `${s + 1}-03-30` }) },
  ES1: { name: '西班牙超级杯', teams: 4, dates: (s) => ({ 3: `${s + 1}-01-08`, 4: `${s + 1}-01-12` }) },
  ES2: { name: '西班牙超级杯', teams: 4, dates: (s) => ({ 3: `${s + 1}-01-08`, 4: `${s + 1}-01-12` }) },
  IT1: { name: '意大利超级杯', teams: 4, dates: (s) => ({ 3: `${s + 1}-01-03`, 4: `${s + 1}-01-06` }) },
  IT2: { name: '意大利超级杯', teams: 4, dates: (s) => ({ 3: `${s + 1}-01-03`, 4: `${s + 1}-01-06` }) },
  L1: { name: '德国超级杯', teams: 2, dates: (s) => ({ 4: `${s}-08-10` }) },
  L2: { name: '德国超级杯', teams: 2, dates: (s) => ({ 4: `${s}-08-10` }) },
};

function domesticPairLeagues(lg: string): string[] {
  const map: Record<string, string[]> = {
    GB1: ['GB1', 'GB2'], GB2: ['GB1', 'GB2'],
    ES1: ['ES1', 'ES2'], ES2: ['ES1', 'ES2'],
    IT1: ['IT1', 'IT2'], IT2: ['IT1', 'IT2'],
    L1: ['L1', 'L2'], L2: ['L1', 'L2'],
    FR1: ['FR1', 'FR2'], FR2: ['FR1', 'FR2'],
  };
  return map[lg] || [lg];
}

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

const EURO_COMPS = ['UCL', 'UEL', 'UECL'] as const;
const EURO_META: Record<string, {
  name: string;
  groupDates: (s: number) => string[];
  koDates: (s: number) => Record<number, string>;
  prizes: Record<string, number>;
  repDelta: Record<string, number>;
  sponsorMult: Record<string, number>;
}> = {
  UCL: {
    name: '欧冠',
    groupDates: (s) => [`${s}-09-17`, `${s}-10-01`, `${s}-10-22`, `${s}-11-05`, `${s}-11-26`, `${s}-12-10`],
    koDates: (s) => ({ 7: `${s + 1}-03-04`, 8: `${s + 1}-04-15`, 9: `${s + 1}-05-28` }),
    prizes: { GROUP: 18_000_000, QF: 34_000_000, SF: 52_000_000, RUNNER_UP: 75_000_000, WINNER: 115_000_000 },
    repDelta: { GROUP: 1, QF: 3, SF: 5, RUNNER_UP: 8, WINNER: 14 },
    sponsorMult: { WINNER: 1.65, RUNNER_UP: 1.32, SF: 1.22 },
  },
  UEL: {
    name: '欧联杯',
    groupDates: (s) => [`${s}-09-19`, `${s}-10-03`, `${s}-10-24`, `${s}-11-07`, `${s}-11-28`, `${s}-12-12`],
    koDates: (s) => ({ 7: `${s + 1}-03-06`, 8: `${s + 1}-04-17`, 9: `${s + 1}-05-21` }),
    prizes: { GROUP: 7_000_000, QF: 14_000_000, SF: 22_000_000, RUNNER_UP: 30_000_000, WINNER: 45_000_000 },
    repDelta: { GROUP: 0, QF: 2, SF: 3, RUNNER_UP: 5, WINNER: 8 },
    sponsorMult: { WINNER: 1.30, RUNNER_UP: 1.15, SF: 1.08 },
  },
  UECL: {
    name: '欧协联',
    groupDates: (s) => [`${s}-09-19`, `${s}-10-03`, `${s}-10-24`, `${s}-11-07`, `${s}-11-28`, `${s}-12-12`],
    koDates: (s) => ({ 7: `${s + 1}-03-06`, 8: `${s + 1}-04-17`, 9: `${s + 1}-05-25` }),
    prizes: { GROUP: 3_500_000, QF: 7_000_000, SF: 11_000_000, RUNNER_UP: 15_000_000, WINNER: 22_000_000 },
    repDelta: { GROUP: 0, QF: 1, SF: 2, RUNNER_UP: 3, WINNER: 5 },
    sponsorMult: { WINNER: 1.18, RUNNER_UP: 1.08, SF: 1.04 },
  },
};

function generateEuroGroups(clubIds: number[], season: number, comp: string, nextMid: () => number): any[] {
  const pool = shuffle(Array.from(new Set(clubIds))).slice(0, 16);
  if (pool.length < 16) return [];
  const meta = EURO_META[comp];
  const dates = meta.groupDates(season);
  const groupNames = ['A', 'B', 'C', 'D'];
  // 4-team double round-robin pairings for 6 matchdays
  const pairSchedule: [number, number][][] = [
    [[0, 1], [2, 3]],
    [[0, 2], [1, 3]],
    [[0, 3], [1, 2]],
    [[1, 0], [3, 2]],
    [[2, 0], [3, 1]],
    [[3, 0], [2, 1]],
  ];
  const out: any[] = [];
  for (let g = 0; g < 4; g++) {
    const gTeams = pool.slice(g * 4, g * 4 + 4);
    const gName = groupNames[g];
    pairSchedule.forEach((pairs, mdIdx) => {
      for (const [hi, ai] of pairs) {
        out.push({
          match_id: nextMid(),
          season,
          competition: comp,
          group_name: gName,
          round_label: `${gName}组 第${mdIdx + 1}轮`,
          round_num: mdIdx + 1,
          match_date: dates[mdIdx],
          home_club_id: gTeams[hi],
          away_club_id: gTeams[ai],
          is_knockout: 0,
          played: 0,
          home_goals: 0,
          away_goals: 0,
          scorers: [],
        });
      }
    });
  }
  return out;
}

function computeEuroGroups(save: any, comp: string, season: number): Record<string, any[]> {
  const gMap: Record<string, Map<number, any>> = { A: new Map(), B: new Map(), C: new Map(), D: new Map() };
  const matches = save.fixtures.filter((f: any) => f.season === season && f.competition === comp && f.group_name);
  for (const m of matches) {
    const gn = m.group_name;
    if (!gMap[gn]) continue;
    for (const cid of [m.home_club_id, m.away_club_id]) {
      if (!gMap[gn].has(cid)) {
        const c = save.clubs[String(cid)];
        gMap[gn].set(cid, {
          club_id: cid, name: c?.name || `Club ${cid}`, league_code: c?.league_code || '',
          reputation: c?.reputation || 70, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: 0, pts: 0,
        });
      }
    }
    if (!m.played) continue;
    const th = gMap[gn].get(m.home_club_id);
    const ta = gMap[gn].get(m.away_club_id);
    th.p++; ta.p++;
    th.gf += m.home_goals; th.ga += m.away_goals;
    ta.gf += m.away_goals; ta.ga += m.home_goals;
    if (m.home_goals > m.away_goals) { th.w++; th.pts += 3; ta.l++; }
    else if (m.home_goals < m.away_goals) { ta.w++; ta.pts += 3; th.l++; }
    else { th.d++; th.pts += 1; ta.d++; ta.pts += 1; }
  }
  const out: Record<string, any[]> = {};
  for (const gn of ['A', 'B', 'C', 'D']) {
    const arr = Array.from(gMap[gn].values());
    arr.forEach((r) => { r.gd = r.gf - r.ga; });
    arr.sort((a, b) => (b.pts - a.pts) || (b.gd - a.gd) || (b.gf - a.gf) || (b.reputation - a.reputation));
    arr.forEach((r, idx) => { r.rank = idx + 1; });
    out[gn] = arr;
  }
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

function generateSecondaryCup(clubsMap: Record<string, any>, myClubId: number, myLg: string, season: number, nextMid: () => number): any[] {
  const cfg = LCUP_CONFIG[myLg];
  if (!cfg) return [];
  const pairLgs = domesticPairLeagues(myLg);
  const dates = cfg.dates(season);
  const candidates = (Object.values(clubsMap) as any[])
    .filter((c) => pairLgs.includes(c.league_code))
    .sort((a, b) => b.reputation - a.reputation);

  if (cfg.teams === 16) {
    const pool = candidates.slice(0, 16).map((c) => c.club_id);
    if (!pool.includes(myClubId) && pool.length) pool[pool.length - 1] = myClubId;
    return generateCupR16(pool, season, 'LCUP', cfg.name, dates[1], nextMid);
  }
  if (cfg.teams === 4) {
    const pool = candidates.slice(0, 4).map((c) => c.club_id);
    if (pool.length < 4) return [];
    const sh = shuffle(pool);
    return [
      {
        match_id: nextMid(), season, competition: 'LCUP', round_label: `${cfg.name} 半决赛`, round_num: 3,
        match_date: dates[3], home_club_id: sh[0], away_club_id: sh[1], is_knockout: 1, played: 0, home_goals: 0, away_goals: 0, scorers: [],
      },
      {
        match_id: nextMid(), season, competition: 'LCUP', round_label: `${cfg.name} 半决赛`, round_num: 3,
        match_date: dates[3], home_club_id: sh[2], away_club_id: sh[3], is_knockout: 1, played: 0, home_goals: 0, away_goals: 0, scorers: [],
      },
    ];
  }
  if (cfg.teams === 2) {
    const pool = candidates.slice(0, 2).map((c) => c.club_id);
    if (pool.length < 2) return [];
    return [
      {
        match_id: nextMid(), season, competition: 'LCUP', round_label: `${cfg.name} 决赛`, round_num: 4,
        match_date: dates[4], home_club_id: pool[0], away_club_id: pool[1], is_knockout: 1, played: 0, home_goals: 0, away_goals: 0, scorers: [],
      },
    ];
  }
  return [];
}

const ZH_SEARCH_ALIASES: Record<string, string[]> = {
  'c罗': ['克里斯蒂亚诺·罗纳尔多', 'cristiano ronaldo'],
  '总裁': ['克里斯蒂亚诺·罗纳尔多'],
  '梅西': ['利昂内尔·梅西', 'lionel messi'],
  '姆总': ['基利安·姆巴佩', 'mbappe'],
  '魔人': ['埃尔林·哈兰德', 'haaland'],
  '丁丁': ['凯文·德布劳内', 'de bruyne'],
  '魔笛': ['卢卡·莫德里奇', 'modric'],
  '法老': ['穆罕默德·萨拉赫', 'salah'],
  '内少': ['内马尔', 'neymar'],
  '贝林': ['裘德·贝林厄姆', 'bellingham'],
  '小熊': ['维尼修斯', 'vinicius'],
  '莱万': ['罗伯特·莱万多夫斯基', 'lewandowski'],
};

async function localizeSaveIfNeeded(save: any): Promise<void> {
  if (save.zh_localized_v1) return;
  try {
    const [meta, core] = await Promise.all([
      fetchGzipJson('meta.json.gz'),
      fetchGzipJson('players_core.json.gz'),
    ]);
    for (const [cidStr, c] of Object.entries(save.clubs) as [string, any][]) {
      const mi = meta.clubs[cidStr];
      if (mi && mi[0]) {
        c.name = mi[0];
        if (mi[1]) c.country = mi[1];
      }
    }
    const coreMap = new Map<number, any[]>();
    for (const r of core.rows) coreMap.set(r[0], r);
    for (const p of save.players) {
      const cm = coreMap.get(p.player_id);
      if (cm) {
        p.name = cm[1];
        p.en_name = cm[10] || p.en_name || '';
        p.nationality = core.nats[cm[5]] || p.nationality;
      }
    }
    save.zh_localized_v1 = true;
    await persistSave(save);
  } catch {
    // ignore if offline
  }
}

function ensureSecondaryCupIfNeeded(save: any): boolean {
  if (save.meta.season_finished === '1') return false;
  const season = Number(save.meta.current_season);
  const hasLcup = save.fixtures.some((f: any) => f.season === season && f.competition === 'LCUP');
  if (hasLcup) return false;
  const cid = Number(save.meta.player_club_id);
  const myLg = save.clubs[String(cid)]?.league_code;
  if (!myLg || !LCUP_CONFIG[myLg]) return false;
  const nextMid = () => ++save.next_match_id;
  const added = generateSecondaryCup(save.clubs, cid, myLg, season, nextMid);
  if (!added.length) return false;
  const curDate = save.meta.current_date;
  for (const m of added) {
    if (m.match_date <= curDate) m.match_date = addDays(curDate, 5);
  }
  save.fixtures.push(...added);
  return true;
}

async function loadSave(saveId: string): Promise<any> {
  if (saveCache.has(saveId)) {
    const cached = saveCache.get(saveId);
    if (!cached.zh_localized_v1) await localizeSaveIfNeeded(cached);
    if (ensureSecondaryCupIfNeeded(cached)) await persistSave(cached);
    return cached;
  }
  const s = await idbGetSave(saveId);
  if (!s) throw new Error(`Save ${saveId} not found`);
  saveCache.set(saveId, s);
  if (!s.zh_localized_v1) await localizeSaveIfNeeded(s);
  if (ensureSecondaryCupIfNeeded(s)) await persistSave(s);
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

function aiAutoManageLineup(save: any, clubId: number) {
  const club = save.clubs[String(clubId)];
  if (!club) return ensureClubLineup(save, clubId);
  const formation = club.formation || '4-3-3';
  const squad = save.players.filter((p: any) => p.club_id === clubId && !p.retired);
  // Realistic fatigue & morale rotation: rest exhausted players (<72% fitness) when close subs exist
  const weighted = squad.map((p: any) => {
    const f = p.fitness ?? 95;
    const m = p.morale ?? 75;
    const fitW = f < 60 ? 0.78 : f < 72 ? 0.89 : f < 80 ? 0.96 : 1.0;
    const morW = m < 45 ? 0.94 : m >= 85 ? 1.02 : 1.0;
    return {
      ...p,
      ovr: p.injured_days > 0 ? 1 : Math.round(p.ovr * fitW * morW),
    };
  });
  const picked = autoPickLineup(weighted, formation);
  club.lineup = { starters: picked.starters, bench: picked.bench };
  return ensureClubLineup(save, clubId);
}

function aiAutoManageTraining(save: any) {
  const myCid = Number(save.meta.player_club_id);
  const season = Number(save.meta.current_season);
  const club = save.clubs[String(myCid)];
  const squad = save.players.filter((p: any) => p.club_id === myCid && !p.retired);
  const first = squad.filter((p: any) => !p.is_youth);
  const avgFit = first.length ? first.reduce((s: number, p: any) => s + (p.fitness ?? 95), 0) / first.length : 95;
  const mentality = Number(club?.tactics?.mentality ?? 0);
  const youngStars = squad.filter((p: any) => season - p.birth_year <= 21 && p.potential >= 80).length;

  let teamFocus = 'balanced';
  let intensity = 'normal';
  if (avgFit < 78) {
    teamFocus = 'recovery';
    intensity = 'light';
  } else if (youngStars >= 4) {
    teamFocus = 'youth';
  } else if (mentality >= 1) {
    teamFocus = 'attacking';
  } else if (mentality <= -1) {
    teamFocus = 'defending';
  } else if (Number(club?.tactics?.tempo ?? 1) === 0) {
    teamFocus = 'playmaking';
  }

  save.training_plan = {
    ...(save.training_plan || { coach_level: 3 }),
    team_focus: teamFocus,
    intensity,
  };

  const posFocus: Record<string, string> = {
    ST: 'sho',
    LW: 'dri',
    RW: 'dri',
    AM: 'pas',
    CM: 'pas',
    DM: 'def',
    CB: 'def',
    LB: 'pac',
    RB: 'pac',
    GK: 'phy',
  };
  for (const p of squad) {
    p.individual_focus = posFocus[p.pos] || '';
  }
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

  // Full European Group Stage (rounds 1..6) -> Knockout (7=QF, 8=SF, 9=Final)
  if (EURO_META[comp]) {
    const maxR = Math.max(...compMatches.map((f: any) => f.round_num));
    if (maxR >= 9) return;
    const meta = EURO_META[comp];
    const koDates = meta.koDates(season);

    if (maxR <= 6) {
      // Check if ALL group stage matches are complete
      const groupPending = compMatches.some((f: any) => f.round_num <= 6 && !f.played);
      if (groupPending) return;
      const groups = computeEuroGroups(save, comp, season);
      const pairs: [number, number][] = [];
      if (groups.A?.length >= 2 && groups.B?.length >= 2) {
        pairs.push([groups.A[0].club_id, groups.B[1].club_id]);
        pairs.push([groups.B[0].club_id, groups.A[1].club_id]);
      }
      if (groups.C?.length >= 2 && groups.D?.length >= 2) {
        pairs.push([groups.C[0].club_id, groups.D[1].club_id]);
        pairs.push([groups.D[0].club_id, groups.C[1].club_id]);
      }
      let rdate = koDates[7];
      if (rdate <= save.meta.current_date) rdate = addDays(save.meta.current_date, 10);
      for (const [h, a] of pairs) {
        for (const id of [h, a]) {
          const cl = save.clubs[String(id)];
          if (cl) {
            cl.euro_comp = comp;
            cl.euro_stage = 'QF';
            if (comp === 'UCL') cl.ucl_status = 'QF';
          }
        }
        save.next_match_id += 1;
        save.fixtures.push({
          match_id: save.next_match_id, season, competition: comp, round_label: `${meta.name} 1/4决赛`,
          round_num: 7, match_date: rdate, home_club_id: h, away_club_id: a,
          is_knockout: 1, played: 0, home_goals: 0, away_goals: 0, scorers: [],
        });
      }
      return;
    }

    // Knockout rounds 7 (QF) -> 8 (SF) -> 9 (Final)
    const curRound = compMatches.filter((f: any) => f.round_num === maxR);
    if (curRound.some((f: any) => !f.played)) return;
    const winners = curRound.map((m: any) => (m.home_goals >= m.away_goals ? m.home_club_id : m.away_club_id));
    if (winners.length < 2) return;
    const nextR = maxR + 1;
    const stageLabel = nextR === 8 ? '半决赛' : '决赛';
    const stageCode = nextR === 8 ? 'SF' : 'FINAL';
    let rdate = koDates[nextR] || `${season + 1}-05-26`;
    if (rdate <= save.meta.current_date) rdate = addDays(save.meta.current_date, 10);

    for (const wid of winners) {
      const cl = save.clubs[String(wid)];
      if (cl) {
        cl.euro_comp = comp;
        cl.euro_stage = stageCode;
        if (comp === 'UCL') cl.ucl_status = stageCode;
      }
    }
    for (let i = 0; i < winners.length - 1; i += 2) {
      save.next_match_id += 1;
      save.fixtures.push({
        match_id: save.next_match_id, season, competition: comp, round_label: `${meta.name} ${stageLabel}`,
        round_num: nextR, match_date: rdate, home_club_id: winners[i], away_club_id: winners[i + 1],
        is_knockout: 1, played: 0, home_goals: 0, away_goals: 0, scorers: [],
      });
    }
    return;
  }

  // Domestic Cup & League/Super Cup (R16=1 -> QF=2 -> SF=3 -> Final=4)
  const maxR = Math.max(...compMatches.map((f: any) => f.round_num));
  if (maxR >= 4) return;
  const curRound = compMatches.filter((f: any) => f.round_num === maxR);
  if (curRound.some((f: any) => !f.played)) return;

  const winners = curRound.map((m: any) => (m.home_goals >= m.away_goals ? m.home_club_id : m.away_club_id));
  if (winners.length < 2) return;
  const nextR = maxR + 1;
  const stageNames: Record<number, string> = { 2: '8强', 3: '半决赛', 4: '决赛' };
  const myCid = Number(save.meta.player_club_id);
  const myLg = save.clubs[String(myCid)]?.league_code || 'GB1';
  const isLcup = comp === 'LCUP';
  const cupTitle = isLcup ? (LCUP_CONFIG[myLg]?.name || '联赛杯') : (CUP_NAMES[myLg] || '国内杯赛');
  const dates: Record<number, string> = isLcup
    ? (LCUP_CONFIG[myLg]?.dates(season) || { 2: `${season}-11-01`, 3: `${season + 1}-01-14`, 4: `${season + 1}-02-26` })
    : { 2: `${season + 1}-02-26`, 3: `${season + 1}-04-05`, 4: `${season + 1}-05-24` };
  let rdate = dates[nextR] || `${season + 1}-05-25`;
  if (rdate <= save.meta.current_date) rdate = addDays(save.meta.current_date, 10);

  for (let i = 0; i < winners.length - 1; i += 2) {
    save.next_match_id += 1;
    save.fixtures.push({
      match_id: save.next_match_id,
      season,
      competition: comp,
      round_label: `${cupTitle} ${stageNames[nextR]}`,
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

function advanceAllCups(save: any, season: number) {
  advanceKnockoutIfReady(save, season, 'UCL');
  advanceKnockoutIfReady(save, season, 'UEL');
  advanceKnockoutIfReady(save, season, 'UECL');
  advanceKnockoutIfReady(save, season, 'CUP');
  advanceKnockoutIfReady(save, season, 'LCUP');
}

function recordFinalTrophy(save: any, m: any) {
  const isEuro = Boolean(EURO_META[m.competition]);
  const finalRound = isEuro ? 9 : 4;
  if (m.round_num !== finalRound) return;
  const winnerId = m.home_goals >= m.away_goals ? m.home_club_id : m.away_club_id;
  const loserId = m.home_goals >= m.away_goals ? m.away_club_id : m.home_club_id;
  const wClub = save.clubs[String(winnerId)];
  const lClub = save.clubs[String(loserId)];
  if (!wClub) return;

  if (isEuro) {
    const meta = EURO_META[m.competition];
    wClub.euro_comp = m.competition;
    wClub.euro_stage = 'WINNER';
    wClub.season_prize_money = (wClub.season_prize_money || 0) + meta.prizes.WINNER;
    if (lClub) {
      lClub.euro_comp = m.competition;
      lClub.euro_stage = 'RUNNER_UP';
      lClub.season_prize_money = (lClub.season_prize_money || 0) + meta.prizes.RUNNER_UP;
    }
    if (m.competition === 'UCL') {
      wClub.ucl_status = 'WINNER';
      wClub.titles_ucl = (wClub.titles_ucl || 0) + 1;
      if (lClub) lClub.ucl_status = 'RUNNER_UP';
    } else if (m.competition === 'UEL') {
      wClub.titles_uel = (wClub.titles_uel || 0) + 1;
    } else if (m.competition === 'UECL') {
      wClub.titles_uecl = (wClub.titles_uecl || 0) + 1;
    }
    const qualNote =
      m.competition === 'UEL'
        ? ' 并自动获得下赛季欧冠正赛资格！'
        : m.competition === 'UECL'
        ? ' 并自动获得下赛季欧联杯正赛资格！'
        : ' 下赛季商业赞助与转会预算将大幅飙升！';
    addInbox(
      save, m.match_date, 'trophy',
      `${meta.name}冠军诞生：${wClub.name} 登顶`,
      `${wClub.name} 在${meta.name}决赛中夺冠，斩获 ${fmtEurLocal(meta.prizes.WINNER)} 冠军奖金！${qualNote}`
    );
  } else if (m.competition === 'CUP' || m.competition === 'LCUP') {
    const myCid = Number(save.meta.player_club_id);
    const myLg = save.clubs[String(myCid)]?.league_code || 'GB1';
    const cupName = m.competition === 'LCUP' ? (LCUP_CONFIG[myLg]?.name || '联赛杯') : (CUP_NAMES[myLg] || '国内杯赛');
    const prize = m.competition === 'LCUP' ? 8_000_000 : 12_000_000;
    wClub.titles_cup = (wClub.titles_cup || 0) + 1;
    wClub.season_prize_money = (wClub.season_prize_money || 0) + prize;
    addInbox(
      save, m.match_date, 'trophy',
      `${cupName}夺冠：${wClub.name} 问鼎冠军`,
      `${wClub.name} 赢得${cupName}冠军，斩获 ${fmtEurLocal(prize)} 冠军奖金！`
    );
  }
}

function rollSeasonForm(): number {
  // Approximate bounded normal [-1.4, +1.4] modeling season-long tactical cohesion / injury fortune
  const u = (Math.random() + Math.random() + Math.random() - 1.5) * 1.25;
  return Math.max(-1.4, Math.min(1.4, Math.round(u * 100) / 100));
}

function simAiFixture(save: any, m: any, ovrCache: Map<number, number>, attCache: Map<number, any[]>) {
  const getOvr = (cid: number) => {
    if (ovrCache.has(cid)) return ovrCache.get(cid)!;
    const club = save.clubs[String(cid)];
    const ps = save.players.filter((p: any) => p.club_id === cid && !p.retired && !p.is_youth).sort((a: any, b: any) => b.ovr - a.ovr).slice(0, 11);
    let val: number;
    if (ps.length >= 8) {
      val = ps.reduce((s: number, p: any) => s + p.ovr, 0) / ps.length;
    } else if (club?.reputation) {
      // Fallback anchor to club historical reputation if raw dataset snapshot has <8 senior players (e.g. Atalanta 2023)
      val = Math.max(66, Math.min(86, club.reputation - 2));
    } else {
      val = ps.length ? ps.reduce((s: number, p: any) => s + p.ovr, 0) / ps.length : 66;
    }
    if (club && typeof club.season_form !== 'number') club.season_form = rollSeasonForm();
    const eff = val + (club?.season_form || 0);
    ovrCache.set(cid, eff);
    return eff;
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
  if (EURO_META[m.competition] || m.competition === 'CUP' || m.competition === 'LCUP') recordFinalTrophy(save, m);
}

function applyDailyRecovery(save: any, curDate: string) {
  const myCid = Number(save.meta.player_club_id);
  const season = Number(save.meta.current_season);
  const plan = save.training_plan || { team_focus: 'balanced', intensity: 'normal', coach_level: 3 };
  const focusMod = plan.team_focus === 'recovery' ? 3.2 : plan.team_focus === 'physical' ? -1.4 : 0;
  const intMod = plan.intensity === 'light' ? 2.2 : plan.intensity === 'high' ? -2.2 : 0;

  for (const p of save.players) {
    if (p.retired) continue;
    if (p.injured_days > 0) {
      p.injured_days = Math.max(0, p.injured_days - 1);
      if (p.injured_days === 0) {
        p.fitness = Math.max(76, Math.min(86, p.fitness ?? 78));
        p.morale = Math.min(99, (p.morale ?? 70) + 5);
        if (p.club_id === myCid) {
          p.morale_reason = '伤愈复出，重返训练场';
          addInbox(save, curDate, 'medical', `伤愈复出：${p.name} 恢复合练`, `${p.name} 已完成康复训练，现可随时出场比赛（当前体能 ${Math.round(p.fitness)}%）。`);
        }
      }
      continue;
    }

    const age = season - p.birth_year;
    const ageMult = age <= 23 ? 1.15 : age <= 29 ? 1.0 : age <= 33 ? 0.82 : 0.68;
    const phyMult = 0.86 + ((p.phy ?? 70) / 100) * 0.28;
    const baseGain = 9.5 * ageMult * phyMult;
    const mod = p.club_id === myCid ? focusMod + intMod : 0;
    const dailyGain = Math.max(3.5, baseGain + mod);
    p.fitness = Math.min(100, Math.round(((p.fitness ?? 95) + dailyGain) * 10) / 10);
  }
}

function applyWeeklyTraining(save: any, curDate: string) {
  if ((save.meta.game_mode || 'pro') === 'beginner') {
    aiAutoManageTraining(save);
  }
  const myCid = Number(save.meta.player_club_id);
  const season = Number(save.meta.current_season);
  const plan = save.training_plan || { team_focus: 'balanced', intensity: 'normal', coach_level: 3 };
  const focus = TRAINING_FOCUSES[plan.team_focus] || TRAINING_FOCUSES.balanced;
  const intMult = plan.intensity === 'light' ? 0.65 : plan.intensity === 'high' ? 1.42 : 1.0;
  const month = Number(curDate.slice(5, 7));

  // Compute club standing baseline for realistic weekly morale drift
  const myClub = save.clubs[String(myCid)];
  const standings = myClub ? computeStandings(save, myClub.league_code, season) : [];
  const myRow = standings.find((r) => r.club_id === myCid);
  const totalT = Math.max(18, standings.length);
  let clubBaseline = 74;
  if (myRow && myRow.p >= 3) {
    if (myRow.rank <= 2) clubBaseline = 82;
    else if (myRow.rank <= 5) clubBaseline = 77;
    else if (myRow.rank > totalT - 3) clubBaseline = 60;
    else if (myRow.rank > totalT - 6) clubBaseline = 67;
  }

  for (const p of save.players) {
    if (p.retired) continue;
    if (p.club_id !== myCid) continue;
    const age = season - p.birth_year;

    // High-intensity training muscle strain risk if tired
    if (p.injured_days === 0 && plan.intensity === 'high' && (p.fitness ?? 95) < 74) {
      if (Math.random() < 0.022 * ((p.injury_proneness || 6) / 7)) {
        p.injured_days = 10 + Math.floor(Math.random() * 16);
        p.morale = Math.max(25, (p.morale ?? 75) - 6);
        p.morale_reason = '高强度训练拉伤，正在恢复';
        addInbox(save, curDate, 'medical', `训练伤病：${p.name} 肌肉拉伤`, `由于高强度训练负荷过大且体能未恢复，${p.name} 拉伤预计缺阵 ${p.injured_days} 天。`);
      }
    }

    // Gentle weekly morale mean reversion toward personal baseline
    const targetMorale =
      p.injured_days > 0
        ? 58
        : p.transfer_listed
        ? 52
        : (p.missed_matches || 0) >= 3
        ? 55
        : clubBaseline;
    const curM = p.morale ?? 75;
    p.morale = Math.max(20, Math.min(99, Math.round(curM + (targetMorale - curM) * 0.14)));
    if (!p.morale_reason) {
      p.morale_reason = p.morale >= 84 ? '球队战绩出色，士气高涨' : p.morale >= 68 ? '心态平稳，专注训练' : '期待用表现赢得更多信心';
    }

    const headroom = Math.max(0, p.potential - p.ovr);
    const avgRat = p.season_rating_cnt > 0 ? p.season_rating_sum / p.season_rating_cnt : 6.6;
    const ind = p.individual_focus || '';
    let wDelta = 0;
    if (p.injured_days === 0) {
      let ageF = age <= 21 ? 1.45 : age <= 26 ? 1.0 : age <= 30 ? 0.45 : -0.15;
      if (plan.team_focus === 'youth' && age <= 21) ageF *= 1.4;
      const perfF = (avgRat - 6.5) * 0.14;
      const morF = ((p.morale ?? 75) - 70) / 140;
      const ptB = p.season_apps >= 5 ? 0.05 : age <= 23 && !p.is_youth && month >= 11 ? -0.03 : 0;
      let raw = 0.045 * ageF * focus.growth * intMult + perfF * 0.25 + morF * 0.07 + ptB + (ind ? 0.06 : 0);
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

  // Track loaned-out players' match development & growth every Monday (once per week!)
  for (const lp of save.players) {
    if (lp.retired || lp.loan_parent_club_id !== myCid || lp.club_id === myCid) continue;
    const age = season - lp.birth_year;
    const hostClub = save.clubs[String(lp.club_id)];
    const leagueBonus = hostClub && BIG5_CODES.includes(hostClub.league_code) ? 1.25 : 1.0;
    const ageF = age <= 21 ? 1.55 : age <= 24 ? 1.1 : 0.4;
    const gain = Math.min(0.22, 0.058 * ageF * leagueBonus);
    lp.dynamic_delta = Math.min(9, (lp.dynamic_delta || 0) + gain);
    lp.ovr = Math.max(45, Math.min(99, Math.round(lp.base_ovr + lp.dynamic_delta)));
    if (Math.random() < 0.8) {
      lp.season_apps = (lp.season_apps || 0) + 1;
      if (['ST', 'LW', 'RW', 'AM'].includes(lp.pos) && Math.random() < 0.28) lp.season_goals = (lp.season_goals || 0) + 1;
      else if (['CM', 'DM', 'LB', 'RB'].includes(lp.pos) && Math.random() < 0.16) lp.season_assists = (lp.season_assists || 0) + 1;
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
    `转会报价：${buyer.name} 报价求购 ${target.name}`,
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

  async getSaves(ownerEmail?: string) {
    const all = await idbListSaves();
    const normEmail = ownerEmail?.trim().toLowerCase() || '';
    const filtered = normEmail
      ? all.filter((s) => (s.owner_email || '').toLowerCase() === normEmail)
      : all;
    const saves = filtered
      .map((s) => {
        const cid = Number(s.meta.player_club_id);
        const club = s.clubs[String(cid)];
        return {
          save_id: s.save_id,
          owner_email: s.owner_email || '',
          manager_name: s.meta.manager_name,
          club_id: cid,
          club_name: club?.name || 'Unknown',
          league_code: club?.league_code || 'GB1',
          season: Number(s.meta.current_season),
          start_season: Number(s.meta.start_season),
          current_date: s.meta.current_date,
          game_mode: s.meta.game_mode || 'pro',
          transfer_budget: club?.transfer_budget || 0,
          reputation: club?.reputation || 75,
          updated_at: s.updated_at || 0,
        };
      })
      .sort((a, b) => b.updated_at - a.updated_at);
    return { saves };
  },

  async exportSaveJson(saveId: string): Promise<string> {
    const save = await loadSave(saveId);
    return JSON.stringify(save);
  },

  async importSaveJson(jsonText: string, ownerEmail: string) {
    const parsed = JSON.parse(jsonText);
    if (!parsed || !parsed.meta || !parsed.clubs || !Array.isArray(parsed.players)) {
      throw new Error('存档文件格式无效');
    }
    const newId = `save_imp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    parsed.save_id = newId;
    parsed.meta.save_id = newId;
    parsed.owner_email = ownerEmail.trim().toLowerCase();
    parsed.updated_at = Date.now();
    await persistSave(parsed);
    return { save_id: newId };
  },

  async createSave(season: number, clubId: number, managerName: string, ownerEmail = '', gameMode: 'pro' | 'beginner' = 'pro') {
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
        ucl_status: 'NONE', euro_comp: 'NONE', euro_stage: 'NONE',
        titles_league: 0, titles_ucl: 0, titles_uel: 0, titles_uecl: 0, titles_cup: 0,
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
        en_name: cm[10] || '',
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
        fitness: 93 + (pid % 7),
        morale: Math.max(66, Math.min(84, 72 + (pid % 11) - 3 + (s[2] ? 3 : 0))),
        morale_reason: s[2] ? '渴望证明自己，冲击一线队' : '赛季备战状态良好',
        missed_matches: 0,
        injured_days: 0,
        transfer_listed: 0,
        loan_parent_club_id: 0,
        loan_wage_share: 1.0,
        loan_buy_option: 0,
        loan_until_season: 0,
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

    // Full 3-Tier European Competitions (UCL 16 + UEL 16 + UECL 16: Group Stage + Knockout!)
    const uclClubs: number[] = [];
    const uelClubs: number[] = [];
    const ueclClubs: number[] = [];
    const usedEuro = new Set<number>();
    const quotas: [string, number, number, number][] = [
      ['GB1', 4, 3, 3],
      ['ES1', 4, 3, 3],
      ['IT1', 3, 3, 3],
      ['L1', 3, 3, 3],
      ['FR1', 2, 4, 4],
    ];
    for (const [lg, qUcl, qUel, qUecl] of quotas) {
      const ranked = meta.club_seasons
        .filter((r: any[]) => r[1] === season && r[2] === lg)
        .sort((a: any[], b: any[]) => a[3] - b[3])
        .map((r: any[]) => r[0]);
      for (const id of ranked.slice(0, qUcl)) { uclClubs.push(id); usedEuro.add(id); }
      for (const id of ranked.slice(qUcl, qUcl + qUel)) { if (!usedEuro.has(id)) { uelClubs.push(id); usedEuro.add(id); } }
      for (const id of ranked.slice(qUcl + qUel, qUcl + qUel + qUecl)) { if (!usedEuro.has(id)) { ueclClubs.push(id); usedEuro.add(id); } }
    }
    uclClubs.forEach((id) => { if (clubs[String(id)]) { clubs[String(id)].ucl_status = 'GROUP'; clubs[String(id)].euro_comp = 'UCL'; clubs[String(id)].euro_stage = 'GROUP'; } });
    uelClubs.forEach((id) => { if (clubs[String(id)]) { clubs[String(id)].euro_comp = 'UEL'; clubs[String(id)].euro_stage = 'GROUP'; } });
    ueclClubs.forEach((id) => { if (clubs[String(id)]) { clubs[String(id)].euro_comp = 'UECL'; clubs[String(id)].euro_stage = 'GROUP'; } });
    fixtures.push(...generateEuroGroups(uclClubs, season, 'UCL', nextMid));
    fixtures.push(...generateEuroGroups(uelClubs, season, 'UEL', nextMid));
    fixtures.push(...generateEuroGroups(ueclClubs, season, 'UECL', nextMid));

    // Domestic Main Cup (FA Cup / Copa del Rey / Coppa Italia / DFB-Pokal / Coupe de France) + League/Super Cup
    const myClub = clubs[String(clubId)];
    const pairLgs = domesticPairLeagues(myClub.league_code);
    const cupPool = (Object.values(clubs) as any[])
      .filter((c) => pairLgs.includes(c.league_code))
      .sort((a, b) => b.reputation - a.reputation)
      .slice(0, 16)
      .map((c) => c.club_id);
    if (!cupPool.includes(clubId) && cupPool.length) cupPool[cupPool.length - 1] = clubId;
    fixtures.push(...generateCupR16(cupPool, season, 'CUP', CUP_NAMES[myClub.league_code] || '国内杯赛', `${season + 1}-01-11`, nextMid));
    fixtures.push(...generateSecondaryCup(clubs, clubId, myClub.league_code, season, nextMid));

    const saveId = `save_${season}_${clubId}_${Math.random().toString(36).slice(2, 8)}`;
    const startDate = `${season}-07-01`;
    const save: any = {
      save_id: saveId,
      zh_localized_v1: true,
      owner_email: ownerEmail.trim().toLowerCase(),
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
        game_mode: gameMode,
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

    if (gameMode === 'beginner') {
      aiAutoManageLineup(save, clubId);
      aiAutoManageTraining(save);
    } else {
      ensureClubLineup(save, clubId);
    }
    const firstCnt = players.filter((p) => p.club_id === clubId && !p.is_youth).length;
    const youthCnt = players.filter((p) => p.club_id === clubId && p.is_youth).length;
    const modeNote =
      gameMode === 'beginner'
        ? '\n当前为「新手版」：你只需专注引援、出售球员与战术方向，首发轮换、日常训练与临场执教均由 AI 智能托管。'
        : '\n当前为「专业版」：由你全面掌控转会、首发阵容、训练计划与 2D 临场指挥。';
    addInbox(
      save, startDate, 'board',
      `欢迎执教 ${myClub.name}（${season}/${String(season + 1).slice(-2)} 赛季）`,
      `董事会正式任命 ${managerName} 为 ${myClub.name} 主教练。\n本赛季历史真实转会预算：${fmtEurLocal(myClub.transfer_budget)}，周薪预算：${fmtEurLocal(myClub.wage_budget_weekly)}/周。\n一线队现有 ${firstCnt} 名球员，青训梯队 ${youthCnt} 名小将。${modeNote}`
    );
    addInbox(
      save, startDate, 'scout',
      `球探报告：${season} 年转会市场已开启`,
      `全球真实数据库已同步至 ${season} 年夏窗（共 ${players.length.toLocaleString()} 名真实活跃球员）。尚未到青训年龄的未来巨星将在其真实年份陆续涌现！`
    );

    await persistSave(save);
    return { save_id: saveId, club_name: myClub.name, season, current_date: startDate };
  },

  async setGameMode(saveId: string, mode: 'pro' | 'beginner') {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    save.meta.game_mode = mode;
    if (mode === 'beginner') {
      aiAutoManageLineup(save, cid);
      aiAutoManageTraining(save);
    }
    save.updated_at = Date.now();
    await persistSave(save);
    return { ok: true, game_mode: mode };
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
      upcoming_fixtures: myUnplayed.slice(0, 6).map(enrichFix),
      recent_matches: myPlayed.slice(0, 6).map(enrichFix),
      inbox: save.inbox.slice(0, 20),
      unread_inbox: save.inbox.filter((m: any) => !m.is_read).length,
      pending_offers: save.transfer_offers.filter((o: any) => o.status === 'PENDING').length,
      squad_summary: {
        total: mySquad.length,
        youth_cnt: youthCnt,
        injured_cnt: mySquad.filter((p: any) => p.injured_days > 0).length,
        tired_cnt: first.filter((p: any) => !p.injured_days && (p.fitness ?? 95) < 75).length,
        unhappy_cnt: first.filter((p: any) => (p.morale ?? 75) < 55).length,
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
    const { formation, tactics, starters, bench } =
      (save.meta.game_mode || 'pro') === 'beginner'
        ? aiAutoManageLineup(save, cid)
        : ensureClubLineup(save, cid);
    const allP = save.players
      .filter((p: any) => p.club_id === cid && !p.retired)
      .map((p: any) => ({
        ...p,
        age: season - p.birth_year,
        is_loaned_in: Boolean(p.loan_parent_club_id && p.loan_parent_club_id !== cid),
        loan_parent_name: p.loan_parent_club_id ? save.clubs[String(p.loan_parent_club_id)]?.name || '' : '',
      }))
      .sort((a: any, b: any) => a.is_youth - b.is_youth || b.ovr - a.ovr);
    const loanedOut = save.players
      .filter((p: any) => !p.retired && p.loan_parent_club_id === cid && p.club_id !== cid)
      .map((p: any) => ({
        ...p,
        age: season - p.birth_year,
        host_club_name: save.clubs[String(p.club_id)]?.name || '',
        host_league_code: save.clubs[String(p.club_id)]?.league_code || 'OTHER',
      }))
      .sort((a: any, b: any) => b.ovr - a.ovr);
    return {
      season,
      formation,
      tactics,
      starter_ids: starters.map((p: any) => p.player_id),
      bench_ids: bench.map((p: any) => p.player_id),
      first_team: allP.filter((p: any) => !p.is_youth),
      youth_team: allP.filter((p: any) => p.is_youth),
      loaned_out: loanedOut,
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
    if (payload.auto_pick || !payload.starters?.length || (save.meta.game_mode || 'pro') === 'beginner') {
      aiAutoManageLineup(save, cid);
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
    p.morale = Math.min(99, (p.morale ?? 75) + 8);
    p.morale_reason = '刚获提拔升入一线队，斗志昂扬';
    addInbox(save, save.meta.current_date, 'youth', `青训提拔：${p.name} 进入一线队`, `${p.name}（${p.pos}，能力 ${p.ovr}/潜力 ${p.potential}）正式升入一线队！`);
    await persistSave(save);
    return { ok: true };
  },

  async toggleTransferList(saveId: string, playerId: number) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const p = save.players.find((x: any) => x.player_id === playerId && x.club_id === cid);
    if (!p) throw new Error('球员不在本队');
    p.transfer_listed = p.transfer_listed ? 0 : 1;
    if (p.transfer_listed) {
      p.morale = Math.max(25, (p.morale ?? 75) - 10);
      p.morale_reason = '被俱乐部挂牌出售，情绪低落';
    } else {
      p.morale = Math.min(95, (p.morale ?? 65) + 6);
      p.morale_reason = '俱乐部撤销挂牌，重获信任';
    }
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
        const hay = `${p.name} ${p.en_name || ''} ${cl?.name || ''} ${p.nationality}`.toLowerCase();
        const aliasTerms = ZH_SEARCH_ALIASES[q];
        const matched = hay.includes(q) || (aliasTerms ? aliasTerms.some((t) => hay.includes(t)) : false);
        if (!matched) continue;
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
        loan_fee_est: p.club_id === 0 ? 0 : Math.max(50_000, Math.round(p.market_value * (age <= 22 ? 0.06 : 0.1))),
        buy_option_est: p.club_id === 0 ? 0 : Math.max(200_000, Math.round(p.market_value * potPrem * 1.15)),
        is_already_loaned: Boolean(p.loan_parent_club_id && p.loan_parent_club_id > 0),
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
    addInbox(save, curDate, 'transfer', `官宣加盟：${p.name} 加盟 ${myClub.name}`, `${myClub.name} 以 ${fmtEurLocal(fee)} 从 ${sellerName} 签下 ${p.name}（${p.pos}，能力 ${p.ovr}/潜力 ${p.potential}）！`);
    await persistSave(save);
    return { accepted: true, message: `签约成功！${p.name} 以 ${fmtEurLocal(fee)} 正式加盟！` };
  },

  async submitLoanBid(saveId: string, playerId: number, loanFee: number, wageShare: number, buyOption: number) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const curDate = save.meta.current_date;
    const myClub = save.clubs[String(cid)];
    const p = save.players.find((x: any) => x.player_id === playerId && !x.retired);
    if (!p) throw new Error('球员不存在');
    if (p.club_id === cid) return { accepted: false, reason: '该球员已经在本队阵中。' };
    if (p.club_id === 0) return { accepted: false, reason: '自由球员无需租借，请直接使用永久免签。' };
    if (p.loan_parent_club_id && p.loan_parent_club_id > 0) {
      return { accepted: false, reason: '该球员目前正处于外租状态，本赛季无法再次转租。' };
    }

    const fee = Math.max(0, Math.round(loanFee));
    const share = Math.max(0.3, Math.min(1.0, Number(wageShare)));
    const opt = Math.max(0, Math.round(buyOption));
    if (fee > myClub.transfer_budget) {
      return { accepted: false, reason: `转会预算不足以支付 ${fmtEurLocal(fee)} 租借费！` };
    }

    const seller = save.clubs[String(p.club_id)];
    const sellerSquad = save.players
      .filter((x: any) => x.club_id === p.club_id && !x.retired && !x.is_youth)
      .sort((a: any, b: any) => b.ovr - a.ovr);
    const rankInClub = sellerSquad.findIndex((x: any) => x.player_id === p.player_id);
    const isCoreStar = rankInClub >= 0 && rankInClub < 4 && p.ovr >= 80;
    const age = season - p.birth_year;

    // Parent club loan logic: readily loans out U23 / rotation players; resists loaning core stars unless massive fee
    if (isCoreStar && (fee < p.market_value * 0.16 || share < 0.95)) {
      return {
        accepted: false,
        counter_price: Math.round(p.market_value * 0.18),
        reason: `${seller.name} 将 ${p.name} 视为一线队核心主力，通常不愿外租（除非支付至少 ${fmtEurLocal(Math.round(p.market_value * 0.18))} 租借费并承担 100% 薪水）。`,
      };
    }

    const minFee = age <= 22 ? Math.round(p.market_value * 0.045) : Math.round(p.market_value * 0.085);
    const minShare = age <= 22 ? 0.5 : 0.7;
    if (share < minShare) {
      return { accepted: false, reason: `${seller.name} 要求租借方至少承担 ${Math.round(minShare * 100)}% 的球员周薪。` };
    }
    if (fee < minFee) {
      return {
        accepted: false,
        counter_price: minFee,
        reason: `${seller.name} 认为 ${fmtEurLocal(fee)} 租借费偏低，希望获得至少 ${fmtEurLocal(minFee)} 租借费。`,
      };
    }
    if (opt > 0 && opt < Math.round(p.market_value * 0.95)) {
      return {
        accepted: false,
        reason: `${seller.name} 拒绝了过低的可选买断条款（买断费不得低于 ${fmtEurLocal(Math.round(p.market_value * 0.95))}）。`,
      };
    }

    // Execute Loan In!
    const parentId = p.club_id;
    p.loan_parent_club_id = parentId;
    p.loan_wage_share = share;
    p.loan_buy_option = opt;
    p.loan_until_season = season;
    p.club_id = cid;
    p.is_youth = 0;
    p.morale = 82;

    myClub.transfer_budget -= fee;
    myClub.balance -= fee;
    myClub.season_transfer_spend += fee;
    seller.transfer_budget += Math.round(fee * 0.85);
    seller.balance += fee;
    seller.season_transfer_income += fee;

    save.next_transfer_id = (save.next_transfer_id || 0) + 1;
    save.transfers.unshift({
      transfer_id: save.next_transfer_id,
      season,
      transfer_date: curDate,
      player_id: p.player_id,
      player_name: p.name,
      from_club_id: parentId,
      from_club_name: seller.name,
      to_club_id: cid,
      to_club_name: myClub.name,
      fee,
      transfer_type: opt > 0 ? `租借(含${fmtEurLocal(opt)}买断)` : '租借',
    });
    addInbox(
      save, curDate, 'transfer',
      `租借官宣：${p.name} 租借加盟 ${myClub.name}`,
      `${myClub.name} 从 ${seller.name} 租借签下 ${p.name} 至本赛季末（租借费 ${fmtEurLocal(fee)}，承担 ${Math.round(share * 100)}% 薪水${opt > 0 ? `，附带 ${fmtEurLocal(opt)} 可选买断条款` : ''}）！`
    );
    await persistSave(save);
    return { accepted: true, message: `租借成功！${p.name} 已租借加盟至赛季末！` };
  },

  async triggerBuyOption(saveId: string, playerId: number) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const curDate = save.meta.current_date;
    const myClub = save.clubs[String(cid)];
    const p = save.players.find((x: any) => x.player_id === playerId && x.club_id === cid && !x.retired);
    if (!p || !p.loan_parent_club_id || !p.loan_buy_option) {
      throw new Error('该球员没有可激活的买断条款');
    }
    const fee = p.loan_buy_option;
    if (fee > myClub.transfer_budget) {
      throw new Error(`转会预算不足！激活买断条款需要 ${fmtEurLocal(fee)}，当前预算 ${fmtEurLocal(myClub.transfer_budget)}。`);
    }
    const parent = save.clubs[String(p.loan_parent_club_id)];
    myClub.transfer_budget -= fee;
    myClub.balance -= fee;
    myClub.season_transfer_spend += fee;
    if (parent) {
      parent.transfer_budget += Math.round(fee * 0.85);
      parent.balance += fee;
      parent.season_transfer_income += fee;
    }
    const parentName = parent?.name || '原俱乐部';
    const parentId = p.loan_parent_club_id;
    p.loan_parent_club_id = 0;
    p.loan_wage_share = 1.0;
    p.loan_buy_option = 0;
    p.loan_until_season = 0;
    p.contract_until = season + 4;
    p.morale = Math.min(99, p.morale + 8);

    save.next_transfer_id = (save.next_transfer_id || 0) + 1;
    save.transfers.unshift({
      transfer_id: save.next_transfer_id, season, transfer_date: curDate,
      player_id: p.player_id, player_name: p.name, from_club_id: parentId, from_club_name: parentName,
      to_club_id: cid, to_club_name: myClub.name, fee, transfer_type: '激活买断',
    });
    addInbox(save, curDate, 'transfer', `激活买断：${p.name} 永久转会 ${myClub.name}`, `我方以事先约定的 ${fmtEurLocal(fee)} 买断费正式从 ${parentName} 买断 ${p.name}！`);
    await persistSave(save);
    return { ok: true, message: `已以 ${fmtEurLocal(fee)} 正式买断 ${p.name}！` };
  },

  async getLoanDestinations(saveId: string, playerId: number) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const p = save.players.find((x: any) => x.player_id === playerId && x.club_id === cid && !x.retired);
    if (!p) throw new Error('球员不在本队');
    if (p.loan_parent_club_id && p.loan_parent_club_id > 0) {
      throw new Error('租入球员无法再次外租');
    }
    const targetMinRep = Math.max(48, p.ovr - 14);
    const targetMaxRep = Math.min(92, p.ovr + 4);
    let pool = (Object.values(save.clubs) as any[]).filter(
      (c) => c.club_id !== cid && c.club_id > 0 && c.league_code !== 'FREE' && c.league_code !== 'OTHER' && c.reputation >= targetMinRep && c.reputation <= targetMaxRep
    );
    if (pool.length < 4) {
      pool = (Object.values(save.clubs) as any[]).filter((c) => c.club_id !== cid && c.club_id > 0 && c.league_code !== 'FREE');
    }
    const picks = shuffle(pool).slice(0, 4).map((c) => {
      const share = BIG5_CODES.includes(c.league_code) ? (Math.random() < 0.5 ? 1.0 : 0.8) : (Math.random() < 0.5 ? 0.7 : 0.5);
      const fee = Math.round(p.market_value * (BIG5_CODES.includes(c.league_code) ? 0.06 : 0.03));
      const role = p.ovr >= c.reputation - 4 ? '绝对主力（成长极快）' : '常规轮换（稳定出场）';
      return {
        club_id: c.club_id,
        club_name: c.name,
        league_code: c.league_code,
        reputation: c.reputation,
        loan_fee: Math.max(0, fee),
        wage_share: share,
        role,
      };
    });
    return { player: p, destinations: picks };
  },

  async loanOutPlayer(saveId: string, playerId: number, destClubId: number, loanFee: number, wageShare: number) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const curDate = save.meta.current_date;
    const myClub = save.clubs[String(cid)];
    const dest = save.clubs[String(destClubId)];
    const p = save.players.find((x: any) => x.player_id === playerId && x.club_id === cid && !x.retired);
    if (!p || !dest) throw new Error('租借目标无效');
    if (p.loan_parent_club_id && p.loan_parent_club_id > 0) throw new Error('租入球员无法再次外租');

    const fee = Math.max(0, Math.round(loanFee));
    p.loan_parent_club_id = cid;
    p.loan_wage_share = wageShare;
    p.loan_buy_option = 0;
    p.loan_until_season = season;
    p.club_id = destClubId;
    p.is_youth = 0;
    p.transfer_listed = 0;
    p.morale = Math.min(99, p.morale + 5);

    myClub.transfer_budget += Math.round(fee * 0.85);
    myClub.balance += fee;
    myClub.season_transfer_income += fee;

    save.next_transfer_id = (save.next_transfer_id || 0) + 1;
    save.transfers.unshift({
      transfer_id: save.next_transfer_id, season, transfer_date: curDate,
      player_id: p.player_id, player_name: p.name, from_club_id: cid, from_club_name: myClub.name,
      to_club_id: destClubId, to_club_name: dest.name, fee, transfer_type: '外租锻炼',
    });
    addInbox(
      save, curDate, 'transfer',
      `外租锻炼：${p.name} 租借加盟 ${dest.name}`,
      `${p.name} 已外租至 ${dest.name} 至本赛季末（对方承担 ${Math.round(wageShare * 100)}% 薪水，租借费 ${fmtEurLocal(fee)}）。在外租期间将获得稳定出场机会并加速成长！`
    );
    ensureClubLineup(save, cid);
    await persistSave(save);
    return { ok: true, message: `${p.name} 已成功外租至 ${dest.name}！` };
  },

  async recallLoanPlayer(saveId: string, playerId: number) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const p = save.players.find((x: any) => x.player_id === playerId && x.loan_parent_club_id === cid && !x.retired);
    if (!p) throw new Error('未找到该外租球员');
    const hostName = save.clubs[String(p.club_id)]?.name || '租借俱乐部';
    p.club_id = cid;
    p.loan_parent_club_id = 0;
    p.loan_wage_share = 1.0;
    p.loan_buy_option = 0;
    p.loan_until_season = 0;
    addInbox(save, save.meta.current_date, 'transfer', `提前召回：${p.name} 返回球队`, `已从 ${hostName} 提前召回 ${p.name}（当前能力 ${p.ovr}）归队支援！`);
    await persistSave(save);
    return { ok: true, message: `${p.name} 已从 ${hostName} 提前召回归队！` };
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
    if (p.loan_parent_club_id && p.loan_parent_club_id > 0) throw new Error('租入球员所有权归原俱乐部，无法出售');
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

    const buildEuroData = (comp: string) => {
      const allM = save.fixtures.filter((f: any) => f.season === season && f.competition === comp).map(enrich);
      return {
        groups: computeEuroGroups(save, comp, season),
        group_matches: allM.filter((m: any) => m.group_name),
        knockout_matches: allM.filter((m: any) => !m.group_name),
      };
    };

    return {
      season,
      selected_league: targetLg,
      my_league: myLg,
      cup_name: CUP_NAMES[myLg] || '国内杯赛',
      lcup_name: LCUP_CONFIG[myLg]?.name || '',
      standings,
      top_scorers: topScorers,
      euro: {
        UCL: buildEuroData('UCL'),
        UEL: buildEuroData('UEL'),
        UECL: buildEuroData('UECL'),
      },
      ucl_matches: save.fixtures.filter((f: any) => f.season === season && f.competition === 'UCL').map(enrich),
      cup_matches: save.fixtures.filter((f: any) => f.season === season && f.competition === 'CUP').map(enrich),
      lcup_matches: save.fixtures.filter((f: any) => f.season === season && f.competition === 'LCUP').map(enrich),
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
    const myLoansOut = save.players.filter((p: any) => !p.retired && p.loan_parent_club_id === cid && p.club_id !== cid);
    // Effective weekly wages include wage-share on loaned-in & residual share on loaned-out players!
    const squadWages = mySquad.reduce((s: number, p: any) => s + Math.round(p.wage * (p.loan_parent_club_id ? (p.loan_wage_share ?? 1) : 1)), 0);
    const outResidualWages = myLoansOut.reduce((s: number, p: any) => s + Math.round(p.wage * Math.max(0, 1 - (p.loan_wage_share ?? 1))), 0);
    const loanWagesSaved = myLoansOut.reduce((s: number, p: any) => s + Math.round(p.wage * (p.loan_wage_share ?? 1)), 0);
    const weeklyWages = squadWages + outResidualWages;
    const topEarners = [...mySquad].sort((a, b) => b.wage - a.wage).slice(0, 10);

    // Global Big 5 + 2nd tier dynamic finance comparison table (proves EVERY club evolves dynamically!)
    const clubRankings = (Object.values(save.clubs) as any[])
      .filter((c) => c.league_code !== 'OTHER' && c.league_code !== 'FREE')
      .map((c) => ({
        club_id: c.club_id,
        name: c.name,
        league_code: c.league_code,
        reputation: c.reputation,
        transfer_budget: c.transfer_budget,
        hist_base_budget: c.hist_base_budget,
        divergence_pct: c.hist_base_budget > 0 ? Math.round(((c.transfer_budget - c.hist_base_budget) / c.hist_base_budget) * 100) : 0,
        tv_revenue: c.tv_revenue,
        commercial_revenue: c.commercial_revenue,
        titles_ucl: c.titles_ucl || 0,
        titles_league: c.titles_league || 0,
      }))
      .sort((a, b) => b.transfer_budget - a.transfer_budget);

    return {
      season: Number(save.meta.current_season),
      club,
      weekly_wages: weeklyWages,
      loan_wages_saved: loanWagesSaved,
      annual_wages: weeklyWages * 52,
      top_earners: topEarners,
      history: save.finance_history,
      club_rankings: clubRankings,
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
        advanceAllCups(save, season);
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
        advanceAllCups(save, season);
      }

      applyDailyRecovery(save, curDate);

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

  async matchStart(saveId: string, matchId: number, aiCoachBoth = false) {
    const key = `${saveId}:${matchId}`;
    if (activeMatches.has(key)) return activeMatches.get(key)!.getState();
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const m = save.fixtures.find((f: any) => f.match_id === matchId);
    if (!m) throw new Error('Match not found');
    const isBeginner = (save.meta.game_mode || 'pro') === 'beginner';
    const h = m.home_club_id === cid && (isBeginner || aiCoachBoth)
      ? aiAutoManageLineup(save, m.home_club_id)
      : ensureClubLineup(save, m.home_club_id);
    const a = m.away_club_id === cid && (isBeginner || aiCoachBoth)
      ? aiAutoManageLineup(save, m.away_club_id)
      : ensureClubLineup(save, m.away_club_id);
    const season = Number(save.meta.current_season);
    const withAge = (arr: any[]) => arr.map((p: any) => ({ ...p, age: season - p.birth_year }));
    const hState = buildTeamMatchState(m.home_club_id, save.clubs[String(m.home_club_id)].name, h.formation, h.tactics, withAge(h.starters), withAge(h.bench), false);
    const aState = buildTeamMatchState(m.away_club_id, save.clubs[String(m.away_club_id)].name, a.formation, a.tactics, withAge(a.starters), withAge(a.bench), true);
    const sess = new LiveMatchSession(
      matchId, saveId, m.competition, m.match_date, hState, aState,
      m.home_club_id === cid ? 'home' : 'away',
      Boolean(m.is_knockout),
      aiCoachBoth
    );
    activeMatches.set(key, sess);
    return sess.getState();
  },

  async aiPlayMatch(saveId: string, matchId: number) {
    const key = `${saveId}:${matchId}`;
    activeMatches.delete(key);
    await this.matchStart(saveId, matchId, true);
    const sess = activeMatches.get(key)!;
    while (!sess.finished) sess.stepMinute();
    const aiDecisions = [...sess.ai_decisions];
    const finalState = await this.matchCommit(saveId, matchId);
    const save = await loadSave(saveId);
    const m = save.fixtures.find((f: any) => f.match_id === matchId);
    return {
      match_id: matchId,
      competition: finalState.competition,
      round_label: m?.round_label || '',
      match_date: finalState.match_date,
      player_side: finalState.player_side,
      home_name: finalState.home.club_name,
      away_name: finalState.away.club_name,
      home_goals: finalState.home.goals,
      away_goals: finalState.away.goals,
      home_shots: finalState.home.shots,
      away_shots: finalState.away.shots,
      home_poss: finalState.home.possession,
      away_poss: finalState.away.possession,
      home_xg: finalState.home.xg,
      away_xg: finalState.away.xg,
      scorers: finalState.goal_scorers,
      ai_decisions: aiDecisions,
      season_finished: save.meta.season_finished === '1',
    };
  },

  async aiAdvanceAndPlayNext(saveId: string) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const curDate = save.meta.current_date;
    let target = save.fixtures.find(
      (f: any) => f.season === season && !f.played && f.match_date <= curDate && (f.home_club_id === cid || f.away_club_id === cid)
    );
    if (!target) {
      const adv = await this.advance(saveId, 45);
      if (adv.status === 'season_finished') {
        return { status: 'season_finished', report: null };
      }
      target = adv.next_match;
    }
    if (!target) {
      return { status: 'advanced', report: null };
    }
    const report = await this.aiPlayMatch(saveId, target.match_id);
    return { status: 'played', report };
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
    const goalDiff = Math.abs(sess.home.goals - sess.away.goals);
    const hRep = save.clubs[String(sess.home.club_id)]?.reputation || 75;
    const aRep = save.clubs[String(sess.away.club_id)]?.reputation || 75;
    const playedMyIds = new Set<number>();

    for (const [team, res, myRep, oppRep] of [
      [sess.home, hRes, hRep, aRep],
      [sess.away, -hRes, aRep, hRep],
    ] as [any, number, number, number][]) {
      // Strength-aware & margin-aware realistic morale delta
      let baseMoraleDelta = 0;
      if (res > 0) {
        baseMoraleDelta = 4 + (oppRep >= myRep ? 2 : 0) + (goalDiff >= 3 ? 3 : 0) + (m.is_knockout ? 2 : 0);
      } else if (res < 0) {
        baseMoraleDelta = -4 - (myRep > oppRep + 4 ? 3 : 0) - (goalDiff >= 3 ? 3 : 0);
      } else {
        baseMoraleDelta = oppRep > myRep + 4 ? 2 : myRep > oppRep + 6 ? -2 : 0;
      }

      const allParticipants = [...team.starters, ...(team.subbed_out || [])];
      for (const sp of allParticipants) {
        const dbp = pMap.get(sp.player_id);
        if (!dbp) continue;
        if (team.club_id === cid) playedMyIds.add(sp.player_id);

        dbp.fitness = Math.max(20, Math.round(sp.stamina * 10) / 10);
        dbp.missed_matches = 0;

        // Combine in-match shout morale + match result + personal performance
        let perfDelta = 0;
        if (sp.goals > 0) perfDelta += Math.min(7, sp.goals * 3);
        if (sp.assists > 0) perfDelta += Math.min(4, sp.assists * 2);
        if (sp.rating >= 7.8) perfDelta += 3;
        else if (sp.rating >= 7.2) perfDelta += 1;
        else if (sp.rating <= 5.7) perfDelta -= 4;
        if (sp.red > 0) perfDelta -= 8;
        if (season - dbp.birth_year <= 22) perfDelta += 1;

        const prevMorale = sp.morale ?? dbp.morale ?? 75;
        dbp.morale = Math.min(99, Math.max(20, Math.round(prevMorale + baseMoraleDelta + perfDelta)));

        if (team.club_id === cid) {
          if (sp.injured_days_added > 0) {
            dbp.injured_days = Math.max(dbp.injured_days || 0, sp.injured_days_added);
            dbp.morale_reason = '比赛中体能透支拉伤，正在恢复';
            addInbox(save, sess.match_date, 'medical', `比赛伤病：${dbp.name} 肌肉拉伤`, `${dbp.name} 在比赛中因体能过度消耗拉伤，预计缺阵 ${sp.injured_days_added} 天。`);
          } else if (sp.red > 0) {
            dbp.morale_reason = '染红离场，十分自责';
          } else if (sp.goals > 0 && res > 0) {
            dbp.morale_reason = '破门建功助队取胜，信心爆棚';
          } else if (sp.rating >= 7.8) {
            dbp.morale_reason = '近期发挥亮眼，状态火热';
          } else if (res > 0) {
            dbp.morale_reason = '球队赢球且获得信任，士气良好';
          } else if (res < 0 && goalDiff >= 3) {
            dbp.morale_reason = '遭遇大比分失利，心情沉重';
          } else if (res < 0) {
            dbp.morale_reason = '球队输球，渴望下一场反弹';
          } else {
            dbp.morale_reason = '保持稳定出场，心态平稳';
          }
        }

        dbp.season_apps += 1;
        if (sp.shirt_num <= 11) dbp.season_starts += 1;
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

    // Playing-time psychology for unused healthy first-team players in user's squad
    const myFirstHealthy = save.players
      .filter((p: any) => p.club_id === cid && !p.retired && !p.is_youth && p.injured_days === 0)
      .sort((a: any, b: any) => b.ovr - a.ovr);
    myFirstHealthy.forEach((p: any, rankIdx: number) => {
      if (playedMyIds.has(p.player_id)) return;
      p.missed_matches = (p.missed_matches || 0) + 1;
      // Core players (top 13 by OVR) get frustrated if repeatedly benched
      if (rankIdx < 13 && p.missed_matches >= 2) {
        p.morale = Math.max(22, (p.morale ?? 75) - 3);
        p.morale_reason = `已连续 ${p.missed_matches} 场未获出场机会，渴望首发`;
      } else if (p.missed_matches >= 4) {
        p.morale = Math.max(25, (p.morale ?? 75) - 2);
        p.morale_reason = '长期缺少比赛机会，情绪低落';
      }
    });

    const hClub = save.clubs[String(sess.home.club_id)];
    if (hClub) hClub.balance += Math.round(hClub.matchday_revenue / 19);
    if (EURO_META[m.competition] || m.competition === 'CUP' || m.competition === 'LCUP') {
      recordFinalTrophy(save, m);
      advanceAllCups(save, season);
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
    applyDailyRecovery(save, save.meta.current_date);
    const remMine = save.fixtures.some((f: any) => f.season === season && !f.played && (f.home_club_id === cid || f.away_club_id === cid));
    if (!remMine) {
      const ovrC = new Map<number, number>();
      const attC = new Map<number, any[]>();
      for (const rm of save.fixtures) {
        if (rm.season === season && !rm.played) simAiFixture(save, rm, ovrC, attC);
      }
      advanceAllCups(save, season);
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
      advanceAllCups(save, oldSeason);
    }

    // 1. Final Standings, Promotion & Relegation, and 3-Tier European Qualifiers (UCL + UEL + UECL!)
    const nextUcl: number[] = [];
    const nextUel: number[] = [];
    const nextUecl: number[] = [];
    const usedNextEuro = new Set<number>();
    const leagueRanks = new Map<number, [string, number, number]>();

    // Defending UCL & UEL champions get automatic UCL spot; defending UECL champion gets UEL spot!
    const defUclW = (Object.values(save.clubs) as any[]).find((c) => c.euro_comp === 'UCL' && c.euro_stage === 'WINNER');
    const defUelW = (Object.values(save.clubs) as any[]).find((c) => c.euro_comp === 'UEL' && c.euro_stage === 'WINNER');
    const defUeclW = (Object.values(save.clubs) as any[]).find((c) => c.euro_comp === 'UECL' && c.euro_stage === 'WINNER');
    if (defUclW) { nextUcl.push(defUclW.club_id); usedNextEuro.add(defUclW.club_id); }
    if (defUelW && !usedNextEuro.has(defUelW.club_id)) { nextUcl.push(defUelW.club_id); usedNextEuro.add(defUelW.club_id); }

    for (const lg of BIG5_CODES) {
      const st = computeStandings(save, lg, oldSeason);
      const sec = SECOND_TIER_MAP[lg];
      const st2 = computeStandings(save, sec, oldSeason);
      if (st.length) {
        const champ = save.clubs[String(st[0].club_id)];
        if (champ) champ.titles_league = (champ.titles_league || 0) + 1;
        st.forEach((r) => leagueRanks.set(r.club_id, [lg, r.rank, st.length]));
        const uclSp = ['GB1', 'ES1'].includes(lg) ? 4 : ['IT1', 'L1'].includes(lg) ? 3 : 2;
        const uelSp = lg === 'FR1' ? 4 : 3;
        const ueclSp = lg === 'FR1' ? 4 : 3;

        for (const r of st.slice(0, uclSp)) {
          if (!usedNextEuro.has(r.club_id) && nextUcl.length < 16) { nextUcl.push(r.club_id); usedNextEuro.add(r.club_id); }
        }
        for (const r of st.slice(uclSp, uclSp + uelSp + 1)) {
          if (!usedNextEuro.has(r.club_id) && nextUel.length < 16) { nextUel.push(r.club_id); usedNextEuro.add(r.club_id); }
        }
        for (const r of st.slice(uclSp + uelSp, uclSp + uelSp + ueclSp + 2)) {
          if (!usedNextEuro.has(r.club_id) && nextUecl.length < 16) { nextUecl.push(r.club_id); usedNextEuro.add(r.club_id); }
        }

        st2.forEach((r) => leagueRanks.set(r.club_id, [sec, r.rank, st2.length]));
        const rel = st.slice(-3).map((r) => r.club_id);
        const pro = st2.slice(0, 3).map((r) => r.club_id);
        if (rel.length === 3 && pro.length === 3) {
          rel.forEach((id) => { save.clubs[String(id)].league_code = sec; });
          pro.forEach((id) => { save.clubs[String(id)].league_code = lg; });
        }
      }
    }
    if (defUeclW && !usedNextEuro.has(defUeclW.club_id)) {
      if (nextUel.length >= 16) nextUel.pop();
      nextUel.push(defUeclW.club_id);
      usedNextEuro.add(defUeclW.club_id);
    }

    // 2. Dynamic Finances Recalculation (Universal across ALL clubs & ALL 3 European cups!)
    const histMap = new Map<number, any[]>();
    for (const r of meta.club_seasons) {
      if (r[1] === cappedSeason) histMap.set(r[0], r);
    }

    let playerFinReport: any = {};
    for (const c of Object.values(save.clubs) as any[]) {
      if (c.league_code === 'OTHER' || c.league_code === 'FREE') continue;
      const [oldLg, oldRank, nTeams] = leagueRanks.get(c.club_id) || [c.league_code, 10, 20];
      const newLg = c.league_code;
      const eComp = c.euro_comp || (c.ucl_status && c.ucl_status !== 'NONE' ? 'UCL' : 'NONE');
      const eStage = c.euro_stage || c.ucl_status || 'NONE';
      const oldRep = c.reputation;
      let repDelta = 0;
      if (BIG5_CODES.includes(oldLg)) {
        if (oldRank === 1) repDelta += 5;
        else if (oldRank <= 4) repDelta += 2;
        else if (oldRank > nTeams - 3) repDelta -= 12;
      } else if (BIG5_CODES.includes(newLg)) {
        repDelta += 9;
      }

      const em = EURO_META[eComp];
      const euroPrize = em ? (em.prizes[eStage] || 0) : 0;
      if (em) repDelta += em.repDelta[eStage] || 0;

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
        const spMult = em?.sponsorMult[eStage] || 1.0;
        newComm = Math.round(newComm * spMult);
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
        if (eComp === 'UCL' && eStage === 'WINNER') perfMult = Math.max(perfMult, 2.2);
        else if (eComp === 'UEL' && eStage === 'WINNER') perfMult = Math.max(perfMult, 1.55);
        else if (eComp === 'UECL' && eStage === 'WINNER') perfMult = Math.max(perfMult, 1.3);
      }

      const netTr = c.season_transfer_income - c.season_transfer_spend;
      const totalPrize = euroPrize + lgPrize + (c.season_prize_money || 0);
      const newBal = Math.max(5_000_000, Math.round(c.balance + (newTv + newComm + totalPrize) * 0.35 + netTr * 0.3));
      let newBud = Math.round(histBaseBud * perfMult + euroPrize * 0.72 + lgPrize * 0.45 + Math.max(0, netTr) * 0.65);
      if (!tier1) newBud = Math.min(newBud, Math.round(35_000_000 * eraM));
      newBud = Math.max(Math.round(3_000_000 * eraM), Math.min(380_000_000, newBud));

      c.reputation = newRep;
      c.transfer_budget = newBud;
      const wageGrowth = eComp === 'UCL' && eStage === 'WINNER' ? 1.28 : eComp === 'UEL' && eStage === 'WINNER' ? 1.15 : !tier1 ? 0.58 : 1.04;
      c.wage_budget_weekly = Math.max(80_000, Math.round(c.wage_budget_weekly * wageGrowth));
      c.balance = newBal;
      c.tv_revenue = newTv;
      c.commercial_revenue = newComm;
      c.hist_base_budget = histBaseBud;
      c.season_transfer_spend = 0;
      c.season_transfer_income = 0;
      c.season_prize_money = 0;
      c.ucl_status = 'NONE';
      c.euro_comp = 'NONE';
      c.euro_stage = 'NONE';
      c.season_form = rollSeasonForm();

      if (c.club_id === myCid) {
        const euroSummary = eComp !== 'NONE' ? `${EURO_META[eComp]?.name || eComp} ${eStage}` : '无欧战';
        playerFinReport = { old_rank: oldRank, new_budget: newBud, hist_base_budget: histBaseBud, ucl_result: euroSummary, new_rep: newRep, old_rep: oldRep, prize_money: totalPrize };
        save.finance_history.push({
          season: newSeason, league_code: newLg, league_rank: oldRank, ucl_result: euroSummary,
          transfer_budget: newBud, hist_base_budget: histBaseBud, balance: newBal,
          tv_revenue: newTv, commercial_revenue: newComm, prize_money: totalPrize, reputation: newRep,
        });
      }
    }

    // 2.5 End-of-season automatic Loan Returns!
    const returnedToMe: string[] = [];
    const departedLoans: string[] = [];
    for (const p of save.players) {
      if (p.retired || !p.loan_parent_club_id || p.loan_parent_club_id <= 0) continue;
      if (p.loan_until_season <= oldSeason) {
        if (p.loan_parent_club_id === myCid && p.club_id !== myCid) {
          returnedToMe.push(`${p.name}（现能力 ${p.ovr}，${p.season_apps}场 ${p.season_goals}球）`);
        } else if (p.club_id === myCid && p.loan_parent_club_id !== myCid) {
          departedLoans.push(`${p.name}（返回 ${save.clubs[String(p.loan_parent_club_id)]?.name || '原俱乐部'}）`);
        }
        p.club_id = p.loan_parent_club_id;
        p.loan_parent_club_id = 0;
        p.loan_wage_share = 1.0;
        p.loan_buy_option = 0;
        p.loan_until_season = 0;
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
          player_id: cm[0], name: cm[1], en_name: cm[10] || '', birth_year: cm[2], pos: posStr, height: cm[4],
          nationality: core.nats[cm[5]] || 'Other', injury_proneness: cm[6], youth_entry_season: cm[7], potential: cm[9],
          club_id: cid, is_youth: 1, base_ovr: s[3], dynamic_delta: 0, ovr: s[3],
          pac: s[4], sho: s[5], pas: s[6], dri: s[7], def: s[8], phy: s[9],
          d_pac: 0, d_sho: 0, d_pas: 0, d_dri: 0, d_def: 0, d_phy: 0,
          market_value: mv, wage: Math.max(1000, Math.round(calcWage(mv, s[3]) / 3)), contract_until: newSeason + 4,
          fitness: 96, morale: 78, injured_days: 0, transfer_listed: 0,
          loan_parent_club_id: 0, loan_wage_share: 1.0, loan_buy_option: 0, loan_until_season: 0,
          individual_focus: '',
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

    // Generate next-season UCL, UEL & UECL full Group Stage + Knockout!
    const uclFinal = Array.from(new Set(nextUcl)).slice(0, 16);
    const uelFinal = Array.from(new Set(nextUel)).slice(0, 16);
    const ueclFinal = Array.from(new Set(nextUecl)).slice(0, 16);
    uclFinal.forEach((id) => { if (save.clubs[String(id)]) { save.clubs[String(id)].ucl_status = 'GROUP'; save.clubs[String(id)].euro_comp = 'UCL'; save.clubs[String(id)].euro_stage = 'GROUP'; } });
    uelFinal.forEach((id) => { if (save.clubs[String(id)]) { save.clubs[String(id)].euro_comp = 'UEL'; save.clubs[String(id)].euro_stage = 'GROUP'; } });
    ueclFinal.forEach((id) => { if (save.clubs[String(id)]) { save.clubs[String(id)].euro_comp = 'UECL'; save.clubs[String(id)].euro_stage = 'GROUP'; } });
    save.fixtures.push(...generateEuroGroups(uclFinal, newSeason, 'UCL', nextMid));
    save.fixtures.push(...generateEuroGroups(uelFinal, newSeason, 'UEL', nextMid));
    save.fixtures.push(...generateEuroGroups(ueclFinal, newSeason, 'UECL', nextMid));

    const myNewLg = save.clubs[String(myCid)].league_code;
    const pairLgs = domesticPairLeagues(myNewLg);
    const cupPool = (Object.values(save.clubs) as any[]).filter((c) => pairLgs.includes(c.league_code)).sort((a, b) => b.reputation - a.reputation).slice(0, 16).map((c) => c.club_id);
    if (!cupPool.includes(myCid) && cupPool.length) cupPool[cupPool.length - 1] = myCid;
    save.fixtures.push(...generateCupR16(cupPool, newSeason, 'CUP', CUP_NAMES[myNewLg] || '国内杯赛', `${newSeason + 1}-01-11`, nextMid));
    save.fixtures.push(...generateSecondaryCup(save.clubs, myCid, myNewLg, newSeason, nextMid));

    save.meta.current_season = String(newSeason);
    save.meta.current_date = `${newSeason}-07-01`;
    save.meta.season_finished = '0';
    save.updated_at = Date.now();

    addInbox(
      save, save.meta.current_date, 'board',
      `${newSeason}/${String(newSeason + 1).slice(-2)} 赛季董事会财政通报`,
      `上赛季联赛第 ${playerFinReport.old_rank} 名 | 欧冠：${playerFinReport.ucl_result}\n本赛季动态转会预算：${fmtEurLocal(playerFinReport.new_budget)}（历史同年基准 ${fmtEurLocal(playerFinReport.hist_base_budget)}）！`
    );
    if (returnedToMe.length || departedLoans.length) {
      addInbox(
        save, save.meta.current_date, 'transfer',
        `${oldSeason}/${String(newSeason).slice(-2)} 赛季租借到期汇总`,
        (returnedToMe.length ? `外租锻炼归队：${returnedToMe.join('、')}\n` : '') +
        (departedLoans.length ? `租入期满离队：${departedLoans.join('、')}` : '')
      );
    }
    if (newYouthCnt > 0) {
      addInbox(
        save, save.meta.current_date, 'youth',
        `${newSeason} 届全球历史青训营开启（新增 ${newYouthCnt} 名新星）`,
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

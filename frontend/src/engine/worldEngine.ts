import { constrainEuroDraw, conferenceGraph } from './euroDraw';
import {
  buildRealisticLeagueRoundDates,
  enforceSeasonScheduleIntegrity,
  splitUclTueWed,
  spreadSyntheticLeagueRounds,
} from './scheduleCalendar';
/**
 * Complete Client-Side PitchChronicle Football Manager Engine.
 * Runs 100% in the browser (GitHub Pages compatible!) using:
 * - Gzip-compressed real 2010-2025 Transfermarkt + OpenFootball dataset (86,651 real players)
 * - IndexedDB save persistence
 * - Exact historical youth emergence, dynamic player growth, dynamic club finances,
 *   transfer negotiations, weekly training, real schedules, UCL/Cup, and 2D Live Match Engine!
 */

import { FORMATIONS, OUTFIELD_POSITIONS, autoPickLineup, computeSecondaryPositions, posFit } from './formations';
import { fetchGzipJson, idbDeleteSave, idbGetSave, idbListSaves, idbPutSave } from './idbStore';
import { LiveMatchSession, MENTALITY_LABELS, buildTeamMatchState, quickSimulateMatch } from './matchSim';
import {
  calcTacticalStyleAffinity,
  computeTacticalMatchupMod,
  ensureAiCareerMemory,
  findClubFormationNeed,
  getClubScoutedSetup,
  prepareAiMatchPlan,
  updateAiCareerMemoryFromMatch,
} from './aiTacticsBrain';
import { reportMatchAiExperience } from './aiCloudEvolution';
import {
  deleteCloudSave,
  downloadCloudSave,
  flushPendingCloudUploads,
  getCachedCloudMeta,
  listCloudSaves,
  scheduleCloudUpload,
} from './cloudSaveSync';

const BIG5_CODES = ['GB1', 'ES1', 'IT1', 'L1', 'FR1'];
const SECOND_TIER_MAP: Record<string, string> = {
  GB1: 'GB2',
  ES1: 'ES2',
  IT1: 'IT2',
  L1: 'L2',
  FR1: 'FR2',
};

// Reserve / B-teams in Tier 2 (e.g. Barca Atlètic, Real Madrid Castilla, Sevilla Atlético) that cannot promote to Tier 1 under real federation rules
const RESERVE_B_TEAM_IDS = new Set([2464, 6767, 6688, 9899, 11972, 8519]);
const CLUB_NAME_FIXES: Record<string, string> = {
  '30': '汉莎罗斯托克',
  '78': '吕贝克',
  '236': '洛格罗涅斯',
  '254': '桑德豪森',
  '497': '莱比锡火车头',
};

const SAUDI_CLUBS: Record<string, { name: string; big4: boolean }> = {
  '1114': { name: '利雅得新月', big4: true },
  '18544': { name: '利雅得胜利', big4: true },
  '8023': { name: '吉达联合', big4: true },
  '18487': { name: '吉达国民', big4: true },
  '7732': { name: '达曼协作', big4: false },
  '9840': { name: '利雅得青年', big4: false },
  '26069': { name: '胡拜尔库迪西亚', big4: false },
};
const CSL_BIG_IDS = new Set(['10948', '27190', '3183', '3176', '3182']);
const EURO_NON_BIG5_GIANTS = new Set(['294', '720', '336', '1075', '610', '383', '234', '141', '36', '114', '371', '124', '58', '964']);
const KNOWN_WORLD_LEAGUES = new Set(['SA1', 'PO1', 'NL1', 'TR1', 'BE1', 'SC1', 'RU1', 'MLS1', 'BRA1', 'ARG1', 'CSL', 'JAP1']);

const MODERN_CLUB_MIN_SEASON: Record<string, number> = {
  '114977': 2025, // 圣地亚哥FC San Diego FC
  '69261': 2020,  // 迈阿密国际 Inter Miami
  '51828': 2018,  // 洛杉矶FC LAFC
  '51663': 2017,  // 亚特兰大联 Atlanta United
};

const ACTIVE_DIV_FALLBACK: Record<string, string> = {
  GB1: 'GB5', GB2: 'GB5',
  ES1: 'ES5', ES2: 'ES5',
  IT1: 'IT5', IT2: 'IT5',
  L1: 'L5', L2: 'L5',
  FR1: 'FR5', FR2: 'FR5',
};

interface PyramidCountryConfig {
  country: string;
  tiers: [string, string, string, string];
  poolCode: string;
  t3SourceCodes: string[];
  t4SourceCodes: string[];
  targetSizes: (season: number) => [number, number, number, number];
  relSlots: (season: number) => [number, number, number, number];
}

const PYRAMID_CONFIG: Record<string, PyramidCountryConfig> = {
  GB1: {
    country: '英格兰',
    tiers: ['GB1', 'GB2', 'GB3', 'GB4'],
    poolCode: 'GB5',
    t3SourceCodes: ['GB1', 'GB2', 'GB3'],
    t4SourceCodes: ['GB4', 'CNAT', 'NLS6'],
    targetSizes: () => [20, 24, 24, 24],
    relSlots: () => [3, 3, 4, 2],
  },
  ES1: {
    country: '西班牙',
    tiers: ['ES1', 'ES2', 'ES3', 'ES4'],
    poolCode: 'ES5',
    t3SourceCodes: ['ES1', 'ES2', 'E3G1', 'E3G2', 'ES3C', 'ES3D'],
    t4SourceCodes: ['E4G1', 'E4G2', 'E4G3', 'E4G4', 'E4G5'],
    targetSizes: () => [20, 22, 20, 20],
    relSlots: () => [3, 4, 4, 2],
  },
  IT1: {
    country: '意大利',
    tiers: ['IT1', 'IT2', 'IT3', 'IT4'],
    poolCode: 'IT5',
    t3SourceCodes: ['IT1', 'IT2', 'IT3A', 'IT3B', 'IT3C'],
    t4SourceCodes: ['IT4A', 'IT4B', 'IT4C', 'IT4D', 'IT4E', 'IT4F', 'IT4G', 'IT4H', 'IT4I'],
    targetSizes: (s) => [20, s <= 2017 ? 22 : s === 2018 ? 19 : 20, 20, 20],
    relSlots: () => [3, 4, 4, 2],
  },
  L1: {
    country: '德国',
    tiers: ['L1', 'L2', 'L3', 'L4'],
    poolCode: 'L5',
    t3SourceCodes: ['L1', 'L2', 'L3'],
    t4SourceCodes: ['RLN4', 'RLSW', 'RLN3', 'RLW3', 'RLB3', 'OLNI', 'OLB2', 'OBLF'],
    targetSizes: () => [18, 18, 20, 18],
    relSlots: () => [3, 3, 4, 2],
  },
  FR1: {
    country: '法国',
    tiers: ['FR1', 'FR2', 'FR3', 'FR4'],
    poolCode: 'FR5',
    t3SourceCodes: ['FR1', 'FR2', 'FR3'],
    t4SourceCodes: ['CN2A', 'CN2B', 'CN2C', 'CN2D', 'C3HF', 'C3IF', 'C3CM', 'C3NO', 'C3BR', 'C3PL', 'C3NA', 'C3VL', 'C3AR'],
    targetSizes: (s) => [s >= 2023 ? 18 : 20, s >= 2024 ? 18 : 20, 18, 18],
    relSlots: (s) => [s >= 2023 ? 2 : 3, 3, 3, 2],
  },
};

const LOWER_TIER_CODES = new Set<string>(
  Object.values(PYRAMID_CONFIG).flatMap((p) => [p.tiers[2], p.tiers[3]])
);
const PYRAMID_POOL_CODES = new Set<string>(
  Object.values(PYRAMID_CONFIG).map((p) => p.poolCode)
);

function getPyramidForLeague(lg: string): { topLg: string; cfg: PyramidCountryConfig; tierIdx: number } | null {
  for (const [topLg, cfg] of Object.entries(PYRAMID_CONFIG)) {
    const idx = cfg.tiers.indexOf(lg);
    if (idx >= 0) return { topLg, cfg, tierIdx: idx };
  }
  return null;
}

function isYouthOrReserveLowerClub(clubId: number, name: string, rawComp: string): boolean {
  if (RESERVE_B_TEAM_IDS.has(clubId)) return true;
  if (/^(GB21|IJ|ITJ|PT23)/.test(rawComp || '')) return true;
  if (/(B队|二队|学院|温德尔|普里马维拉|U19|U21|U23|乌$|布$)/.test(name || '')) return true;
  return false;
}

function assignExactPyramidTiers(clubs: Record<string, any>, players: any[], season: number, meta: any): void {
  const eraM = Math.min(1.08, 0.36 + Math.max(0, season - 2010) * 0.048);
  const pCountByClub = new Map<number, number>();
  for (const p of players || []) {
    if (!p.retired && p.club_id > 0) {
      pCountByClub.set(p.club_id, (pCountByClub.get(p.club_id) || 0) + 1);
    }
  }
  const activeTop2 = new Set<number>();
  for (const c of Object.values(clubs) as any[]) {
    if (BIG5_CODES.includes(c.league_code) || Object.values(SECOND_TIER_MAP).includes(c.league_code)) {
      activeTop2.add(c.club_id);
    }
  }

  for (const cfg of Object.values(PYRAMID_CONFIG)) {
    const [, , t3Code, t4Code] = cfg.tiers;
    const [, , t3Size, t4Size] = cfg.targetSizes(season);
    const t3Set = new Set(cfg.t3SourceCodes);
    const t4Set = new Set(cfg.t4SourceCodes);

    // First clear any stale/reserve clubs (e.g. Stuttgart II / Hoffenheim II) that came with rawComp === t3Code/t4Code
    for (const c of Object.values(clubs) as any[]) {
      if (c.club_id <= 0 || activeTop2.has(c.club_id)) continue;
      if (c.league_code === t3Code || c.league_code === t4Code) {
        const mi = meta?.clubs?.[String(c.club_id)];
        const rawComp = String(mi?.[3] || c.league_code || '');
        c.league_code = isYouthOrReserveLowerClub(c.club_id, c.name, rawComp) ? 'OTHER' : cfg.poolCode;
      }
    }

    const candidates: { club: any; rawComp: string; pCnt: number; isT3Src: boolean; isT4Src: boolean }[] = [];
    for (const c of Object.values(clubs) as any[]) {
      if (c.club_id <= 0 || activeTop2.has(c.club_id)) continue;
      const mi = meta?.clubs?.[String(c.club_id)];
      const rawComp = String(mi?.[3] || c.league_code || '');
      const country = String(mi?.[1] || c.country || '');
      if (country !== cfg.country) continue;
      if (isYouthOrReserveLowerClub(c.club_id, c.name, rawComp)) continue;
      candidates.push({
        club: c,
        rawComp,
        pCnt: pCountByClub.get(c.club_id) || 0,
        isT3Src: t3Set.has(rawComp) || c.league_code === t3Code,
        isT4Src: t4Set.has(rawComp) || c.league_code === t4Code,
      });
    }

    // Pick exact T3 clubs: prefer T3/former-T2 source codes with real active players first
    const forT3 = [...candidates].sort((a, b) => {
      if (a.isT3Src !== b.isT3Src) return a.isT3Src ? -1 : 1;
      const aHasSq = a.pCnt >= 11 ? 1 : 0;
      const bHasSq = b.pCnt >= 11 ? 1 : 0;
      if (aHasSq !== bHasSq) return bHasSq - aHasSq;
      if (b.pCnt !== a.pCnt) return b.pCnt - a.pCnt;
      return (b.club.reputation || 60) - (a.club.reputation || 60);
    });
    const t3Chosen = forT3.slice(0, t3Size);
    const t3Ids = new Set(t3Chosen.map((x) => x.club.club_id));

    // Pick exact T4 clubs from remaining senior clubs
    const remaining = candidates.filter((x) => !t3Ids.has(x.club.club_id));
    const forT4 = [...remaining].sort((a, b) => {
      if (a.isT4Src !== b.isT4Src) return a.isT4Src ? -1 : 1;
      const aHasSq = a.pCnt >= 11 ? 1 : 0;
      const bHasSq = b.pCnt >= 11 ? 1 : 0;
      if (aHasSq !== bHasSq) return bHasSq - aHasSq;
      if (b.pCnt !== a.pCnt) return b.pCnt - a.pCnt;
      return (b.club.reputation || 55) - (a.club.reputation || 55);
    });
    const t4Chosen = forT4.slice(0, t4Size);
    const t4Ids = new Set(t4Chosen.map((x) => x.club.club_id));

    t3Chosen.forEach((x, idx) => {
      const c = x.club;
      c.league_code = t3Code;
      c.reputation = Math.max(58, Math.min(67, 65 - Math.floor(idx / 4)));
      c.transfer_budget = Math.round((4_200_000 - idx * 80_000) * eraM);
      c.wage_budget_weekly = Math.round((95_000 - idx * 1_500) * eraM);
      c.balance = Math.max(2_000_000, Math.round(c.transfer_budget * 1.6));
      c.hist_base_budget = c.transfer_budget;
    });

    t4Chosen.forEach((x, idx) => {
      const c = x.club;
      c.league_code = t4Code;
      c.reputation = Math.max(51, Math.min(60, 58 - Math.floor(idx / 4)));
      c.transfer_budget = Math.round((1_800_000 - idx * 35_000) * eraM);
      c.wage_budget_weekly = Math.round((48_000 - idx * 700) * eraM);
      c.balance = Math.max(1_000_000, Math.round(c.transfer_budget * 1.5));
      c.hist_base_budget = c.transfer_budget;
    });

    for (const x of remaining) {
      if (t4Ids.has(x.club.club_id)) continue;
      const c = x.club;
      c.league_code = cfg.poolCode;
      c.reputation = Math.max(46, Math.min(54, c.reputation || 50));
      c.transfer_budget = Math.round(800_000 * eraM);
      c.wage_budget_weekly = Math.round(28_000 * eraM);
      c.balance = Math.max(600_000, Math.round(c.transfer_budget * 1.4));
      c.hist_base_budget = c.transfer_budget;
    }
  }
}

function ensurePromotedClubSquad(save: any, clubId: number, season: number): void {
  const active = (save.players || []).filter((p: any) => p.club_id === clubId && !p.retired && !p.is_youth);
  if (active.length >= 18) return;
  const needPos = ['GK', 'GK', 'CB', 'CB', 'CB', 'LB', 'RB', 'DM', 'CM', 'CM', 'AM', 'LW', 'RW', 'ST', 'ST', 'CB', 'CM', 'ST', 'LB', 'RB', 'RW', 'LW'];
  const haveByPos = new Map<string, number>();
  for (const p of active) haveByPos.set(p.pos, (haveByPos.get(p.pos) || 0) + 1);
  let maxPid = (save.players || []).reduce((mx: number, p: any) => Math.max(mx, Number(p.player_id || 0)), 9_000_000);
  const club = save.clubs[String(clubId)];
  const nat = club?.country || '英格兰';
  const needed = 18 - active.length;
  const clubRep = Number(club?.reputation || 70);
  const targetMaxOvr = Math.max(70, Math.min(82, Math.round(clubRep - 2)));
  const targetMinOvr = Math.max(58, targetMaxOvr - 10);
  const freeAgents = (save.players || [])
    .filter((p: any) => p.club_id === 0 && !p.retired && !p.is_youth && p.ovr >= targetMinOvr && p.ovr <= targetMaxOvr)
    .sort((a: any, b: any) => b.ovr - a.ovr);

  let added = 0;
  for (let pass = 0; pass < 2 && added < needed; pass++) {
    for (const pos of needPos) {
      if (added >= needed) break;
      if (pass === 0 && (haveByPos.get(pos) || 0) >= (pos === 'GK' ? 2 : pos === 'CB' ? 3 : 2)) continue;
      const faIdx = freeAgents.findIndex((p: any) => p.pos === pos && p.club_id === 0);
      if (faIdx >= 0) {
        const fa = freeAgents[faIdx];
        fa.club_id = clubId;
        fa.contract_until = season + 2;
        haveByPos.set(pos, (haveByPos.get(pos) || 0) + 1);
        added++;
        continue;
      }
      maxPid++;
      const fillBase = Math.max(62, Math.min(77, Math.round(clubRep - 6)));
      const ovr = fillBase + (maxPid % 6);
      const pObj: any = {
        player_id: maxPid,
        name: `${club?.name?.slice(0, 2) || '梯队'}青训${maxPid % 99}`,
        en_name: `Academy ${maxPid % 99}`,
        birth_year: season - (20 + (maxPid % 8)),
        pos,
        height: pos === 'GK' ? 189 : 180,
        nationality: nat,
        injury_proneness: 4,
        youth_entry_season: season,
        potential: Math.min(78, ovr + 6),
        club_id: clubId,
        is_youth: 0,
        base_ovr: ovr,
        dynamic_delta: 0,
        ovr,
        pac: ovr, sho: ovr - 2, pas: ovr, dri: ovr - 1, def: pos === 'CB' || pos === 'DM' ? ovr + 2 : ovr - 8, phy: ovr,
        d_pac: 0, d_sho: 0, d_pas: 0, d_dri: 0, d_def: 0, d_phy: 0,
        market_value: 650_000,
        wage: 5_500,
        contract_until: season + 2,
        fitness: 95,
        morale: 78,
        morale_reason: '随队征战联赛，士气高涨',
        missed_matches: 0,
        injured_days: 0,
        season_injury_days: 0,
        exp_ceiling_delta: 0,
        transfer_listed: 0,
        training_focus: 'balanced',
        position_train: '',
        position_train_progress: 0,
        season_apps: 0, season_starts: 0, season_goals: 0, season_assists: 0, season_rating_sum: 0, season_rating_cnt: 0,
        retired: 0,
      };
      pObj.secondary_positions = computeSecondaryPositions(pObj);
      save.players.push(pObj);
      haveByPos.set(pos, (haveByPos.get(pos) || 0) + 1);
      added++;
    }
  }
}

function hashStrSeed(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function computeLowerTierStandings(save: any, lgCode: string, season: number, forceFull = false): any[] {
  const pyr = getPyramidForLeague(lgCode);
  const leagueClubs = (Object.values(save.clubs || {}) as any[])
    .filter((c) => c.league_code === lgCode)
    .sort((a, b) => a.club_id - b.club_id);
  if (!leagueClubs.length) return [];

  // Determine proportional match progress from the country's top division (monotonically advances throughout the season!)
  let progressFrac = 1.0;
  if (!forceFull && save.meta?.season_finished !== '1') {
    const topLg = pyr?.topLg || 'GB1';
    const topFix = (save.fixtures || []).filter((f: any) => f.season === season && f.competition === topLg);
    if (topFix.length > 0) {
      const playedCnt = topFix.filter((f: any) => f.played).length;
      progressFrac = playedCnt / topFix.length;
    } else {
      progressFrac = 0;
    }
  }

  // Deterministic seeded Berger double-round-robin schedule
  const baseSeed = ((Number(save.destiny_seed || 12345) >>> 0) ^ (season * 2654435761) ^ hashStrSeed(lgCode)) >>> 0;
  let rngState = baseSeed || 1;
  const nextRand = () => {
    rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0;
    return rngState / 4294967296;
  };

  // Compute realistic club strength from real squad top-14 OVR + reputation + season form
  const strengthMap = new Map<number, number>();
  const ovrByClub = new Map<number, number[]>();
  for (const p of save.players || []) {
    if (!p.retired && !p.is_youth && p.club_id > 0) {
      let arr = ovrByClub.get(p.club_id);
      if (!arr) { arr = []; ovrByClub.set(p.club_id, arr); }
      arr.push(Number(p.ovr || 60));
    }
  }
  for (const c of leagueClubs) {
    const ovrs = (ovrByClub.get(c.club_id) || []).sort((a, b) => b - a).slice(0, 14);
    const avgOvr = ovrs.length >= 8 ? ovrs.reduce((s, v) => s + v, 0) / ovrs.length : (c.reputation || 58) + 2;
    const formNoise = (nextRand() + nextRand() - 1) * 4.5; // realistic season variance (-4.5..+4.5)
    strengthMap.set(c.club_id, avgOvr * 0.62 + (c.reputation || 58) * 0.38 + formNoise);
  }

  // Deterministic shuffle for Berger order
  const teams: (number | null)[] = leagueClubs.map((c) => c.club_id);
  for (let i = teams.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [teams[i], teams[j]] = [teams[j], teams[i]];
  }
  if (teams.length % 2 === 1) teams.push(null);
  const n = teams.length;
  const half = n / 2;
  const arr = [...teams];
  const firstHalf: [number, number][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [number, number][] = [];
    for (let i = 0; i < half; i++) {
      const t1 = arr[i];
      const t2 = arr[n - 1 - i];
      if (t1 !== null && t2 !== null) pairs.push(r % 2 === 0 ? [t1, t2] : [t2, t1]);
    }
    firstHalf.push(pairs);
    const last = arr.pop()!;
    arr.splice(1, 0, last);
  }
  const allRounds = [...firstHalf, ...firstHalf.map((rd) => rd.map(([h, a]) => [a, h] as [number, number]))];
  const roundsToPlay = Math.max(0, Math.min(allRounds.length, Math.round(progressFrac * allRounds.length)));

  const table = new Map<number, any>();
  for (const c of leagueClubs) {
    table.set(c.club_id, {
      club_id: c.club_id, name: c.name, reputation: c.reputation || 58,
      p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: 0, pts: 0, form: [] as string[],
      is_reserve_team: RESERVE_B_TEAM_IDS.has(c.club_id),
    });
  }

  const samplePoisson = (lam: number) => {
    const L = Math.exp(-Math.max(0.2, Math.min(3.8, lam)));
    let k = 0;
    let prod = 1;
    do { k++; prod *= nextRand(); } while (prod > L && k < 8);
    return k - 1;
  };

  for (let r = 0; r < roundsToPlay; r++) {
    for (const [h, a] of allRounds[r]) {
      const sh = strengthMap.get(h) || 60;
      const sa = strengthMap.get(a) || 60;
      const diff = (sh - sa) / 14;
      const hg = samplePoisson(1.42 + diff * 0.48);
      const ag = samplePoisson(1.12 - diff * 0.42);
      const th = table.get(h);
      const ta = table.get(a);
      th.p++; ta.p++;
      th.gf += hg; th.ga += ag;
      ta.gf += ag; ta.ga += hg;
      if (hg > ag) { th.w++; th.pts += 3; ta.l++; th.form.push('W'); ta.form.push('L'); }
      else if (hg < ag) { ta.w++; ta.pts += 3; th.l++; th.form.push('L'); ta.form.push('W'); }
      else { th.d++; th.pts += 1; ta.d++; ta.pts += 1; th.form.push('D'); ta.form.push('D'); }
    }
  }

  const rows = Array.from(table.values());
  rows.forEach((r) => { r.gd = r.gf - r.ga; r.form = r.form.slice(-5); });
  rows.sort((a, b) => (b.pts - a.pts) || (b.gd - a.gd) || (b.gf - a.gf) || (b.reputation - a.reputation));
  rows.forEach((r, i) => { r.rank = i + 1; });
  return rows;
}

const EURO_NON_BIG5_LEAGUES = ['PO1', 'NL1', 'SC1', 'TR1', 'BE1', 'A1', 'UKR1', 'C1', 'GR1', 'DK1', 'KR1', 'TS1'];

function getEuroSlots(lg: string, season: number): { ucl: number; uel: number; uecl: number } {
  const hasUecl = season >= 2021;
  // Real UEFA 2024/25+ 36-team European Performance Spots (EPS):
  // 2024/25: Serie A & Bundesliga earned 5 UCL spots; 2025/26+: Premier League & La Liga earned 5 UCL spots!
  if (lg === 'GB1' || lg === 'ES1') return { ucl: season >= 2025 ? 5 : 4, uel: 2, uecl: hasUecl ? 1 : 0 };
  if (lg === 'L1') return { ucl: season === 2024 ? 5 : season >= 2012 ? 4 : 3, uel: 2, uecl: hasUecl ? 1 : 0 };
  if (lg === 'IT1') return { ucl: season === 2024 ? 5 : season >= 2018 ? 4 : 3, uel: 2, uecl: hasUecl ? 1 : 0 };
  if (lg === 'FR1') return { ucl: season >= 2023 ? 4 : 3, uel: 2, uecl: hasUecl ? 1 : 0 };
  return { ucl: 0, uel: 0, uecl: 0 };
}

interface LeagueZoneRule {
  ucl: number;
  uel: number;
  uecl: number;
  promo_direct: number;
  promo_playoff_range: [number, number] | null; // inclusive 1-based eligible rank range (e.g. [3, 6])
  promo_playoff_label: string;
  rel_direct: number;
  rel_playoff: number; // number of teams above rel_direct entering relegation playoff (e.g. 1 for L1 16th, 2 for IT2 playout)
  rel_playoff_label: string;
  promo_label: string;
  rel_label: string;
}

function getLeagueZones(lg: string, season: number, totalTeams: number): LeagueZoneRule {
  const es = getEuroSlots(lg, season);
  const pyr = getPyramidForLeague(lg);
  const upperName = pyr && pyr.tierIdx > 0 ? pyr.cfg.tiers[pyr.tierIdx - 1] : '';
  const lowerName = pyr ? (pyr.tierIdx < 3 ? pyr.cfg.tiers[pyr.tierIdx + 1] : pyr.cfg.poolCode) : '';
  const lgZhMap: Record<string, string> = {
    GB1: '英超', GB2: '英冠', GB3: '英甲', GB4: '英乙', GB5: '全国联赛',
    ES1: '西甲', ES2: '西乙', ES3: '西协甲', ES4: '西协乙', ES5: '低级别联赛',
    IT1: '意甲', IT2: '意乙', IT3: '意丙', IT4: '意丁', IT5: '地区联赛',
    L1: '德甲', L2: '德乙', L3: '德丙', L4: '地区联赛', L5: '高级联赛',
    FR1: '法甲', FR2: '法乙', FR3: '法丙', FR4: '法丁', FR5: '低级别联赛',
  };
  const upZ = lgZhMap[upperName] || '上级';
  const dnZ = lgZhMap[lowerName] || '下级';

  const base: LeagueZoneRule = {
    ucl: es.ucl, uel: es.uel, uecl: es.uecl,
    promo_direct: 0, promo_playoff_range: null, promo_playoff_label: '',
    rel_direct: 3, rel_playoff: 0, rel_playoff_label: '',
    promo_label: '', rel_label: `后3名直降${dnZ}`,
  };

  if (lg === 'GB1') return { ...base, rel_direct: 3, rel_label: `后3名直降${dnZ}` };
  if (lg === 'GB2') return { ...base, promo_direct: 2, promo_playoff_range: [3, 6], promo_label: `前2名直升${upZ}`, promo_playoff_label: `3-6名升级附加赛`, rel_direct: 3, rel_label: `后3名直降${dnZ}` };
  if (lg === 'GB3') return { ...base, promo_direct: 2, promo_playoff_range: [3, 6], promo_label: `前2名直升${upZ}`, promo_playoff_label: `3-6名升级附加赛`, rel_direct: 4, rel_label: `后4名直降${dnZ}` };
  if (lg === 'GB4') return { ...base, promo_direct: 3, promo_playoff_range: [4, 7], promo_label: `前3名直升${upZ}`, promo_playoff_label: `4-7名升级附加赛`, rel_direct: 2, rel_label: `后2名降${dnZ}` };

  if (lg === 'ES1') return { ...base, rel_direct: 3, rel_label: `后3名直降${dnZ}` };
  if (lg === 'ES2') return { ...base, promo_direct: 2, promo_playoff_range: [3, 6], promo_label: `前2名直升${upZ}`, promo_playoff_label: `3-6名升级附加赛`, rel_direct: 4, rel_label: `后4名直降${dnZ}` };
  if (lg === 'ES3') return { ...base, promo_direct: 2, promo_playoff_range: [3, 6], promo_label: `前2名直升${upZ}`, promo_playoff_label: `3-6名附加赛(2席)`, rel_direct: 4, rel_label: `后4名直降${dnZ}` };
  if (lg === 'ES4') return { ...base, promo_direct: 2, promo_playoff_range: [3, 6], promo_label: `前2名直升${upZ}`, promo_playoff_label: `3-6名附加赛(2席)`, rel_direct: 2, rel_label: `后2名降${dnZ}` };

  if (lg === 'IT1') return { ...base, rel_direct: 3, rel_label: `后3名直降${dnZ}` };
  if (lg === 'IT2') return { ...base, promo_direct: 2, promo_playoff_range: [3, 8], promo_label: `前2名直升${upZ}`, promo_playoff_label: `3-8名升级附加赛`, rel_direct: 3, rel_playoff: 2, rel_playoff_label: `第${Math.max(1, totalTeams - 4)}-${Math.max(1, totalTeams - 3)}名保级附加赛`, rel_label: `后3名直降${dnZ}` };
  if (lg === 'IT3') return { ...base, promo_direct: 3, promo_playoff_range: [4, 7], promo_label: `前3名直升${upZ}`, promo_playoff_label: `4-7名升级附加赛`, rel_direct: 4, rel_label: `后4名直降${dnZ}` };
  if (lg === 'IT4') return { ...base, promo_direct: 4, promo_label: `前4名直升${upZ}`, rel_direct: 2, rel_label: `后2名降${dnZ}` };

  if (lg === 'L1') return { ...base, rel_direct: 2, rel_playoff: 1, rel_playoff_label: `第${Math.max(1, totalTeams - 2)}名升降级附加赛`, rel_label: `后2名直降${dnZ}` };
  if (lg === 'L2') return { ...base, promo_direct: 2, promo_playoff_range: [3, 3], promo_label: `前2名直升${upZ}`, promo_playoff_label: `第3名升级附加赛`, rel_direct: 2, rel_playoff: 1, rel_playoff_label: `第${Math.max(1, totalTeams - 2)}名保级附加赛`, rel_label: `后2名直降${dnZ}` };
  if (lg === 'L3') return { ...base, promo_direct: 2, promo_playoff_range: [3, 3], promo_label: `前2名直升${upZ}`, promo_playoff_label: `第3名升级附加赛`, rel_direct: 4, rel_label: `后4名直降${dnZ}` };
  if (lg === 'L4') return { ...base, promo_direct: 4, promo_label: `前4名直升${upZ}`, rel_direct: 2, rel_label: `后2名降${dnZ}` };

  if (lg === 'FR1') {
    if (season <= 2015) return { ...base, rel_direct: 3, rel_label: `后3名直降${dnZ}` };
    if (season === 2022) return { ...base, rel_direct: 4, rel_label: `后4名直降${dnZ}(缩军至18队)` };
    return { ...base, rel_direct: 2, rel_playoff: 1, rel_playoff_label: `第${Math.max(1, totalTeams - 2)}名升降级附加赛`, rel_label: `后2名直降${dnZ}` };
  }
  if (lg === 'FR2') {
    if (season <= 2015) return { ...base, promo_direct: 3, promo_label: `前3名直升${upZ}`, rel_direct: 3, rel_label: `后3名直降${dnZ}` };
    if (season === 2022) return { ...base, promo_direct: 2, promo_label: `前2名直升${upZ}`, rel_direct: 4, rel_label: `后4名直降${dnZ}` };
    if (season === 2023) return { ...base, promo_direct: 2, promo_playoff_range: [3, 5], promo_label: `前2名直升${upZ}`, promo_playoff_label: `3-5名升级附加赛`, rel_direct: 4, rel_label: `后4名直降${dnZ}(缩军至18队)` };
    return { ...base, promo_direct: 2, promo_playoff_range: [3, 5], promo_label: `前2名直升${upZ}`, promo_playoff_label: `3-5名升级附加赛`, rel_direct: 2, rel_playoff: 1, rel_playoff_label: `第${Math.max(1, totalTeams - 2)}名保级附加赛`, rel_label: `后2名直降${dnZ}` };
  }
  if (lg === 'FR3') {
    const noPo = season === 2022 || season === 2023 || season <= 2015;
    return { ...base, promo_direct: noPo ? (season <= 2015 ? 3 : 2) : 2, promo_playoff_range: noPo ? null : [3, 3], promo_label: `前${noPo && season <= 2015 ? 3 : 2}名直升${upZ}`, promo_playoff_label: noPo ? '' : `第3名升级附加赛`, rel_direct: 3, rel_label: `后3名直降${dnZ}` };
  }
  if (lg === 'FR4') return { ...base, promo_direct: 3, promo_label: `前3名直升${upZ}`, rel_direct: 2, rel_label: `后2名降${dnZ}` };
  return base;
}

function getClubMatchStrength(save: any, cid: number): number {
  const c = save.clubs?.[String(cid)];
  const ovrs = (save.players || [])
    .filter((p: any) => p.club_id === cid && !p.retired && !p.is_youth)
    .map((p: any) => Number(p.ovr || 62))
    .sort((a: number, b: number) => b - a)
    .slice(0, 14);
  const sq = ovrs.length >= 8 ? ovrs.reduce((s: number, v: number) => s + v, 0) / ovrs.length : (c?.reputation || 64);
  return sq * 0.65 + (c?.reputation || 64) * 0.35;
}

function simKnockoutTie(save: any, aId: number, bId: number, twoLegged = false): { winner: number; loser: number; scoreText: string } {
  const sa = getClubMatchStrength(save, aId);
  const sb = getClubMatchStrength(save, bId);
  const sampleG = (lam: number) => {
    const L = Math.exp(-Math.max(0.25, Math.min(3.5, lam)));
    let k = 0; let p = 1;
    do { k++; p *= Math.random(); } while (p > L && k < 7);
    return k - 1;
  };
  const diff = (sa - sb) / 13;
  let ga = sampleG(1.32 + diff * 0.45);
  let gb = sampleG(1.22 - diff * 0.42);
  if (twoLegged) {
    ga += sampleG(1.22 + diff * 0.42);
    gb += sampleG(1.32 - diff * 0.45);
  }
  let winner = aId;
  let pen = '';
  if (ga > gb) winner = aId;
  else if (gb > ga) winner = bId;
  else {
    // Extra time / penalties slight edge to stronger side
    const pWinA = Math.max(0.32, Math.min(0.68, 0.5 + diff * 0.14));
    winner = Math.random() < pWinA ? aId : bId;
    pen = ' (点球)';
  }
  const loser = winner === aId ? bId : aId;
  const aName = save.clubs?.[String(aId)]?.name || `Club ${aId}`;
  const bName = save.clubs?.[String(bId)]?.name || `Club ${bId}`;
  const prefix = twoLegged ? '总比分 ' : '';
  return { winner, loser, scoreText: `${aName} ${prefix}${ga}-${gb}${pen} ${bName}` };
}

function pickNonBig5EuroClubs(clubs: Record<string, any>, players: any[], used: Set<number>, count: number, maxPerLg = 2): number[] {
  if (count <= 0) return [];
  const pCnt = new Map<number, number>();
  const ovrSum = new Map<number, number[]>();
  for (const p of players || []) {
    if (!p.retired && !p.is_youth && p.club_id > 0) {
      pCnt.set(p.club_id, (pCnt.get(p.club_id) || 0) + 1);
      let arr = ovrSum.get(p.club_id);
      if (!arr) { arr = []; ovrSum.set(p.club_id, arr); }
      arr.push(Number(p.ovr || 65));
    }
  }
  const cands = (Object.values(clubs) as any[])
    .filter((c) => c.club_id > 0 && !used.has(c.club_id) && EURO_NON_BIG5_LEAGUES.includes(c.league_code) && (pCnt.get(c.club_id) || 0) >= 15)
    .map((c) => {
      const ovs = (ovrSum.get(c.club_id) || []).sort((a, b) => b - a).slice(0, 14);
      const topOvr = ovs.length ? ovs.reduce((s, v) => s + v, 0) / ovs.length : 68;
      const giantBoost = EURO_NON_BIG5_GIANTS.has(String(c.club_id)) ? 8 : 0;
      return { id: c.club_id, lg: c.league_code, score: (c.reputation || 68) * 0.55 + topOvr * 0.45 + giantBoost };
    })
    .sort((a, b) => b.score - a.score);

  const picked: number[] = [];
  const byLg = new Map<string, number>();
  for (const cap of [maxPerLg, maxPerLg + 1, maxPerLg + 2]) {
    for (const c of cands) {
      if (picked.length >= count) break;
      if (used.has(c.id)) continue;
      if ((byLg.get(c.lg) || 0) >= cap) continue;
      picked.push(c.id);
      used.add(c.id);
      byLg.set(c.lg, (byLg.get(c.lg) || 0) + 1);
    }
  }
  return picked;
}

function calcBalancedSwap(curSize: number, targetSize: number, baseSlots: number, maxDown: number, maxUp: number): { down: number; up: number } {
  const delta = curSize - targetSize; // need down - up === delta
  let down = baseSlots;
  let up = baseSlots;
  if (delta > 0) {
    down = baseSlots + Math.ceil(delta / 2);
    up = down - delta;
  } else if (delta < 0) {
    up = baseSlots + Math.ceil(-delta / 2);
    down = up + delta;
  }
  if (up < 1 && delta < curSize) {
    up = 1;
    down = up + delta;
  }
  if (down < 1 && -delta < maxUp) {
    down = 1;
    up = down - delta;
  }
  down = Math.max(0, Math.min(maxDown, down));
  up = Math.max(0, Math.min(maxUp, down - delta));
  down = Math.max(0, Math.min(maxDown, up + delta));
  return { down, up };
}

function applyGlobalClubProfile(c: any, rawComp: string, season: number) {
  const idStr = String(c.club_id);
  const eraM = Math.min(1.08, 0.36 + Math.max(0, season - 2010) * 0.048);
  const sa = SAUDI_CLUBS[idStr];
  if (sa) {
    c.name = sa.name;
    c.country = '沙特阿拉伯';
    c.league_code = 'SA1';
    const boom = season >= 2023;
    c.reputation = boom ? (sa.big4 ? 78 : 71) : (sa.big4 ? 68 : 63);
    c.transfer_budget = boom ? (sa.big4 ? 190_000_000 : 45_000_000) : Math.round((sa.big4 ? 20_000_000 : 10_000_000) * eraM);
    c.wage_budget_weekly = boom ? (sa.big4 ? 3_500_000 : 900_000) : Math.round(240_000 * eraM);
    c.balance = Math.round(c.transfer_budget * 1.4);
    return;
  }
  if (c.country === '图尔基耶') c.country = '土耳其';
  else if (c.country === '莫纳科') c.country = '法国';
  if (idStr === '10948') {
    c.name = '广州恒大';
    c.league_code = 'CSL';
  } else if (rawComp && rawComp !== 'OTHER') {
    const mapped = ACTIVE_DIV_FALLBACK[rawComp] || (rawComp === 'MEXB' ? 'MEXA' : rawComp);
    c.league_code = mapped;
  }
  const lg = c.league_code;
  if (lg === 'CSL') {
    const boom = season >= 2014 && season <= 2019;
    const isBig = CSL_BIG_IDS.has(idStr);
    c.reputation = boom ? (isBig ? 71 : 65) : 60;
    c.transfer_budget = boom ? (isBig ? 88_000_000 : 32_000_000) : Math.round(10_000_000 * eraM);
    c.wage_budget_weekly = boom ? (isBig ? 1_400_000 : 450_000) : Math.round(140_000 * eraM);
  } else if (lg === 'MLS1') {
    const isGlamour = ['69261', '1061', '51828', '623'].includes(idStr);
    c.reputation = isGlamour && season >= 2020 ? 73 : 67;
    c.transfer_budget = Math.round((isGlamour ? 42_000_000 : 20_000_000) * eraM);
    c.wage_budget_weekly = Math.round((isGlamour ? 600_000 : 240_000) * eraM);
  } else if (lg === 'PO1' || lg === 'NL1') {
    const isGiant = EURO_NON_BIG5_GIANTS.has(idStr);
    c.reputation = isGiant ? 81 : 69;
    c.transfer_budget = Math.round((isGiant ? 56_000_000 : 14_000_000) * eraM);
    c.wage_budget_weekly = Math.round((isGiant ? 560_000 : 140_000) * eraM);
  } else if (lg === 'TR1') {
    const isGiant = EURO_NON_BIG5_GIANTS.has(idStr);
    c.reputation = isGiant ? 76 : 66;
    c.transfer_budget = Math.round((isGiant ? 42_000_000 : 11_000_000) * eraM);
    c.wage_budget_weekly = Math.round((isGiant ? 520_000 : 130_000) * eraM);
  } else if (lg === 'BRA1' || lg === 'ARG1') {
    const isGiant = ['614', '1023', '221', '585', '199', '537', '189', '209'].includes(idStr);
    c.reputation = isGiant ? 76 : 67;
    c.transfer_budget = Math.round((isGiant ? 34_000_000 : 12_000_000) * eraM);
  } else if (lg === 'SC1' || lg === 'BE1' || lg === 'RU1' || lg === 'JAP1') {
    const isGiant = EURO_NON_BIG5_GIANTS.has(idStr) || idStr === '3958';
    c.reputation = isGiant ? 75 : 65;
    c.transfer_budget = Math.round((isGiant ? 30_000_000 : 10_000_000) * eraM);
  }
}

export type RolePromise = 'key' | 'starter' | 'rotation' | 'prospect';
const ROLE_LABELS: Record<RolePromise, string> = {
  key: '绝对主力',
  starter: '常规首发',
  rotation: '替补轮换',
  prospect: '重点培养',
};
const ROLE_RANK: Record<RolePromise, number> = { key: 4, starter: 3, rotation: 2, prospect: 1 };

function seededUnit(seed: number, pid: number, salt = 1): number {
  let x = (Math.imul(seed ^ (pid * 2654435761), 1597334677) ^ Math.imul(salt, 2246822519)) >>> 0;
  x = ((x ^ (x >>> 16)) * 2246822507) >>> 0;
  x = ((x ^ (x >>> 13)) * 3266489909) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function parseFifaSecondaryPositions(cm: any[] | undefined, pObj: any): string[] {
  const raw = cm && typeof cm[11] === 'string' ? cm[11].trim() : '';
  if (raw) {
    const parsed = raw
      .split(',')
      .map((s) => s.trim())
      .filter((pos) => pos && pos !== pObj.pos && pos !== 'GK')
      .slice(0, 3);
    if (parsed.length > 0) return parsed;
  }
  return computeSecondaryPositions(pObj);
}

function initPlayerDestiny(p: any, season: number, saveSeed: number) {
  if (typeof p.destiny_offset === 'number') return;
  const age = season - Number(p.birth_year || season - 20);
  p.exp_ceiling_delta = Number(p.exp_ceiling_delta || 0);
  p.season_injury_days = Number(p.season_injury_days || 0);
  if (age >= 25) {
    p.destiny_offset = 0;
    return;
  }
  const r = seededUnit(saveSeed, p.player_id, 17);
  const r2 = seededUnit(saveSeed, p.player_id, 31);
  if (r < 0.22) {
    // 22% Stalled / Unfulfilled wonderkid (cannot predict every future superstar by hindsight!)
    p.destiny_offset = -(6 + Math.floor(r2 * 7)); // -6 to -12
    if (r2 > 0.5) p.injury_proneness = Math.min(10, (p.injury_proneness || 6) + 1);
  } else if (r < 0.38) {
    // 16% Parallel-universe Breakout / Late Bloomer (unexpected sleeper gems!)
    p.destiny_offset = 6 + Math.floor(r2 * 7); // +6 to +12
  } else if (r < 0.47) {
    // 9% Injury-prone fragile trajectory
    p.destiny_offset = -(2 + Math.floor(r2 * 5)); // -2 to -6
    p.injury_proneness = Math.min(10, (p.injury_proneness || 6) + 2);
  } else {
    // 53% Near-historical trajectory with mild +/-2 variance
    p.destiny_offset = Math.round((r2 - 0.5) * 4);
  }
}

const T2S_CHAR_MAP: Record<string, string> = {
  '魯': '鲁', '約': '约', '歷': '历', '頓': '顿', '東': '东', '湯': '汤', '勞': '劳', '遜': '逊', '當': '当', '揚': '扬',
  '謝': '谢', '積': '积', '連': '连', '賈': '贾', '歐': '欧', '賴': '赖', '賀': '贺', '瑪': '玛', '堅': '坚', '贊': '赞',
  '寧': '宁', '莊': '庄', '鮑': '鲍', '競': '竞', '學': '学', '瓊': '琼', '許': '许', '錫': '锡', '紐': '纽', '龍': '龙',
  '溫': '温', '葉': '叶', '劉': '刘', '動': '动', '鐵': '铁', '運': '运', '員': '员', '獲': '获', '紅': '红', '樸': '朴',
  '軍': '军', '簡': '简', '書': '书', '農': '农', '藍': '蓝', '島': '岛', '協': '协', '曉': '晓', '貢': '贡', '欽': '钦',
  '繆': '缪', '優': '优', '陽': '阳', '電': '电', '訥': '讷', '鎮': '镇', '徹': '彻', '軒': '轩', '祐': '佑', '寶': '宝',
  '紹': '绍', '鄧': '邓', '畢': '毕', '懷': '怀', '陸': '陆', '榮': '荣', '濟': '济', '馮': '冯', '貴': '贵', '鈴': '铃',
  '龐': '庞', '呂': '吕', '讓': '让', '黃': '黄', '輝': '辉', '楊': '杨', '鋼': '钢', '廠': '厂', '業': '业', '譚': '谭',
  '鍾': '钟', '確': '确', '誇': '夸', '靈': '灵', '別': '别', '絲': '丝', '強': '强', '橋': '桥', '張': '张', '關': '关',
  '禮': '礼', '樓': '楼', '麗': '丽', '吳': '吴', '宮': '宫', '發': '发', '機': '机', '灣': '湾', '魚': '鱼', '鳥': '鸟',
  '尓': '尔', '卻': '却', '場': '场', '區': '区', '謙': '谦', '剛': '刚', '樹': '树', '鐘': '钟', '遠': '远', '氣': '气',
  '記': '记', '實': '实', '紳': '绅', '昇': '升', '豐': '丰', '兒': '儿', '儂': '侬', '彌': '弥', '賢': '贤', '雙': '双',
  '騎': '骑', '劍': '剑', '職': '职', '風': '风', '統': '统', '綠': '绿', '経': '经', '済': '济', '閃': '闪', '娛': '娱',
  '獅': '狮', '獨': '独', '團': '团', '貓': '猫', '園': '园', '彥': '彦', '緬': '缅', '濃': '浓', '衞': '卫', '啟': '启',
  '範': '范', '細': '细', '長': '长', '廣': '广', '遼': '辽', '螢': '萤', '侖': '仑', '錄': '录', '趙': '赵', '棟': '栋',
  '針': '针', '紮': '扎', '載': '载', '駿': '骏', '鹽': '盐', '蘿': '萝', '龔': '龚', '貞': '贞', '紀': '纪', '淺': '浅',
  '純': '纯', '鎌': '镰', '鎔': '镕', '鈕': '钮', '闊': '阔', '勢': '势', '瀨': '濑', '夢': '梦', '寬': '宽', '艷': '艳',
  '薫': '薰', '抜': '拔', '偉': '伟', '權': '权', '綺': '绮', '規': '规', '現': '现', '譲': '让', '瑠': '琉', '鐸': '铎',
  '徳': '德', '討': '讨', '鵝': '鹅', '輔': '辅', '輕': '轻', '訊': '讯', '筆': '笔', '額': '额', '擊': '击', '裏': '里',
  '戰': '战', '單': '单', '鶴': '鹤', '捲': '卷', '渦': '涡', '壟': '垄', '飛': '飞', '裝': '装', '礦': '矿', '楨': '桢',
  '臺': '台', '檳': '槟', '讃': '赞', '橫': '横', '濱': '滨', '幹': '干', '結': '结', '歡': '欢', '臨': '临', '養': '养',
  '鄒': '邹', '準': '准', '備': '备', '撾': '挝', '轉': '转', '舊': '旧', '舖': '铺', '獵': '猎', '鷹': '鹰', '頭': '头',
  '鍛': '锻', '勝': '胜', '創': '创', '櫚': '榈', '恆': '恒', '霧': '雾', '亞': '亚', '傑': '杰', '華': '华', '馬': '马',
  '爾': '尔', '國': '国', '門': '门', '衛': '卫', '鋒': '锋', '萬': '万', '與': '与', '為': '为', '從': '从', '來': '来',
  '開': '开', '問': '问', '間': '间', '時': '时', '體': '体', '對': '对', '會': '会', '過': '过', '進': '进', '還': '还',
  '這': '这', '點': '点', '線': '线', '邊': '边', '賽': '赛', '隊': '队', '聯': '联', '級': '级', '獎': '奖', '韓': '韩',
  '蘭': '兰', '義': '义', '臘': '腊', '奧': '奥',
};

function toSimplifiedZh(s: string): string {
  if (!s) return s;
  let out = '';
  let changed = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const rep = T2S_CHAR_MAP[ch];
    if (rep) {
      out += rep;
      changed = true;
    } else {
      out += ch;
    }
  }
  return changed ? out : s;
}

interface CuratedLegendEntry {
  player_id: number;
  name: string;
  en_name: string;
  birth_year: number;
  pos: string;
  height: number;
  nationality: string;
  injury_proneness: number;
  youth_entry_season: number;
  potential: number;
  retire_after: number;
  // [club_id, is_youth, ovr, pac, sho, pas, dri, def, phy, mv_eur]
  timeline: Record<number, [number, number, number, number, number, number, number, number, number, number]>;
}

const CURATED_MISSING_LEGENDS: CuratedLegendEntry[] = [
  {
    player_id: 225083,
    name: '恩戈洛·坎特',
    en_name: "N'Golo Kanté",
    birth_year: 1991,
    pos: 'DM',
    height: 168,
    nationality: '法国',
    injury_proneness: 5,
    youth_entry_season: 2010,
    potential: 91,
    retire_after: 2028,
    timeline: {
      2010: [7042, 1, 63, 72, 48, 60, 64, 66, 68, 250_000],
      2011: [7042, 0, 67, 75, 51, 64, 68, 70, 72, 550_000],
      2012: [7042, 0, 71, 78, 54, 68, 72, 75, 76, 1_300_000],
      2013: [1162, 0, 75, 80, 58, 73, 76, 79, 80, 3_500_000],
      2014: [1162, 0, 80, 82, 62, 77, 80, 84, 83, 9_000_000],
      2015: [1003, 0, 86, 84, 66, 81, 83, 89, 86, 32_000_000],
      2016: [631, 0, 88, 84, 68, 82, 84, 90, 87, 55_000_000],
      2017: [631, 0, 89, 84, 69, 83, 84, 91, 87, 80_000_000],
      2018: [631, 0, 90, 84, 70, 84, 85, 92, 87, 100_000_000],
      2019: [631, 0, 90, 83, 70, 84, 85, 91, 86, 90_000_000],
      2020: [631, 0, 89, 82, 69, 83, 84, 90, 85, 70_000_000],
      2021: [631, 0, 89, 81, 69, 83, 84, 90, 84, 55_000_000],
      2022: [631, 0, 86, 78, 67, 81, 82, 88, 81, 30_000_000],
      2023: [8023, 0, 84, 77, 66, 80, 81, 86, 80, 18_000_000],
      2024: [8023, 0, 83, 76, 66, 79, 80, 85, 79, 10_000_000],
      2025: [8023, 0, 82, 74, 65, 79, 79, 84, 78, 6_000_000],
    },
  },
  {
    player_id: 339808,
    name: '特奥·埃尔南德斯',
    en_name: 'Theo Hernández',
    birth_year: 1997,
    pos: 'LB',
    height: 184,
    nationality: '法国',
    injury_proneness: 4,
    youth_entry_season: 2014,
    potential: 90,
    retire_after: 2033,
    timeline: {
      2014: [13, 1, 63, 78, 52, 58, 64, 61, 66, 800_000],
      2015: [13, 1, 70, 84, 58, 65, 72, 68, 72, 3_500_000],
      2016: [1108, 0, 77, 89, 64, 72, 78, 74, 78, 15_000_000],
      2017: [418, 0, 79, 91, 66, 74, 80, 75, 80, 22_000_000],
      2018: [418, 0, 80, 91, 68, 75, 81, 76, 81, 20_000_000],
      2019: [5, 0, 83, 93, 72, 78, 83, 79, 83, 40_000_000],
      2020: [5, 0, 86, 94, 75, 80, 85, 82, 85, 55_000_000],
      2021: [5, 0, 87, 94, 76, 81, 86, 83, 86, 60_000_000],
      2022: [5, 0, 88, 95, 77, 82, 87, 84, 87, 65_000_000],
      2023: [5, 0, 88, 95, 77, 82, 87, 84, 87, 65_000_000],
      2024: [5, 0, 87, 94, 76, 81, 86, 83, 86, 55_000_000],
      2025: [1114, 0, 85, 92, 75, 80, 85, 81, 85, 40_000_000],
    },
  },
  {
    player_id: 4673,
    name: '韦斯利·斯内德',
    en_name: 'Wesley Sneijder',
    birth_year: 1984,
    pos: 'AM',
    height: 170,
    nationality: '荷兰',
    injury_proneness: 6,
    youth_entry_season: 2002,
    potential: 90,
    retire_after: 2018,
    timeline: {
      2010: [46, 0, 90, 79, 86, 92, 88, 56, 70, 45_000_000],
      2011: [46, 0, 88, 77, 85, 90, 87, 55, 68, 38_000_000],
      2012: [46, 0, 85, 75, 83, 88, 85, 54, 67, 22_000_000],
      2013: [141, 0, 84, 73, 83, 87, 84, 53, 66, 18_000_000],
      2014: [141, 0, 83, 72, 82, 87, 83, 52, 65, 16_000_000],
      2015: [141, 0, 82, 70, 81, 86, 82, 50, 64, 12_000_000],
      2016: [141, 0, 80, 68, 80, 85, 80, 48, 62, 7_000_000],
      2017: [417, 0, 77, 65, 78, 83, 78, 46, 60, 3_000_000],
    },
  },
  {
    player_id: 4257,
    name: '萨穆埃尔·埃托奥',
    en_name: "Samuel Eto'o",
    birth_year: 1981,
    pos: 'ST',
    height: 179,
    nationality: '喀麦隆',
    injury_proneness: 5,
    youth_entry_season: 1998,
    potential: 91,
    retire_after: 2018,
    timeline: {
      2010: [46, 0, 90, 91, 90, 80, 88, 45, 78, 42_000_000],
      2011: [2700, 0, 88, 88, 88, 79, 86, 44, 76, 35_000_000],
      2012: [2700, 0, 86, 85, 86, 78, 84, 42, 75, 24_000_000],
      2013: [631, 0, 83, 82, 84, 76, 82, 40, 72, 12_000_000],
      2014: [29, 0, 80, 78, 81, 75, 80, 39, 70, 6_000_000],
      2015: [589, 0, 78, 74, 80, 74, 78, 38, 68, 4_000_000],
      2016: [589, 0, 76, 71, 78, 73, 76, 37, 66, 2_500_000],
      2017: [589, 0, 74, 68, 76, 72, 74, 36, 64, 1_500_000],
    },
  },
  {
    player_id: 22202,
    name: '迭戈·米利托',
    en_name: 'Diego Milito',
    birth_year: 1979,
    pos: 'ST',
    height: 183,
    nationality: '阿根廷',
    injury_proneness: 6,
    youth_entry_season: 1999,
    potential: 89,
    retire_after: 2016,
    timeline: {
      2010: [46, 0, 88, 80, 90, 78, 85, 42, 79, 30_000_000],
      2011: [46, 0, 86, 77, 88, 77, 83, 41, 77, 18_000_000],
      2012: [46, 0, 84, 74, 86, 76, 81, 40, 75, 10_000_000],
      2013: [46, 0, 80, 70, 82, 74, 78, 39, 72, 4_000_000],
      2014: [1444, 0, 78, 68, 80, 73, 76, 38, 70, 2_000_000],
      2015: [1444, 0, 76, 66, 78, 72, 74, 37, 68, 1_000_000],
    },
  },
  {
    player_id: 266302,
    name: '谢尔盖·米林科维奇-萨维奇',
    en_name: 'Sergej Milinković-Savić',
    birth_year: 1995,
    pos: 'CM',
    height: 191,
    nationality: '塞尔维亚',
    injury_proneness: 4,
    youth_entry_season: 2013,
    potential: 89,
    retire_after: 2031,
    timeline: {
      2013: [1184, 1, 66, 65, 62, 66, 67, 62, 74, 1_000_000],
      2014: [1184, 0, 73, 70, 68, 72, 74, 68, 80, 6_000_000],
      2015: [398, 0, 78, 72, 74, 78, 79, 73, 84, 14_000_000],
      2016: [398, 0, 82, 74, 78, 82, 82, 76, 86, 30_000_000],
      2017: [398, 0, 86, 75, 82, 85, 85, 79, 88, 70_000_000],
      2018: [398, 0, 86, 75, 82, 85, 85, 79, 88, 75_000_000],
      2019: [398, 0, 87, 74, 83, 86, 85, 80, 88, 65_000_000],
      2020: [398, 0, 87, 74, 83, 86, 85, 80, 88, 70_000_000],
      2021: [398, 0, 88, 74, 84, 87, 86, 80, 89, 70_000_000],
      2022: [398, 0, 87, 73, 83, 86, 85, 79, 88, 50_000_000],
      2023: [1114, 0, 85, 72, 82, 85, 84, 78, 86, 35_000_000],
      2024: [1114, 0, 84, 71, 81, 84, 83, 77, 85, 25_000_000],
      2025: [1114, 0, 83, 70, 80, 83, 82, 76, 84, 18_000_000],
    },
  },
  {
    player_id: 3540,
    name: '约翰·奥谢',
    en_name: "John O'Shea",
    birth_year: 1981,
    pos: 'CB',
    height: 191,
    nationality: '爱尔兰',
    injury_proneness: 5,
    youth_entry_season: 1999,
    potential: 80,
    retire_after: 2019,
    timeline: {
      2010: [985, 0, 79, 70, 56, 73, 69, 80, 81, 7_000_000],
      2011: [289, 0, 78, 68, 55, 72, 68, 79, 80, 5_500_000],
      2012: [289, 0, 77, 66, 54, 71, 67, 78, 79, 4_000_000],
      2013: [289, 0, 76, 64, 53, 70, 66, 77, 78, 3_000_000],
      2014: [289, 0, 75, 62, 52, 69, 65, 76, 76, 2_000_000],
      2015: [289, 0, 73, 60, 50, 68, 63, 74, 74, 1_200_000],
      2016: [289, 0, 71, 58, 49, 67, 62, 72, 72, 750_000],
    },
  },
  {
    player_id: 55769,
    name: '达尼洛·丹布罗西奥',
    en_name: "Danilo D'Ambrosio",
    birth_year: 1988,
    pos: 'RB',
    height: 180,
    nationality: '意大利',
    injury_proneness: 5,
    youth_entry_season: 2007,
    potential: 82,
    retire_after: 2025,
    timeline: {
      2010: [416, 0, 71, 74, 56, 67, 68, 72, 73, 1_500_000],
      2012: [416, 0, 75, 76, 60, 71, 72, 76, 76, 4_500_000],
      2014: [46, 0, 78, 76, 63, 74, 74, 79, 79, 7_500_000],
      2016: [46, 0, 80, 76, 65, 76, 75, 81, 80, 11_000_000],
      2018: [46, 0, 81, 75, 66, 77, 76, 82, 81, 13_000_000],
      2020: [46, 0, 79, 72, 65, 76, 74, 80, 79, 7_000_000],
      2022: [46, 0, 76, 68, 63, 74, 72, 78, 76, 3_000_000],
      2023: [2919, 0, 74, 65, 62, 73, 70, 76, 74, 1_500_000],
    },
  },
  {
    player_id: 406634,
    name: '马特·奥莱利',
    en_name: "Matt O'Riley",
    birth_year: 2000,
    pos: 'CM',
    height: 187,
    nationality: '丹麦',
    injury_proneness: 5,
    youth_entry_season: 2017,
    potential: 85,
    retire_after: 2036,
    timeline: {
      2018: [371, 1, 63, 66, 60, 66, 65, 58, 65, 400_000],
      2021: [371, 0, 74, 72, 72, 76, 75, 68, 74, 5_000_000],
      2022: [371, 0, 77, 73, 75, 79, 78, 70, 76, 10_000_000],
      2023: [371, 0, 80, 74, 78, 82, 80, 72, 78, 18_000_000],
      2024: [1237, 0, 81, 74, 78, 83, 81, 73, 79, 25_000_000],
      2025: [1237, 0, 82, 75, 79, 83, 82, 74, 80, 26_000_000],
    },
  },
  {
    player_id: 743413,
    name: '尼科·奥莱利',
    en_name: "Nico O'Reilly",
    birth_year: 2005,
    pos: 'CM',
    height: 188,
    nationality: '英格兰',
    injury_proneness: 4,
    youth_entry_season: 2022,
    potential: 86,
    retire_after: 2040,
    timeline: {
      2022: [281, 1, 61, 70, 58, 64, 65, 59, 66, 500_000],
      2023: [281, 1, 66, 73, 62, 69, 70, 64, 70, 2_000_000],
      2024: [281, 0, 73, 76, 67, 75, 75, 71, 76, 10_000_000],
      2025: [281, 0, 78, 79, 71, 79, 79, 76, 80, 22_000_000],
    },
  },
];

function buildCuratedLegendPlayer(entry: CuratedLegendEntry, season: number, clubs: Record<string, any>, destinySeed: number): any | null {
  if (season < entry.youth_entry_season || season > entry.retire_after) return null;
  const years = Object.keys(entry.timeline).map(Number).sort((a, b) => a - b);
  let pickY = years[0];
  for (const y of years) {
    if (y <= season) pickY = y;
  }
  const t = entry.timeline[pickY];
  if (!t) return null;
  const [rawCid, isYouth, ovr, pac, sho, pas, dri, def, phy, mv] = t;
  const cid = clubs[String(rawCid)] ? rawCid : 0;
  const pObj: any = {
    player_id: entry.player_id,
    name: entry.name,
    en_name: entry.en_name,
    birth_year: entry.birth_year,
    pos: entry.pos,
    height: entry.height,
    nationality: entry.nationality,
    injury_proneness: entry.injury_proneness,
    youth_entry_season: entry.youth_entry_season,
    potential: entry.potential,
    club_id: cid,
    is_youth: isYouth,
    base_ovr: ovr,
    dynamic_delta: 0,
    ovr,
    pac, sho, pas, dri, def, phy,
    d_pac: 0, d_sho: 0, d_pas: 0, d_dri: 0, d_def: 0, d_phy: 0,
    market_value: mv,
    wage: calcWage(mv, ovr),
    contract_until: season + 2 + (entry.player_id % 3),
    fitness: 95,
    morale: 78,
    morale_reason: isYouth ? '渴望证明自己，冲击一线队' : '赛季备战状态良好',
    missed_matches: 0,
    injured_days: 0,
    season_injury_days: 0,
    exp_ceiling_delta: 0,
    transfer_listed: 0,
    training_focus: 'balanced',
    position_train: '',
    position_train_progress: 0,
    season_apps: 0,
    season_starts: 0,
    season_goals: 0,
    season_assists: 0,
    season_rating_sum: 0,
    season_rating_cnt: 0,
    retired: 0,
  };
  pObj.secondary_positions = computeSecondaryPositions(pObj);
  initPlayerDestiny(pObj, season, destinySeed);
  return pObj;
}

function fixLogoUrl(url?: string): string {
  if (!url) return '';
  return String(url).replace(/([^:]\/)\/+/g, '$1');
}

const CURATED_PLAYER_NAME_FIXES: Record<number, string> = {
  // Wrong-person / garbled Wikidata zh mappings
  288230: '奥斯曼·登贝莱',
  462250: '若昂·菲利克斯',
  196948: '安德烈亚斯·克里斯滕森',
  411975: '朱尔·孔德',
  294808: '弗兰克·凯西',
  // Hong Kong Cantonese / overly-long legal names -> standard Mainland Chinese
  93128: '卡利杜·库利巴利',
  251664: '伊万·托尼',
  225693: '法比尼奥',
  566723: '迈克尔·奥利塞',
  890719: '伊桑·恩瓦内里',
  614258: '列维·科尔威尔',
  58205: '安德烈·许尔勒',
  742201: '朱利亚诺·西蒙尼',
  207929: '德勒·阿里',
  351816: '伊斯梅尔·本纳塞尔',
  487465: '佩德罗·内托',
  197838: '杰米·瓦尔迪',
  894914: '安东尼奥·努萨',
  44501: '马塞洛',
  85314: '奥斯卡',
  602105: '安东尼',
  323704: '马尔科姆',
  231289: '奥塔维奥',
  30739: '约翰·奥比·米克尔',
  75471: '雅尼克·博拉西耶',
  396894: '马克西·戈麦斯',
  15693: '哈维·普列托',
  820374: '科比·梅努',
  476352: '雷南·洛迪',
  649317: '约翰·杜兰',
  193116: '约翰·麦金',
};

function cleanPlayerDisplayName(pid: number, rawName: string): string {
  if (CURATED_PLAYER_NAME_FIXES[pid]) return CURATED_PLAYER_NAME_FIXES[pid];
  return toSimplifiedZh(rawName);
}

function ensureSimplifiedNamesIfNeeded(save: any): boolean {
  if (save.simplified_zh_v3) return false;
  for (const c of Object.values(save.clubs || {}) as any[]) {
    if (c && typeof c.name === 'string') c.name = toSimplifiedZh(c.name);
    if (c && typeof c.logo_url === 'string' && c.logo_url) c.logo_url = fixLogoUrl(c.logo_url);
  }
  for (const p of save.players || []) {
    if (p && typeof p.name === 'string') p.name = cleanPlayerDisplayName(Number(p.player_id), p.name);
  }
  save.simplified_zh_v1 = true;
  save.simplified_zh_v2 = true;
  save.simplified_zh_v3 = true;
  return true;
}

function ensureCuratedLegendsIfNeeded(save: any): boolean {
  const season = Number(save.meta?.current_season || 2010);
  const flagKey = `curated_legends_v2_${season}`;
  if (save[flagKey]) return false;
  const existing = new Set<number>((save.players || []).map((p: any) => p.player_id));
  const seed = typeof save.destiny_seed === 'number' ? save.destiny_seed : 123456;
  let added = false;
  for (const entry of CURATED_MISSING_LEGENDS) {
    if (existing.has(entry.player_id)) continue;
    const pObj = buildCuratedLegendPlayer(entry, season, save.clubs || {}, seed);
    if (pObj) {
      save.players.push(pObj);
      existing.add(entry.player_id);
      added = true;
    }
  }
  save[flagKey] = true;
  return added || true;
}

const POS_ZH_ENGINE: Record<string, string> = {
  GK: '门将', CB: '中卫', LB: '左后卫', RB: '右后卫', DM: '后腰', CM: '中前卫', AM: '前腰', LW: '左边锋', RW: '右边锋', ST: '前锋',
};

function ensurePlayerMultiPosIfNeeded(save: any): boolean {
  if (save.multipos_v1) return false;
  for (const p of save.players || []) {
    if (!Array.isArray(p.secondary_positions)) {
      p.secondary_positions = computeSecondaryPositions(p);
    }
    if (typeof p.position_train !== 'string') p.position_train = '';
    if (typeof p.position_train_progress !== 'number') p.position_train_progress = 0;
  }
  save.multipos_v1 = true;
  return true;
}

function ensurePlayerDestiniesIfNeeded(save: any): boolean {
  if (save.destiny_v1 && typeof save.destiny_seed === 'number') return false;
  const seed = typeof save.destiny_seed === 'number' ? save.destiny_seed : Math.floor(Math.random() * 1_000_000_000) + 1;
  save.destiny_seed = seed;
  const season = Number(save.meta?.current_season || 2010);
  for (const p of save.players || []) {
    initPlayerDestiny(p, season, seed);
  }
  save.destiny_v1 = true;
  return true;
}

function effectivePotential(p: any): number {
  const raw = Number(p.potential || p.ovr || 70);
  const div = Number(p.destiny_offset || 0) + Math.round(Number(p.exp_ceiling_delta || 0));
  return Math.max(Number(p.ovr || 50), Math.min(96, raw + div));
}

function buildScoutPotential(save: any, p: any, season: number) {
  const seed = Number(save.destiny_seed || 12345);
  const age = season - Number(p.birth_year || season - 22);
  const curOvr = Number(p.ovr || 50);
  const rawPot = Number(p.potential || curOvr || 70);
  const effPot = effectivePotential(p);
  // Youngsters carry strong scouting fog-of-war; unproven low-OVR teens (e.g. 16yo OVR 55) are NOT omnisciently flagged as 5-star stars!
  const matureWeight = age <= 18 ? 0.25 : age <= 20 ? 0.42 : age <= 22 ? 0.62 : age <= 24 ? 0.80 : 0.95;
  const expReveal = Math.min(0.25, ((p.season_apps || 0) / 30) * 0.25);
  const wEff = Math.min(1, matureWeight + expReveal);
  let baseEst = rawPot * (1 - wEff) + effPot * wEff;
  if (age <= 19 && curOvr <= 68) {
    // Unproven teenager fog: scouts anchor heavily on observable current ability + youth projection
    const observableProj = Math.min(86, curOvr + 15 + (age <= 17 ? 3 : 0));
    baseEst = observableProj * 0.62 + baseEst * 0.38;
  } else if (age <= 21 && curOvr <= 72) {
    const observableProj = Math.min(87, curOvr + 12);
    baseEst = observableProj * 0.38 + baseEst * 0.62;
  }

  const noiseAmp = age <= 19 ? 9.0 : age <= 21 ? 6.0 : age <= 23 ? 3.5 : age <= 25 ? 2.0 : 1.0;
  const u = seededUnit(seed, p.player_id, 73) + seededUnit(seed, p.player_id, 97) - 1; // triangular [-1, 1]
  const est = Math.max(curOvr, Math.min(95, Math.round(baseEst + u * noiseAmp)));

  let stars = 3;
  let starsText = '★★★☆☆';
  let label = '联赛主力';
  let tier: 'elite' | 'high' | 'good' | 'avg' | 'low' = 'good';
  if (est >= 87) {
    stars = 5; starsText = '★★★★★'; label = age >= 27 ? '世界级球星' : '顶级天赋'; tier = 'elite';
  } else if (est >= 82) {
    stars = 4; starsText = '★★★★☆'; label = age >= 27 ? '豪门主力' : '豪门潜力'; tier = 'high';
  } else if (est >= 76) {
    stars = 3; starsText = '★★★☆☆'; label = '联赛主力'; tier = 'good';
  } else if (est >= 70) {
    stars = 2; starsText = '★★☆☆☆'; label = '轮换水准'; tier = 'avg';
  } else {
    stars = 1; starsText = '★☆☆☆☆'; label = '上限有限'; tier = 'low';
  }

  const uncertainty = age <= 19 ? '新星波动大' : age <= 22 ? '成长待验证' : age <= 25 ? '趋于定型' : '已近巅峰';
  return { stars, stars_text: starsText, label, tier, est, uncertainty };
}

/**
 * Symmetric potential evaluation used by BOTH AI clubs and the transfer market:
 * - Pro Mode: strictly uses fog-of-war scout estimate (`buildScoutPotential().est`), never omniscient hidden potential!
 * - Beginner Mode: uses player's true potential directly.
 */
function getTransferEvalPotential(save: any, p: any, season: number): number {
  if (!isBeginnerSave(save)) {
    return buildScoutPotential(save, p, season).est;
  }
  return Number(p.potential || p.ovr || 70);
}

/** Smooth realistic wonderkid potential price premium (1.0x .. 1.32x) shared across buyers & sellers. */
function calcPotentialPremium(save: any, p: any, season: number): number {
  const age = season - Number(p.birth_year || season - 22);
  if (age > 22) return 1.0;
  const evalPot = getTransferEvalPotential(save, p, season);
  if (age <= 21 && evalPot >= 86) return 1.32;
  if (age <= 21 && evalPot >= 83) return 1.22;
  if (age <= 19 && evalPot >= 80) return 1.16;
  if (age <= 22 && evalPot >= 80 && ((p.season_apps || 0) >= 8 || Number(p.ovr || 0) >= 74)) return 1.12;
  return 1.0;
}

// Famous talent-factory / stepping-stone clubs known for scouting & developing high-potential U22 gems
const TALENT_FACTORY_CLUB_IDS = new Set([
  '16', '23826', '1237', '162', '294', '720', '336', '610', '383', '1082', '800', '24', '371', '681', '1050',
]);

function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  const da = Date.UTC(ay || 2010, (am || 7) - 1, ad || 1);
  const db = Date.UTC(by || 2010, (bm || 7) - 1, bd || 1);
  return Math.max(0, Math.round((db - da) / 86_400_000));
}

export function getTransferWindowStatus(curDate: string) {
  const safe = String(curDate || '2010-07-01');
  const [y, m] = safe.split('-').map(Number);
  if (m === 7 || m === 8) {
    const closeDate = `${y}-08-31`;
    const rem = daysBetween(safe, closeDate) + 1;
    return {
      is_open: true,
      window_key: 'summer' as const,
      window_name: '夏窗',
      range_text: '7月1日 – 8月31日',
      close_date: closeDate,
      days_remaining: rem,
      next_window_name: '冬窗',
      next_open_date: `${y + 1}-01-01`,
      days_until_open: 0,
      closed_reason: '',
    };
  }
  if (m === 1) {
    const closeDate = `${y}-01-31`;
    const rem = daysBetween(safe, closeDate) + 1;
    return {
      is_open: true,
      window_key: 'winter' as const,
      window_name: '冬窗',
      range_text: '1月1日 – 1月31日',
      close_date: closeDate,
      days_remaining: rem,
      next_window_name: '夏窗',
      next_open_date: `${y}-07-01`,
      days_until_open: 0,
      closed_reason: '',
    };
  }
  const nextIsWinter = m >= 9;
  const nextWindowName = nextIsWinter ? '冬窗' : '夏窗';
  const nextOpenDate = nextIsWinter ? `${y + 1}-01-01` : `${y}-07-01`;
  const daysUntil = daysBetween(safe, nextOpenDate);
  return {
    is_open: false,
    window_key: 'closed' as const,
    window_name: '休窗期',
    range_text: '仅夏窗(7-8月)与冬窗(1月)开放转会',
    close_date: '',
    days_remaining: 0,
    next_window_name: nextWindowName,
    next_open_date: nextOpenDate,
    days_until_open: daysUntil,
    closed_reason: `当前为休窗期（仅夏窗 7–8 月、冬窗 1 月开放俱乐部间转会与租借），下次开窗：${nextOpenDate}（${nextWindowName}，还剩 ${daysUntil} 天）。`,
  };
}

function calcClubWeeklyWages(save: any, cid: number): number {
  const mySquad = save.players.filter((p: any) => p.club_id === cid && !p.retired);
  const myLoansOut = save.players.filter((p: any) => !p.retired && p.loan_parent_club_id === cid && p.club_id !== cid);
  const squadWages = mySquad.reduce((s: number, p: any) => s + Math.round((p.wage || 0) * (p.loan_parent_club_id ? (p.loan_wage_share ?? 1) : 1)), 0);
  const outResidual = myLoansOut.reduce((s: number, p: any) => s + Math.round((p.wage || 0) * Math.max(0, 1 - (p.loan_wage_share ?? 1))), 0);
  return squadWages + outResidual;
}

function checkWageBudgetCap(save: any, cid: number, addedWeeklyWage: number, newPlayerWage: number): string | null {
  const myClub = save.clubs[String(cid)];
  if (!myClub) return null;
  const budget = Math.max(80_000, Number(myClub.wage_budget_weekly || 150_000));
  const singleCap = Math.max(350_000, Math.round(budget * 0.38));
  if (newPlayerWage > singleCap) {
    return `董事会薪资结构限制：单名球员周薪报价 ${fmtEurLocal(newPlayerWage)} 超过本队顶薪红线（${fmtEurLocal(singleCap)}/周），请降低周薪报价。`;
  }
  const curWages = calcClubWeeklyWages(save, cid);
  // Strict fixed board redline (110% of wage_budget_weekly): NEVER shifts upward when already over budget!
  const totalCap = Math.round(budget * 1.10);
  if (addedWeeklyWage > 0 && curWages + addedWeeklyWage > totalCap) {
    const overBy = curWages + addedWeeklyWage - totalCap;
    return `周薪预算不足！当前全队周薪 ${fmtEurLocal(curWages)}，签约后将达 ${fmtEurLocal(curWages + addedWeeklyWage)}/周，超出董事会红线 ${fmtEurLocal(overBy)}（红线 ${fmtEurLocal(totalCap)}/周，基准预算 ${fmtEurLocal(budget)}/周）。请先出售或外租球员释放周薪空间！`;
  }
  return null;
}

function aiAutoManageRoles(save: any, curDate: string) {
  if (!isBeginnerSave(save) || save.meta.is_unemployed === '1') return;
  const curMonth = String(curDate || '').slice(0, 7);
  if (!curMonth || save.meta.last_ai_role_month === curMonth) return;
  save.meta.last_ai_role_month = curMonth;

  const cid = Number(save.meta.player_club_id);
  const season = Number(save.meta.current_season);
  assignDefaultSquadRoles(save, cid);

  // 1. Auto-promote breakout academy wonderkids (OVR >= 72 or club top-16) into First Team
  const allActive = save.players
    .filter((p: any) => p.club_id === cid && !p.retired)
    .sort((a: any, b: any) => b.ovr - a.ovr || b.potential - a.potential);
  const top16Ids = new Set(allActive.slice(0, 16).map((p: any) => p.player_id));
  const promotedNotes: string[] = [];
  for (const p of allActive) {
    if (p.is_youth && (p.ovr >= 72 || top16Ids.has(p.player_id))) {
      p.is_youth = 0;
      p.squad_role = 'prospect';
      p.last_role_change_month = curMonth;
      p.morale = Math.min(98, (p.morale ?? 78) + 6);
      p.morale_reason = '凭借出色天赋获 AI 助教提拔升入一线队，斗志昂扬';
      promotedNotes.push(`${p.name}（${p.pos}，${season - p.birth_year}岁，能力 ${p.ovr}）`);
    }
  }

  // 2. Rebalance First-Team squad roles based on latest squad competition & playing time
  const first = save.players
    .filter((p: any) => p.club_id === cid && !p.retired && !p.is_youth)
    .sort((a: any, b: any) => b.ovr - a.ovr || (b.season_starts || 0) - (a.season_starts || 0));

  const roleChanges: string[] = [];
  first.forEach((p: any, idx: number) => {
    // Respect 1-month grace period for newly signed, renewed, or already-adjusted players
    if (p.last_role_change_month === curMonth) return;
    const oldRole: RolePromise = (p.squad_role as RolePromise) || 'rotation';
    const age = season - p.birth_year;
    const missed = p.missed_matches || 0;
    const starts = p.season_starts || 0;

    let nextRole: RolePromise = oldRole;
    if (oldRole === 'key') {
      // Displaced key star who fell out of top tier or missed consecutive matches -> step down to starter
      if ((idx >= 6 && missed >= 3) || (idx >= 10 && missed >= 2) || idx >= 12) nextRole = 'starter';
    } else if (oldRole === 'starter') {
      if (idx < 4 && p.ovr >= 82 && (starts >= 5 || idx < 2)) nextRole = 'key';
      else if ((idx >= 11 && missed >= 3) || idx >= 15) nextRole = 'rotation';
    } else if (oldRole === 'rotation') {
      if (idx < 11 && (starts >= 4 || idx < 8)) nextRole = 'starter';
      else if (age <= 20 && idx >= 18 && missed >= 3) nextRole = 'prospect';
    } else if (oldRole === 'prospect') {
      if (idx < 11 && (starts >= 4 || p.ovr >= 78)) nextRole = 'starter';
      else if (idx < 16 && (starts >= 2 || age >= 22)) nextRole = 'rotation';
    }

    if (nextRole !== oldRole) {
      const { delta, reason } = calcRoleChangeMoraleDelta(p, oldRole, nextRole, season);
      p.squad_role = nextRole;
      p.last_role_change_month = curMonth;
      p.morale = Math.max(20, Math.min(99, Math.round((p.morale ?? 75) + delta)));
      p.morale_reason = `AI 助教微调定位：${reason}`;
      if (ROLE_RANK[nextRole] < ROLE_RANK[oldRole]) p.missed_matches = 0;
      roleChanges.push(`${p.name}（${ROLE_LABELS[oldRole]} → ${ROLE_LABELS[nextRole]}，心态 ${delta >= 0 ? '+' : ''}${delta}）`);
    }
  });

  if (promotedNotes.length || roleChanges.length) {
    const parts: string[] = [];
    if (promotedNotes.length) parts.push(`青训提拔一线队：${promotedNotes.join('、')}`);
    if (roleChanges.length) parts.push(`队内定位动态调整：${roleChanges.slice(0, 8).join('、')}${roleChanges.length > 8 ? ` 等 ${roleChanges.length} 人` : ''}`);
    addInbox(
      save, curDate, 'squad',
      `AI 助教月度定位评估（${promotedNotes.length + roleChanges.length} 项调整）`,
      `新手版 AI 助理教练已根据最新队内竞争与出场表现自动完成月度阵容定位优化：\n${parts.join('\n')}`
    );
  }
}

function assignDefaultSquadRoles(save: any, clubId: number) {
  const season = Number(save.meta.current_season);
  const first = save.players
    .filter((p: any) => p.club_id === clubId && !p.retired && !p.is_youth)
    .sort((a: any, b: any) => b.ovr - a.ovr);
  first.forEach((p: any, idx: number) => {
    if (p.squad_role && ROLE_LABELS[p.squad_role as RolePromise]) return;
    const age = season - p.birth_year;
    if (idx < 4) p.squad_role = 'key';
    else if (idx < 11) p.squad_role = 'starter';
    else if (age <= 21 && idx >= 14) p.squad_role = 'prospect';
    else p.squad_role = 'rotation';
  });
  for (const p of save.players) {
    if (p.club_id === clubId && !p.retired && p.is_youth && !p.squad_role) {
      p.squad_role = 'prospect';
    }
  }
}

function calcRoleChangeMoraleDelta(p: any, oldRole: RolePromise, newRole: RolePromise, season: number): { delta: number; reason: string } {
  const diff = ROLE_RANK[newRole] - ROLE_RANK[oldRole];
  if (diff === 0) return { delta: 0, reason: '' };
  const age = season - p.birth_year;
  if (diff > 0) {
    const gain = Math.min(10, diff * 5 + (newRole === 'key' ? 2 : 0));
    return { delta: gain, reason: `主帅提升队内定位为「${ROLE_LABELS[newRole]}」，深受鼓舞` };
  }
  let drop = Math.abs(diff) * 6;
  if (p.ovr >= 82 && oldRole === 'key') drop += 3;
  if (age >= 32 && newRole === 'rotation') drop = Math.max(3, drop - 3);
  if (age <= 21 && newRole === 'prospect') drop = Math.max(2, drop - 4);
  drop = Math.min(18, drop);
  return {
    delta: -drop,
    reason:
      drop >= 10
        ? `队内定位被大幅下调为「${ROLE_LABELS[newRole]}」，感到强烈不满`
        : `队内定位被调整为「${ROLE_LABELS[newRole]}」，略感失落`,
  };
}

function evaluateIncomingConsent(
  save: any,
  p: any,
  myClub: any,
  offeredWage: number,
  rolePromise: RolePromise = 'starter',
  isLoan = false,
  contractYears = 4
) {
  const season = Number(save.meta.current_season);
  const age = season - p.birth_year;
  const yrs = Math.max(1, Math.min(5, Math.round(contractYears || 4)));
  const seller = p.club_id > 0 ? save.clubs[String(p.club_id)] : null;
  const sellerRep = seller ? (seller.reputation || 68) : 55;
  const myRep = myClub.reputation || 75;
  const sellerLg = seller?.league_code || 'FREE';
  const myLg = myClub.league_code || 'GB1';
  const isMyTier2 = Object.values(SECOND_TIER_MAP).includes(myLg);

  // Realistic expected weekly wage
  let wageMult = 1.12;
  if (sellerLg === 'SA1' && season >= 2023) wageMult = 1.35; // High wage anchor in Saudi
  else if (myRep < sellerRep - 4) wageMult = 1.28; // Needs extra money to step down
  else if (p.club_id === 0) wageMult = 0.95;
  const expectedWage = Math.max(2000, Math.round((p.wage * wageMult) / 500) * 500);

  let score = 62;
  const reasons: string[] = [];

  // 1. Club prestige & European football
  const repGap = myRep - Math.max(sellerRep, p.ovr - 3);
  score += Math.max(-34, Math.min(24, repGap * 2.4));
  if (repGap <= -7) reasons.push(`认为 ${myClub.name} 声望(${myRep})偏低`);
  else if (repGap >= 5) reasons.push(`向往加盟更高平台 ${myClub.name}`);

  if (myClub.euro_comp === 'UCL') {
    score += 11;
    reasons.push('欧冠舞台极具吸引力');
  } else if (myClub.euro_comp === 'UEL') {
    score += 5;
  } else if (p.ovr >= 85 && seller?.euro_comp === 'UCL') {
    score -= 10;
    reasons.push('希望继续征战欧冠');
  }
  if (isMyTier2 && p.ovr >= 78) {
    score -= 18;
    reasons.push('不愿前往次级联赛效力');
  }

  // 2. Wage offer competitiveness & Contract length (only for permanent signings)
  if (!isLoan) {
    const ratio = offeredWage / Math.max(1000, expectedWage);
    if (ratio >= 1.25) {
      score += 18;
      reasons.push('丰厚薪水打动了球员');
    } else if (ratio >= 1.05) {
      score += 8;
    } else if (ratio >= 0.92) {
      score -= 4;
    } else if (ratio >= 0.8) {
      score -= 18;
      reasons.push(`期望周薪至少约 ${fmtEurLocal(expectedWage)}`);
    } else {
      score -= 36;
      reasons.push(`周薪报价远低于心理预期（约 ${fmtEurLocal(expectedWage)}）`);
    }

    // Age-aware contract length psychology (1-5 years)
    if (age <= 28) {
      if (yrs === 1) {
        score -= 12;
        reasons.push('当打之年希望至少签下 3 年以上长期合同');
      } else if (yrs === 2) {
        score -= 4;
      } else if (yrs >= 4) {
        score += 4;
      }
    } else if (age <= 33) {
      if (yrs === 1) {
        score -= 5;
        reasons.push('更希望获得 2 年以上的稳定合同');
      } else if (yrs <= 3) {
        score += 2;
      } else {
        score += 7;
        reasons.push('长约保障对这个年龄段极具吸引力');
      }
    } else {
      if (yrs <= 2) {
        score += 3;
      } else {
        score += 8;
        reasons.push('老将对多年保障合同非常满意');
      }
    }
  }

  // 3. Squad role promise vs player stature
  const roleRank: Record<RolePromise, number> = { key: 4, starter: 3, rotation: 2, prospect: 1 };
  const minRole: RolePromise = p.ovr >= 84 ? 'key' : p.ovr >= 77 ? 'starter' : age <= 20 ? 'prospect' : 'rotation';
  const roleDiff = roleRank[rolePromise] - roleRank[minRole];
  if (roleDiff < 0) {
    score += roleDiff * 16;
    reasons.push(`要求至少获得「${ROLE_LABELS[minRole]}」定位承诺`);
  } else if (roleDiff > 0) {
    score += 7;
    reasons.push(`对「${ROLE_LABELS[rolePromise]}」承诺很满意`);
  }

  // 4. Current happiness / free agent / loan youth hunger
  if (p.club_id === 0) score += 16;
  else if ((p.morale ?? 75) < 58) score += 12;
  if (isLoan && age <= 22 && BIG5_CODES.includes(myLg)) {
    score += 14;
    reasons.push('年轻球员渴望五大联赛锻炼机会');
  } else if (isLoan && p.ovr >= 84 && myRep < sellerRep) {
    score -= 18;
    reasons.push('大牌球星不愿被外租至声望更低的球队');
  }

  const clamped = Math.max(5, Math.min(99, Math.round(score)));
  const accepted = clamped >= 56;
  const label = clamped >= 80 ? '非常愿意' : clamped >= 56 ? '基本认同' : clamped >= 40 ? '有些犹豫' : '拒绝加盟';
  const primaryReason = reasons[0] || (accepted ? '对俱乐部规划与个人条款表示认可' : '综合考量后暂不考虑加盟');
  return {
    accepted,
    score: clamped,
    label,
    reason: primaryReason,
    expected_wage: expectedWage,
    min_role: minRole,
    contract_years: yrs,
    contract_until: season + yrs,
  };
}

function evaluateRenewalConsent(
  save: any,
  p: any,
  myClub: any,
  offeredWage: number,
  contractYears = 4,
  rolePromise: RolePromise = 'starter'
) {
  const season = Number(save.meta.current_season);
  const age = season - p.birth_year;
  const yrs = Math.max(1, Math.min(5, Math.round(contractYears || 4)));
  const newUntil = season + yrs;
  const curUntil = Number(p.contract_until || season + 1);

  const marketWage = calcWage(p.market_value || 1_000_000, p.ovr || 70);
  let baseExpected = Math.max(p.wage * 1.08, marketWage * 0.95);
  if (p.ovr >= 86 && age <= 29) baseExpected = Math.max(p.wage * 1.15, marketWage * 1.05);
  else if (age >= 33) baseExpected = Math.max(2000, Math.min(p.wage * 0.95, marketWage * 0.95));
  else if (age <= 21 && p.ovr >= 74) baseExpected = Math.max(p.wage * 1.25, marketWage * 0.9);
  const expectedWage = Math.max(2000, Math.round(baseExpected / 500) * 500);

  const roleRank: Record<RolePromise, number> = { key: 4, starter: 3, rotation: 2, prospect: 1 };
  const minRole: RolePromise = p.ovr >= 84 ? 'key' : p.ovr >= 77 ? 'starter' : age <= 20 ? 'prospect' : 'rotation';

  if (newUntil < curUntil) {
    return {
      accepted: false,
      score: 15,
      label: '拒绝续约',
      reason: `新合同到期年份（${newUntil}年）不能早于现有合同（${curUntil}年）`,
      expected_wage: expectedWage,
      min_role: minRole,
      contract_years: yrs,
      contract_until: newUntil,
    };
  }
  if (newUntil === curUntil && offeredWage <= p.wage) {
    return {
      accepted: false,
      score: 28,
      label: '拒绝续约',
      reason: `新合同未延长年限且未涨薪（现有合同已至 ${curUntil} 年）`,
      expected_wage: expectedWage,
      min_role: minRole,
      contract_years: yrs,
      contract_until: newUntil,
    };
  }

  let score = 62;
  const reasons: string[] = [];

  // 1. Current morale & happiness at club
  const morale = p.morale ?? 75;
  score += Math.max(-24, Math.min(18, Math.round((morale - 65) * 0.65)));
  if (morale < 50) reasons.push('目前在队内心态低迷，对留队有所犹豫');
  else if (morale >= 82) reasons.push('在球队过得很开心，乐意长留');

  // 2. Club stature & European stage
  const myRep = myClub?.reputation || 75;
  if (myClub?.euro_comp === 'UCL') score += 6;
  if (p.ovr >= 85 && myRep < p.ovr - 4) {
    score -= 10;
    reasons.push('实力出众，渴望更高平台或更丰厚薪水补偿');
  }

  // 3. Wage competitiveness
  const ratio = offeredWage / Math.max(1000, expectedWage);
  if (ratio >= 1.2) {
    score += 18;
    reasons.push('大幅涨薪展现了俱乐部满满诚意');
  } else if (ratio >= 1.02) {
    score += 9;
  } else if (ratio >= 0.92) {
    score -= 3;
  } else if (ratio >= 0.8) {
    score -= 18;
    reasons.push(`期望续约周薪至少约 ${fmtEurLocal(expectedWage)}`);
  } else {
    score -= 36;
    reasons.push(`续约周薪报价过低（心理预期约 ${fmtEurLocal(expectedWage)}）`);
  }

  // 4. Contract length preference by age
  if (age <= 28) {
    if (yrs === 1) {
      score -= 14;
      reasons.push('处于黄金年龄，希望续签 3 年以上长期合同');
    } else if (yrs === 2) {
      score -= 5;
    } else if (yrs >= 4) {
      score += 5;
    }
  } else if (age <= 33) {
    if (yrs === 1) {
      score -= 6;
      reasons.push('希望获得 2 年以上的稳定续约年限');
    } else if (yrs <= 3) {
      score += 3;
    } else {
      score += 8;
      reasons.push('长约保障非常打动球员');
    }
  } else {
    if (yrs <= 2) {
      score += 4;
    } else {
      score += 9;
      reasons.push('老将非常看重多年合同保障');
    }
  }

  // 5. Role promise vs player stature
  const roleDiff = roleRank[rolePromise] - roleRank[minRole];
  if (roleDiff < 0) {
    score += roleDiff * 15;
    reasons.push(`续约要求至少获得「${ROLE_LABELS[minRole]}」定位`);
  } else if (roleDiff > 0) {
    score += 6;
  }

  const clamped = Math.max(5, Math.min(99, Math.round(score)));
  const accepted = clamped >= 56;
  const label = clamped >= 80 ? '欣然同意' : clamped >= 56 ? '基本认同' : clamped >= 40 ? '有些犹豫' : '拒绝续约';
  const primaryReason = reasons[0] || (accepted ? '对续约年限、薪水与定位表示满意' : '暂不接受这份续约报价');
  return {
    accepted,
    score: clamped,
    label,
    reason: primaryReason,
    expected_wage: expectedWage,
    min_role: minRole,
    contract_years: yrs,
    contract_until: newUntil,
  };
}

function evaluateOutgoingConsent(save: any, p: any, myClub: any, buyer: any, offeredWage: number, fee = 0) {
  const season = Number(save.meta.current_season);
  const age = season - p.birth_year;
  const myRep = myClub.reputation || 75;
  const buyerRep = buyer.reputation || 70;
  const buyerLg = buyer.league_code || 'OTHER';
  const wageRatio = offeredWage / Math.max(1500, p.wage);
  const mv = Math.max(200_000, p.market_value || 1_000_000);
  const feeRatio = fee > 0 ? fee / mv : 1.0;
  const evalPot = getTransferEvalPotential(save, p, season);
  const isGenerational = (p.ovr >= 88 && age <= 27) || (age <= 23 && evalPot >= 88);
  const role: RolePromise = (p.squad_role as RolePromise) || 'rotation';

  let score = 56;
  let stance = '对转会持开放态度';

  // Destination league & era psychology (continuous by age, tier, fee premium & salary!)
  if (buyerLg === 'SA1' && season >= 2023) {
    if (age >= 29) {
      score = 78;
      stance = '沙特开出天价免税大合同，老将非常愿意前往淘金';
    } else if (isGenerational) {
      score = 16;
      stance = '正处冲击金球与欧冠的黄金期，不愿离开欧洲顶级豪门';
    } else if (age <= 23) {
      // Young European players (e.g. Jhon Durán / Gabri Veiga): resist normal bids, tempted only by massive overpay + non-key role
      score = 26;
      stance = feeRatio >= 1.35 && wageRatio >= 2.8
        ? '虽然年纪尚轻，但沙特砸出的超高转会费与年薪令人难以拒绝'
        : '年纪尚轻，更倾向继续留在欧洲主流联赛磨练';
    } else {
      // Prime non-Ballon-d'Or stars (24-28, e.g. Darwin Núñez, Ruben Neves, Milinkovic-Savic)
      score = 54;
      stance = feeRatio >= 1.25 || wageRatio >= 2.5
        ? '沙特开出远超身价的诚意报价与高额年薪，球员认真考虑接受'
        : '在欧洲竞技抱负与沙特高薪之间权衡';
    }
  } else if (buyerLg === 'CSL' && season >= 2014 && season <= 2019) {
    if (age >= 28) {
      score = 74;
      stance = '中超金元时代高薪诚意十足，老将愿意加盟';
    } else if (isGenerational) {
      score = 16;
      stance = '正值欧洲巅峰争冠期，不愿离开顶级联赛';
    } else if (age <= 23) {
      score = 24;
      stance = feeRatio >= 1.35 && wageRatio >= 2.6
        ? '报价与薪资远超市场预期，开始动心考虑中超'
        : '年纪尚轻，希望继续在欧洲顶级赛场成长';
    } else {
      const saBonus = ['巴西', '阿根廷', '哥伦比亚'].includes(p.nationality) ? 10 : 0;
      score = 50 + saBonus;
      stance = '中超金元报价溢价明显，结合高薪很有吸引力';
    }
  } else if (buyerLg === 'MLS1') {
    if (age >= 30) {
      score = 84;
      stance = '向往美职联生活与核心地位，非常愿意加盟';
    } else if (age <= 24 && p.ovr >= 78) {
      score = 26;
      stance = '正值当打之年，不愿过早离开欧洲';
    } else {
      score = 58;
      stance = '对美职联邀约持开放态度';
    }
  } else if (buyerLg === 'BRA1' || buyerLg === 'ARG1') {
    const isHome = (buyerLg === 'BRA1' && p.nationality === '巴西') || (buyerLg === 'ARG1' && p.nationality === '阿根廷');
    if (isHome && age >= 29) {
      score = 86;
      stance = '渴望落叶归根回到祖国豪门效力';
    } else if (isHome) {
      score = 68;
      stance = '愿意回到南美寻找主力位置';
    } else {
      score = 32;
      stance = '不太适应前往南美联赛踢球';
    }
  } else if (BIG5_CODES.includes(buyerLg)) {
    const gap = buyerRep - myRep;
    if (gap >= 3 || (buyerRep >= 90 && gap >= -3)) {
      score = 78;
      stance = '渴望加盟欧洲顶级豪门开启新挑战';
    } else if (gap >= -5 && (buyer.euro_comp === 'UCL' || buyerRep >= 84)) {
      score = 64;
      stance = '认同对方竞技水平与薪资待遇';
    } else if (gap >= -8) {
      score = 50;
      stance = '对方具备欧战竞争力，但仍在权衡是否离开现东家';
    } else {
      score = 36;
      stance = '认为对方平台低于现东家，不太情愿离开';
    }
  } else if (['PO1', 'NL1', 'TR1', 'SC1', 'BE1', 'RU1'].includes(buyerLg)) {
    if (buyerRep >= myRep - 5 || age >= 29 || p.ovr <= 77) {
      score = 70;
      stance = '对方能提供稳定出场与欧战机会，愿意考虑';
    } else {
      score = 40;
      stance = '更希望留在五大联赛效力';
    }
  } else {
    score = p.ovr <= 75 ? 68 : 32;
    stance = p.ovr <= 75 ? '愿意离队争取更多比赛时间' : '不愿加盟级别较低的俱乐部';
  }

  // Continuous price-to-value premium & salary temptation modifiers!
  if (feeRatio >= 1.45) score += 13;
  else if (feeRatio >= 1.25) score += 7;
  else if (feeRatio < 0.85) score -= 8;

  if (wageRatio >= 3.0) score += 20;
  else if (wageRatio >= 2.0) score += 13;
  else if (wageRatio >= 1.25) score += 7;
  else if (wageRatio < 0.9) score -= 12;

  // Squad role & happiness modifiers (e.g. rotation/benched prime striker like Núñez is much more open to Saudi!)
  if (role === 'key' && !p.transfer_listed && (p.missed_matches || 0) === 0 && (p.morale ?? 75) >= 76 && buyerRep < myRep) {
    score -= 12;
  } else if ((role === 'rotation' || role === 'prospect') && age >= 21) {
    score += 10;
  }

  if (p.transfer_listed) {
    score += 24;
    if (score >= 65) stance = '已被球队挂牌，愿意接受转会寻找新起点';
  }
  if ((p.missed_matches || 0) >= 2) {
    score += 16;
    if (score >= 68) stance = '在队内缺少稳定首发机会，愿意离队寻求核心地位';
  }
  if ((p.morale ?? 75) < 55) score += 12;
  else if ((p.morale ?? 75) >= 86 && !p.transfer_listed && (p.missed_matches || 0) === 0 && buyerRep < myRep && wageRatio < 2.2) {
    score -= 14;
    if (score < 55) stance = '在球队过得很开心且是绝对主力，不愿离队';
  }

  // Bitter historic rivalry loyalty check (El Clásico, Manchester/NW Derby, Milan/Italy Derby, North London, Klassiker)
  const RIVAL_PAIRS = new Set([
    '418:131', '131:418', '418:13', '13:418', // Real Madrid <-> Barca / Atletico
    '985:31', '31:985', '985:281', '281:985', // Man Utd <-> Liverpool / Man City
    '11:148', '148:11', // Arsenal <-> Tottenham
    '46:5', '5:46', '46:506', '506:46', // Inter <-> AC Milan / Juventus
    '27:16', '16:27', // Bayern <-> Dortmund
    '16:33', '33:16', // Dortmund <-> Schalke 04 (Ruhr Derby)
  ]);
  if (RIVAL_PAIRS.has(`${myClub.club_id}:${buyer.club_id}`) && !p.transfer_listed) {
    score -= 38;
    stance = `出于对 ${myClub.name} 球迷的忠诚，极度抗拒直接转投死敌 ${buyer.name}`;
  }

  const pct = Math.max(8, Math.min(98, Math.round(score)));
  const label = pct >= 80 ? '非常愿意' : pct >= 58 ? '基本同意' : pct >= 40 ? '有些犹豫' : '大概率拒绝';
  return { willingness_pct: pct, willingness_label: label, player_stance: stance };
}
const CUP_NAMES: Record<string, string> = {
  GB1: '英格兰足总杯',
  GB2: '英格兰足总杯',
  GB3: '英格兰足总杯',
  GB4: '英格兰足总杯',
  ES1: '西班牙国王杯',
  ES2: '西班牙国王杯',
  ES3: '西班牙国王杯',
  ES4: '西班牙国王杯',
  IT1: '意大利杯',
  IT2: '意大利杯',
  IT3: '意大利杯',
  IT4: '意大利杯',
  L1: '德国杯',
  L2: '德国杯',
  L3: '德国杯',
  L4: '德国杯',
  FR1: '法国杯',
  FR2: '法国杯',
  FR3: '法国杯',
  FR4: '法国杯',
};

function getMainCupDates(lg: string, season: number): Record<number, string> {
  const pref = lg.slice(0, 2);
  if (pref === 'GB') return { 1: `${season + 1}-01-25`, 2: `${season + 1}-03-08`, 3: `${season + 1}-04-19`, 4: `${season + 1}-05-17` };
  if (pref === 'ES') return { 1: `${season + 1}-01-15`, 2: `${season + 1}-02-05`, 3: `${season + 1}-02-26`, 4: `${season + 1}-04-26` };
  if (pref === 'IT') return { 1: `${season + 1}-01-15`, 2: `${season + 1}-02-05`, 3: `${season + 1}-04-02`, 4: `${season + 1}-05-14` };
  if (lg.startsWith('L')) return { 1: `${season}-12-04`, 2: `${season + 1}-02-05`, 3: `${season + 1}-04-02`, 4: `${season + 1}-05-24` };
  if (pref === 'FR') return { 1: `${season + 1}-02-05`, 2: `${season + 1}-03-05`, 3: `${season + 1}-04-02`, 4: `${season + 1}-05-24` };
  return { 1: `${season + 1}-01-18`, 2: `${season + 1}-03-01`, 3: `${season + 1}-04-05`, 4: `${season + 1}-05-24` };
}

function getSecondaryCupConfig(lg: string, season: number): { name: string; teams: number; dates: Record<number, string> } | null {
  if (lg === 'GB1' || lg === 'GB2' || lg === 'GB3') {
    return { name: '英格兰联赛杯', teams: 16, dates: { 1: `${season}-09-24`, 2: `${season}-12-18`, 3: `${season + 1}-01-14`, 4: `${season + 1}-02-26` } };
  }
  if (lg === 'FR1' || lg === 'FR2' || lg === 'FR3') {
    // Real football history: Coupe de la Ligue was abolished after 2019/20! Replaced by Trophée des Champions (Super Cup) from 2020/21 onward.
    if (season <= 2019) {
      return { name: '法国联赛杯', teams: 16, dates: { 1: `${season}-10-29`, 2: `${season}-12-18`, 3: `${season + 1}-01-22`, 4: `${season + 1}-03-30` } };
    }
    return { name: '法国超级杯', teams: 2, dates: { 4: `${season}-08-03` } };
  }
  if (lg === 'ES1' || lg === 'ES2') {
    // Supercopa de España: 2-team format through 2018/19, 4-team winter format from 2019/20!
    if (season <= 2018) return { name: '西班牙超级杯', teams: 2, dates: { 4: `${season}-08-14` } };
    return { name: '西班牙超级杯', teams: 4, dates: { 3: `${season + 1}-01-08`, 4: `${season + 1}-01-12` } };
  }
  if (lg === 'IT1' || lg === 'IT2') {
    // Supercoppa Italiana: 2-team format through 2022/23, 4-team format from 2023/24!
    if (season <= 2022) return { name: '意大利超级杯', teams: 2, dates: { 4: `${season}-08-14` } };
    return { name: '意大利超级杯', teams: 4, dates: { 3: `${season + 1}-01-03`, 4: `${season + 1}-01-06` } };
  }
  if (lg === 'L1' || lg === 'L2') {
    return { name: '德国超级杯', teams: 2, dates: { 4: `${season}-08-12` } };
  }
  return null;
}

function buildMainCupPool(clubs: Record<string, any>, myClubId: number, myLg: string): number[] {
  const pyr = getPyramidForLeague(myLg);
  const t1 = pyr ? pyr.cfg.tiers[0] : myLg;
  const t2 = pyr ? pyr.cfg.tiers[1] : '';
  const t3 = pyr ? pyr.cfg.tiers[2] : '';
  const t1Clubs = (Object.values(clubs) as any[]).filter((c) => c.league_code === t1).sort((a, b) => b.reputation - a.reputation);
  const t2Clubs = t2 ? (Object.values(clubs) as any[]).filter((c) => c.league_code === t2).sort((a, b) => b.reputation - a.reputation) : [];
  const t3Clubs = t3 ? (Object.values(clubs) as any[]).filter((c) => c.league_code === t3).sort((a, b) => b.reputation - a.reputation) : [];
  // Realistic domestic cup mix: ~11 top-flight clubs + ~4 Tier-2 clubs + ~1 Tier-3 giant-killer (always includes player's club!)
  const pool: number[] = [];
  const add = (id: number) => { if (id > 0 && !pool.includes(id) && pool.length < 16) pool.push(id); };
  if (myClubId > 0) add(myClubId);
  shuffle(t1Clubs.slice(0, 14)).slice(0, 11).forEach((c) => add(c.club_id));
  shuffle(t2Clubs.slice(0, 12)).slice(0, 4).forEach((c) => add(c.club_id));
  shuffle(t3Clubs.slice(0, 8)).slice(0, 1).forEach((c) => add(c.club_id));
  for (const c of [...t1Clubs, ...t2Clubs, ...t3Clubs]) add(c.club_id);
  return pool.slice(0, 16);
}

function domesticPairLeagues(lg: string): string[] {
  const pyr = getPyramidForLeague(lg);
  if (pyr) return [pyr.cfg.tiers[0], pyr.cfg.tiers[1], pyr.cfg.tiers[2]];
  return [lg];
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
  const roundDates = buildRealisticLeagueRoundDates(season, comp, allRounds.length);
  const out: any[] = [];
  allRounds.forEach((pairs, idx) => {
    const ds = roundDates[idx] || `${season + 1}-05-18`;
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
    prizes: { GROUP: 18_000_000, PLAYOFF: 21_000_000, R16: 26_000_000, QF: 34_000_000, SF: 52_000_000, RUNNER_UP: 75_000_000, WINNER: 115_000_000 },
    repDelta: { GROUP: 1, PLAYOFF: 1, R16: 2, QF: 3, SF: 5, RUNNER_UP: 8, WINNER: 14 },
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

let realEuroCalendarsCache: Record<string, any> | null = null;

async function ensureEuroCalendarsLoaded(): Promise<Record<string, any>> {
  if (realEuroCalendarsCache) return realEuroCalendarsCache;
  try {
    realEuroCalendarsCache = await fetchGzipJson('euro_calendars.json.gz');
    return realEuroCalendarsCache || {};
  } catch {
    return {};
  }
}

function getRealEuroDates(season: number, comp: string): { g: string[]; r16: string; ko: Record<number, string> } {
  const entry = realEuroCalendarsCache?.[String(season)]?.[comp];
  if (entry && Array.isArray(entry.g) && entry.g.length === 6 && entry.ko) {
    return {
      g: entry.g,
      r16: entry.r16 || addDays(entry.ko['7'] || `${season + 1}-04-06`, -42),
      ko: { 7: entry.ko['7'] || entry.ko[7], 8: entry.ko['8'] || entry.ko[8], 9: entry.ko['9'] || entry.ko[9] },
    };
  }
  const meta = EURO_META[comp] || EURO_META.UCL;
  const dow = comp === 'UCL' ? 3 : 4;
  const ko = meta.koDates(season);
  return {
    g: meta.groupDates(season).map((d) => snapToMidweek(d, dow)),
    r16: snapToMidweek(`${season + 1}-02-22`, dow),
    ko,
  };
}

function snapToMidweek(dateStr: string, targetDow: number): string {
  // targetDow: 2=Tue, 3=Wed, 4=Thu (UTC day of week)
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2022, (m || 9) - 1, d || 15));
  const dow = dt.getUTCDay();
  let diff = targetDow - dow;
  if (diff > 3) diff -= 7;
  if (diff < -3) diff += 7;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return dt.toISOString().slice(0, 10);
}

function deconflictEuroFixtures(fixtures: any[], season: number, minDate?: string, clubs?: Record<string, any>): boolean {
  return enforceSeasonScheduleIntegrity(fixtures, clubs || {}, season, minDate);
}

function getUclLeaguePhaseDates(season: number, comp = 'UCL'): {
  league: string[];
  playoff1: string;
  playoff2: string;
  r16: string;
  qf: string;
  sf: string;
  final: string;
} {
  const real = getRealEuroDates(season, comp);
  const weekday = comp === 'UCL' ? 3 : 4;
  const md1to6 = real.g.slice(0, 6);
  const md7 = snapToMidweek(`${season + 1}-01-22`, weekday);
  const md8 = snapToMidweek(`${season + 1}-01-29`, weekday);
  const playoff1 = snapToMidweek(`${season + 1}-02-12`, weekday);
  const playoff2 = snapToMidweek(`${season + 1}-02-19`, weekday);
  const r16 = snapToMidweek(`${season + 1}-03-05`, weekday);
  return {
    league: [...md1to6, md7, md8],
    playoff1,
    playoff2,
    r16,
    qf: real.ko[7] || snapToMidweek(`${season + 1}-04-09`, 3),
    sf: real.ko[8] || snapToMidweek(`${season + 1}-04-30`, 3),
    final: real.ko[9] || `${season + 1}-05-31`,
  };
}

function getClubAssociation(c: any, id: number): string {
  const lg = String(c?.league_code || '');
  if (/^GB\d/.test(lg)) return 'GB';
  if (/^ES\d/.test(lg)) return 'ES';
  if (/^IT\d/.test(lg)) return 'IT';
  if (/^FR\d/.test(lg)) return 'FR';
  if (/^L\d/.test(lg)) return 'DE';
  if (lg && lg !== 'OTHER' && lg !== 'FREE') return lg.replace(/\d+$/, '');
  return String(c?.country || `N${id}`);
}

function generateUclLeaguePhase(clubIds: number[], season: number, nextMid: () => number, clubsMap?: Record<string, any>, comp = 'UCL'): any[] {
  // Real UEFA Champions League 2024/25+ 36-team Swiss-style League Phase:
  // - 4 Pots x 9 teams (by reputation)
  // - EVERY single one of the 36 teams plays EXACTLY 8 matches (4 Home, 4 Away)
  // - EXACTLY 2 opponents (1 Home, 1 Away) from EACH of the 4 pots (Pot 1, Pot 2, Pot 3, Pot 4)
  // - ZERO same-association (same-country) clashes!
  // - Scheduled into 8 exact 18-match matchdays (144 matches total)
  const uniqueIds = Array.from(new Set(clubIds)).slice(0, 36);
  if (uniqueIds.length < 36) return generateEuroGroups(uniqueIds, season, 'UCL', nextMid, clubsMap, uniqueIds.length >= 32 ? 8 : 4);

  const assocOf = (id: number) => getClubAssociation(clubsMap?.[String(id)], id);
  const sorted = [...uniqueIds].sort((a, b) => (clubsMap?.[String(b)]?.reputation || 70) - (clubsMap?.[String(a)]?.reputation || 70));
  const pots: number[][] = [
    sorted.slice(0, 9),
    sorted.slice(9, 18),
    sorted.slice(18, 27),
    sorted.slice(27, 36),
  ];
  const potOf = new Map<number, number>();
  pots.forEach((p, pIdx) => p.forEach((id) => potOf.set(id, pIdx + 1)));

  // Helper 1: Find a country-free Hamiltonian 9-cycle [v0..v8] on a 9-team pot
  const findCountryFreeCycle = (arr: number[]): number[] => {
    const items = shuffle(arr);
    const used = new Array(9).fill(false);
    const path: number[] = [items[0]];
    used[0] = true;
    const bt = (depth: number, strict: boolean): boolean => {
      if (depth === 9) {
        return !strict || assocOf(path[8]) !== assocOf(path[0]);
      }
      const prevAssoc = assocOf(path[depth - 1]);
      for (let i = 1; i < 9; i++) {
        if (used[i]) continue;
        if (strict && assocOf(items[i]) === prevAssoc) continue;
        used[i] = true;
        path.push(items[i]);
        if (bt(depth + 1, strict)) return true;
        path.pop();
        used[i] = false;
      }
      return false;
    };
    if (bt(1, true)) return path;
    // Fallback if a pot impossibly had >=5 clubs from 1 country
    return items;
  };

  // Helper 2: Find a country-free 9-cycle [w0..w8] on potB that is ALSO country-free paired index-by-index with uCycle!
  const findPairedCycle = (uCycle: number[], potB: number[]): number[] => {
    const items = shuffle(potB);
    const used = new Array(9).fill(false);
    const path: number[] = [];
    const bt = (idx: number, strictPair: boolean, strictCycle: boolean): boolean => {
      if (idx === 9) {
        return !strictCycle || assocOf(path[8]) !== assocOf(path[0]);
      }
      const uAssoc = assocOf(uCycle[idx]);
      const prevAssoc = idx > 0 ? assocOf(path[idx - 1]) : '';
      for (let i = 0; i < 9; i++) {
        if (used[i]) continue;
        const candAssoc = assocOf(items[i]);
        if (strictPair && candAssoc === uAssoc) continue;
        if (strictCycle && idx > 0 && candAssoc === prevAssoc) continue;
        used[i] = true;
        path.push(items[i]);
        if (bt(idx + 1, strictPair, strictCycle)) return true;
        path.pop();
        used[i] = false;
      }
      return false;
    };
    if (bt(0, true, true)) return path;
    if (bt(0, true, false)) return path;
    return items;
  };

  // Helper 3: Find a country-free perfect matching potA[i] -> m[i] in potB avoiding forbidden[i]
  const findMatching = (potA: number[], potB: number[], forbidden?: number[]): number[] => {
    const items = shuffle(potB);
    const used = new Array(9).fill(false);
    const out: number[] = [];
    // Order indices by most-constrained first (MRV) for instant backtracking
    const order = Array.from({ length: 9 }, (_, i) => i).sort((a, b) => {
      const ca = items.filter((x) => assocOf(x) !== assocOf(potA[a]) && (!forbidden || x !== forbidden[a])).length;
      const cb = items.filter((x) => assocOf(x) !== assocOf(potA[b]) && (!forbidden || x !== forbidden[b])).length;
      return ca - cb;
    });
    const result = new Array<number>(9);
    const bt = (step: number, strictNat: boolean): boolean => {
      if (step === 9) return true;
      const idx = order[step];
      const aAssoc = assocOf(potA[idx]);
      const forb = forbidden ? forbidden[idx] : -1;
      for (let i = 0; i < 9; i++) {
        if (used[i]) continue;
        const cand = items[i];
        if (cand === forb) continue;
        if (strictNat && assocOf(cand) === aAssoc) continue;
        used[i] = true;
        result[idx] = cand;
        if (bt(step + 1, strictNat)) return true;
        used[i] = false;
      }
      return false;
    };
    if (bt(0, true)) return result;
    if (bt(0, false)) return result;
    for (let i = 0; i < 9; i++) out.push(items[(i + 1) % 9]);
    return out;
  };

  // Build country-free cycles & exact matchings:
  // Pair (Pot0, Pot3) and (Pot1, Pot2) share the 4-round decomposition with their 9-cycles!
  const c0 = findCountryFreeCycle(pots[0]);
  const c3 = findPairedCycle(c0, pots[3]); // M1(0,3) is c0[i] (H) vs c3[i] (A), AND c3 is a 9-cycle!
  const m03_2 = findMatching(c0, c3, c3);  // M2(0,3): m03_2[i] (H) vs c0[i] (A)

  const c1 = findCountryFreeCycle(pots[1]);
  const c2 = findPairedCycle(c1, pots[2]); // M1(1,2) is c1[i] (H) vs c2[i] (A), AND c2 is a 9-cycle!
  const m12_2 = findMatching(c1, c2, c2);  // M2(1,2): m12_2[i] (H) vs c1[i] (A)

  // Remaining 4 cross-pot pairs (2 disjoint matchings each: 1H + 1A for every team)
  const m01_1 = findMatching(c0, c1);
  const m01_2 = findMatching(c0, c1, m01_1);
  const m23_1 = findMatching(c2, c3);
  const m23_2 = findMatching(c2, c3, m23_1);

  const m02_1 = findMatching(c0, c2);
  const m02_2 = findMatching(c0, c2, m02_1);
  const m13_1 = findMatching(c1, c3);
  const m13_2 = findMatching(c1, c3, m13_1);

  // Assemble 8 exact 18-match perfect matchings (ZERO duplicate pairs, exact 4H/4A, exact 2-2-2-2 pots, 0 same-country!)
  const rawRounds: Array<[number, number][]> = [
    // Cross-pot rounds 1..4
    Array.from({ length: 9 }, (_, i): [number, number] => [c0[i], m01_1[i]]).concat(
      Array.from({ length: 9 }, (_, i): [number, number] => [c2[i], m23_1[i]])
    ),
    Array.from({ length: 9 }, (_, i): [number, number] => [m01_2[i], c0[i]]).concat(
      Array.from({ length: 9 }, (_, i): [number, number] => [m23_2[i], c2[i]])
    ),
    Array.from({ length: 9 }, (_, i): [number, number] => [c0[i], m02_1[i]]).concat(
      Array.from({ length: 9 }, (_, i): [number, number] => [c1[i], m13_1[i]])
    ),
    Array.from({ length: 9 }, (_, i): [number, number] => [m02_2[i], c0[i]]).concat(
      Array.from({ length: 9 }, (_, i): [number, number] => [m13_2[i], c1[i]])
    ),
    // Cycle + M1(0,3) + M1(1,2) exact 3-round factorization (rounds 5..7)
    [
      [c0[0], c0[1]], [c0[2], c0[3]], [c0[4], c0[5]], [c0[6], c0[7]],
      [c3[0], c3[1]], [c3[2], c3[3]], [c3[4], c3[5]], [c3[6], c3[7]],
      [c0[8], c3[8]],
      [c1[0], c1[1]], [c1[2], c1[3]], [c1[4], c1[5]], [c1[6], c1[7]],
      [c2[0], c2[1]], [c2[2], c2[3]], [c2[4], c2[5]], [c2[6], c2[7]],
      [c1[8], c2[8]],
    ],
    [
      [c0[1], c0[2]], [c0[3], c0[4]], [c0[5], c0[6]], [c0[7], c0[8]],
      [c3[1], c3[2]], [c3[3], c3[4]], [c3[5], c3[6]], [c3[7], c3[8]],
      [c0[0], c3[0]],
      [c1[1], c1[2]], [c1[3], c1[4]], [c1[5], c1[6]], [c1[7], c1[8]],
      [c2[1], c2[2]], [c2[3], c2[4]], [c2[5], c2[6]], [c2[7], c2[8]],
      [c1[0], c2[0]],
    ],
    [
      [c0[8], c0[0]], [c3[8], c3[0]],
      [c0[1], c3[1]], [c0[2], c3[2]], [c0[3], c3[3]], [c0[4], c3[4]], [c0[5], c3[5]], [c0[6], c3[6]], [c0[7], c3[7]],
      [c1[8], c1[0]], [c2[8], c2[0]],
      [c1[1], c2[1]], [c1[2], c2[2]], [c1[3], c2[3]], [c1[4], c2[4]], [c1[5], c2[5]], [c1[6], c2[6]], [c1[7], c2[7]],
    ],
    // M2(0,3) + M2(1,2) (round 8)
    Array.from({ length: 9 }, (_, i): [number, number] => [m03_2[i], c0[i]]).concat(
      Array.from({ length: 9 }, (_, i): [number, number] => [m12_2[i], c1[i]])
    ),
  ];

  // Shuffle round order so pot matchups are realistically interleaved across MD1..MD8
  const drawPots = comp === 'UECL' ? Array.from({ length: 6 }, (_, i) => sorted.slice(i * 6, i * 6 + 6)) : pots;
  if (comp === 'UECL') drawPots.forEach((p, i) => p.forEach(id => potOf.set(id, i + 1)));
  const rounds = shuffle(constrainEuroDraw(comp === 'UECL' ? conferenceGraph(drawPots) : rawRounds, drawPots, assocOf));
  const dates = comp === 'UECL' ? getRealEuroDates(season, comp).g : getUclLeaguePhaseDates(season, comp).league;
  const out: any[] = [];
  rounds.forEach((pairs, mdIdx) => {
    for (const [h, a] of pairs) {
      out.push({
        match_id: nextMid(),
        season,
        competition: comp,
        group_name: 'LEAGUE',
        round_label: `联赛阶段 第${mdIdx + 1}轮`,
        round_num: mdIdx + 1,
        match_date: dates[mdIdx],
        home_club_id: h,
        away_club_id: a,
        home_pot: potOf.get(h) || 1,
        away_pot: potOf.get(a) || 1,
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

function computeEuroLeaguePhase(save: any, comp: string, season: number): any[] {
  const matches = (save.fixtures || []).filter((f: any) => f.season === season && f.competition === comp && f.group_name === 'LEAGUE');
  const map = new Map<number, any>();
  for (const m of matches) {
    for (const cid of [m.home_club_id, m.away_club_id]) {
      if (!map.has(cid)) {
        const c = save.clubs[String(cid)];
        map.set(cid, {
          club_id: cid, name: c?.name || `Club ${cid}`, league_code: c?.league_code || '',
          reputation: c?.reputation || 70, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: 0, pts: 0,
        });
      }
    }
    if (!m.played) continue;
    const th = map.get(m.home_club_id);
    const ta = map.get(m.away_club_id);
    th.p++; ta.p++;
    th.gf += m.home_goals; th.ga += m.away_goals;
    ta.gf += m.away_goals; ta.ga += m.home_goals;
    if (m.home_goals > m.away_goals) { th.w++; th.pts += 3; ta.l++; }
    else if (m.home_goals < m.away_goals) { ta.w++; ta.pts += 3; th.l++; }
    else { th.d++; th.pts += 1; ta.d++; ta.pts += 1; }
  }
  const arr = Array.from(map.values());
  arr.forEach((r) => { r.gd = r.gf - r.ga; });
  arr.sort((a, b) => (b.pts - a.pts) || (b.gd - a.gd) || (b.gf - a.gf) || (b.w - a.w) || (b.reputation - a.reputation));
  arr.forEach((r, idx) => {
    r.rank = idx + 1;
    r.zone = r.rank <= 8 ? 'R16' : r.rank <= 24 ? 'PLAYOFF' : 'OUT';
  });
  return arr;
}

function generateEuroGroups(clubIds: number[], season: number, comp: string, nextMid: () => number, clubsMap?: Record<string, any>, numGroups = 4): any[] {
  const gCount = numGroups === 8 ? 8 : 4;
  const needTeams = gCount * 4;
  const uniqueIds = Array.from(new Set(clubIds)).slice(0, needTeams);
  if (uniqueIds.length < needTeams) return [];
  const dates = getRealEuroDates(season, comp).g;
  const groupNames = gCount === 8 ? ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] : ['A', 'B', 'C', 'D'];

  // UEFA-style country-avoidance group draw: no two clubs from the same domestic league/country in the same group!
  const groups: number[][] = Array.from({ length: gCount }, () => []);
  if (clubsMap) {
    const byNation = new Map<string, number[]>();
    for (const id of shuffle(uniqueIds)) {
      const cl = clubsMap[String(id)];
      const nat = cl?.league_code || cl?.country || `N${id}`;
      const arr = byNation.get(nat);
      if (arr) arr.push(id);
      else byNation.set(nat, [id]);
    }
    const nations = Array.from(byNation.values()).sort((a, b) => b.length - a.length);
    const indices = Array.from({ length: gCount }, (_, idx) => idx);
    for (const natClubs of nations) {
      const gOrder = shuffle(indices).sort((a, b) => groups[a].length - groups[b].length);
      for (let i = 0; i < natClubs.length; i++) {
        const curNat = clubsMap[String(natClubs[i])]?.league_code || clubsMap[String(natClubs[i])]?.country;
        const targetG = gOrder.find((gIdx) => groups[gIdx].length < 4 && !groups[gIdx].some((x) => (clubsMap[String(x)]?.league_code || clubsMap[String(x)]?.country) === curNat))
          ?? gOrder.find((gIdx) => groups[gIdx].length < 4)
          ?? (i % gCount);
        groups[targetG].push(natClubs[i]);
      }
    }
  } else {
    const pool = shuffle(uniqueIds);
    for (let g = 0; g < gCount; g++) groups[g] = pool.slice(g * 4, g * 4 + 4);
  }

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
  for (let g = 0; g < gCount; g++) {
    const gTeams = groups[g];
    if (gTeams.length < 4) continue;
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
  const matches = save.fixtures.filter((f: any) => f.season === season && f.competition === comp && f.group_name);
  const hasEight = matches.some((f: any) => ['E', 'F', 'G', 'H'].includes(f.group_name));
  const gLetters = hasEight ? ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] : ['A', 'B', 'C', 'D'];
  const gMap: Record<string, Map<number, any>> = {};
  for (const gn of gLetters) gMap[gn] = new Map();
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
  for (const gn of gLetters) {
    const arr = Array.from(gMap[gn].values());
    arr.forEach((r) => { r.gd = r.gf - r.ga; });
    arr.sort((a, b) => (b.pts - a.pts) || (b.gd - a.gd) || (b.gf - a.gf) || (b.reputation - a.reputation));
    arr.forEach((r, idx) => { r.rank = idx + 1; });
    out[gn] = arr;
  }
  return out;
}

const CUP_COUNTRY_TOP_LG: Record<string, string> = {
  GB: 'GB1',
  ES: 'ES1',
  IT: 'IT1',
  L: 'L1',
  FR: 'FR1',
};

function generateCupR16(clubIds: number[], season: number, comp: string, label: string, dateStr: string, nextMid: () => number, cupCountry?: string): any[] {
  const pool = shuffle(clubIds).slice(0, 16);
  if (pool.length < 16) return [];
  const out: any[] = [];
  for (let i = 0; i < 16; i += 2) {
    out.push({
      match_id: nextMid(),
      season,
      competition: comp,
      ...(cupCountry ? { cup_country: cupCountry } : {}),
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
  const cfg = getSecondaryCupConfig(myLg, season);
  if (!cfg) return [];
  const cc = getCountryPrefixForCup(myLg);
  const pairLgs = domesticPairLeagues(myLg);
  const dates = cfg.dates;
  const candidates = (Object.values(clubsMap) as any[])
    .filter((c) => pairLgs.includes(c.league_code))
    .sort((a, b) => b.reputation - a.reputation);

  if (cfg.teams === 16) {
    const pool = candidates.slice(0, 16).map((c) => c.club_id);
    if (myClubId > 0 && !pool.includes(myClubId) && pool.length) pool[pool.length - 1] = myClubId;
    return generateCupR16(pool, season, 'LCUP', cfg.name, dates[1], nextMid, cc);
  }
  if (cfg.teams === 4) {
    const pool = candidates.slice(0, 4).map((c) => c.club_id);
    if (pool.length < 4) return [];
    const sh = shuffle(pool);
    return [
      {
        match_id: nextMid(), season, competition: 'LCUP', cup_country: cc, round_label: `${cfg.name} 半决赛`, round_num: 3,
        match_date: dates[3], home_club_id: sh[0], away_club_id: sh[1], is_knockout: 1, played: 0, home_goals: 0, away_goals: 0, scorers: [],
      },
      {
        match_id: nextMid(), season, competition: 'LCUP', cup_country: cc, round_label: `${cfg.name} 半决赛`, round_num: 3,
        match_date: dates[3], home_club_id: sh[2], away_club_id: sh[3], is_knockout: 1, played: 0, home_goals: 0, away_goals: 0, scorers: [],
      },
    ];
  }
  if (cfg.teams === 2) {
    const pool = candidates.slice(0, 2).map((c) => c.club_id);
    if (pool.length < 2) return [];
    return [
      {
        match_id: nextMid(), season, competition: 'LCUP', cup_country: cc, round_label: `${cfg.name} 决赛`, round_num: 4,
        match_date: dates[4], home_club_id: pool[0], away_club_id: pool[1], is_knockout: 1, played: 0, home_goals: 0, away_goals: 0, scorers: [],
      },
    ];
  }
  return [];
}

function generateAllDomesticCupsForSeason(
  clubsMap: Record<string, any>,
  season: number,
  nextMid: () => number,
  priorityClubId = 0
): any[] {
  const out: any[] = [];
  const prioLg = clubsMap[String(priorityClubId)]?.league_code || '';
  const prioCountry = getCountryPrefixForCup(prioLg);
  for (const [cc, topLg] of Object.entries(CUP_COUNTRY_TOP_LG)) {
    const useLg = cc === prioCountry && prioLg ? prioLg : topLg;
    const anchorClub = cc === prioCountry ? priorityClubId : 0;
    const cupPool = buildMainCupPool(clubsMap, anchorClub, useLg);
    const mainDates = getMainCupDates(useLg, season);
    out.push(...generateCupR16(cupPool, season, 'CUP', CUP_NAMES[useLg] || '国内杯赛', mainDates[1], nextMid, cc));
    out.push(...generateSecondaryCup(clubsMap, anchorClub, useLg, season, nextMid));
  }
  return out;
}

function normSearch(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/ø/g, 'o')
    .replace(/ł/g, 'l')
    .replace(/đ/g, 'd')
    .replace(/ß/g, 'ss')
    .replace(/æ/g, 'ae')
    .replace(/œ/g, 'oe')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s·•・∙.\-–—_'’`",/()（）[\]【】]+/g, '');
}

function isSubsequence(needle: string, haystack: string): boolean {
  if (!needle || needle.length > haystack.length) return false;
  let i = 0;
  for (let j = 0; j < haystack.length && i < needle.length; j++) {
    if (haystack[j] === needle[i]) i++;
  }
  return i === needle.length;
}

const ZH_SEARCH_ALIASES: Record<string, string[]> = {
  // Players: nicknames, abbreviations & common Chinese transliteration variants
  'c罗': ['克里斯蒂亚诺罗纳尔多', 'cristianoronaldo'],
  '总裁': ['克里斯蒂亚诺罗纳尔多', 'cristianoronaldo'],
  '梅西': ['利昂内尔梅西', '里奥梅西', 'lionelmessi'],
  '梅老板': ['利昂内尔梅西', 'lionelmessi'],
  '球王': ['利昂内尔梅西', 'lionelmessi'],
  '姆总': ['基利安姆巴佩', 'kylianmbappe'],
  '神龟': ['基利安姆巴佩', 'kylianmbappe'],
  '魔人': ['埃尔林哈兰德', 'erlinghaaland'],
  '丁丁': ['凯文德布劳内', 'kevindebruyne'],
  '魔笛': ['卢卡莫德里奇', 'lukamodric'],
  '宽师': ['托尼克罗斯', 'tonikroos'],
  '奔马': ['卡里姆本泽马', 'karimbenzema'],
  '霸王龙': ['卡里姆本泽马', 'karimbenzema'],
  '水爷': ['塞尔吉奥拉莫斯', 'sergioramos'],
  '小白': ['安德烈斯伊涅斯塔', 'andresiniesta'],
  '大圣': ['加雷斯贝尔', 'garethbale'],
  '法老': ['穆罕默德萨拉赫', 'mohamedsalah'],
  '内少': ['内马尔', 'neymar'],
  '马儿': ['内马尔', 'neymar'],
  '贝林': ['裘德贝林厄姆', 'judebellingham'],
  '小熊': ['维尼修斯', 'vinicius'],
  '熊皇': ['维尼修斯', 'vinicius'],
  '维尼': ['维尼修斯', 'vinicius'],
  '莱万': ['罗伯特莱万多夫斯基', 'robertlewandowski'],
  '苏牙': ['路易斯苏亚雷斯', 'luissuarez'],
  '奉先': ['伊布拉希莫维奇', 'ibrahimovic'],
  '伊布': ['伊布拉希莫维奇', 'ibrahimovic'],
  '小罗': ['罗纳尔迪尼奥', 'ronaldinho'],
  '圣卡西': ['卡西利亚斯', 'casillas'],
  '卡西': ['卡西利亚斯', 'casillas'],
  '小新': ['诺伊尔', 'neuer'],
  '波霸': ['博格巴', 'pogba'],
  '小魔仙': ['迪巴拉', 'dybala'],
  '公牛': ['劳塔罗马丁内斯', 'lautaromartinez'],
  '太子': ['福登', 'philfoden'],
  '寒王': ['科尔帕尔默', 'colepalmer'],
  '裤袜': ['库尔图瓦', 'courtois'],
  '李哥': ['罗德里戈', 'rodrygo'],
  '82': ['巴尔韦德', 'federicovalverde'],
  '胖虎': ['卡塞米罗', 'casemiro'],
  'b费': ['布鲁诺费尔南德斯', 'brunofernandes'],
  'b席': ['贝尔纳多席尔瓦', 'bernardosilva'],
  'taa': ['亚历山大阿诺德', 'alexanderarnold'],
  '阿诺德': ['亚历山大阿诺德', 'alexanderarnold'],
  '范迪克': ['范戴克', 'vandijk'],
  '范戴克': ['范迪克', 'vandijk'],
  '孙哥': ['孙兴慜', 'heungminson'],
  '格子': ['格列兹曼', 'griezmann'],
  '特狮': ['特尔施特根', 'terstegen'],
  '钱多多': ['多纳鲁马', 'donnarumma'],
  'k77': ['克瓦拉茨赫利亚', 'kvaratskhelia'],
  '克瓦拉': ['克瓦拉茨赫利亚', 'kvaratskhelia'],
  '奥斯梅恩': ['奥西姆亨', 'osimhen'],
  '奥西姆亨': ['奥斯梅恩', 'osimhen'],
  '琼阿梅尼': ['楚阿梅尼', 'tchouameni'],
  '楚阿梅尼': ['琼阿梅尼', 'tchouameni'],
  '库利巴利': ['卡利杜库利巴利', 'kalidoukoulibaly'],
  '米林科维奇': ['谢尔盖米林科维奇萨维奇', 'milinkovicsavic'],
  '瓦尔迪': ['杰米瓦尔迪', 'jamievardy'],
  '伊万托尼': ['伊万托尼', 'ivantoney'],
  '恩戈洛坎特': ['坎特', 'ngolokante'],
  '坎特': ['恩戈洛坎特', 'ngolokante'],
  '特奥': ['特奥埃尔南德斯', 'theohernandez'],
  '斯内德': ['韦斯利斯内德', 'wesleysneijder'],
  '埃托奥': ['萨穆埃尔埃托奥', 'samueletoo'],
  '米利托': ['迭戈米利托', 'diegomilito'],
  '阿利森': ['阿利松', 'alisson'],
  '阿利松': ['阿利森', 'alisson'],
  // Clubs: popular Chinese abbreviations
  '皇马': ['皇家马德里', 'realmadrid'],
  '巴萨': ['巴塞罗那', 'barcelona'],
  '马竞': ['马德里竞技', 'atletico'],
  '红魔': ['曼联', 'manchesterunited'],
  '蓝月': ['曼城', 'manchestercity'],
  '红军': ['利物浦', 'liverpool'],
  '枪手': ['阿森纳', 'arsenal'],
  '蓝军': ['切尔西', 'chelsea'],
  '大巴黎': ['巴黎圣日耳曼', 'parissaintgermain'],
  '拜仁': ['拜仁慕尼黑', 'bayern'],
  '大黄蜂': ['多特蒙德', 'dortmund'],
  '多特': ['多特蒙德', 'dortmund'],
  '药厂': ['勒沃库森', 'leverkusen'],
  '国米': ['国际米兰', 'inter'],
  '尤文': ['尤文图斯', 'juventus'],
  '老妇人': ['尤文图斯', 'juventus'],
  '喜鹊': ['纽卡斯尔', 'newcastle'],
  '新月': ['利雅得新月'],
  '胜利': ['利雅得胜利'],
};

function scorePlayerSearchMatch(
  rawQuery: string,
  normQ: string,
  tokens: string[],
  pName: string,
  pEn: string,
  clubName: string,
  nat: string
): number {
  const nName = normSearch(pName);
  const nEn = normSearch(pEn);
  const nClub = normSearch(clubName);
  const nNat = normSearch(nat);
  const nAll = `${nName} ${nEn} ${nClub} ${nNat}`;

  // Expand aliases for full query or individual tokens
  const fullAliases = ZH_SEARCH_ALIASES[normQ] || ZH_SEARCH_ALIASES[rawQuery];

  // Tier 4: Exact normalized player name match (e.g. "凯尔沃克" === "凯尔沃克", "kylewalker" === "kylewalker")
  if (nName === normQ || (nEn && nEn === normQ)) return 4;
  if (fullAliases && fullAliases.some((a) => nName === a || nEn === a || nName.includes(a) || nEn.includes(a))) {
    return 4;
  }

  // Tier 3.8: Exact whole surname / given-name part match (e.g. "萨卡" -> "布卡约·萨卡" beats "萨卡里阿斯", "萨拉赫" -> "穆罕默德·萨拉赫" beats "萨拉赫迪内")
  const nameParts = String(pName || '').split(/[\s·•・∙.\-]+/).map(normSearch).filter(Boolean);
  const enParts = String(pEn || '').split(/[\s·•・∙.\-]+/).map(normSearch).filter(Boolean);
  if (nameParts.includes(normQ) || enParts.includes(normQ)) {
    return 3.8;
  }

  // Tier 3: Direct substring match inside normalized Chinese/English name (handles "凯尔沃克" -> "凯尔·沃克", "mbappe" -> "Kylian Mbappé")
  if (nName.includes(normQ) || (nEn && nEn.includes(normQ))) {
    return nName.startsWith(normQ) || nEn.startsWith(normQ) ? 3.2 : 3;
  }

  // Tier 2.5: Normalized club or nationality match (e.g. "皇马", "曼城", "英格兰")
  if (nClub.includes(normQ) || nNat.includes(normQ)) return 2.5;
  if (fullAliases && fullAliases.some((a) => nClub.includes(a) || nAll.includes(a))) return 2.5;

  // Tier 2: Multi-token match (every space-separated token matches name/en/club/nat or alias, e.g. "曼城 沃克" or "凯尔 沃克")
  if (tokens.length > 1) {
    const allMatch = tokens.every((tk) => {
      const nt = normSearch(tk);
      if (!nt) return true;
      if (nAll.includes(nt)) return true;
      const al = ZH_SEARCH_ALIASES[nt] || ZH_SEARCH_ALIASES[tk];
      if (al && al.some((a) => nAll.includes(a))) return true;
      return nt.length >= 2 && (isSubsequence(nt, nName) || (nEn.length > 0 && isSubsequence(nt, nEn)));
    });
    if (allMatch) return 2;
  }

  // Tier 1: Ordered subsequence fuzzy match in player name for 2+ char queries (e.g. "凯沃克" -> "凯尔·沃克", "kwalker" -> "kylewalker")
  if (normQ.length >= 2) {
    if (isSubsequence(normQ, nName)) return 1.2;
    if (nEn && normQ.length >= 3 && isSubsequence(normQ, nEn)) return 1.0;
  }

  return 0;
}

async function localizeSaveIfNeeded(save: any): Promise<void> {
  if (save.zh_localized_v1) return;
  try {
    const [meta, core] = await Promise.all([
      fetchGzipJson('meta.json.gz'),
      fetchGzipJson('players_core.json.gz'),
    ]);
    for (const [cidStr, c] of Object.entries(save.clubs) as [string, any][]) {
      if (save.pyramid_v1 && (LOWER_TIER_CODES.has(c.league_code) || PYRAMID_POOL_CODES.has(c.league_code))) {
        continue;
      }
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
  const cid = Number(save.meta.player_club_id);
  const myLg = save.clubs[String(cid)]?.league_code;
  if (!myLg || !getSecondaryCupConfig(myLg, season)) return false;
  const myCountry = getCountryPrefixForCup(myLg);
  const hasLcup = save.fixtures.some(
    (f: any) => f.season === season && f.competition === 'LCUP' && !f.old_country_cup && (!f.cup_country || f.cup_country === myCountry)
  );
  if (hasLcup) return false;
  const nextMid = () => ++save.next_match_id;
  const added = generateSecondaryCup(save.clubs, cid, myLg, season, nextMid);
  if (!added.length) return false;
  const curDate = save.meta.current_date;
  for (const m of added) {
    if (m.match_date <= curDate) m.match_date = addDays(curDate, 5);
  }
  save.fixtures.push(...added);
  deconflictEuroFixtures(save.fixtures, season, addDays(curDate, 1), save.clubs);
  return true;
}

function ensureScheduleDatetimeV1IfNeeded(save: any): boolean {
  const season = Number(save.meta?.current_season || 2022);
  const missingTime = (save.fixtures || []).some((f: any) => f.season === season && !f.kickoff_time);
  if (save.schedule_datetime_v1 && !missingTime) return false;
  const curDate = String(save.meta?.current_date || `${season}-07-01`);
  const minDate = curDate > `${season}-07-01` ? addDays(curDate, 1) : undefined;
  // Spread unplayed synthetic Tier-2/3 rounds and split UCL Tue/Wed if not yet started
  for (const sec of [...BIG5_CODES, ...Object.values(SECOND_TIER_MAP)]) {
    spreadSyntheticLeagueRounds(save.fixtures || [], save.clubs || {}, season, sec);
  }
  splitUclTueWed(save.fixtures || [], season);
  enforceSeasonScheduleIntegrity(save.fixtures || [], save.clubs || {}, season, minDate);
  save.schedule_datetime_v1 = true;
  return true;
}

async function enrichGlobalLeaguesIfNeeded(save: any): Promise<boolean> {
  if (save.global_leagues_v3) return false;
  try {
    const meta = await fetchGzipJson('meta.json.gz');
    const season = Number(save.meta.current_season);
    const activeSet = new Set<string>([...BIG5_CODES, ...Object.values(SECOND_TIER_MAP)]);

    // Build set of clubs legitimately participating in active divisions via current-season fixtures
    const activeClubDiv = new Map<number, string>();
    for (const f of save.fixtures || []) {
      if (f.season === season && activeSet.has(f.competition)) {
        activeClubDiv.set(Number(f.home_club_id), f.competition);
        activeClubDiv.set(Number(f.away_club_id), f.competition);
      }
    }
    const myCid = Number(save.meta.player_club_id);

    for (const [cidStr, c] of Object.entries(save.clubs) as [string, any][]) {
      const cidNum = Number(c.club_id);
      if (cidNum === 0) continue;
      // Repair any previously leaked inactive clubs that got tagged with a Big-5 / 2nd-tier league_code
      if (activeSet.has(c.league_code)) {
        if (activeClubDiv.size > 0 && !activeClubDiv.has(cidNum) && cidNum !== myCid) {
          c.league_code = ACTIVE_DIV_FALLBACK[c.league_code] || 'OTHER';
        } else {
          continue;
        }
      }
      if (save.pyramid_v1 && (LOWER_TIER_CODES.has(c.league_code) || PYRAMID_POOL_CODES.has(c.league_code))) {
        continue;
      }
      const mi = meta.clubs[cidStr];
      if (mi && mi[1]) c.country = mi[1] === '图尔基耶' ? '土耳其' : mi[1] === '莫纳科' ? '法国' : mi[1];
      applyGlobalClubProfile(c, mi ? mi[3] : 'OTHER', season);
    }
    save.global_leagues_v1 = true;
    save.global_leagues_v2 = true;
    save.global_leagues_v3 = true;
    return true;
  } catch {
    return false;
  }
}

const CLUB_TACTICAL_DNA: Record<string, { formation: string; mentality: number; pressing: number; tempo: number; width: number }> = {
  // Premier League
  '281': { formation: '4-3-3', mentality: 1, pressing: 2, tempo: 0, width: 2 },   // 曼城
  '31':  { formation: '4-3-3', mentality: 1, pressing: 2, tempo: 2, width: 2 },   // 利物浦
  '11':  { formation: '4-3-3', mentality: 1, pressing: 2, tempo: 1, width: 2 },   // 阿森纳
  '631': { formation: '4-2-3-1', mentality: 1, pressing: 2, tempo: 1, width: 1 }, // 切尔西
  '985': { formation: '4-2-3-1', mentality: 0, pressing: 1, tempo: 2, width: 1 }, // 曼联
  '148': { formation: '4-2-3-1', mentality: 1, pressing: 2, tempo: 2, width: 2 }, // 热刺
  '762': { formation: '4-3-3', mentality: 0, pressing: 2, tempo: 2, width: 1 },   // 纽卡斯尔联
  '405': { formation: '4-4-2', mentality: 0, pressing: 1, tempo: 2, width: 1 },   // 阿斯顿维拉
  '1237':{ formation: '4-2-3-1', mentality: 1, pressing: 2, tempo: 0, width: 2 }, // 布莱顿
  '1148':{ formation: '3-5-2', mentality: -1, pressing: 1, tempo: 2, width: 1 },  // 布伦特福德
  '29':  { formation: '4-1-4-1', mentality: -1, pressing: 0, tempo: 2, width: 0 },// 埃弗顿
  // La Liga
  '418': { formation: '4-2-3-1', mentality: 1, pressing: 1, tempo: 2, width: 1 }, // 皇家马德里
  '131': { formation: '4-3-3', mentality: 1, pressing: 2, tempo: 0, width: 2 },   // 巴塞罗那
  '13':  { formation: '5-3-2', mentality: -1, pressing: 1, tempo: 2, width: 0 },  // 马德里竞技
  '621': { formation: '4-2-3-1', mentality: 0, pressing: 2, tempo: 2, width: 2 }, // 毕尔巴鄂竞技
  '681': { formation: '4-3-3', mentality: 0, pressing: 2, tempo: 0, width: 1 },   // 皇家社会
  '1050':{ formation: '4-4-2', mentality: 0, pressing: 1, tempo: 0, width: 1 },   // 比利亚雷亚尔
  // Serie A
  '46':  { formation: '3-5-2', mentality: 1, pressing: 2, tempo: 1, width: 2 },   // 国际米兰
  '5':   { formation: '4-2-3-1', mentality: 1, pressing: 1, tempo: 2, width: 2 }, // AC米兰
  '506': { formation: '3-5-2', mentality: 0, pressing: 1, tempo: 1, width: 1 },   // 尤文图斯
  '800': { formation: '3-4-2-1', mentality: 1, pressing: 2, tempo: 2, width: 2 }, // 亚特兰大
  '6195':{ formation: '4-3-3', mentality: 1, pressing: 2, tempo: 1, width: 2 },   // 那不勒斯
  '12':  { formation: '3-4-2-1', mentality: 0, pressing: 1, tempo: 1, width: 1 }, // 罗马
  // Bundesliga
  '27':  { formation: '4-2-3-1', mentality: 1, pressing: 2, tempo: 2, width: 2 }, // 拜仁慕尼黑
  '16':  { formation: '4-2-3-1', mentality: 1, pressing: 2, tempo: 2, width: 2 }, // 多特蒙德
  '15':  { formation: '3-4-2-1', mentality: 1, pressing: 2, tempo: 1, width: 2 }, // 勒沃库森
  '23826':{ formation: '4-4-2', mentality: 1, pressing: 2, tempo: 2, width: 1 },  // RB莱比锡
  '24':  { formation: '3-4-2-1', mentality: 0, pressing: 1, tempo: 2, width: 1 }, // 法兰克福
  // Ligue 1
  '583': { formation: '4-3-3', mentality: 1, pressing: 2, tempo: 1, width: 2 },   // 巴黎圣日耳曼
  '244': { formation: '4-2-3-1', mentality: 1, pressing: 2, tempo: 1, width: 2 }, // 马赛
  '162': { formation: '4-2-3-1', mentality: 0, pressing: 1, tempo: 2, width: 1 }, // 摩纳哥
  '1082':{ formation: '4-2-3-1', mentality: 0, pressing: 1, tempo: 1, width: 1 }, // 里尔
};

function assignClubTacticalProfile(club: any, clubSquad: any[]) {
  const dna = CLUB_TACTICAL_DNA[String(club.club_id)];
  if (dna) {
    club.formation = dna.formation;
    club.tactics = { mentality: dna.mentality, pressing: dna.pressing, tempo: dna.tempo, width: dna.width };
    return;
  }
  const first = clubSquad.filter((p) => !p.retired && !p.is_youth);
  const cnt = (pos: string) => first.filter((p) => p.pos === pos).length;
  const stCnt = cnt('ST');
  const cbCnt = cnt('CB');
  const amCnt = cnt('AM');
  const wingCnt = cnt('LW') + cnt('RW');
  const seed = (club.club_id * 31 + (club.reputation || 70)) % 10;

  let form = '4-3-3';
  if (cbCnt >= 5 && stCnt >= 3 && seed <= 3) form = '3-5-2';
  else if (cbCnt >= 5 && amCnt >= 2 && seed <= 5) form = '3-4-2-1';
  else if (amCnt >= 2 && wingCnt >= 2) form = '4-2-3-1';
  else if (stCnt >= 3 && seed >= 5) form = '4-4-2';
  else if ((club.reputation || 70) <= 73 && seed <= 3) form = '4-1-4-1';
  else if ((club.reputation || 70) <= 71 && seed >= 7) form = '5-3-2';
  else form = ['4-2-3-1', '4-3-3', '4-4-2', '4-1-4-1', '3-5-2'][seed % 5];

  const rep = club.reputation || 72;
  const mentality = rep >= 84 ? 1 : rep <= 72 ? -1 : seed % 3 === 0 ? 1 : seed % 3 === 1 ? 0 : -1;
  const pressing = rep >= 82 ? (seed % 2 === 0 ? 2 : 1) : rep <= 71 ? (seed % 2 === 0 ? 0 : 1) : (seed % 3);
  const tempo = seed % 3;
  const width = ['4-3-3', '4-2-3-1', '3-4-2-1'].includes(form) ? (seed % 2 === 0 ? 2 : 1) : (seed % 3);

  club.formation = form;
  club.tactics = { mentality, pressing, tempo, width };
}

function ensureAiClubTacticsIfNeeded(save: any): boolean {
  if (save.tactics_dna_v1) return false;
  const myCid = Number(save.meta?.player_club_id || 0);
  const byClub = new Map<number, any[]>();
  for (const p of save.players || []) {
    if (p.retired) continue;
    const arr = byClub.get(p.club_id);
    if (arr) arr.push(p);
    else byClub.set(p.club_id, [p]);
  }
  for (const c of Object.values(save.clubs || {}) as any[]) {
    if (!c || c.club_id === 0) continue;
    if (c.club_id === myCid && save.meta?.current_date !== `${save.meta?.start_season}-07-01`) continue;
    assignClubTacticalProfile(c, byClub.get(c.club_id) || []);
    c.lineup = { starters: [], bench: [] };
  }
  save.tactics_dna_v1 = true;
  return true;
}

function describeTacticalStyle(formation: string, tactics: any) {
  const m = Number(tactics?.mentality ?? 0);
  const pr = Number(tactics?.pressing ?? 1);
  const tp = Number(tactics?.tempo ?? 1);
  const wd = Number(tactics?.width ?? 1);

  const mentalityLabel = m <= -2 ? '铁桶阵' : m === -1 ? '稳守反击' : m === 0 ? '攻守平衡' : m === 1 ? '积极进攻' : '全力压上';
  const pressingLabel = pr === 0 ? '低位退守' : pr === 1 ? '中场逼抢' : '高位紧逼';
  const tempoLabel = tp === 0 ? '耐心控球' : tp === 1 ? '均衡节奏' : '快速反击';
  const widthLabel = wd === 0 ? '中路渗透' : wd === 1 ? '标准宽度' : '两翼拉边';

  let styleLabel = '均衡体系';
  if (m >= 1 && pr === 2 && tp === 0) styleLabel = '高压传控压迫';
  else if (m >= 1 && pr === 2 && tp === 2) styleLabel = '重金属高位快攻';
  else if (m >= 1 && wd === 2) styleLabel = '两翼齐飞强攻';
  else if (m <= -1 && tp === 2) styleLabel = '紧凑稳守反击';
  else if (m <= -1 && pr === 0) styleLabel = '低位铁桶防反';
  else if (formation.startsWith('3-') || formation.startsWith('5-')) styleLabel = '三中卫翼卫体系';
  else if (tp === 0) styleLabel = '地面传控主导';
  else if (pr === 2) styleLabel = '前场高强度逼抢';

  const styleDesc = `主打 ${formation}，战术倾向「${mentalityLabel} · ${pressingLabel} · ${tempoLabel} · ${widthLabel}」。`;
  return {
    style_label: styleLabel,
    style_desc: styleDesc,
    mentality_label: mentalityLabel,
    pressing_label: pressingLabel,
    tempo_label: tempoLabel,
    width_label: widthLabel,
  };
}

function buildTacticalAdvice(oppForm: string, oppTac: any, topThreat: any | null, oppAvgOvr: number, myAvgOvr: number): string[] {
  const tips: string[] = [];
  const pr = Number(oppTac?.pressing ?? 1);
  const m = Number(oppTac?.mentality ?? 0);
  const wd = Number(oppTac?.width ?? 1);

  if (oppForm === '3-5-2' || oppForm === '3-4-2-1') {
    tips.push(`对手主打 ${oppForm} 三中卫，边翼卫压上后两肋与边路身后空当较大，建议进攻宽度调至「拉边」或启用双边锋阵型冲击边路。`);
  } else if (oppForm === '5-3-2') {
    tips.push('对手采用五后卫密集防线，强行直塞空间有限，建议「耐心控球」配合「两翼拉边」寻找传中与远射机会。');
  } else if (oppForm === '4-2-3-1') {
    tips.push('对手配备双后腰与前腰（4-2-3-1），中路衔接紧密，建议中场加强逼抢限制其前腰拿球。');
  } else if (oppForm === '4-4-2') {
    tips.push('对手双前锋 4-4-2 擅长快速反击，三中场阵型（4-3-3 / 4-1-4-1）可在中路形成人数优势。');
  } else {
    tips.push(`对手习惯 ${oppForm} 阵型，保持中后场阵型紧凑即可稳步掌控节奏。`);
  }

  if (pr === 2) {
    tips.push('对方惯用「高位紧逼」，后场控球容易被抢断，建议加快节奏打「快攻」直击其高位防线身后。');
  } else if (m <= -1) {
    tips.push('对方倾向「稳守反击」，面对铁桶阵可适当提高进攻心态但谨防边路压上过深被打反击。');
  } else if (wd === 2) {
    tips.push('对方注重「两翼拉边」进攻，边后卫需注意防守站位与体能分配。');
  }

  if (topThreat) {
    tips.push(
      `头号威胁：${topThreat.name}（${topThreat.pos}，能力 ${topThreat.ovr}${topThreat.season_goals ? `，本季 ${topThreat.season_goals}球${topThreat.season_assists}助` : ''}），需严防其禁区前沿起脚。`
    );
  }
  if (oppAvgOvr >= myAvgOvr + 4) {
    tips.push(`对方主力均分（${oppAvgOvr.toFixed(1)}）高于我方（${myAvgOvr.toFixed(1)}），客场或强强对话可考虑先稳守反击。`);
  } else if (myAvgOvr >= oppAvgOvr + 4) {
    tips.push(`我方主力均分（${myAvgOvr.toFixed(1)}）占优，可主动提速压迫尽早确立领先优势。`);
  }
  return tips.slice(0, 3);
}

function getClubRecentForm(save: any, clubId: number, season: number): { form: string[]; recent: any[] } {
  const played = save.fixtures
    .filter((f: any) => f.season === season && f.played && (f.home_club_id === clubId || f.away_club_id === clubId))
    .sort((a: any, b: any) => b.match_date.localeCompare(a.match_date) || b.match_id - a.match_id)
    .slice(0, 5);
  const form = played.map((m: any) => {
    const isH = m.home_club_id === clubId;
    const mg = isH ? m.home_goals : m.away_goals;
    const og = isH ? m.away_goals : m.home_goals;
    return mg > og ? 'W' : mg < og ? 'L' : 'D';
  });
  const recent = played.map((m: any) => ({
    ...m,
    home_name: save.clubs[String(m.home_club_id)]?.name || '',
    away_name: save.clubs[String(m.away_club_id)]?.name || '',
  }));
  return { form, recent };
}

async function cleanSaveNationalitiesIfNeeded(save: any): Promise<boolean> {
  if (save.nats_clean_v1) return false;
  try {
    const core = await fetchGzipJson('players_core.json.gz');
    const coreNatMap = new Map<number, string>();
    for (const r of core.rows) {
      coreNatMap.set(r[0], core.nats[r[5]] || '其他');
    }
    for (const p of save.players || []) {
      const cleanNat = coreNatMap.get(p.player_id);
      if (cleanNat) p.nationality = cleanNat;
    }
    save.nats_clean_v1 = true;
    return true;
  } catch {
    return false;
  }
}

const YOUTH_NAMES_BY_COUNTRY: Record<string, { fn: string[]; ln: string[]; nat: string }> = {
  england: {
    nat: '英格兰',
    fn: ['奥利弗', '哈里', '杰克', '乔治', '查理', '阿尔菲', '诺亚', '奥斯卡', '利亚姆', '山姆', '芬利', '汤姆', '本', '卢卡斯', '卡勒姆', '梅森', '伊桑', '哈维'],
    ln: ['史密斯', '泰勒', '布朗', '威尔逊', '戴维斯', '埃文斯', '沃克', '赖特', '克拉克', '罗宾逊', '霍尔', '格林', '贝克', '哈里斯', '特纳', '帕克', '卡特', '沃德'],
  },
  spain: {
    nat: '西班牙',
    fn: ['巴勃罗', '雨果', '马丁', '卢卡斯', '马特奥', '丹尼尔', '阿莱克斯', '塞尔吉奥', '哈维尔', '卡洛斯', '迭戈', '伊克尔', '马里奥', '大卫', '阿德里安', '劳尔'],
    ln: ['加西亚', '罗德里格斯', '冈萨雷斯', '费尔南德斯', '洛佩斯', '马丁内斯', '桑切斯', '佩雷斯', '戈麦斯', '希门尼斯', '鲁伊斯', '莫雷诺', '托雷斯', '拉莫斯', '纳瓦罗', '奥尔蒂斯'],
  },
  italy: {
    nat: '意大利',
    fn: ['莱昂纳多', '弗朗切斯科', '亚历山德罗', '洛伦佐', '马蒂亚', '托马索', '加布里埃莱', '安德烈亚', '里卡多', '爱德华多', '马特奥', '费德里科', '马尔科', '尼科洛', '西蒙尼', '卢卡'],
    ln: ['罗西', '鲁索', '法拉利', '埃斯波西托', '比安奇', '罗马诺', '科伦坡', '里奇', '马里诺', '格雷科', '布鲁诺', '加洛', '孔蒂', '德卢卡', '曼奇尼', '科斯塔'],
  },
  germany: {
    nat: '德国',
    fn: ['诺亚', '莱昂', '保罗', '埃米尔', '芬恩', '路易斯', '卢卡斯', '马克斯', '菲利克斯', '乔纳斯', '朱利安', '蒂姆', '扬', '尼克拉斯', '弗洛里安', '莫里茨'],
    ln: ['穆勒', '施密特', '施耐德', '菲舍尔', '韦伯', '迈尔', '瓦格纳', '贝克尔', '舒尔茨', '霍夫曼', '科赫', '鲍尔', '里希特', '克莱因', '沃尔夫', '施罗德'],
  },
  france: {
    nat: '法国',
    fn: ['加布里埃尔', '拉斐尔', '莱奥', '路易', '卢卡斯', '亚当', '阿图尔', '雨果', '朱尔', '恩佐', '泰奥', '诺亚', '马蒂斯', '内森', '保罗', '伊桑'],
    ln: ['马丁', '贝尔纳', '托马斯', '佩蒂特', '罗贝尔', '里夏尔', '杜兰特', '杜波依斯', '莫罗', '洛朗', '西蒙', '米歇尔', '勒菲弗', '勒鲁', '大卫', '贝特朗'],
  },
};

function pickYouthNamePool(country?: string, leagueCode?: string) {
  const c = String(country || '');
  const lg = String(leagueCode || '');
  if (lg.startsWith('GB') || c.includes('英格兰') || c.includes('苏格兰') || c.includes('威尔士') || c.includes('爱尔兰')) return YOUTH_NAMES_BY_COUNTRY.england;
  if (lg.startsWith('ES') || c.includes('西班牙')) return YOUTH_NAMES_BY_COUNTRY.spain;
  if (lg.startsWith('IT') || c.includes('意大利')) return YOUTH_NAMES_BY_COUNTRY.italy;
  if (lg.startsWith('L') || c.includes('德国') || c.includes('奥地利') || c.includes('瑞士')) return YOUTH_NAMES_BY_COUNTRY.germany;
  if (lg.startsWith('FR') || c.includes('法国') || c.includes('比利时')) return YOUTH_NAMES_BY_COUNTRY.france;
  return YOUTH_NAMES_BY_COUNTRY.england;
}

/**
 * Ensures every active Big-5 & 2nd-tier club (and the player's own club) has a realistic U19 youth academy,
 * supplementing clubs where the raw Transfermarkt snapshot had 0 or sparse U19 entries (e.g., Blackpool, Brentford, 2023-2025 intakes).
 */
function ensureClubYouthAcademies(save: any, isSeasonRollover = false): number {
  const season = Number(save.meta?.current_season || 2010);
  const flagKey = `youth_academy_v1_${season}`;
  if (!isSeasonRollover && save[flagKey]) return 0;

  const myCid = Number(save.meta?.player_club_id || 0);
  const activeDivs = new Set<string>([...BIG5_CODES, ...Object.values(SECOND_TIER_MAP)]);
  const targetClubs = (Object.values(save.clubs || {}) as any[]).filter(
    (c) => c && Number(c.club_id) > 0 && (Number(c.club_id) === myCid || activeDivs.has(c.league_code))
  );
  if (!targetClubs.length) {
    save[flagKey] = true;
    return 0;
  }

  const youthByClub = new Map<number, any[]>();
  const intakeThisSeasonByClub = new Map<number, number>();
  let maxPid = 9_200_000;
  for (const p of save.players || []) {
    const pid = Number(p.player_id || 0);
    if (pid > maxPid) maxPid = pid;
    if (p.retired) continue;
    const cid = Number(p.club_id || 0);
    if (p.is_youth) {
      if (!youthByClub.has(cid)) youthByClub.set(cid, []);
      youthByClub.get(cid)!.push(p);
    }
    if (Number(p.youth_entry_season || 0) === season) {
      intakeThisSeasonByClub.set(cid, (intakeThisSeasonByClub.get(cid) || 0) + 1);
    }
  }

  const seed = typeof save.destiny_seed === 'number' ? save.destiny_seed : 123456;
  const POS_BALANCED = ['GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST'];
  let added = 0;

  for (const cl of targetClubs) {
    const cid = Number(cl.club_id);
    const isMy = cid === myCid;
    const existingYouth = youthByClub.get(cid) || [];
    const curCnt = existingYouth.length;
    const curIntake = intakeThisSeasonByClub.get(cid) || 0;

    let toCreate = 0;
    const isInitialSeason = Number(save.meta?.start_season || season) === season;
    if (isSeasonRollover || !isInitialSeason) {
      // Annual summer intake: strictly 3 local 16-17yo graduates for player club (2 for AI),
      // minus any real historical youth already joining this season.
      // Never bulk-refills back to 8 if the player liquidated their U19 squad (anti-farming!).
      if (curCnt < 14) {
        const annualQuota = isMy ? 3 : 2;
        toCreate = Math.max(0, annualQuota - curIntake);
        toCreate = Math.min(toCreate, Math.max(0, 14 - curCnt));
      }
    } else {
      // Initial save creation (first season only): fill missing historical Transfermarkt U19 snapshots to baseline
      const minRoster = isMy ? 8 : 5;
      toCreate = Math.max(0, minRoster - curCnt);
    }
    if (toCreate <= 0) continue;

    const pool = pickYouthNamePool(cl.country, cl.league_code);
    const existingNames = new Set(existingYouth.map((x: any) => x.name));
    const hasGk = existingYouth.some((x: any) => x.pos === 'GK');
    const rep = Number(cl.reputation || 68);
    const repBonus = Math.max(0, Math.round((rep - 66) * 0.22));

    for (let k = 0; k < toCreate; k++) {
      maxPid += 1;
      const u1 = seededUnit(seed + season * 31, maxPid, 7);
      const u2 = seededUnit(seed + season * 31, maxPid, 19);
      const u3 = seededUnit(seed + season * 31, maxPid, 41);

      const posStr = k === 0 && !hasGk ? 'GK' : POS_BALANCED[(cid + k * 3 + Math.floor(u1 * 10)) % POS_BALANCED.length];
      const ageY = isSeasonRollover ? (u2 < 0.65 ? 16 : 17) : (16 + Math.floor(u2 * 3)); // 16..18
      const gemChance = rep >= 84 ? 0.11 : rep >= 76 ? 0.075 : 0.05;
      const isGem = u3 < gemChance;
      const isSolid = !isGem && u3 < gemChance + 0.22;

      const ovr = Math.max(
        48,
        Math.min(64, 49 + repBonus + Math.floor(u1 * 6) + (ageY - 16) * 2 + (isGem ? 3 : 0))
      );
      const pot = isGem
        ? Math.min(91, 82 + Math.floor(u2 * 8) + (rep >= 85 ? 2 : 0))
        : isSolid
        ? Math.min(82, 75 + Math.floor(u2 * 7))
        : Math.max(ovr + 7, Math.min(76, 65 + Math.floor(repBonus * 0.8) + Math.floor(u2 * 9)));

      let pName = '';
      for (let attempt = 0; attempt < 6; attempt++) {
        const fn = pool.fn[(maxPid * 7 + cid + k + attempt * 3) % pool.fn.length];
        const ln = pool.ln[(maxPid * 13 + cid * 5 + k * 2 + attempt * 5) % pool.ln.length];
        const cand = `${fn}·${ln}`;
        if (!existingNames.has(cand)) {
          pName = cand;
          existingNames.add(cand);
          break;
        }
      }
      if (!pName) pName = `${pool.fn[maxPid % pool.fn.length]}·${pool.ln[(maxPid + cid) % pool.ln.length]}`;

      const mv = Math.max(50_000, Math.round((isGem ? 950_000 : isSolid ? 320_000 : 110_000) * (1 + repBonus * 0.12)));
      const yObj: any = {
        player_id: maxPid,
        name: pName,
        en_name: '',
        birth_year: season - ageY,
        pos: posStr,
        height: posStr === 'GK' || posStr === 'CB' ? 185 + (maxPid % 6) : 173 + (maxPid % 10),
        nationality: pool.nat,
        injury_proneness: 5 + (maxPid % 5),
        youth_entry_season: season,
        potential: pot,
        club_id: cid,
        is_youth: 1,
        base_ovr: ovr,
        dynamic_delta: 0,
        ovr,
        pac: Math.min(85, ovr + (['LW', 'RW', 'ST', 'LB', 'RB'].includes(posStr) ? 5 : 1)),
        sho: Math.min(84, ovr + (['ST', 'LW', 'RW', 'AM'].includes(posStr) ? 4 : -6)),
        pas: Math.min(84, ovr + (['CM', 'AM', 'DM'].includes(posStr) ? 4 : -2)),
        dri: Math.min(86, ovr + (['LW', 'RW', 'AM', 'ST'].includes(posStr) ? 4 : -3)),
        def: Math.min(84, ovr + (['CB', 'LB', 'RB', 'DM'].includes(posStr) ? 5 : -10)),
        phy: Math.min(82, ovr - 1),
        d_pac: 0, d_sho: 0, d_pas: 0, d_dri: 0, d_def: 0, d_phy: 0,
        market_value: mv,
        wage: Math.max(1000, Math.round(calcWage(mv, ovr) / 3)),
        contract_until: season + 4,
        fitness: 96,
        morale: 80,
        morale_reason: '俱乐部 U19 青训梯队成员，渴望冲击一线队',
        squad_role: 'prospect',
        injured_days: 0,
        season_injury_days: 0,
        exp_ceiling_delta: 0,
        transfer_listed: 0,
        loan_parent_club_id: 0,
        loan_wage_share: 1.0,
        loan_buy_option: 0,
        loan_until_season: 0,
        individual_focus: '',
        secondary_positions: [],
        position_train: '',
        position_train_progress: 0,
        season_apps: 0,
        season_starts: 0,
        season_goals: 0,
        season_assists: 0,
        season_rating_sum: 0,
        season_rating_cnt: 0,
        retired: 0,
      };
      yObj.secondary_positions = computeSecondaryPositions(yObj);
      initPlayerDestiny(yObj, season, seed);
      save.players.push(yObj);
      added++;
    }
  }

  save[flagKey] = true;
  return added;
}

function ensureCleanLoanStates(save: any): boolean {
  let dirty = false;
  for (const [cidStr, fixedName] of Object.entries(CLUB_NAME_FIXES)) {
    const cl = save.clubs?.[cidStr];
    if (cl && cl.name !== fixedName) {
      cl.name = fixedName;
      dirty = true;
    }
  }
  const season = Number(save.meta?.current_season || 2010);
  for (const p of save.players || []) {
    const parentId = Number(p.loan_parent_club_id || 0);
    if (!parentId) continue;
    const curCid = Number(p.club_id || 0);
    // Repair corrupted / stale loan parent pointing to own club, missing club, or expired past season
    if (parentId < 0 || parentId === curCid || curCid === 0 || !save.clubs?.[String(parentId)] || (Number(p.loan_until_season || 0) > 0 && Number(p.loan_until_season) < season)) {
      p.loan_parent_club_id = 0;
      p.loan_wage_share = 1.0;
      p.loan_buy_option = 0;
      p.loan_until_season = 0;
      dirty = true;
    }
  }
  return dirty;
}

async function ensureFifaCalibratedIfNeeded(save: any): Promise<boolean> {
  if (save.fifa_fused_v1) return false;
  try {
    const season = Math.max(2010, Math.min(2025, Number(save.meta?.current_season || 2010)));
    const [core, snap] = await Promise.all([
      fetchGzipJson('players_core.json.gz'),
      fetchGzipJson(`season_${season}.json.gz`),
    ]);
    const coreMap = new Map<number, any[]>();
    for (const r of core.rows || []) coreMap.set(r[0], r);
    const snapMap = new Map<number, any[]>();
    for (const s of snap || []) snapMap.set(s[0], s);

    for (const p of save.players || []) {
      if (p.retired) continue;
      const cm = coreMap.get(p.player_id);
      if (cm) {
        if (typeof cm[9] === 'number' && cm[9] > 45) p.potential = cm[9];
        if (typeof cm[11] === 'string' && cm[11].trim()) {
          const fifaSec = parseFifaSecondaryPositions(cm, p);
          // Preserve any extra positions the user already trained in Pro Mode
          const merged = Array.from(new Set([...fifaSec, ...(Array.isArray(p.secondary_positions) ? p.secondary_positions : [])])).filter(
            (pos) => pos !== p.pos && pos !== 'GK'
          );
          p.secondary_positions = merged.slice(0, 4);
        }
      }
      const hs = snapMap.get(p.player_id);
      if (hs) {
        // Sync 6-axis FIFA archetype cleanly while preserving the player's current earned dynamic_delta & exp_ceiling_delta
        const diff = Math.round((p.ovr || hs[3]) - hs[3]);
        p.pac = Math.max(25, Math.min(99, hs[4] + Math.round(diff * 0.75) + Math.round(p.d_pac || 0)));
        p.sho = Math.max(25, Math.min(99, hs[5] + Math.round(diff * 0.75) + Math.round(p.d_sho || 0)));
        p.pas = Math.max(25, Math.min(99, hs[6] + Math.round(diff * 0.75) + Math.round(p.d_pas || 0)));
        p.dri = Math.max(25, Math.min(99, hs[7] + Math.round(diff * 0.75) + Math.round(p.d_dri || 0)));
        p.def = Math.max(25, Math.min(99, hs[8] + Math.round(diff * 0.75) + Math.round(p.d_def || 0)));
        p.phy = Math.max(25, Math.min(99, hs[9] + Math.round(diff * 0.75) + Math.round(p.d_phy || 0)));
      }
    }
    save.fifa_fused_v1 = true;
    return true;
  } catch {
    return false;
  }
}

async function ensureSaveIntegrityV2IfNeeded(save: any): Promise<boolean> {
  if (save.save_integrity_v2) return false;
  let dirty = false;
  const season = Number(save.meta?.current_season || 2022);
  const myCid = Number(save.meta?.player_club_id || 0);

  // 1. De-conflict any same-day/back-to-back European vs Domestic fixtures (e.g. UCL Saturday collisions on older saves!)
  if (deconflictEuroFixtures(save.fixtures || [], season, undefined, save.clubs)) {
    dirty = true;
  }

  // 2. Backfill realistic AI season_apps for older saves where AI fixtures were already played before apps tracking was added
  const playedByClub = new Map<number, number>();
  for (const f of save.fixtures || []) {
    if (f.season === season && f.played) {
      playedByClub.set(f.home_club_id, (playedByClub.get(f.home_club_id) || 0) + 1);
      playedByClub.set(f.away_club_id, (playedByClub.get(f.away_club_id) || 0) + 1);
    }
  }
  for (const [cid, games] of playedByClub.entries()) {
    if (cid === myCid || games <= 0) continue;
    const squad = (save.players || [])
      .filter((p: any) => p.club_id === cid && !p.retired && !p.is_youth)
      .sort((a: any, b: any) => b.ovr - a.ovr);
    if (!squad.length) continue;
    const maxApps = squad.reduce((mx: number, p: any) => Math.max(mx, Number(p.season_apps || 0)), 0);
    if (maxApps === 0) {
      squad.slice(0, 11).forEach((p: any) => {
        p.season_apps = games;
        p.season_starts = games;
      });
      squad.slice(11, 16).forEach((p: any) => {
        p.season_apps = Math.max(p.season_apps || 0, Math.min(games, Math.max(1, Math.round(games * 0.6))));
      });
      dirty = true;
    }
    // Guarantee any player who already scored/assisted has apps >= 1
    for (const p of squad) {
      if (((p.season_goals || 0) > 0 || (p.season_assists || 0) > 0) && (p.season_apps || 0) === 0) {
        p.season_apps = Math.min(games, Math.max(1, p.season_goals || 1));
        p.season_starts = Math.max(p.season_starts || 0, 1);
        dirty = true;
      }
    }
  }

  // 3. Repair bloated Tier-2 leagues (>24 teams) on legacy pre-v3 saves (e.g. ES2 having 54 historical teams!)
  try {
    const bloatedSecs = Object.values(SECOND_TIER_MAP).filter((sec) => {
      const cnt = Object.values(save.clubs || {}).filter((c: any) => c.league_code === sec).length;
      return cnt > 24;
    });
    if (bloatedSecs.length > 0) {
      const meta = await fetchGzipJson('meta.json.gz');
      const capped = Math.max(2010, Math.min(2025, season));
      const nextMid = () => ++save.next_match_id;
      for (const sec of bloatedSecs) {
        const histIds = new Set<number>(
          meta.club_seasons.filter((r: any[]) => r[1] === capped && r[2] === sec).map((r: any[]) => Number(r[0]))
        );
        if (save.clubs[String(myCid)]?.league_code === sec) histIds.add(myCid);
        const curSecClubs = (Object.values(save.clubs || {}) as any[]).filter((c) => c.league_code === sec);
        const keepIds = new Set<number>();
        for (const c of curSecClubs) {
          if (histIds.has(c.club_id)) keepIds.add(c.club_id);
        }
        // If season rolled over already, fill up to realistic cap (24 for GB2, 22 for ES2/IT2, 20 for FR2, 18 for L2) by reputation
        const maxCap = sec === 'GB2' ? 24 : sec === 'ES2' || sec === 'IT2' ? 22 : sec === 'FR2' ? 20 : 18;
        if (keepIds.size < Math.min(18, maxCap)) {
          curSecClubs
            .filter((c) => !keepIds.has(c.club_id))
            .sort((a, b) => (b.reputation || 65) - (a.reputation || 65))
            .slice(0, maxCap - keepIds.size)
            .forEach((c) => keepIds.add(c.club_id));
        }
        for (const c of curSecClubs) {
          if (!keepIds.has(c.club_id)) {
            c.league_code = ACTIVE_DIV_FALLBACK[sec] || 'OTHER';
          }
        }
        // Rebuild clean Tier-2 schedule if user isn't actively mid-season in that Tier-2 division (or drop removed clubs' fixtures)
        const secPlayedCount = (save.fixtures || []).filter((f: any) => f.season === season && f.competition === sec && f.played).length;
        if (secPlayedCount <= 12 && save.clubs[String(myCid)]?.league_code !== sec) {
          save.fixtures = (save.fixtures || []).filter((f: any) => !(f.season === season && f.competition === sec));
          save.fixtures.push(...generateBerger(Array.from(keepIds), season, sec, nextMid));
        } else {
          save.fixtures = (save.fixtures || []).filter(
            (f: any) => !(f.season === season && f.competition === sec && (!keepIds.has(f.home_club_id) || !keepIds.has(f.away_club_id)))
          );
        }
        dirty = true;
      }
    }
  } catch {
    // Non-fatal
  }

  save.save_integrity_v2 = true;
  return dirty || true;
}

async function ensureRealEuroScheduleIfNeeded(save: any): Promise<boolean> {
  await ensureEuroCalendarsLoaded();
  if (save.euro_real_dates_v1) return false;
  const season = Number(save.meta?.current_season || 2022);
  const curDate = String(save.meta?.current_date || `${season}-07-01`);
  let dirty = false;

  // 0. Snap any synthetic 38-date Berger league rounds (e.g. legacy ES1/IT1 saves) off Tue/Wed/Thu onto Saturdays so UEFA dates stay exact
  for (const lg of BIG5_CODES) {
    const lgFix = (save.fixtures || []).filter((f: any) => f.season === season && f.competition === lg);
    if (!lgFix.length) continue;
    const uniqDates = Array.from(new Set<string>(lgFix.map((f: any) => String(f.match_date)))).sort();
    const mwCnt = uniqDates.filter((d) => { const w = dayOfWeek(d); return w >= 2 && w <= 4; }).length;
    if (uniqDates.length <= 40 && mwCnt >= 6) {
      const used = new Set<string>(lgFix.filter((f: any) => f.played).map((f: any) => String(f.match_date)));
      const dMap = new Map<string, string>();
      for (const d of uniqDates) {
        if (used.has(d) || d <= curDate) { used.add(d); dMap.set(d, d); continue; }
        let off = 6 - dayOfWeek(d);
        if (off > 3) off -= 7;
        if (off < -3) off += 7;
        let cand = addDays(d, off);
        if (cand <= curDate) cand = addDays(cand, 7);
        let guard = 0;
        while (guard++ < 8 && (used.has(cand) || used.has(addDays(cand, -1)) || used.has(addDays(cand, 1)))) {
          cand = addDays(cand, 7);
        }
        used.add(cand);
        dMap.set(d, cand);
      }
      for (const f of lgFix) {
        if (f.played) continue;
        const mapped = dMap.get(String(f.match_date));
        if (mapped && mapped !== f.match_date) {
          f.match_date = mapped;
          dirty = true;
        }
      }
    }
  }

  for (const comp of EURO_COMPS) {
    const compFix = (save.fixtures || []).filter((f: any) => f.season === season && f.competition === comp);
    if (!compFix.length) continue;
    const anyPlayed = compFix.some((f: any) => f.played);
    const realCal = getRealEuroDates(season, comp);

    if (!anyPlayed) {
      // If group stage hasn't kicked off yet, check for legacy same-nation group clashes & re-draw cleanly with real UEFA dates!
      const groups = computeEuroGroups(save, comp, season);
      const hasSameNation = ['A', 'B', 'C', 'D'].some((gn) => {
        const rows = groups[gn] || [];
        const lgs = rows.map((r: any) => r.league_code);
        return new Set(lgs).size < lgs.length;
      });
      if (hasSameNation) {
        const clubIds: number[] = Array.from(new Set<number>(compFix.flatMap((f: any) => [Number(f.home_club_id), Number(f.away_club_id)])));
        if (clubIds.length === 16) {
          save.fixtures = save.fixtures.filter((f: any) => !(f.season === season && f.competition === comp));
          const nextMid = () => ++save.next_match_id;
          save.fixtures.push(...generateEuroGroups(clubIds, season, comp, nextMid, save.clubs));
          dirty = true;
          continue;
        }
      }
    }

    // Apply exact real historical UEFA dates to all unplayed matches in this competition
    for (const f of compFix) {
      if (f.played) continue;
      if (f.round_num >= 1 && f.round_num <= 6 && realCal.g[f.round_num - 1]) {
        const target = realCal.g[f.round_num - 1];
        if (target >= curDate && f.match_date !== target) {
          f.match_date = target;
          dirty = true;
        }
      } else if (f.round_num >= 7 && f.round_num <= 9 && realCal.ko[f.round_num]) {
        const target = realCal.ko[f.round_num];
        if (target >= curDate && f.match_date !== target) {
          f.match_date = target;
          dirty = true;
        }
      }
    }
  }

  const minDate = save.meta?.current_date ? String(save.meta.current_date) : undefined;
  if (deconflictEuroFixtures(save.fixtures || [], season, minDate, save.clubs)) dirty = true;
  save.euro_real_dates_v1 = true;
  return dirty || true;
}

async function ensurePyramidV1IfNeeded(save: any): Promise<boolean> {
  if (save.pyramid_v1) return false;
  try {
    const meta = await fetchGzipJson('meta.json.gz');
    const season = Number(save.meta?.current_season || 2022);
    assignExactPyramidTiers(save.clubs || {}, save.players || [], season, meta);
    if (!Array.isArray(save.pyramid_history)) save.pyramid_history = [];
    save.pyramid_v1 = true;
    return true;
  } catch {
    return false;
  }
}

function validateSavePayload(parsed: any): { ok: true } | { ok: false; reason: string } {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, reason: '存档文件格式无效：根结构必须为 JSON 对象' };
  }
  const validDate = (value: any) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  const missing: string[] = [];
  const meta = parsed.meta;
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) {
    missing.push('基础元数据（meta）');
  } else {
    const season = Number(meta.current_season);
    if (!Number.isFinite(season) || season < 2010 || season > 2150) missing.push('当前赛季（meta.current_season）');
    if (!validDate(meta.current_date)) missing.push('当前日期（meta.current_date）');
    if (meta.player_club_id === undefined || meta.player_club_id === null || String(meta.player_club_id).trim() === '') {
      missing.push('执教俱乐部标识（meta.player_club_id）');
    }
  }
  if (!parsed.clubs || typeof parsed.clubs !== 'object' || Array.isArray(parsed.clubs) || Object.keys(parsed.clubs).length === 0) {
    missing.push('俱乐部数据（clubs）');
  } else if (meta && meta.player_club_id !== undefined) {
    const myClub = parsed.clubs[String(meta.player_club_id)];
    if (!myClub || typeof myClub !== 'object' || !myClub.name || !myClub.league_code) {
      missing.push(`执教俱乐部记录（clubs[${meta.player_club_id}]）`);
    }
  }
  if (!Array.isArray(parsed.players) || parsed.players.length === 0) {
    missing.push('球员名单（players）');
  } else {
    if (parsed.players.some((p: any) => !p || typeof p !== 'object' || !Number.isSafeInteger(p.player_id) || !Number.isSafeInteger(p.club_id) || !Number.isFinite(p.ovr) || !Number.isFinite(p.wage) || !Number.isFinite(p.birth_year)) || new Set(parsed.players.map((p: any) => p?.player_id)).size !== parsed.players.length) {
      missing.push('有效球员字段（players[].player_id / club_id）');
    }
  }
  if (!Array.isArray(parsed.fixtures) || parsed.fixtures.length === 0) {
    missing.push('赛程数据（fixtures）');
  } else {
    if (parsed.fixtures.some((f: any) => !f || typeof f !== 'object' || !validDate(f.match_date) || !Number.isSafeInteger(f.match_id) || !parsed.clubs?.[String(f.home_club_id)] || !parsed.clubs?.[String(f.away_club_id)] || f.home_club_id === f.away_club_id || !f.competition || !Number.isInteger(f.home_goals) || f.home_goals < 0 || !Number.isInteger(f.away_goals) || f.away_goals < 0) || new Set(parsed.fixtures.map((f: any) => f?.match_id)).size !== parsed.fixtures.length) {
      missing.push('有效赛程字段（fixtures[].match_date / home_club_id / away_club_id / competition）');
    }
  }
  if (!Array.isArray(parsed.inbox)) missing.push('消息数据（inbox）');
  if (!Array.isArray(parsed.transfers)) missing.push('转会记录（transfers）');
  if (!Array.isArray(parsed.transfer_offers)) missing.push('转会报价（transfer_offers）');
  if (!Array.isArray(parsed.finance_history)) missing.push('财政历史（finance_history）');
  if (parsed.clubs && Object.values(parsed.clubs).some((c: any) => !c || typeof c !== 'object' || !Number.isSafeInteger(c.club_id) || !c.name || !Number.isFinite(c.balance) || !Number.isFinite(c.transfer_budget))) missing.push('有效俱乐部与财政数据');
  if (parsed.training_plan != null && (typeof parsed.training_plan !== 'object' || Array.isArray(parsed.training_plan))) missing.push('训练计划');
  for (const key of ['inbox', 'transfers', 'transfer_offers', 'finance_history']) {
    if (Array.isArray(parsed[key]) && parsed[key].some((v: any) => !v || typeof v !== 'object' || Array.isArray(v))) missing.push(`${key}记录`);
  }
  if (missing.length > 0) {
    return {
      ok: false,
      reason: `存档文件不完整或已损坏，缺少关键数据：${missing.join('、')}`,
    };
  }
  // Optional fields absent from legacy saves have safe defaults; malformed records are never persisted.
  parsed.training_plan = { team_focus: 'balanced', intensity: 'normal', coach_level: 3, ...parsed.training_plan };
  parsed.next_match_id = Math.max(Number(parsed.next_match_id) || 0, ...parsed.fixtures.map((f: any) => f.match_id));
  return { ok: true };
}

async function loadSave(saveId: string): Promise<any> {
  const cloudMeta = getCachedCloudMeta(saveId);
  if (saveCache.has(saveId)) {
    const cached = saveCache.get(saveId);
    // If another device pushed a strictly newer version to Supabase Cloud, pull it transparently!
    if (cloudMeta && cloudMeta.updated_at_ms > Number(cached.updated_at || 0) + 1500) {
      const remote = await downloadCloudSave(saveId);
      if (remote && validateSavePayload(remote).ok) {
        saveCache.set(saveId, remote);
        await idbPutSave(remote);
        return loadSave(saveId);
      }
    }
    const cachedCheck = validateSavePayload(cached);
    if (!cachedCheck.ok) {
      saveCache.delete(saveId);
      throw new Error(cachedCheck.reason);
    }
    if (!cached.zh_localized_v1) await localizeSaveIfNeeded(cached);
    const b1 = ensureSecondaryCupIfNeeded(cached);
    const b2 = await enrichGlobalLeaguesIfNeeded(cached);
    const b3 = ensureAiClubTacticsIfNeeded(cached);
    const b4 = await cleanSaveNationalitiesIfNeeded(cached);
    const b5 = ensurePlayerDestiniesIfNeeded(cached);
    const b6 = ensurePlayerMultiPosIfNeeded(cached);
    const b7 = ensureSimplifiedNamesIfNeeded(cached);
    const b8 = ensureCuratedLegendsIfNeeded(cached);
    const b9 = ensureCleanLoanStates(cached);
    const b10 = ensureClubYouthAcademies(cached, false) > 0;
    const b11 = await ensureFifaCalibratedIfNeeded(cached);
    const b12 = await ensureSaveIntegrityV2IfNeeded(cached);
    const b13 = await ensureRealEuroScheduleIfNeeded(cached);
    const b14 = await ensurePyramidV1IfNeeded(cached);
    const b15 = ensureScheduleDatetimeV1IfNeeded(cached);
    assignDefaultSquadRoles(cached, Number(cached.meta.player_club_id));
    if (b1 || b2 || b3 || b4 || b5 || b6 || b7 || b8 || b9 || b10 || b11 || b12 || b13 || b14 || b15) await persistSave(cached);
    return cached;
  }
  let s = await idbGetSave(saveId);
  // Pull from Supabase Cloud if missing locally OR if cloud has a strictly newer version!
  if (!s || (cloudMeta && cloudMeta.updated_at_ms > Number(s.updated_at || 0) + 1500)) {
    const remote = await downloadCloudSave(saveId);
    if (remote && validateSavePayload(remote).ok) {
      s = remote;
      await idbPutSave(s);
    }
  }
  if (!s) throw new Error(`未找到存档（${saveId}），可能已被删除或尚未同步完成`);
  const validCheck = validateSavePayload(s);
  if (!validCheck.ok) {
    throw new Error(validCheck.reason);
  }
  saveCache.set(saveId, s);
  if (!s.zh_localized_v1) await localizeSaveIfNeeded(s);
  const b1 = ensureSecondaryCupIfNeeded(s);
  const b2 = await enrichGlobalLeaguesIfNeeded(s);
  const b3 = ensureAiClubTacticsIfNeeded(s);
  const b4 = await cleanSaveNationalitiesIfNeeded(s);
  const b5 = ensurePlayerDestiniesIfNeeded(s);
  const b6 = ensurePlayerMultiPosIfNeeded(s);
  const b7 = ensureSimplifiedNamesIfNeeded(s);
  const b8 = ensureCuratedLegendsIfNeeded(s);
  const b9 = ensureCleanLoanStates(s);
  const b10 = ensureClubYouthAcademies(s, false) > 0;
  const b11 = await ensureFifaCalibratedIfNeeded(s);
  const b12 = await ensureSaveIntegrityV2IfNeeded(s);
  const b13 = await ensureRealEuroScheduleIfNeeded(s);
  const b14 = await ensurePyramidV1IfNeeded(s);
  const b15 = ensureScheduleDatetimeV1IfNeeded(s);
  assignDefaultSquadRoles(s, Number(s.meta.player_club_id));
  if (b1 || b2 || b3 || b4 || b5 || b6 || b7 || b8 || b9 || b10 || b11 || b12 || b13 || b14 || b15) await persistSave(s);
  return s;
}

async function persistSave(save: any, immediateCloud = false): Promise<void> {
  save.updated_at = Math.max(Date.now(), Number(save.updated_at || 0) + 1);
  saveCache.set(save.save_id, save);
  await idbPutSave(save);
  if (immediateCloud) {
    await scheduleCloudUpload(save, true);
  } else {
    void scheduleCloudUpload(save, false);
  }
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

function getDaysToNextClubMatch(save: any, clubId: number, curDate: string, excludeMatchId = -1): number {
  const season = Number(save.meta.current_season);
  let bestDate = '';
  for (const f of save.fixtures) {
    if (f.season !== season || f.played || f.match_id === excludeMatchId) continue;
    if (f.home_club_id !== clubId && f.away_club_id !== clubId) continue;
    if (f.match_date <= curDate) continue;
    if (!bestDate || f.match_date < bestDate) bestDate = f.match_date;
  }
  if (!bestDate) return 7;
  const d0 = new Date(`${curDate}T00:00:00Z`).getTime();
  const d1 = new Date(`${bestDate}T00:00:00Z`).getTime();
  return Math.max(1, Math.min(14, Math.round((d1 - d0) / 86_400_000)));
}

function pickProjectedLineupForFormation(save: any, clubId: number, formation: string, tactics: any) {
  const squad = save.players.filter((p: any) => p.club_id === clubId && !p.retired);
  const byId = new Map<number, any>(squad.map((p: any) => [p.player_id, p]));
  const picked = autoPickLineup(squad, formation);
  return {
    formation,
    tactics,
    starters: picked.starters.map((id) => byId.get(id)).filter(Boolean),
    bench: picked.bench.map((id) => byId.get(id)).filter(Boolean),
  };
}

function aiAutoManageLineup(
  save: any,
  clubId: number,
  opts?: { formationOverride?: string; tacticsOverride?: any; rotationLevel?: 0 | 1 | 2; persist?: boolean }
) {
  const club = save.clubs[String(clubId)];
  if (!club) return ensureClubLineup(save, clubId);
  const formation = opts?.formationOverride || club.formation || '4-3-3';
  const tactics = opts?.tacticsOverride || club.tactics || { mentality: 0, pressing: 1, tempo: 1, width: 1 };
  const rotationLevel = opts?.rotationLevel ?? 0;
  const persist = opts?.persist ?? true;
  const squad = save.players.filter((p: any) => p.club_id === clubId && !p.retired);
  const byId = new Map<number, any>(squad.map((p: any) => [p.player_id, p]));

  // Identify top core outfield stars for strategic early-cup rotation
  const topStarIds = new Set<number>();
  if (rotationLevel === 2) {
    squad
      .filter((p: any) => !p.is_youth && !p.injured_days && p.pos !== 'GK')
      .sort((a: any, b: any) => b.ovr - a.ovr)
      .slice(0, 4)
      .forEach((p: any) => topStarIds.add(p.player_id));
  }

  // Realistic fatigue, morale & schedule-aware rotation
  const weighted = squad.map((p: any) => {
    const f = p.fitness ?? 95;
    const m = p.morale ?? 75;
    let fitW = f < 60 ? 0.78 : f < 72 ? 0.89 : f < 80 ? 0.96 : 1.0;
    if (rotationLevel === 1 && f < 82) fitW *= 0.91;
    if (rotationLevel === 2 && topStarIds.has(p.player_id)) fitW *= 0.86;
    const morW = m < 45 ? 0.94 : m >= 85 ? 1.02 : 1.0;
    return {
      ...p,
      ovr: p.injured_days > 0 ? 1 : Math.round(p.ovr * fitW * morW),
    };
  });
  const picked = autoPickLineup(weighted, formation);
  if (persist) {
    club.lineup = { starters: picked.starters, bench: picked.bench };
    return ensureClubLineup(save, clubId);
  }
  return {
    formation,
    tactics,
    starters: picked.starters.map((id) => byId.get(id)).filter(Boolean),
    bench: picked.bench.map((id) => byId.get(id)).filter(Boolean),
  };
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

function getKnockoutWinnerId(m: any): number {
  if (m.home_goals > m.away_goals) return m.home_club_id;
  if (m.away_goals > m.home_goals) return m.away_club_id;
  if (m.penalties && m.penalties.home !== m.penalties.away) {
    return m.penalties.home > m.penalties.away ? m.home_club_id : m.away_club_id;
  }
  return m.home_club_id;
}

function findFirstLeg(save: any, m: any): any {
  return (save.fixtures || []).find((f: any) => f.season === m.season && f.competition === m.competition && f.leg === 1 && f.tie_idx === m.tie_idx && f.home_club_id === m.away_club_id && f.away_club_id === m.home_club_id && (f.round_num === m.round_num || f.round_num === m.round_num - 1));
}

function resolveTwoLegIfNeeded(save: any, m: any) {
  if (m.leg !== 2 || m.tie_idx === undefined) return;
  const leg1 = findFirstLeg(save, m);
  if (!leg1 || !leg1.played) return;
  const aggHome = Number(m.home_goals || 0) + Number(leg1.away_goals || 0);
  const aggAway = Number(m.away_goals || 0) + Number(leg1.home_goals || 0);
  m.agg_home = aggHome;
  m.agg_away = aggAway;
  if (aggHome !== aggAway) {
    m.penalties = null;
  } else if (!m.penalties || m.penalties.home === m.penalties.away) {
    let hp = 3 + Math.floor(Math.random() * 3);
    let ap = 3 + Math.floor(Math.random() * 3);
    while (hp === ap) {
      hp += Math.random() < 0.5 ? 1 : 0;
      ap += Math.random() < 0.5 ? 1 : 0;
    }
    m.penalties = { home: hp, away: ap };
  }
}

function getTwoLegWinnerId(save: any, leg2: any): number {
  resolveTwoLegIfNeeded(save, leg2);
  if (typeof leg2.agg_home === 'number' && typeof leg2.agg_away === 'number') {
    if (leg2.agg_home > leg2.agg_away) return leg2.home_club_id;
    if (leg2.agg_away > leg2.agg_home) return leg2.away_club_id;
    if (leg2.penalties) return leg2.penalties.home > leg2.penalties.away ? leg2.home_club_id : leg2.away_club_id;
  }
  return getKnockoutWinnerId(leg2);
}

// Legacy saves used a single playoff at round 9, followed by R16=10 and final=13.
function hasLegacySinglePlayoff(matches: any[]): boolean {
  return matches.some((f: any) => f.group_name === 'LEAGUE') && matches.some((f: any) => f.round_num === 9 && !f.leg);
}

function addEuroTie(save: any, season: number, comp: string, round: number, label: string, date: string, h: number, a: number, final = false) {
  const tie = `${round}:${h}:${a}`;
  for (const leg of final ? [0] : [1, 2]) {
    save.fixtures.push({ match_id: ++save.next_match_id, season, competition: comp,
      round_num: round, round_label: `${EURO_META[comp].name} ${label}${leg ? (leg === 1 ? ' 首回合' : ' 次回合') : ''}`,
      match_date: leg === 2 ? addDays(date, 7) : date,
      home_club_id: leg === 2 ? a : h, away_club_id: leg === 2 ? h : a,
      ...(leg ? { leg, tie_idx: tie } : {}),
      is_knockout: leg === 1 ? 0 : 1, played: 0, home_goals: 0, away_goals: 0, scorers: [],
    });
  }
}

function advanceKnockoutIfReady(save: any, season: number, comp: string) {
  const compMatches = save.fixtures.filter((f: any) => f.season === season && f.competition === comp && !f.old_country_cup);
  if (!compMatches.length) return;

  // European Competitions:
  // 1) 2024/25+ 36-team UCL League Phase:
  //    1..8 = League Phase -> 9 = Playoff Leg 1 & 10 = Playoff Leg 2 (two-legged [9-24]) -> 11 = R16 -> 12 = QF -> 13 = SF -> 14 = Final
  // 2) 32-team 8-group UCL: 1..6 = Group -> 7 = R16 -> 8 = QF -> 9 = SF -> 10 = Final
  // 3) 16-team 4-group UEL/UECL/legacy UCL: 1..6 = Group -> 7 = QF -> 8 = SF -> 9 = Final
  if (EURO_META[comp]) {
    const isLeaguePhase = compMatches.some((f: any) => f.group_name === 'LEAGUE');
    const isEightGroup = !isLeaguePhase && compMatches.some((f: any) => ['E', 'F', 'G', 'H'].includes(f.group_name));
    const legacySingle = hasLegacySinglePlayoff(compMatches);
    const finalRoundNum = isLeaguePhase ? (legacySingle ? 13 : 14) : isEightGroup ? 10 : 9;
    const maxR = Math.max(...compMatches.map((f: any) => f.round_num));
    if (maxR >= finalRoundNum) return;
    const meta = EURO_META[comp];

    if (legacySingle) {
      const cur = compMatches.filter((f: any) => f.round_num === maxR);
      if (cur.some((f: any) => !f.played)) return;
      const winners = cur.filter((f: any) => f.leg !== 1).map((f: any) => f.leg === 2 ? getTwoLegWinnerId(save, f) : getKnockoutWinnerId(f));
      const dates = getUclLeaguePhaseDates(season);
      const next = maxR + 1;
      const pairs: number[][] = maxR === 9
        ? computeEuroLeaguePhase(save, comp, season).slice(0, 8).map((r: any, i: number) => [winners[7 - i], r.club_id])
        : Array.from({ length: winners.length / 2 }, (_, i) => [winners[i * 2], winners[i * 2 + 1]]);
      const date = ({ 10: dates.r16, 11: dates.qf, 12: dates.sf, 13: dates.final } as Record<number, string>)[next];
      for (const [h, a] of pairs) {
        if (!h || !a) continue;
        addEuroTie(save, season, comp, next, next === 13 ? '决赛' : next === 12 ? '半决赛' : next === 11 ? '1/4决赛' : '1/8决赛', date > save.meta.current_date ? date : addDays(save.meta.current_date, 7), h, a, next === 13);
      }
      return;
    }

    if (isLeaguePhase) {
      const lpDates = getUclLeaguePhaseDates(season, comp);
      const koDateMap: Record<number, string> = {
        9: lpDates.playoff1,
        10: lpDates.playoff2,
        11: lpDates.r16,
        12: lpDates.qf,
        13: lpDates.sf,
        14: lpDates.final,
      };
      // MD1..MD8 complete -> generate TWO-LEGGED Knockout Phase Playoffs (Round 9 Leg 1 + Round 10 Leg 2)
      if (maxR <= 8) {
        if (compMatches.some((f: any) => f.round_num <= 8 && !f.played)) return;
        const table = computeEuroLeaguePhase(save, comp, season);
        if (table.length < 24) return;
        for (const r of table.slice(0, 8)) {
          const cl = save.clubs[String(r.club_id)];
          if (cl) { cl.euro_comp = comp; cl.euro_stage = 'R16'; if (comp === 'UCL') cl.ucl_status = 'R16'; }
        }
        let dLeg1 = koDateMap[9];
        if (dLeg1 <= save.meta.current_date) dLeg1 = addDays(save.meta.current_date, 5);
        let dLeg2 = koDateMap[10];
        if (dLeg2 <= dLeg1) dLeg2 = addDays(dLeg1, 7);
        for (let k = 0; k < 8; k++) {
          const seeded = table[8 + k].club_id;    // Ranks 9..16 (home in Leg 2)
          const unseeded = table[23 - k].club_id; // Ranks 24..17 (home in Leg 1)
          for (const id of [seeded, unseeded]) {
            const cl = save.clubs[String(id)];
            if (cl) { cl.euro_comp = comp; cl.euro_stage = 'PLAYOFF'; if (comp === 'UCL') cl.ucl_status = 'PLAYOFF'; }
          }
          // Leg 1 (unseeded home, no penalties)
          save.next_match_id += 1;
          save.fixtures.push({
            match_id: save.next_match_id, season, competition: comp,
            round_label: `${meta.name} 淘汰赛附加赛 首回合`,
            round_num: 9, leg: 1, tie_idx: k,
            match_date: dLeg1, home_club_id: unseeded, away_club_id: seeded,
            is_knockout: 0, played: 0, home_goals: 0, away_goals: 0, scorers: [],
          });
          // Leg 2 (seeded home, decided on two-leg aggregate!)
          save.next_match_id += 1;
          save.fixtures.push({
            match_id: save.next_match_id, season, competition: comp,
            round_label: `${meta.name} 淘汰赛附加赛 次回合`,
            round_num: 10, leg: 2, tie_idx: k,
            match_date: dLeg2, home_club_id: seeded, away_club_id: unseeded,
            is_knockout: 1, played: 0, home_goals: 0, away_goals: 0, scorers: [],
          });
        }
        return;
      }
      // Wait for BOTH Playoff legs (9 & 10) to complete -> generate Round 11 (1/8决赛)
      if (maxR === 9 || maxR === 10) {
        const poLeg1 = compMatches.filter((f: any) => f.round_num === 9);
        const poLeg2 = compMatches.filter((f: any) => f.round_num === 10).sort((a: any, b: any) => (a.tie_idx ?? 0) - (b.tie_idx ?? 0));
        if (poLeg1.some((f: any) => !f.played) || poLeg2.length < 8 || poLeg2.some((f: any) => !f.played)) return;
        const poWinners = poLeg2.map((m: any) => getTwoLegWinnerId(save, m));
        const table = computeEuroLeaguePhase(save, comp, season);
        const top8 = table.slice(0, 8).map((r: any) => r.club_id);
        if (top8.length < 8 || poWinners.length < 8) return;
        let rdate = koDateMap[11];
        if (rdate <= save.meta.current_date) rdate = addDays(save.meta.current_date, 7);
        for (let i = 0; i < 8; i++) {
          const h = top8[i];
          const a = poWinners[7 - i];
          for (const id of [h, a]) {
            const cl = save.clubs[String(id)];
            if (cl) { cl.euro_comp = comp; cl.euro_stage = 'R16'; if (comp === 'UCL') cl.ucl_status = 'R16'; }
          }
          addEuroTie(save, season, comp, 11, '1/8决赛', rdate, a, h);
        }
        return;
      }
      // Rounds 11 (R16) -> 12 (QF) -> 13 (SF) -> 14 (Final)
      const curRound = compMatches.filter((f: any) => f.round_num === maxR);
      if (curRound.some((f: any) => !f.played)) return;
      const winners = curRound.filter((m: any) => m.leg !== 1).map((m: any) => m.leg === 2 ? getTwoLegWinnerId(save, m) : getKnockoutWinnerId(m));
      if (winners.length < 2) return;
      const nextR = maxR + 1;
      const stageLabel = nextR === 14 ? '决赛' : nextR === 13 ? '半决赛' : '1/4决赛';
      const stageCode = nextR === 14 ? 'FINAL' : nextR === 13 ? 'SF' : 'QF';
      let rdate = koDateMap[nextR] || `${season + 1}-05-30`;
      if (rdate <= save.meta.current_date) rdate = addDays(save.meta.current_date, 10);
      for (const wid of winners) {
        const cl = save.clubs[String(wid)];
        if (cl) { cl.euro_comp = comp; cl.euro_stage = stageCode; if (comp === 'UCL') cl.ucl_status = stageCode; }
      }
      for (let i = 0; i < winners.length - 1; i += 2) {
        addEuroTie(save, season, comp, nextR, stageLabel, rdate, winners[i], winners[i + 1], nextR === finalRoundNum);
      }
      return;
    }

    const realCal = getRealEuroDates(season, comp);
    const koDates: Record<number, string> = isEightGroup
      ? { 7: realCal.r16, 8: realCal.ko[7], 9: realCal.ko[8], 10: realCal.ko[9] }
      : realCal.ko;

    if (maxR <= 6) {
      const groupPending = compMatches.some((f: any) => f.round_num <= 6 && !f.played);
      if (groupPending) return;
      const groups = computeEuroGroups(save, comp, season);
      const pairs: [number, number][] = [];
      const pairLetters: [string, string][] = isEightGroup
        ? [['A', 'B'], ['C', 'D'], ['E', 'F'], ['G', 'H']]
        : [['A', 'B'], ['C', 'D']];
      for (const [g1, g2] of pairLetters) {
        if (groups[g1]?.length >= 2 && groups[g2]?.length >= 2) {
          pairs.push([groups[g1][0].club_id, groups[g2][1].club_id]);
          pairs.push([groups[g2][0].club_id, groups[g1][1].club_id]);
        }
      }
      const stageLabel = isEightGroup ? '1/8决赛' : '1/4决赛';
      const stageCode = isEightGroup ? 'R16' : 'QF';
      let rdate = koDates[7];
      if (rdate <= save.meta.current_date) rdate = addDays(save.meta.current_date, 10);
      for (const [h, a] of pairs) {
        for (const id of [h, a]) {
          const cl = save.clubs[String(id)];
          if (cl) {
            cl.euro_comp = comp;
            cl.euro_stage = stageCode;
            if (comp === 'UCL') cl.ucl_status = stageCode;
          }
        }
        addEuroTie(save, season, comp, 7, stageLabel, rdate, a, h);
      }
      return;
    }

    // Knockout progression: 32-team (7=R16->8=QF->9=SF->10=Final) or 16-team (7=QF->8=SF->9=Final)
    const curRound = compMatches.filter((f: any) => f.round_num === maxR);
    if (curRound.some((f: any) => !f.played)) return;
    const winners = curRound.filter((m: any) => m.leg !== 1).map((m: any) => m.leg === 2 ? getTwoLegWinnerId(save, m) : getKnockoutWinnerId(m));
    if (winners.length < 2) return;
    const nextR = maxR + 1;
    const stageLabel =
      nextR === finalRoundNum
        ? '决赛'
        : nextR === finalRoundNum - 1
        ? '半决赛'
        : '1/4决赛';
    const stageCode =
      nextR === finalRoundNum
        ? 'FINAL'
        : nextR === finalRoundNum - 1
        ? 'SF'
        : 'QF';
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
      addEuroTie(save, season, comp, nextR, stageLabel, rdate, winners[i], winners[i + 1], nextR === finalRoundNum);
    }
    return;
  }

  // Domestic Cup & League/Super Cup: progress EACH country's bracket independently!
  const myCid = Number(save.meta.player_club_id);
  const defaultCountry = getCountryPrefixForCup(save.clubs[String(myCid)]?.league_code || 'GB1');
  const byCountry = new Map<string, any[]>();
  for (const f of compMatches) {
    const cc = f.cup_country || defaultCountry;
    const arr = byCountry.get(cc);
    if (arr) arr.push(f);
    else byCountry.set(cc, [f]);
  }
  const stageNames: Record<number, string> = { 2: '8强', 3: '半决赛', 4: '决赛' };
  const isLcup = comp === 'LCUP';

  for (const [cc, ccMatches] of byCountry.entries()) {
    const maxR = Math.max(...ccMatches.map((f: any) => f.round_num));
    if (maxR >= 4) continue;
    const curRound = ccMatches.filter((f: any) => f.round_num === maxR);
    if (curRound.some((f: any) => !f.played)) continue;

    const winners = curRound.filter((m: any) => m.leg !== 1).map((m: any) => m.leg === 2 ? getTwoLegWinnerId(save, m) : getKnockoutWinnerId(m));
    if (winners.length < 2) continue;
    const nextR = maxR + 1;
    const countryLg = CUP_COUNTRY_TOP_LG[cc] || save.clubs[String(myCid)]?.league_code || 'GB1';
    const secCfg = getSecondaryCupConfig(countryLg, season);
    const cupTitle = isLcup ? (secCfg?.name || '联赛杯') : (CUP_NAMES[countryLg] || '国内杯赛');
    const dates: Record<number, string> = isLcup
      ? (secCfg?.dates || { 2: `${season}-12-18`, 3: `${season + 1}-01-14`, 4: `${season + 1}-02-26` })
      : getMainCupDates(countryLg, season);
    let rdate = dates[nextR] || `${season + 1}-05-25`;
    if (rdate <= save.meta.current_date) rdate = addDays(save.meta.current_date, 10);

    for (let i = 0; i < winners.length - 1; i += 2) {
      save.next_match_id += 1;
      save.fixtures.push({
        match_id: save.next_match_id,
        season,
        competition: comp,
        cup_country: cc,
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
}

function finishSeasonFixtures(save: any, season: number, stopForClub?: number) {
  const ovr = new Map<number, number>(), roster = new Map<number, any>();
  for (let pass = 0; pass < 20; pass++) {
    advanceAllCups(save, season);
    const pending = save.fixtures.filter((f: any) => f.season === season && !f.played).sort((a: any, b: any) => a.match_date.localeCompare(b.match_date) || (a.leg || 0) - (b.leg || 0));
    if (!pending.length || (stopForClub !== undefined && pending.some((f: any) => f.home_club_id === stopForClub || f.away_club_id === stopForClub))) return;
    for (const f of pending) simAiFixture(save, f, ovr, roster);
  }
  throw new Error('杯赛推进未能收敛，请导出存档进行检查');
}

function advanceAllCups(save: any, season: number) {
  const prevLen = save.fixtures.length;
  advanceKnockoutIfReady(save, season, 'UCL');
  advanceKnockoutIfReady(save, season, 'UEL');
  advanceKnockoutIfReady(save, season, 'UECL');
  advanceKnockoutIfReady(save, season, 'CUP');
  advanceKnockoutIfReady(save, season, 'LCUP');
  if (save.fixtures.length > prevLen) {
    const minDate = save.meta?.current_date ? addDays(String(save.meta.current_date), 1) : undefined;
    splitUclTueWed(save.fixtures || [], season);
    deconflictEuroFixtures(save.fixtures || [], season, minDate, save.clubs);
  }
}

function recordFinalTrophy(save: any, m: any) {
  if (m.old_country_cup) return;
  const isEuro = Boolean(EURO_META[m.competition]);
  const isLeaguePhase = isEuro && (save.fixtures || []).some((f: any) => f.season === m.season && f.competition === m.competition && f.group_name === 'LEAGUE');
  const isEightGroup = isEuro && !isLeaguePhase && (save.fixtures || []).some((f: any) => f.season === m.season && f.competition === m.competition && ['E', 'F', 'G', 'H'].includes(f.group_name));
  const finalRound = isEuro ? (isLeaguePhase ? (hasLegacySinglePlayoff(save.fixtures.filter((f: any) => f.season === m.season && f.competition === m.competition)) ? 13 : 14) : isEightGroup ? 10 : 9) : 4;
  if (m.round_num !== finalRound || m.trophy_recorded) return;
  m.trophy_recorded = true;
  const winnerId = getKnockoutWinnerId(m);
  const loserId = winnerId === m.home_club_id ? m.away_club_id : m.home_club_id;
  const wClub = save.clubs[String(winnerId)];
  const lClub = save.clubs[String(loserId)];
  if (!wClub) return;

  if (isEuro) {
    const meta = EURO_META[m.competition];
    wClub.euro_comp = m.competition;
    wClub.euro_stage = 'WINNER';
    // European stage prizes are paid once at season settlement.
    wClub.euro_prize_settlement_v2 = true;
    if (lClub) {
      lClub.euro_comp = m.competition;
      lClub.euro_stage = 'RUNNER_UP';
      // Domestic cup prizes remain in season_prize_money.
      lClub.euro_prize_settlement_v2 = true;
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
    const myCid = Number(save.meta.player_club_id);
    if (winnerId === myCid && save.meta.is_unemployed !== '1') {
      if (!save.season_trophies_won) save.season_trophies_won = [];
      const trophyObj = {
        comp: m.competition,
        comp_name: meta.name,
        club_name: wClub.name,
        club_logo: wClub.logo_url || '',
        opponent_name: lClub?.name || '',
        score_line: `${m.home_goals} - ${m.away_goals}`,
        prize_money: meta.prizes.WINNER,
        season: Number(save.meta.current_season),
        date: m.match_date,
      };
      save.season_trophies_won.push(trophyObj);
      save._last_trophy_won = trophyObj;
    }
    if (winnerId === myCid && save.meta.is_unemployed !== '1' && !isBeginnerSave(save)) {
      ensureBoardAndCareer(save);
      const boost = m.competition === 'UCL' ? 25 : m.competition === 'UEL' ? 18 : 13;
      save.board.confidence = Math.min(99, (save.board.confidence || 70) + boost);
      save.board.ultimatum = null;
      save.board.warning_sent = false;
      save.board.last_note = `率队勇夺${meta.name}冠军，董事会与球迷对你高度信任`;
      if (m.competition === 'UCL') save.manager_career.trophies_ucl += 1;
      else if (m.competition === 'UEL') save.manager_career.trophies_uel += 1;
      else save.manager_career.trophies_uecl += 1;
      save.manager_career.reputation = Math.min(99, save.manager_career.reputation + (m.competition === 'UCL' ? 5 : m.competition === 'UEL' ? 3 : 2));
      const curStint = save.manager_career.history[0];
      if (curStint && curStint.club_id === myCid) curStint.trophies += 1;
      save.board.season_won_cup = true;
    }
  } else if (m.competition === 'CUP' || m.competition === 'LCUP') {
    const myCid = Number(save.meta.player_club_id);
    const myLg = save.clubs[String(myCid)]?.league_code || 'GB1';
    const cupLg = m.cup_country ? (CUP_COUNTRY_TOP_LG[m.cup_country] || myLg) : myLg;
    const cupName = m.competition === 'LCUP' ? (getSecondaryCupConfig(cupLg, Number(m.season || save.meta.current_season))?.name || '联赛杯') : (CUP_NAMES[cupLg] || '国内杯赛');
    const prize = m.competition === 'LCUP' ? 8_000_000 : 12_000_000;
    wClub.titles_cup = (wClub.titles_cup || 0) + 1;
    wClub.season_prize_money = (wClub.season_prize_money || 0) + prize;
    addInbox(
      save, m.match_date, 'trophy',
      `${cupName}夺冠：${wClub.name} 问鼎冠军`,
      `${wClub.name} 赢得${cupName}冠军，斩获 ${fmtEurLocal(prize)} 冠军奖金！`
    );
    if (winnerId === myCid && save.meta.is_unemployed !== '1') {
      if (!save.season_trophies_won) save.season_trophies_won = [];
      const trophyObj = {
        comp: m.competition,
        comp_name: cupName,
        club_name: wClub.name,
        club_logo: wClub.logo_url || '',
        opponent_name: lClub?.name || '',
        score_line: `${m.home_goals} - ${m.away_goals}`,
        prize_money: prize,
        season: Number(save.meta.current_season),
        date: m.match_date,
      };
      save.season_trophies_won.push(trophyObj);
      save._last_trophy_won = trophyObj;
    }
    if (winnerId === myCid && save.meta.is_unemployed !== '1' && !isBeginnerSave(save)) {
      ensureBoardAndCareer(save);
      save.board.confidence = Math.min(99, (save.board.confidence || 70) + 12);
      save.board.ultimatum = null;
      save.board.warning_sent = false;
      save.board.last_note = `斩获${cupName}冠军，帅位更加稳固`;
      save.manager_career.trophies_cup += 1;
      save.manager_career.reputation = Math.min(99, save.manager_career.reputation + 2);
      const curStint = save.manager_career.history[0];
      if (curStint && curStint.club_id === myCid) curStint.trophies += 1;
      save.board.season_won_cup = true;
    }
  }
}

function rollSeasonForm(): number {
  // Approximate bounded normal [-1.4, +1.4] modeling season-long tactical cohesion / injury fortune
  const u = (Math.random() + Math.random() + Math.random() - 1.5) * 1.25;
  return Math.max(-1.4, Math.min(1.4, Math.round(u * 100) / 100));
}

const AI_SCORER_POS_W: Record<string, number> = {
  ST: 3.4, LW: 2.35, RW: 2.35, AM: 1.85, CM: 1.15, DM: 0.55, CB: 0.58, LB: 0.40, RB: 0.40, GK: 0,
};
const AI_ASSIST_POS_W: Record<string, number> = {
  AM: 3.0, LW: 2.6, RW: 2.6, CM: 2.4, LB: 1.85, RB: 1.85, ST: 1.35, DM: 1.1, CB: 0.35, GK: 0,
};

function pickByWeight<T>(items: T[], weights: number[]): T {
  let total = 0;
  for (let i = 0; i < weights.length; i++) total += weights[i];
  if (total <= 0) return items[0];
  let r = Math.random() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

function simAiFixture(save: any, m: any, ovrCache: Map<number, number>, attCache: Map<number, any>) {
  const getRoster = (cid: number) => {
    if (attCache.has(cid)) return attCache.get(cid)!;
    const allSenior = save.players
      .filter((p: any) => p.club_id === cid && !p.retired && !p.is_youth)
      .sort((a: any, b: any) => b.ovr - a.ovr);
    const pool = allSenior.length >= 11
      ? allSenior
      : save.players.filter((p: any) => p.club_id === cid && !p.retired).sort((a: any, b: any) => b.ovr - a.ovr);

    const gk = pool.find((p: any) => p.pos === 'GK');
    const out = pool.filter((p: any) => p.pos !== 'GK');
    // Pick balanced realistic XI: 1 GK + best positional mix (at least 1 ST, 3 DEF, 3 MID/WING when available)
    const picked: any[] = [];
    const used = new Set<number>();
    const take = (pred: (p: any) => boolean, limit: number) => {
      let c = 0;
      for (const p of out) {
        if (c >= limit) break;
        if (!used.has(p.player_id) && pred(p)) {
          picked.push(p);
          used.add(p.player_id);
          c++;
        }
      }
    };
    if (gk) { picked.push(gk); used.add(gk.player_id); }
    take((p) => p.pos === 'ST', 1);
    take((p) => p.pos === 'CB', 2);
    take((p) => p.pos === 'LB' || p.pos === 'RB', 2);
    take((p) => p.pos === 'DM' || p.pos === 'CM', 2);
    take((p) => p.pos === 'LW' || p.pos === 'RW' || p.pos === 'AM', 2);
    take(() => true, Math.max(0, 11 - picked.length));

    const xi = picked.slice(0, 11);
    const bench = pool.filter((p: any) => !used.has(p.player_id) && p.pos !== 'GK').slice(0, 6);
    const outfieldXi = xi.filter((p: any) => p.pos !== 'GK');
    const scorerPool = [...outfieldXi, ...bench.slice(0, 3)];
    const goalWeights = scorerPool.map((p: any, idx: number) => {
      const rw = AI_SCORER_POS_W[p.pos] ?? 0.6;
      const sho = Math.max(10, Number(p.sho ?? p.ovr) - 25);
      const ovrEdge = 0.72 + Math.max(0, Number(p.ovr || 72) - 72) * 0.032;
      const subScale = idx < outfieldXi.length ? 1.0 : 0.28;
      return rw * Math.pow(sho, 1.25) * ovrEdge * subScale;
    });
    const assistWeights = scorerPool.map((p: any, idx: number) => {
      const rw = AI_ASSIST_POS_W[p.pos] ?? 0.8;
      const pas = Math.max(10, Number(p.pas ?? p.ovr) - 25);
      const subScale = idx < outfieldXi.length ? 1.0 : 0.28;
      return rw * Math.pow(pas, 1.25) * subScale;
    });
    const obj = { xi, bench, scorerPool, goalWeights, assistWeights };
    attCache.set(cid, obj);
    return obj;
  };

  const getOvr = (cid: number) => {
    if (ovrCache.has(cid)) return ovrCache.get(cid)!;
    const club = save.clubs[String(cid)];
    const { xi } = getRoster(cid);
    let val: number;
    if (xi.length >= 8) {
      val = xi.reduce((s: number, p: any) => s + p.ovr, 0) / xi.length;
    } else if (club?.reputation) {
      val = Math.max(66, Math.min(86, club.reputation - 2));
    } else {
      val = xi.length ? xi.reduce((s: number, p: any) => s + p.ovr, 0) / xi.length : 66;
    }
    if (club && typeof club.season_form !== 'number') club.season_form = rollSeasonForm();
    const eff = val + (club?.season_form || 0);
    ovrCache.set(cid, eff);
    return eff;
  };

  const hOvrBase = getOvr(m.home_club_id);
  const aOvrBase = getOvr(m.away_club_id);
  const hClub = save.clubs[String(m.home_club_id)];
  const aClub = save.clubs[String(m.away_club_id)];

  // Smart AI-vs-AI Tactical Counter-Planning & Cup Rotation (symmetric fog-of-war: scouts opponent's previous match!)
  let hEffOvr = hOvrBase;
  let aEffOvr = aOvrBase;
  if (hClub && aClub) {
    const hPrev = getClubScoutedSetup(hClub).setup;
    const aPrev = getClubScoutedSetup(aClub).setup;
    const hPlan = prepareAiMatchPlan({
      mySquad: [],
      myClub: hClub,
      oppSetup: aPrev,
      myXiOvr: hOvrBase,
      oppXiOvr: aOvrBase,
      isHome: true,
      competition: m.competition,
      roundNum: Number(m.round_num || 1),
      isKnockout: Boolean(m.is_knockout),
      daysToNextMatch: 5,
      fastMode: true,
    });
    const aPlan = prepareAiMatchPlan({
      mySquad: [],
      myClub: aClub,
      oppSetup: hPrev,
      myXiOvr: aOvrBase,
      oppXiOvr: hOvrBase,
      isHome: false,
      competition: m.competition,
      roundNum: Number(m.round_num || 1),
      isKnockout: Boolean(m.is_knockout),
      daysToNextMatch: 5,
      fastMode: true,
    });
    const hMod = computeTacticalMatchupMod(hPlan.setup, aPlan.setup, 82);
    const aMod = computeTacticalMatchupMod(aPlan.setup, hPlan.setup, 82);
    const hTacSwing = Math.max(-1.8, Math.min(1.8, (hMod.attMod + hMod.midMod * 0.6 + hMod.defMod) * 14));
    const aTacSwing = Math.max(-1.8, Math.min(1.8, (aMod.attMod + aMod.midMod * 0.6 + aMod.defMod) * 14));
    const hRotDelta = hPlan.rotationLevel === 2 ? -1.8 : hPlan.rotationLevel === 1 ? -0.7 : 0;
    const aRotDelta = aPlan.rotationLevel === 2 ? -1.8 : aPlan.rotationLevel === 1 ? -0.7 : 0;
    hEffOvr = hOvrBase + hTacSwing + hRotDelta;
    aEffOvr = aOvrBase + aTacSwing + aRotDelta;
    // Record what each AI club ACTUALLY played in this match so future pre-match scouts see real history!
    hClub.last_match_setup = { ...hPlan.setup, match_date: m.match_date };
    aClub.last_match_setup = { ...aPlan.setup, match_date: m.match_date };
  }

  let [regH, regA] = quickSimulateMatch(hEffOvr, aEffOvr, false, m.competition);
  let hg = regH;
  let ag = regA;
  let eh = 0;
  let ea = 0;
  const first = m.leg === 2 ? findFirstLeg(save, m) : null;
  const tied = hg + Number(first?.away_goals || 0) === ag + Number(first?.home_goals || 0);
  if (m.is_knockout && tied) {
    [eh, ea] = quickSimulateMatch(hEffOvr, aEffOvr, false, m.competition, 1 / 3);
    hg += eh; ag += ea; m.extra_time = true;
  }
  m.played = 1;
  m.home_goals = hg;
  m.away_goals = ag;
  m.penalties = null;
  if (m.leg === 2 && m.tie_idx !== undefined) {
    resolveTwoLegIfNeeded(save, m);
  } else if (m.is_knockout && hg === ag) {
    let hp = 3 + Math.floor(Math.random() * 3);
    let ap = 3 + Math.floor(Math.random() * 3);
    while (hp === ap) {
      hp += Math.random() < 0.5 ? 1 : 0;
      ap += Math.random() < 0.5 ? 1 : 0;
    }
    m.penalties = { home: hp, away: ap };
  }
  m.scorers = [];

  for (const [cid, gc, regCnt, side] of [[m.home_club_id, hg, regH, 'home'], [m.away_club_id, ag, regA, 'away']] as [number, number, number, string][]) {
    const roster = getRoster(cid);
    // Record realistic match appearances for AI clubs (starters ~90% appearance rate + 3 bench subs)
    for (const p of roster.xi) {
      if (p.pos === 'GK' || Math.random() < 0.91) {
        p.season_apps = (p.season_apps || 0) + 1;
        p.season_starts = (p.season_starts || 0) + 1;
      }
    }
    const benchLen = roster.bench.length;
    if (benchLen > 0) {
      const subCnt = Math.min(3, benchLen);
      const offset = (m.match_id + cid) % benchLen;
      for (let s = 0; s < subCnt; s++) {
        const bp = roster.bench[(offset + s) % benchLen];
        bp.season_apps = (bp.season_apps || 0) + 1;
      }
    }

    if (gc <= 0 || !roster.scorerPool.length) continue;
    for (let g = 0; g < gc; g++) {
      const sc: any = pickByWeight(roster.scorerPool, roster.goalWeights);
      sc.season_goals = (sc.season_goals || 0) + 1;
      let assister: any = null;
      if (roster.scorerPool.length > 1 && Math.random() < 0.74) {
        const aCands: any[] = [];
        const aWs: number[] = [];
        for (let i = 0; i < roster.scorerPool.length; i++) {
          if (roster.scorerPool[i].player_id !== sc.player_id) {
            aCands.push(roster.scorerPool[i]);
            aWs.push(roster.assistWeights[i]);
          }
        }
        if (aCands.length) {
          assister = pickByWeight(aCands, aWs);
          assister.season_assists = (assister.season_assists || 0) + 1;
        }
      }
      const isEtGoal = g >= regCnt;
      m.scorers.push({
        minute: isEtGoal ? 91 + Math.floor(Math.random() * 29) : 4 + Math.floor(Math.random() * 85),
        side,
        club_id: cid,
        player_id: sc.player_id,
        player_name: sc.name,
        assister_id: assister ? assister.player_id : 0,
        assister_name: assister ? assister.name : '',
      });
    }
  }
  m.scorers.sort((a: any, b: any) => a.minute - b.minute);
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
    const ageMult = age <= 23 ? 1.12 : age <= 29 ? 1.0 : age <= 33 ? 0.80 : 0.66;
    const phyMult = 0.88 + ((p.phy ?? 70) / 100) * 0.24;
    const baseGain = 6.2 * ageMult * phyMult;
    const mod = p.club_id === myCid ? (focusMod * 0.55 + intMod * 0.65) : 0;
    const dailyGain = Math.max(2.5, baseGain + mod);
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
        const injDays = 10 + Math.floor(Math.random() * 16);
        p.injured_days = injDays;
        p.season_injury_days = (p.season_injury_days || 0) + injDays;
        if (injDays >= 21 && Math.random() < 0.3) {
          p.exp_ceiling_delta = Math.max(-10, (p.exp_ceiling_delta || 0) - 1.2);
        }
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

    const effPot = effectivePotential(p);
    const headroom = Math.max(0, effPot - p.ovr);
    const avgRat = p.season_rating_cnt > 0 ? p.season_rating_sum / p.season_rating_cnt : 6.6;
    const ind = p.individual_focus || '';
    const maxDelta = age <= 23 ? 5.0 : age <= 27 ? 3.5 : 2.0;
    let wDelta = 0;
    if (p.injured_days === 0) {
      let ageF = age <= 21 ? 1.35 : age <= 25 ? 0.9 : age <= 29 ? 0.35 : -0.18;
      if (plan.team_focus === 'youth' && age <= 21) ageF *= 1.3;
      const perfF = (avgRat - 6.6) * 0.05;
      const morF = ((p.morale ?? 75) - 70) / 260;
      const ptB = p.season_apps >= 5 ? 0.015 : age <= 23 && !p.is_youth && month >= 11 ? -0.02 : 0;
      let raw = 0.016 * ageF * focus.growth * intMult + perfF + morF * 0.04 + ptB + (ind ? 0.018 : 0);
      if (p.dynamic_delta >= maxDelta - 0.8 && raw > 0) raw *= 0.15;
      else if (headroom <= 0 && raw > 0) raw *= 0.12;
      wDelta = Math.max(-0.08, Math.min(0.08, raw));
    } else {
      wDelta = -0.03;
    }

    p.dynamic_delta = Math.max(-5, Math.min(maxDelta, (p.dynamic_delta || 0) + wDelta));
    p.ovr = Math.max(45, Math.min(96, Math.round(p.base_ovr + p.dynamic_delta)));
    const targets = new Set(focus.attrs);
    if (ind) targets.add(ind);
    for (const a of targets) {
      const dk = `d_${a}`;
      const oldD = p[dk] || 0;
      const newD = Math.max(-5, Math.min(maxDelta + 1, oldD + wDelta * (a === ind ? 1.25 : 0.8)));
      p[dk] = newD;
      p[a] = Math.max(25, Math.min(97, Math.round(p[a] + (Math.round(newD) - Math.round(oldD)))));
    }

    // Position retraining progress (Pro Mode training: master a brand new secondary position!)
    if (
      p.injured_days === 0 &&
      p.pos !== 'GK' &&
      p.position_train &&
      (OUTFIELD_POSITIONS as readonly string[]).includes(p.position_train) &&
      p.position_train !== p.pos
    ) {
      const secs: string[] = Array.isArray(p.secondary_positions) ? p.secondary_positions : [];
      if (secs.includes(p.position_train)) {
        p.position_train = '';
        p.position_train_progress = 0;
      } else {
        const compat = posFit(p.pos, p.position_train, secs);
        const ageSpeed = age <= 21 ? 1.25 : age <= 26 ? 1.0 : age <= 30 ? 0.78 : 0.55;
        const step = Math.max(3.5, Math.min(13, (4.5 + compat * 5.2) * ageSpeed * (0.85 + intMult * 0.2)));
        p.position_train_progress = Math.min(100, Math.round(((p.position_train_progress || 0) + step) * 10) / 10);
        if (p.position_train_progress >= 100) {
          const learned = p.position_train;
          p.secondary_positions = [...secs, learned].slice(0, 4);
          p.position_train = '';
          p.position_train_progress = 0;
          p.morale = Math.min(99, (p.morale ?? 75) + 4);
          p.morale_reason = `位置改造成功，熟练掌握「${POS_ZH_ENGINE[learned] || learned}」位置`;
          addInbox(
            save, curDate, 'squad',
            `位置改造成功：${p.name} 学会「${POS_ZH_ENGINE[learned] || learned}」`,
            `经过专项战术改造训练，${p.name} 现已完全胜任「${learned} ${POS_ZH_ENGINE[learned] || ''}」位置，出任该位置时将发挥 98% 满额实力！`
          );
        }
      }
    }
  }

  // Track loaned-out players' match development & growth every Monday (respecting effectivePotential headroom!)
  for (const lp of save.players) {
    if (lp.retired || lp.loan_parent_club_id !== myCid || lp.club_id === myCid) continue;
    const age = season - lp.birth_year;
    const hostClub = save.clubs[String(lp.club_id)];
    const leagueBonus = hostClub && BIG5_CODES.includes(hostClub.league_code) ? 1.2 : 1.0;
    const ageF = age <= 21 ? 1.45 : age <= 24 ? 1.0 : 0.35;
    const maxDelta = age <= 23 ? 5.0 : age <= 27 ? 3.5 : 2.0;
    const headroom = Math.max(0, effectivePotential(lp) - lp.ovr);
    let gain = Math.min(0.14, 0.042 * ageF * leagueBonus);
    if (headroom <= 0) gain *= 0.15;
    else if ((lp.dynamic_delta || 0) >= maxDelta - 0.8) gain *= 0.2;
    lp.dynamic_delta = Math.min(maxDelta, (lp.dynamic_delta || 0) + gain);
    lp.ovr = Math.max(45, Math.min(96, Math.round(lp.base_ovr + lp.dynamic_delta)));
    if (Math.random() < 0.8) {
      lp.season_apps = (lp.season_apps || 0) + 1;
      if (['ST', 'LW', 'RW', 'AM'].includes(lp.pos) && Math.random() < 0.28) lp.season_goals = (lp.season_goals || 0) + 1;
      else if (['CM', 'DM', 'LB', 'RB'].includes(lp.pos) && Math.random() < 0.16) lp.season_assists = (lp.season_assists || 0) + 1;
    }
  }
}

function maybeGenerateAiOffer(save: any, curDate: string) {
  const tw = getTransferWindowStatus(curDate);
  if (!tw.is_open || Math.random() > 0.26) return;
  const myCid = Number(save.meta.player_club_id);
  const season = Number(save.meta.current_season);
  const myClub = save.clubs[String(myCid)];
  const pending = save.transfer_offers.filter((o: any) => o.status === 'PENDING');
  if (pending.length >= 3) return;
  const alreadyBidIds = new Set(pending.map((o: any) => o.player_id));

  // Senior targets (transfer-listed or top-OVR regulars)
  const seniorCands = save.players
    .filter(
      (p: any) =>
        p.club_id === myCid &&
        !p.retired &&
        !p.is_youth &&
        !alreadyBidIds.has(p.player_id) &&
        (!p.loan_parent_club_id || p.loan_parent_club_id === 0)
    )
    .sort((a: any, b: any) => (b.transfer_listed - a.transfer_listed) || (b.ovr - a.ovr))
    .slice(0, 6);

  // Wonderkid targets (high scouted potential U21/U19 prospects — even in U19 academy!)
  const wonderkidCands = save.players
    .filter((p: any) => {
      if (p.club_id !== myCid || p.retired || alreadyBidIds.has(p.player_id)) return false;
      if (p.loan_parent_club_id && p.loan_parent_club_id > 0) return false;
      const a = season - Number(p.birth_year || season - 20);
      if (a > 21) return false;
      const ep = getTransferEvalPotential(save, p, season);
      return ep >= 81 && (Number(p.ovr || 0) >= 65 || ep >= 85);
    })
    .sort((a: any, b: any) => getTransferEvalPotential(save, b, season) - getTransferEvalPotential(save, a, season) || b.ovr - a.ovr)
    .slice(0, 4);

  const pickWonderkid = wonderkidCands.length > 0 && (seniorCands.length === 0 || Math.random() < 0.34);
  const pool = pickWonderkid ? wonderkidCands : seniorCands;
  if (!pool.length) return;
  const target = pool[Math.floor(Math.random() * Math.min(4, pool.length))];
  const age = season - target.birth_year;
  const evalPot = getTransferEvalPotential(save, target, season);
  const potPrem = calcPotentialPremium(save, target, season);
  const isWonderkidBid = age <= 21 && evalPot >= 81;

  // Global buyer pool: Big 5 + Saudi (2023+) + CSL (2014-2019) + MLS + Portugal/Netherlands/Turkey/Brazil/Argentina
  const allowedLeagues = new Set([...BIG5_CODES, 'PO1', 'NL1', 'TR1', 'MLS1', 'BRA1', 'ARG1', 'SC1', 'BE1']);
  if (season >= 2023) allowedLeagues.add('SA1');
  if (season >= 2014 && season <= 2019) allowedLeagues.add('CSL');

  const estVal = Math.max(200_000, Math.round(target.market_value * potPrem));
  const buyers = (Object.values(save.clubs) as any[]).filter(
    (c) =>
      c.club_id !== myCid &&
      allowedLeagues.has(c.league_code) &&
      !MANAGER_RIVAL_PAIRS.has(`${myCid}:${c.club_id}`) &&
      c.transfer_budget >= estVal * 0.72
  );
  if (!buyers.length) return;

  let buyer = buyers[Math.floor(Math.random() * buyers.length)];
  if (isWonderkidBid) {
    // Talent factories (Dortmund, Brighton, Benfica, Ajax, Monaco, RB Leipzig...) & top giants aggressively scout U21 gems!
    const youthHunters = buyers.filter(
      (b) => TALENT_FACTORY_CLUB_IDS.has(String(b.club_id)) || (BIG5_CODES.includes(b.league_code) && b.reputation >= 82)
    );
    if (youthHunters.length) buyer = youthHunters[Math.floor(Math.random() * youthHunters.length)];
  } else if (season >= 2023 && target.ovr >= 78 && age >= 25 && Math.random() < 0.25) {
    const saList = buyers.filter((b) => b.league_code === 'SA1');
    if (saList.length) buyer = saList[Math.floor(Math.random() * saList.length)];
  } else if (season >= 2014 && season <= 2019 && target.ovr >= 76 && Math.random() < 0.2) {
    const cslList = buyers.filter((b) => b.league_code === 'CSL');
    if (cslList.length) buyer = cslList[Math.floor(Math.random() * cslList.length)];
  }

  let feeMult = 0.96 + Math.random() * 0.28;
  let wageMult = 1.15;
  if (isWonderkidBid) {
    feeMult = 1.05 + Math.random() * 0.25;
    wageMult = target.is_youth ? 2.4 : 1.35;
  } else if (buyer.league_code === 'SA1' && season >= 2023) {
    feeMult = 1.25 + Math.random() * 0.35;
    wageMult = 2.8;
  } else if (buyer.league_code === 'CSL' && season >= 2014 && season <= 2019) {
    feeMult = 1.18 + Math.random() * 0.28;
    wageMult = 2.3;
  } else if (buyer.league_code === 'GB1') {
    feeMult = 1.02 + Math.random() * 0.24;
    wageMult = 1.25;
  }

  const rawBid = Math.round((estVal * feeMult) / 50_000) * 50_000;
  const fee = Math.min(Math.round(buyer.transfer_budget * 0.90), rawBid);
  const minFloor = isWonderkidBid ? 250_000 : 500_000;
  if (fee < minFloor) return;
  const offeredWage = Math.max(2500, Math.round((target.wage * wageMult) / 500) * 500);
  const consent = evaluateOutgoingConsent(save, target, myClub, buyer, offeredWage, fee);

  save.next_offer_id = (save.next_offer_id || 0) + 1;
  save.transfer_offers.unshift({
    offer_id: save.next_offer_id,
    created_date: curDate,
    player_id: target.player_id,
    player_name: target.name,
    from_club_id: buyer.club_id,
    from_club_name: buyer.name,
    from_league_code: buyer.league_code,
    to_club_id: myCid,
    fee,
    offered_wage: offeredWage,
    willingness_pct: consent.willingness_pct,
    willingness_label: consent.willingness_label,
    player_stance: consent.player_stance,
    offer_tag: isWonderkidBid ? '新星潜力挖角' : buyer.league_code === 'SA1' && season >= 2023 ? '沙特金元报价' : '',
    status: 'PENDING',
  });
  addInbox(
    save, curDate, 'transfer',
    isWonderkidBid
      ? `新星挖角：${buyer.name} 重金求购潜力小将 ${target.name}`
      : `转会报价：${buyer.name} 报价求购 ${target.name}`,
    `${buyer.name} 看中 ${target.name}（${age}岁，能力 ${target.ovr}${isWonderkidBid ? '，极具成长潜力' : ''}），提交了 ${fmtEurLocal(fee)} 报价（开出周薪 ${fmtEurLocal(offeredWage)}）。球员态度：${consent.willingness_label}（${consent.player_stance}）。`
  );
}

const POS_GROUP_MAP: Record<string, string> = {
  GK: 'GK',
  CB: 'CB',
  LB: 'FB',
  RB: 'FB',
  DM: 'MID',
  CM: 'MID',
  AM: 'MID',
  LW: 'WING',
  RW: 'WING',
  ST: 'ST',
};

const POS_GROUP_MIN_DEPTH: Record<string, number> = {
  GK: 2,
  CB: 3,
  FB: 3,
  MID: 4,
  WING: 3,
  ST: 2,
};

/**
 * Realistic Global AI-to-AI Transfer Market Engine.
 * Runs weekly during open transfer windows (July–Aug Summer, Jan Winter).
 * - Evaluates each buyer's positional needs, budget, club archetype (Super Giant / Talent Factory / Saudi / CSL / MLS / Mid-table)
 * - Uses symmetric fog-of-war scouted potential (`getTransferEvalPotential`) + potential premiums
 * - Protects every AI seller's roster depth (>= 18 senior players, >= 2 GKs, >= 2 at sold position), bans direct bitter-rival deals,
 *   prevents double-transfers in the same season, enforces personal-terms consent & financial conservation, and announces blockbusters!
 */
function runAiTransferMarketCycle(save: any, curDate: string) {
  const tw = getTransferWindowStatus(curDate);
  if (!tw.is_open) return;

  const season = Number(save.meta.current_season);
  const myCid = Number(save.meta.player_club_id);
  const month = Number(curDate.slice(5, 7));
  const day = Number(curDate.slice(8, 10));
  const isSummer = month === 7 || month === 8;
  const isDeadlineWeek = (month === 8 && day >= 22) || (month === 1 && day >= 23);

  // Target realistic weekly transfer volume (~36-46/summer, ~10-14/winter globally)
  const targetDeals = isSummer
    ? (isDeadlineWeek ? 6 : 4) + (Math.random() < 0.45 ? 1 : 0)
    : (isDeadlineWeek ? 4 : 2) + (Math.random() < 0.4 ? 1 : 0);

  const eraM = Math.min(1.08, 0.42 + Math.max(0, season - 2010) * 0.045);
  const blockbusterFee = Math.round(35_000_000 * eraM);

  const activeBuyLeagues = new Set<string>([
    ...BIG5_CODES,
    ...Object.values(SECOND_TIER_MAP),
    'PO1', 'NL1', 'TR1', 'BE1', 'MLS1', 'BRA1', 'ARG1',
  ]);
  if (season >= 2023) activeBuyLeagues.add('SA1');
  if (season >= 2014 && season <= 2019) activeBuyLeagues.add('CSL');

  // Index active players by club & pre-partition into Star / Wonderkid / General pools for fast, realistic scouting!
  const seniorByClub = new Map<number, any[]>();
  const clubPosCnt = new Map<number, Record<string, number>>();
  const transferPool: any[] = [];
  const starPool: any[] = [];
  const wonderkidPool: any[] = [];

  for (const p of save.players) {
    if (p.retired) continue;
    const cid = Number(p.club_id || 0);
    if (cid > 0 && !p.is_youth) {
      let arr = seniorByClub.get(cid);
      if (!arr) { arr = []; seniorByClub.set(cid, arr); }
      arr.push(p);
      let pc = clubPosCnt.get(cid);
      if (!pc) { pc = {}; clubPosCnt.set(cid, pc); }
      const grp = POS_GROUP_MAP[p.pos] || 'MID';
      pc[grp] = (pc[grp] || 0) + 1;
    }
    // Candidate pool for AI-to-AI moves: exclude user club, loaned players, already transferred this season, retiring elders
    if (cid === myCid) continue;
    if (p.loan_parent_club_id && p.loan_parent_club_id > 0) continue;
    if (Number(p.last_transfer_season || 0) === season) continue;
    const age = season - Number(p.birth_year || season - 24);
    if (age < 17 || age > 35) continue;
    const ovr = Number(p.ovr || 0);
    if (ovr < 62) continue;
    transferPool.push(p);
    if (ovr >= 78) starPool.push(p);
    if (age <= 22 && ovr >= 64) wonderkidPool.push(p);
  }
  if (!transferPool.length) return;

  // Sort each club's senior squad by OVR descending for quick starter/core-star checks
  for (const arr of seniorByClub.values()) {
    arr.sort((a, b) => b.ovr - a.ovr);
  }

  // Pick candidate AI buyers weighted by budget, league prominence, and squad need
  const buyerCands = (Object.values(save.clubs) as any[]).filter((c) => {
    const cid = Number(c?.club_id || 0);
    if (!c || cid <= 0 || cid === myCid) return false;
    if (!activeBuyLeagues.has(c.league_code)) return false;
    const minYr = MODERN_CLUB_MIN_SEASON[String(cid)];
    if (minYr && season < minYr) return false;
    const sqLen = seniorByClub.get(cid)?.length || 0;
    if (sqLen >= 32) return false;
    return Number(c.transfer_budget || 0) >= 2_000_000 && Number(c.balance || 0) >= 3_500_000;
  });
  if (!buyerCands.length) return;

  const buyerWeights = buyerCands.map((c) => {
    let w = BIG5_CODES.includes(c.league_code) ? 4.5 : Object.values(SECOND_TIER_MAP).includes(c.league_code) ? 1.5 : 1.2;
    if (c.league_code === 'GB1') w *= 1.35;
    if (c.league_code === 'SA1' && season >= 2023) w = SAUDI_CLUBS[String(c.club_id)]?.big4 ? 6.5 : 2.8;
    if (c.league_code === 'CSL' && season >= 2014 && season <= 2019) w = 3.2;
    if (TALENT_FACTORY_CLUB_IDS.has(String(c.club_id))) w *= 1.4;
    if ((c.reputation || 70) >= 85) w *= 1.35;
    if ((c.transfer_budget || 0) >= 50_000_000 * eraM) w *= 1.3;
    return w;
  });

  const findWeakestGroup = (cid: number): string => {
    const sq = seniorByClub.get(cid) || [];
    const xiAvg = sq.length >= 11 ? sq.slice(0, 11).reduce((s, p) => s + p.ovr, 0) / 11 : 72;
    const groups = ['GK', 'CB', 'FB', 'MID', 'WING', 'ST'];
    let bestGrp = 'ST';
    let highestNeed = -999;
    for (const grp of groups) {
      const members = sq.filter((p) => (POS_GROUP_MAP[p.pos] || 'MID') === grp);
      const topOvr = members[0]?.ovr ?? (xiAvg - 10);
      const topAge = members[0] ? season - members[0].birth_year : 30;
      const minNeed = POS_GROUP_MIN_DEPTH[grp] || 2;
      const depthShort = Math.max(0, minNeed - members.length) * 6;
      const qualityGap = xiAvg - topOvr;
      const ageNeed = topAge >= 32 ? (topAge - 31) * 2.2 : 0;
      const score = qualityGap + depthShort + ageNeed + Math.random() * 4.5;
      if (score > highestNeed) {
        highestNeed = score;
        bestGrp = grp;
      }
    }
    return bestGrp;
  };

  let dealsDone = 0;
  let newsCount = 0;
  const usedBuyers = new Set<number>();
  const movedPlayerIds = new Set<number>();
  const maxAttempts = targetDeals * 5;

  for (let attempt = 0; attempt < maxAttempts && dealsDone < targetDeals; attempt++) {
    const buyer = pickByWeight(buyerCands, buyerWeights);
    if (!buyer || usedBuyers.has(buyer.club_id)) continue;

    const bId = buyer.club_id;
    const bRep = Number(buyer.reputation || 72);
    const bLg = buyer.league_code;
    const maxSpend = Math.min(
      Math.round((buyer.transfer_budget || 0) * 0.72),
      Math.max(0, Math.round((buyer.balance || 0) - 2_000_000))
    );
    if (maxSpend < 1_200_000) continue;

    const isTalentFactory = TALENT_FACTORY_CLUB_IDS.has(String(bId));
    const isSaudi = bLg === 'SA1' && season >= 2023;
    const isCsl = bLg === 'CSL' && season >= 2014 && season <= 2019;
    const isMls = bLg === 'MLS1';
    const isGiant = BIG5_CODES.includes(bLg) && bRep >= 84;

    const modeRoll = Math.random();
    const archetype: 'wonderkid' | 'saudi_csl' | 'mls_vet' | 'upgrade' =
      isSaudi || isCsl
        ? 'saudi_csl'
        : isMls
        ? 'mls_vet'
        : (isTalentFactory && modeRoll < 0.72) || (isGiant && modeRoll < 0.34)
        ? 'wonderkid'
        : 'upgrade';

    const bSquad = seniorByClub.get(bId) || [];
    const formNeed = findClubFormationNeed(buyer, bSquad, season);
    const needPosSet = new Set(formNeed.neededPositions);
    const needGrp = POS_GROUP_MAP[formNeed.neededPositions[0]] || findWeakestGroup(bId);
    const bXiAvg = formNeed.xiAvg;

    // Pick targeted scouting pool so Super Giants & Saudi actually scout global stars, Talent Factories scout U22 wonderkids!
    const sourcePool =
      archetype === 'wonderkid' && wonderkidPool.length > 0
        ? wonderkidPool
        : (archetype === 'saudi_csl' || (isGiant && archetype === 'upgrade')) && starPool.length > 0
        ? starPool
        : BIG5_CODES.includes(bLg) && starPool.length > 0 && Math.random() < 0.55
        ? starPool
        : transferPool;

    const matches: any[] = [];
    const startIdx = Math.floor(Math.random() * sourcePool.length);
    const scanLen = Math.min(sourcePool.length, 650);

    for (let k = 0; k < scanLen && matches.length < 24; k++) {
      const p = sourcePool[(startIdx + k) % sourcePool.length];
      if (movedPlayerIds.has(p.player_id)) continue;
      const sId = Number(p.club_id || 0);
      if (sId === bId || sId === myCid) continue;

      const isFree = sId === 0;
      const seller = isFree ? null : save.clubs[String(sId)];
      if (!isFree) {
        if (!seller) continue;
        if (MANAGER_RIVAL_PAIRS.has(`${sId}:${bId}`)) continue;
        // Seller squad depth protection (never strip a club below 18 senior players or < 2 at position!)
        const sSq = seniorByClub.get(sId);
        if (!p.is_youth) {
          if (!sSq || sSq.length <= 18) continue;
          const grp = POS_GROUP_MAP[p.pos] || 'MID';
          const cntAtPos = clubPosCnt.get(sId)?.[grp] || 0;
          if (cntAtPos <= (grp === 'GK' ? 2 : 1)) continue;
        }
      }

      const age = season - Number(p.birth_year || season - 24);
      const ovr = Number(p.ovr || 65);
      const grp = POS_GROUP_MAP[p.pos] || 'MID';
      const mv = Math.max(150_000, Number(p.market_value || 500_000));

      if (archetype === 'wonderkid') {
        if (age > 22) continue;
        if (ovr < Math.max(63, bXiAvg - 14) || ovr > bXiAvg + 4) continue;
        const evalPot = getTransferEvalPotential(save, p, season);
        if (evalPot < Math.max(77, bRep - 3)) continue;
        if (seller && seller.reputation > bRep + 2) continue;
      } else if (archetype === 'saudi_csl') {
        if (isSaudi && (ovr < 77 || age < 23 || age > 34)) continue;
        if (isCsl && (ovr < 74 || age < 23 || age > 34)) continue;
      } else if (archetype === 'mls_vet') {
        if (age < 28 || ovr < 72 || ovr > 86) continue;
      } else {
        // Positional upgrade / free-agent signing: prioritize exact formation-slot need!
        const matchesExactSlot =
          needPosSet.has(p.pos) ||
          (Array.isArray(p.secondary_positions) && p.secondary_positions.some((sp: string) => needPosSet.has(sp)));
        if (!matchesExactSlot && grp !== needGrp && Math.random() < 0.78) continue;
        if (ovr < Math.max(65, bXiAvg - 3) || ovr > bXiAvg + 7) continue;
        if (age > 32 && !isFree) continue;
        if (seller && seller.reputation > bRep + 5 && (p.contract_until - season) > 1) continue;
      }

      const potPrem = calcPotentialPremium(save, p, season);
      const remYrs = Math.max(1, Number(p.contract_until || season + 2) - season);
      const cMult = isFree ? 0 : remYrs <= 1 ? 0.72 : 1 + (remYrs - 2) * 0.06;
      const eraPrem = isSaudi ? 1.35 : isCsl ? 1.24 : bLg === 'GB1' ? 1.12 : 1.0;
      const estFee = isFree ? 0 : Math.round((mv * potPrem * cMult * eraPrem) / 50_000) * 50_000;
      if (estFee > maxSpend) continue;
      if (!isFree && estFee < 300_000) continue;

      // Protect top clubs' #1-#3 untouchable superstars unless mega-fee / expiring / peer giant / Saudi veteran
      if (seller && seller.reputation >= 84 && !p.is_youth) {
        const sSq = seniorByClub.get(sId) || [];
        const rankInClub = sSq.findIndex((x) => x.player_id === p.player_id);
        if (rankInClub >= 0 && rankInClub < 3) {
          const allowCoreExit =
            remYrs <= 1 ||
            (bRep >= seller.reputation - 2 && estFee >= mv * 1.18 && Math.random() < 0.35) ||
            ((isSaudi || isCsl) && age >= 29 && estFee >= mv * 1.25);
          if (!allowCoreExit) continue;
        }
      }

      matches.push({ p, seller, isFree, estFee, age, potPrem });
    }

    if (!matches.length) continue;

    // Score candidates by fit (exact formation-slot need + tactical DNA affinity + scouted potential upside + value)
    matches.sort((a, b) => {
      const scoreOf = (x: any) => {
        const ep = getTransferEvalPotential(save, x.p, season);
        const exactSlotBonus = needPosSet.has(x.p.pos)
          ? 10
          : Array.isArray(x.p.secondary_positions) && x.p.secondary_positions.some((sp: string) => needPosSet.has(sp))
          ? 6
          : (POS_GROUP_MAP[x.p.pos] || 'MID') === needGrp
          ? 4
          : 0;
        const styleAffinity = calcTacticalStyleAffinity(buyer, x.p);
        const potBonus = archetype === 'wonderkid' ? (ep - x.p.ovr) * 1.4 + ep * 0.6 : Math.max(0, ep - x.p.ovr) * 0.45;
        const freeBonus = x.isFree ? 6 : 0;
        return x.p.ovr + exactSlotBonus + styleAffinity + potBonus + freeBonus + Math.random() * 4.5;
      };
      return scoreOf(b) - scoreOf(a);
    });

    // Try top 3 candidates until one passes personal-terms consent
    for (const cand of matches.slice(0, 3)) {
      const { p, seller, isFree, estFee, age } = cand;
      const wageMult = isSaudi ? 2.9 : isCsl ? 2.3 : isMls ? 1.35 : p.is_youth ? 2.2 : 1.18;
      const offeredWage = Math.max(2500, Math.min(450_000, Math.round((Number(p.wage || 5000) * wageMult) / 500) * 500));

      if (seller) {
        const consent = evaluateOutgoingConsent(save, p, seller, buyer, offeredWage, estFee);
        if (consent.willingness_pct < 42) continue;
        if (consent.willingness_pct < 66 && Math.random() * 100 >= consent.willingness_pct) continue;
      }

      // Execute AI-to-AI Transfer!
      const fee = isFree ? 0 : Math.min(maxSpend, Math.max(100_000, estFee));
      const oldCid = Number(p.club_id || 0);
      const oldGrp = POS_GROUP_MAP[p.pos] || 'MID';
      const wasYouth = Boolean(p.is_youth);

      if (fee > 0) {
        buyer.transfer_budget = Math.max(0, (buyer.transfer_budget || 0) - fee);
        buyer.balance = Math.max(0, (buyer.balance || 0) - fee);
        buyer.season_transfer_spend = (buyer.season_transfer_spend || 0) + fee;
        if (seller) {
          seller.transfer_budget = (seller.transfer_budget || 0) + Math.round(fee * 0.80);
          seller.balance = (seller.balance || 0) + fee;
          seller.season_transfer_income = (seller.season_transfer_income || 0) + fee;
        }
      }

      // Update local indices so subsequent deals in this same tick respect updated depth!
      if (oldCid > 0 && !wasYouth) {
        const sArr = seniorByClub.get(oldCid);
        if (sArr) {
          const idx = sArr.findIndex((x) => x.player_id === p.player_id);
          if (idx >= 0) sArr.splice(idx, 1);
        }
        const spc = clubPosCnt.get(oldCid);
        if (spc && spc[oldGrp]) spc[oldGrp] = Math.max(0, spc[oldGrp] - 1);
      }

      const yrs = age >= 32 ? 2 : age >= 29 ? 3 : 4;
      p.club_id = bId;
      p.is_youth = 0;
      p.wage = offeredWage;
      p.contract_until = season + yrs;
      p.transfer_listed = 0;
      p.missed_matches = 0;
      p.last_transfer_season = season;
      p.morale = 80;

      if (!seniorByClub.has(bId)) seniorByClub.set(bId, []);
      seniorByClub.get(bId)!.push(p);
      if (!clubPosCnt.has(bId)) clubPosCnt.set(bId, {});
      clubPosCnt.get(bId)![oldGrp] = (clubPosCnt.get(bId)![oldGrp] || 0) + 1;

      ensureClubLineup(save, bId);
      if (seller) ensureClubLineup(save, seller.club_id);

      const transferType = isFree
        ? '自由免签'
        : isSaudi
        ? '沙特豪购'
        : isCsl
        ? '中超豪购'
        : archetype === 'wonderkid'
        ? '新星挖角'
        : fee >= blockbusterFee
        ? '重磅转会'
        : '转会';

      save.next_transfer_id = (save.next_transfer_id || 0) + 1;
      save.transfers.unshift({
        transfer_id: save.next_transfer_id,
        season,
        transfer_date: curDate,
        player_id: p.player_id,
        player_name: p.name,
        player_pos: p.pos,
        player_ovr: p.ovr,
        player_age: age,
        from_club_id: oldCid,
        from_club_name: seller?.name || '自由球员',
        to_club_id: bId,
        to_club_name: buyer.name,
        fee,
        transfer_type: transferType,
        is_ai_deal: true,
      });
      if (save.transfers.length > 180) save.transfers.length = 180;

      // Broadcast major global headlines to user's inbox (capped at 2 per week so inbox stays clean!)
      const evalPot = getTransferEvalPotential(save, p, season);
      const isHeadline =
        fee >= blockbusterFee ||
        p.ovr >= 85 ||
        (archetype === 'wonderkid' && evalPot >= 86 && fee >= Math.round(16_000_000 * eraM)) ||
        (isSaudi && p.ovr >= 82 && fee >= Math.round(25_000_000 * eraM));
      if (isHeadline && newsCount < 2) {
        newsCount++;
        const headlinePrefix = isSaudi
          ? '沙特豪购官宣'
          : archetype === 'wonderkid'
          ? '超级新星转会'
          : isFree
          ? '重磅免签官宣'
          : '足坛重磅官宣';
        addInbox(
          save, curDate, 'transfer',
          `${headlinePrefix}：${buyer.name} ${isFree ? '免签' : `${fmtEurLocal(fee)} 签下`} ${p.name}`,
          `${buyer.name} 正式从 ${seller?.name || '自由市场'} 引进 ${p.name}（${age}岁，${POS_ZH_ENGINE[p.pos] || p.pos}，能力 ${p.ovr}），双方签约 ${yrs} 年${isFree ? '' : `，转会费 ${fmtEurLocal(fee)}`}。`
        );
      }

      movedPlayerIds.add(p.player_id);
      usedBuyers.add(bId);
      dealsDone++;
      break;
    }
  }
}

// -------------------- Board Confidence, Ultimatum, Sacking & Manager Job Market --------------------

const STRICT_BOARD_CLUBS = new Set(['418', '131', '27', '631', '583', '506', '985', '5', '46', '281']);
const PATIENT_BOARD_CLUBS = new Set(['1148', '1237', '60', '89', '621', '681', '800', '1050']);

function isBeginnerSave(save: any): boolean {
  return (save?.meta?.game_mode || 'pro') === 'beginner';
}

function getClubPatience(clubId: number): 'strict' | 'normal' | 'patient' {
  const s = String(clubId);
  if (STRICT_BOARD_CLUBS.has(s)) return 'strict';
  if (PATIENT_BOARD_CLUBS.has(s)) return 'patient';
  return 'normal';
}

function getLeagueClubsSortedByStrength(save: any, lg: string): any[] {
  return (Object.values(save.clubs) as any[])
    .filter((c) => c.league_code === lg)
    .sort((a, b) => (b.reputation || 65) - (a.reputation || 65) || (b.transfer_budget || 0) - (a.transfer_budget || 0));
}

function computeBoardObjective(save: any, clubId: number, _season: number) {
  const club = save.clubs[String(clubId)];
  const lg = club?.league_code || 'GB1';
  const sorted = getLeagueClubsSortedByStrength(save, lg);
  const nTeams = Math.max(18, sorted.length);
  const idx = sorted.findIndex((c) => c.club_id === clubId);
  const expRank = idx >= 0 ? idx + 1 : Math.ceil(nTeams / 2);
  const isTier1 = BIG5_CODES.includes(lg);

  let obj: { code: string; label: string; expected_rank: number; target_rank: number; safe_rank: number; danger_rank: number; euro_goal: string };
  if (isTier1) {
    if (expRank <= 2) {
      obj = { code: 'title', label: '争夺联赛冠军', expected_rank: expRank, target_rank: 2, safe_rank: 4, danger_rank: 7, euro_goal: '' };
    } else if (expRank <= 5 || (club?.reputation || 0) >= 88) {
      obj = { code: 'ucl', label: '锁定欧冠席位（前 4）', expected_rank: expRank, target_rank: 4, safe_rank: 6, danger_rank: 10, euro_goal: '' };
    } else if (expRank <= 8) {
      obj = { code: 'euro', label: '冲击欧战席位（前 7）', expected_rank: expRank, target_rank: 7, safe_rank: 10, danger_rank: 14, euro_goal: '' };
    } else if (expRank <= Math.min(14, nTeams - 4)) {
      obj = { code: 'midtable', label: '稳居联赛中游（前 12）', expected_rank: expRank, target_rank: 12, safe_rank: Math.max(14, nTeams - 4), danger_rank: nTeams - 2, euro_goal: '' };
    } else {
      obj = { code: 'survival', label: '成功保级（脱离降级区）', expected_rank: expRank, target_rank: nTeams - 3, safe_rank: nTeams - 3, danger_rank: nTeams - 1, euro_goal: '' };
    }
  } else {
    if (expRank <= 4) {
      obj = { code: 'promotion', label: '全力冲击升级（前 3）', expected_rank: expRank, target_rank: 3, safe_rank: 6, danger_rank: 12, euro_goal: '' };
    } else if (expRank <= 10) {
      obj = { code: 'top_half', label: '争取次级联赛上半区（前 10）', expected_rank: expRank, target_rank: 10, safe_rank: 14, danger_rank: 18, euro_goal: '' };
    } else {
      obj = { code: 'tier2_stay', label: '立足次级联赛（前 16）', expected_rank: expRank, target_rank: 16, safe_rank: 18, danger_rank: 20, euro_goal: '' };
    }
  }

  const eComp = club?.euro_comp || 'NONE';
  if (eComp === 'UCL') obj.euro_goal = expRank <= 3 ? '欧冠冲击四强' : '欧冠小组出线';
  else if (eComp === 'UEL') obj.euro_goal = '欧联杯打入淘汰赛';
  else if (eComp === 'UECL') obj.euro_goal = '欧协联争取佳绩';
  else obj.euro_goal = '专注国内联赛与杯赛';

  return obj;
}

function ensureBoardAndCareer(save: any) {
  const cid = Number(save.meta.player_club_id);
  const season = Number(save.meta.current_season);
  const club = save.clubs[String(cid)];
  if (!save.meta.is_unemployed) save.meta.is_unemployed = '0';

  if (!save.board) {
    save.board = {
      confidence: 68,
      patience: getClubPatience(cid),
      objective: computeBoardObjective(save, cid, season),
      matches_managed_at_club: 0,
      recent_results: [],
      winless_streak: 0,
      loss_streak: 0,
      warning_sent: false,
      ultimatum: null,
      last_note: '董事会认可你的执教蓝图，期待球队按目标稳步前进',
      season_won_cup: false,
      sacked: false,
      sack_reason: '',
      sack_date: '',
      last_sacked_club_id: 0,
    };
  }
  if (!save.board.objective) {
    save.board.objective = computeBoardObjective(save, cid, season);
  }

  if (!save.manager_career) {
    const initRep = Math.max(54, Math.min(86, Math.round((club?.reputation || 72) - 4)));
    save.manager_career = {
      reputation: initRep,
      total_matches: 0,
      total_wins: 0,
      total_draws: 0,
      total_losses: 0,
      trophies_league: 0,
      trophies_ucl: 0,
      trophies_uel: 0,
      trophies_uecl: 0,
      trophies_cup: 0,
      times_sacked: 0,
      resignations: 0,
      history: [
        {
          club_id: cid,
          club_name: club?.name || '俱乐部',
          league_code: club?.league_code || 'GB1',
          from_season: season,
          to_season: season,
          matches: 0,
          wins: 0,
          draws: 0,
          losses: 0,
          best_rank: 99,
          trophies: 0,
          status: '执教中',
        },
      ],
    };
  }
}

function generateJobOffers(save: any) {
  ensureBoardAndCareer(save);
  const season = Number(save.meta.current_season);
  const mgrRep = save.manager_career.reputation || 68;
  const bannedCid = Number(save.board?.last_sacked_club_id || 0);
  const curCid = Number(save.meta.player_club_id || 0);

  // Build standings cache across Big-5 & Tier-2 leagues
  const standingMap = new Map<number, { rank: number; pts: number; p: number; total: number }>();
  const allLeagues = [...BIG5_CODES, ...Object.values(SECOND_TIER_MAP)];
  for (const lg of allLeagues) {
    const st = computeStandings(save, lg, season);
    st.forEach((r) => standingMap.set(r.club_id, { rank: r.rank, pts: r.pts, p: r.p, total: st.length }));
  }

  const eligible = (Object.values(save.clubs) as any[]).filter((c) => {
    if (!allLeagues.includes(c.league_code)) return false;
    if (c.club_id === bannedCid || c.club_id === curCid) return false;
    const minRep = Math.max(52, mgrRep - 16);
    const maxRep = Math.min(96, mgrRep + 6);
    return c.reputation >= minRep && c.reputation <= maxRep;
  });

  const scored = eligible.map((c) => {
    const obj = computeBoardObjective(save, c.club_id, season);
    const st = standingMap.get(c.club_id) || { rank: obj.expected_rank, pts: 0, p: 0, total: 20 };
    const isTier1 = BIG5_CODES.includes(c.league_code);
    const underperf = st.p >= 5 ? Math.max(0, st.rank - obj.expected_rank) : 0;
    const repFit = 20 - Math.abs(c.reputation - (mgrRep - 1));
    const tierBonus = isTier1 ? (mgrRep >= 70 ? 24 : mgrRep >= 63 ? 12 : 4) : 0;
    const score = repFit + tierBonus + Math.min(16, underperf * 2.0) + Math.random() * 8;
    return { club: c, obj, st, underperf, isTier1, score };
  });

  scored.sort((a, b) => b.score - a.score);

  // Balanced portfolio: prioritize Big-5 clubs for high-rep managers (at most 1-2 Tier-2), mixed for rebuilding managers
  const picks: typeof scored = [];
  const usedLeagues = new Map<string, number>();
  const maxTier2 = mgrRep >= 74 ? 1 : mgrRep >= 66 ? 2 : 4;
  let tier2Cnt = 0;
  for (const item of scored) {
    if (picks.length >= 6) break;
    if (!item.isTier1 && tier2Cnt >= maxTier2) continue;
    const lgCnt = usedLeagues.get(item.club.league_code) || 0;
    if (lgCnt >= 2) continue;
    picks.push(item);
    usedLeagues.set(item.club.league_code, lgCnt + 1);
    if (!item.isTier1) tier2Cnt++;
  }
  if (picks.length < 5) {
    for (const item of scored) {
      if (picks.length >= 6) break;
      if (picks.some((p) => p.club.club_id === item.club.club_id)) continue;
      picks.push(item);
    }
  }
  picks.sort((a, b) => Number(b.isTier1) - Number(a.isTier1) || b.club.reputation - a.club.reputation);

  return picks.map(({ club, obj, st, underperf }) => {
    const ps = save.players
      .filter((p: any) => p.club_id === club.club_id && !p.retired && !p.is_youth)
      .sort((a: any, b: any) => b.ovr - a.ovr)
      .slice(0, 11);
    const avgOvr = ps.length ? Math.round((ps.reduce((s: number, p: any) => s + p.ovr, 0) / ps.length) * 10) / 10 : club.reputation - 4;
    const isTier2 = Object.values(SECOND_TIER_MAP).includes(club.league_code);
    let offerTag = '重建邀约';
    let pitch = `俱乐部高层欣赏你的执教履历，希望你带队实现「${obj.label}」`;
    if (club.reputation >= 86) {
      offerTag = '豪门邀约';
      pitch = `豪门董事会期待你率队重返争冠行列，目标「${obj.label}」`;
    } else if (underperf >= 4 && st.p >= 6) {
      offerTag = st.rank > st.total - 4 ? '保级救火' : '中途救火';
      pitch = `球队目前仅排第 ${st.rank} 位（低于预期），急需你迅速止血反弹`;
    } else if (isTier2 && obj.code === 'promotion') {
      offerTag = '冲超重任';
      pitch = `球队具备升级实力，董事会愿提供充足预算支持你带队升入顶级联赛`;
    } else if (obj.code === 'euro' || obj.code === 'ucl') {
      offerTag = '欧战雄心';
      pitch = `俱乐部正处于上升期，希望由你掌舵冲击欧战资格`;
    }
    return {
      club_id: club.club_id,
      club_name: club.name,
      logo_url: club.logo_url || '',
      league_code: club.league_code,
      reputation: club.reputation,
      transfer_budget: club.transfer_budget,
      current_rank: st.rank,
      played_games: st.p,
      total_teams: st.total,
      avg_ovr: avgOvr,
      objective_label: obj.label,
      euro_goal: obj.euro_goal,
      offer_tag: offerTag,
      pitch,
    };
  });
}

function triggerSacking(save: any, curDate: string, reason: string, isResign = false) {
  ensureBoardAndCareer(save);
  const cid = Number(save.meta.player_club_id);
  const season = Number(save.meta.current_season);
  const club = save.clubs[String(cid)];
  const mgrName = save.meta.manager_name || '主教练';

  save.board.sacked = !isResign;
  save.board.sack_reason = reason;
  save.board.sack_date = curDate;
  save.board.ultimatum = null;
  save.board.last_sacked_club_id = cid;
  save.board.last_note = reason;
  save.meta.is_unemployed = '1';

  if (isResign) {
    save.manager_career.resignations = (save.manager_career.resignations || 0) + 1;
    save.manager_career.reputation = Math.max(48, (save.manager_career.reputation || 68) - 2);
  } else {
    save.manager_career.times_sacked = (save.manager_career.times_sacked || 0) + 1;
    save.manager_career.reputation = Math.max(46, (save.manager_career.reputation || 68) - 7);
  }

  const curStint = save.manager_career.history[0];
  if (curStint && curStint.club_id === cid && curStint.status === '执教中') {
    curStint.to_season = season;
    curStint.status = isResign ? '主动辞职' : '解雇下课';
  }

  addInbox(
    save, curDate, 'board',
    isResign
      ? `官方公告：${mgrName} 辞去 ${club?.name || '俱乐部'} 主教练职务`
      : `官方公告：${club?.name || '俱乐部'} 宣布解除 ${mgrName} 主教练职务`,
    isResign
      ? `你已正式向 ${club?.name || '俱乐部'} 提交辞呈并获批准。目前进入自由执教市场，你可以评估其他俱乐部的执教邀约。`
      : `经过董事会紧急会议决定，即日起解除 ${mgrName} 的主教练职务。\n下课原因：${reason}\n你的执教生涯并未结束，现在可前往「再就业市场」评估新东家的执教邀约。`
  );

  save.job_offers = generateJobOffers(save);
}

function evaluateBoardAfterMatch(save: any, m: any, res: number, goalDiff: number, myRep: number, oppRep: number) {
  if (isBeginnerSave(save)) return;
  ensureBoardAndCareer(save);
  if (save.meta.is_unemployed === '1') return;
  const cid = Number(save.meta.player_club_id);
  const season = Number(save.meta.current_season);
  const club = save.clubs[String(cid)];
  const b = save.board;
  const career = save.manager_career;

  // Update career & stint W/D/L
  career.total_matches += 1;
  if (res > 0) career.total_wins += 1;
  else if (res === 0) career.total_draws += 1;
  else career.total_losses += 1;
  const curStint = career.history[0];
  if (curStint && curStint.club_id === cid) {
    curStint.matches += 1;
    curStint.to_season = season;
    if (res > 0) curStint.wins += 1;
    else if (res === 0) curStint.draws += 1;
    else curStint.losses += 1;
  }

  b.matches_managed_at_club = (b.matches_managed_at_club || 0) + 1;
  const sym = res > 0 ? 'W' : res === 0 ? 'D' : 'L';
  b.recent_results = [sym, ...(b.recent_results || [])].slice(0, 6);
  if (res > 0) {
    b.loss_streak = 0;
    b.winless_streak = 0;
  } else if (res === 0) {
    b.loss_streak = 0;
    b.winless_streak = (b.winless_streak || 0) + 1;
  } else {
    b.loss_streak = (b.loss_streak || 0) + 1;
    b.winless_streak = (b.winless_streak || 0) + 1;
  }

  // Compute match confidence delta calibrated to club objective tier!
  const obj = b.objective || computeBoardObjective(save, cid, season);
  const isUnderdogObj = ['midtable', 'survival', 'tier2_stay'].includes(obj.code);
  const isGiantObj = ['title', 'ucl', 'promotion'].includes(obj.code);

  let delta = 0;
  if (res > 0) {
    delta = (isUnderdogObj ? 3.8 : 2.6) + (oppRep >= myRep ? 2.2 : 0) + (goalDiff >= 3 ? 1.5 : 0) + (m.is_knockout ? 1.5 : 0);
  } else if (res === 0) {
    if (isUnderdogObj) {
      delta = oppRep >= myRep + 3 ? 1.8 : 0.7;
    } else {
      delta = oppRep >= myRep + 5 ? 1.5 : myRep >= oppRep + 6 ? -1.8 : -0.4;
    }
  } else {
    if (oppRep >= myRep + 4) {
      // Expected tough loss vs stronger team
      delta = (isUnderdogObj ? -0.9 : -1.8) - (goalDiff >= 3 ? (oppRep >= myRep + 8 ? 1.0 : 2.0) : 0);
    } else if (myRep >= oppRep + 5) {
      // Upset loss vs weaker team
      delta = -4.0 - (goalDiff >= 3 ? 2.5 : 0) - (m.is_knockout ? 1.5 : 0);
    } else {
      delta = (isUnderdogObj ? -1.8 : -2.6) - (goalDiff >= 3 ? 2.0 : 0) - (m.is_knockout ? 1.2 : 0);
    }
  }

  if (b.loss_streak >= 4) delta -= isUnderdogObj ? 2.2 : 3.8;
  else if (b.loss_streak >= 3 && !isUnderdogObj) delta -= 2.2;
  else if (b.winless_streak >= 5 && isGiantObj) delta -= 2.0;
  else if (b.recent_results.slice(0, 4).length === 4 && b.recent_results.slice(0, 4).every((x: string) => x === 'W')) delta += 1.6;

  // League standing pressure (activates after 10 league games for a fair quarter-season sample)
  const standings = computeStandings(save, club.league_code, season);
  const myRow = standings.find((r) => r.club_id === cid);
  const nTeams = Math.max(18, standings.length);
  if (myRow && myRow.p >= 1 && curStint && curStint.club_id === cid) {
    curStint.best_rank = Math.min(curStint.best_rank || 99, myRow.rank);
  }
  if (myRow && myRow.p >= 10) {
    const inRelZone = BIG5_CODES.includes(club.league_code) && myRow.rank > nTeams - 3;
    if (myRow.rank <= obj.target_rank) {
      if (b.confidence < 92) delta += 1.6;
    } else if (myRow.rank <= obj.safe_rank) {
      if (b.confidence < 66) delta += 0.6;
    } else if (myRow.rank > obj.danger_rank || (inRelZone && obj.code !== 'survival')) {
      delta -= myRow.rank > obj.danger_rank + 3 || (inRelZone && ['title', 'ucl', 'euro'].includes(obj.code)) ? 4.4 : 3.0;
    } else if (myRow.rank > obj.safe_rank) {
      delta -= 1.2;
    }
  }

  // Dressing room morale & club financial health
  const first = save.players.filter((p: any) => p.club_id === cid && !p.retired && !p.is_youth);
  const avgMorale = first.length ? first.reduce((s: number, p: any) => s + (p.morale ?? 75), 0) / first.length : 75;
  if (avgMorale < 52) delta -= 2.0;
  else if (avgMorale >= 82 && delta > 0) delta += 0.5;
  if ((club?.balance || 0) < 0) delta -= 1.5;

  // Club culture / patience modifier
  if (b.patience === 'strict') {
    delta = delta < 0 ? delta * 1.18 : delta * 0.92;
  } else if (b.patience === 'patient') {
    delta = delta < 0 ? delta * 0.78 : delta * 1.05;
  }

  b.confidence = Math.max(0, Math.min(99, Math.round((b.confidence ?? 68) + delta)));

  // Update board commentary
  if (b.confidence >= 84) b.last_note = '战绩出色，董事会与球迷对你高度满意';
  else if (b.confidence >= 65) b.last_note = '整体表现符合预期，帅位稳固';
  else if (b.confidence >= 45) b.last_note = '近期起伏较大，董事会希望尽快稳定拿分';
  else if (b.confidence >= 28) b.last_note = '战绩明显落后赛季目标，高层耐心正在消耗';
  else b.last_note = '帅位岌岌可危，董事会随时可能启动换帅程序';

  // Active 3-match Ultimatum evaluation
  if (b.ultimatum) {
    const pts = res > 0 ? 3 : res === 0 ? 1 : 0;
    b.ultimatum.points_earned += pts;
    b.ultimatum.matches_left -= 1;
    if (b.ultimatum.points_earned >= b.ultimatum.points_needed) {
      b.ultimatum = null;
      b.confidence = Math.max(b.confidence, 46);
      b.warning_sent = false;
      b.last_note = '顶住最后通牒压力带队反弹，暂时解除下课危机';
      addInbox(
        save, m.match_date, 'board',
        `危机解除：${club.name} 董事会肯定你的临场反弹`,
        `你在最后通牒期间顶住压力完成了拿分要求，董事会决定继续信任你（当前信任度恢复至 ${b.confidence}）。`
      );
      return;
    }
    const maxPossible = b.ultimatum.points_earned + b.ultimatum.matches_left * 3;
    if (b.ultimatum.matches_left <= 0 || maxPossible < b.ultimatum.points_needed) {
      triggerSacking(
        save, m.match_date,
        `未能完成董事会最后通牒考核（仅获 ${b.ultimatum.points_earned}/${b.ultimatum.points_needed} 分，当前联赛第 ${myRow?.rank || '-'} 名），俱乐部决定立即换帅`
      );
      return;
    }
    return;
  }

  // Honeymoon protection: first 8 matches at a club cannot trigger ultimatum or sacking
  if (b.matches_managed_at_club < 8) return;

  // Real-world guard: never issue ultimatum/sacking if currently AT OR ABOVE safe_rank (unless 5+ straight collapse)
  const belowSafe = !myRow || myRow.rank > obj.safe_rank;

  // Catastrophic direct collapse safety valve (e.g. losing 4+ straight with confidence <= 8)
  if (b.confidence <= 8 && b.matches_managed_at_club >= 14 && b.loss_streak >= 4 && (belowSafe || b.loss_streak >= 5)) {
    triggerSacking(
      save, m.match_date,
      `球队遭遇 ${b.loss_streak} 连败且排名跌至第 ${myRow?.rank || '-'} 名，更衣室与董事会全面失去信任`
    );
    return;
  }

  // Stage 2: Issue 3-Match Ultimatum when confidence drops to <= 25 (after >= 10 matches and underperforming)
  if (b.confidence <= 25 && b.matches_managed_at_club >= 10 && (belowSafe || b.loss_streak >= 5)) {
    const ptsNeeded = ['title', 'ucl', 'promotion'].includes(obj.code) ? 5 : ['euro', 'midtable', 'top_half'].includes(obj.code) ? 4 : 3;
    b.ultimatum = {
      matches_left: 3,
      total_matches: 3,
      points_needed: ptsNeeded,
      points_earned: 0,
      issued_date: m.match_date,
      reason: `联赛第 ${myRow?.rank || '-'} 名（目标：${obj.label}）`,
    };
    b.warning_sent = true;
    b.last_note = `董事会发出最后通牒：未来 3 场必须至少拿下 ${ptsNeeded} 分`;
    addInbox(
      save, m.match_date, 'board',
      `最后通牒：${club.name} 董事会要求 3 场内至少拿 ${ptsNeeded} 分！`,
      `由于近期战绩严重低于「${obj.label}」的赛季预期（目前联赛第 ${myRow?.rank || '-'} 名，信任度 ${b.confidence}），董事会已向你发出最后通牒：\n未来 3 场正式比赛必须至少取得 ${ptsNeeded} 分，否则将立即解除主教练职务！`
    );
    return;
  }

  // Stage 1: Formal Board Warning when confidence <= 40
  if (!b.warning_sent && b.confidence <= 40) {
    b.warning_sent = true;
    addInbox(
      save, m.match_date, 'board',
      `董事会警告：${club.name} 近期战绩未达预期`,
      `董事会对你目前的带队成绩表示担忧（当前联赛第 ${myRow?.rank || '-'} 名，赛季目标：${obj.label}，信任度 ${b.confidence}/100）。请尽快调整阵容与战术扭转颓势，避免触发下课危机。`
    );
  } else if (b.warning_sent && b.confidence >= 58) {
    b.warning_sent = false;
  }
}

const LEAGUE_NAMES_ZH_LOCAL: Record<string, string> = {
  GB1: '英超联赛', GB2: '英冠联赛', GB3: '英甲联赛', GB4: '英乙联赛',
  ES1: '西甲联赛', ES2: '西乙联赛', ES3: '西协甲联赛', ES4: '西协乙联赛',
  IT1: '意甲联赛', IT2: '意乙联赛', IT3: '意丙联赛', IT4: '意丁联赛',
  L1: '德甲联赛', L2: '德乙联赛', L3: '德丙联赛', L4: '德国地区联赛',
  FR1: '法甲联赛', FR2: '法乙联赛', FR3: '法丙联赛', FR4: '法丁联赛',
};

function getLeagueTierLocal(lg: string): number {
  if (!lg) return 9;
  if (BIG5_CODES.includes(lg)) return 1;
  if (/^(GB|ES|IT|FR)2$|^L2$/.test(lg)) return 2;
  if (/^(GB|ES|IT|FR)3$|^L3$/.test(lg)) return 3;
  if (/^(GB|ES|IT|FR)4$|^L4$/.test(lg)) return 4;
  return 5;
}

function evaluateEndOfSeasonBoard(
  save: any,
  oldSeason: number,
  oldLg: string,
  oldRank: number,
  nTeams: number,
  newLg: string,
  eComp: string,
  eStage: string
) {
  ensureBoardAndCareer(save);
  const cid = Number(save.meta.player_club_id);
  const club = save.clubs[String(cid)];
  const b = save.board;
  const career = save.manager_career;
  const obj = b.objective || computeBoardObjective(save, cid, oldSeason);
  const wonTopLeague = BIG5_CODES.includes(oldLg) && oldRank === 1;
  const wonDivisionTitle = !wonTopLeague && oldRank === 1;
  const wonLeague = wonTopLeague || wonDivisionTitle;
  const wonUCL = eComp === 'UCL' && eStage === 'WINNER';
  const wonMajorEuro = (eComp === 'UCL' || eComp === 'UEL') && eStage === 'WINNER';
  const seasonTrophiesArr: any[] = Array.isArray(save.season_trophies_won) ? save.season_trophies_won : [];
  const cupWinsCount = seasonTrophiesArr.filter((t) => t?.comp === 'CUP' || t?.comp === 'LCUP').length;
  const totalSeasonTrophies = (wonLeague ? 1 : 0) + seasonTrophiesArr.length;
  const wonAnyTrophy = wonLeague || wonMajorEuro || Boolean(b.season_won_cup) || seasonTrophiesArr.length > 0;
  const oldTier = getLeagueTierLocal(oldLg);
  const newTier = getLeagueTierLocal(newLg);
  const relegated = newTier > oldTier;
  const promoted = newTier < oldTier;
  const oldLgName = LEAGUE_NAMES_ZH_LOCAL[oldLg] || oldLg;

  if (wonLeague) {
    if (wonTopLeague) career.trophies_league += 1;
    const curStint = career.history[0];
    if (curStint && curStint.club_id === cid) curStint.trophies += 1;
  }

  // Grade S / A / B / C / D / F
  let grade: 'S' | 'A' | 'B' | 'C' | 'D' | 'F' = 'B';
  let summary = '';
  if (wonTopLeague && wonUCL && cupWinsCount >= 2) {
    grade = 'S';
    summary = `包揽${oldLgName}、欧冠及国内双杯共 ${totalSeasonTrophies} 座桂冠，铸就史诗级赛季大满贯王朝，载入世界足坛史册！`;
  } else if (wonTopLeague && wonUCL && cupWinsCount >= 1) {
    grade = 'S';
    summary = `加冕${oldLgName}、欧冠与国内杯赛三冠王伟业，缔造震古烁今的赛季大满贯传奇！`;
  } else if (wonTopLeague && wonUCL) {
    grade = 'S';
    summary = `同时问鼎${oldLgName}与欧洲冠军联赛双冠王，统治国内与欧洲足坛的完美赛季！`;
  } else if (wonTopLeague || wonUCL || promoted || wonDivisionTitle) {
    grade = 'S';
    summary = wonTopLeague
      ? `勇夺${oldLgName}冠军，缔造辉煌赛季！`
      : wonDivisionTitle && promoted
      ? `以王者之姿勇夺${oldLgName}冠军并成功升级，圆满超额完成任务！`
      : promoted
      ? '成功带队实现升级，圆满超额完成任务！'
      : wonDivisionTitle
      ? `强势问鼎${oldLgName}冠军，表现令董事会与球迷沸腾！`
      : '登顶欧洲之巅，俱乐部历史上浓墨重彩的一季！';
  } else if (oldRank <= obj.target_rank || wonMajorEuro) {
    grade = 'A';
    summary = `圆满完成「${obj.label}」目标（联赛第 ${oldRank} 名），董事会高度认可。`;
  } else if (oldRank <= obj.safe_rank || wonAnyTrophy) {
    grade = 'B';
    summary = `基本达到赛季及格线（联赛第 ${oldRank} 名），整体表现稳健。`;
  } else if (!relegated && oldRank <= obj.danger_rank) {
    grade = 'C';
    summary = `联赛第 ${oldRank} 名略低于「${obj.label}」预期，新赛季需要尽快证明自己。`;
  } else if (!relegated) {
    grade = 'D';
    summary = `联赛仅获第 ${oldRank} 名，远未达到「${obj.label}」要求，董事会深感失望。`;
  } else {
    grade = 'F';
    summary = `球队不幸降级（第 ${oldRank}/${nTeams} 名），俱乐部声望与财政遭受重创。`;
  }

  // Reputation adjustment
  const repDeltaMap: Record<string, number> = { S: 5, A: 3, B: 1, C: 0, D: -3, F: -6 };
  const overperfBonus = BIG5_CODES.includes(oldLg) && obj.expected_rank - oldRank >= 5 ? 2 : 0;
  career.reputation = Math.max(46, Math.min(99, (career.reputation || 68) + (repDeltaMap[grade] || 0) + overperfBonus));

  // End-of-season sacking check!
  let sacked = false;
  let sackReason = '';
  if (relegated && obj.code !== 'survival') {
    sacked = true;
    sackReason = `球队意外从顶级联赛降级（第 ${oldRank} 名，原目标：${obj.label}），董事会决定在赛季末解除主帅职务`;
  } else if (['title', 'ucl'].includes(obj.code) && oldRank > 10 && !wonMajorEuro) {
    sacked = true;
    sackReason = `作为争冠/欧冠级别豪门仅获联赛第 ${oldRank} 名且无欧战锦标，董事会决定换帅重组`;
  } else if (b.confidence < 26 && oldRank > obj.safe_rank && !wonAnyTrophy) {
    sacked = true;
    sackReason = `整个赛季未能完成「${obj.label}」且董事会信任度跌破底线（${b.confidence}/100），俱乐部决定不再续任`;
  }

  if (sacked) {
    triggerSacking(save, `${oldSeason + 1}-06-15`, sackReason, false);
    return { grade, summary, sacked: true, sack_reason: sackReason, new_reputation: career.reputation };
  }

  // Survived! Refresh board confidence & next-season objective
  const gradeBoost: Record<string, number> = { S: 16, A: 10, B: 4, C: -4, D: -10, F: -14 };
  const nextConf = Math.max(46, Math.min(92, Math.round((b.confidence || 68) * 0.55 + 32 + (gradeBoost[grade] || 0))));
  b.confidence = nextConf;
  b.patience = getClubPatience(cid);
  b.objective = computeBoardObjective(save, cid, oldSeason + 1);
  b.ultimatum = null;
  b.warning_sent = nextConf <= 48;
  b.loss_streak = 0;
  b.winless_streak = 0;
  b.recent_results = [];
  b.season_won_cup = false;
  b.last_note = `新赛季董事会目标：「${b.objective.label}」`;

  if ((grade === 'S' || grade === 'A') && (club?.reputation || 75) < 86 && career.reputation >= 80) {
    addInbox(
      save, `${oldSeason + 1}-07-01`, 'board',
      `执教声望飙升：多家欧洲豪门正在关注你的动向`,
      `凭借在 ${club.name} 的出色执教表现，你的主帅声望已升至 ${career.reputation}！若有意接受更大豪门挑战，可随时在主帅主页选择离任进入执教市场。`
    );
  }

  return {
    grade,
    summary,
    sacked: false,
    sack_reason: '',
    new_confidence: nextConf,
    new_objective: b.objective.label,
    new_reputation: career.reputation,
  };
}

function maybeGenerateAiManagerNews(save: any, curDate: string) {
  if (isBeginnerSave(save)) return;
  const month = Number(curDate.slice(5, 7));
  if (month >= 6 && month <= 9) return; // Don't sack AI coaches in summer/September
  if (Math.random() > 0.22) return;
  const season = Number(save.meta.current_season);
  const myCid = Number(save.meta.player_club_id);
  if (!save.ai_sacked_this_season) save.ai_sacked_this_season = [];

  for (const lg of shuffle([...BIG5_CODES])) {
    const st = computeStandings(save, lg, season);
    if (!st.length || st[0].p < 9) continue;
    const victim = st.find((r) => {
      if (r.club_id === myCid) return false;
      if (save.ai_sacked_this_season.includes(`${season}:${r.club_id}`)) return false;
      const cl = save.clubs[String(r.club_id)];
      if (!cl) return false;
      return (cl.reputation >= 84 && r.rank >= 11) || (cl.reputation >= 78 && r.rank >= st.length - 3);
    });
    if (victim) {
      const cl = save.clubs[String(victim.club_id)];
      save.ai_sacked_this_season.push(`${season}:${victim.club_id}`);
      // New-manager bounce effect on AI club form!
      cl.season_form = Math.min(1.2, (cl.season_form || 0) + 0.8);
      addInbox(
        save, curDate, 'board',
        `联赛换帅动态：${cl.name} 宣布解雇主教练`,
        `由于本赛季战绩远低于预期（目前仅排联赛第 ${victim.rank} 位，${victim.w}胜${victim.d}平${victim.l}负），${cl.name} 董事会宣布立即换帅以图止颓。`
      );
      return;
    }
  }
}

const MANAGER_RIVAL_PAIRS = new Set([
  '418:131', '131:418', '418:13', '13:418', // Real Madrid <-> Barca / Atletico
  '985:31', '31:985', '985:281', '281:985', // Man Utd <-> Liverpool / Man City
  '11:148', '148:11', // Arsenal <-> Tottenham
  '46:5', '5:46', '46:506', '506:46', // Inter <-> AC Milan / Juventus
  '27:16', '16:27', // Bayern <-> Dortmund
  '16:33', '33:16', // Dortmund <-> Schalke 04 (Ruhr Derby)
]);

function calcManagerBuyoutFee(myClub: any, mgrRep: number): number {
  if (!myClub) return 0;
  const base = (myClub.reputation || 72) >= 88 ? 8_000_000 : (myClub.reputation || 72) >= 80 ? 4_500_000 : 2_000_000;
  const repMult = Math.max(0.7, Math.min(1.5, (mgrRep || 72) / 78));
  return Math.max(500_000, Math.round((base * repMult) / 500_000) * 500_000);
}

function evaluateClubHireChance(
  save: any,
  targetClub: any,
  myClub: any | null,
  st: { rank: number; p: number; total: number },
  obj: any
) {
  ensureBoardAndCareer(save);
  const season = Number(save.meta.current_season);
  const mgrRep = save.manager_career.reputation || 68;
  const isUnemployed = save.meta.is_unemployed === '1';
  const sackedHere = Number(save.board?.last_sacked_club_id || 0) === targetClub.club_id;
  const isRival = Boolean(!isUnemployed && myClub && MANAGER_RIVAL_PAIRS.has(`${myClub.club_id}:${targetClub.club_id}`));
  const isAiSacked = (save.ai_sacked_this_season || []).includes(`${season}:${targetClub.club_id}`);
  const underperf = st.p >= 6 ? Math.max(0, st.rank - obj.expected_rank) : 0;
  const vacancyStatus = isAiSacked ? '帅位空缺' : underperf >= 3 ? '帅位动摇' : '潜在机会';

  const buyoutFee = isUnemployed ? 0 : calcManagerBuyoutFee(myClub, mgrRep);
  const trophies =
    (save.manager_career.trophies_league || 0) +
    (save.manager_career.trophies_ucl || 0) * 2 +
    (save.manager_career.trophies_uel || 0) +
    (save.manager_career.trophies_cup || 0);

  let score = 58 + (mgrRep - targetClub.reputation) * 3.4;
  if (isAiSacked) score += 16;
  else if (underperf >= 3) score += 10;
  else score -= 12; // Incumbent manager is doing fine -> harder to pry job open!

  if (trophies > 0) score += Math.min(14, trophies * 4);
  if (save.manager_career.total_matches >= 15) {
    const winRate = save.manager_career.total_wins / save.manager_career.total_matches;
    if (winRate >= 0.62) score += 8;
    else if (winRate < 0.35) score -= 12;
  }
  if (!isUnemployed && buyoutFee > (targetClub.transfer_budget || 10_000_000) * 0.35) {
    score -= 10; // Target club hesitates to pay steep buyout
  }
  if (sackedHere) score = 5;
  if (isRival) score -= 48;

  const pct = Math.max(5, Math.min(95, Math.round(score)));
  const label = pct >= 78 ? '极高' : pct >= 58 ? '较大' : pct >= 38 ? '有一定机会' : pct >= 20 ? '难度较大' : '几乎无望';
  let assessment = '声望与执教履历符合俱乐部预期';
  if (sackedHere) assessment = '近期刚被该俱乐部解雇，短期内无可能回归';
  else if (isRival) assessment = `对方是 ${myClub?.name} 的百年死敌，直接跨阵营执教阻力极大`;
  else if (mgrRep < targetClub.reputation - 8) assessment = `你的主帅声望(${mgrRep})暂低于该俱乐部要求(${targetClub.reputation})`;
  else if (isAiSacked) assessment = '对方刚刚解雇主帅，正急于寻找新掌舵人';
  else if (underperf >= 3) assessment = `对方目前仅排第 ${st.rank} 位，高层正在暗中考察换帅人选`;
  else assessment = '现任主帅成绩尚可，需凭借高声望打动对方董事会';

  return {
    vacancy_status: vacancyStatus,
    hire_chance_pct: pct,
    hire_chance_label: label,
    assessment,
    is_rival: isRival,
    buyout_fee: buyoutFee,
  };
}

function maybeGeneratePoachingOffer(save: any, curDate: string, forceSummer = false) {
  if (isBeginnerSave(save)) return;
  ensureBoardAndCareer(save);
  if (!save.poaching_offers) save.poaching_offers = [];
  // Expire outdated pending offers
  for (const o of save.poaching_offers) {
    if (o.status === 'PENDING' && o.expires_date && o.expires_date < curDate) {
      o.status = 'EXPIRED';
    }
  }
  if (save.meta.is_unemployed === '1') return;

  const pending = save.poaching_offers.filter((o: any) => o.status === 'PENDING');
  if (pending.length >= 2) return;

  const cid = Number(save.meta.player_club_id);
  const season = Number(save.meta.current_season);
  const myClub = save.clubs[String(cid)];
  const b = save.board;
  const mgrRep = save.manager_career.reputation || 68;
  const month = Number(curDate.slice(5, 7));

  if (!forceSummer && (b.matches_managed_at_club || 0) < 7) return;
  if (!forceSummer && (b.confidence || 0) < 66 && mgrRep < 80) return;

  const chance = forceSummer ? 0.65 : (month >= 11 || month <= 2 || month === 5 || month === 6) ? 0.16 : 0.08;
  if (Math.random() > chance) return;

  const recentClubIds = new Set(save.poaching_offers.slice(0, 8).map((o: any) => o.club_id));
  const standingMap = new Map<number, { rank: number; p: number; total: number }>();
  for (const lg of BIG5_CODES) {
    const st = computeStandings(save, lg, season);
    st.forEach((r) => standingMap.set(r.club_id, { rank: r.rank, p: r.p, total: st.length }));
  }

  const candidates = (Object.values(save.clubs) as any[]).filter((c) => {
    if (!BIG5_CODES.includes(c.league_code)) return false;
    if (c.club_id === cid || recentClubIds.has(c.club_id)) return false;
    if (MANAGER_RIVAL_PAIRS.has(`${cid}:${c.club_id}`)) return false;
    // Target club wants a manager near or slightly below its reputation, and is a step up OR peer giant in need
    const isStepUp = c.reputation >= (myClub?.reputation || 70) + 2;
    const isPeerGiant = c.reputation >= 85 && (myClub?.reputation || 70) >= 82;
    const repReachable = c.reputation <= mgrRep + 8 && c.reputation >= Math.max(72, mgrRep - 8);
    if (!repReachable || (!isStepUp && !isPeerGiant)) return false;
    const st = standingMap.get(c.club_id);
    const obj = computeBoardObjective(save, c.club_id, season);
    const isAiSacked = (save.ai_sacked_this_season || []).includes(`${season}:${c.club_id}`);
    const struggling = st && st.p >= 6 && st.rank > obj.safe_rank;
    return forceSummer || isAiSacked || struggling || (isStepUp && (b.confidence || 0) >= 78);
  });

  if (!candidates.length) return;
  const target = candidates[Math.floor(Math.random() * candidates.length)];
  const obj = computeBoardObjective(save, target.club_id, season);
  const st = standingMap.get(target.club_id) || { rank: obj.expected_rank, p: 0, total: 20 };
  const buyout = calcManagerBuyoutFee(myClub, mgrRep);

  save.next_poach_id = (save.next_poach_id || 0) + 1;
  const offer = {
    offer_id: save.next_poach_id,
    club_id: target.club_id,
    club_name: target.name,
    logo_url: target.logo_url || '',
    league_code: target.league_code,
    reputation: target.reputation,
    transfer_budget: target.transfer_budget,
    current_rank: st.rank,
    played_games: st.p,
    total_teams: st.total,
    objective_label: obj.label,
    euro_goal: obj.euro_goal,
    buyout_fee: buyout,
    source: 'poach',
    pitch:
      target.reputation > (myClub?.reputation || 70)
        ? `${target.name} 高层高度欣赏你在 ${myClub?.name} 的执教成绩，愿支付 ${fmtEurLocal(buyout)} 违约金挖角，并提供 ${fmtEurLocal(target.transfer_budget)} 转会预算！`
        : `${target.name} 正在寻求顶级名帅重塑王朝，愿支付 ${fmtEurLocal(buyout)} 违约金邀请你立即接手！`,
    created_date: curDate,
    expires_date: addDays(curDate, 21),
    status: 'PENDING',
  };
  save.poaching_offers.unshift(offer);
  addInbox(
    save, curDate, 'board',
    `豪门挖角：${target.name} 正式邀请你跳槽执教`,
    `${offer.pitch}\n本赛季目标：${obj.label}。你可以前往主帅主页的「换东家 / 跳槽市场」决定接受跳槽或拒绝邀约向现东家表忠心（有效期至 ${offer.expires_date}）。`
  );
}

function getCountryPrefixForCup(lg: string): string {
  if (!lg) return '';
  if (lg.startsWith('GB')) return 'GB';
  if (lg.startsWith('ES')) return 'ES';
  if (lg.startsWith('IT')) return 'IT';
  if (lg.startsWith('FR')) return 'FR';
  if (/^L\d/.test(lg)) return 'L';
  return lg;
}

function syncDomesticCupsForClubSwitch(
  save: any,
  oldCid: number,
  oldLg: string,
  newClubId: number,
  newLg: string,
  season: number,
  curDate: string
) {
  if (!newLg || !CUP_NAMES[newLg]) return;
  const oldCountry = getCountryPrefixForCup(oldLg);
  const newCountry = getCountryPrefixForCup(newLg);
  const nextMid = () => {
    save.next_match_id = (save.next_match_id || 0) + 1;
    return save.next_match_id;
  };

  // Backfill cup_country on any legacy single-country domestic cup fixtures (NEVER delete or reset any country's cup!)
  if (oldCountry) {
    for (const f of save.fixtures || []) {
      if (f.season === season && (f.competition === 'CUP' || f.competition === 'LCUP') && !f.cup_country && !f.old_country_cup) {
        f.cup_country = oldCountry;
      }
    }
  }

  let addedNew = false;
  // Ensure newCountry has its own independent CUP & LCUP if this is a legacy save missing them
  const newMainExisting = (save.fixtures || []).filter(
    (f: any) => f.season === season && f.competition === 'CUP' && f.cup_country === newCountry && !f.old_country_cup
  );
  if (newMainExisting.length === 0 && curDate <= `${season + 1}-05-05`) {
    const cupPool = buildMainCupPool(save.clubs, newClubId, newLg);
    const mainDates = getMainCupDates(newLg, season);
    const startDate = mainDates[1] > curDate ? mainDates[1] : addDays(curDate, 7);
    save.fixtures.push(...generateCupR16(cupPool, season, 'CUP', CUP_NAMES[newLg] || '国内杯赛', startDate, nextMid, newCountry));
    addedNew = true;
  } else if (newMainExisting.length > 0 && !newMainExisting.some((f: any) => f.played)) {
    // Cup exists and hasn't kicked off yet: make sure the user's new club is in the draw
    const alreadyIn = newMainExisting.some((f: any) => f.home_club_id === newClubId || f.away_club_id === newClubId);
    if (!alreadyIn) {
      const swapTarget = newMainExisting.find((f: any) => f.home_club_id === oldCid || f.away_club_id === oldCid) || newMainExisting[newMainExisting.length - 1];
      if (swapTarget) {
        if (swapTarget.home_club_id === oldCid) swapTarget.home_club_id = newClubId;
        else swapTarget.away_club_id = newClubId;
      }
    }
  }

  const secCfg = getSecondaryCupConfig(newLg, season);
  const newSecExisting = (save.fixtures || []).filter(
    (f: any) => f.season === season && f.competition === 'LCUP' && f.cup_country === newCountry && !f.old_country_cup
  );
  if (secCfg && newSecExisting.length === 0) {
    const newSecCup = generateSecondaryCup(save.clubs, newClubId, newLg, season, nextMid);
    const validSec: any[] = [];
    for (const m of newSecCup) {
      if (m.match_date > curDate) validSec.push(m);
      else if (secCfg.teams === 16 && curDate <= `${season + 1}-02-01`) {
        m.match_date = addDays(curDate, 5);
        validSec.push(m);
      }
    }
    if (validSec.length > 0) {
      save.fixtures.push(...validSec);
      addedNew = true;
    }
  } else if (newSecExisting.length > 0 && !newSecExisting.some((f: any) => f.played) && secCfg?.teams === 16) {
    const alreadyIn = newSecExisting.some((f: any) => f.home_club_id === newClubId || f.away_club_id === newClubId);
    if (!alreadyIn) {
      const swapTarget = newSecExisting.find((f: any) => f.home_club_id === oldCid || f.away_club_id === oldCid) || newSecExisting[newSecExisting.length - 1];
      if (swapTarget) {
        if (swapTarget.home_club_id === oldCid) swapTarget.home_club_id = newClubId;
        else swapTarget.away_club_id = newClubId;
      }
    }
  }

  if (addedNew) {
    deconflictEuroFixtures(save.fixtures, season, addDays(curDate, 1), save.clubs);
  }
}

function switchManagerToClub(save: any, newClubId: number, switchMode: 'poach' | 'unemployed', buyoutFee = 0) {
  ensureBoardAndCareer(save);
  const newClub = save.clubs[String(newClubId)];
  if (!newClub) throw new Error('目标俱乐部不存在');
  const oldCid = Number(save.meta.player_club_id);
  const oldClub = save.clubs[String(oldCid)];
  const oldLg = oldClub?.league_code || '';
  const season = Number(save.meta.current_season);
  const curDate = save.meta.current_date;
  const mgrName = save.meta.manager_name || '主教练';

  // Pay buyout compensation if poaching from an active job!
  if (switchMode === 'poach' && oldClub && oldCid !== newClubId && buyoutFee > 0) {
    oldClub.balance = (oldClub.balance || 0) + buyoutFee;
    oldClub.transfer_budget = (oldClub.transfer_budget || 0) + Math.round(buyoutFee * 0.6);
    newClub.balance = Math.max(0, (newClub.balance || 0) - buyoutFee);
  }

  // Close any open stint cleanly
  const prevStint = save.manager_career.history[0];
  if (prevStint && prevStint.status === '执教中') {
    prevStint.to_season = season;
    prevStint.status = '跳槽离任';
  }

  save.meta.player_club_id = String(newClubId);
  save.meta.is_unemployed = '0';
  save.job_offers = [];
  save.transfer_offers = [];
  if (save.poaching_offers) {
    for (const o of save.poaching_offers) {
      if (o.status === 'PENDING') o.status = o.club_id === newClubId ? 'ACCEPTED' : 'EXPIRED';
    }
  }

  const newObj = computeBoardObjective(save, newClubId, season);
  save.board = {
    confidence: switchMode === 'poach' ? 74 : 70,
    patience: getClubPatience(newClubId),
    objective: newObj,
    matches_managed_at_club: 0,
    recent_results: [],
    winless_streak: 0,
    loss_streak: 0,
    warning_sent: false,
    ultimatum: null,
    last_note:
      switchMode === 'poach'
        ? `重金挖角上任，董事会期待你率队实现「${newObj.label}」`
        : `新官上任，董事会期待你率队实现「${newObj.label}」`,
    season_won_cup: false,
    sacked: false,
    sack_reason: '',
    sack_date: '',
    last_sacked_club_id: save.board?.last_sacked_club_id || 0,
  };

  save.manager_career.history.unshift({
    club_id: newClubId,
    club_name: newClub.name,
    league_code: newClub.league_code,
    from_season: season,
    to_season: season,
    matches: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    best_rank: 99,
    trophies: 0,
    status: '执教中',
  });

  if ((save.meta.game_mode || 'pro') === 'beginner') {
    aiAutoManageLineup(save, newClubId);
    aiAutoManageTraining(save);
  } else {
    ensureClubLineup(save, newClubId);
  }
  assignDefaultSquadRoles(save, newClubId);
  syncDomesticCupsForClubSwitch(save, oldCid, oldLg, newClubId, newClub.league_code, season, curDate);

  const remNew = save.fixtures.some(
    (f: any) => f.season === season && !f.played && (f.home_club_id === newClubId || f.away_club_id === newClubId)
  );
  save.meta.season_finished = remNew ? '0' : '1';

  addInbox(
    save, curDate, 'board',
    switchMode === 'poach'
      ? `官宣跳槽：${newClub.name} 签下 ${mgrName}（违约金 ${fmtEurLocal(buyoutFee)}）`
      : `正式上任：${mgrName} 出任 ${newClub.name} 主教练`,
    switchMode === 'poach'
      ? `${newClub.name} 向 ${oldClub?.name || '老东家'} 支付 ${fmtEurLocal(buyoutFee)} 违约金完成换帅！\n本赛季目标：${newObj.label}（${newObj.euro_goal}）。\n当前可用转会预算：${fmtEurLocal(newClub.transfer_budget)}，你享有前 8 场执教适应期。`
      : `${newClub.name} 董事会热烈欢迎你的加盟！\n本赛季目标：${newObj.label}（${newObj.euro_goal}）。\n当前可用转会预算：${fmtEurLocal(newClub.transfer_budget)}，你享有前 8 场执教适应期，请带领球队开启新篇章！`
  );

  save.updated_at = Date.now();
  return newObj;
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
          name: toSimplifiedZh(cinfo[0]),
          country: cinfo[1],
          logo_url: fixLogoUrl(cinfo[2]),
          league_code: r[2],
          hist_rank: r[3],
          hist_manager: r[4],
          transfer_budget: r[5],
          wage_budget_weekly: r[6],
          balance: r[7],
          tv_revenue: r[8],
          reputation: r[9],
          xi_ovr: r[10],
          is_reserve_team: RESERVE_B_TEAM_IDS.has(r[0]),
          stars: (r[11] || []).map((s: any[]) => ({ name: toSimplifiedZh(s[0]), pos: s[1], base_ovr: s[2] })),
        };
      })
      .sort((a: any, b: any) => b.reputation - a.reputation || a.hist_rank - b.hist_rank);
    return { season, league, clubs };
  },

  async getSaves(ownerEmail?: string) {
    const [allLocal, cloudRows] = await Promise.all([idbListSaves(), listCloudSaves()]);
    const normEmail = ownerEmail?.trim().toLowerCase() || '';
    const filteredLocal = normEmail
      ? allLocal.filter((s) => (s.owner_email || '').toLowerCase() === normEmail)
      : allLocal;

    const localById = new Map<string, any>();
    for (const s of filteredLocal) localById.set(s.save_id, s);
    const cloudById = new Map<string, any>();
    for (const r of cloudRows) cloudById.set(r.save_id, r);

    const merged: any[] = [];
    const seen = new Set<string>();

    // 1. Process all local saves & sync discrepancies with cloud
    for (const s of filteredLocal) {
      seen.add(s.save_id);
      const cid = Number(s.meta.player_club_id);
      const club = s.clubs[String(cid)];
      const cr = cloudById.get(s.save_id);
      const localUpdated = Number(s.updated_at || 0);
      const cloudUpdated = Number(cr?.updated_at_ms || 0);

      if (!cr || localUpdated > cloudUpdated + 1500) {
        // Local save is not yet in cloud (e.g. existing PC save) or newer -> upload automatically!
        void scheduleCloudUpload(s, false);
      }

      if (cr && cloudUpdated > localUpdated + 1500) {
        // Cloud has a strictly newer version from another device -> show cloud's latest metadata (loadSave will auto-download!)
        merged.push({
          save_id: cr.save_id,
          owner_email: normEmail || s.owner_email || '',
          manager_name: cr.manager_name || s.meta.manager_name,
          club_id: cid,
          club_name: cr.club_name || club?.name || 'Unknown',
          league_code: cr.league_code || club?.league_code || 'GB1',
          season: cr.season || Number(s.meta.current_season),
          start_season: Number(s.meta.start_season),
          current_date: cr.current_date_str || s.meta.current_date,
          game_mode: cr.game_mode || s.meta.game_mode || 'pro',
          transfer_budget: club?.transfer_budget || 0,
          reputation: club?.reputation || 75,
          save_slot_name: cr.slot_name || s.meta.save_slot_name || '',
          is_manual_slot: Boolean(s.meta.is_manual_slot || cr.save_id.startsWith('save_slot_')),
          saved_from_id: s.meta.saved_from_id || '',
          updated_at: cloudUpdated,
          cloud_synced: true,
          cloud_newer: true,
        });
      } else {
        merged.push({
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
          save_slot_name: s.meta.save_slot_name || '',
          is_manual_slot: Boolean(s.meta.is_manual_slot),
          saved_from_id: s.meta.saved_from_id || '',
          updated_at: localUpdated,
          cloud_synced: Boolean(cr),
        });
      }
    }

    // 2. Include cloud-only saves from other devices!
    for (const cr of cloudRows) {
      if (seen.has(cr.save_id)) continue;
      merged.push({
        save_id: cr.save_id,
        owner_email: normEmail,
        manager_name: cr.manager_name || '主教练',
        club_id: 0,
        club_name: cr.club_name || '云端存档',
        league_code: cr.league_code || 'GB1',
        season: cr.season || 2022,
        start_season: cr.season || 2022,
        current_date: cr.current_date_str || '',
        game_mode: cr.game_mode || 'pro',
        transfer_budget: 0,
        reputation: 75,
        save_slot_name: cr.slot_name || '',
        is_manual_slot: cr.save_id.startsWith('save_slot_'),
        saved_from_id: '',
        updated_at: cr.updated_at_ms || 0,
        cloud_synced: true,
        cloud_only: true,
      });
    }

    merged.sort((a, b) => b.updated_at - a.updated_at);
    return { saves: merged };
  },

  async syncCloudSaves(ownerEmail?: string) {
    await flushPendingCloudUploads();
    return this.getSaves(ownerEmail);
  },

  async quickSave(saveId: string, note?: string) {
    const save = await loadSave(saveId);
    if (typeof note === 'string' && note.trim()) {
      save.meta.save_slot_name = note.trim().slice(0, 40);
    }
    save.updated_at = Date.now();
    save.last_manual_save_at = save.updated_at;
    await persistSave(save, true);
    const cid = Number(save.meta.player_club_id);
    const club = save.clubs[String(cid)];
    return {
      ok: true,
      save_id: saveId,
      saved_at: save.updated_at,
      current_date: save.meta.current_date,
      club_name: club?.name || '',
    };
  },

  async saveAsSlot(saveId: string, slotName: string, overwriteSlotId?: string) {
    const save = await loadSave(saveId);
    const clone = structuredClone(save);
    const newId =
      overwriteSlotId && overwriteSlotId !== saveId
        ? overwriteSlotId
        : `save_slot_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    clone.save_id = newId;
    clone.meta.save_id = newId;
    clone.meta.is_manual_slot = true;
    clone.meta.saved_from_id = save.meta.saved_from_id || saveId;
    clone.meta.save_slot_name = (slotName || '').trim().slice(0, 40) || `手动存档 ${save.meta.current_date}`;
    clone.updated_at = Date.now();
    clone.last_manual_save_at = clone.updated_at;
    await persistSave(clone, true);
    return {
      ok: true,
      save_id: newId,
      save_slot_name: clone.meta.save_slot_name,
      saved_at: clone.updated_at,
    };
  },

  async restoreFromSlot(targetSaveId: string, sourceSlotId: string) {
    const targetPrev = await loadSave(targetSaveId).catch(() => null);
    const source = await loadSave(sourceSlotId);
    const clone = structuredClone(source);
    // Preserve target save_id & main save identity while snapshots stay intact
    clone.save_id = targetSaveId;
    clone.meta.save_id = targetSaveId;
    clone.meta.is_manual_slot = false;
    clone.meta.save_slot_name = targetPrev?.meta?.is_manual_slot ? (targetPrev.meta.save_slot_name || '') : '';
    clone.updated_at = Date.now();
    // Clear any in-flight live match sessions for targetSaveId
    for (const k of Array.from(activeMatches.keys())) {
      if (String(k).startsWith(`${targetSaveId}:`)) activeMatches.delete(k);
    }
    await persistSave(clone, true);
    return {
      ok: true,
      save_id: targetSaveId,
      restored_date: clone.meta.current_date,
      restored_season: Number(clone.meta.current_season),
    };
  },

  async renameSaveSlot(saveId: string, newName: string) {
    const save = await loadSave(saveId);
    save.meta.save_slot_name = (newName || '').trim().slice(0, 40);
    save.updated_at = Date.now();
    await persistSave(save, true);
    return { ok: true, save_slot_name: save.meta.save_slot_name };
  },

  async exportSaveJson(saveId: string): Promise<string> {
    const save = await loadSave(saveId);
    return JSON.stringify(save);
  },

  async importSaveJson(jsonText: string, ownerEmail: string) {
    let parsed: any;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      throw new Error('JSON 格式解析失败，请确认导入的是有效的存档文件');
    }
    const check = validateSavePayload(parsed);
    if (!check.ok) {
      throw new Error(check.reason);
    }
    const newId = `save_imp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    parsed.save_id = newId;
    parsed.meta.save_id = newId;
    parsed.owner_email = ownerEmail.trim().toLowerCase();
    parsed.updated_at = Date.now();
    await persistSave(parsed, true);
    return { save_id: newId };
  },

  async createSave(season: number, clubId: number, managerName: string, ownerEmail = '', gameMode: 'pro' | 'beginner' = 'pro') {
    const [meta, core, snap, fixAll] = await Promise.all([
      fetchGzipJson('meta.json.gz'),
      fetchGzipJson('players_core.json.gz'),
      fetchGzipJson(`season_${season}.json.gz`),
      fetchGzipJson('fixtures.json.gz'),
      ensureEuroCalendarsLoaded(),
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
        club_id: cid, name: toSimplifiedZh(ci[0]), country: ci[1], logo_url: fixLogoUrl(ci[2]), league_code: r[2],
        reputation: r[9], transfer_budget: r[5], wage_budget_weekly: r[6], balance: r[7],
        tv_revenue: tv, commercial_revenue: comm, matchday_revenue: matchday, hist_base_budget: r[5],
        season_transfer_spend: 0, season_transfer_income: 0, season_prize_money: 0,
        formation: '4-3-3', tactics: { mentality: 0, pressing: 1, tempo: 1, width: 1 }, lineup: { starters: [], bench: [] },
        ucl_status: 'NONE', euro_comp: 'NONE', euro_stage: 'NONE',
        titles_league: 0, titles_ucl: 0, titles_uel: 0, titles_uecl: 0, titles_cup: 0,
      };
    }

    // Add all other global clubs from meta.clubs with real league codes & era-accurate budgets (Saudi, MLS, CSL, Portugal, Netherlands, Turkey, Brazil, Argentina, etc.)
    for (const [cidStr, ci] of Object.entries(meta.clubs) as [string, any[]][]) {
      if (!clubs[cidStr]) {
        const cid = Number(cidStr);
        const obj: any = {
          club_id: cid, name: toSimplifiedZh(ci[0]), country: ci[1] || '其他', logo_url: fixLogoUrl(ci[2] || ''), league_code: 'OTHER',
          reputation: 64, transfer_budget: 12_000_000, wage_budget_weekly: 120_000, balance: 18_000_000,
          tv_revenue: 8_000_000, commercial_revenue: 5_000_000, matchday_revenue: 3_000_000, hist_base_budget: 12_000_000,
          season_transfer_spend: 0, season_transfer_income: 0, season_prize_money: 0,
          formation: '4-3-3', tactics: { mentality: 0, pressing: 1, tempo: 1, width: 1 }, lineup: { starters: [], bench: [] },
          ucl_status: 'NONE', euro_comp: 'NONE', euro_stage: 'NONE', titles_league: 0, titles_ucl: 0, titles_uel: 0, titles_uecl: 0, titles_cup: 0,
        };
        applyGlobalClubProfile(obj, ci[3] || 'OTHER', season);
        clubs[cidStr] = obj;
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

    const destinySeed = Math.floor(Math.random() * 1_000_000_000) + 1;
    const players: any[] = [];
    for (const s of snap) {
      const pid = s[0];
      const cm = coreMap.get(pid);
      if (!cm || cm[7] > season) continue; // Strictly youth_entry_season <= season!
      const cid = clubs[String(s[1])] ? s[1] : 0;
      const mv = Math.max(50_000, (s[10] || 100) * 1000);
      const ovr = s[3];
      const pObj: any = {
        player_id: pid,
        name: cleanPlayerDisplayName(pid, cm[1]),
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
        season_injury_days: 0,
        exp_ceiling_delta: 0,
        transfer_listed: 0,
        loan_parent_club_id: 0,
        loan_wage_share: 1.0,
        loan_buy_option: 0,
        loan_until_season: 0,
        individual_focus: '',
        secondary_positions: [],
        position_train: '',
        position_train_progress: 0,
        season_apps: 0,
        season_starts: 0,
        season_goals: 0,
        season_assists: 0,
        season_rating_sum: 0,
        season_rating_cnt: 0,
        retired: 0,
      };
      pObj.secondary_positions = parseFifaSecondaryPositions(cm, pObj);
      initPlayerDestiny(pObj, season, destinySeed);
      players.push(pObj);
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

    // Ensure every active Big-5 & Tier-2 club has at least 18 players (fills rare historical Transfermarkt gaps like 2024 Atalanta/Monza)
    const tmpSaveForSquads = { clubs, players };
    for (const topLg of BIG5_CODES) {
      const topClubs = (Object.values(clubs) as any[]).filter((c) => c.league_code === topLg).map((c) => c.club_id);
      for (const tcid of topClubs) ensurePromotedClubSquad(tmpSaveForSquads, tcid, season);
    }
    for (const sec of Object.values(SECOND_TIER_MAP)) {
      const secClubs = (Object.values(clubs) as any[]).filter((c) => c.league_code === sec).map((c) => c.club_id);
      for (const scid of secClubs) ensurePromotedClubSquad(tmpSaveForSquads, scid, season);
      if (secClubs.length >= 12) fixtures.push(...generateBerger(secClubs, season, sec, nextMid));
    }

    // Assign exact real-world Tier-3 & Tier-4 pyramid divisions (e.g. GB3=24, GB4=24, ES3=20, ES4=20, IT3=20, IT4=20, L3=20, L4=18, FR3=18, FR4=18)
    assignExactPyramidTiers(clubs, players, season, meta);

    // Real Era-Accurate European Competitions:
    // - UCL: 32 teams (8 groups A-H × 4): Real Big-5 UEFA spots + real European non-Big-5 powerhouses (Porto, Benfica, Ajax, PSV, Celtic, Salzburg, etc.)
    // - UEL: 16 teams (4 groups A-D × 4): Real Big-5 5th-6th spots + European non-Big-5 clubs
    // - UECL: ONLY exists from 2021/22 onward! (16 teams: Big-5 7th spots + European clubs)
    const uclClubs: number[] = [];
    const uelClubs: number[] = [];
    const ueclClubs: number[] = [];
    const usedEuro = new Set<number>();
    for (const lg of BIG5_CODES) {
      const slots = getEuroSlots(lg, season);
      const ranked = meta.club_seasons
        .filter((r: any[]) => r[1] === season && r[2] === lg)
        .sort((a: any[], b: any[]) => a[3] - b[3])
        .map((r: any[]) => r[0]);
      for (const id of ranked.slice(0, slots.ucl)) { uclClubs.push(id); usedEuro.add(id); }
      for (const id of ranked.slice(slots.ucl, slots.ucl + slots.uel)) { if (!usedEuro.has(id)) { uelClubs.push(id); usedEuro.add(id); } }
      if (slots.uecl > 0) {
        for (const id of ranked.slice(slots.ucl + slots.uel, slots.ucl + slots.uel + slots.uecl)) { if (!usedEuro.has(id)) { ueclClubs.push(id); usedEuro.add(id); } }
      }
    }
    const targetUclTeams = season >= 2024 ? 36 : 32;
    uclClubs.push(...pickNonBig5EuroClubs(clubs, players, usedEuro, Math.max(0, targetUclTeams - uclClubs.length), 2));
    uelClubs.push(...pickNonBig5EuroClubs(clubs, players, usedEuro, Math.max(0, (season >= 2024 ? 36 : 16) - uelClubs.length), 2));
    if (season >= 2021) {
      ueclClubs.push(...pickNonBig5EuroClubs(clubs, players, usedEuro, Math.max(0, (season >= 2024 ? 36 : 16) - ueclClubs.length), 2));
    }
    uclClubs.forEach((id) => { if (clubs[String(id)]) { clubs[String(id)].ucl_status = 'GROUP'; clubs[String(id)].euro_comp = 'UCL'; clubs[String(id)].euro_stage = 'GROUP'; } });
    uelClubs.forEach((id) => { if (clubs[String(id)]) { clubs[String(id)].euro_comp = 'UEL'; clubs[String(id)].euro_stage = 'GROUP'; } });
    ueclClubs.forEach((id) => { if (clubs[String(id)]) { clubs[String(id)].euro_comp = 'UECL'; clubs[String(id)].euro_stage = 'GROUP'; } });
    if (season >= 2024 && uclClubs.length >= 36) {
      fixtures.push(...generateUclLeaguePhase(uclClubs, season, nextMid, clubs));
    } else {
      fixtures.push(...generateEuroGroups(uclClubs, season, 'UCL', nextMid, clubs, 8));
    }
    fixtures.push(...(season >= 2024 && uelClubs.length >= 36 ? generateUclLeaguePhase(uelClubs, season, nextMid, clubs, 'UEL') : generateEuroGroups(uelClubs, season, 'UEL', nextMid, clubs, 4)));
    if (season >= 2021 && ueclClubs.length >= 16) {
      fixtures.push(...(season >= 2024 && ueclClubs.length >= 36 ? generateUclLeaguePhase(ueclClubs, season, nextMid, clubs, 'UECL') : generateEuroGroups(ueclClubs, season, 'UECL', nextMid, clubs, 4)));
    }

    // All 5 countries' independent Domestic Main Cups & League/Super Cups (preserved across international job switches!)
    const myClub = clubs[String(clubId)];
    fixtures.push(...generateAllDomesticCupsForSeason(clubs, season, nextMid, clubId));
    for (const sec of Object.values(SECOND_TIER_MAP)) {
      spreadSyntheticLeagueRounds(fixtures, clubs, season, sec);
    }
    splitUclTueWed(fixtures, season);
    enforceSeasonScheduleIntegrity(fixtures, clubs, season);

    const saveId = `save_${season}_${clubId}_${Math.random().toString(36).slice(2, 8)}`;
    const startDate = `${season}-07-01`;
    const save: any = {
      save_id: saveId,
      zh_localized_v1: true,
      global_leagues_v1: true,
      global_leagues_v2: true,
      global_leagues_v3: true,
      nats_clean_v1: true,
      tactics_dna_v1: false,
      destiny_v1: true,
      multipos_v1: true,
      save_integrity_v2: true,
      euro_real_dates_v1: true,
      schedule_datetime_v1: true,
      pyramid_v1: true,
      pyramid_history: [],
      destiny_seed: destinySeed,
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
        is_unemployed: '0',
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

    ensureAiClubTacticsIfNeeded(save);
    ensureSimplifiedNamesIfNeeded(save);
    ensureCuratedLegendsIfNeeded(save);
    ensureClubYouthAcademies(save, false);
    // Ensure starting club's Day-1 wage budget reflects its real starting roster (avoids Day-1 deadlock while strictly enforcing the 110% hard cap thereafter)
    const initClubWages = calcClubWeeklyWages(save, clubId);
    if (initClubWages > 0 && myClub.wage_budget_weekly < Math.round(initClubWages * 1.06)) {
      myClub.wage_budget_weekly = Math.round(initClubWages * 1.06);
    }
    if (gameMode === 'beginner') {
      aiAutoManageLineup(save, clubId);
      aiAutoManageTraining(save);
    } else {
      ensureClubLineup(save, clubId);
    }
    assignDefaultSquadRoles(save, clubId);
    ensureBoardAndCareer(save);
    const firstCnt = players.filter((p) => p.club_id === clubId && !p.is_youth).length;
    const youthCnt = players.filter((p) => p.club_id === clubId && p.is_youth).length;
    const modeNote =
      gameMode === 'beginner'
        ? '\n当前为「新手版」：专注买人、卖人与战术布置；首发排阵、日常训练与临场指挥均由 AI 智能托管，无下课与跳槽压力。'
        : `\n本赛季董事会目标：${save.board.objective.label}（${save.board.objective.euro_goal}）。\n当前为「专业版」：全面掌控转会、首发排阵、训练与 2D 临场指挥，并开启董事会考核、下课解雇与跳槽挖角系统。`;
    addInbox(
      save, startDate, 'board',
      `欢迎执教 ${myClub.name}（${season}/${String(season + 1).slice(-2)} 赛季）`,
      `俱乐部正式任命 ${managerName} 执掌 ${myClub.name}。\n本赛季历史真实转会预算：${fmtEurLocal(myClub.transfer_budget)}，周薪预算：${fmtEurLocal(myClub.wage_budget_weekly)}/周。\n一线队现有 ${firstCnt} 名球员，青训梯队 ${youthCnt} 名小将。${modeNote}`
    );
    addInbox(
      save, startDate, 'scout',
      `球探报告：${season} 年转会市场已开启`,
      `全球真实数据库已同步至 ${season} 年夏窗（共 ${players.length.toLocaleString()} 名真实活跃球员）。尚未到青训年龄的未来巨星将在其真实年份陆续涌现！`
    );

    await persistSave(save, true);
    return { save_id: saveId, club_name: myClub.name, season, current_date: startDate };
  },

  async setGameMode(saveId: string, _mode: 'pro' | 'beginner') {
    await loadSave(saveId);
    throw new Error('新手版与专业版完全独立，请在开局界面新建对应模式的存档');
  },

  async deleteSave(saveId: string) {
    saveCache.delete(saveId);
    await idbDeleteSave(saveId);
    await deleteCloudSave(saveId);
    return { deleted: true };
  },

  async getDashboard(saveId: string) {
    const save = await loadSave(saveId);
    ensureBoardAndCareer(save);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const club = save.clubs[String(cid)];
    const isBeginner = isBeginnerSave(save);
    const isUnemployed = !isBeginner && save.meta.is_unemployed === '1';
    if (isUnemployed && (!save.job_offers || !save.job_offers.length)) {
      save.job_offers = generateJobOffers(save);
    }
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
    const myDashLineup = isUnemployed
      ? { starters: [] as any[], formation: club?.formation || '4-3-3' }
      : isBeginner
      ? aiAutoManageLineup(save, cid)
      : ensureClubLineup(save, cid);
    const myXiOvr = myDashLineup.starters.length
      ? Math.round((myDashLineup.starters.reduce((s: number, p: any) => s + p.ovr, 0) / myDashLineup.starters.length) * 10) / 10
      : (first.length ? Math.round((first.reduce((s: number, p: any) => s + p.ovr, 0) / first.length) * 10) / 10 : 70);
    const myFirstAvgOvr = first.length
      ? Math.round((first.reduce((s: number, p: any) => s + p.ovr, 0) / first.length) * 10) / 10
      : 70;

    const nextMatchRaw = myUnplayed[0] ? enrichFix(myUnplayed[0]) : null;
    let nextMatchEnriched = nextMatchRaw;
    if (nextMatchRaw) {
      const oppId = nextMatchRaw.home_club_id === cid ? nextMatchRaw.away_club_id : nextMatchRaw.home_club_id;
      const oppClub = save.clubs[String(oppId)];
      if (oppClub) {
        // Pre-match intel ONLY reflects opponent's previous match / historical habits (never leaks matchday surprises!)
        const oppScout = getClubScoutedSetup(oppClub);
        const oppLineup = pickProjectedLineupForFormation(save, oppId, oppScout.setup.formation, oppScout.setup);
        const oppStyle = describeTacticalStyle(oppLineup.formation, oppLineup.tactics);
        const oppStList = computeStandings(save, oppClub.league_code, season);
        const oppRank = oppStList.find((r) => r.club_id === oppId)?.rank || null;
        const oppAvg = oppLineup.starters.length
          ? Math.round((oppLineup.starters.reduce((s: number, p: any) => s + p.ovr, 0) / oppLineup.starters.length) * 10) / 10
          : oppClub.reputation - 3;
        nextMatchEnriched = {
          ...nextMatchRaw,
          opponent_id: oppId,
          opponent_name: oppClub.name,
          opponent_formation: oppLineup.formation,
          opponent_style: oppStyle.style_label,
          opponent_rank: oppRank,
          opponent_avg_ovr: oppAvg,
          opponent_from_last_match: oppScout.fromLastMatch,
        };
      }
    }

    return {
      meta: save.meta,
      club,
      my_standing: myStanding,
      mini_standings: standings.slice(0, 8),
      next_match: nextMatchEnriched,
      upcoming_fixtures: myUnplayed.slice(0, 6).map(enrichFix),
      recent_matches: myPlayed.slice(0, 6).map(enrichFix),
      inbox: save.inbox.slice(0, 20),
      unread_inbox: save.inbox.filter((m: any) => !m.is_read).length,
      pending_offers: save.transfer_offers.filter((o: any) => o.status === 'PENDING').length,
      transfer_window: getTransferWindowStatus(save.meta.current_date),
      squad_summary: {
        total: mySquad.length,
        youth_cnt: youthCnt,
        injured_cnt: mySquad.filter((p: any) => p.injured_days > 0).length,
        tired_cnt: first.filter((p: any) => !p.injured_days && (p.fitness ?? 95) < 75).length,
        unhappy_cnt: first.filter((p: any) => (p.morale ?? 75) < 55).length,
        expiring_cnt: first.filter((p: any) => (!p.loan_parent_club_id || p.loan_parent_club_id === 0) && Number(p.contract_until || 0) <= season + 1).length,
        weekly_wages: calcClubWeeklyWages(save, cid),
        xi_ovr: myXiOvr,
        avg_ovr: myFirstAvgOvr,
        avg_morale: first.length ? first.reduce((s: number, p: any) => s + p.morale, 0) / first.length : 75,
        avg_fitness: first.length ? first.reduce((s: number, p: any) => s + p.fitness, 0) / first.length : 95,
      },
      top_players: first.slice(0, 6),
      season_finished: save.meta.season_finished === '1',
      board: isBeginner ? null : save.board,
      manager_career: isBeginner ? null : save.manager_career,
      is_unemployed: isUnemployed,
      job_offers: isUnemployed ? (save.job_offers || []) : [],
      poaching_offers: isBeginner ? [] : (save.poaching_offers || []).filter((o: any) => o.status === 'PENDING'),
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
    const curMonth = String(save.meta.current_date || '').slice(0, 7);
    assignDefaultSquadRoles(save, cid);
    const allP = save.players
      .filter((p: any) => p.club_id === cid && !p.retired)
      .map((p: any) => ({
        ...p,
        age: season - p.birth_year,
        scout_potential: buildScoutPotential(save, p, season),
        squad_role: (p.squad_role as RolePromise) || (p.is_youth ? 'prospect' : 'rotation'),
        role_can_change: p.last_role_change_month !== curMonth,
        is_loaned_in: Boolean(p.loan_parent_club_id && p.loan_parent_club_id !== cid),
        loan_parent_name: p.loan_parent_club_id ? save.clubs[String(p.loan_parent_club_id)]?.name || '' : '',
      }))
      .sort((a: any, b: any) => a.is_youth - b.is_youth || b.ovr - a.ovr);
    const loanedOut = save.players
      .filter((p: any) => !p.retired && p.loan_parent_club_id === cid && p.club_id !== cid)
      .map((p: any) => ({
        ...p,
        age: season - p.birth_year,
        scout_potential: buildScoutPotential(save, p, season),
        host_club_name: save.clubs[String(p.club_id)]?.name || '',
        host_league_code: save.clubs[String(p.club_id)]?.league_code || 'OTHER',
      }))
      .sort((a: any, b: any) => b.ovr - a.ovr);
    return {
      season,
      current_month: curMonth,
      transfer_window: getTransferWindowStatus(save.meta.current_date),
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
    p.squad_role = p.squad_role || 'prospect';
    p.morale = Math.min(99, (p.morale ?? 75) + 8);
    p.morale_reason = '刚获提拔升入一线队，斗志昂扬';
    addInbox(save, save.meta.current_date, 'youth', `青训提拔：${p.name} 进入一线队`, `${p.name}（${p.pos}，能力 ${p.ovr}/潜力 ${p.potential}）正式升入一线队！`);
    await persistSave(save);
    return { ok: true };
  },

  async previewRoleChange(saveId: string, playerId: number, newRole: RolePromise) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const p = save.players.find((x: any) => x.player_id === playerId && x.club_id === cid && !x.retired);
    if (!p) throw new Error('球员不在本队');
    const oldRole: RolePromise = (p.squad_role as RolePromise) || (p.is_youth ? 'prospect' : 'rotation');
    return calcRoleChangeMoraleDelta(p, oldRole, newRole, season);
  },

  async changePlayerRole(saveId: string, playerId: number, newRole: RolePromise) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const curDate = save.meta.current_date;
    const curMonth = curDate.slice(0, 7);
    const p = save.players.find((x: any) => x.player_id === playerId && x.club_id === cid && !x.retired);
    if (!p) throw new Error('球员不在本队');
    if (!ROLE_LABELS[newRole]) throw new Error('无效定位');
    const oldRole: RolePromise = (p.squad_role as RolePromise) || (p.is_youth ? 'prospect' : 'rotation');
    if (oldRole === newRole) return { ok: true, unchanged: true };
    if (p.last_role_change_month === curMonth) {
      throw new Error(`${p.name} 本月（${curMonth}）已调整过队内定位，请下个月再进行调整。`);
    }
    const { delta, reason } = calcRoleChangeMoraleDelta(p, oldRole, newRole, season);
    p.squad_role = newRole;
    p.last_role_change_month = curMonth;
    p.morale = Math.max(20, Math.min(99, Math.round((p.morale ?? 75) + delta)));
    p.morale_reason = reason;
    if (ROLE_RANK[newRole] < ROLE_RANK[oldRole]) p.missed_matches = 0;
    addInbox(
      save, curDate, 'squad',
      `定位调整：${p.name} → ${ROLE_LABELS[newRole]}`,
      `${p.name} 的队内定位已由「${ROLE_LABELS[oldRole]}」调整为「${ROLE_LABELS[newRole]}」，心态变化 ${delta >= 0 ? '+' : ''}${delta}（当前 ${p.morale}，${reason}）。`
    );
    await persistSave(save);
    return {
      ok: true,
      new_role: newRole,
      delta,
      morale: p.morale,
      message: `${p.name} 定位已调整为「${ROLE_LABELS[newRole]}」，心态 ${delta >= 0 ? '+' : ''}${delta}（${reason}）`,
    };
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
      .map((p: any) => ({ ...p, age: season - p.birth_year, scout_potential: buildScoutPotential(save, p, season) }))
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
    if (payload.position_trains) {
      for (const p of save.players) {
        if (p.club_id === cid && !p.retired && p.pos !== 'GK' && String(p.player_id) in payload.position_trains) {
          const nextPos = String(payload.position_trains[String(p.player_id)] || '');
          const secs: string[] = Array.isArray(p.secondary_positions) ? p.secondary_positions : [];
          if (!nextPos || nextPos === p.pos || secs.includes(nextPos) || !(OUTFIELD_POSITIONS as readonly string[]).includes(nextPos)) {
            p.position_train = '';
            p.position_train_progress = 0;
          } else if (nextPos !== p.position_train) {
            p.position_train = nextPos;
            p.position_train_progress = 0;
          }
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
    const normQ = normSearch(q);
    const qTokens = q ? q.split(/[\s·•・∙.]+/).filter(Boolean) : [];
    const pos = String(params.pos || '');
    const minOvr = Number(params.min_ovr || 0);
    const maxOvr = Number(params.max_ovr || 0);
    const minAge = Number(params.min_age || 0);
    const maxAge = Number(params.max_age || 45);
    const minPrice = Number(params.min_price || 0); // in EUR
    const maxPrice = Number(params.max_price || 0); // in EUR
    const contractFilter = String(params.contract_filter || ''); // '' | 'free' | 'expiring'
    const league = String(params.league || '');
    const onlyYouth = Boolean(params.only_youth);
    const onlyWk = Boolean(params.only_wonderkids);
    const sortBy = String(params.sort_by || 'ovr');
    const page = Math.max(1, Number(params.page || 1));
    const pageSize = 40;
    const isProMode = !isBeginnerSave(save);

    const filtered: any[] = [];
    const scoreMap = new Map<number, number>();
    const scoutCache = new Map<number, any>();
    const askingCache = new Map<number, number>();
    const getScout = (p: any) => {
      if (!scoutCache.has(p.player_id)) scoutCache.set(p.player_id, buildScoutPotential(save, p, season));
      return scoutCache.get(p.player_id);
    };
    const getAsking = (p: any, age: number) => {
      if (askingCache.has(p.player_id)) return askingCache.get(p.player_id)!;
      if (p.club_id === 0) {
        askingCache.set(p.player_id, 0);
        return 0;
      }
      const potPrem = calcPotentialPremium(save, p, season);
      const remYrs = Math.max(1, p.contract_until - season);
      const cMult = remYrs <= 1 ? 0.72 : 1 + (remYrs - 2) * 0.08;
      const ask = Math.max(100_000, Math.round(p.market_value * potPrem * cMult * 1.12));
      askingCache.set(p.player_id, ask);
      return ask;
    };
    for (const p of save.players) {
      if (p.retired || Number(p.club_id) === cid || Number(p.loan_parent_club_id || 0) === cid) continue;
      if (pos) {
        const secs: string[] = Array.isArray(p.secondary_positions) ? p.secondary_positions : [];
        if (p.pos !== pos && !secs.includes(pos)) continue;
      }
      if (minOvr > 0 && p.ovr < minOvr) continue;
      if (maxOvr > 0 && p.ovr > maxOvr) continue;
      const age = season - p.birth_year;
      if (minAge > 0 && age < minAge) continue;
      if (maxAge < 45 && age > maxAge) continue;
      if (contractFilter === 'free' && p.club_id !== 0) continue;
      if (contractFilter === 'expiring' && (p.club_id === 0 || p.contract_until - season > 1)) continue;
      if (onlyYouth && !p.is_youth) continue;
      if (onlyWk) {
        if (age > 21) continue;
        if (isProMode) {
          if (getScout(p).est < 81) continue;
        } else if (p.potential < 82) {
          continue;
        }
      }
      const cl = save.clubs[String(p.club_id)];
      if (league && cl?.league_code !== league) continue;
      if (minPrice > 0 || maxPrice > 0) {
        const ask = getAsking(p, age);
        if (minPrice > 0 && ask < minPrice) continue;
        if (maxPrice > 0 && ask > maxPrice) continue;
      }
      if (normQ) {
        const sc = scorePlayerSearchMatch(q, normQ, qTokens, p.name, p.en_name || '', cl?.name || '自由球员', p.nationality || '');
        if (sc <= 0) continue;
        scoreMap.set(p.player_id, sc);
      }
      filtered.push(p);
    }

    const baseCmp = (a: any, b: any) => {
      if (sortBy === 'potential') {
        if (isProMode) return getScout(b).est - getScout(a).est || b.ovr - a.ovr;
        return b.potential - a.potential || b.ovr - a.ovr;
      }
      if (sortBy === 'value_desc') return b.market_value - a.market_value;
      if (sortBy === 'value_asc') return a.market_value - b.market_value || b.ovr - a.ovr;
      if (sortBy === 'price_asc') return getAsking(a, season - a.birth_year) - getAsking(b, season - b.birth_year) || b.ovr - a.ovr;
      if (sortBy === 'price_desc') return getAsking(b, season - b.birth_year) - getAsking(a, season - a.birth_year) || b.ovr - a.ovr;
      if (sortBy === 'age_asc') {
        if (isProMode) return b.birth_year - a.birth_year || getScout(b).est - getScout(a).est;
        return b.birth_year - a.birth_year || b.potential - a.potential;
      }
      return b.ovr - a.ovr || b.market_value - a.market_value;
    };
    if (normQ) {
      filtered.sort((a, b) => (scoreMap.get(b.player_id) || 0) - (scoreMap.get(a.player_id) || 0) || baseCmp(a, b));
    } else {
      filtered.sort(baseCmp);
    }

    const myClub = save.clubs[String(cid)];
    const slice = filtered.slice((page - 1) * pageSize, page * pageSize).map((p) => {
      const cl = save.clubs[String(p.club_id)];
      const age = season - p.birth_year;
      const scoutPot = getScout(p);
      const potPrem = calcPotentialPremium(save, p, season);
      const askPrice = getAsking(p, age);
      const defRole: RolePromise = p.ovr >= 84 ? 'key' : p.ovr >= 76 ? 'starter' : age <= 20 ? 'prospect' : 'rotation';
      const defYears = age >= 34 ? 2 : age >= 30 ? 3 : 4;
      const initConsent = evaluateIncomingConsent(save, p, myClub, Math.round(p.wage * 1.15), defRole, false, defYears);
      return {
        ...p,
        age,
        secondary_positions: Array.isArray(p.secondary_positions) ? p.secondary_positions : [],
        is_secondary_pos_match: Boolean(pos && p.pos !== pos),
        scout_potential: scoutPot,
        club_name: cl?.name || '自由球员',
        club_league: cl?.league_code || 'FREE',
        club_country: cl?.country || '',
        asking_price: askPrice,
        loan_fee_est: p.club_id === 0 ? 0 : Math.max(50_000, Math.round(p.market_value * (age <= 22 ? 0.06 : 0.1))),
        buy_option_est: p.club_id === 0 ? 0 : Math.max(200_000, Math.round(p.market_value * potPrem * 1.15)),
        expected_wage: initConsent.expected_wage,
        default_role: defRole,
        default_contract_years: defYears,
        willingness_preview: initConsent,
        is_already_loaned: Boolean(p.loan_parent_club_id && p.loan_parent_club_id > 0),
      };
    });

    return {
      total: filtered.length,
      page,
      season,
      transfer_window: getTransferWindowStatus(save.meta.current_date),
      players: slice,
      club_budget: {
        transfer_budget: myClub.transfer_budget,
        wage_budget_weekly: myClub.wage_budget_weekly,
        wage_cap_weekly: Math.round(Math.max(80_000, Number(myClub.wage_budget_weekly || 150_000)) * 1.10),
        weekly_wages: calcClubWeeklyWages(save, cid),
        reputation: myClub.reputation,
      },
    };
  },

  async previewPlayerConsent(saveId: string, playerId: number, offeredWage: number, rolePromise: RolePromise, isLoan = false, contractYears = 4) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const myClub = save.clubs[String(cid)];
    const p = save.players.find((x: any) => x.player_id === playerId && !x.retired);
    if (!p) throw new Error('球员不存在');
    return evaluateIncomingConsent(save, p, myClub, offeredWage, rolePromise, isLoan, contractYears);
  },

  async submitBid(saveId: string, playerId: number, fee: number, offeredWage?: number, rolePromise: RolePromise = 'starter', contractYears = 4) {
    if ([fee, ...(offeredWage === undefined ? [] : [offeredWage]), contractYears].some(v => !Number.isFinite(v) || v < 0)) throw new Error('金额与合同参数必须是有效的非负数字');
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const curDate = save.meta.current_date;
    const myClub = save.clubs[String(cid)];
    const p = save.players.find((x: any) => x.player_id === playerId && !x.retired);
    if (!p) throw new Error('球员不存在');
    if (Number(p.club_id) === cid) throw new Error('该球员已在本队');
    if (Number(p.loan_parent_club_id || 0) === cid) {
      return { accepted: false, reason: '该球员所有权已属本队（目前正外租锻炼），无需重复购买；如需归队请前往阵容页「外租」列表直接召回。' };
    }
    if (Number(p.loan_parent_club_id || 0) > 0) return { accepted: false, reason: '该球员正在外租，暂不能向租借俱乐部购买其所有权。' };
    const tw = getTransferWindowStatus(curDate);
    if (p.club_id > 0 && !tw.is_open) {
      return { accepted: false, stage: 'window_closed', reason: `${tw.closed_reason}自由球员免签不受转会窗限制。` };
    }
    if (fee > myClub.transfer_budget) {
      return { accepted: false, reason: `转会预算不足！当前可用预算 ${fmtEurLocal(myClub.transfer_budget)}，报价 ${fmtEurLocal(fee)}。` };
    }

    const seller = p.club_id > 0 ? save.clubs[String(p.club_id)] : null;
    const sellerName = seller?.name || '自由球员';

    // Step 1: Selling club fee negotiation (uses symmetric fog-of-war potential in Pro Mode!)
    if (seller) {
      const potPrem = calcPotentialPremium(save, p, season);
      const remYrs = Math.max(1, p.contract_until - season);
      const cMult = remYrs <= 1 ? 0.72 : 1 + (remYrs - 2) * 0.08;
      const sameLg = seller.league_code === myClub.league_code ? 1.12 : 1.0;
      const minAcc = Math.max(100_000, Math.round(p.market_value * potPrem * cMult * sameLg * 1.05));
      if (fee < minAcc) {
        return { accepted: false, stage: 'club', counter_price: minAcc, reason: `${sellerName} 拒绝了 ${fmtEurLocal(fee)} 的转会费报价，对方俱乐部心理底价约 ${fmtEurLocal(minAcc)}。` };
      }
    }

    // Step 2: Player personal terms & consent (including 1-5 year contract length & board wage cap!)
    const yrs = Math.max(1, Math.min(5, Math.round(contractYears || 4)));
    const finalWage = Math.max(1500, Math.round(offeredWage ?? p.wage * 1.15));
    const wageCapErr = checkWageBudgetCap(save, cid, finalWage, finalWage);
    if (wageCapErr) {
      return { accepted: false, stage: 'wage_cap', reason: wageCapErr };
    }
    const consent = evaluateIncomingConsent(save, p, myClub, finalWage, rolePromise, false, yrs);
    if (!consent.accepted) {
      return {
        accepted: false,
        stage: 'player',
        expected_wage: consent.expected_wage,
        min_role: consent.min_role,
        reason: `${seller ? `${sellerName} 已同意转会费，但` : ''}${p.name} 拒绝了个人条款（加盟意愿 ${consent.score}%）：${consent.reason}。可尝试调整周薪、签约年限或定位承诺。`,
      };
    }

    p.club_id = cid;
    p.is_youth = 0;
    p.loan_parent_club_id = 0;
    p.loan_wage_share = 1.0;
    p.loan_buy_option = 0;
    p.loan_until_season = 0;
    p.wage = finalWage;
    p.contract_until = season + yrs;
    p.transfer_listed = 0;
    p.missed_matches = 0;
    p.last_transfer_season = season;
    p.squad_role = rolePromise;
    p.last_role_change_month = String(curDate || '').slice(0, 7);
    p.morale = Math.min(96, Math.max(80, Math.round(74 + consent.score * 0.2)));
    p.morale_reason = `签下 ${yrs} 年合约并以「${ROLE_LABELS[rolePromise]}」承诺加盟新东家，干劲十足`;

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
      transfer_type: `转会(${yrs}年)`,
    });
    addInbox(
      save, curDate, 'transfer',
      `官宣加盟：${p.name} 签约 ${yrs} 年加盟 ${myClub.name}`,
      `${myClub.name} 以 ${fmtEurLocal(fee)} 从 ${sellerName} 签下 ${p.name}，双方签约 ${yrs} 年（合同至 ${p.contract_until} 年夏窗），周薪 ${fmtEurLocal(finalWage)}，队内定位「${ROLE_LABELS[rolePromise]}」。`
    );
    await persistSave(save);
    return {
      accepted: true,
      contract_years: yrs,
      contract_until: p.contract_until,
      message: `签约成功！${p.name} 同意个人条款（签约 ${yrs} 年至 ${p.contract_until} 年，周薪 ${fmtEurLocal(finalWage)}），以 ${fmtEurLocal(fee)} 正式加盟！`,
    };
  },

  async previewContractRenewal(saveId: string, playerId: number, offeredWage: number, contractYears: number, rolePromise: RolePromise) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const myClub = save.clubs[String(cid)];
    const p = save.players.find((x: any) => x.player_id === playerId && x.club_id === cid && !x.retired);
    if (!p) throw new Error('球员不在本队');
    if (p.loan_parent_club_id && p.loan_parent_club_id !== cid) throw new Error('租借球员无法直接续约，请先买断');
    return evaluateRenewalConsent(save, p, myClub, offeredWage, contractYears, rolePromise);
  },

  async renewPlayerContract(saveId: string, playerId: number, offeredWage: number, contractYears: number, rolePromise: RolePromise) {
    if ([offeredWage, contractYears].some(v => !Number.isFinite(v) || v < 0)) throw new Error('金额与合同参数必须是有效的非负数字');
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const curDate = save.meta.current_date;
    const myClub = save.clubs[String(cid)];
    const p = save.players.find((x: any) => x.player_id === playerId && x.club_id === cid && !x.retired);
    if (!p) throw new Error('球员不在本队');
    if (p.loan_parent_club_id && p.loan_parent_club_id !== cid) {
      return { accepted: false, reason: '租借加盟的球员无法直接续约，请先激活买断条款。' };
    }

    const yrs = Math.max(1, Math.min(5, Math.round(contractYears || 4)));
    const finalWage = Math.max(1500, Math.round(offeredWage || p.wage));
    const wageCapErr = checkWageBudgetCap(save, cid, Math.max(0, finalWage - (p.wage || 0)), finalWage);
    if (wageCapErr) {
      return { accepted: false, stage: 'wage_cap', reason: wageCapErr };
    }
    const consent = evaluateRenewalConsent(save, p, myClub, finalWage, yrs, rolePromise);
    if (!consent.accepted) {
      return {
        accepted: false,
        expected_wage: consent.expected_wage,
        min_role: consent.min_role,
        reason: `${p.name} 拒绝了续约报价（续约意愿 ${consent.score}%）：${consent.reason}。`,
      };
    }

    p.wage = finalWage;
    p.contract_until = season + yrs;
    p.squad_role = rolePromise;
    p.last_role_change_month = String(curDate || '').slice(0, 7);
    p.morale = Math.min(98, Math.max(78, (p.morale ?? 75) + 6));
    p.morale_reason = `刚刚签下 ${yrs} 年新约（合同至 ${p.contract_until} 年），军心大振`;

    addInbox(
      save, curDate, 'transfer',
      `官宣续约：${p.name} 续约 ${yrs} 年至 ${p.contract_until} 年`,
      `${myClub.name} 与 ${p.name} 完成续约！新合同签约 ${yrs} 年（至 ${p.contract_until} 年夏窗），新周薪 ${fmtEurLocal(finalWage)}，队内定位「${ROLE_LABELS[rolePromise]}」。`
    );
    await persistSave(save);
    return {
      accepted: true,
      contract_years: yrs,
      contract_until: p.contract_until,
      wage: finalWage,
      message: `续约成功！${p.name} 签下 ${yrs} 年新约（合同至 ${p.contract_until} 年，周薪 ${fmtEurLocal(finalWage)}），心态 +6！`,
    };
  },

  async submitLoanBid(saveId: string, playerId: number, loanFee: number, wageShare: number, buyOption: number, rolePromise: RolePromise = 'starter') {
    if ([loanFee, wageShare, buyOption].some(v => !Number.isFinite(v) || v < 0)) throw new Error('金额与合同参数必须是有效的非负数字');
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const curDate = save.meta.current_date;
    const myClub = save.clubs[String(cid)];
    const p = save.players.find((x: any) => x.player_id === playerId && !x.retired);
    if (!p) throw new Error('球员不存在');
    if (Number(p.club_id) === cid) return { accepted: false, reason: '该球员已经在本队阵中。' };
    if (Number(p.loan_parent_club_id || 0) === cid) {
      return { accepted: false, reason: '该球员所有权已属本队（目前正外租锻炼），请在阵容页「外租」列表直接召回。' };
    }
    if (p.club_id === 0) return { accepted: false, reason: '自由球员无需租借，请直接使用永久免签。' };
    const tw = getTransferWindowStatus(curDate);
    if (!tw.is_open) {
      return { accepted: false, stage: 'window_closed', reason: tw.closed_reason };
    }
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

    // Board wage-cap check for loan-in wage share
    const addedLoanWage = Math.round((p.wage || 0) * share);
    const loanWageErr = checkWageBudgetCap(save, cid, addedLoanWage, addedLoanWage);
    if (loanWageErr) {
      return { accepted: false, stage: 'wage_cap', reason: loanWageErr };
    }

    // Player consent check for loan move
    const loanConsent = evaluateIncomingConsent(save, p, myClub, p.wage, rolePromise, true);
    if (!loanConsent.accepted) {
      return {
        accepted: false,
        stage: 'player',
        reason: `${seller.name} 已放行租借，但 ${p.name} 拒绝了租借加盟（意愿 ${loanConsent.score}%）：${loanConsent.reason}。`,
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
    p.squad_role = rolePromise;
    p.last_role_change_month = String(curDate || '').slice(0, 7);
    p.morale = 82;
    p.morale_reason = `以「${ROLE_LABELS[rolePromise]}」定位租借加盟，期待表现`;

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
    const tw = getTransferWindowStatus(curDate);
    const curMonth = Number(String(curDate || '').slice(5, 7));
    if (!tw.is_open && curMonth !== 5) {
      throw new Error(`仅转会窗（夏窗 7–8 月 / 冬窗 1 月）或赛季末 5 月租借到期前可激活买断条款。${tw.closed_reason}`);
    }
    const fee = p.loan_buy_option;
    if (fee > myClub.transfer_budget) {
      throw new Error(`转会预算不足！激活买断条款需要 ${fmtEurLocal(fee)}，当前预算 ${fmtEurLocal(myClub.transfer_budget)}。`);
    }
    const addedBuyOptWage = Math.round((p.wage || 0) * Math.max(0, 1 - (p.loan_wage_share ?? 1)));
    const buyOptWageErr = checkWageBudgetCap(save, cid, addedBuyOptWage, p.wage || 0);
    if (buyOptWageErr) {
      throw new Error(buyOptWageErr);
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
    const tw = getTransferWindowStatus(save.meta.current_date);
    if (!tw.is_open) throw new Error(tw.closed_reason);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const myClub = save.clubs[String(cid)];
    const pidNum = Number(playerId);
    const p = save.players.find((x: any) => Number(x.player_id) === pidNum && Number(x.club_id) === cid && !x.retired);
    if (!p) throw new Error('球员不在本队');
    const parentId = Number(p.loan_parent_club_id || 0);
    if (parentId > 0 && parentId !== cid) {
      throw new Error('该球员为租借加盟（所有权归原俱乐部），无法再次外租');
    }
    if (parentId === cid) {
      p.loan_parent_club_id = 0;
      p.loan_wage_share = 1.0;
      p.loan_buy_option = 0;
      p.loan_until_season = 0;
    }

    const age = season - Number(p.birth_year || season - 20);
    const isYouthProspect = age <= 22 && Number(p.ovr || 60) < 68;
    const validClubs = (Object.values(save.clubs) as any[]).filter((c) => {
      const cId = Number(c?.club_id || 0);
      if (!c || cId <= 0 || cId === cid || c.league_code === 'FREE') return false;
      const minYr = MODERN_CLUB_MIN_SEASON[String(cId)];
      if (minYr && season < minYr) return false;
      return Boolean(c.name);
    });

    const devLeagues = new Set([
      'GB2', 'GB3', 'GB4', 'ES2', 'IT2', 'L2', 'L3', 'FR2', 'FR3',
      'NL1', 'NL2', 'BE1', 'PO1', 'SC1', 'A1', 'C1', 'DK1', 'NO1', 'SE1', 'TR1', 'GR1',
    ]);
    const majorLeagues = new Set([
      ...BIG5_CODES, 'GB2', 'ES2', 'IT2', 'L2', 'FR2',
      'NL1', 'PO1', 'TR1', 'BE1', 'SC1', 'SA1', 'MLS1', 'BRA1', 'ARG1',
    ]);

    let pool: any[] = [];
    if (isYouthProspect) {
      // Youngsters (even OVR 45-67 like 17yo John Stones) match realistic 2nd/3rd tier & stepping-stone clubs!
      const domesticDev = validClubs.filter(
        (c) =>
          devLeagues.has(c.league_code) &&
          Number(c.reputation || 64) <= 72 &&
          (c.country === myClub?.country || c.country === p.nationality)
      );
      const generalDev = validClubs.filter(
        (c) => devLeagues.has(c.league_code) && Number(c.reputation || 64) <= 73
      );
      pool = [...shuffle(domesticDev).slice(0, 3), ...shuffle(generalDev)];
      // Deduplicate
      const seen = new Set<number>();
      pool = pool.filter((c) => {
        const id = Number(c.club_id);
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      });
    } else {
      const targetMinRep = Math.max(50, Number(p.ovr || 70) - 13);
      const targetMaxRep = Math.min(93, Number(p.ovr || 70) + 5);
      pool = validClubs.filter(
        (c) =>
          majorLeagues.has(c.league_code) &&
          Number(c.reputation || 64) >= targetMinRep &&
          Number(c.reputation || 64) <= targetMaxRep
      );
      if (pool.length < 4) {
        pool = validClubs.filter(
          (c) =>
            c.league_code !== 'OTHER' &&
            Number(c.reputation || 64) >= Math.max(48, targetMinRep - 8) &&
            Number(c.reputation || 64) <= Math.min(95, targetMaxRep + 8)
        );
      }
    }
    if (pool.length < 4) {
      pool = validClubs.filter((c) => c.league_code !== 'OTHER');
    }
    if (pool.length < 4) {
      pool = validClubs;
    }

    const chosen = isYouthProspect ? pool.slice(0, 5) : shuffle(pool).slice(0, 5);
    const picks = chosen.map((c) => {
      const isBig5 = BIG5_CODES.includes(c.league_code);
      const share = isBig5
        ? (Math.random() < 0.5 ? 1.0 : 0.8)
        : isYouthProspect
        ? (Math.random() < 0.5 ? 0.8 : 0.6)
        : (Math.random() < 0.5 ? 0.75 : 0.55);
      const fee = Math.round(Number(p.market_value || 50_000) * (isBig5 ? 0.06 : 0.03));
      const rep = Number(c.reputation || 64);
      const role =
        Number(p.ovr || 60) >= rep - 6 || (isYouthProspect && rep <= 66)
          ? '绝对主力（成长极快）'
          : '常规轮换（稳定出场）';
      return {
        club_id: Number(c.club_id),
        club_name: c.name,
        league_code: c.league_code,
        country: c.country || '',
        reputation: rep,
        loan_fee: Math.max(0, fee),
        wage_share: share,
        role,
      };
    });
    return { player: { ...p, age, scout_potential: buildScoutPotential(save, p, season) }, destinations: picks };
  },

  async loanOutPlayer(saveId: string, playerId: number, destClubId: number, loanFee: number, wageShare: number) {
    if ([loanFee, wageShare].some(v => !Number.isFinite(v) || v < 0)) throw new Error('金额与合同参数必须是有效的非负数字');
    const save = await loadSave(saveId);
    const tw = getTransferWindowStatus(save.meta.current_date);
    if (!tw.is_open) throw new Error(tw.closed_reason);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const curDate = save.meta.current_date;
    const myClub = save.clubs[String(cid)];
    const destIdNum = Number(destClubId);
    const dest = save.clubs[String(destIdNum)];
    const pidNum = Number(playerId);
    const p = save.players.find((x: any) => Number(x.player_id) === pidNum && Number(x.club_id) === cid && !x.retired);
    if (!p || !dest || destIdNum === cid) throw new Error('租借目标无效');
    if (wageShare > 1) throw new Error('工资承担比例必须在0到1之间');
    if (loanFee > dest.balance || loanFee > dest.transfer_budget) throw new Error('租借俱乐部资金不足');
    const parentId = Number(p.loan_parent_club_id || 0);
    if (parentId > 0 && parentId !== cid) throw new Error('该球员为租借加盟（所有权归原俱乐部），无法再次外租');

    const curWindowKey = `${season}_${tw.window_name}`;
    if (p.loan_recalled_window === curWindowKey) {
      throw new Error(`${p.name} 在本转会窗（${tw.window_name}）已完成过外租与召回，本游戏同一转会窗内不可重复外租`);
    }
    if (p.loan_season_id === season && Array.isArray(p.loan_season_clubs) && p.loan_season_clubs.includes(destIdNum)) {
      throw new Error(`${p.name} 本赛季已外租过 ${dest.name}，同一赛季不可重复租借给同一家俱乐部`);
    }

    const fee = Math.max(0, Math.round(loanFee));
    p.loan_parent_club_id = cid;
    p.loan_wage_share = wageShare;
    p.loan_buy_option = 0;
    p.loan_until_season = season;
    p.loan_orig_is_youth = p.is_youth ? 1 : 0;
    p.loan_fee_paid = fee;
    p.loan_start_date = curDate;
    p.loan_start_apps = Number(p.season_apps || 0);
    p.loan_season_clubs = [...(p.loan_season_id === season && Array.isArray(p.loan_season_clubs) ? p.loan_season_clubs : []), destIdNum];
    p.loan_season_id = season;
    p.club_id = destIdNum;
    p.is_youth = 0;
    p.transfer_listed = 0;
    p.morale = Math.min(99, (p.morale ?? 75) + 5);

    myClub.transfer_budget += Math.round(fee * 0.85);
    myClub.balance += fee;
    myClub.season_transfer_income += fee;
    dest.balance = (dest.balance || 0) - fee;
    dest.transfer_budget = Math.max(0, (dest.transfer_budget || 0) - fee);
    dest.season_transfer_spend = (dest.season_transfer_spend || 0) + fee;

    save.next_transfer_id = (save.next_transfer_id || 0) + 1;
    save.transfers.unshift({
      transfer_id: save.next_transfer_id, season, transfer_date: curDate,
      player_id: p.player_id, player_name: p.name, from_club_id: cid, from_club_name: myClub.name,
      to_club_id: destIdNum, to_club_name: dest.name, fee, transfer_type: '外租锻炼',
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
    const season = Number(save.meta.current_season);
    const curDate = save.meta.current_date;
    const myClub = save.clubs[String(cid)];
    const p = save.players.find((x: any) => x.player_id === playerId && x.loan_parent_club_id === cid && !x.retired);
    if (!p) throw new Error('未找到该外租球员');
    const hostClub = save.clubs[String(p.club_id)];
    const hostName = hostClub?.name || '租借俱乐部';

    // Refund loan fee on early recall (100% if <= 30 days or 0 appearances during loan; pro-rata otherwise)
    const origFee = Math.max(0, Math.round(Number(p.loan_fee_paid || 0)));
    let refund = 0;
    if (origFee > 0) {
      const startMs = p.loan_start_date ? new Date(p.loan_start_date).getTime() : 0;
      const curMs = new Date(curDate).getTime();
      const daysElapsed = startMs > 0 ? Math.max(0, Math.round((curMs - startMs) / 86_400_000)) : 0;
      const appsDuringLoan = Math.max(0, Number(p.season_apps || 0) - Number(p.loan_start_apps || 0));
      if (daysElapsed <= 30 || appsDuringLoan === 0) {
        refund = origFee;
      } else {
        refund = Math.round(origFee * Math.max(0.25, Math.min(0.85, (240 - daysElapsed) / 240)));
      }
      if (refund > 0 && myClub) {
        myClub.balance = (myClub.balance || 0) - refund;
        myClub.transfer_budget = Math.max(0, (myClub.transfer_budget || 0) - Math.round(refund * 0.85));
        myClub.season_transfer_income = Math.max(0, (myClub.season_transfer_income || 0) - refund);
        if (hostClub) {
          hostClub.balance = (hostClub.balance || 0) + refund;
          hostClub.transfer_budget = (hostClub.transfer_budget || 0) + refund;
          hostClub.season_transfer_spend = Math.max(0, (hostClub.season_transfer_spend || 0) - refund);
        }
      }
    }

    const tw = getTransferWindowStatus(curDate);
    p.club_id = cid;
    p.is_youth = p.loan_orig_is_youth ? 1 : 0;
    p.loan_orig_is_youth = 0;
    p.loan_parent_club_id = 0;
    p.loan_wage_share = 1.0;
    p.loan_buy_option = 0;
    p.loan_until_season = 0;
    p.loan_fee_paid = 0;
    p.loan_recalled_window = `${season}_${tw.window_name}`;
    addInbox(
      save, curDate, 'transfer',
      `提前召回：${p.name} 返回球队`,
      `已从 ${hostName} 提前召回 ${p.name}（${p.is_youth ? '归入 U19 青训梯队' : '归入一线队'}，当前能力 ${p.ovr}）${refund > 0 ? `，按约退还租借费 ${fmtEurLocal(refund)}` : ''}。`
    );
    ensureClubLineup(save, cid);
    await persistSave(save);
    return { ok: true, refund, is_youth: p.is_youth, message: `${p.name} 已从 ${hostName} 提前召回归队${refund > 0 ? `（退还租借费 ${fmtEurLocal(refund)}）` : ''}！` };
  },

  async getOffers(saveId: string) {
    const save = await loadSave(saveId);
    const season = Number(save.meta.current_season);
    const pMap = new Map<number, any>(save.players.map((p: any) => [p.player_id, p]));
    const offers = save.transfer_offers
      .filter((o: any) => o.status === 'PENDING')
      .map((o: any) => {
        const p = pMap.get(o.player_id);
        return {
          ...o,
          pos: p?.pos || 'ST',
          ovr: p?.ovr || 70,
          market_value: p?.market_value || 0,
          potential: p?.potential || 75,
          scout_potential: p ? buildScoutPotential(save, p, season) : null,
        };
      });
    return { offers, history: save.transfers.slice(0, 60), my_club_id: Number(save.meta.player_club_id), transfer_window: getTransferWindowStatus(save.meta.current_date) };
  },

  async respondOffer(saveId: string, offerId: number, action: 'accept' | 'reject') {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const offer = save.transfer_offers.find((o: any) => o.offer_id === offerId && o.status === 'PENDING');
    if (!offer) throw new Error('报价不存在');
    if (action === 'accept') {
      const tw = getTransferWindowStatus(save.meta.current_date);
      if (!tw.is_open) {
        return { ok: false, reason: tw.closed_reason, message: tw.closed_reason };
      }
      const p = save.players.find((x: any) => x.player_id === offer.player_id);
      const myClub = save.clubs[String(cid)];
      const buyer = save.clubs[String(offer.from_club_id)];
      if (p && buyer) {
        const consent = evaluateOutgoingConsent(save, p, myClub, buyer, offer.offered_wage || Math.round(p.wage * 1.15), offer.fee);
        const agrees = consent.willingness_pct >= 75 || Math.random() * 100 < consent.willingness_pct;
        if (!agrees) {
          offer.status = 'COLLAPSED';
          addInbox(
            save, save.meta.current_date, 'transfer',
            `转会告吹：${p.name} 拒绝加盟 ${buyer.name}`,
            `我方已接受 ${buyer.name} 的 ${fmtEurLocal(offer.fee)} 报价，但 ${p.name} 拒绝了个人条款（${consent.player_stance}），转会未能成行。`
          );
          await persistSave(save);
          return { ok: false, collapsed: true, message: `${p.name} 拒绝了 ${buyer.name} 的个人条款（${consent.player_stance}），转会告吹！` };
        }
      }
      offer.status = 'ACCEPTED';
      if (p) {
        p.club_id = offer.from_club_id;
        p.loan_parent_club_id = 0;
        p.loan_wage_share = 1.0;
        p.loan_buy_option = 0;
        p.loan_until_season = 0;
        p.transfer_listed = 0;
        if (offer.offered_wage) p.wage = offer.offered_wage;
      }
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
      await persistSave(save);
      return { ok: true, message: `转会达成！${offer.player_name} 同意个人条款，以 ${fmtEurLocal(offer.fee)} 转会 ${offer.from_club_name}！` };
    } else {
      offer.status = 'REJECTED';
      await persistSave(save);
      return { ok: true };
    }
  },

  async getSellOffers(saveId: string, playerId: number) {
    const save = await loadSave(saveId);
    const tw = getTransferWindowStatus(save.meta.current_date);
    if (!tw.is_open) throw new Error(tw.closed_reason);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const myClub = save.clubs[String(cid)];
    const p = save.players.find((x: any) => Number(x.player_id) === Number(playerId) && Number(x.club_id) === cid && !x.retired);
    if (!p) throw new Error('球员不在本队');
    if (Number(p.loan_parent_club_id || 0) > 0 && Number(p.loan_parent_club_id) !== cid) throw new Error('租入球员所有权归原俱乐部，无法出售');

    const age = season - p.birth_year;
    const evalPot = getTransferEvalPotential(save, p, season);
    const potPrem = calcPotentialPremium(save, p, season);
    const mv = Math.max(200_000, Math.round(p.market_value * potPrem));
    const allClubs = (Object.values(save.clubs) as any[]).filter((c) => {
      if (c.club_id === cid || c.club_id <= 0) return false;
      const minYr = MODERN_CLUB_MIN_SEASON[String(c.club_id)];
      if (minYr && season < minYr) return false;
      return true;
    });
    const usedIds = new Set<number>();
    const offers: any[] = [];

    const pushOffer = (buyer: any, feeMult: number, wageMult: number, tag: string) => {
      if (!buyer || usedIds.has(buyer.club_id)) return;
      usedIds.add(buyer.club_id);
      const jitter = 0.95 + Math.random() * 0.1;
      const rawFee = Math.round((mv * feeMult * jitter) / 50_000) * 50_000;
      const fee = Math.max(100_000, Math.min(Math.round((buyer.transfer_budget || 30_000_000) * 1.15), rawFee));
      const offeredWage = Math.max(2000, Math.round((p.wage * wageMult * (0.95 + Math.random() * 0.12)) / 500) * 500);
      const consent = evaluateOutgoingConsent(save, p, myClub, buyer, offeredWage, fee);
      offers.push({
        club_id: buyer.club_id,
        club_name: buyer.name,
        country: buyer.country || '',
        league_code: buyer.league_code,
        reputation: buyer.reputation,
        fee,
        offered_wage: offeredWage,
        tag,
        is_rival: buyer.league_code === myClub.league_code,
        ...consent,
      });
    };

    // 0. Talent-Factory / Giant Youth Scout bid for high-potential U22/U19 prospects!
    if (age <= 22 && evalPot >= 80) {
      const scoutHunters = shuffle(
        allClubs.filter(
          (c) =>
            (TALENT_FACTORY_CLUB_IDS.has(String(c.club_id)) || (BIG5_CODES.includes(c.league_code) && c.reputation >= 83)) &&
            c.transfer_budget >= mv * 0.72
        )
      );
      if (scoutHunters.length) {
        const hb = scoutHunters[0];
        const isFactory = TALENT_FACTORY_CLUB_IDS.has(String(hb.club_id));
        pushOffer(hb, evalPot >= 85 ? 1.18 : 1.08, p.is_youth ? 2.2 : 1.28, isFactory ? '球探潜力挖角' : '豪门新星求购');
      }
    }

    // 1. Saudi Pro League high-money bid (2023+ boom for stars/known players; PIF Big-4 lead €35M+ mega-deals!)
    if (season >= 2023 && (p.ovr >= 75 || age >= 25)) {
      let saPool = allClubs.filter((c) => c.league_code === 'SA1' && c.transfer_budget >= mv * 0.7);
      if (mv >= 35_000_000) {
        const big4 = saPool.filter((c) => SAUDI_CLUBS[String(c.club_id)]?.big4);
        if (big4.length) saPool = big4;
      }
      saPool = shuffle(saPool);
      if (saPool.length) {
        const saFeeMult = age >= 26 ? 1.42 : 1.38;
        const saWageMult = age >= 28 ? 3.3 : 3.0;
        pushOffer(saPool[0], saFeeMult, saWageMult, '沙特金元高价');
      }
    }

    // 2. Chinese Super League golden-era bid (2014-2019)
    if (season >= 2014 && season <= 2019 && p.ovr >= 74) {
      const cslPool = shuffle(allClubs.filter((c) => c.league_code === 'CSL' && c.transfer_budget >= mv * 0.65));
      if (cslPool.length) {
        pushOffer(cslPool[0], 1.28, 2.5, '中超金元报价');
      }
    }

    // 3. Big 5 Foreign League Club (realistic budget & reputation match)
    const foreignBig5 = shuffle(
      allClubs.filter(
        (c) => BIG5_CODES.includes(c.league_code) && c.league_code !== myClub.league_code && c.transfer_budget >= mv * 0.75 && Math.abs(c.reputation - p.ovr) <= 14
      )
    );
    if (foreignBig5.length) {
      const b = foreignBig5[0];
      const isEpl = b.league_code === 'GB1';
      pushOffer(b, isEpl ? 1.12 : 1.0, isEpl ? 1.3 : 1.12, isEpl ? '英超豪购' : '五大联赛');
    }

    // 4. Same-league club (rival or mid-table domestic buyer)
    const domesticBig5 = shuffle(
      allClubs.filter((c) => c.league_code === myClub.league_code && c.transfer_budget >= mv * 0.75)
    );
    if (domesticBig5.length) {
      pushOffer(domesticBig5[0], 1.08, 1.18, '同联赛对手');
    }

    // 5. MLS (veterans 28+ or stars) / Portugal / Netherlands / Turkey / South America / Tier-2
    if (age >= 28) {
      const mlsPool = shuffle(allClubs.filter((c) => c.league_code === 'MLS1' && c.transfer_budget >= mv * 0.55));
      if (mlsPool.length) pushOffer(mlsPool[0], 0.96, 1.45, '美职联邀约');
    }

    const otherLeagues =
      ['巴西', '阿根廷'].includes(p.nationality)
        ? ['BRA1', 'ARG1', 'PO1', 'TR1', 'NL1']
        : age <= 24
        ? ['PO1', 'NL1', 'BE1', 'SC1', 'GB2']
        : ['TR1', 'PO1', 'NL1', 'MLS1', 'RU1', 'GB2', 'ES2', 'IT2', 'L2', 'FR2'];
    const myDomesticPair = domesticPairLeagues(myClub.league_code);
    const globalPool = shuffle(
      allClubs.filter((c) => otherLeagues.includes(c.league_code) && !usedIds.has(c.club_id) && c.transfer_budget >= mv * 0.55)
    );
    for (const gb of globalPool) {
      if (offers.length >= 5) break;
      const isSameLg = gb.league_code === myClub.league_code;
      const isSameCountry =
        myDomesticPair.includes(gb.league_code) ||
        Boolean(myClub.country && gb.country && gb.country === myClub.country);
      const isTier2Euro = Object.values(SECOND_TIER_MAP).includes(gb.league_code);
      const tag = isSameLg
        ? '同联赛对手'
        : isSameCountry
        ? (BIG5_CODES.includes(gb.league_code) ? '国内顶级联赛' : '国内次级联赛')
        : gb.league_code === 'TR1'
        ? '土超豪门'
        : gb.league_code === 'PO1'
        ? '葡超劲旅'
        : gb.league_code === 'NL1'
        ? '荷甲劲旅'
        : gb.league_code === 'MLS1'
        ? '美职联邀约'
        : ['BRA1', 'ARG1'].includes(gb.league_code)
        ? '南美豪门'
        : isTier2Euro
        ? '欧洲次级联赛'
        : '海外报价';
      pushOffer(gb, isSameLg ? 1.04 : 0.94, isSameLg ? 1.12 : 1.08, tag);
    }

    // Ensure at least 3 offers even for ultra-expensive €150M+ superstars
    if (offers.length < 3) {
      const richest = allClubs
        .filter((c) => !usedIds.has(c.club_id) && (BIG5_CODES.includes(c.league_code) || c.league_code === 'SA1'))
        .sort((a, b) => b.transfer_budget - a.transfer_budget);
      for (const rc of richest) {
        if (offers.length >= 3) break;
        const isSa = rc.league_code === 'SA1' && season >= 2023;
        pushOffer(rc, isSa ? 1.35 : 1.04, isSa ? 3.0 : 1.25, isSa ? '沙特金元高价' : '豪门求购');
      }
    }

    offers.sort((a, b) => b.fee - a.fee);
    return {
      player: { ...p, age, scout_potential: buildScoutPotential(save, p, season) },
      offers,
    };
  },

  async acceptSellOffer(saveId: string, playerId: number, offer: any) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const curDate = save.meta.current_date;
    const tw = getTransferWindowStatus(curDate);
    if (!tw.is_open) {
      return { accepted: false, reason: tw.closed_reason };
    }
    const myClub = save.clubs[String(cid)];
    const p = save.players.find((x: any) => x.player_id === playerId && x.club_id === cid && !x.retired);
    if (!p) throw new Error('球员不在本队');
    const buyer = save.clubs[String(offer.club_id)];
    if (!buyer) throw new Error('买家俱乐部不存在');

    // Player personal terms agreement check!
    const consent = evaluateOutgoingConsent(save, p, myClub, buyer, offer.offered_wage || Math.round(p.wage * 1.15), offer.fee);
    const agrees = consent.willingness_pct >= 76 || Math.random() * 100 < consent.willingness_pct;
    if (!agrees) {
      return {
        accepted: false,
        reason: `${p.name} 拒绝了 ${buyer.name} 的个人条款（同意意愿 ${consent.willingness_pct}%）：${consent.player_stance}。你可以选择其他俱乐部报价，或先将其挂牌促使离队。`,
      };
    }

    const fee = Math.round(offer.fee);
    p.club_id = buyer.club_id;
    p.loan_parent_club_id = 0;
    p.loan_wage_share = 1.0;
    p.loan_buy_option = 0;
    p.loan_until_season = 0;
    p.transfer_listed = 0;
    p.missed_matches = 0;
    p.last_transfer_season = season;
    if (offer.offered_wage) p.wage = offer.offered_wage;
    p.morale = Math.min(92, Math.max(72, Math.round(68 + consent.willingness_pct * 0.24)));

    myClub.transfer_budget += Math.round(fee * 0.85);
    myClub.balance += fee;
    myClub.season_transfer_income += fee;
    buyer.transfer_budget = Math.max(0, (buyer.transfer_budget || 0) - fee);
    buyer.balance = (buyer.balance || 0) - fee;

    save.next_transfer_id = (save.next_transfer_id || 0) + 1;
    save.transfers.unshift({
      transfer_id: save.next_transfer_id, season, transfer_date: curDate,
      player_id: p.player_id, player_name: p.name,
      from_club_id: cid, from_club_name: myClub.name,
      to_club_id: buyer.club_id, to_club_name: buyer.name,
      fee, transfer_type: '出售',
    });
    addInbox(
      save, curDate, 'transfer',
      `官宣离队：${p.name} 转会 ${buyer.name}`,
      `${p.name} 与 ${buyer.name} 达成个人条款（周薪 ${fmtEurLocal(offer.offered_wage || p.wage)}），以 ${fmtEurLocal(fee)} 正式离队。`
    );
    ensureClubLineup(save, cid);
    await persistSave(save);
    return {
      accepted: true,
      buyer: buyer.name,
      fee,
      message: `成交！${p.name} 同意加盟 ${buyer.name}，俱乐部进账 ${fmtEurLocal(fee)}！`,
    };
  },

  async quickSell(saveId: string, playerId: number) {
    const res = await this.getSellOffers(saveId, playerId);
    const best = res.offers.sort((a: any, b: any) => b.willingness_pct - a.willingness_pct)[0];
    return this.acceptSellOffer(saveId, playerId, best);
  },

  async getCompetitions(saveId: string, league?: string) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const myLg = save.clubs[String(cid)].league_code;
    const targetLg = league || myLg;
    const hasRealFixtures = (save.fixtures || []).some((f: any) => f.season === season && f.competition === targetLg);
    const standings = (hasRealFixtures
      ? computeStandings(save, targetLg, season)
      : LOWER_TIER_CODES.has(targetLg)
      ? computeLowerTierStandings(save, targetLg, season, false)
      : computeStandings(save, targetLg, season)
    ).map((r: any) => ({
      ...r,
      is_reserve_team: RESERVE_B_TEAM_IDS.has(r.club_id),
    }));
    const pyrMeta = getPyramidForLeague(targetLg);
    const tierSlots = pyrMeta ? pyrMeta.cfg.relSlots(season) : [3, 3, 4, 2];
    const promoSpots = pyrMeta && pyrMeta.tierIdx > 0 ? tierSlots[pyrMeta.tierIdx - 1] : 0;
    const relSpots = pyrMeta ? tierSlots[pyrMeta.tierIdx] : 3;

    // Compute exact league-only Golden Boot leaderboard from played league fixtures (not inflated by cup/European goals)
    const lgGoals = new Map<number, number>();
    const lgAssists = new Map<number, number>();
    let hasAssistMeta = false;
    for (const f of save.fixtures) {
      if (f.season !== season || f.competition !== targetLg || !f.played) continue;
      for (const sc of f.scorers || []) {
        if (sc.player_id) lgGoals.set(sc.player_id, (lgGoals.get(sc.player_id) || 0) + 1);
        if (sc.assister_id) {
          hasAssistMeta = true;
          lgAssists.set(sc.assister_id, (lgAssists.get(sc.assister_id) || 0) + 1);
        }
      }
    }
    const pById = new Map<number, any>(save.players.map((p: any) => [p.player_id, p]));
    let topScorers: any[] = [];
    if (lgGoals.size > 0) {
      topScorers = Array.from(lgGoals.entries())
        .map(([pid, g]) => {
          const p = pById.get(pid);
          if (!p || p.retired) return null;
          return {
            ...p,
            season_goals: g,
            season_assists: hasAssistMeta ? (lgAssists.get(pid) || 0) : (p.season_assists || 0),
            club_name: save.clubs[String(p.club_id)]?.name || '',
          };
        })
        .filter(Boolean)
        .sort((a: any, b: any) => b.season_goals - a.season_goals || b.season_assists - a.season_assists || b.ovr - a.ovr)
        .slice(0, 12);
    } else if (LOWER_TIER_CODES.has(targetLg) && !hasRealFixtures && standings.some((r: any) => r.gf > 0)) {
      // Synthesize deterministic Golden Boot leaders from simulated club GF & actual attackers/midfielders
      const gfMap = new Map<number, number>(standings.map((r: any) => [r.club_id, Number(r.gf || 0)]));
      const cand: any[] = [];
      for (const r of standings) {
        const gf = gfMap.get(r.club_id) || 0;
        if (gf <= 0) continue;
        const attackers = save.players
          .filter((p: any) => p.club_id === r.club_id && !p.retired && !p.is_youth && ['ST', 'LW', 'RW', 'AM', 'CM'].includes(p.pos))
          .sort((a: any, b: any) => (b.pos === 'ST' ? 6 : 0) + b.ovr - ((a.pos === 'ST' ? 6 : 0) + a.ovr))
          .slice(0, 3);
        const shares = [0.27, 0.16, 0.11];
        attackers.forEach((p: any, idx: number) => {
          const g = Math.max(1, Math.round(gf * shares[idx]));
          const a = Math.max(0, Math.round(gf * (idx === 0 ? 0.08 : 0.11)));
          cand.push({ ...p, season_goals: g, season_assists: a, club_name: r.name });
        });
      }
      topScorers = cand.sort((a, b) => b.season_goals - a.season_goals || b.season_assists - a.season_assists || b.ovr - a.ovr).slice(0, 12);
    } else {
      topScorers = save.players
        .filter((p: any) => !p.retired && p.season_goals > 0 && save.clubs[String(p.club_id)]?.league_code === targetLg)
        .sort((a: any, b: any) => b.season_goals - a.season_goals || b.season_assists - a.season_assists)
        .slice(0, 12)
        .map((p: any) => ({ ...p, club_name: save.clubs[String(p.club_id)]?.name || '' }));
    }

    const enrich = (f: any) => ({
      ...f,
      home_name: save.clubs[String(f.home_club_id)]?.name || '',
      away_name: save.clubs[String(f.away_club_id)]?.name || '',
    });

    const buildEuroData = (comp: string) => {
      const allM = save.fixtures.filter((f: any) => f.season === season && f.competition === comp).map(enrich);
      const isLeaguePhase = allM.some((m: any) => m.group_name === 'LEAGUE');
      const isEightGroup = !isLeaguePhase && allM.some((m: any) => ['E', 'F', 'G', 'H'].includes(m.group_name));
      const myLeagueMatches = isLeaguePhase
        ? allM
            .filter((m: any) => m.group_name === 'LEAGUE' && (m.home_club_id === cid || m.away_club_id === cid))
            .sort((a: any, b: any) => a.round_num - b.round_num)
            .map((m: any) => {
              const isHome = m.home_club_id === cid;
              const oppId = isHome ? m.away_club_id : m.home_club_id;
              const oppClub = save.clubs[String(oppId)];
              return {
                match_id: m.match_id,
                round_num: m.round_num,
                match_date: m.match_date,
                kickoff_time: m.kickoff_time || '21:00',
                is_home: isHome,
                opponent_id: oppId,
                opponent_name: oppClub?.name || (isHome ? m.away_name : m.home_name),
                opponent_league: oppClub?.league_code || '',
                opponent_pot: isHome ? (m.away_pot || 0) : (m.home_pot || 0),
                played: m.played,
                my_goals: isHome ? m.home_goals : m.away_goals,
                opp_goals: isHome ? m.away_goals : m.home_goals,
              };
            })
        : [];
      return {
        format: isLeaguePhase ? 'league_phase_36' : isEightGroup ? 'groups_32' : 'groups_16',
        league_phase: isLeaguePhase ? computeEuroLeaguePhase(save, comp, season) : null,
        my_league_matches: myLeagueMatches,
        groups: isLeaguePhase ? {} : computeEuroGroups(save, comp, season),
        group_matches: allM.filter((m: any) => m.group_name),
        knockout_matches: allM.filter((m: any) => !m.group_name),
      };
    };

    const myCountry = getCountryPrefixForCup(myLg);
    const matchMyCountryCup = (f: any) => !f.old_country_cup && (!f.cup_country || f.cup_country === myCountry);

    return {
      season,
      selected_league: targetLg,
      my_league: myLg,
      tier_idx: pyrMeta ? pyrMeta.tierIdx : 0,
      promo_spots: promoSpots,
      rel_spots: relSpots,
      zones: getLeagueZones(targetLg, season, standings.length),
      has_uecl: season >= 2021 && save.fixtures.some((f: any) => f.season === season && f.competition === 'UECL'),
      upper_league: pyrMeta && pyrMeta.tierIdx > 0 ? pyrMeta.cfg.tiers[pyrMeta.tierIdx - 1] : '',
      lower_league: pyrMeta ? (pyrMeta.tierIdx < 3 ? pyrMeta.cfg.tiers[pyrMeta.tierIdx + 1] : pyrMeta.cfg.poolCode) : '',
      pyramid_history: (save.pyramid_history || []).slice(-15),
      cup_name: CUP_NAMES[myLg] || '国内杯赛',
      lcup_name: getSecondaryCupConfig(myLg, season)?.name || '',
      standings,
      top_scorers: topScorers,
      euro: {
        UCL: buildEuroData('UCL'),
        UEL: buildEuroData('UEL'),
        UECL: buildEuroData('UECL'),
      },
      ucl_matches: save.fixtures.filter((f: any) => f.season === season && f.competition === 'UCL').map(enrich),
      cup_matches: save.fixtures.filter((f: any) => f.season === season && f.competition === 'CUP' && matchMyCountryCup(f)).map(enrich),
      lcup_matches: save.fixtures.filter((f: any) => f.season === season && f.competition === 'LCUP' && matchMyCountryCup(f)).map(enrich),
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
    const loanWagesSaved = myLoansOut.reduce((s: number, p: any) => s + Math.round((p.wage || 0) * (p.loan_wage_share ?? 1)), 0);
    const weeklyWages = calcClubWeeklyWages(save, cid);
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

  async advance(saveId: string, maxDays = 65) {
    const save = await loadSave(saveId);
    ensureBoardAndCareer(save);
    const cid = Number(save.meta.player_club_id);
    const isUnemployed = save.meta.is_unemployed === '1';
    const season = Number(save.meta.current_season);
    let curDate = save.meta.current_date;
    const ovrCache = new Map<number, number>();
    const attCache = new Map<number, any[]>();
    let nextMatch: any = null;
    let daysPassed = 0;
    let trainingSessions = 0;
    const prevOffersCnt = (save.transfer_offers || []).filter((o: any) => o.status === 'PENDING').length;
    const prevInjuredIds = new Set(
      (save.players || []).filter((p: any) => p.club_id === cid && !p.retired && p.injured_days > 0).map((p: any) => p.player_id)
    );
    const calcAvgFit = () => {
      const f = (save.players || []).filter((p: any) => p.club_id === cid && !p.retired && !p.is_youth);
      return f.length ? Math.round(f.reduce((s: number, p: any) => s + (p.fitness ?? 95), 0) / f.length) : 95;
    };
    const avgFitBefore = calcAvgFit();

    for (let i = 0; i < maxDays; i++) {
      const pm = isUnemployed
        ? null
        : save.fixtures
            .filter(
              (f: any) => f.season === season && !f.played && f.match_date <= curDate && (f.home_club_id === cid || f.away_club_id === cid)
            )
            .sort(
              (a: any, b: any) =>
                a.match_date.localeCompare(b.match_date) ||
                String(a.kickoff_time || '').localeCompare(String(b.kickoff_time || '')) ||
                (a.leg || 0) - (b.leg || 0) ||
                a.match_id - b.match_id
            )[0] || null;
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


      for (const m of save.fixtures) {
        if (m.season === season && !m.played && m.match_date <= curDate) {
          simAiFixture(save, m, ovrCache, attCache);

        }
      }
      advanceAllCups(save, season);

      applyDailyRecovery(save, curDate);

      if (dayOfWeek(curDate) === 1) {
        if (!isUnemployed) {
          applyWeeklyTraining(save, curDate);
          if (isBeginnerSave(save)) aiAutoManageRoles(save, curDate);
          trainingSessions++;
          maybeGenerateAiOffer(save, curDate);
          maybeGeneratePoachingOffer(save, curDate, false);
        }
        runAiTransferMarketCycle(save, curDate);
        maybeGenerateAiManagerNews(save, curDate);
      }

      const rem = save.fixtures.some((f: any) => f.season === season && !f.played);
      if (!rem && curDate >= `${season + 1}-05-29`) {
        save.meta.season_finished = '1';
        save.meta.current_date = curDate;
        save.updated_at = Date.now();
        await persistSave(save);
        return { status: 'season_finished', current_date: curDate, days_passed: daysPassed, next_match: null };
      }

      const prevMonthDay = curDate.slice(5);
      curDate = addDays(curDate, 1);
      daysPassed++;
      const newMonthDay = curDate.slice(5);
      if (!isUnemployed && newMonthDay !== prevMonthDay) {
        if (newMonthDay === '01-01') {
          addInbox(
            save, curDate, 'transfer',
            `冬季转会窗正式开启（1月1日 – 1月31日）`,
            `欧洲足坛冬季转会窗已开放！你可以在本月进行转会引援、租借补强与球员出售，冬窗将于 1 月 31 日关闭。`
          );
        } else if (newMonthDay === '09-01' || newMonthDay === '02-01') {
          const closedLabel = newMonthDay === '09-01' ? '夏季转会窗' : '冬季转会窗';
          const nextLabel = newMonthDay === '09-01' ? '明年 1 月 1 日冬窗' : '今年 7 月 1 日夏窗';
          let expiredCnt = 0;
          for (const o of save.transfer_offers || []) {
            if (o.status === 'PENDING') {
              o.status = 'EXPIRED';
              expiredCnt++;
            }
          }
          addInbox(
            save, curDate, 'transfer',
            `${closedLabel}已正式关闭`,
            `${closedLabel}已经截止，俱乐部间转会与租借通道暂时关闭，下次开窗时间为 ${nextLabel}。休窗期内仍可进行球探考察、自由球员免签、队内续约与挂牌操作。${expiredCnt > 0 ? `（${expiredCnt} 份未处理报价已自动失效）` : ''}`
          );
        }
      }
    }

    const avgFitAfter = calcAvgFit();
    const recoveredPlayers = (save.players || [])
      .filter((p: any) => p.club_id === cid && !p.retired && prevInjuredIds.has(p.player_id) && p.injured_days === 0)
      .map((p: any) => p.name);
    const newOffersCnt = Math.max(
      0,
      (save.transfer_offers || []).filter((o: any) => o.status === 'PENDING').length - prevOffersCnt
    );
    const trainingSummary =
      daysPassed > 0 && !isUnemployed
        ? {
            days_passed: daysPassed,
            training_sessions: trainingSessions,
            team_focus: TRAINING_FOCUSES[save.training_plan?.team_focus || 'balanced']?.name || '均衡综合训练',
            avg_fitness_before: avgFitBefore,
            avg_fitness_after: avgFitAfter,
            recovered_players: recoveredPlayers,
            new_offers: newOffersCnt,
            arrived_date: curDate,
          }
        : null;

    save.meta.current_date = curDate;
    save.updated_at = Date.now();
    await persistSave(save);
    return {
      status: nextMatch ? 'matchday' : 'advanced',
      current_date: curDate,
      days_passed: daysPassed,
      next_match: nextMatch,
      training_summary: trainingSummary,
    };
  },

  async matchStart(saveId: string, matchId: number, aiCoachBoth = false) {
    const key = `${saveId}:${matchId}`;
    if (activeMatches.has(key)) return activeMatches.get(key)!.getState();
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const m = save.fixtures.find((f: any) => f.match_id === matchId);
    if (!m) throw new Error('Match not found');
    if (m.played) throw new Error('比赛已经结束，不能重复进行');
    if (m.season !== Number(save.meta.current_season) || m.match_date > save.meta.current_date) throw new Error('请先推进到比赛日');
    if (m.leg === 2 && !findFirstLeg(save, m)?.played) throw new Error('请先完成首回合比赛');
    const isBeginner = (save.meta.game_mode || 'pro') === 'beginner';
    const season = Number(save.meta.current_season);
    const hClub = save.clubs[String(m.home_club_id)];
    const aClub = save.clubs[String(m.away_club_id)];
    const playerSide: 'home' | 'away' = m.home_club_id === cid ? 'home' : 'away';
    const oppClubId = playerSide === 'home' ? m.away_club_id : m.home_club_id;
    const myClubObj = save.clubs[String(cid)];
    const oppClubObj = save.clubs[String(oppClubId)];

    // Symmetric realistic scouting (Fog of War):
    // - AI opponent scouts ONLY the player's PREVIOUSLY PLAYED match setup (never cheating to read a last-second pre-kickoff switch!)
    // - Beginner Mode AI assistant scouts ONLY the opponent's PREVIOUSLY PLAYED / habitual setup!
    const myHistoricalScout = getClubScoutedSetup(myClubObj, true);
    const oppHistoricalScout = getClubScoutedSetup(oppClubObj, false);

    const mySquadAll = save.players.filter((p: any) => p.club_id === cid && !p.retired);
    const oppSquadAll = save.players.filter((p: any) => p.club_id === oppClubId && !p.retired);
    const myBaseXi = ensureClubLineup(save, cid).starters;
    const oppBaseXi = ensureClubLineup(save, oppClubId).starters;
    const myBaseOvr = myBaseXi.length ? myBaseXi.reduce((s: number, p: any) => s + p.ovr, 0) / myBaseXi.length : 72;
    const oppBaseOvr = oppBaseXi.length ? oppBaseXi.reduce((s: number, p: any) => s + p.ovr, 0) / oppBaseXi.length : 72;

    // 1. Prepare Smart RL Match Plan for Opponent AI (counter-tactics + career adaptation + schedule rotation!)
    const careerMem = ensureAiCareerMemory(save);
    const oppDaysNext = getDaysToNextClubMatch(save, oppClubId, m.match_date, m.match_id);
    const oppPlan = prepareAiMatchPlan({
      mySquad: oppSquadAll,
      myClub: oppClubObj,
      oppSetup: myHistoricalScout.setup,
      myXiOvr: oppBaseOvr,
      oppXiOvr: myBaseOvr,
      isHome: playerSide === 'away',
      competition: m.competition,
      roundNum: Number(m.round_num || 1),
      isKnockout: Boolean(m.is_knockout),
      daysToNextMatch: oppDaysNext,
      respectUserFormation: false,
      careerMemory: careerMem,
      isVsHumanPlayer: true,
    });
    const oppLineup = aiAutoManageLineup(save, oppClubId, {
      formationOverride: oppPlan.setup.formation,
      tacticsOverride: oppPlan.setup,
      rotationLevel: oppPlan.rotationLevel,
      persist: false,
    });

    // 2. Prepare Player Side Lineup (Pro manual OR Beginner/AI-Assist Smart RL Plan!)
    let myLineup: any;
    let myPlanSummary = '';
    if (isBeginner || aiCoachBoth) {
      const myDaysNext = getDaysToNextClubMatch(save, cid, m.match_date, m.match_id);
      const myPlan = prepareAiMatchPlan({
        mySquad: mySquadAll,
        myClub: myClubObj,
        oppSetup: oppHistoricalScout.setup,
        myXiOvr: myBaseOvr,
        oppXiOvr: oppBaseOvr,
        isHome: playerSide === 'home',
        competition: m.competition,
        roundNum: Number(m.round_num || 1),
        isKnockout: Boolean(m.is_knockout),
        daysToNextMatch: myDaysNext,
        respectUserFormation: true,
      });
      myPlanSummary = myPlan.planSummary;
      myLineup = aiAutoManageLineup(save, cid, {
        formationOverride: myPlan.setup.formation,
        tacticsOverride: myPlan.setup,
        rotationLevel: myPlan.rotationLevel,
        persist: true,
      });
    } else {
      myLineup = ensureClubLineup(save, cid);
    }

    const h = playerSide === 'home' ? myLineup : oppLineup;
    const a = playerSide === 'away' ? myLineup : oppLineup;
    const withAge = (arr: any[]) => arr.map((p: any) => ({ ...p, age: season - p.birth_year }));
    const hState = buildTeamMatchState(m.home_club_id, hClub.name, h.formation, h.tactics, withAge(h.starters), withAge(h.bench), false, hClub.logo_url || '');
    const aState = buildTeamMatchState(m.away_club_id, aClub.name, a.formation, a.tactics, withAge(a.starters), withAge(a.bench), true, aClub.logo_url || '');
    const sess = new LiveMatchSession(
      matchId, saveId, m.competition, m.match_date, hState, aState,
      playerSide,
      Boolean(m.is_knockout),
      aiCoachBoth,
      m.leg === 2 ? { home: findFirstLeg(save, m).away_goals, away: findFirstLeg(save, m).home_goals } : undefined,
      m.kickoff_time || '',
      m.leg || 0,
      m.round_label || ''
    );
    sess.opp_scouted_formation = oppHistoricalScout.setup.formation;
    sess.career_memory = careerMem;
    sess.player_history_setup = myHistoricalScout.setup;
    if (oppLineup.formation !== oppHistoricalScout.setup.formation) {
      sess.opp_surprise_switched = true;
      sess.opp_surprise_note = `【赛前变阵】${oppClubObj.name} 出人意料放弃近期常用的 ${oppHistoricalScout.setup.formation}，本场改打 ${oppLineup.formation}！`;
    }
    if (myPlanSummary && (isBeginner || aiCoachBoth)) {
      sess.ai_decisions.push(`0' ${myPlanSummary}`);
    }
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
      kickoff_time: m?.kickoff_time || finalState.kickoff_time || '',
      leg: m?.leg || 0,
      extra_time: Boolean(finalState.extra_time),
      aggregate: m?.leg === 2 ? { home: m.agg_home ?? finalState.aggregate?.home ?? 0, away: m.agg_away ?? finalState.aggregate?.away ?? 0 } : null,
      player_side: finalState.player_side,
      home_name: finalState.home.club_name,
      away_name: finalState.away.club_name,
      home_goals: finalState.home.goals,
      away_goals: finalState.away.goals,
      penalties: finalState.penalties || null,
      home_shots: finalState.home.shots,
      away_shots: finalState.away.shots,
      home_poss: finalState.home.possession,
      away_poss: finalState.away.possession,
      home_xg: finalState.home.xg,
      away_xg: finalState.away.xg,
      scorers: finalState.goal_scorers,
      ai_decisions: aiDecisions,
      season_finished: save.meta.season_finished === '1',
      trophy_won: (finalState as any).trophy_won || null,
      sacked_event: (finalState as any).sacked_event || null,
    };
  },

  async aiAdvanceAndPlayNext(saveId: string) {
    const save = await loadSave(saveId);
    if (save.meta.is_unemployed === '1') {
      return { status: 'unemployed', report: null };
    }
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
    if (!m || m.played) throw new Error('比赛已结算或不存在');
    m.played = 1;
    m.home_goals = sess.home.goals;
    m.away_goals = sess.away.goals;
    m.penalties = sess.penalties || null;
    if (m.leg === 2 && m.tie_idx !== undefined) {
      resolveTwoLegIfNeeded(save, m);
      sess.penalties = m.penalties;
    }
    m.extra_time = sess.extra_time;
    m.scorers = sess.goal_scorers;

    // Record actual played tactical setup for both clubs so future pre-match scouts learn from real match history!
    const hClubRec = save.clubs[String(sess.home.club_id)];
    if (hClubRec) {
      hClubRec.last_match_setup = {
        formation: sess.home.formation,
        mentality: sess.home.mentality,
        pressing: sess.home.pressing,
        tempo: sess.home.tempo,
        width: sess.home.width,
        match_date: m.match_date,
      };
    }
    const aClubRec = save.clubs[String(sess.away.club_id)];
    if (aClubRec) {
      aClubRec.last_match_setup = {
        formation: sess.away.formation,
        mentality: sess.away.mentality,
        pressing: sess.away.pressing,
        tempo: sess.away.tempo,
        width: sess.away.width,
        match_date: m.match_date,
      };
    }

    // Online RL Evolution: update per-career AI adaptive memory & queue silent anonymized cloud telemetry
    const aiSide: 'home' | 'away' = sess.player_side === 'home' ? 'away' : 'home';
    const plSide: 'home' | 'away' = sess.player_side;
    const aiTeam = aiSide === 'home' ? sess.home : sess.away;
    const plTeam = plSide === 'home' ? sess.home : sess.away;
    const cloudExperience = sess.minute >= 85
      ? updateAiCareerMemoryFromMatch(save, {
          playerSetup: sess.kickoff_setup[plSide],
          aiSetup: sess.kickoff_setup[aiSide],
          playerHistorySetup: sess.player_history_setup || sess.kickoff_setup[plSide],
          aiOvr: sess.kickoff_ovr[aiSide],
          playerOvr: sess.kickoff_ovr[plSide],
          aiIsHome: aiSide === 'home',
          aiGoals: aiTeam.goals,
          playerGoals: plTeam.goals,
          aiXg: aiTeam.xg,
          playerXg: plTeam.xg,
          aiInMatchTrace: sess.rl_decision_trace[aiSide] || [],
        })
      : [];
    if (cloudExperience.length) {
      reportMatchAiExperience(cloudExperience);
    }

    const pMap = new Map<number, any>(save.players.map((p: any) => [p.player_id, p]));
    const hRes = m.penalties
      ? (m.penalties.home > m.penalties.away ? 1 : -1)
      : sess.home.goals > sess.away.goals
      ? 1
      : sess.home.goals < sess.away.goals
      ? -1
      : 0;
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

        // Combine match result + personal performance + promised squad_role expectation (based on pre-match dbp.morale so temporary in-match shouts don't inflate morale on losses!)
        let perfDelta = 0;
        if (sp.goals > 0) perfDelta += Math.min(res < 0 ? 4 : 7, sp.goals * (res < 0 ? 2 : 3));
        if (sp.assists > 0) perfDelta += Math.min(res < 0 ? 2 : 4, sp.assists * (res < 0 ? 1 : 2));
        if (sp.rating >= 7.8) perfDelta += res < 0 ? 1.5 : 3;
        else if (sp.rating >= 7.2) perfDelta += res < 0 ? 0.5 : 1;
        else if (sp.rating <= 5.7) perfDelta -= 4;
        if (sp.red > 0) perfDelta -= 8;

        let roleDelta = 0;
        let roleNote = '';
        if (team.club_id === cid) {
          const role: RolePromise = (dbp.squad_role as RolePromise) || (dbp.is_youth ? 'prospect' : 'rotation');
          const didStart = sp.started !== false;
          if (role === 'key') {
            if (didStart) {
              roleDelta = res >= 0 ? 0.5 : 0;
            } else {
              roleDelta = -2.5;
              roleNote = '承诺「绝对主力」却仅替补登场，略有不满';
            }
          } else if (role === 'starter') {
            if (!didStart) {
              roleDelta = -1;
            }
          } else if (role === 'rotation') {
            if (didStart) {
              roleDelta = res >= 0 ? 2.0 : 0.5;
              roleNote = '「替补轮换」获主帅首发信任，斗志大增';
            } else {
              roleDelta = res >= 0 ? 1.0 : 0;
              roleNote = '替补登场融入轮换，心态积极';
            }
          } else if (role === 'prospect') {
            if (didStart) {
              roleDelta = res >= 0 ? 3.0 : 1.0;
              roleNote = '「重点培养」新星获一线队首发，信心爆棚';
            } else {
              roleDelta = res >= 0 ? 2.0 : 0.5;
              roleNote = '「重点培养」新星获替补锻炼机会，干劲十足';
            }
          }
        }

        const prevMorale = dbp.morale ?? 75;
        const injuryMoralePen = sp.injured_days_added > 0 ? -6 : 0;
        const netMoraleDelta = baseMoraleDelta + perfDelta + roleDelta + injuryMoralePen;
        dbp.morale = Math.min(99, Math.max(20, Math.round(prevMorale + netMoraleDelta)));

        if (team.club_id === cid) {
          if (sp.injured_days_added > 0) {
            dbp.injured_days = Math.max(dbp.injured_days || 0, sp.injured_days_added);
            dbp.season_injury_days = (dbp.season_injury_days || 0) + sp.injured_days_added;
            if (sp.injured_days_added >= 20 && Math.random() < 0.3) {
              dbp.exp_ceiling_delta = Math.max(-10, (dbp.exp_ceiling_delta || 0) - 1.5);
            }
            dbp.morale_reason = '比赛中体能透支拉伤，正在恢复';
            addInbox(save, sess.match_date, 'medical', `比赛伤病：${dbp.name} 肌肉拉伤`, `${dbp.name} 在比赛中因体能过度消耗拉伤，预计缺阵 ${sp.injured_days_added} 天。`);
          } else if (sp.red > 0) {
            dbp.morale_reason = '染红离场，十分自责';
          } else if (sp.goals > 0 && res > 0) {
            dbp.morale_reason = '破门建功助队取胜，信心爆棚';
          } else if (roleNote && ((roleDelta > 0 && netMoraleDelta >= 0) || roleDelta < 0)) {
            dbp.morale_reason = roleNote;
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
          const pAge = season - dbp.birth_year;
          const maxD = pAge <= 23 ? 5.0 : pAge <= 27 ? 3.5 : 2.0;
          const pd = sp.rating >= 8.2 ? 0.045 : sp.rating >= 7.4 ? 0.016 : sp.rating <= 5.5 ? -0.025 : 0;
          dbp.dynamic_delta = Math.min(maxD, Math.max(-5, dbp.dynamic_delta + pd));
          dbp.ovr = Math.min(96, Math.max(45, Math.round(dbp.base_ovr + dbp.dynamic_delta)));
        }
      }
    }

    // Role-driven playing-time & dressing-room psychology for unused healthy players in user's squad
    assignDefaultSquadRoles(save, cid);
    const myFirstHealthy = save.players
      .filter((p: any) => p.club_id === cid && !p.retired && !p.is_youth && p.injured_days === 0);
    const myResForClub = sess.player_side === 'home' ? hRes : -hRes;
    myFirstHealthy.forEach((p: any) => {
      if (playedMyIds.has(p.player_id)) return;
      p.missed_matches = (p.missed_matches || 0) + 1;
      const role: RolePromise = (p.squad_role as RolePromise) || 'rotation';
      const aura = myResForClub > 0 ? 1.5 : myResForClub < 0 ? -1.5 : 0;

      if (role === 'key') {
        const pen = p.missed_matches >= 2 ? -4 : -2;
        const floor = p.transfer_listed ? 25 : 36;
        p.morale = Math.max(floor, Math.round((p.morale ?? 75) + pen + aura * 0.4));
        p.morale_reason = `承诺「绝对主力」却已连续 ${p.missed_matches} 场未出场，非常不满`;
      } else if (role === 'starter') {
        if (p.missed_matches >= 2) {
          const floor = p.transfer_listed ? 28 : 42;
          p.morale = Math.max(floor, Math.round((p.morale ?? 75) - 2.5 + aura * 0.5));
          p.morale_reason = `承诺「常规首发」却连续 ${p.missed_matches} 场缺阵，渴望出场`;
        } else {
          p.morale = Math.max(50, Math.min(92, Math.round((p.morale ?? 74) + aura)));
        }
      } else if (role === 'rotation') {
        if (p.missed_matches >= 4) {
          p.morale = Math.max(48, Math.round((p.morale ?? 72) - 1.5 + aura * 0.5));
          p.morale_reason = `连续 ${p.missed_matches} 场未获轮换机会，期待出场`;
        } else {
          p.morale = Math.max(58, Math.min(92, Math.round((p.morale ?? 74) + aura)));
          if (myResForClub > 0) p.morale_reason = '接受轮换定位，球队赢球氛围融洽';
        }
      } else {
        p.morale = Math.max(62, Math.min(92, Math.round((p.morale ?? 76) + Math.max(0, aura))));
        p.morale_reason = '「重点培养」定位，专注训练等待出场机会';
      }
    });

    save._last_trophy_won = null;
    const wasUnemployedBefore = save.meta.is_unemployed === '1';
    const hClub = save.clubs[String(sess.home.club_id)];
    if (hClub) hClub.balance += Math.round(hClub.matchday_revenue / 19);
    if (EURO_META[m.competition] || m.competition === 'CUP' || m.competition === 'LCUP') {
      recordFinalTrophy(save, m);
      advanceAllCups(save, season);
    }

    const pWon = (sess.player_side === 'home' && hRes > 0) || (sess.player_side === 'away' && hRes < 0);
    const tag = pWon ? '胜利' : hRes === 0 ? '平局' : '失利';
    const st: any = sess.getState();
    const scoreSuffix = [
      m.extra_time ? '加时' : '',
      m.leg === 2 && typeof m.agg_home === 'number' ? `总比分 ${m.agg_home}-${m.agg_away}` : '',
      m.penalties ? `点球 ${m.penalties.home}-${m.penalties.away}` : '',
    ].filter(Boolean).join(' · ');
    addInbox(
      save, sess.match_date, 'match',
      `赛果（${tag}）：${sess.home.club_name} ${sess.home.goals} - ${sess.away.goals} ${sess.away.club_name}${scoreSuffix ? `（${scoreSuffix}）` : ''}`,
      `射门 ${sess.home.shots}:${sess.away.shots} | 控球 ${st.home.possession}%:${st.away.possession}% | xG ${sess.home.xg.toFixed(2)}:${sess.away.xg.toFixed(2)}`
    );

    const myResForBoard = sess.player_side === 'home' ? hRes : -hRes;
    const myRepForBoard = sess.player_side === 'home' ? hRep : aRep;
    const oppRepForBoard = sess.player_side === 'home' ? aRep : hRep;
    evaluateBoardAfterMatch(save, m, myResForBoard, goalDiff, myRepForBoard, oppRepForBoard);

    if (save._last_trophy_won) {
      st.trophy_won = save._last_trophy_won;
      delete save._last_trophy_won;
    }
    if (!wasUnemployedBefore && save.meta.is_unemployed === '1' && save.board?.sacked) {
      const curClub = save.clubs[String(cid)];
      const stint = save.manager_career?.history?.[0];
      st.sacked_event = {
        club_name: curClub?.name || '俱乐部',
        club_logo: curClub?.logo_url || '',
        reason: save.board.sack_reason,
        date: save.board.sack_date || sess.match_date,
        wins: stint?.wins || 0,
        draws: stint?.draws || 0,
        losses: stint?.losses || 0,
        new_reputation: save.manager_career?.reputation || 65,
      };
    }

    // Run Monday weekly training & daily injury countdown if matchday fell on Monday so nothing is skipped when advancing to Tuesday!
    if (dayOfWeek(sess.match_date) === 1 && save.meta.is_unemployed !== '1') {
      applyWeeklyTraining(save, sess.match_date);
      if (isBeginnerSave(save)) aiAutoManageRoles(save, sess.match_date);
    }
    for (const p of save.players) {
      if (!p.retired && p.injured_days > 0 && !playedMyIds.has(p.player_id)) {
        p.injured_days = Math.max(0, p.injured_days - 1);
      }
    }

    save.meta.current_date = addDays(sess.match_date, 1);
    // Remaining competitions advance through the calendar, including recovery and payroll.
    advanceAllCups(save, season);
    save.meta.season_finished = save.fixtures.some((f: any) => f.season === season && !f.played) ? '0' : '1';

    save.updated_at = Date.now();
    await persistSave(save, true);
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
      ensureEuroCalendarsLoaded(),
    ]);

    if (save.meta.season_finished !== '1') throw new Error('请先完成本赛季比赛');
    finishSeasonFixtures(save, oldSeason);
    if (save.fixtures.some((f: any) => f.season === oldSeason && !f.played)) throw new Error('赛程尚未完成，不能结算');

    // Capture full pre-promotion/relegation final league record BEFORE league_code changes!
    const myClubPre = save.clubs[String(myCid)];
    const myOldLgPre = myClubPre?.league_code || 'GB1';
    const myPreTable = computeStandings(save, myOldLgPre, oldSeason);
    const myPreRow = myPreTable.find((r) => r.club_id === myCid) || null;

    // 1. Final Standings, Promotion & Relegation, and 3-Tier European Qualifiers (UCL + UEL + UECL!)
    const nextUcl: number[] = [];
    const nextUel: number[] = [];
    const nextUecl: number[] = [];
    const usedNextEuro = new Set<number>();
    const leagueRanks = new Map<number, [string, number, number]>();

    // Defending UCL & UEL champions get automatic UCL spot; defending UECL champion gets UEL spot!
    const countLgIn = (list: number[], lg: string) => list.filter((id) => save.clubs[String(id)]?.league_code === lg).length;
    const defUclW = (Object.values(save.clubs) as any[]).find((c) => c.euro_comp === 'UCL' && c.euro_stage === 'WINNER');
    const defUelW = (Object.values(save.clubs) as any[]).find((c) => c.euro_comp === 'UEL' && c.euro_stage === 'WINNER');
    const defUeclW = (Object.values(save.clubs) as any[]).find((c) => c.euro_comp === 'UECL' && c.euro_stage === 'WINNER');
    if (defUclW) { nextUcl.push(defUclW.club_id); usedNextEuro.add(defUclW.club_id); }
    if (defUelW && !usedNextEuro.has(defUelW.club_id)) { nextUcl.push(defUelW.club_id); usedNextEuro.add(defUelW.club_id); }
    if (defUeclW && !usedNextEuro.has(defUeclW.club_id)) { nextUel.push(defUeclW.club_id); usedNextEuro.add(defUeclW.club_id); }

    const standingsByLg: Record<string, any[]> = {};
    if (!Array.isArray(save.pyramid_history)) save.pyramid_history = [];

    const takeTop = <T,>(arr: T[], n: number): T[] => (n > 0 ? arr.slice(0, n) : []);
    const takeBot = <T,>(arr: T[], n: number): T[] => (n > 0 ? arr.slice(-n) : []);
    const clubNm = (id: number) => save.clubs[String(id)]?.name || `Club ${id}`;

    // Real-world Promotion/Relegation Playoff Resolver for any tier boundary
    const resolveBoundary = (
      upperLg: string,
      lowerLg: string,
      upperRows: any[],
      lowerEligible: any[],
      curUpperSize: number,
      targetUpperSize: number,
      baseSlots: number
    ): { rel: number[]; pro: number[]; playoffs: string[] } => {
      const playoffs: string[] = [];
      const delta = curUpperSize - targetUpperSize;
      // 1) If division size is reforming (e.g. FR1 20->18 in 2022/23, FR2 20->18 in 2023/24, IT2 22->19->20), use exact balanced direct swap!
      if (delta !== 0) {
        const sw = calcBalancedSwap(curUpperSize, targetUpperSize, baseSlots, Math.max(0, upperRows.length - 1), lowerEligible.length);
        return {
          rel: takeBot(upperRows, sw.down).map((r) => r.club_id),
          pro: takeTop(lowerEligible, sw.up).map((r) => r.club_id),
          playoffs: [`赛制调整：${sw.down} 降 ${sw.up} 升`],
        };
      }

      // 2) Cross-tier Relegation/Promotion Playoff: Bundesliga (L1<->L2, L2<->L3) & Ligue 1/2 (2016+, excl. contraction years)
      const isCrossTierPo =
        (upperLg === 'L1' && lowerLg === 'L2') ||
        (upperLg === 'L2' && lowerLg === 'L3') ||
        (upperLg === 'FR1' && lowerLg === 'FR2' && oldSeason >= 2016 && oldSeason !== 2022) ||
        (upperLg === 'FR2' && lowerLg === 'FR3' && oldSeason >= 2016 && oldSeason !== 2022 && oldSeason !== 2023);

      if (isCrossTierPo && upperRows.length >= 4 && lowerEligible.length >= 3) {
        const directRel = takeBot(upperRows, 2).map((r) => r.club_id);
        const directPro = takeTop(lowerEligible, 2).map((r) => r.club_id);
        const upperPoId = upperRows[upperRows.length - 3].club_id;
        let challengerId = lowerEligible[2].club_id;
        // Ligue 2 3rd-5th pre-playoff: 4v5 -> winner vs 3rd!
        if (lowerLg === 'FR2' && lowerEligible.length >= 5) {
          const pre1 = simKnockoutTie(save, lowerEligible[3].club_id, lowerEligible[4].club_id, false);
          const pre2 = simKnockoutTie(save, lowerEligible[2].club_id, pre1.winner, false);
          challengerId = pre2.winner;
          playoffs.push(`法乙附加赛：${pre2.scoreText}`);
        }
        const tie = simKnockoutTie(save, upperPoId, challengerId, true);
        if (tie.winner === challengerId) {
          playoffs.push(`升降级附加赛：${tie.scoreText}（${clubNm(challengerId)}升级，${clubNm(upperPoId)}降级）`);
          return { rel: [...directRel, upperPoId], pro: [...directPro, challengerId], playoffs };
        }
        playoffs.push(`升降级附加赛：${tie.scoreText}（${clubNm(upperPoId)}成功保级）`);
        return { rel: directRel, pro: directPro, playoffs };
      }

      // 3) Serie B (IT2 -> IT1): Top 2 direct + 3rd-8th Playoff (unless 3rd leads 4th by >= 15 pts!)
      if (upperLg === 'IT1' && lowerLg === 'IT2' && lowerEligible.length >= 8) {
        const rel = takeBot(upperRows, 3).map((r) => r.club_id);
        const directPro = takeTop(lowerEligible, 2).map((r) => r.club_id);
        if ((lowerEligible[2].pts || 0) - (lowerEligible[3].pts || 0) >= 15) {
          playoffs.push(`意乙第3名 ${clubNm(lowerEligible[2].club_id)} 领先第4名≥15分免赛直升`);
          return { rel, pro: [...directPro, lowerEligible[2].club_id], playoffs };
        }
        const q1 = simKnockoutTie(save, lowerEligible[4].club_id, lowerEligible[7].club_id, false); // 5v8
        const q2 = simKnockoutTie(save, lowerEligible[5].club_id, lowerEligible[6].club_id, false); // 6v7
        const sf1 = simKnockoutTie(save, lowerEligible[2].club_id, q2.winner, true);
        const sf2 = simKnockoutTie(save, lowerEligible[3].club_id, q1.winner, true);
        const fin = simKnockoutTie(save, sf1.winner, sf2.winner, true);
        playoffs.push(`意乙升级附加赛决赛：${fin.scoreText}（${clubNm(fin.winner)}升入意甲）`);
        return { rel, pro: [...directPro, fin.winner], playoffs };
      }

      // 4) Serie B Relegation Playout (IT2 <-> IT3): bottom 3 direct + 4th/5th-from-bottom playout (if gap <= 4 pts)
      if (upperLg === 'IT2' && lowerLg === 'IT3' && upperRows.length >= 6 && lowerEligible.length >= 7) {
        const bot3 = takeBot(upperRows, 3).map((r) => r.club_id);
        const fourthFromBot = upperRows[upperRows.length - 4];
        const fifthFromBot = upperRows[upperRows.length - 5];
        let fourthRelId = fourthFromBot.club_id;
        if ((fifthFromBot.pts || 0) - (fourthFromBot.pts || 0) <= 4) {
          const po = simKnockoutTie(save, fifthFromBot.club_id, fourthFromBot.club_id, true);
          fourthRelId = po.loser;
          playoffs.push(`意乙保级附加赛：${po.scoreText}（${clubNm(po.loser)}降入意丙）`);
        }
        const directPro = takeTop(lowerEligible, 3).map((r) => r.club_id);
        const sf1 = simKnockoutTie(save, lowerEligible[3].club_id, lowerEligible[6].club_id, false);
        const sf2 = simKnockoutTie(save, lowerEligible[4].club_id, lowerEligible[5].club_id, false);
        const fin = simKnockoutTie(save, sf1.winner, sf2.winner, false);
        playoffs.push(`意丙升级附加赛决赛：${fin.scoreText}（${clubNm(fin.winner)}升入意乙）`);
        return { rel: [...bot3, fourthRelId], pro: [...directPro, fin.winner], playoffs };
      }

      // 5) Classic 4-Team Promotion Playoff: Championship (GB2 3-6), League One (GB3 3-6), Segunda (ES2 3-6), League Two (GB4 4-7)
      const fourTeamPoDirect: Record<string, { direct: number; label: string }> = {
        GB2: { direct: 2, label: '英冠升级附加赛决赛' },
        GB3: { direct: 2, label: '英甲升级附加赛决赛' },
        GB4: { direct: 3, label: '英乙升级附加赛决赛' },
        ES2: { direct: 2, label: '西乙升级附加赛决赛' },
      };
      if (fourTeamPoDirect[lowerLg] && lowerEligible.length >= fourTeamPoDirect[lowerLg].direct + 4) {
        const d = fourTeamPoDirect[lowerLg].direct;
        const rel = takeBot(upperRows, d + 1).map((r) => r.club_id);
        const directPro = takeTop(lowerEligible, d).map((r) => r.club_id);
        const sf1 = simKnockoutTie(save, lowerEligible[d].club_id, lowerEligible[d + 3].club_id, true);
        const sf2 = simKnockoutTie(save, lowerEligible[d + 1].club_id, lowerEligible[d + 2].club_id, true);
        const fin = simKnockoutTie(save, sf1.winner, sf2.winner, false);
        playoffs.push(`${fourTeamPoDirect[lowerLg].label}：${fin.scoreText}（${clubNm(fin.winner)}升级）`);
        return { rel, pro: [...directPro, fin.winner], playoffs };
      }

      // 6) ES3 / ES4 2-winner promotion playoff (top 2 direct + 3v6 & 4v5 winners)
      if ((lowerLg === 'ES3' || lowerLg === 'ES4') && lowerEligible.length >= 6 && baseSlots === 4) {
        const rel = takeBot(upperRows, 4).map((r) => r.club_id);
        const directPro = takeTop(lowerEligible, 2).map((r) => r.club_id);
        const w1 = simKnockoutTie(save, lowerEligible[2].club_id, lowerEligible[5].club_id, true);
        const w2 = simKnockoutTie(save, lowerEligible[3].club_id, lowerEligible[4].club_id, true);
        playoffs.push(`升级附加赛胜者：${clubNm(w1.winner)}、${clubNm(w2.winner)}`);
        return { rel, pro: [...directPro, w1.winner, w2.winner], playoffs };
      }

      // Default direct balanced swap
      const sw = calcBalancedSwap(curUpperSize, targetUpperSize, baseSlots, Math.max(0, upperRows.length - 1), lowerEligible.length);
      return {
        rel: takeBot(upperRows, sw.down).map((r) => r.club_id),
        pro: takeTop(lowerEligible, sw.up).map((r) => r.club_id),
        playoffs,
      };
    };

    for (const lg of BIG5_CODES) {
      const cfg = PYRAMID_CONFIG[lg];
      const [t1, t2, t3, t4] = cfg.tiers;
      const st1 = computeStandings(save, t1, oldSeason);
      standingsByLg[lg] = st1;
      const st2 = computeStandings(save, t2, oldSeason);
      const hasT3Fix = (save.fixtures || []).some((f: any) => f.season === oldSeason && f.competition === t3);
      const st3 = hasT3Fix ? computeStandings(save, t3, oldSeason) : computeLowerTierStandings(save, t3, oldSeason, true);
      const st4 = computeLowerTierStandings(save, t4, oldSeason, true);
      const poolClubs = (Object.values(save.clubs) as any[])
        .filter((c) => c.league_code === cfg.poolCode)
        .sort((a, b) => (b.reputation || 50) - (a.reputation || 50) + (Math.random() - 0.5) * 6);

      if (st1.length) {
        const champ = save.clubs[String(st1[0].club_id)];
        if (champ) champ.titles_league = (champ.titles_league || 0) + 1;
        st1.forEach((r) => leagueRanks.set(r.club_id, [t1, r.rank, st1.length]));

        // Real UEFA Qualification Quotas for nextSeason (newSeason)!
        const eSlots = getEuroSlots(lg, newSeason);
        for (const r of st1) {
          if (countLgIn(nextUcl, lg) >= eSlots.ucl || countLgIn(nextUcl, lg) >= 5 || nextUcl.length >= (newSeason >= 2024 ? 25 : 22)) break;
          if (!usedNextEuro.has(r.club_id)) { nextUcl.push(r.club_id); usedNextEuro.add(r.club_id); }
        }
        for (const r of st1) {
          if (countLgIn(nextUel, lg) >= eSlots.uel || countLgIn(nextUel, lg) >= 3 || nextUel.length >= 12) break;
          if (!usedNextEuro.has(r.club_id)) { nextUel.push(r.club_id); usedNextEuro.add(r.club_id); }
        }
        if (eSlots.uecl > 0) {
          for (const r of st1) {
            if (countLgIn(nextUecl, lg) >= eSlots.uecl || nextUecl.length >= 8) break;
            if (!usedNextEuro.has(r.club_id)) { nextUecl.push(r.club_id); usedNextEuro.add(r.club_id); }
          }
        }

        st2.forEach((r) => leagueRanks.set(r.club_id, [t2, r.rank, st2.length]));
        st3.forEach((r) => leagueRanks.set(r.club_id, [t3, r.rank, st3.length]));
        st4.forEach((r) => leagueRanks.set(r.club_id, [t4, r.rank, st4.length]));

        // Full 4-Tier Cascading Pyramid with REAL Playoffs & Exact Target Size Conservation!
        const [tgt1, tgt2, tgt3, tgt4] = cfg.targetSizes(newSeason);
        const [slot12, slot23, slot34, slot45] = cfg.relSlots(oldSeason);

        const eligibleT2Up = st2.filter((r) => !RESERVE_B_TEAM_IDS.has(r.club_id));
        const eligibleT3Up = st3.filter((r) => !RESERVE_B_TEAM_IDS.has(r.club_id));
        const eligibleT4Up = st4.filter((r) => !RESERVE_B_TEAM_IDS.has(r.club_id));

        // 1) T1 <-> T2
        const res12 = resolveBoundary(t1, t2, st1, eligibleT2Up, st1.length, tgt1, slot12);
        const rel12 = res12.rel;
        const pro12 = res12.pro;

        // 2) T2 <-> T3
        const pro12Set = new Set(pro12);
        const st2Rem = st2.filter((r) => !pro12Set.has(r.club_id));
        const mid2 = st2.length + rel12.length - pro12.length;
        const res23 = resolveBoundary(t2, t3, st2Rem, eligibleT3Up, mid2, tgt2, slot23);
        const rel23 = res23.rel;
        const pro23 = res23.pro;

        // 3) T3 <-> T4
        const pro23Set = new Set(pro23);
        const st3Rem = st3.filter((r) => !pro23Set.has(r.club_id));
        const mid3 = st3.length + rel23.length - pro23.length;
        const res34 = resolveBoundary(t3, t4, st3Rem, eligibleT4Up, mid3, tgt3, slot34);
        const rel34 = res34.rel;
        const pro34 = res34.pro;

        // 4) T4 <-> T5 Pool
        const pro34Set = new Set(pro34);
        const st4Rem = st4.filter((r) => !pro34Set.has(r.club_id));
        const mid4 = st4.length + rel34.length - pro34.length;
        const sw45 = calcBalancedSwap(mid4, tgt4, Math.min(slot45, poolClubs.length), Math.max(0, st4Rem.length), poolClubs.length);
        const rel45 = takeBot(st4Rem, sw45.down).map((r) => r.club_id);
        const pro45 = takeTop(poolClubs, sw45.up).map((c) => c.club_id);

        // Apply all 4 cascading tier movements atomically
        rel12.forEach((id) => { save.clubs[String(id)].league_code = t2; });
        pro12.forEach((id) => { save.clubs[String(id)].league_code = t1; });
        rel23.forEach((id) => { save.clubs[String(id)].league_code = t3; });
        pro23.forEach((id) => {
          const cl = save.clubs[String(id)];
          if (cl) {
            cl.league_code = t2;
            cl.reputation = Math.max(cl.reputation || 62, 65);
            ensurePromotedClubSquad(save, id, newSeason);
          }
        });
        rel34.forEach((id) => { save.clubs[String(id)].league_code = t4; });
        pro34.forEach((id) => {
          const cl = save.clubs[String(id)];
          if (cl) {
            cl.league_code = t3;
            cl.reputation = Math.max(cl.reputation || 56, 59);
          }
        });
        rel45.forEach((id) => { save.clubs[String(id)].league_code = cfg.poolCode; });
        pro45.forEach((id) => {
          const cl = save.clubs[String(id)];
          if (cl) {
            cl.league_code = t4;
            cl.reputation = Math.max(cl.reputation || 51, 54);
          }
        });

        const toRef = (id: number) => ({ club_id: id, name: save.clubs[String(id)]?.name || `Club ${id}` });
        save.pyramid_history.push({
          season: oldSeason,
          country: cfg.country,
          top_league: t1,
          moves: [
            { upper: t1, lower: t2, promoted: pro12.map(toRef), relegated: rel12.map(toRef), playoffs: res12.playoffs },
            { upper: t2, lower: t3, promoted: pro23.map(toRef), relegated: rel23.map(toRef), playoffs: res23.playoffs },
            { upper: t3, lower: t4, promoted: pro34.map(toRef), relegated: rel34.map(toRef), playoffs: res34.playoffs },
            ...(pro45.length || rel45.length ? [{ upper: t4, lower: cfg.poolCode, promoted: pro45.map(toRef), relegated: rel45.map(toRef), playoffs: [] }] : []),
          ],
        });
        if (save.pyramid_history.length > 50) save.pyramid_history = save.pyramid_history.slice(-50);
      }
    }
    // Fill remaining European spots with real European non-Big-5 powerhouses (Porto, Benfica, Ajax, PSV, Celtic, Salzburg, etc.)
    const nextUclTarget = newSeason >= 2024 ? 36 : 32;
    nextUcl.push(...pickNonBig5EuroClubs(save.clubs, save.players, usedNextEuro, Math.max(0, nextUclTarget - nextUcl.length), 2));
    nextUel.push(...pickNonBig5EuroClubs(save.clubs, save.players, usedNextEuro, Math.max(0, (newSeason >= 2024 ? 36 : 16) - nextUel.length), 2));
    if (newSeason >= 2021) {
      nextUecl.push(...pickNonBig5EuroClubs(save.clubs, save.players, usedNextEuro, Math.max(0, (newSeason >= 2024 ? 36 : 16) - nextUecl.length), 2));
    }

    // 2. Dynamic Finances Recalculation (Universal across ALL clubs & ALL 3 European cups!)
    const histMap = new Map<number, any[]>();
    for (const r of meta.club_seasons) {
      if (r[1] === cappedSeason) histMap.set(r[0], r);
    }

    let playerFinReport: any = {};
    for (const c of Object.values(save.clubs) as any[]) {
      if (c.club_id === 0) continue;
      if (!BIG5_CODES.includes(c.league_code) && !Object.values(SECOND_TIER_MAP).includes(c.league_code)) {
        if (LOWER_TIER_CODES.has(c.league_code) || PYRAMID_POOL_CODES.has(c.league_code)) {
          const pyr = getPyramidForLeague(c.league_code);
          const eraM = Math.min(1.08, 0.36 + Math.max(0, newSeason - 2010) * 0.048);
          if (pyr?.tierIdx === 2) {
            c.transfer_budget = Math.max(Math.round(1_500_000 * eraM), Math.min(Math.round(8_000_000 * eraM), Math.round((c.transfer_budget || 3_500_000) * 0.72)));
            c.wage_budget_weekly = Math.max(35_000, Math.min(140_000, Math.round((c.wage_budget_weekly || 80_000) * 0.75)));
            c.reputation = Math.max(56, Math.min(68, c.reputation || 61));
          } else if (pyr?.tierIdx === 3) {
            c.transfer_budget = Math.max(Math.round(700_000 * eraM), Math.min(Math.round(3_000_000 * eraM), Math.round((c.transfer_budget || 1_500_000) * 0.72)));
            c.wage_budget_weekly = Math.max(20_000, Math.min(70_000, Math.round((c.wage_budget_weekly || 45_000) * 0.75)));
            c.reputation = Math.max(50, Math.min(61, c.reputation || 55));
          } else {
            c.reputation = Math.max(46, Math.min(55, c.reputation || 50));
          }
          c.season_transfer_spend = 0;
          c.season_transfer_income = 0;
          c.season_prize_money = 0;
          c.ucl_status = 'NONE';
          c.euro_comp = 'NONE';
          c.euro_stage = 'NONE';
          continue;
        }
        // Keep global world clubs (Saudi 2023+ boom, CSL 2014-19 golden era, MLS, Portugal, Netherlands) era-synced!
        applyGlobalClubProfile(c, c.league_code, newSeason);
        continue;
      }
      const [oldLg, oldRank, nTeams] = leagueRanks.get(c.club_id) || [c.league_code, 10, 20];
      const newLg = c.league_code;
      const eComp = c.euro_comp || (c.ucl_status && c.ucl_status !== 'NONE' ? 'UCL' : 'NONE');
      const eStage = c.euro_stage || c.ucl_status || 'NONE';
      const oldRep = c.reputation;
      const hInfo = histMap.get(c.club_id);
      const histBaseBud = hInfo ? hInfo[5] : c.hist_base_budget;
      const histRep = hInfo ? hInfo[9] : oldRep;

      let repDelta = 0;
      if (BIG5_CODES.includes(oldLg)) {
        if (oldRank === 1) repDelta += oldRep >= 90 ? 2 : 4;
        else if (oldRank <= 4) repDelta += oldRep >= 86 ? 1 : 2;
        else if (oldRank > nTeams - 3) repDelta -= 10;
        else if (oldRank > nTeams - 6) repDelta -= 2;
      } else if (BIG5_CODES.includes(newLg)) {
        repDelta += 7;
      }

      const eraM = Math.min(1.08, 0.42 + Math.max(0, newSeason - 2010) * 0.045);
      const em = EURO_META[eComp];
      const euroPrize = em ? Math.round((em.prizes[eStage] || 0) * eraM) : 0;
      if (em) {
        const rawRd = em.repDelta[eStage] || 0;
        repDelta += oldRep >= 90 ? Math.min(3, Math.ceil(rawRd * 0.35)) : Math.min(9, Math.ceil(rawRd * 0.7));
      }

      // Gentle mean-reversion toward historical reputation for AI clubs without extreme trophies
      const revPull = c.club_id === myCid ? 0 : Math.round((histRep - oldRep) * 0.25);
      const newRep = Math.max(48, Math.min(98, oldRep + repDelta + revPull));
      const tier1 = BIG5_CODES.includes(newLg);
      const justRelegated = BIG5_CODES.includes(oldLg) && !tier1;
      const prevRelYrs = Number(c.relegated_years || 0);
      const relYrs = tier1 ? 0 : justRelegated ? 1 : prevRelYrs + 1;
      c.relegated_years = relYrs;

      const lgPrize = BIG5_CODES.includes(oldLg) ? Math.round(Math.max(1, 21 - oldRank) * 2_200_000 * eraM) : Math.round(2_500_000 * eraM);

      let newTv = 0;
      let newComm = 0;
      if (tier1) {
        const baseTv: Record<string, number> = { GB1: 130e6, ES1: 90e6, IT1: 78e6, L1: 82e6, FR1: 56e6 };
        newTv = Math.round((baseTv[newLg] || 70e6) * eraM * (1.24 - 0.02 * Math.min(oldRank, 18)));
        const repSurge = 1 + Math.max(0, newRep - 78) * 0.055;
        newComm = Math.max(8_000_000, Math.round(newTv * 0.48 * repSurge));
        const spMult = em?.sponsorMult[eStage] || 1.0;
        newComm = Math.round(newComm * spMult);
      } else {
        // Real-world Tier-2 finances: parachute payments + global brand/commercial retention for fallen giants!
        const isEplDrop = newLg === 'GB2';
        const baseTier2Tv = isEplDrop ? 18_000_000 : 12_000_000;
        const parachuteBonus =
          relYrs === 1
            ? (isEplDrop ? 42_000_000 : 22_000_000)
            : relYrs === 2
            ? (isEplDrop ? 28_000_000 : 12_000_000)
            : relYrs === 3 && isEplDrop
            ? 14_000_000
            : 0;
        newTv = Math.round((baseTier2Tv + parachuteBonus) * eraM);
        // Global giants keep far stronger sponsorship & matchday revenue than small clubs even after relegation
        const commKeep =
          justRelegated
            ? (oldRep >= 86 ? 0.76 : oldRep >= 78 ? 0.64 : 0.50)
            : (newRep >= 80 ? 0.84 : 0.78);
        const brandCommFloor = oldRep >= 86 ? Math.round(28_000_000 * eraM) : oldRep >= 78 ? Math.round(12_000_000 * eraM) : Math.round(3_500_000 * eraM);
        newComm = Math.max(brandCommFloor, Math.round((c.commercial_revenue || 8_000_000) * commKeep));
      }

      // Anchor dynamically to histBaseBud without double-counting standard league prizes!
      let perfMult = 1.0;
      if (!tier1) {
        // Fallen giants retain significantly higher purchasing power than ordinary relegated clubs, decaying if stuck in Tier 2
        const baseDropMult = oldRep >= 86 ? 0.56 : oldRep >= 80 ? 0.48 : oldRep >= 74 ? 0.42 : 0.36;
        const multiYearDecay = relYrs <= 1 ? 1.0 : Math.pow(0.76, Math.min(3, relYrs - 1));
        perfMult = baseDropMult * multiYearDecay;
      } else {
        perfMult = Math.max(0.62, Math.min(2.2, 1 + (newRep - histRep) * 0.045));
        if (eComp === 'UCL' && eStage === 'WINNER') perfMult = Math.max(perfMult, 1.48);
        else if (eComp === 'UEL' && eStage === 'WINNER') perfMult = Math.max(perfMult, 1.25);
        else if (eComp === 'UECL' && eStage === 'WINNER') perfMult = Math.max(perfMult, 1.12);
      }

      const netTr = c.season_transfer_income - c.season_transfer_spend;
      const legacyEuroPrize = !c.euro_prize_settlement_v2 && ['WINNER', 'RUNNER_UP'].includes(eStage) ? (em?.prizes[eStage] || 0) : 0;
      const totalPrize = euroPrize + lgPrize + Math.round(Math.max(0, (c.season_prize_money || 0) - legacyEuroPrize) * eraM);
      const euroSurplus = eStage === 'WINNER' || eStage === 'RUNNER_UP' || eStage === 'SF' ? Math.round(euroPrize * 0.42) : 0;
      const newBal = Math.max(5_000_000, Math.round(c.balance + (newTv + newComm + totalPrize) * 0.3 + netTr * 0.25));
      const eraCap = Math.round(280_000_000 * eraM);
      let newBud = Math.round(histBaseBud * perfMult + euroSurplus + Math.max(0, netTr) * 0.55);
      if (!tier1) {
        // Commercial + cash reserve floor so a relegated giant is always clearly richer than a small relegated club
        const giantTier2Floor =
          relYrs === 1 && oldRep >= 86
            ? Math.round(48_000_000 * eraM)
            : relYrs === 1 && oldRep >= 80
            ? Math.round(26_000_000 * eraM)
            : 0;
        const tier2Cap = Math.round(
          (oldRep >= 86 ? 95_000_000 : oldRep >= 78 ? 55_000_000 : 28_000_000) * eraM * (relYrs <= 1 ? 1.0 : Math.pow(0.8, Math.min(3, relYrs - 1)))
        );
        newBud = Math.min(tier2Cap, Math.max(newBud, giantTier2Floor));
      }
      newBud = Math.max(Math.round(3_000_000 * eraM), Math.min(eraCap, newBud));

      c.reputation = newRep;
      c.transfer_budget = newBud;
      const wageGrowth =
        eComp === 'UCL' && eStage === 'WINNER'
          ? 1.28
          : eComp === 'UEL' && eStage === 'WINNER'
          ? 1.15
          : !tier1
          ? (justRelegated ? (oldRep >= 86 ? 0.80 : oldRep >= 78 ? 0.72 : 0.62) : 0.84)
          : BIG5_CODES.includes(newLg) && !BIG5_CODES.includes(oldLg)
          ? 1.32
          : 1.04;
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
        playerFinReport = {
          old_lg: oldLg, new_lg: newLg, old_rank: oldRank, n_teams: nTeams,
          e_comp: eComp, e_stage: eStage,
          new_budget: newBud, hist_base_budget: histBaseBud, ucl_result: euroSummary, new_rep: newRep, old_rep: oldRep, prize_money: totalPrize,
        };
        save.finance_history.push({
          season: newSeason, league_code: newLg, league_rank: oldRank, ucl_result: euroSummary,
          transfer_budget: newBud, hist_base_budget: histBaseBud, balance: newBal,
          tv_revenue: newTv, commercial_revenue: newComm, prize_money: totalPrize, reputation: newRep,
        });
      }
    }

    // Capture pre-reset Squad Awards & Trophies BEFORE player stats reset!
    const myPreSquad = save.players.filter((p: any) => p.club_id === myCid && !p.retired);
    const topScorerP = [...myPreSquad].sort((a, b) => (b.season_goals || 0) - (a.season_goals || 0) || (b.season_assists || 0) - (a.season_assists || 0))[0];
    const topAssisterP = [...myPreSquad].sort((a, b) => (b.season_assists || 0) - (a.season_assists || 0) || (b.season_goals || 0) - (a.season_goals || 0))[0];
    const mvpP = [...myPreSquad]
      .filter((p) => (p.season_rating_cnt || 0) >= 8)
      .sort((a, b) => (b.season_rating_sum / Math.max(1, b.season_rating_cnt)) - (a.season_rating_sum / Math.max(1, a.season_rating_cnt)))[0];
    const improvedP = [...myPreSquad]
      .filter((p) => (p.dynamic_delta || 0) >= 0.3)
      .sort((a, b) => (b.dynamic_delta || 0) - (a.dynamic_delta || 0))[0];
    const preAwards = {
      top_scorer: topScorerP && topScorerP.season_goals > 0
        ? { name: topScorerP.name, pos: topScorerP.pos, goals: topScorerP.season_goals, assists: topScorerP.season_assists, ovr: topScorerP.ovr }
        : null,
      top_assister: topAssisterP && topAssisterP.season_assists > 0
        ? { name: topAssisterP.name, pos: topAssisterP.pos, assists: topAssisterP.season_assists, goals: topAssisterP.season_goals, ovr: topAssisterP.ovr }
        : null,
      mvp: mvpP
        ? { name: mvpP.name, pos: mvpP.pos, avg_rating: Number((mvpP.season_rating_sum / mvpP.season_rating_cnt).toFixed(2)), apps: mvpP.season_apps, ovr: mvpP.ovr }
        : null,
      most_improved: improvedP
        ? { name: improvedP.name, pos: improvedP.pos, delta: Number((improvedP.dynamic_delta || 0).toFixed(1)), ovr: improvedP.ovr, age: oldSeason - improvedP.birth_year }
        : null,
    };
    const preTrophies = [...(save.season_trophies_won || [])];

    // 2.5 End-of-season automatic Loan Returns!
    const returnedToMe: string[] = [];
    const departedLoans: string[] = [];
    const loanedOutReturnedIds = new Set<number>();
    for (const p of save.players) {
      if (p.retired || !p.loan_parent_club_id || p.loan_parent_club_id <= 0) continue;
      if (p.loan_until_season <= oldSeason) {
        if (p.loan_parent_club_id === myCid && p.club_id !== myCid) {
          loanedOutReturnedIds.add(p.player_id);
          returnedToMe.push(`${p.name}（现能力 ${p.ovr}，${p.season_apps}场 ${p.season_goals}球）`);
        } else if (p.club_id === myCid && p.loan_parent_club_id !== myCid) {
          departedLoans.push(`${p.name}（返回 ${save.clubs[String(p.loan_parent_club_id)]?.name || '原俱乐部'}）`);
        }
        p.club_id = p.loan_parent_club_id;
        const retAge = newSeason - p.birth_year;
        if (p.loan_orig_is_youth && retAge < 20 && p.ovr < 70) {
          p.is_youth = 1;
        }
        p.loan_parent_club_id = 0;
        p.loan_wage_share = 1.0;
        p.loan_buy_option = 0;
        p.loan_until_season = 0;
        p.loan_orig_is_youth = 0;
        p.loan_fee_paid = 0;
        p.loan_recalled_window = '';
        p.loan_season_clubs = [];
      }
    }

    // 3. Evolve existing players (Alternate-Universe Destiny + Pro Development Quality + Historical Anchor!)
    const snapMap = new Map<number, any[]>();
    for (const s of newSnap) snapMap.set(s[0], s);

    const isUnemployedPre = save.meta.is_unemployed === '1';
    const isProModeRoll = !isBeginnerSave(save);
    const coachLv = Number(save.training_plan?.coach_level ?? 3);
    const teamFocusRoll = String(save.training_plan?.team_focus || 'balanced');
    const destinySeed = Number(save.destiny_seed || 12345);
    const expiredFreeDepartures: string[] = [];
    const expiringNextYear: string[] = [];
    const breakoutNotes: string[] = [];
    const stalledNotes: string[] = [];

    const existingPids = new Set<number>();
    for (const p of save.players) {
      existingPids.add(p.player_id);
      if (p.retired) continue;
      initPlayerDestiny(p, oldSeason, destinySeed);
      const age = newSeason - p.birth_year;
      if (age >= 38 || (age >= 35 && Math.random() < (age - 34) * 0.28)) {
        p.retired = 1;
        continue;
      }

      // Lived-experience career trajectory impact for user's players (playing time, training, form, morale, injuries & anti-hoarding!)
      const wasMyPlayer = p.club_id === myCid;
      const wasLoanedOut = loanedOutReturnedIds.has(p.player_id);
      const avgR = p.season_rating_cnt > 0 ? p.season_rating_sum / p.season_rating_cnt : 6.5;
      const prevBase = p.base_ovr;
      let proDevMult = 1.0;

      if (wasMyPlayer) {
        if (wasLoanedOut) {
          // Productive loan spell counts as real match development (rewards loaning out wonderkids instead of bench hoarding!)
          proDevMult = p.season_apps >= 20 ? 1.04 : p.season_apps >= 10 ? 0.88 : 0.72;
          if (age <= 23 && p.season_apps >= 22 && avgR >= 7.0) {
            p.exp_ceiling_delta = Math.min(10, (p.exp_ceiling_delta || 0) + 1.2);
          }
        } else {
          // Compute true Pro Mode coaching & playing-time development multiplier for U24 players
          if (isProModeRoll && age <= 24) {
            const apps = p.season_apps || 0;
            const starts = p.season_starts || 0;
            let ptMult = 1.0;
            if (p.is_youth) {
              // Academy U19 gets steady youth-team matches, scaled by coach quality & youth focus
              ptMult = 0.68;
            } else if (apps < 6) {
              ptMult = 0.0; // Hoarded on bench: zero breakout!
            } else if (apps < 14) {
              ptMult = 0.35; // Sparse sub appearances: loses most of historical leap
            } else if (apps < 22 || starts < 12) {
              ptMult = 0.68; // Rotation player: moderate growth
            } else {
              ptMult = 1.0; // Regular starter: full growth potential unlocked
            }
            const coachMod = (coachLv - 3) * 0.07; // Lv5 +0.14, Lv1 -0.14
            const focusMod = (teamFocusRoll === 'youth' ? 0.1 : 0) + (p.individual_focus ? 0.06 : 0);
            const formMod = apps >= 14 ? (avgR >= 7.25 ? 0.2 : avgR < 6.45 ? -0.22 : 0) : 0;
            const moraleMod = (p.morale ?? 75) < 52 ? -0.16 : (p.morale ?? 75) >= 84 ? 0.06 : 0;
            const injMod = (p.season_injury_days || 0) >= 42 ? -0.24 : 0;
            proDevMult = Math.max(0, Math.min(1.28, ptMult + coachMod + focusMod + formMod + moraleMod + injMod));
          }

          if (age <= 24 && p.season_apps >= 22 && (avgR >= 7.25 || (p.season_goals || 0) >= 14)) {
            const boost = avgR >= 7.5 || (p.season_goals || 0) >= 18 ? 2.8 : 1.7;
            p.exp_ceiling_delta = Math.min(10, (p.exp_ceiling_delta || 0) + boost);
            if (boost >= 2.0 || (p.exp_ceiling_delta || 0) >= 3.0) {
              breakoutNotes.push(`${p.name}（${p.season_apps}场，均分 ${avgR.toFixed(2)}，实战与培养驱动上限突破）`);
            }
          } else if (age <= 24 && p.season_apps >= 16 && avgR >= 6.85) {
            p.exp_ceiling_delta = Math.min(10, (p.exp_ceiling_delta || 0) + 0.8);
          } else if (age <= 23 && !p.is_youth && p.season_apps < 10) {
            // Hoarding wonderkids on the bench permanently erodes their ceiling!
            const drop = p.season_apps < 4 ? 3.2 : p.season_apps < 7 ? 2.0 : 1.1;
            p.exp_ceiling_delta = Math.max(-12, (p.exp_ceiling_delta || 0) - drop);
            stalledNotes.push(`${p.name}（仅出场 ${p.season_apps} 次，囤积缺乏实战导致成长停滞）`);
          }
          if (age <= 24 && !p.is_youth && p.season_apps >= 12 && avgR < 6.45) {
            p.exp_ceiling_delta = Math.max(-12, (p.exp_ceiling_delta || 0) - 1.3);
          }
          if ((p.season_injury_days || 0) >= 42) {
            p.exp_ceiling_delta = Math.max(-12, (p.exp_ceiling_delta || 0) - 1.8);
            stalledNotes.push(`${p.name}（赛季累计伤缺 ${p.season_injury_days} 天，身体机能受损）`);
          }
        }
      }

      const hs = snapMap.get(p.player_id);
      let newBase = p.base_ovr;
      let histOvrAnchor = p.base_ovr;
      let histMv = p.market_value;
      const divProgress = age <= 17 ? 0.22 : age <= 20 ? 0.48 : age <= 23 ? 0.76 : 1.0;
      const totalDiv = Number(p.destiny_offset || 0) + Number(p.exp_ceiling_delta || 0);

      if (hs && newSeason <= 2025) {
        histOvrAnchor = hs[3];
        let appliedDiv = Math.round(totalDiv * divProgress);
        let targetBase: number;
        // Smooth diminishing returns above 86 OVR so breakout stars peak realistically around 87-91 rather than flooding 95+!
        if (appliedDiv > 0 && hs[3] + appliedDiv > 86) {
          const extraOver = Math.max(0, hs[3] + appliedDiv - Math.max(86, hs[3]));
          const maxCap = hs[3] >= 90 ? 95 : 91;
          targetBase = Math.min(maxCap, Math.max(86, hs[3]) + Math.round(extraOver * 0.42));
        } else {
          targetBase = Math.max(48, Math.min(95, hs[3] + appliedDiv));
        }

        if (wasMyPlayer && isProModeRoll && age <= 24) {
          // Pro Mode: young players must EARN upward leaps through actual playing time, training & form (or productive loans)!
          if (targetBase > prevBase) {
            const earnedStep = Math.round((targetBase - prevBase) * proDevMult);
            newBase = Math.max(48, Math.min(95, prevBase + earnedStep));
            if (!wasLoanedOut && !p.is_youth && (p.season_apps || 0) < 4) {
              newBase = Math.max(48, prevBase - 1);
            }
          } else {
            newBase = targetBase;
          }
        } else {
          newBase = targetBase;
          // Anti-hoarding guard even in Beginner Mode
          if (wasMyPlayer && !wasLoanedOut && age <= 23 && !p.is_youth && p.season_apps < 8) {
            const maxGain = p.season_apps < 3 ? -1 : 1;
            newBase = Math.min(newBase, Math.max(48, prevBase + maxGain));
          }
        }
        const attrShift = Math.round((newBase - hs[3]) * 0.85);
        p.pac = Math.min(99, Math.max(25, hs[4] + attrShift + Math.round(p.d_pac || 0)));
        p.sho = Math.min(99, Math.max(25, hs[5] + attrShift + Math.round(p.d_sho || 0)));
        p.pas = Math.min(99, Math.max(25, hs[6] + attrShift + Math.round(p.d_pas || 0)));
        p.dri = Math.min(99, Math.max(25, hs[7] + attrShift + Math.round(p.d_dri || 0)));
        p.def = Math.min(99, Math.max(25, hs[8] + attrShift + Math.round(p.d_def || 0)));
        p.phy = Math.min(99, Math.max(25, hs[9] + attrShift + Math.round(p.d_phy || 0)));
        histMv = Math.max(50_000, (hs[10] || 100) * 1000);
      } else {
        const effCeil = effectivePotential(p);
        let step = 0;
        if (age <= 24 && p.base_ovr < effCeil) {
          step = wasMyPlayer && !p.is_youth && p.season_apps < 6 ? 0 : Math.min(3, Math.max(1, Math.round((effCeil - p.base_ovr) * 0.35)));
        } else if (age >= 32) {
          step = -2;
        }
        newBase = Math.max(48, Math.min(95, p.base_ovr + step));
      }

      if (wasMyPlayer) {
        const maxD = age <= 23 ? 5.0 : age <= 27 ? 3.5 : 2.0;
        p.dynamic_delta = p.dynamic_delta * 0.78;
        if (p.season_apps >= 20 && avgR >= 7.2) p.dynamic_delta = Math.min(maxD, p.dynamic_delta + 0.6);
        else if (age <= 22 && !p.is_youth && p.season_apps < 6) p.dynamic_delta = Math.max(-5, p.dynamic_delta - 1.2);
      }
      p.base_ovr = newBase;
      p.ovr = Math.max(45, Math.min(96, Math.round(newBase + p.dynamic_delta)));
      const mvMult = Math.max(0.42, Math.min(2.4, Math.pow(1.11, p.ovr - histOvrAnchor)));
      p.market_value = Math.max(50_000, Math.min(220_000_000, Math.round(histMv * mvMult)));
      if (p.is_youth && age >= 20) {
        if (p.ovr >= 66 || effectivePotential(p) >= 77) {
          p.is_youth = 0;
        } else {
          // Real-world U19 academy release list: low-potential 20yo graduates become free agents instead of bloating 1st team
          p.is_youth = 0;
          p.club_id = 0;
          p.transfer_listed = 0;
        }
      }
      // Contract expiry handling (unified for BOTH Beginner Mode & Pro Mode!):
      // User's non-youth, non-loaned players expire on Bosman free transfer if contract_until <= newSeason,
      // and players entering their final year (contract_until === newSeason + 1) trigger a summer renewal warning.
      // AI clubs & academy youth auto-extend to keep AI rosters healthy.
      if (!isUnemployedPre && p.club_id === myCid && !p.is_youth && (!p.loan_parent_club_id || p.loan_parent_club_id === 0)) {
        if (Number(p.contract_until || 0) <= newSeason) {
          expiredFreeDepartures.push(`${p.name}（${p.pos}，能力 ${p.ovr}）`);
          p.club_id = 0;
          p.transfer_listed = 0;
          p.contract_until = newSeason + 1;
        } else if (Number(p.contract_until) === newSeason + 1) {
          expiringNextYear.push(`${p.name}（${p.pos}，能力 ${p.ovr}）`);
        }
      } else {
        p.contract_until = Math.max(newSeason + 1, p.contract_until);
      }
      p.fitness = 96;
      p.injured_days = 0;
      p.season_injury_days = 0;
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
        const newY: any = {
          player_id: cm[0], name: cleanPlayerDisplayName(cm[0], cm[1]), en_name: cm[10] || '', birth_year: cm[2], pos: posStr, height: cm[4],
          nationality: core.nats[cm[5]] || 'Other', injury_proneness: cm[6], youth_entry_season: cm[7], potential: cm[9],
          club_id: cid, is_youth: 1, base_ovr: s[3], dynamic_delta: 0, ovr: s[3],
          pac: s[4], sho: s[5], pas: s[6], dri: s[7], def: s[8], phy: s[9],
          d_pac: 0, d_sho: 0, d_pas: 0, d_dri: 0, d_def: 0, d_phy: 0,
          market_value: mv, wage: Math.max(1000, Math.round(calcWage(mv, s[3]) / 3)), contract_until: newSeason + 4,
          fitness: 96, morale: 78, injured_days: 0, season_injury_days: 0, exp_ceiling_delta: 0, transfer_listed: 0,
          loan_parent_club_id: 0, loan_wage_share: 1.0, loan_buy_option: 0, loan_until_season: 0,
          individual_focus: '',
          secondary_positions: [],
          position_train: '',
          position_train_progress: 0,
          season_apps: 0, season_starts: 0, season_goals: 0, season_assists: 0, season_rating_sum: 0, season_rating_cnt: 0, retired: 0,
        };
        newY.secondary_positions = parseFifaSecondaryPositions(cm, newY);
        initPlayerDestiny(newY, newSeason, destinySeed);
        save.players.push(newY);
        newYouthCnt++;
        if (cm[9] >= 86) {
          notableWk.push({ potential: cm[9], name: cm[1], pos: posStr, club: save.clubs[String(cid)]?.name || '自由青训' });
        }
      }
    } else {
      // Procedural realistic academy youth intake for 2026+ future seasons so saves stay rich forever!
      const FIRST_NAMES = ['卢卡', '马特奥', '雨果', '莱奥', '诺亚', '恩佐', '加布里埃尔', '迪奥戈', '蒂亚戈', '伊桑', '朱利安', '马克斯', '尼科', '保罗', '阿德里安', '塞缪尔', '阿莱克斯', '托马斯'];
      const LAST_NAMES = ['席尔瓦', '马丁内斯', '莫雷诺', '费尔南德斯', '杜兰特', '贝克尔', '施密特', '罗西', '比安奇', '科斯塔', '桑托斯', '沃克', '戴维斯', '莫雷尔', '勒布朗', '加西亚', '洛佩斯', '卡瓦略'];
      const POS_POOL = ['GK', 'CB', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST'];
      let maxPid = save.players.reduce((mx: number, p: any) => Math.max(mx, Number(p.player_id || 0)), 9_000_000);
      const activeClubs = (Object.values(save.clubs) as any[]).filter(
        (c) => BIG5_CODES.includes(c.league_code) || Object.values(SECOND_TIER_MAP).includes(c.league_code)
      );
      for (const cl of activeClubs) {
        const cnt = cl.club_id === myCid ? 4 : BIG5_CODES.includes(cl.league_code) ? 2 : 1;
        for (let k = 0; k < cnt; k++) {
          maxPid += 1;
          const posStr = POS_POOL[(maxPid + k) % POS_POOL.length];
          const ageY = 16 + (maxPid % 3);
          const repBonus = Math.max(0, Math.round(((cl.reputation || 72) - 70) * 0.28));
          const isGem = Math.random() < (cl.reputation >= 84 ? 0.14 : 0.06);
          const ovr = Math.min(72, 56 + repBonus + Math.floor(Math.random() * 8) + (isGem ? 4 : 0));
          const pot = Math.min(94, isGem ? 85 + Math.floor(Math.random() * 9) : Math.max(ovr + 8, 72 + repBonus + Math.floor(Math.random() * 11)));
          const fn = FIRST_NAMES[(maxPid * 7 + k) % FIRST_NAMES.length];
          const ln = LAST_NAMES[(maxPid * 13 + cl.club_id) % LAST_NAMES.length];
          const pName = `${fn}·${ln}`;
          const mv = Math.max(150_000, Math.round((isGem ? 3_500_000 : 450_000) * (1 + repBonus * 0.12)));
          const newProcY: any = {
            player_id: maxPid,
            name: pName,
            en_name: '',
            birth_year: newSeason - ageY,
            pos: posStr,
            height: posStr === 'GK' || posStr === 'CB' ? 186 : 178,
            nationality: cl.country || '英格兰',
            injury_proneness: 5 + (maxPid % 4),
            youth_entry_season: newSeason,
            potential: pot,
            club_id: cl.club_id,
            is_youth: 1,
            base_ovr: ovr,
            dynamic_delta: 0,
            ovr,
            pac: Math.min(92, ovr + 4),
            sho: Math.min(90, ovr + (['ST', 'LW', 'RW', 'AM'].includes(posStr) ? 3 : -6)),
            pas: Math.min(90, ovr + (['CM', 'AM', 'DM'].includes(posStr) ? 3 : -2)),
            dri: Math.min(92, ovr + (['LW', 'RW', 'AM', 'ST'].includes(posStr) ? 4 : -3)),
            def: Math.min(90, ovr + (['CB', 'LB', 'RB', 'DM'].includes(posStr) ? 4 : -10)),
            phy: Math.min(88, ovr - 1),
            d_pac: 0, d_sho: 0, d_pas: 0, d_dri: 0, d_def: 0, d_phy: 0,
            market_value: mv,
            wage: Math.max(1200, Math.round(calcWage(mv, ovr) / 3)),
            contract_until: newSeason + 4,
            fitness: 96,
            morale: 80,
            morale_reason: '刚升入俱乐部青训梯队，朝气蓬勃',
            squad_role: 'prospect',
            injured_days: 0,
            season_injury_days: 0,
            exp_ceiling_delta: 0,
            transfer_listed: 0,
            loan_parent_club_id: 0, loan_wage_share: 1.0, loan_buy_option: 0, loan_until_season: 0,
            individual_focus: '',
            secondary_positions: [],
            position_train: '',
            position_train_progress: 0,
            season_apps: 0, season_starts: 0, season_goals: 0, season_assists: 0, season_rating_sum: 0, season_rating_cnt: 0, retired: 0,
          };
          newProcY.secondary_positions = computeSecondaryPositions(newProcY);
          initPlayerDestiny(newProcY, newSeason, destinySeed);
          save.players.push(newProcY);
          newYouthCnt++;
          if (pot >= 86) {
            notableWk.push({ potential: pot, name: pName, pos: posStr, club: cl.name });
          }
        }
      }
    }
    notableWk.sort((a, b) => b.potential - a.potential);

    // 4.4 Inject any curated legends reaching youth_entry_season in newSeason (e.g. Theo Hernández in 2014)
    ensureCuratedLegendsIfNeeded(save);
    // 4.45 Supplement local U19 academy intake for clubs with sparse/missing historical Transfermarkt U19 entries
    save.meta.current_season = String(newSeason);
    newYouthCnt += ensureClubYouthAcademies(save, true);
    save.meta.current_season = String(oldSeason);

    // 4.5 Emergency Minimum First-Team Squad Floor (16 players): prevent soft-lock if user forgot to renew many contracts
    const emergencyPromoted: string[] = [];
    if (!isUnemployedPre) {
      const myClubRef = save.clubs[String(myCid)];
      const myFirstNow = save.players.filter((p: any) => p.club_id === myCid && !p.retired && !p.is_youth);
      if (myFirstNow.length < 16) {
        const need = 16 - myFirstNow.length;
        const myYouthNow = save.players
          .filter((p: any) => p.club_id === myCid && !p.retired && p.is_youth)
          .sort((a: any, b: any) => b.ovr - a.ovr || b.potential - a.potential);
        const promoted = myYouthNow.slice(0, need);
        for (const yp of promoted) {
          yp.is_youth = 0;
          yp.squad_role = 'prospect';
          yp.contract_until = Math.max(yp.contract_until || 0, newSeason + 3);
          yp.morale = Math.max(yp.morale ?? 75, 80);
          emergencyPromoted.push(`${yp.name}（${yp.pos}，${yp.ovr}）`);
        }
        // If academy itself had fewer players than needed, call up reserve/U19 emergency graduates so squad never drops below 16
        let stillNeed = need - promoted.length;
        if (stillNeed > 0) {
          let maxPid = save.players.reduce((mx: number, p: any) => Math.max(mx, Number(p.player_id || 0)), 9_100_000);
          const curGkCnt = [...myFirstNow, ...promoted].filter((p: any) => p.pos === 'GK').length;
          const fnPool = ['奥利弗', '卢卡', '马特奥', '诺亚', '利亚姆', '雨果', '伊桑', '马克斯', '托马斯', '山姆'];
          const lnPool = ['沃克', '戴维斯', '泰勒', '威尔逊', '布朗', '克拉克', '席尔瓦', '莫雷诺', '费尔南德斯', '贝克尔'];
          const fillPos = ['CB', 'CM', 'ST', 'LB', 'RB', 'DM', 'LW', 'RW', 'AM'];
          const baseOvr = Math.max(58, Math.min(70, Math.round((myClubRef?.reputation || 70) - 10)));
          for (let k = 0; k < stillNeed; k++) {
            maxPid += 1;
            const posStr = k === 0 && curGkCnt < 2 ? 'GK' : fillPos[(maxPid + k) % fillPos.length];
            const ovr = Math.max(56, Math.min(71, baseOvr + ((k % 3) - 1)));
            const pot = Math.min(82, ovr + 8 + (maxPid % 6));
            const pName = `${fnPool[(maxPid + k) % fnPool.length]}·${lnPool[(maxPid * 3 + k) % lnPool.length]}`;
            const mv = Math.max(150_000, ovr * 8_000);
            const grad: any = {
              player_id: maxPid,
              name: pName,
              en_name: '',
              birth_year: newSeason - (18 + (k % 2)),
              pos: posStr,
              height: posStr === 'GK' || posStr === 'CB' ? 186 : 178,
              nationality: myClubRef?.country || '英格兰',
              injury_proneness: 6,
              youth_entry_season: newSeason,
              potential: pot,
              club_id: myCid,
              is_youth: 0,
              base_ovr: ovr,
              dynamic_delta: 0,
              ovr,
              pac: ovr + 2, sho: ovr - 2, pas: ovr, dri: ovr, def: ovr - 2, phy: ovr,
              d_pac: 0, d_sho: 0, d_pas: 0, d_dri: 0, d_def: 0, d_phy: 0,
              market_value: mv,
              wage: 2500,
              contract_until: newSeason + 3,
              fitness: 96,
              morale: 80,
              morale_reason: '从预备队紧急提拔充实一线队阵容',
              squad_role: 'prospect',
              injured_days: 0,
              season_injury_days: 0,
              exp_ceiling_delta: 0,
              transfer_listed: 0,
              loan_parent_club_id: 0, loan_wage_share: 1.0, loan_buy_option: 0, loan_until_season: 0,
              individual_focus: '',
              secondary_positions: [],
              position_train: '',
              position_train_progress: 0,
              season_apps: 0, season_starts: 0, season_goals: 0, season_assists: 0, season_rating_sum: 0, season_rating_cnt: 0, retired: 0,
            };
            grad.secondary_positions = computeSecondaryPositions(grad);
            initPlayerDestiny(grad, newSeason, destinySeed);
            save.players.push(grad);
            emergencyPromoted.push(`${grad.name}（${grad.pos}，${grad.ovr}）`);
          }
        }
      }
    }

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
      for (const scid of sc) {
        if (scid !== myCid) ensurePromotedClubSquad(save, scid, newSeason);
      }
      if (sc.length >= 12) save.fixtures.push(...generateBerger(sc, newSeason, sec, nextMid));
    }
    // If user's club relegated into Tier 3, also generate full live Berger fixtures for their Tier-3 division
    const myNextLgEarly = save.clubs[String(myCid)]?.league_code || '';
    if (LOWER_TIER_CODES.has(myNextLgEarly)) {
      const t3Clubs = (Object.values(save.clubs) as any[]).filter((c) => c.league_code === myNextLgEarly).map((c) => c.club_id);
      if (t3Clubs.length >= 12) save.fixtures.push(...generateBerger(t3Clubs, newSeason, myNextLgEarly, nextMid));
    }

    // Generate next-season UCL (2024/25+: 36-team League Phase; <=2023/24: 32-team 8 groups), 16-team UEL, and era-gated UECL (2021+ ONLY!)
    const uclFinal = Array.from(new Set(nextUcl)).slice(0, newSeason >= 2024 ? 36 : 32);
    const uelFinal = Array.from(new Set(nextUel)).slice(0, newSeason >= 2024 ? 36 : 16);
    const ueclFinal = newSeason >= 2021 ? Array.from(new Set(nextUecl)).slice(0, newSeason >= 2024 ? 36 : 16) : [];
    uclFinal.forEach((id) => { if (save.clubs[String(id)]) { save.clubs[String(id)].ucl_status = 'GROUP'; save.clubs[String(id)].euro_comp = 'UCL'; save.clubs[String(id)].euro_stage = 'GROUP'; } });
    uelFinal.forEach((id) => { if (save.clubs[String(id)]) { save.clubs[String(id)].euro_comp = 'UEL'; save.clubs[String(id)].euro_stage = 'GROUP'; } });
    ueclFinal.forEach((id) => { if (save.clubs[String(id)]) { save.clubs[String(id)].euro_comp = 'UECL'; save.clubs[String(id)].euro_stage = 'GROUP'; } });
    if (newSeason >= 2024 && uclFinal.length >= 36) {
      save.fixtures.push(...generateUclLeaguePhase(uclFinal, newSeason, nextMid, save.clubs));
    } else {
      save.fixtures.push(...generateEuroGroups(uclFinal, newSeason, 'UCL', nextMid, save.clubs, uclFinal.length >= 32 ? 8 : 4));
    }
    save.fixtures.push(...(newSeason >= 2024 && uelFinal.length >= 36 ? generateUclLeaguePhase(uelFinal, newSeason, nextMid, save.clubs, 'UEL') : generateEuroGroups(uelFinal, newSeason, 'UEL', nextMid, save.clubs, 4)));
    if (newSeason >= 2021 && ueclFinal.length >= 16) {
      save.fixtures.push(...(newSeason >= 2024 && ueclFinal.length >= 36 ? generateUclLeaguePhase(ueclFinal, newSeason, nextMid, save.clubs, 'UECL') : generateEuroGroups(ueclFinal, newSeason, 'UECL', nextMid, save.clubs, 4)));
    }

    const myNewLg = save.clubs[String(myCid)].league_code;
    save.fixtures.push(...generateAllDomesticCupsForSeason(save.clubs, newSeason, nextMid, myCid));
    for (const lg of [...BIG5_CODES, ...Object.values(SECOND_TIER_MAP), ...(LOWER_TIER_CODES.has(myNextLgEarly) ? [myNextLgEarly] : [])]) {
      spreadSyntheticLeagueRounds(save.fixtures, save.clubs, newSeason, lg);
    }
    splitUclTueWed(save.fixtures, newSeason);
    enforceSeasonScheduleIntegrity(save.fixtures, save.clubs, newSeason);
    save.schedule_datetime_v1 = true;

    save.meta.current_season = String(newSeason);
    save.meta.current_date = `${newSeason}-07-01`;
    save.meta.season_finished = '0';
    save.ai_sacked_this_season = [];
    save.updated_at = Date.now();

    // End-of-season Board Review & Sacking Check (Pro Mode only!)
    const isBeginner = isBeginnerSave(save);
    ensureBoardAndCareer(save);
    let boardReview: any = null;
    if (!isBeginner) {
      if (save.meta.is_unemployed !== '1') {
        boardReview = evaluateEndOfSeasonBoard(
          save,
          oldSeason,
          playerFinReport.old_lg || save.clubs[String(myCid)]?.league_code || 'GB1',
          playerFinReport.old_rank || 10,
          playerFinReport.n_teams || 20,
          playerFinReport.new_lg || save.clubs[String(myCid)]?.league_code || 'GB1',
          playerFinReport.e_comp || 'NONE',
          playerFinReport.e_stage || 'NONE'
        );
      } else {
        save.job_offers = generateJobOffers(save);
      }
    }

    if (isBeginner) {
      addInbox(
        save, save.meta.current_date, 'board',
        `${newSeason}/${String(newSeason + 1).slice(-2)} 赛季财政结算通报`,
        `上赛季联赛第 ${playerFinReport.old_rank} 名 | 欧战：${playerFinReport.ucl_result}\n本赛季动态转会预算：${fmtEurLocal(playerFinReport.new_budget)}（历史同年基准 ${fmtEurLocal(playerFinReport.hist_base_budget)}）！`
      );
    } else if (save.meta.is_unemployed !== '1') {
      maybeGeneratePoachingOffer(save, save.meta.current_date, true);
      addInbox(
        save, save.meta.current_date, 'board',
        `${newSeason}/${String(newSeason + 1).slice(-2)} 赛季董事会总结与财政通报（评级 ${boardReview?.grade || 'B'}）`,
        `${boardReview?.summary || ''}\n新赛季目标：${save.board?.objective?.label || ''} | 上赛季联赛第 ${playerFinReport.old_rank} 名 | 欧战：${playerFinReport.ucl_result}\n本赛季动态转会预算：${fmtEurLocal(playerFinReport.new_budget)}（历史同年基准 ${fmtEurLocal(playerFinReport.hist_base_budget)}）！`
      );
    }
    if (returnedToMe.length || departedLoans.length) {
      addInbox(
        save, save.meta.current_date, 'transfer',
        `${oldSeason}/${String(newSeason).slice(-2)} 赛季租借到期汇总`,
        (returnedToMe.length ? `外租锻炼归队：${returnedToMe.join('、')}\n` : '') +
        (departedLoans.length ? `租入期满离队：${departedLoans.join('、')}` : '')
      );
    }
    if (expiredFreeDepartures.length) {
      addInbox(
        save, save.meta.current_date, 'transfer',
        `合同到期自由离队（${expiredFreeDepartures.length} 人）`,
        `以下球员合同已于 ${newSeason} 年夏窗到期且未完成续约，已按博斯曼法案自由身离队：${expiredFreeDepartures.join('、')}。`
      );
    }
    if (expiringNextYear.length) {
      addInbox(
        save, save.meta.current_date, 'transfer',
        `合同年续约提醒（${expiringNextYear.length} 人明年到期）`,
        `以下一线队球员的合同将于 ${newSeason + 1} 年夏窗到期，请及时前往「战术与阵容」页面完成续约或提前出售套现：${expiringNextYear.slice(0, 10).join('、')}${expiringNextYear.length > 10 ? ` 等 ${expiringNextYear.length} 人` : ''}。`
      );
    }
    if (emergencyPromoted.length) {
      addInbox(
        save, save.meta.current_date, 'youth',
        `一线队人数补齐：紧急提拔 ${emergencyPromoted.length} 名青训`,
        `因一线队人员紧缺，俱乐部已从青训营临时提拔以下球员补充阵容：${emergencyPromoted.join('、')}。建议及时在转会市场引援或续约主力！`
      );
    }
    if (breakoutNotes.length || stalledNotes.length) {
      const lines: string[] = [];
      if (breakoutNotes.length) lines.push(`潜力爆发突破：${breakoutNotes.slice(0, 6).join('、')}`);
      if (stalledNotes.length) lines.push(`成长受阻预警：${stalledNotes.slice(0, 6).join('、')}`);
      addInbox(
        save, save.meta.current_date, 'youth',
        `年度球员成长与轨迹报告`,
        `结合上赛季实际出场、比赛表现与伤病经历，队内年轻球员发展轨迹已发生动态变化：\n${lines.join('\n')}`
      );
    }
    if (newYouthCnt > 0) {
      addInbox(
        save, save.meta.current_date, 'youth',
        `${newSeason} 届全球历史青训营开启（新增 ${newYouthCnt} 名新星）`,
        `本届最受瞩目超级新星：${notableWk.slice(0, 6).map((w) => `${w.name}(${w.pos},${w.club})`).join('、')}！`
      );
    }

    const oldLgSummary = playerFinReport.old_lg || myOldLgPre;
    const newLgSummary = playerFinReport.new_lg || myNewLg;
    const finalRankSummary = playerFinReport.old_rank || myPreRow?.rank || 10;
    const wonTopLeagueSummary = BIG5_CODES.includes(oldLgSummary) && finalRankSummary === 1;
    const wonDivisionTitleSummary = !wonTopLeagueSummary && finalRankSummary === 1;
    const wonLeagueSummary = wonTopLeagueSummary || wonDivisionTitleSummary;
    const relegatedSummary = getLeagueTierLocal(newLgSummary) > getLeagueTierLocal(oldLgSummary);
    const promotedSummary = getLeagueTierLocal(newLgSummary) < getLeagueTierLocal(oldLgSummary);
    const leagueTrophyName = `${LEAGUE_NAMES_ZH_LOCAL[oldLgSummary] || '联赛'}冠军`;
    const allSeasonTrophies = [
      ...(wonLeagueSummary
        ? [{ comp: oldLgSummary, comp_name: leagueTrophyName, prize_money: playerFinReport.prize_money || 0 }]
        : []),
      ...preTrophies,
    ];
    const seasonSummary = {
      season: oldSeason,
      new_season: newSeason,
      club_id: myCid,
      club_name: myClubPre?.name || '',
      club_logo: myClubPre?.logo_url || '',
      old_league: oldLgSummary,
      new_league: newLgSummary,
      rank: finalRankSummary,
      total_teams: playerFinReport.n_teams || myPreTable.length || 20,
      pts: myPreRow?.pts || 0,
      w: myPreRow?.w || 0,
      d: myPreRow?.d || 0,
      l: myPreRow?.l || 0,
      gf: myPreRow?.gf || 0,
      ga: myPreRow?.ga || 0,
      won_league: wonLeagueSummary,
      won_top_league: wonTopLeagueSummary,
      won_division_title: wonDivisionTitleSummary,
      relegated: relegatedSummary,
      promoted: promotedSummary,
      next_euro: uclFinal.includes(myCid) ? 'UCL' : uelFinal.includes(myCid) ? 'UEL' : ueclFinal.includes(myCid) ? 'UECL' : 'NONE',
      trophies: allSeasonTrophies,
      awards: preAwards,
      finance: playerFinReport,
      board_review: boardReview,
      new_youth_count: newYouthCnt,
      notable_wonderkids: notableWk.slice(0, 6),
    };
    save.season_trophies_won = [];

    ensureClubLineup(save, myCid);
    await persistSave(save, true);
    return {
      new_season: newSeason,
      current_date: save.meta.current_date,
      finance_report: playerFinReport,
      board_review: boardReview,
      season_summary: seasonSummary,
      is_unemployed: save.meta.is_unemployed === '1',
      new_youth_count: newYouthCnt,
      notable_wonderkids: notableWk.slice(0, 8),
    };
  },

  async getClubProfile(saveId: string, clubId: number) {
    const save = await loadSave(saveId);
    const season = Number(save.meta.current_season);
    const myCid = Number(save.meta.player_club_id);
    const club = save.clubs[String(clubId)];
    if (!club) throw new Error('俱乐部不存在');

    const lineup = ensureClubLineup(save, clubId);
    const style = describeTacticalStyle(lineup.formation, lineup.tactics);
    const slots = FORMATIONS[lineup.formation] || FORMATIONS['4-3-3'];
    const standings = computeStandings(save, club.league_code, season);
    const standing = standings.find((r) => r.club_id === clubId) || null;
    const { form, recent } = getClubRecentForm(save, clubId, season);

    const upcoming = save.fixtures
      .filter((f: any) => f.season === season && !f.played && (f.home_club_id === clubId || f.away_club_id === clubId))
      .sort((a: any, b: any) => a.match_date.localeCompare(b.match_date) || a.match_id - b.match_id)
      .slice(0, 4)
      .map((m: any) => ({
        ...m,
        home_name: save.clubs[String(m.home_club_id)]?.name || '',
        away_name: save.clubs[String(m.away_club_id)]?.name || '',
      }));

    const isProMode = !isBeginnerSave(save);
    const squad = save.players
      .filter((p: any) => p.club_id === clubId && !p.retired)
      .map((p: any) => ({ ...p, age: season - p.birth_year, scout_potential: buildScoutPotential(save, p, season) }))
      .sort((a: any, b: any) => a.is_youth - b.is_youth || b.ovr - a.ovr);
    const firstTeam = squad.filter((p: any) => !p.is_youth);
    const youthTeam = squad
      .filter((p: any) => p.is_youth)
      .sort((a: any, b: any) => (isProMode ? (b.scout_potential?.est || 0) - (a.scout_potential?.est || 0) : b.potential - a.potential) || b.ovr - a.ovr);

    const starters = lineup.starters.map((p: any, idx: number) => ({
      ...p,
      age: season - p.birth_year,
      slot_label: slots[idx]?.label || p.pos,
      slot_x: slots[idx]?.x ?? 50,
      slot_y: slots[idx]?.y ?? 50,
    }));
    const bench = lineup.bench.map((p: any) => ({ ...p, age: season - p.birth_year }));
    const avgOvr = starters.length
      ? Math.round((starters.reduce((s: number, p: any) => s + p.ovr, 0) / starters.length) * 10) / 10
      : firstTeam.length
      ? Math.round((firstTeam.reduce((s: number, p: any) => s + p.ovr, 0) / firstTeam.length) * 10) / 10
      : club.reputation - 3;
    const avgAge = firstTeam.length
      ? Math.round((firstTeam.reduce((s: number, p: any) => s + p.age, 0) / firstTeam.length) * 10) / 10
      : 25;
    const totalMv = squad.reduce((s: number, p: any) => s + (p.market_value || 0), 0);
    const weeklyWages = squad.reduce((s: number, p: any) => s + (p.wage || 0), 0);
    const keyPlayers = [...firstTeam]
      .sort((a, b) => (b.season_goals * 2 + b.season_assists + b.ovr * 0.4) - (a.season_goals * 2 + a.season_assists + a.ovr * 0.4))
      .slice(0, 3);

    return {
      season,
      is_my_club: clubId === myCid,
      club,
      standing: standing ? { ...standing, total_teams: standings.length } : null,
      recent_form: form,
      tactical_profile: {
        formation: lineup.formation,
        tactics: lineup.tactics,
        ...style,
        starters,
        bench,
        key_players: keyPlayers,
      },
      squad_stats: {
        first_team_count: firstTeam.length,
        youth_count: youthTeam.length,
        avg_ovr: avgOvr,
        avg_age: avgAge,
        total_market_value: totalMv,
        weekly_wages: weeklyWages,
      },
      first_team: firstTeam,
      youth_team: youthTeam.slice(0, 20),
      recent_matches: recent,
      upcoming_matches: upcoming,
    };
  },

  async getMatchPreview(saveId: string, matchId?: number) {
    const save = await loadSave(saveId);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const m = matchId
      ? save.fixtures.find((f: any) => f.match_id === matchId)
      : save.fixtures
          .filter((f: any) => f.season === season && !f.played && (f.home_club_id === cid || f.away_club_id === cid))
          .sort((a: any, b: any) => a.match_date.localeCompare(b.match_date) || a.match_id - b.match_id)[0];
    if (!m) return null;

    const isHome = m.home_club_id === cid;
    const oppId = isHome ? m.away_club_id : m.home_club_id;
    const myClub = save.clubs[String(cid)];
    const oppClub = save.clubs[String(oppId)];
    if (!myClub || !oppClub) return null;

    const myLineup =
      isBeginnerSave(save) ? aiAutoManageLineup(save, cid) : ensureClubLineup(save, cid);
    // Pre-match scout ONLY shows opponent's previous-match / habitual setup (never leaks matchday surprise or cup rotation!)
    const oppScout = getClubScoutedSetup(oppClub);
    const oppLineup = pickProjectedLineupForFormation(save, oppId, oppScout.setup.formation, oppScout.setup);
    const oppStyle = describeTacticalStyle(oppLineup.formation, oppLineup.tactics);
    const oppSlots = FORMATIONS[oppLineup.formation] || FORMATIONS['4-3-3'];

    const myAvgOvr = myLineup.starters.length
      ? Math.round((myLineup.starters.reduce((s: number, p: any) => s + p.ovr, 0) / myLineup.starters.length) * 10) / 10
      : 72;
    const oppAvgOvr = oppLineup.starters.length
      ? Math.round((oppLineup.starters.reduce((s: number, p: any) => s + p.ovr, 0) / oppLineup.starters.length) * 10) / 10
      : oppClub.reputation - 3;

    const oppStandings = computeStandings(save, oppClub.league_code, season);
    const oppStanding = oppStandings.find((r) => r.club_id === oppId) || null;
    const myStandings = computeStandings(save, myClub.league_code, season);
    const myStanding = myStandings.find((r) => r.club_id === cid) || null;
    const { form: oppForm, recent: oppRecent } = getClubRecentForm(save, oppId, season);

    const oppStarters = oppLineup.starters.map((p: any, idx: number) => ({
      player_id: p.player_id,
      name: p.name,
      pos: p.pos,
      ovr: p.ovr,
      age: season - p.birth_year,
      fitness: Math.round(p.fitness ?? 95),
      season_goals: p.season_goals || 0,
      season_assists: p.season_assists || 0,
      slot_label: oppSlots[idx]?.label || p.pos,
      slot_x: oppSlots[idx]?.x ?? 50,
      slot_y: oppSlots[idx]?.y ?? 50,
    }));
    const oppBench = oppLineup.bench.map((p: any) => ({
      player_id: p.player_id,
      name: p.name,
      pos: p.pos,
      ovr: p.ovr,
      age: season - p.birth_year,
    }));
    const keyThreats = [...oppStarters]
      .filter((p) => p.pos !== 'GK')
      .sort((a, b) => (b.ovr + b.season_goals * 1.4 + b.season_assists * 0.8) - (a.ovr + a.season_goals * 1.4 + a.season_assists * 0.8))
      .slice(0, 3);

    const tacticalAdvice = buildTacticalAdvice(
      oppLineup.formation,
      oppLineup.tactics,
      keyThreats[0] || null,
      oppAvgOvr,
      myAvgOvr
    );

    return {
      match: {
        ...m,
        is_home: isHome,
        home_name: save.clubs[String(m.home_club_id)]?.name || '',
        away_name: save.clubs[String(m.away_club_id)]?.name || '',
      },
      my_team: {
        club_id: cid,
        name: myClub.name,
        avg_ovr: myAvgOvr,
        formation: myLineup.formation,
        tactics: myLineup.tactics,
        rank: myStanding?.rank || null,
      },
      opponent: {
        club_id: oppId,
        name: oppClub.name,
        logo_url: oppClub.logo_url || '',
        league_code: oppClub.league_code,
        reputation: oppClub.reputation,
        rank: oppStanding?.rank || null,
        total_teams: oppStandings.length || 20,
        pts: oppStanding?.pts ?? 0,
        w: oppStanding?.w ?? 0,
        d: oppStanding?.d ?? 0,
        l: oppStanding?.l ?? 0,
        gd: oppStanding?.gd ?? 0,
        form: oppForm,
        recent_matches: oppRecent,
        avg_ovr: oppAvgOvr,
        formation: oppLineup.formation,
        tactics: oppLineup.tactics,
        from_last_match: oppScout.fromLastMatch,
        scout_source_label: oppScout.fromLastMatch
          ? '基于对手上一场比赛实测阵型与习惯（临场可能变阵或轮换）'
          : '基于对手历史常用阵型与风格（临场可能变阵或轮换）',
        ...oppStyle,
        starters: oppStarters,
        bench: oppBench,
        key_threats: keyThreats,
      },
      tactical_advice: tacticalAdvice,
    };
  },

  async getJobMarket(saveId: string) {
    const save = await loadSave(saveId);
    if (isBeginnerSave(save)) throw new Error('新手版专注买人、卖人与战术布置，主帅市场仅在专业版开放');
    ensureBoardAndCareer(save);
    if (!save.job_offers || !save.job_offers.length) {
      save.job_offers = generateJobOffers(save);
      await persistSave(save);
    }
    return {
      current_date: save.meta.current_date,
      current_season: Number(save.meta.current_season),
      season_finished: save.meta.season_finished === '1',
      is_unemployed: save.meta.is_unemployed === '1',
      board: save.board,
      manager_career: save.manager_career,
      offers: save.job_offers || [],
    };
  },

  async advanceUnemployed(saveId: string, days = 14) {
    const save = await loadSave(saveId);
    if (isBeginnerSave(save)) throw new Error('新手版不开放待业与再就业市场');
    ensureBoardAndCareer(save);
    save.meta.is_unemployed = '1';
    await persistSave(save);
    const adv = await this.advance(saveId, days);
    const refreshed = await loadSave(saveId);
    refreshed.job_offers = generateJobOffers(refreshed);
    await persistSave(refreshed);
    return { ...adv, offers: refreshed.job_offers };
  },

  async resignManager(saveId: string) {
    const save = await loadSave(saveId);
    if (isBeginnerSave(save)) throw new Error('新手版专注买人、卖人与战术布置，辞职与跳槽仅在专业版开放');
    ensureBoardAndCareer(save);
    if (save.meta.is_unemployed === '1') return { ok: true, offers: save.job_offers || [] };
    triggerSacking(save, save.meta.current_date, '主教练主动提出辞职，寻求新的执教挑战', true);
    await persistSave(save);
    return { ok: true, offers: save.job_offers || [] };
  },

  async acceptJobOffer(saveId: string, newClubId: number) {
    const save = await loadSave(saveId);
    if (isBeginnerSave(save)) throw new Error('新手版不支持更换执教俱乐部，请使用专业版体验');
    const newObj = switchManagerToClub(save, newClubId, 'unemployed', 0);
    await persistSave(save);
    return { ok: true, club_id: newClubId, club_name: save.clubs[String(newClubId)].name, objective: newObj };
  },

  async getCoachingMobility(saveId: string) {
    const save = await loadSave(saveId);
    if (isBeginnerSave(save)) throw new Error('跳槽与帅位市场仅在专业版开放');
    ensureBoardAndCareer(save);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const curDate = save.meta.current_date;
    const myClub = save.clubs[String(cid)] || null;
    const mgrRep = save.manager_career.reputation || 68;

    // Expire outdated offers
    if (!save.poaching_offers) save.poaching_offers = [];
    for (const o of save.poaching_offers) {
      if (o.status === 'PENDING' && o.expires_date && o.expires_date < curDate) o.status = 'EXPIRED';
    }
    const pendingPoach = save.poaching_offers.filter((o: any) => o.status === 'PENDING');
    const pendingClubIds = new Set(pendingPoach.map((o: any) => o.club_id));
    const appliedMap = save.job_applications || {};

    const standingMap = new Map<number, { rank: number; p: number; total: number }>();
    const allLeagues = [...BIG5_CODES, ...Object.values(SECOND_TIER_MAP)];
    for (const lg of allLeagues) {
      const st = computeStandings(save, lg, season);
      st.forEach((r) => standingMap.set(r.club_id, { rank: r.rank, p: r.p, total: st.length }));
    }

    const vacancies = (Object.values(save.clubs) as any[])
      .filter((c) => allLeagues.includes(c.league_code) && c.club_id !== cid && !pendingClubIds.has(c.club_id))
      .map((c) => {
        const obj = computeBoardObjective(save, c.club_id, season);
        const st = standingMap.get(c.club_id) || { rank: obj.expected_rank, p: 0, total: 20 };
        const evalInfo = evaluateClubHireChance(save, c, myClub, st, obj);
        const isTier1 = BIG5_CODES.includes(c.league_code);
        const priority =
          (evalInfo.vacancy_status === '帅位空缺' ? 42 : evalInfo.vacancy_status === '帅位动摇' ? 24 : 0) +
          (isTier1 ? 18 : 0) +
          (evalInfo.hire_chance_pct >= 35 ? 16 : 0) +
          Math.max(0, 22 - Math.abs(c.reputation - (mgrRep + 1)));
        return {
          club_id: c.club_id,
          club_name: c.name,
          logo_url: c.logo_url || '',
          league_code: c.league_code,
          is_tier1: isTier1,
          reputation: c.reputation,
          transfer_budget: c.transfer_budget,
          current_rank: st.rank,
          played_games: st.p,
          total_teams: st.total,
          objective_label: obj.label,
          euro_goal: obj.euro_goal,
          already_applied: Boolean(appliedMap[`${season}:${c.club_id}`]),
          priority,
          ...evalInfo,
        };
      })
      .sort((a, b) => b.priority - a.priority || b.reputation - a.reputation)
      .slice(0, 28);

    return {
      current_date: curDate,
      current_season: season,
      current_club: myClub,
      board: save.board,
      manager_career: save.manager_career,
      poaching_offers: pendingPoach,
      vacancies,
    };
  },

  async applyForClubJob(saveId: string, targetClubId: number) {
    const save = await loadSave(saveId);
    if (isBeginnerSave(save)) throw new Error('主动投递跳槽仅在专业版开放');
    ensureBoardAndCareer(save);
    const cid = Number(save.meta.player_club_id);
    const season = Number(save.meta.current_season);
    const curDate = save.meta.current_date;
    const isUnemployed = save.meta.is_unemployed === '1';
    const myClub = save.clubs[String(cid)] || null;
    const target = save.clubs[String(targetClubId)];
    if (!target) throw new Error('目标俱乐部不存在');
    if (!isUnemployed && targetClubId === cid) throw new Error('你目前正执教该俱乐部');

    if (!save.job_applications) save.job_applications = {};
    const appKey = `${season}:${targetClubId}`;
    if (save.job_applications[appKey]) {
      throw new Error(`本赛季已向 ${target.name} 投递过简历，请下赛季或待对方换帅后再试`);
    }
    save.job_applications[appKey] = curDate;

    const stList = computeStandings(save, target.league_code, season);
    const st = stList.find((r) => r.club_id === targetClubId) || { rank: 10, p: 0, total: stList.length || 20 };
    const obj = computeBoardObjective(save, targetClubId, season);
    const evalInfo = evaluateClubHireChance(save, target, myClub, { rank: st.rank, p: st.p, total: stList.length || 20 }, obj);

    const roll = Math.random() * 100;
    const hired = roll < evalInfo.hire_chance_pct;

    if (hired) {
      if (!save.poaching_offers) save.poaching_offers = [];
      save.next_poach_id = (save.next_poach_id || 0) + 1;
      const offer = {
        offer_id: save.next_poach_id,
        club_id: target.club_id,
        club_name: target.name,
        logo_url: target.logo_url || '',
        league_code: target.league_code,
        reputation: target.reputation,
        transfer_budget: target.transfer_budget,
        current_rank: st.rank,
        played_games: st.p,
        total_teams: stList.length || 20,
        objective_label: obj.label,
        euro_goal: obj.euro_goal,
        buyout_fee: evalInfo.buyout_fee,
        source: 'application',
        pitch: `你的面试表现打动了 ${target.name} 董事会！对方正式发来主帅合同${evalInfo.buyout_fee > 0 ? `（愿向 ${myClub?.name} 支付 ${fmtEurLocal(evalInfo.buyout_fee)} 违约金）` : ''}，目标「${obj.label}」。`,
        created_date: curDate,
        expires_date: addDays(curDate, 14),
        status: 'PENDING',
      };
      save.poaching_offers.unshift(offer);
      addInbox(
        save, curDate, 'board',
        `面试通过：${target.name} 正式发来执教合同`,
        `${offer.pitch}\n请尽快在「换东家 / 跳槽市场」中决定是否签约入主。`
      );
      await persistSave(save);
      return {
        hired: true,
        leaked: false,
        offer,
        message: `面试成功！${target.name} 已正式向你发出主帅合同，可立即点击「签约跳槽」！`,
      };
    }

    // Rejected: media leak risk while employed!
    let leaked = false;
    let confDrop = 0;
    if (!isUnemployed && myClub) {
      const leakChance = evalInfo.is_rival ? 1.0 : 0.72;
      if (Math.random() < leakChance) {
        leaked = true;
        confDrop = evalInfo.is_rival ? 20 : 9;
        save.board.confidence = Math.max(8, (save.board.confidence || 68) - confDrop);
        save.board.last_note = evalInfo.is_rival
          ? `秘密接触死敌 ${target.name} 被曝光，引发董事会与球迷震怒`
          : `秘密面试 ${target.name} 遭媒体曝光，董事会对你的忠诚度产生怀疑`;
        addInbox(
          save, curDate, 'board',
          `媒体爆料：你秘密接触 ${target.name} 遭曝光（信任度 -${confDrop}）`,
          `你的应聘最终未获 ${target.name} 录用，且秘密面试消息被体育媒体公开。${myClub.name} 董事会对此表达强烈不满，当前信任度降至 ${save.board.confidence}/100。`
        );
      }
    }
    await persistSave(save);
    return {
      hired: false,
      leaked,
      conf_drop: confDrop,
      new_confidence: save.board?.confidence,
      message: leaked
        ? `${target.name} 婉拒了你的申请（${evalInfo.assessment}），且秘密面试遭媒体曝光，现东家董事会信任度 -${confDrop}！`
        : `${target.name} 经过评估后暂未录用你（${evalInfo.assessment}），本次接触未向外泄露。`,
    };
  },

  async respondPoachingOffer(saveId: string, offerId: number, action: 'accept' | 'reject') {
    const save = await loadSave(saveId);
    if (isBeginnerSave(save)) throw new Error('挖角与跳槽仅在专业版开放');
    ensureBoardAndCareer(save);
    const offer = (save.poaching_offers || []).find((o: any) => o.offer_id === offerId && o.status === 'PENDING');
    if (!offer) throw new Error('该执教邀约不存在或已过期');

    if (action === 'accept') {
      const isUnemployed = save.meta.is_unemployed === '1';
      const newObj = switchManagerToClub(save, offer.club_id, isUnemployed ? 'unemployed' : 'poach', isUnemployed ? 0 : (offer.buyout_fee || 0));
      await persistSave(save);
      return {
        ok: true,
        accepted: true,
        club_id: offer.club_id,
        club_name: offer.club_name,
        objective: newObj,
        message: `跳槽成功！你已正式出任 ${offer.club_name} 主教练！`,
      };
    }

    // Reject poaching offer -> Loyalty boost to current club board & core squad!
    offer.status = 'REJECTED';
    const cid = Number(save.meta.player_club_id);
    const myClub = save.clubs[String(cid)];
    if (save.meta.is_unemployed !== '1' && myClub) {
      const boost = offer.source === 'poach' ? 5 : 2;
      save.board.confidence = Math.min(99, (save.board.confidence || 68) + boost);
      save.board.last_note = `婉拒 ${offer.club_name} 挖角选择留队，赢得高层与更衣室尊重`;
      for (const p of save.players) {
        if (p.club_id === cid && !p.retired && !p.is_youth && ['key', 'starter'].includes(p.squad_role)) {
          p.morale = Math.min(99, (p.morale ?? 75) + 2);
        }
      }
      addInbox(
        save, save.meta.current_date, 'board',
        `公开表忠心：你婉拒 ${offer.club_name} 邀约，宣布留任 ${myClub.name}`,
        `你的留队决定极大鼓舞了俱乐部上下，董事会信任度 +${boost}（当前 ${save.board.confidence}/100），核心球员士气提升！`
      );
    }
    await persistSave(save);
    return {
      ok: true,
      accepted: false,
      new_confidence: save.board?.confidence,
      message: `你已婉拒 ${offer.club_name} 的执教邀约并向现东家表忠心！`,
    };
  },
};

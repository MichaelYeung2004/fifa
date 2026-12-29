import { FORMATIONS, posFit } from './formations';
import {
  AiCareerMemory,
  computeTacticalMatchupMod,
  selectRlInMatchAction,
  scoreFormationFit,
  TacticalSetup,
  InMatchActionId,
} from './aiTacticsBrain';

export const LEAGUE_GOAL_MULT: Record<string, number> = {
  L1: 1.19,   // 德甲真实场均 ~3.05
  L2: 1.09,   // 德乙
  GB1: 1.07,  // 英超真实场均 ~2.85
  GB2: 0.99,
  IT1: 1.04,  // 意甲真实场均 ~2.75
  IT2: 0.96,
  FR1: 1.03,  // 法甲真实场均 ~2.70
  FR2: 0.96,
  ES1: 1.01,  // 西甲真实场均 ~2.65
  ES2: 0.94,
  UCL: 1.08,
  UEL: 1.06,
  UECL: 1.05,
  CUP: 1.05,
  LCUP: 1.04,
};

export function getLeagueGoalMult(comp?: string): number {
  return (comp && LEAGUE_GOAL_MULT[comp]) || 1.02;
}

export const MENTALITY_LABELS: Record<number, string> = {
  [-2]: '铁桶阵',
  [-1]: '稳守反击',
  0: '攻守平衡',
  1: '积极进攻',
  2: '全力压上',
};

export const SHOUT_EFFECTS: Record<string, [string, number, number, string]> = {
  encourage: ['鼓励士气', 0.04, 0.02, '教练在场边鼓掌激励，球员们士气提升！'],
  focus: ['要求专注', 0.01, 0.06, '教练大喊要求保持专注，防线站位立刻紧凑起来。'],
  attack: ['全军压上', 0.07, -0.04, '教练挥手示意前压，球队开始疯狂冲击对手防线！'],
  tighten: ['收缩防线', -0.04, 0.07, '教练示意回收阵型，全队加强中后场保护。'],
  berate: ['严厉训斥', 0.05, 0.03, '教练对松懈的表现大发雷霆，球员们立刻加快了逼抢节奏！'],
};

interface PitchPlayer {
  player_id: number;
  name: string;
  pos: string;
  secondary_positions?: string[];
  slot_pos: string;
  slot_label: string;
  base_x: number;
  base_y: number;
  ovr: number;
  pac: number;
  sho: number;
  pas: number;
  dri: number;
  dfn: number;
  phy: number;
  stamina: number;
  morale: number;
  age: number;
  injury_proneness: number;
  injured_days_added: number;
  minutes_played: number;
  started: boolean;
  rating: number;
  goals: number;
  assists: number;
  yellow: number;
  red: number;
  shirt_num: number;
}

interface TeamMatchState {
  club_id: number;
  club_name: string;
  club_logo?: string;
  formation: string;
  mentality: number;
  pressing: number;
  tempo: number;
  width: number;
  starters: PitchPlayer[];
  subbed_out: PitchPlayer[];
  bench: any[];
  subs_used: number;
  max_subs: number;
  shout_att: number;
  shout_def: number;
  shout_until_min: number;
  last_ai_action?: string;
  last_ai_eval_min?: number;
  last_known_reds?: number;
  last_shout_min?: number;
  goals: number;
  shots: number;
  sot: number;
  xg: number;
  corners: number;
  fouls: number;
  poss_ticks: number;
}

function effOvr(p: PitchPlayer): number {
  if (p.red > 0) return 0;
  const fit = posFit(p.pos, p.slot_pos, p.secondary_positions);
  // Non-linear realistic fatigue curve: 75-100% crisp, <65% noticeable drop, <48% heavy fatigue
  const st = Math.max(20, Math.min(100, p.stamina));
  const stamF = st >= 75 ? 0.965 + (st - 75) * 0.0014 : st >= 55 ? 0.86 + (st - 55) * 0.0052 : 0.70 + (st - 20) * 0.0045;
  // Realistic morale impact capped at +-4.5% so 99 morale doesn't break league parity
  const mor = Math.max(15, Math.min(99, p.morale));
  const morF = 1 + ((mor - 72) / 100) * 0.14;
  return p.ovr * fit * stamF * morF;
}

const POS_DRAIN_RATE: Record<string, number> = {
  GK: 0.08,
  CB: 0.30,
  ST: 0.37,
  AM: 0.42,
  LW: 0.44,
  RW: 0.44,
  DM: 0.45,
  CM: 0.48,
  LB: 0.46,
  RB: 0.46,
};

function strengthProfile(team: TeamMatchState, opp: TeamMatchState, minute: number): [number, number, number, number] {
  const act = team.starters.filter((p) => p.red === 0);
  if (!act.length) return [50, 50, 50, 50];
  const attP: number[] = [];
  const midP: number[] = [];
  const defP: number[] = [];
  const gkP: number[] = [];
  let sumAll = 0;
  let outfieldStamSum = 0;
  let outfieldCount = 0;
  for (const p of act) {
    const e = effOvr(p);
    sumAll += e;
    if (p.slot_pos === 'GK') gkP.push(e);
    else {
      outfieldStamSum += p.stamina;
      outfieldCount += 1;
      if (['CB', 'LB', 'RB'].includes(p.slot_pos)) defP.push(e);
      else if (['DM', 'CM', 'AM'].includes(p.slot_pos)) midP.push(e);
      else attP.push(e);
    }
  }
  const avgAll = sumAll / act.length;
  const avgOutStam = outfieldCount > 0 ? outfieldStamSum / outfieldCount : 80;
  let att = attP.length ? attP.reduce((a, b) => a + b, 0) / attP.length : avgAll * 0.9;
  let mid = midP.length ? midP.reduce((a, b) => a + b, 0) / midP.length : avgAll;
  let dfn = defP.length ? defP.reduce((a, b) => a + b, 0) / defP.length : avgAll * 0.9;
  const gk = gkP.length ? gkP[0] : avgAll * 0.6;

  const reds = 11 - act.length;
  if (reds > 0) {
    const pen = Math.max(0.55, 1 - reds * 0.13);
    att *= pen;
    mid *= pen;
    dfn *= pen;
  }

  // Base tactical stance trade-offs (no strictly dominant free lunch: high press pushes line up & risks counters!)
  att *= 1 + team.mentality * 0.044 + (team.tempo - 1) * 0.012 + (team.pressing - 1) * 0.012;
  dfn *= 1 - team.mentality * 0.040 - (team.pressing - 1) * 0.012;
  mid *= 1 + (team.pressing - 1) * 0.016 - (team.tempo - 1) * 0.012;

  // Real tactical rock-paper-scissors matchup & high-press fatigue decay
  const mySetup: TacticalSetup = {
    formation: team.formation,
    mentality: team.mentality,
    pressing: team.pressing,
    tempo: team.tempo,
    width: team.width,
  };
  const oppSetup: TacticalSetup = {
    formation: opp.formation,
    mentality: opp.mentality,
    pressing: opp.pressing,
    tempo: opp.tempo,
    width: opp.width,
  };
  const matchup = computeTacticalMatchupMod(mySetup, oppSetup, avgOutStam);
  att *= 1 + matchup.attMod;
  mid *= 1 + matchup.midMod;
  dfn *= 1 + matchup.defMod;

  if (minute <= team.shout_until_min) {
    att *= 1 + team.shout_att;
    dfn *= 1 + team.shout_def;
  }
  return [att, mid, dfn, gk];
}

export function buildTeamMatchState(
  club_id: number,
  club_name: string,
  formation: string,
  tactics: any,
  startersRaw: any[],
  benchRaw: any[],
  isAway: boolean,
  club_logo = ''
): TeamMatchState {
  const slots = FORMATIONS[formation] || FORMATIONS['4-3-3'];
  const starters: PitchPlayer[] = startersRaw.slice(0, 11).map((p, idx) => {
    const sl = slots[idx] || { label: 'SUB', pos: p.pos, x: 50, y: 50 };
    return {
      player_id: p.player_id,
      name: p.name,
      pos: p.pos,
      secondary_positions: Array.isArray(p.secondary_positions) ? p.secondary_positions : [],
      slot_pos: sl.pos,
      slot_label: sl.label,
      base_x: isAway ? 100 - sl.x : sl.x,
      base_y: isAway ? 100 - sl.y : sl.y,
      ovr: Math.round(p.ovr),
      pac: Math.round(p.pac ?? p.ovr),
      sho: Math.round(p.sho ?? p.ovr),
      pas: Math.round(p.pas ?? p.ovr),
      dri: Math.round(p.dri ?? p.ovr),
      dfn: Math.round(p.def ?? p.ovr),
      phy: Math.round(p.phy ?? p.ovr),
      stamina: Number(p.fitness ?? 95),
      morale: Number(p.morale ?? 75),
      age: Number(p.age ?? 25),
      injury_proneness: Number(p.injury_proneness ?? 6),
      injured_days_added: 0,
      minutes_played: 0,
      started: true,
      rating: 6.5,
      goals: 0,
      assists: 0,
      yellow: 0,
      red: 0,
      shirt_num: idx + 1,
    };
  });
  return {
    club_id,
    club_name,
    club_logo,
    formation,
    mentality: Number(tactics?.mentality ?? 0),
    pressing: Number(tactics?.pressing ?? 1),
    tempo: Number(tactics?.tempo ?? 1),
    width: Number(tactics?.width ?? 1),
    starters,
    subbed_out: [],
    bench: [...benchRaw],
    subs_used: 0,
    max_subs: 5,
    shout_att: 0,
    shout_def: 0,
    shout_until_min: 0,
    goals: 0,
    shots: 0,
    sot: 0,
    xg: 0,
    corners: 0,
    fouls: 0,
    poss_ticks: 0,
  };
}

function randRange(a: number, b: number) {
  return a + Math.random() * (b - a);
}

function pickWeighted<T>(items: T[], weights: number[]): T {
  const sum = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * sum;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

export class LiveMatchSession {
  match_id: number;
  save_id: string;
  competition: string;
  match_date: string;
  kickoff_time = '';
  leg = 0;
  round_label = '';
  home: TeamMatchState;
  away: TeamMatchState;
  player_side: 'home' | 'away';
  is_knockout: boolean;
  ai_coach_both: boolean;
  ai_mode: { home: 'rl' | 'legacy'; away: 'rl' | 'legacy' } = { home: 'rl', away: 'rl' };
  rl_action_override?: {
    home?: (stateKey: string, defaultAction: InMatchActionId) => InMatchActionId;
    away?: (stateKey: string, defaultAction: InMatchActionId) => InMatchActionId;
  };
  ai_decisions: string[] = [];
  opp_scouted_formation = '';
  opp_surprise_note = '';
  opp_surprise_switched = false;
  career_memory?: AiCareerMemory;
  player_history_setup?: TacticalSetup;
  kickoff_setup: { home: TacticalSetup; away: TacticalSetup };
  kickoff_ovr: { home: number; away: number };
  rl_decision_trace: {
    home: Array<{ stateKey: string; action: InMatchActionId; xgAt: number; gdAt: number }>;
    away: Array<{ stateKey: string; action: InMatchActionId; xgAt: number; gdAt: number }>;
  } = { home: [], away: [] };
  match_form_h = 0;
  match_form_a = 0;
  minute = 0;
  total_ticks = 0;
  stoppage_added = 0;
  stoppage_elapsed = 0;
  half_stoppage_score = 0;
  ht_done = false;
  et1_done = false;
  finished = false;
  halftime_paused = false;
  committed = false;
  ball_x = 50;
  ball_y = 50;
  poss_side: 'home' | 'away' = 'home';
  momentum = 0;
  ball_carrier_id: number | null = null;
  events: any[] = [];
  goal_scorers: any[] = [];
  penalties: { home: number; away: number } | null = null;
  extra_time = false;
  aggregate_before: { home: number; away: number } = { home: 0, away: 0 };
  last_event_text = '';
  last_event_type = 'kickoff';
  last_play: any = { minute: 0, poss_side: 'home', event_type: 'kickoff' };

  constructor(
    match_id: number,
    save_id: string,
    competition: string,
    match_date: string,
    home: TeamMatchState,
    away: TeamMatchState,
    player_side: 'home' | 'away',
    is_knockout: boolean,
    ai_coach_both = false,
    aggregate_before?: { home: number; away: number },
    kickoff_time = '',
    leg = 0,
    round_label = ''
  ) {
    this.match_id = match_id;
    this.save_id = save_id;
    this.competition = competition;
    this.match_date = match_date;
    this.kickoff_time = kickoff_time;
    this.leg = leg;
    this.round_label = round_label;
    this.home = home;
    this.away = away;
    this.player_side = player_side;
    this.is_knockout = is_knockout;
    this.ai_coach_both = ai_coach_both;
    if (aggregate_before) this.aggregate_before = aggregate_before;
    this.kickoff_setup = {
      home: { formation: home.formation, mentality: home.mentality, pressing: home.pressing, tempo: home.tempo, width: home.width },
      away: { formation: away.formation, mentality: away.mentality, pressing: away.pressing, tempo: away.tempo, width: away.width },
    };
    const avgStOvr = (t: TeamMatchState) =>
      t.starters.length ? t.starters.reduce((s, p) => s + p.ovr, 0) / t.starters.length : 72;
    this.kickoff_ovr = { home: avgStOvr(home), away: avgStOvr(away) };
    // Matchday tactical/form variance in [-1.6, +1.6] so super-teams have realistic occasional off-days
    this.match_form_h = (Math.random() + Math.random() - 1) * 1.6;
    this.match_form_a = (Math.random() + Math.random() - 1) * 1.6;
    this.last_event_text = `双方球员已在球场就位，点击「开球」吹响本场开场哨！（${home.club_name} vs ${away.club_name}）`;
    this.events.push({ minute: 0, minute_label: `0'`, type: 'kickoff', side: 'home', text: this.last_event_text });
  }

  getMinuteLabel(): string {
    return this.stoppage_elapsed > 0 ? `${this.minute}+${this.stoppage_elapsed}'` : `${this.minute}'`;
  }

  private pickPlayer(players: PitchPlayer[], roleW: Record<string, number>, stat: keyof PitchPlayer, statPow = 1, statFloor = 0): PitchPlayer {
    const ws = players.map((p) => {
      const rw = roleW[p.slot_pos] ?? 1.0;
      if (rw <= 0) return 0;
      const sv = Math.max(10, Number(p[stat] ?? p.ovr) - statFloor);
      return rw * (statPow === 1 ? sv : Math.pow(sv, statPow));
    });
    const total = ws.reduce((a, b) => a + b, 0);
    if (total <= 0) return players[0];
    return pickWeighted(players, ws);
  }

  private aiManageLegacy(team: TeamMatchState, opp: TeamMatchState) {
    const side: 'home' | 'away' = team === this.home ? 'home' : 'away';
    const subCap = this.extra_time ? Math.min(team.max_subs, 5) : 4;
    if (this.minute >= 58 && team.subs_used < subCap && team.bench.length > 0) {
      const cands = team.starters.filter((p) => p.red === 0 && p.slot_pos !== 'GK');
      cands.sort((a, b) => a.stamina + (a.rating - 6) * 18 - (b.stamina + (b.rating - 6) * 18));
      const outP = cands[0];
      if (outP && (outP.stamina < 66 || (this.minute >= 72 && outP.stamina < 75))) {
        let bestB = team.bench[0];
        let bestSc = -1;
        for (const b of team.bench) {
          const sc = posFit(b.pos, outP.slot_pos, b.secondary_positions) * b.ovr;
          if (sc > bestSc) {
            bestSc = sc;
            bestB = b;
          }
        }
        if (bestB && posFit(bestB.pos, outP.slot_pos, bestB.secondary_positions) >= 0.72) {
          const ok = this.makeSubstitution(side, outP.player_id, bestB.player_id);
          if (ok && this.ai_coach_both && side === this.player_side) {
            this.ai_decisions.push(`${this.minute}' 换人：${bestB.name} 换下 ${outP.name}`);
          }
        }
      }
    }
    const aggSelf = side === 'home' ? this.aggregate_before.home : this.aggregate_before.away;
    const aggOpp = side === 'home' ? this.aggregate_before.away : this.aggregate_before.home;
    const diff = (team.goals + aggSelf) - (opp.goals + aggOpp);
    if (this.minute >= 70) {
      if (diff < 0) {
        const nextM = Math.min(2, Math.max(1, team.mentality + 1));
        if (nextM !== team.mentality && this.ai_coach_both && side === this.player_side) {
          this.ai_decisions.push(`${this.minute}' 落后调整心态为「${MENTALITY_LABELS[nextM]}」`);
        }
        team.mentality = nextM;
        team.pressing = 2;
      } else if (diff > 0 && this.minute >= 80) {
        const nextM = Math.max(-2, Math.min(-1, team.mentality - 1));
        if (nextM !== team.mentality && this.ai_coach_both && side === this.player_side) {
          this.ai_decisions.push(`${this.minute}' 领先调整心态为「${MENTALITY_LABELS[nextM]}」`);
        }
        team.mentality = nextM;
      }
    }
    if (this.ai_coach_both && side === this.player_side) {
      if (this.minute === 65 && diff < 0) {
        this.applyShout(side, 'attack');
        this.ai_decisions.push(`65' 场边喊话：全军压上`);
      } else if (this.minute === 82 && diff === 1) {
        this.applyShout(side, 'tighten');
        this.ai_decisions.push(`82' 场边喊话：收缩防线`);
      }
    }
  }

  private aiManage(team: TeamMatchState, opp: TeamMatchState) {
    const side: 'home' | 'away' = team === this.home ? 'home' : 'away';
    if (this.ai_mode[side] === 'legacy') {
      this.aiManageLegacy(team, opp);
      return;
    }

    const logAi = (msg: string) => {
      if (this.ai_coach_both && side === this.player_side) {
        this.ai_decisions.push(`${this.minute}' ${msg}`);
      }
    };

    const aggSelf = side === 'home' ? this.aggregate_before.home : this.aggregate_before.away;
    const aggOpp = side === 'home' ? this.aggregate_before.away : this.aggregate_before.home;
    const diff = (team.goals + aggSelf) - (opp.goals + aggOpp);
    const activeOut = team.starters.filter((p) => p.red === 0 && p.slot_pos !== 'GK');
    const myReds = team.starters.filter((p) => p.red > 0).length;
    const oppReds = opp.starters.filter((p) => p.red > 0).length;
    const avgStam = activeOut.length ? activeOut.reduce((s, p) => s + p.stamina, 0) / activeOut.length : 80;
    const subCap = this.extra_time ? Math.min(team.max_subs, 6) : Math.min(team.max_subs, 5);

    // 1. Smart Substitutions (Anti-Red-Card, Chasing Attack, Closing Defense, Fatigue/Form)
    if (team.subs_used < subCap && team.bench.length > 0) {
      const findBestBenchForSlot = (slotPos: string, minFit = 0.72) => {
        let bestB: any = null;
        let bestSc = -1;
        for (const b of team.bench) {
          if (b.pos === 'GK' && slotPos !== 'GK') continue;
          const fit = posFit(b.pos, slotPos, b.secondary_positions);
          if (fit < minFit) continue;
          const sc = fit * Number(b.ovr || 65) * (0.9 + Math.min(100, Number(b.fitness ?? 95)) / 1000);
          if (sc > bestSc) {
            bestSc = sc;
            bestB = b;
          }
        }
        return bestB;
      };

      let subbed = false;

      // 1a. Anti-Red-Card Sub: protect booked defenders/midfielders from a costly 2nd yellow!
      if (this.minute >= 48 && !subbed) {
        const bookedRisk = activeOut
          .filter((p) => p.yellow >= 1 && ['CB', 'DM', 'LB', 'RB', 'CM'].includes(p.slot_pos))
          .sort((a, b) => a.stamina - b.stamina);
        for (const outP of bookedRisk) {
          const bestB = findBestBenchForSlot(outP.slot_pos, 0.78);
          if (bestB && Number(bestB.ovr || 65) >= outP.ovr - 7 && (this.minute >= 54 || outP.stamina < 76 || diff >= 0)) {
            if (this.makeSubstitution(side, outP.player_id, bestB.player_id)) {
              logAi(`防红牌换人：${bestB.name} 换下背黄的 ${outP.name}`);
              subbed = true;
              break;
            }
          }
        }
      }

      // 1b. Chasing-Goal Attacking Sub (trailing after 58'): inject fresh firepower!
      if (!subbed && this.minute >= 58 && diff < 0) {
        const freshAtt = team.bench
          .filter((b) => ['ST', 'LW', 'RW', 'AM'].includes(b.pos))
          .sort((a, b) => Number(b.ovr || 65) - Number(a.ovr || 65))[0];
        if (freshAtt) {
          // Prefer subbing tired/low-rated attacker or extra DM when chasing
          const targets = activeOut
            .filter((p) => ['ST', 'LW', 'RW', 'AM', 'DM', 'CM'].includes(p.slot_pos))
            .sort((a, b) => {
              const scoreA = a.stamina + (a.rating - 6.3) * 16 + (['ST', 'LW', 'RW', 'AM'].includes(a.slot_pos) ? 0 : -4);
              const scoreB = b.stamina + (b.rating - 6.3) * 16 + (['ST', 'LW', 'RW', 'AM'].includes(b.slot_pos) ? 0 : -4);
              return scoreA - scoreB;
            });
          const outP = targets[0];
          if (outP && (outP.stamina < 73 || outP.rating < 6.3 || (this.minute >= 68 && outP.stamina < 80))) {
            const fit = posFit(freshAtt.pos, outP.slot_pos, freshAtt.secondary_positions);
            if (fit >= 0.65 || (['DM', 'CM'].includes(outP.slot_pos) && this.minute >= 66)) {
              if (this.makeSubstitution(side, outP.player_id, freshAtt.player_id)) {
                logAi(`加强进攻换人：${freshAtt.name} 换下 ${outP.name}`);
                subbed = true;
              }
            }
          }
        }
      }

      // 1c. Closing-Out Defensive Sub (leading by 1 after 73'): bring on fresh defensive steel!
      if (!subbed && this.minute >= 73 && diff === 1) {
        const freshDef = team.bench
          .filter((b) => ['DM', 'CB', 'LB', 'RB', 'CM'].includes(b.pos))
          .sort((a, b) => Number(b.ovr || 65) - Number(a.ovr || 65))[0];
        if (freshDef) {
          const tiredTarget = activeOut
            .filter((p) => ['CB', 'DM', 'LB', 'RB', 'CM', 'LW', 'RW', 'AM'].includes(p.slot_pos))
            .sort((a, b) => a.stamina - b.stamina)[0];
          if (tiredTarget && tiredTarget.stamina < 75) {
            const fit = posFit(freshDef.pos, tiredTarget.slot_pos, freshDef.secondary_positions);
            if (fit >= 0.68 || (['LW', 'RW', 'AM'].includes(tiredTarget.slot_pos) && this.minute >= 78)) {
              if (this.makeSubstitution(side, tiredTarget.player_id, freshDef.player_id)) {
                logAi(`守胜换人：${freshDef.name} 换下 ${tiredTarget.name}`);
                subbed = true;
              }
            }
          }
        }
      }

      // 1d. Standard Fatigue & Underperformance Sub
      if (!subbed && this.minute >= 55) {
        const cands = [...activeOut].sort((a, b) => (a.stamina + (a.rating - 6.2) * 16) - (b.stamina + (b.rating - 6.2) * 16));
        const outP = cands[0];
        const stamThreshold = this.extra_time ? 78 : this.minute >= 72 ? 73 : 64;
        if (outP && (outP.stamina < stamThreshold || (this.minute >= 64 && outP.rating < 6.05))) {
          const bestB = findBestBenchForSlot(outP.slot_pos, 0.72);
          if (bestB) {
            if (this.makeSubstitution(side, outP.player_id, bestB.player_id)) {
              logAi(`体能轮换：${bestB.name} 换下 ${outP.name}`);
              subbed = true;
            }
          }
        }
      }
    }

    // 2. RL-Driven Tactical & Formation Decisions (at halftime, red card, or key intervals from 50' onward)
    const redChanged = myReds !== (team.last_known_reds ?? 0);
    team.last_known_reds = myReds;
    const dueForEval =
      redChanged ||
      this.minute === 46 ||
      (this.minute >= 52 && (this.minute - (team.last_ai_eval_min ?? 0) >= 8 || this.minute === 78 || this.minute === 91 || this.minute === 106));

    if (!dueForEval) {
      // Lightweight continuous guard: drop high press when squad stamina dips into fatigue penalty zone!
      if (team.pressing === 2 && avgStam < 60 && !(diff < 0 && this.minute >= 78)) {
        team.pressing = 1;
        logAi(`体能下降，主动降低高位逼抢强度以稳固防线`);
      }
      return;
    }
    team.last_ai_eval_min = this.minute;

    const defaultAction = selectRlInMatchAction(
      this.minute,
      this.extra_time,
      diff,
      myReds,
      oppReds,
      this.career_memory
    );
    const phaseKey = this.extra_time || this.minute > 90 ? 'et' : this.minute >= 80 ? 'crunch' : this.minute >= 65 ? 'late' : 'mid';
    const diffKey = diff <= -2 ? 'trail_2plus' : diff === -1 ? 'trail_1' : diff === 0 ? 'level' : diff === 1 ? 'lead_1' : 'lead_2plus';
    const manKey = myReds > oppReds ? 'down_men' : oppReds > myReds ? 'up_men' : 'even_men';
    const stateKey = `${phaseKey}|${diffKey}|${manKey}`;
    const overrideFn = this.rl_action_override?.[side];
    const action: InMatchActionId = overrideFn ? overrideFn(stateKey, defaultAction) : defaultAction;
    this.rl_decision_trace[side].push({
      stateKey,
      action,
      xgAt: team.xg - opp.xg,
      gdAt: team.goals - opp.goals,
    });

    const oppThreeAtb = opp.formation === '3-5-2' || opp.formation === '3-4-2-1' || opp.formation === '5-3-2';
    // Choose best formation from candidate list for active players
    const pickBestLiveFormation = (candidates: string[]): string | undefined => {
      const actRaw = team.starters.filter((p) => p.red === 0);
      if (actRaw.length < 10) return undefined;
      let bestF = team.formation;
      let bestS = scoreFormationFit(actRaw, team.formation) + 1.2;
      for (const f of candidates) {
        if (f === team.formation) continue;
        const sc = scoreFormationFit(actRaw, f) + 0.8;
        if (sc > bestS) {
          bestS = sc;
          bestF = f;
        }
      }
      return bestF !== team.formation ? bestF : undefined;
    };

    let nextForm: string | undefined = undefined;
    let nextM = team.mentality;
    let nextP = team.pressing;
    let nextT = team.tempo;
    let nextW = team.width;
    let wantShout: string | null = null;

    if (action === 'all_out_blitz') {
      nextM = 2;
      nextP = avgStam >= 56 ? 2 : 1;
      nextT = opp.pressing === 2 ? 2 : opp.pressing === 0 ? 0 : 2;
      nextW = oppThreeAtb ? 2 : opp.width === 2 ? 0 : 2;
      if (['5-3-2', '4-1-4-1', '4-4-2'].includes(team.formation)) {
        nextForm = pickBestLiveFormation(['4-3-3', '3-4-2-1', '4-2-3-1']);
      }
      wantShout = 'attack';
    } else if (action === 'push_attack') {
      nextM = 1;
      nextP = avgStam >= 62 ? 2 : 1;
      nextT = opp.pressing === 2 ? 2 : opp.pressing === 0 ? 0 : 1;
      nextW = oppThreeAtb ? 2 : opp.width === 2 ? 0 : 1;
      if (team.formation === '5-3-2') {
        nextForm = pickBestLiveFormation(['4-2-3-1', '4-3-3', '3-4-2-1']);
      }
      wantShout = diff < 0 ? 'encourage' : null;
    } else if (action === 'exploit_man_adv') {
      nextM = Math.max(1, team.mentality);
      nextP = avgStam >= 62 ? 2 : 1;
      nextT = 0; // Patient possession stretches & exhausts 10-man opponent
      nextW = 2;
      wantShout = diff <= 0 ? 'attack' : 'encourage';
    } else if (action === 'tight_counter') {
      nextM = -1;
      nextP = opp.tempo === 0 && avgStam >= 66 ? 2 : 1;
      nextT = opp.pressing === 2 ? 2 : opp.pressing === 0 ? 0 : 2;
      nextW = oppThreeAtb ? 2 : 0;
      wantShout = this.minute >= 74 && diff > 0 ? 'focus' : null;
    } else if (action === 'park_the_bus') {
      nextM = this.minute >= 78 || this.extra_time ? -2 : -1;
      nextP = 0;
      nextT = 2;
      nextW = 0;
      if (!['5-3-2', '4-1-4-1'].includes(team.formation)) {
        nextForm = pickBestLiveFormation(['5-3-2', '4-1-4-1']);
      }
      wantShout = 'tighten';
    } else if (action === 'protect_10_men') {
      nextM = -1;
      nextP = 0;
      nextT = 2;
      nextW = 0;
      if (!['4-1-4-1', '5-3-2'].includes(team.formation)) {
        nextForm = pickBestLiveFormation(['4-1-4-1', '5-3-2']);
      }
      wantShout = 'focus';
    } else {
      // hold_steady: preserve base plan while live-countering opponent's tempo/width & protecting tired pressers
      if (avgStam < 63 && nextP === 2) nextP = 1;
      if (opp.pressing === 2) nextT = 2;
      else if (opp.pressing <= 1 && opp.tempo !== 0) nextT = 0;
      if (oppThreeAtb) nextW = 2;
      else if (opp.width === 2) nextW = 0;
    }

    const changedTactics =
      Boolean(nextForm) || nextM !== team.mentality || nextP !== team.pressing || nextT !== team.tempo || nextW !== team.width;
    if (changedTactics) {
      const prevM = team.mentality;
      this.updateTactics(side, nextForm, nextM, nextP, nextT, nextW);
      if (nextForm) {
        logAi(`临场变阵为 ${nextForm}（${MENTALITY_LABELS[nextM]}）`);
      } else if (nextM !== prevM) {
        logAi(`临场调整心态为「${MENTALITY_LABELS[nextM]}」`);
      }
    }

    if (wantShout && this.minute >= 55 && this.minute - (team.last_shout_min ?? -20) >= 16) {
      team.last_shout_min = this.minute;
      this.applyShout(side, wantShout);
      logAi(`场边喊话：${SHOUT_EFFECTS[wantShout]?.[0] || wantShout}`);
    }
    team.last_ai_action = action;
  }

  updateTactics(side: 'home' | 'away', formation: string | undefined, mentality: number, pressing: number, tempo: number, width: number) {
    const team = side === 'home' ? this.home : this.away;
    const isAway = side === 'away';
    team.mentality = Math.max(-2, Math.min(2, Math.round(mentality)));
    team.pressing = Math.max(0, Math.min(2, Math.round(pressing)));
    team.tempo = Math.max(0, Math.min(2, Math.round(tempo)));
    team.width = Math.max(0, Math.min(2, Math.round(width)));
    if (formation && FORMATIONS[formation] && formation !== team.formation) {
      team.formation = formation;
      const slots = FORMATIONS[formation];
      // Optimally assign on-pitch players to the new formation slots (keeping GK at GK and maximizing posFit * ovr!)
      const pool = [...team.starters.slice(0, 11)];
      const reassigned: PitchPlayer[] = new Array(Math.min(11, pool.length));
      const usedIdx = new Set<number>();
      for (let sIdx = 0; sIdx < Math.min(11, slots.length); sIdx++) {
        const sl = slots[sIdx];
        let bestIdx = -1;
        let bestVal = -1;
        for (let pIdx = 0; pIdx < pool.length; pIdx++) {
          if (usedIdx.has(pIdx)) continue;
          const p = pool[pIdx];
          // Sent-off players keep lowest priority so active players take key roles
          const activeBonus = p.red > 0 ? 0.05 : 1.0;
          const val = p.ovr * posFit(p.pos, sl.pos, p.secondary_positions) * activeBonus;
          if (val > bestVal) {
            bestVal = val;
            bestIdx = pIdx;
          }
        }
        if (bestIdx >= 0) {
          usedIdx.add(bestIdx);
          const p = pool[bestIdx];
          p.slot_label = sl.label;
          p.slot_pos = sl.pos;
          p.base_x = isAway ? 100 - sl.x : sl.x;
          p.base_y = isAway ? 100 - sl.y : sl.y;
          reassigned[sIdx] = p;
        }
      }
      team.starters = reassigned.filter(Boolean);
      this.events.push({
        minute: this.minute,
        minute_label: this.getMinuteLabel(),
        type: 'tactic',
        side,
        text: `${team.club_name} 临场变阵为 ${formation}（${MENTALITY_LABELS[team.mentality]}）！`,
      });
    }
  }

  applyShout(side: 'home' | 'away', key: string) {
    const team = side === 'home' ? this.home : this.away;
    const opp = side === 'home' ? this.away : this.home;
    const diff = team.goals - opp.goals;
    const [label, attB, defB, msg] = SHOUT_EFFECTS[key] || SHOUT_EFFECTS.encourage;
    team.shout_att = attB;
    team.shout_def = defB;
    team.shout_until_min = this.minute + 12;
    let positiveNote = msg;
    team.starters.forEach((p) => {
      if (p.red > 0) return;
      let delta = 2;
      if (key === 'encourage') {
        delta = diff <= 0 ? 5 : diff >= 2 ? 1 : 3;
      } else if (key === 'focus') {
        delta = diff > 0 ? 4 : diff === 0 ? 2 : -1;
      } else if (key === 'attack') {
        delta = diff <= 0 ? 4 : 1;
      } else if (key === 'tighten') {
        delta = diff > 0 ? 4 : -1;
      } else if (key === 'berate') {
        // Berating fires up resilient players when trailing, but rattles already low-morale players!
        if (diff > 0) delta = -3;
        else delta = p.morale < 56 ? -4 : 6;
      }
      p.morale = Math.max(20, Math.min(99, p.morale + delta));
    });
    if (key === 'berate' && diff > 0) {
      positiveNote = '球队领先时遭遇严厉训斥，部分球员显得有些困惑和不满。';
    }
    this.events.push({ minute: this.minute, minute_label: this.getMinuteLabel(), type: 'shout', side, text: `【场边喊话·${label}】${positiveNote}` });
  }

  makeSubstitution(side: 'home' | 'away', outPid: number, inPid: number): boolean {
    const team = side === 'home' ? this.home : this.away;
    if (team.subs_used >= team.max_subs) return false;
    const outIdx = team.starters.findIndex((p) => p.player_id === outPid && p.red === 0);
    const inIdx = team.bench.findIndex((b) => b.player_id === inPid);
    if (outIdx < 0 || inIdx < 0) return false;
    const outP = team.starters[outIdx];
    const inRaw = team.bench.splice(inIdx, 1)[0];
    const newP: PitchPlayer = {
      player_id: inRaw.player_id,
      name: inRaw.name,
      pos: inRaw.pos,
      secondary_positions: Array.isArray(inRaw.secondary_positions) ? inRaw.secondary_positions : [],
      slot_pos: outP.slot_pos,
      slot_label: outP.slot_label,
      base_x: outP.base_x,
      base_y: outP.base_y,
      ovr: Math.round(inRaw.ovr),
      pac: Math.round(inRaw.pac ?? inRaw.ovr),
      sho: Math.round(inRaw.sho ?? inRaw.ovr),
      pas: Math.round(inRaw.pas ?? inRaw.ovr),
      dri: Math.round(inRaw.dri ?? inRaw.ovr),
      dfn: Math.round(inRaw.def ?? inRaw.ovr),
      phy: Math.round(inRaw.phy ?? inRaw.ovr),
      stamina: Math.min(100, Number(inRaw.fitness ?? 96)),
      morale: Number(inRaw.morale ?? 78),
      age: Number(inRaw.age ?? 24),
      injury_proneness: Number(inRaw.injury_proneness ?? 6),
      injured_days_added: 0,
      minutes_played: 0,
      started: false,
      rating: 6.5,
      goals: 0,
      assists: 0,
      yellow: 0,
      red: 0,
      shirt_num: 12 + team.subs_used,
    };
    team.subbed_out.push(outP);
    team.starters[outIdx] = newP;
    team.subs_used += 1;
    this.half_stoppage_score += 0.36;
    this.events.push({
      minute: this.minute,
      minute_label: this.getMinuteLabel(),
      type: 'sub',
      side,
      text: `【换人】${team.club_name}：${newP.name} 替补登场，换下 ${outP.name}。`,
    });
    return true;
  }

  stepMinute(): any {
    if (this.finished) return this.getState();
    if (this.halftime_paused) this.halftime_paused = false;

    if (this.stoppage_added > 0 && this.stoppage_elapsed < this.stoppage_added) {
      this.stoppage_elapsed += 1;
      this.total_ticks += 1;
    } else {
      this.stoppage_added = 0;
      this.stoppage_elapsed = 0;
      this.minute += 1;
      this.total_ticks += 1;
    }
    const minLbl = this.getMinuteLabel();

    if (this.minute === 1 && this.stoppage_elapsed === 0 && this.opp_surprise_note) {
      const oppSide: 'home' | 'away' = this.player_side === 'home' ? 'away' : 'home';
      this.events.push({
        minute: 1,
        minute_label: `1'`,
        type: 'tactic',
        side: oppSide,
        text: this.opp_surprise_note,
      });
    }

    if (this.ai_coach_both) {
      this.aiManage(this.home, this.away);
      this.aiManage(this.away, this.home);
    } else if (this.player_side === 'home') {
      this.aiManage(this.away, this.home);
    } else {
      this.aiManage(this.home, this.away);
    }

    for (const team of [this.home, this.away]) {
      const side: 'home' | 'away' = team === this.home ? 'home' : 'away';
      const pressMult = team.pressing === 0 ? 0.85 : team.pressing === 2 ? 1.24 : 1.0;
      const tempoMult = team.tempo === 0 ? 0.92 : team.tempo === 2 ? 1.12 : 1.0;
      const mentMult = 1 + Math.max(0, team.mentality) * 0.05;
      for (const p of team.starters) {
        if (p.red > 0) continue;
        p.minutes_played += 1;
        const basePosDrain = POS_DRAIN_RATE[p.slot_pos] ?? 0.31;
        if (p.slot_pos === 'GK') {
          p.stamina = Math.max(70, p.stamina - basePosDrain * randRange(0.85, 1.15));
        } else {
          const phySave = Math.max(0.72, 1.28 - p.phy / 155);
          const ageFatigue = p.age >= 32 && this.minute > 62 ? 1.18 : p.age <= 22 ? 0.94 : 1.0;
          const drain = basePosDrain * pressMult * tempoMult * mentMult * phySave * ageFatigue;
          p.stamina = Math.max(18, p.stamina - drain * randRange(0.85, 1.15));

          // Realistic matchday injury: small contact risk + sharp fatigue-strain risk below 54% stamina
          if (p.injured_days_added === 0 && this.minute >= 25) {
            const fatigueRisk = p.stamina < 56 ? (56 - p.stamina) * 0.00028 * (p.injury_proneness / 6.5) : 0;
            const contactRisk = 0.000035 * (p.injury_proneness / 6.5);
            if (Math.random() < fatigueRisk + contactRisk) {
              p.injured_days_added = 7 + Math.floor(Math.random() * 18);
              p.morale = Math.max(25, p.morale - 6);
              const reasonTxt = p.stamina < 56 ? '体能透支导致肌肉拉伤' : '拼抢中意外受伤';
              this.half_stoppage_score += 1.0;
              this.events.push({
                minute: this.minute,
                minute_label: minLbl,
                type: 'injury',
                side,
                text: `【伤病】${team.club_name} 的 ${p.name} ${reasonTxt}，预计缺阵 ${p.injured_days_added} 天。`,
              });
              // Auto-replace injured player if bench & subs available
              if (team.subs_used < team.max_subs && team.bench.length > 0) {
                let bestB = team.bench[0];
                let bestSc = -1;
                for (const b of team.bench) {
                  const sc = posFit(b.pos, p.slot_pos, b.secondary_positions) * b.ovr;
                  if (sc > bestSc) {
                    bestSc = sc;
                    bestB = b;
                  }
                }
                if (bestB) this.makeSubstitution(side, p.player_id, bestB.player_id);
              }
            }
          }
        }
      }
    }

    let [hAtt, hMid, hDef, hGk] = strengthProfile(this.home, this.away, this.minute);
    let [aAtt, aMid, aDef, aGk] = strengthProfile(this.away, this.home, this.minute);
    hAtt += 1.1 + this.match_form_h;
    hMid += 1.1 + this.match_form_h;
    hDef += 0.9 + this.match_form_h * 0.8;
    hGk += 0.35 + this.match_form_h * 0.4;
    aAtt += this.match_form_a;
    aMid += this.match_form_a;
    aDef += this.match_form_a * 0.8;
    aGk += this.match_form_a * 0.4;

    const homePossProb = Math.max(0.34, Math.min(0.66, 1 / (1 + Math.exp(-(hMid - aMid) / 16.5))));
    let attTeam: TeamMatchState;
    let defTeam: TeamMatchState;
    let attStr: number;
    let defStr: number;
    let gkStr: number;
    let attackDir: number;

    if (Math.random() < homePossProb) {
      this.poss_side = 'home';
      attTeam = this.home;
      defTeam = this.away;
      attStr = hAtt;
      defStr = aDef;
      gkStr = aGk;
      this.home.poss_ticks += 1;
      this.momentum = Math.min(100, this.momentum * 0.85 + 8);
      attackDir = 1;
    } else {
      this.poss_side = 'away';
      attTeam = this.away;
      defTeam = this.home;
      attStr = aAtt;
      defStr = hDef;
      gkStr = hGk;
      this.away.poss_ticks += 1;
      this.momentum = Math.max(-100, this.momentum * 0.85 - 8);
      attackDir = -1;
    }

    const attPlayers = attTeam.starters.filter((p) => p.red === 0);
    const defPlayers = defTeam.starters.filter((p) => p.red === 0);

    const lgMult = getLeagueGoalMult(this.competition);
    const tempoBoost = 1 + (attTeam.tempo - 1) * 0.05 + attTeam.mentality * 0.035;
    const edge = Math.max(-12, Math.min(12, attStr - defStr));
    // Scaled by 90/95.5 to preserve exact real-world goals/game with realistic injury time ticks included
    const chanceProb = Math.max(0.15, Math.min(0.32, (0.230 + edge * 0.0030) * tempoBoost * Math.sqrt(lgMult)));
    const foulProb = 0.040 + defTeam.pressing * 0.010;

    const roll = Math.random();
    let eventType = 'buildup';
    let eventText = '';
    let playShooterId: number | null = null;
    let playAssisterId: number | null = null;
    let playFoulerId: number | null = null;
    let playGoalY = 50;

    if (roll < chanceProb && attPlayers.length) {
      // Realistic goal distribution: main ST ~30-42% of team goals, wingers/AM ~40%, midfielders/set-piece CBs ~18-22%
      const shooter = this.pickPlayer(
        attPlayers,
        { ST: 3.4, LW: 2.35, RW: 2.35, AM: 1.85, CM: 1.15, DM: 0.55, CB: 0.58, LB: 0.40, RB: 0.40, GK: 0 },
        'sho',
        1.25,
        25
      );
      const assCands = attPlayers.filter((p) => p.player_id !== shooter.player_id && p.slot_pos !== 'GK');
      const assister = assCands.length
        ? this.pickPlayer(assCands, { AM: 3.0, LW: 2.6, RW: 2.6, CM: 2.4, LB: 1.85, RB: 1.85, ST: 1.35, DM: 1.1, CB: 0.35 }, 'pas', 1.25, 25)
        : shooter;
      playShooterId = shooter.player_id;
      playAssisterId = assister.player_id;
      playGoalY = randRange(44, 56);

      this.ball_carrier_id = shooter.player_id;
      this.ball_x = attackDir > 0 ? 87 : 13;
      this.ball_y = randRange(28, 72);

      attTeam.shots += 1;
      const shotQ = Math.max(
        0.055,
        Math.min(0.36, 0.132 + (shooter.sho - gkStr) * 0.0018 + edge * 0.0018 + ((shooter.morale - 72) * 0.00045) + randRange(-0.025, 0.048))
      );
      attTeam.xg += shotQ;

      const onTargetProb = Math.max(0.35, Math.min(0.56, 0.425 + (shooter.sho - 77) * 0.0024));
      if (Math.random() < onTargetProb) {
        attTeam.sot += 1;
        const goalProb = Math.max(0.15, Math.min(0.46, shotQ * 1.84 * Math.sqrt(lgMult) * (1 - (gkStr - 78) * 0.004)));
        if (Math.random() < goalProb) {
          attTeam.goals += 1;
          shooter.goals += 1;
          shooter.rating = Math.min(10, shooter.rating + 1.1);
          const hasAssist = Boolean(assister && assister.player_id !== shooter.player_id && Math.random() < 0.78);
          if (hasAssist) {
            assister.assists += 1;
            assister.rating = Math.min(10, assister.rating + 0.6);
          }
          defPlayers.forEach((dp) => {
            if (dp.slot_pos === 'GK' || dp.slot_pos === 'CB') dp.rating = Math.max(4.2, dp.rating - 0.35);
          });
          this.ball_x = attackDir > 0 ? 97.5 : 2.5;
          this.ball_y = playGoalY;
          eventType = 'goal';
          this.half_stoppage_score += 0.45;
          const assistTxt = hasAssist ? `（${assister.name} 送出精准助攻）` : '';
          eventText = `【进球】第 ${minLbl.replace("'", '')} 分钟，${attTeam.club_name} 的 ${shooter.name} 冷静破门${assistTxt}，比分 ${this.home.goals}-${this.away.goals}！`;
          this.goal_scorers.push({
            minute: this.minute,
            minute_label: minLbl,
            side: this.poss_side,
            club_id: attTeam.club_id,
            player_id: shooter.player_id,
            player_name: shooter.name,
            assister_id: hasAssist ? assister.player_id : 0,
            assister_name: hasAssist ? assister.name : '',
          });
          this.momentum = this.poss_side === 'home' ? 70 : -70;
        } else {
          const gk = defPlayers.find((p) => p.slot_pos === 'GK') || defPlayers[0];
          if (gk) gk.rating = Math.min(9.8, gk.rating + 0.35);
          shooter.rating = Math.min(9.5, shooter.rating + 0.1);
          if (Math.random() < 0.42) {
            attTeam.corners += 1;
            eventType = 'corner';
            eventText = `【扑救】${shooter.name} 禁区内劲射，被 ${defTeam.club_name} 门将 ${gk?.name || '门将'} 飞身扑出底线，获得角球。`;
          } else {
            eventType = 'shot_saved';
            eventText = `【扑救】${shooter.name} 尝试起脚射门，${gk?.name || '门将'} 将球稳稳没收。`;
          }
        }
      } else {
        eventType = 'shot_missed';
        eventText = `${assister.name} 传球找到 ${shooter.name}，后者起脚打门稍稍偏出立柱。`;
      }
    } else if (roll < chanceProb + foulProb && defPlayers.length) {
      const fouler = this.pickPlayer(defPlayers, { CB: 2.5, DM: 2.6, LB: 2.0, RB: 2.0, CM: 1.8, ST: 0.8 }, 'phy');
      playFoulerId = fouler.player_id;
      defTeam.fouls += 1;
      this.ball_x = randRange(30, 70);
      this.ball_y = randRange(18, 82);
      this.ball_carrier_id = fouler.player_id;
      const cr = Math.random();
      if (cr < 0.24) {
        fouler.yellow += 1;
        fouler.rating = Math.max(4, fouler.rating - 0.35);
        if (fouler.yellow >= 2) {
          fouler.red = 1;
          fouler.rating = Math.max(3.5, fouler.rating - 1.2);
          this.half_stoppage_score += 0.80;
          eventType = 'red';
          eventText = `【红牌】两黄变一红，${defTeam.club_name} 的 ${fouler.name} 被罚出场。`;
        } else {
          this.half_stoppage_score += 0.16;
          eventType = 'yellow';
          eventText = `【黄牌】${defTeam.club_name} 的 ${fouler.name} 战术犯规，吃到黄牌。`;
        }
      } else if (cr < 0.265) {
        fouler.red = 1;
        fouler.rating = Math.max(3.5, fouler.rating - 1.5);
        this.half_stoppage_score += 0.85;
        eventType = 'red';
        eventText = `【直红】严重犯规，主裁判直接向 ${defTeam.club_name} 的 ${fouler.name} 出示红牌。`;
      } else {
        eventType = 'foul';
        eventText = `哨响，${fouler.name} 中场拼抢犯规，${attTeam.club_name} 获得任意球。`;
      }
    } else if (attPlayers.length) {
      const carrier = this.pickPlayer(attPlayers, { CM: 3.0, DM: 2.5, AM: 2.4, LW: 2.0, RW: 2.0, LB: 1.6, RB: 1.6, CB: 1.5, ST: 1.2 }, 'pas');
      this.ball_carrier_id = carrier.player_id;
      this.ball_x = attackDir > 0 ? randRange(38, 76) : randRange(24, 62);
      this.ball_y = randRange(15, 85);
      carrier.rating = Math.min(9.2, carrier.rating + randRange(-0.02, 0.04));
    }

    this.last_play = {
      minute: this.minute,
      poss_side: this.poss_side,
      event_type: eventType,
      shooter_id: playShooterId,
      assister_id: playAssisterId,
      fouler_id: playFoulerId,
      goal_y: Math.round(playGoalY * 10) / 10,
    };

    if (eventText) {
      this.last_event_text = eventText;
      this.last_event_type = eventType;
      this.events.push({ minute: this.minute, minute_label: minLbl, type: eventType, side: this.poss_side, text: eventText });
    } else {
      // Clear transient event type (e.g. 'goal') on quiet buildup minutes so notifications never repeat!
      this.last_event_type = 'buildup';
    }

    // Authentic FIFA Stoppage Time & Half/Full-Time Transitions
    const tied = this.home.goals + this.aggregate_before.home === this.away.goals + this.aggregate_before.away;

    // 1. End of 1st Half (45' -> 1-5 min stoppage -> Halftime!)
    if (this.minute === 45 && !this.ht_done) {
      if (this.stoppage_added === 0) {
        const added = Math.max(1, Math.min(5, Math.round(1 + this.half_stoppage_score + Math.random() * 1.15)));
        this.stoppage_added = added;
        this.stoppage_elapsed = 0;
        const msg = `【伤停补时】第四官员举牌示意：上半场伤停补时 ${added} 分钟。`;
        this.events.push({ minute: 45, minute_label: `45'`, type: 'stoppage', side: 'neutral', text: msg });
        if (this.last_event_type === 'buildup') this.last_event_text = msg;
      } else if (this.stoppage_elapsed >= this.stoppage_added) {
        this.ht_done = true;
        this.halftime_paused = true;
        this.half_stoppage_score = 0;
        this.stoppage_added = 0;
        this.stoppage_elapsed = 0;
        this.ball_x = 50;
        this.ball_y = 50;
        this.last_event_type = 'halftime';
        this.last_event_text = `半场结束！${this.home.club_name} ${this.home.goals} - ${this.away.goals} ${this.away.club_name}。`;
        this.events.push({ minute: 45, minute_label: minLbl, type: 'halftime', side: 'neutral', text: this.last_event_text });
        for (const team of [this.home, this.away]) {
          team.starters.forEach((p) => {
            if (p.red === 0) p.stamina = Math.min(100, p.stamina + 5.5);
          });
        }
      }
      return this.getState();
    }

    // 2. End of 2nd Half (90' -> 2-8 min stoppage -> Extra Time or Full Time!)
    if (this.minute === 90 && !this.extra_time) {
      if (this.stoppage_added === 0) {
        const added = Math.max(2, Math.min(8, Math.round(2 + this.half_stoppage_score + Math.random() * 1.45)));
        this.stoppage_added = added;
        this.stoppage_elapsed = 0;
        const msg = `【伤停补时】第四官员举牌示意：下半场伤停补时 ${added} 分钟。`;
        this.events.push({ minute: 90, minute_label: `90'`, type: 'stoppage', side: 'neutral', text: msg });
        if (this.last_event_type === 'buildup') this.last_event_text = msg;
        return this.getState();
      }
      if (this.stoppage_elapsed < this.stoppage_added) {
        return this.getState();
      }
      // 2nd half stoppage complete!
      this.half_stoppage_score = 0;
      this.stoppage_added = 0;
      this.stoppage_elapsed = 0;
      if (this.is_knockout && tied) {
        this.extra_time = true;
        this.home.max_subs = Math.max(this.home.max_subs, 6);
        this.away.max_subs = Math.max(this.away.max_subs, 6);
        for (const team of [this.home, this.away]) {
          team.starters.forEach((p) => {
            if (p.red === 0) p.stamina = Math.min(100, p.stamina + 4.0);
          });
        }
        this.last_event_type = 'extra_time';
        this.events.push({ minute: 90, minute_label: minLbl, type: 'extra_time', side: 'neutral', text: '【加时赛】90分钟晋级比分战平，进入30分钟加时赛（双方各获1个额外换人名额）。' });
        this.last_event_text = this.events[this.events.length - 1].text;
        return this.getState();
      }
      this.events.push({
        minute: 90,
        minute_label: minLbl,
        type: 'fulltime',
        side: 'neutral',
        text: `【终场】全场比赛结束，${this.home.club_name} ${this.home.goals} - ${this.away.goals} ${this.away.club_name}。`,
      });
      this.finished = true;
      this.last_event_type = 'fulltime';
      this.last_event_text = this.events[this.events.length - 1].text;
      return this.getState();
    }

    // 3. Extra Time 1st Half (105' -> 1-2 min stoppage -> ET Halftime!)
    if (this.minute === 105 && this.extra_time && !this.et1_done) {
      if (this.stoppage_added === 0) {
        const added = Math.max(1, Math.min(2, Math.round(1 + this.half_stoppage_score * 0.6 + Math.random() * 0.6)));
        this.stoppage_added = added;
        this.stoppage_elapsed = 0;
        const msg = `【伤停补时】加时赛上半场补时 ${added} 分钟。`;
        this.events.push({ minute: 105, minute_label: `105'`, type: 'stoppage', side: 'neutral', text: msg });
        if (this.last_event_type === 'buildup') this.last_event_text = msg;
      } else if (this.stoppage_elapsed >= this.stoppage_added) {
        this.et1_done = true;
        this.half_stoppage_score = 0;
        this.stoppage_added = 0;
        this.stoppage_elapsed = 0;
        for (const team of [this.home, this.away]) {
          team.starters.forEach((p) => {
            if (p.red === 0) p.stamina = Math.min(100, p.stamina + 3.0);
          });
        }
        this.last_event_type = 'et_halftime';
        this.events.push({ minute: 105, minute_label: minLbl, type: 'extra_time', side: 'neutral', text: `【加时半场】加时赛上半场结束，当前比分 ${this.home.goals}-${this.away.goals}，双方交换场地。` });
        this.last_event_text = this.events[this.events.length - 1].text;
      }
      return this.getState();
    }

    // 4. Extra Time 2nd Half (120' -> 1-3 min stoppage -> Penalties or Full Time!)
    if (this.minute >= 120 && this.extra_time) {
      if (this.stoppage_added === 0) {
        const added = Math.max(1, Math.min(3, Math.round(1 + this.half_stoppage_score * 0.75 + Math.random() * 0.9)));
        this.stoppage_added = added;
        this.stoppage_elapsed = 0;
        const msg = `【伤停补时】加时赛下半场补时 ${added} 分钟。`;
        this.events.push({ minute: 120, minute_label: `120'`, type: 'stoppage', side: 'neutral', text: msg });
        if (this.last_event_type === 'buildup') this.last_event_text = msg;
        return this.getState();
      }
      if (this.stoppage_elapsed < this.stoppage_added) {
        return this.getState();
      }
      this.half_stoppage_score = 0;
      this.stoppage_added = 0;
      this.stoppage_elapsed = 0;
      if (this.is_knockout && tied) {
        let hp = 3 + Math.floor(Math.random() * 3);
        let ap = 3 + Math.floor(Math.random() * 3);
        while (hp === ap) {
          hp += Math.random() < 0.5 ? 1 : 0;
          ap += Math.random() < 0.5 ? 1 : 0;
        }
        this.penalties = { home: hp, away: ap };
        const wn = hp > ap ? this.home.club_name : this.away.club_name;
        this.events.push({
          minute: 120,
          minute_label: minLbl,
          type: 'fulltime',
          side: 'neutral',
          text: `【点球大战】加时赛后晋级比分仍战平，本场 ${this.home.goals}-${this.away.goals}，点球大战 ${this.home.club_name} ${hp}-${ap} ${this.away.club_name}，${wn} 晋级。`,
        });
      } else {
        this.events.push({
          minute: 120,
          minute_label: minLbl,
          type: 'fulltime',
          side: 'neutral',
          text: `【终场】加时赛结束，${this.home.club_name} ${this.home.goals} - ${this.away.goals} ${this.away.club_name}。`,
        });
      }
      this.finished = true;
      this.last_event_type = 'fulltime';
      this.last_event_text = this.events[this.events.length - 1].text;
    }

    return this.getState();
  }

  private coords(team: TeamMatchState, isAway: boolean, hasBall: boolean) {
    const dir = isAway ? -1 : 1;
    const mentShift = team.mentality * 4.2 * dir;
    const pressShift = (team.pressing - 1) * 3.0 * dir * (hasBall ? 0.5 : 1);
    const widthScale = team.width === 0 ? 0.88 : team.width === 2 ? 1.12 : 1.0;

    return team.starters
      .filter((p) => p.red === 0)
      .map((p) => {
        let px: number;
        let py: number;
        if (p.slot_pos === 'GK') {
          px = p.base_x + (this.ball_x - 50) * 0.08;
          py = 50 + (this.ball_y - 50) * 0.22;
        } else {
          const pullX = (this.ball_x - 50) * (hasBall ? 0.46 : 0.42);
          const pullY = (this.ball_y - 50) * 0.3;
          px = p.base_x + pullX + mentShift + pressShift + randRange(-1.4, 1.4);
          py = 50 + (p.base_y - 50) * widthScale + pullY + randRange(-1.5, 1.5);
          if (p.player_id === this.ball_carrier_id) {
            px = this.ball_x;
            py = this.ball_y;
          }
        }
        px = Math.max(4, Math.min(96, px));
        py = Math.max(5, Math.min(95, py));
        return {
          player_id: p.player_id,
          name: p.name,
          pos: p.pos,
          slot_pos: p.slot_pos,
          slot_label: p.slot_label,
          base_x: Math.round(p.base_x * 10) / 10,
          base_y: Math.round(p.base_y * 10) / 10,
          ovr: p.ovr,
          stamina: Math.round(p.stamina * 10) / 10,
          morale: Math.round(p.morale),
          rating: Math.round(p.rating * 10) / 10,
          goals: p.goals,
          assists: p.assists,
          yellow: p.yellow,
          red: p.red,
          shirt_num: p.shirt_num,
          x: Math.round(px * 10) / 10,
          y: Math.round(py * 10) / 10,
        };
      });
  }

  getState() {
    const rawTot = this.home.poss_ticks + this.away.poss_ticks;
    const hPoss = rawTot === 0 ? 50 : Math.round((100 * this.home.poss_ticks) / rawTot);
    return {
      match_id: this.match_id,
      competition: this.competition,
      match_date: this.match_date,
      kickoff_time: this.kickoff_time,
      leg: this.leg,
      round_label: this.round_label,
      minute: this.minute,
      total_ticks: this.total_ticks,
      stoppage_added: this.stoppage_added,
      stoppage_elapsed: this.stoppage_elapsed,
      clock_label: this.getMinuteLabel(),
      finished: this.finished,
      halftime: this.minute === 45 && this.halftime_paused,
      player_side: this.player_side,
      ball: { x: Math.round(this.ball_x * 10) / 10, y: Math.round(this.ball_y * 10) / 10, poss: this.poss_side, carrier_id: this.ball_carrier_id },
      momentum: Math.round(this.momentum * 10) / 10,
      last_event_type: this.last_event_type,
      last_event_text: this.last_event_text,
      last_play: this.last_play,
      events: this.events.slice(-40),
      goal_scorers: this.goal_scorers,
      penalties: this.penalties,
      extra_time: this.extra_time,
      opp_scouted_formation: this.opp_scouted_formation,
      opp_surprise_switched: this.opp_surprise_switched,
      aggregate: { home: this.home.goals + this.aggregate_before.home, away: this.away.goals + this.aggregate_before.away },
      home: {
        club_id: this.home.club_id,
        club_name: this.home.club_name,
        club_logo: this.home.club_logo || '',
        formation: this.home.formation,
        mentality: this.home.mentality,
        pressing: this.home.pressing,
        tempo: this.home.tempo,
        width: this.home.width,
        goals: this.home.goals,
        shots: this.home.shots,
        sot: this.home.sot,
        xg: Math.round(this.home.xg * 100) / 100,
        corners: this.home.corners,
        fouls: this.home.fouls,
        possession: hPoss,
        subs_used: this.home.subs_used,
        max_subs: this.home.max_subs,
        players: this.coords(this.home, false, this.poss_side === 'home'),
        bench: this.home.bench,
      },
      away: {
        club_id: this.away.club_id,
        club_name: this.away.club_name,
        club_logo: this.away.club_logo || '',
        formation: this.away.formation,
        mentality: this.away.mentality,
        pressing: this.away.pressing,
        tempo: this.away.tempo,
        width: this.away.width,
        goals: this.away.goals,
        shots: this.away.shots,
        sot: this.away.sot,
        xg: Math.round(this.away.xg * 100) / 100,
        corners: this.away.corners,
        fouls: this.away.fouls,
        possession: 100 - hPoss,
        subs_used: this.away.subs_used,
        max_subs: this.away.max_subs,
        players: this.coords(this.away, true, this.poss_side === 'away'),
        bench: this.away.bench,
      },
    };
  }
}

export function quickSimulateMatch(homeOvr: number, awayOvr: number, isKnockout = false, competition = '', duration = 1): [number, number] {
  const lgMult = getLeagueGoalMult(competition);
  const diff = Math.max(-13, Math.min(13, homeOvr + 1.5 - awayOvr));
  const lamH = Math.max(0.38, Math.min(3.55, 1.37 * lgMult * Math.exp(diff * 0.049)));
  const lamA = Math.max(0.34, Math.min(3.25, 1.15 * lgMult * Math.exp(-diff * 0.049)));
  const pois = (lam: number) => {
    const L = Math.exp(-lam);
    let k = 0;
    let p = 1;
    while (p > L) {
      k += 1;
      p *= Math.random();
    }
    return Math.min(7, k - 1);
  };
  let hg = pois(lamH * duration);
  let ag = pois(lamA * duration);
  if (isKnockout && hg === ag) {
    if (Math.random() < 0.5 + diff * 0.015) hg += 1;
    else ag += 1;
  }
  return [hg, ag];
}

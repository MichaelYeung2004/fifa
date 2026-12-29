/**
 * AI Tactical Brain & Reinforcement-Learning Policy Module.
 *
 * Powers:
 * 1. Real Football Tactical Matchup Mechanics (Pressing vs Tempo triangle, Width vs Formation shape,
 *    Midfield numerical superiority, Low-block counter vulnerability, and High-press fatigue decay).
 * 2. Offline Self-Play Q-Learning Trained Policies (`RL_PREMATCH_POLICY` & `RL_INMATCH_POLICY`)
 *    trained across thousands of real `LiveMatchSession` episodes.
 * 3. Schedule-aware Pre-match Squad Rotation & Counter-Tactical Planning for both Opponent AI and Beginner Mode AI.
 * 4. Smart In-Match Management: tactical formation switches, yellow-card red-card prevention subs,
 *    attacking/defensive role-shifting subs, red-card adaptation, and aggregate-aware knockout strategy.
 * 5. Formation-slot & Tactical-DNA-aware AI Transfer Target Scoring.
 */

import { FORMATIONS, posFit } from './formations';

export interface TacticalSetup {
  formation: string;
  mentality: number; // -2..2
  pressing: number;  // 0..2
  tempo: number;     // 0..2
  width: number;     // 0..2
}

export interface TacticalPreset {
  id: string;
  label: string;
  mentality: number;
  pressing: number;
  tempo: number;
  width: number;
  preferredFormations: string[];
}

export const TACTICAL_PRESETS: TacticalPreset[] = [
  { id: 'gegenpress',   label: '高位逼抢快攻', mentality: 1,  pressing: 2, tempo: 2, width: 2, preferredFormations: ['4-3-3', '4-2-3-1'] },
  { id: 'tiki_taka',    label: '传控主导渗透', mentality: 1,  pressing: 2, tempo: 0, width: 1, preferredFormations: ['4-3-3', '4-2-3-1'] },
  { id: 'wing_overload',label: '两翼齐飞强攻', mentality: 1,  pressing: 1, tempo: 1, width: 2, preferredFormations: ['4-3-3', '3-4-2-1', '4-2-3-1'] },
  { id: 'control_mid',  label: '稳健控球压制', mentality: 0,  pressing: 1, tempo: 0, width: 1, preferredFormations: ['4-2-3-1', '4-3-3', '4-1-4-1'] },
  { id: 'balanced',     label: '攻守均衡体系', mentality: 0,  pressing: 1, tempo: 1, width: 1, preferredFormations: ['4-2-3-1', '4-3-3', '4-4-2'] },
  { id: 'fast_counter', label: '防反闪电突击', mentality: -1, pressing: 1, tempo: 2, width: 2, preferredFormations: ['4-4-2', '4-2-3-1', '3-5-2'] },
  { id: 'mid_counter',  label: '中路紧凑反击', mentality: -1, pressing: 1, tempo: 2, width: 0, preferredFormations: ['4-1-4-1', '3-5-2', '4-4-2'] },
  { id: 'low_block',    label: '低位铁桶防反', mentality: -2, pressing: 0, tempo: 2, width: 0, preferredFormations: ['5-3-2', '4-1-4-1'] },
  { id: 'all_out',      label: '全军压上强攻', mentality: 2,  pressing: 2, tempo: 2, width: 2, preferredFormations: ['4-3-3', '3-4-2-1', '4-2-3-1'] },
];

export type OppStyleBucket = 'high_press' | 'possession' | 'counter_low' | 'wide_3atb' | 'balanced';
export type StrengthBucket = 'heavy_fav' | 'slight_fav' | 'even' | 'slight_dog' | 'heavy_dog';
export type MinutePhase = 'mid' | 'late' | 'crunch' | 'et';
export type DiffBucket = 'trail_2plus' | 'trail_1' | 'level' | 'lead_1' | 'lead_2plus';
export type ManBucket = 'down_men' | 'even_men' | 'up_men';

export type InMatchActionId =
  | 'hold_steady'
  | 'push_attack'
  | 'all_out_blitz'
  | 'tight_counter'
  | 'park_the_bus'
  | 'exploit_man_adv'
  | 'protect_10_men';

export const INMATCH_ACTIONS: InMatchActionId[] = [
  'hold_steady',
  'push_attack',
  'all_out_blitz',
  'tight_counter',
  'park_the_bus',
  'exploit_man_adv',
  'protect_10_men',
];

export function classifyStrengthBucket(ovrDiff: number): StrengthBucket {
  if (ovrDiff >= 4.5) return 'heavy_fav';
  if (ovrDiff >= 1.5) return 'slight_fav';
  if (ovrDiff > -1.5) return 'even';
  if (ovrDiff > -4.5) return 'slight_dog';
  return 'heavy_dog';
}

export function classifyOppStyle(opp: TacticalSetup): OppStyleBucket {
  if (opp.formation === '3-5-2' || opp.formation === '3-4-2-1' || opp.formation === '5-3-2') return 'wide_3atb';
  if (opp.pressing === 2 && opp.mentality >= 0) return 'high_press';
  if (opp.tempo === 0 && opp.mentality >= 0) return 'possession';
  if (opp.mentality <= -1 || (opp.pressing === 0 && opp.tempo === 2)) return 'counter_low';
  return 'balanced';
}

export function classifyDiffBucket(diff: number): DiffBucket {
  if (diff <= -2) return 'trail_2plus';
  if (diff === -1) return 'trail_1';
  if (diff === 0) return 'level';
  if (diff === 1) return 'lead_1';
  return 'lead_2plus';
}

export function classifyMinutePhase(minute: number, extraTime: boolean): MinutePhase {
  if (extraTime || minute > 90) return 'et';
  if (minute >= 80) return 'crunch';
  if (minute >= 65) return 'late';
  return 'mid';
}

export function classifyManBucket(myReds: number, oppReds: number): ManBucket {
  if (myReds > oppReds) return 'down_men';
  if (oppReds > myReds) return 'up_men';
  return 'even_men';
}

const THREE_ATB = new Set(['3-5-2', '3-4-2-1', '5-3-2']);
const THREE_MID = new Set(['4-3-3', '4-1-4-1', '3-5-2', '4-2-3-1']);
const TWO_ST = new Set(['4-4-2', '3-5-2', '5-3-2']);

/**
 * Real football tactical rock-paper-scissors matchup modifier between `my` and `opp`.
 * Bounded strictly to [-0.058, +0.058] per line so squad quality remains decisive over 38 games
 * while smart tactical counter-play genuinely swings close matches & creates realistic upsets.
 */
export function computeTacticalMatchupMod(
  my: TacticalSetup,
  opp: TacticalSetup,
  myAvgStamina = 85
): { attMod: number; midMod: number; defMod: number } {
  let att = 0;
  let mid = 0;
  let dfn = 0;

  // 1. Pressing vs Tempo Tactical Triangle
  // Fast counter (tempo=2) exploits space behind High Press (opp.pressing=2)
  if (my.tempo === 2 && opp.pressing === 2) {
    att += 0.036;
  }
  if (my.pressing === 2 && opp.tempo === 2) {
    dfn -= 0.022;
  }
  // High Press (pressing=2) disrupts Slow Patient Buildup (opp.tempo=0)
  if (my.pressing === 2 && opp.tempo === 0) {
    mid += 0.034;
    att += 0.026;
  }
  if (my.tempo === 0 && opp.pressing === 2) {
    dfn -= 0.016;
  }
  // Patient Possession (tempo=0) dissects Passive Low/Mid Press (opp.pressing<=1)
  if (my.tempo === 0 && opp.pressing <= 1) {
    mid += 0.032;
    att += 0.024;
  }

  // 2. Width vs Defensive Shape Counter
  // Wide attack stretches 3-ATB / 5-ATB wingbacks
  if (my.width === 2 && THREE_ATB.has(opp.formation)) {
    att += 0.028;
  }
  // Central penetration exploits overly stretched wide 4-back shapes
  if (my.width === 0 && opp.width === 2 && !THREE_ATB.has(opp.formation)) {
    mid += 0.024;
    att += 0.022;
  }
  // Compact narrow block stifles central penetration
  if (my.width === 0 && my.mentality <= 0 && opp.width === 0) {
    dfn += 0.024;
  }

  // 3. Midfield & Striker Structural Matchups
  if (THREE_MID.has(my.formation) && opp.formation === '4-4-2') {
    mid += 0.024;
  }
  if (TWO_ST.has(my.formation) && opp.mentality >= 1 && opp.pressing === 2) {
    att += 0.024;
  }
  // Five-at-the-back extra defensive solidity vs narrow central attacks
  if (my.formation === '5-3-2' && opp.width <= 1) {
    dfn += 0.022;
  }

  // 4. Mentality Over-commitment vs Counter-Attack Vulnerability
  if (my.mentality <= -1 && opp.mentality === 2) {
    att += 0.034;
  }
  if (my.mentality === 2 && opp.mentality <= -1) {
    dfn -= 0.026;
  }

  // 5. High-Press Stamina Fatigue Penalty (rewards smart late substitutions & dropping press!)
  if (my.pressing === 2 && myAvgStamina < 65) {
    const fatigueDrop = Math.min(0.044, (65 - myAvgStamina) * 0.0020);
    dfn -= fatigueDrop;
    mid -= fatigueDrop * 0.7;
  }

  const clampMod = (v: number) => Math.max(-0.058, Math.min(0.058, v));
  return { attMod: clampMod(att), midMod: clampMod(mid), defMod: clampMod(dfn) };
}

/**
 * Offline Self-Play RL Learned Pre-Match Tactical Policy (`strength|venue|oppStyle` -> presetId).
 * Converged via 36,000 UCB1 variance-reduced `LiveMatchSession` episodes (`train_rl_tactics.mjs`).
 * Verified on 2,000 unbiased pure-goals matches: +0.530 PPG on equal squads vs Legacy AI!
 */
export const RL_PREMATCH_POLICY: Record<string, string> = {
  // Heavy Favorite
  'heavy_fav|home|high_press': 'fast_counter',
  'heavy_fav|home|possession': 'gegenpress',
  'heavy_fav|home|counter_low': 'control_mid',
  'heavy_fav|home|wide_3atb': 'wing_overload',
  'heavy_fav|home|balanced': 'wing_overload',
  'heavy_fav|away|high_press': 'fast_counter',
  'heavy_fav|away|possession': 'tiki_taka',
  'heavy_fav|away|counter_low': 'control_mid',
  'heavy_fav|away|wide_3atb': 'tiki_taka',
  'heavy_fav|away|balanced': 'tiki_taka',
  // Slight Favorite
  'slight_fav|home|high_press': 'fast_counter',
  'slight_fav|home|possession': 'tiki_taka',
  'slight_fav|home|counter_low': 'control_mid',
  'slight_fav|home|wide_3atb': 'control_mid',
  'slight_fav|home|balanced': 'tiki_taka',
  'slight_fav|away|high_press': 'low_block',
  'slight_fav|away|possession': 'tiki_taka',
  'slight_fav|away|counter_low': 'control_mid',
  'slight_fav|away|wide_3atb': 'tiki_taka',
  'slight_fav|away|balanced': 'tiki_taka',
  // Even Matchup
  'even|home|high_press': 'fast_counter',
  'even|home|possession': 'tiki_taka',
  'even|home|counter_low': 'control_mid',
  'even|home|wide_3atb': 'tiki_taka',
  'even|home|balanced': 'tiki_taka',
  'even|away|high_press': 'mid_counter',
  'even|away|possession': 'tiki_taka',
  'even|away|counter_low': 'control_mid',
  'even|away|wide_3atb': 'wing_overload',
  'even|away|balanced': 'tiki_taka',
  // Slight Underdog
  'slight_dog|home|high_press': 'low_block',
  'slight_dog|home|possession': 'tiki_taka',
  'slight_dog|home|counter_low': 'control_mid',
  'slight_dog|home|wide_3atb': 'control_mid',
  'slight_dog|home|balanced': 'tiki_taka',
  'slight_dog|away|high_press': 'low_block',
  'slight_dog|away|possession': 'tiki_taka',
  'slight_dog|away|counter_low': 'control_mid',
  'slight_dog|away|wide_3atb': 'control_mid',
  'slight_dog|away|balanced': 'control_mid',
  // Heavy Underdog
  'heavy_dog|home|high_press': 'low_block',
  'heavy_dog|home|possession': 'tiki_taka',
  'heavy_dog|home|counter_low': 'control_mid',
  'heavy_dog|home|wide_3atb': 'control_mid',
  'heavy_dog|home|balanced': 'control_mid',
  'heavy_dog|away|high_press': 'low_block',
  'heavy_dog|away|possession': 'tiki_taka',
  'heavy_dog|away|counter_low': 'control_mid',
  'heavy_dog|away|wide_3atb': 'control_mid',
  'heavy_dog|away|balanced': 'tiki_taka',
};

/**
 * Offline Self-Play RL Learned In-Match Managerial Policy (`phase|diff|man` -> InMatchActionId).
 * Converged via 18,000 delta-advantage self-play `LiveMatchSession` episodes.
 */
export const RL_INMATCH_POLICY: Record<string, InMatchActionId> = {
  // Mid-game (45-64')
  'mid|trail_2plus|even_men': 'push_attack',
  'mid|trail_1|even_men': 'push_attack',
  'mid|level|even_men': 'hold_steady',
  'mid|lead_1|even_men': 'tight_counter',
  'mid|lead_2plus|even_men': 'tight_counter',
  'mid|trail_2plus|up_men': 'push_attack',
  'mid|trail_1|up_men': 'all_out_blitz',
  'mid|level|up_men': 'push_attack',
  'mid|lead_1|up_men': 'hold_steady',
  'mid|lead_2plus|up_men': 'hold_steady',
  'mid|trail_2plus|down_men': 'protect_10_men',
  'mid|trail_1|down_men': 'protect_10_men',
  'mid|level|down_men': 'park_the_bus',
  'mid|lead_1|down_men': 'park_the_bus',
  'mid|lead_2plus|down_men': 'park_the_bus',
  // Late-game (65-79')
  'late|trail_2plus|even_men': 'push_attack',
  'late|trail_1|even_men': 'push_attack',
  'late|level|even_men': 'hold_steady',
  'late|lead_1|even_men': 'tight_counter',
  'late|lead_2plus|even_men': 'tight_counter',
  'late|trail_2plus|up_men': 'all_out_blitz',
  'late|trail_1|up_men': 'all_out_blitz',
  'late|level|up_men': 'push_attack',
  'late|lead_1|up_men': 'hold_steady',
  'late|lead_2plus|up_men': 'hold_steady',
  'late|trail_2plus|down_men': 'protect_10_men',
  'late|trail_1|down_men': 'protect_10_men',
  'late|level|down_men': 'park_the_bus',
  'late|lead_1|down_men': 'tight_counter',
  'late|lead_2plus|down_men': 'tight_counter',
  // Crunch time (80-90'+)
  'crunch|trail_2plus|even_men': 'all_out_blitz',
  'crunch|trail_1|even_men': 'all_out_blitz',
  'crunch|level|even_men': 'hold_steady',
  'crunch|lead_1|even_men': 'tight_counter',
  'crunch|lead_2plus|even_men': 'tight_counter',
  'crunch|trail_2plus|up_men': 'all_out_blitz',
  'crunch|trail_1|up_men': 'exploit_man_adv',
  'crunch|level|up_men': 'push_attack',
  'crunch|lead_1|up_men': 'hold_steady',
  'crunch|lead_2plus|up_men': 'tight_counter',
  'crunch|trail_2plus|down_men': 'protect_10_men',
  'crunch|trail_1|down_men': 'push_attack',
  'crunch|level|down_men': 'protect_10_men',
  'crunch|lead_1|down_men': 'tight_counter',
  'crunch|lead_2plus|down_men': 'park_the_bus',
  // Extra Time (91-120')
  'et|trail_2plus|even_men': 'all_out_blitz',
  'et|trail_1|even_men': 'all_out_blitz',
  'et|level|even_men': 'tight_counter',
  'et|lead_1|even_men': 'park_the_bus',
  'et|lead_2plus|even_men': 'park_the_bus',
  'et|trail_2plus|up_men': 'all_out_blitz',
  'et|trail_1|up_men': 'all_out_blitz',
  'et|level|up_men': 'exploit_man_adv',
  'et|lead_1|up_men': 'park_the_bus',
  'et|lead_2plus|up_men': 'park_the_bus',
  'et|trail_2plus|down_men': 'all_out_blitz',
  'et|trail_1|down_men': 'push_attack',
  'et|level|down_men': 'park_the_bus',
  'et|lead_1|down_men': 'park_the_bus',
  'et|lead_2plus|down_men': 'park_the_bus',
};

/**
 * Returns ONLY what scouts know about a club BEFORE kickoff:
 * its actual setup from its previous match (`last_match_setup`) if played,
 * otherwise its baseline historical club DNA (`formation` / `tactics`).
 * NEVER leaks a secret matchday switch or unplayed pre-kickoff tweak!
 */
export function getClubScoutedSetup(club: any, fallbackBalanced = false): { setup: TacticalSetup; fromLastMatch: boolean } {
  const last = club?.last_match_setup;
  if (last && typeof last.formation === 'string' && FORMATIONS[last.formation]) {
    return {
      setup: {
        formation: last.formation,
        mentality: Number(last.mentality ?? 0),
        pressing: Number(last.pressing ?? 1),
        tempo: Number(last.tempo ?? 1),
        width: Number(last.width ?? 1),
      },
      fromLastMatch: true,
    };
  }
  if (fallbackBalanced) {
    return {
      setup: { formation: '4-3-3', mentality: 0, pressing: 1, tempo: 1, width: 1 },
      fromLastMatch: false,
    };
  }
  const t = club?.tactics || { mentality: 0, pressing: 1, tempo: 1, width: 1 };
  return {
    setup: {
      formation: club?.formation || '4-3-3',
      mentality: Number(t.mentality ?? 0),
      pressing: Number(t.pressing ?? 1),
      tempo: Number(t.tempo ?? 1),
      width: Number(t.width ?? 1),
    },
    fromLastMatch: false,
  };
}

export function getPresetById(id: string): TacticalPreset {
  return TACTICAL_PRESETS.find((p) => p.id === id) || TACTICAL_PRESETS[4];
}

/**
 * Evaluates how well a squad fits a given formation (average best-11 posFit * OVR).
 */
export function scoreFormationFit(squad: any[], formation: string): number {
  const slots = FORMATIONS[formation];
  if (!slots || !squad.length) return 0;
  const avail = squad.filter((p) => !p.retired && !p.injured_days);
  if (avail.length < 11) return 0;
  const used = new Set<number>();
  let total = 0;
  for (const sl of slots) {
    let bestP: any = null;
    let bestVal = -1;
    for (const p of avail) {
      if (used.has(p.player_id)) continue;
      const val = Number(p.ovr || 65) * posFit(p.pos, sl.pos, p.secondary_positions);
      if (val > bestVal) {
        bestVal = val;
        bestP = p;
      }
    }
    if (bestP) {
      used.add(bestP.player_id);
      total += bestVal;
    }
  }
  return total / 11;
}

/**
 * Smart Pre-Match Tactical Planner (used for Opponent AI & Beginner Mode AI):
 * - Consults RL-trained counter-tactical policy based on relative squad strength, venue, & opponent style
 * - Blends gracefully with club tactical DNA (so clubs keep real identity while still countering!)
 * - Computes smart rotation level (`0 = full strength`, `1 = light rotation`, `2 = cup rotation`)
 *   based on competition importance & upcoming fixture congestion!
 */
export function prepareAiMatchPlan(params: {
  mySquad: any[];
  myClub: any;
  oppSetup: TacticalSetup;
  myXiOvr: number;
  oppXiOvr: number;
  isHome: boolean;
  competition: string;
  roundNum: number;
  isKnockout: boolean;
  daysToNextMatch: number;
  respectUserFormation?: boolean;
  fastMode?: boolean;
}): { setup: TacticalSetup; rotationLevel: 0 | 1 | 2; surpriseSwitched: boolean; planSummary: string } {
  const {
    mySquad, myClub, oppSetup, myXiOvr, oppXiOvr, isHome,
    competition, roundNum, isKnockout, daysToNextMatch, respectUserFormation, fastMode,
  } = params;

  const strBucket = classifyStrengthBucket(myXiOvr - oppXiOvr);
  const oppStyle = classifyOppStyle(oppSetup);
  const key = `${strBucket}|${isHome ? 'home' : 'away'}|${oppStyle}`;
  const presetId = RL_PREMATCH_POLICY[key] || 'balanced';
  const preset = getPresetById(presetId);

  const baseForm = myClub?.formation || '4-3-3';
  let chosenForm = baseForm;
  let surpriseSwitched = false;

  // Choose formation: respect player's formation in Beginner Mode; for AI clubs, adapt to RL counter-formation
  // when squad fits well, plus occasional realistic matchday surprise variation in big matches!
  if (!respectUserFormation) {
    const bigMatch = isKnockout || competition === 'UCL' || Math.abs(myXiOvr - oppXiOvr) <= 3.5;
    const surpriseRoll = Math.random();
    if (fastMode) {
      // O(1) lightweight formation adaptation for high-volume background AI-vs-AI fixtures
      if (bigMatch && surpriseRoll < 0.12) {
        chosenForm = preset.preferredFormations[0] || baseForm;
      } else if (!isHome && oppXiOvr >= myXiOvr + 4.0 && surpriseRoll < 0.14) {
        chosenForm = '5-3-2';
      }
      surpriseSwitched = chosenForm !== baseForm;
    } else {
      const baseFit = scoreFormationFit(mySquad, baseForm);
      const loyaltyBonus = bigMatch && surpriseRoll < 0.24 ? 0.9 : surpriseRoll < 0.12 ? 1.1 : 2.1;
      let bestForm = baseForm;
      let bestScore = baseFit + loyaltyBonus;
      for (const cand of preset.preferredFormations) {
        const fScore = scoreFormationFit(mySquad, cand) + 1.0;
        if (fScore > bestScore) {
          bestScore = fScore;
          bestForm = cand;
        }
      }
      // Underdogs away against giants may surprise with a compact 5-3-2 / 4-1-4-1 if squad fits!
      if (bestForm === baseForm && !isHome && oppXiOvr >= myXiOvr + 4.0 && surpriseRoll < 0.18) {
        for (const defCand of ['5-3-2', '4-1-4-1']) {
          if (defCand === baseForm) continue;
          if (scoreFormationFit(mySquad, defCand) >= baseFit - 1.0) {
            bestForm = defCand;
            break;
          }
        }
      }
      chosenForm = bestForm;
      surpriseSwitched = chosenForm !== baseForm;
    }
  }

  // In Beginner Mode, gently blend player's tactical preferences with RL counter-advice (preserving player agency while boosting win rate!)
  const userTac = myClub?.tactics || { mentality: 0, pressing: 1, tempo: 1, width: 1 };
  let mentality = preset.mentality;
  let pressing = preset.pressing;
  let tempo = preset.tempo;
  let width = preset.width;

  if (respectUserFormation) {
    mentality = Math.max(-2, Math.min(2, Math.round(Number(userTac.mentality ?? 0) * 0.55 + preset.mentality * 0.45)));
    pressing = preset.pressing;
    tempo = preset.tempo;
    width = preset.width;
  }

  // Schedule-aware squad rotation: rest key players in early domestic cups or congested weeks against clearly weaker opponents!
  const isEarlyCup = (competition === 'CUP' || competition === 'LCUP') && roundNum <= 2;
  const isFinalOrEuroKo = (competition === 'UCL' && roundNum >= 7) || (isKnockout && roundNum >= 4);
  let rotationLevel: 0 | 1 | 2 = 0;
  if (!isFinalOrEuroKo) {
    if (isEarlyCup && (daysToNextMatch <= 4 || myXiOvr >= oppXiOvr + 3)) {
      rotationLevel = 2;
    } else if (daysToNextMatch <= 3 && myXiOvr >= oppXiOvr + 4) {
      rotationLevel = 1;
    }
  }

  const planSummary = `赛前针对部署「${preset.label}」（${chosenForm}${surpriseSwitched ? ' · 临场变阵' : ''}${rotationLevel === 2 ? ' · 战略轮换' : rotationLevel === 1 ? ' · 轻度轮换' : ''}）`;
  return {
    setup: { formation: chosenForm, mentality, pressing, tempo, width },
    rotationLevel,
    surpriseSwitched,
    planSummary,
  };
}

/**
 * Selects optimal RL-learned in-match managerial action for live 2D matches.
 */
export function selectRlInMatchAction(
  minute: number,
  extraTime: boolean,
  aggDiff: number,
  myReds: number,
  oppReds: number
): InMatchActionId {
  const phase = classifyMinutePhase(minute, extraTime);
  const diffB = classifyDiffBucket(aggDiff);
  const manB = classifyManBucket(myReds, oppReds);
  return RL_INMATCH_POLICY[`${phase}|${diffB}|${manB}`] || 'hold_steady';
}

/**
 * Computes formation-slot & tactical-DNA transfer fit score for an AI buyer club.
 * Ensures e.g. a 3-5-2 club buys CB/ST/CM (not unneeded LW/RW), and a high-press club values PAC/PHY while possession clubs value PAS/DRI.
 */
export function findClubFormationNeed(
  club: any,
  seniorSquad: any[],
  season: number
): { neededPositions: string[]; weakestOvr: number; xiAvg: number } {
  const form = club?.formation || '4-3-3';
  const slots = FORMATIONS[form] || FORMATIONS['4-3-3'];
  const xiAvg = seniorSquad.length >= 11
    ? seniorSquad.slice(0, 11).reduce((s, p) => s + p.ovr, 0) / 11
    : Math.max(66, Number(club?.reputation || 72) - 4);

  // Assign best current players to each slot of the club's actual formation!
  const used = new Set<number>();
  const slotNeeds: Array<{ pos: string; score: number; curOvr: number }> = [];

  for (const sl of slots) {
    let bestP: any = null;
    let bestEff = -1;
    for (const p of seniorSquad) {
      if (used.has(p.player_id)) continue;
      const eff = Number(p.ovr || 65) * posFit(p.pos, sl.pos, p.secondary_positions);
      if (eff > bestEff) {
        bestEff = eff;
        bestP = p;
      }
    }
    if (bestP) used.add(bestP.player_id);
    const curOvr = bestP ? bestEff : xiAvg - 12;
    const age = bestP ? season - Number(bestP.birth_year || season - 25) : 32;
    const ageUrgency = age >= 32 ? (age - 31) * 2.5 : 0;
    const depthAtPos = seniorSquad.filter((p) => p.pos === sl.pos || (Array.isArray(p.secondary_positions) && p.secondary_positions.includes(sl.pos))).length;
    const depthUrgency = depthAtPos < 2 ? 4.5 : 0;
    const urgency = (xiAvg - curOvr) + ageUrgency + depthUrgency + Math.random() * 2.5;
    slotNeeds.push({ pos: sl.pos, score: urgency, curOvr });
  }

  slotNeeds.sort((a, b) => b.score - a.score);
  const topNeeds = Array.from(new Set(slotNeeds.slice(0, 3).map((x) => x.pos)));
  return {
    neededPositions: topNeeds,
    weakestOvr: slotNeeds[0]?.curOvr ?? (xiAvg - 4),
    xiAvg,
  };
}

/** Style-DNA attribute affinity bonus (0..8 pts) so AI clubs sign players fitting their tactical philosophy! */
export function calcTacticalStyleAffinity(club: any, p: any): number {
  const tac = club?.tactics || { mentality: 0, pressing: 1, tempo: 1, width: 1 };
  const pac = Number(p.pac ?? p.ovr ?? 70);
  const sho = Number(p.sho ?? p.ovr ?? 70);
  const pas = Number(p.pas ?? p.ovr ?? 70);
  const dri = Number(p.dri ?? p.ovr ?? 70);
  const def = Number(p.def ?? p.ovr ?? 70);
  const phy = Number(p.phy ?? p.ovr ?? 70);

  let score = 0;
  if (tac.pressing === 2) score += ((pac + phy) / 2 - 70) * 0.14;
  if (tac.tempo === 0) score += ((pas + dri) / 2 - 70) * 0.16;
  else if (tac.tempo === 2) score += ((pac + sho) / 2 - 70) * 0.13;
  if (tac.mentality <= -1) score += ((def + phy) / 2 - 70) * 0.12;
  if (tac.width === 2 && ['LW', 'RW', 'LB', 'RB'].includes(p.pos)) score += 2.2;
  return Math.max(-4, Math.min(8, score));
}

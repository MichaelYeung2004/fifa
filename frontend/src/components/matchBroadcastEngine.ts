import { shortPlayerName } from '../api';

export interface BroadcastPlayer {
  player_id: number;
  name: string;
  pos: string;
  slot_pos?: string;
  slot_label?: string;
  base_x?: number;
  base_y?: number;
  x: number;
  y: number;
  ovr: number;
  stamina: number;
  shirt_num: number;
  yellow?: number;
  red?: number;
}

export interface PlayPhase {
  kind: 'intercept' | 'carry' | 'pass' | 'shot' | 'hold' | 'foul' | 'kickoff_reset';
  fromId: number;
  toId?: number;
  toX: number;
  toY: number;
  duration: number; // match-seconds (60 match-sec = 1 match minute)
  loft: number; // 0..1 aerial arc
  outcome?: 'goal' | 'saved' | 'corner' | 'missed' | 'foul' | 'yellow' | 'red';
  foulerId?: number;
}

interface SimPlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  diveTimer: number;
  diveTargetY: number;
}

export interface BroadcastSimState {
  players: Record<number, SimPlayerState>;
  ball: {
    x: number;
    y: number;
    z: number;
    spin: number;
    carrierId: number | null;
    possSide: 'home' | 'away';
    inFlight: boolean;
  };
  ballTrail: Array<{ x: number; y: number; z: number; alpha: number }>;
  passHint: { x0: number; y0: number; x1: number; y1: number; alpha: number; isShot: boolean } | null;
  goalRipple: { side: 'left' | 'right'; timer: number; y: number } | null;
  fxRing: { x: number; y: number; timer: number; maxTime: number; color: string; label?: string } | null;
  script: PlayPhase[];
  phaseIdx: number;
  phaseElapsed: number;
  phaseStartX: number;
  phaseStartY: number;
  lastScriptMinute: number;
  timeSec: number;
  matchTimeSec: number;
}

export function createBroadcastSimState(): BroadcastSimState {
  return {
    players: {},
    ball: { x: 50, y: 50, z: 0, spin: 0, carrierId: null, possSide: 'home', inFlight: false },
    ballTrail: [],
    passHint: null,
    goalRipple: null,
    fxRing: null,
    script: [],
    phaseIdx: 0,
    phaseElapsed: 0,
    phaseStartX: 50,
    phaseStartY: 50,
    lastScriptMinute: -1,
    timeSec: 0,
    matchTimeSec: 0,
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(0.0001, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function getSlotPos(p: BroadcastPlayer): string {
  return p.slot_pos || p.slot_label || p.pos || 'CM';
}

function isDefender(slot: string): boolean {
  return slot === 'CB' || slot === 'LB' || slot === 'RB' || slot === 'LWB' || slot === 'RWB';
}

function isMidfielder(slot: string): boolean {
  return slot === 'DM' || slot === 'CM' || slot === 'AM';
}

function isAttacker(slot: string): boolean {
  return slot === 'LW' || slot === 'RW' || slot === 'LM' || slot === 'RM' || slot === 'ST';
}

function baseCoords(p: BroadcastPlayer, isAway: boolean): { bx: number; by: number } {
  if (typeof p.base_x === 'number' && typeof p.base_y === 'number') {
    return { bx: p.base_x, by: p.base_y };
  }
  return { bx: isAway ? 100 - p.x : p.x, by: p.y };
}

function kickoffCoords(p: BroadcastPlayer, isAway: boolean): { x: number; y: number } {
  const slot = getSlotPos(p);
  if (slot === 'GK') return { x: isAway ? 94.5 : 5.5, y: 50 };
  const { bx, by } = baseCoords(p, isAway);
  // Compress strictly into own half for realistic kickoff alignment
  const ownX = isAway ? 52.5 + (bx - 12) * 0.43 : 47.5 - (88 - bx) * 0.43;
  return {
    x: isAway ? clamp(ownX, 52.5, 90) : clamp(ownX, 10, 47.5),
    y: clamp(by, 14, 86),
  };
}

function ensurePlayersInitialized(st: any, sim: BroadcastSimState): void {
  const isInitial = Number(st.minute ?? 0) === 0;
  for (const [sideArr, awayFlag] of [
    [st.home?.players || [], false],
    [st.away?.players || [], true],
  ] as Array<[BroadcastPlayer[], boolean]>) {
    for (const p of sideArr) {
      if (!sim.players[p.player_id]) {
        const init = isInitial ? kickoffCoords(p, awayFlag) : baseCoords(p, awayFlag);
        sim.players[p.player_id] = {
          x: 'x' in init ? init.x : init.bx,
          y: 'y' in init ? init.y : init.by,
          vx: 0,
          vy: 0,
          angle: awayFlag ? Math.PI : 0,
          diveTimer: 0,
          diveTargetY: 50,
        };
      }
    }
  }
}

function getLivePos(sim: BroadcastSimState, p: BroadcastPlayer, isAway: boolean): { x: number; y: number } {
  const sp = sim.players[p.player_id];
  if (sp) return { x: sp.x, y: sp.y };
  const b = baseCoords(p, isAway);
  return { x: b.bx, y: b.by };
}

/**
 * Picks a realistic pass receiver using football geometry:
 * favors open teammates within realistic pass range (10..34 units),
 * advancing play or switching wings naturally without repeating the same passer.
 */
function pickRealisticReceiver(
  from: BroadcastPlayer,
  fromPos: { x: number; y: number },
  attPlayers: BroadcastPlayer[],
  defPlayers: BroadcastPlayer[],
  sim: BroadcastSimState,
  isAway: boolean,
  recentIds: Set<number>,
  tempo: number,
  wantForward: boolean
): BroadcastPlayer {
  const dir = isAway ? -1 : 1;
  let best: BroadcastPlayer | null = null;
  let bestScore = -1e9;

  for (const cand of attPlayers) {
    if (cand.player_id === from.player_id) continue;
    const slot = getSlotPos(cand);
    const cp = getLivePos(sim, cand, isAway);
    const dist = Math.hypot(cp.x - fromPos.x, cp.y - fromPos.y);
    if (dist < 6 || dist > 48) continue;

    // Distance to nearest opponent (openness!)
    let minDefDist = 99;
    for (const d of defPlayers) {
      const dp = getLivePos(sim, d, !isAway);
      const dd = Math.hypot(dp.x - cp.x, dp.y - cp.y);
      if (dd < minDefDist) minDefDist = dd;
    }

    const prog = (cp.x - fromPos.x) * dir; // positive = forward toward opponent goal
    let score = 0;

    // Ideal pass distance sweet spot: 12..28 units
    score += dist >= 10 && dist <= 30 ? 18 : dist < 10 ? 4 : 8;
    // Openness bonus (avoid heavily marked players)
    score += Math.min(18, minDefDist * 1.4);
    // Forward progression vs patient circulation
    if (wantForward) {
      score += prog > 2 ? Math.min(24, prog * 0.95) : prog * 0.5;
    } else if (tempo === 2) {
      score += prog > 4 ? Math.min(22, prog * 0.85) : -4;
    } else if (tempo === 0) {
      score += prog > -6 && prog < 22 ? 12 : 2;
    } else {
      score += prog > 0 ? Math.min(16, prog * 0.65) : -2;
    }

    // Avoid passing back to GK unless deep in own third
    if (slot === 'GK') {
      const inOwnThird = isAway ? fromPos.x > 68 : fromPos.x < 32;
      score += inOwnThird ? -8 : -40;
    }
    // Encourage natural variety (don't ping-pong same two players endlessly)
    if (recentIds.has(cand.player_id)) score -= 18;
    // Slight lateral switch appeal when ball is near a touchline
    if (Math.abs(fromPos.y - 50) > 26 && Math.abs(cp.y - fromPos.y) > 22) score += 7;

    score += Math.random() * 6;
    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  return best || attPlayers.find((p) => p.player_id !== from.player_id && getSlotPos(p) !== 'GK') || from;
}

/**
 * Generates a spatially continuous 60-match-second play sequence from the CURRENT live ball position.
 * Zero ball teleportation: turnovers happen via interception at live ball coordinates,
 * and every pass/dribble progresses naturally through the team's tactical shape.
 */
export function buildMinuteChoreography(st: any, sim: BroadcastSimState): void {
  ensurePlayersInitialized(st, sim);

  const minute = Number(st.minute ?? 0);
  const tickKey = Number(st.total_ticks ?? minute);
  const lp = st.last_play || {};
  const newPossSide: 'home' | 'away' = lp.poss_side === 'away' ? 'away' : 'home';
  const isAway = newPossSide === 'away';
  const dir = isAway ? -1 : 1;
  const attPlayers: BroadcastPlayer[] = (isAway ? st.away?.players : st.home?.players) || [];
  const defPlayers: BroadcastPlayer[] = (isAway ? st.home?.players : st.away?.players) || [];
  const attTeam = isAway ? st.away : st.home;

  if (!attPlayers.length) {
    sim.script = [];
    sim.phaseIdx = 0;
    sim.phaseElapsed = 0;
    sim.lastScriptMinute = tickKey;
    return;
  }

  const byId = new Map<number, BroadcastPlayer>();
  attPlayers.forEach((p) => byId.set(p.player_id, p));
  defPlayers.forEach((p) => byId.set(p.player_id, p));

  const phases: PlayPhase[] = [];

  // Minute 0 kickoff sequence (from center spot 50,50 -> CM -> CB -> wing/mid)
  if (minute === 0) {
    sim.ball.x = 50;
    sim.ball.y = 50;
    sim.ball.z = 0;
    sim.ball.possSide = 'home';
    const homeArr: BroadcastPlayer[] = st.home?.players || attPlayers;
    const stP = homeArr.find((p) => getSlotPos(p) === 'ST') || homeArr[homeArr.length - 1];
    const dmP = homeArr.find((p) => getSlotPos(p) === 'DM' || getSlotPos(p) === 'CM') || homeArr[5] || homeArr[0];
    const cbP = homeArr.find((p) => getSlotPos(p) === 'CB') || homeArr[2] || homeArr[0];
    const wideP = homeArr.find((p) => ['RB', 'LB', 'RW', 'LW'].includes(getSlotPos(p))) || homeArr[4] || homeArr[0];

    if (stP && sim.players[stP.player_id]) {
      sim.players[stP.player_id].x = 49.0;
      sim.players[stP.player_id].y = 50;
    }
    sim.ball.carrierId = stP?.player_id || null;

    if (stP && dmP && cbP && wideP) {
      phases.push(
        { kind: 'hold', fromId: stP.player_id, toX: 50, toY: 50, duration: 1.0, loft: 0 },
        { kind: 'pass', fromId: stP.player_id, toId: dmP.player_id, toX: 39, toY: 48, duration: 2.0, loft: 0.03 },
        { kind: 'carry', fromId: dmP.player_id, toX: 43, toY: 43, duration: 2.2, loft: 0 },
        { kind: 'pass', fromId: dmP.player_id, toId: cbP.player_id, toX: 33, toY: 34, duration: 2.1, loft: 0.04 },
        { kind: 'carry', fromId: cbP.player_id, toX: 42, toY: 31, duration: 2.6, loft: 0 },
        { kind: 'pass', fromId: cbP.player_id, toId: wideP.player_id, toX: 56, toY: 18, duration: 2.8, loft: 0.24 },
        { kind: 'carry', fromId: wideP.player_id, toX: 67, toY: 21, duration: 3.0, loft: 0 },
        { kind: 'pass', fromId: wideP.player_id, toId: dmP.player_id, toX: 58, toY: 44, duration: 2.4, loft: 0.06 },
        { kind: 'carry', fromId: dmP.player_id, toX: 66, toY: 46, duration: 2.6, loft: 0 }
      );
    }
    sim.script = phases;
    sim.phaseIdx = 0;
    sim.phaseElapsed = 0;
    sim.phaseStartX = 50;
    sim.phaseStartY = 50;
    sim.lastScriptMinute = 0;
    return;
  }

  // Determine spatially continuous starter on attPlayers (NO teleportation or mid-stride hitch!)
  const prevPoss = sim.ball.possSide;
  const eventType: string = lp.event_type || 'buildup';
  const curPhaseNow = sim.script[sim.phaseIdx];
  // NEVER interrupt an active same-side open-play buildup sequence or post-goal reset on routine minute boundaries!
  if (
    prevPoss === newPossSide &&
    eventType === 'buildup' &&
    curPhaseNow &&
    !(curPhaseNow.kind === 'hold' && curPhaseNow.outcome === 'goal')
  ) {
    sim.lastScriptMinute = tickKey;
    return;
  }
  if (curPhaseNow && (curPhaseNow.kind === 'kickoff_reset' || (curPhaseNow.kind === 'hold' && curPhaseNow.outcome === 'goal')) && eventType === 'buildup') {
    sim.lastScriptMinute = tickKey;
    return;
  }

  const ballNow = { x: clamp(sim.ball.x, 6, 94), y: clamp(sim.ball.y, 8, 92) };
  let starter: BroadcastPlayer | null = null;

  if (prevPoss === newPossSide && sim.ball.carrierId && attPlayers.some((p) => p.player_id === sim.ball.carrierId)) {
    starter = byId.get(sim.ball.carrierId) || null;
  }
  if (!starter) {
    // Pick nearest outfield player on the possessing team to win/collect the live ball
    let bestD = 1e9;
    for (const p of attPlayers) {
      if (getSlotPos(p) === 'GK') continue;
      const pp = getLivePos(sim, p, isAway);
      const d = Math.hypot(pp.x - ballNow.x, pp.y - ballNow.y);
      if (d < bestD) {
        bestD = d;
        starter = p;
      }
    }
    starter = starter || attPlayers[0];
  }

  sim.ball.possSide = newPossSide;
  const tempo = attTeam?.tempo ?? 1;

  // If turnover occurred, add a crisp interception/collection step right at the live ball!
  let curP = starter;
  let curPos = { x: ballNow.x, y: ballNow.y };

  if (prevPoss !== newPossSide) {
    const startSp = sim.players[curP.player_id];
    const interceptDist = startSp ? Math.hypot(startSp.x - curPos.x, startSp.y - curPos.y) : 4;
    const interDur = clamp(interceptDist / 7.0 + 0.9, 1.4, 3.4);
    const nextX = clamp(curPos.x + dir * 4.5, 8, 92);
    const nextY = clamp(curPos.y + (50 - curPos.y) * 0.14, 10, 90);
    phases.push({
      kind: 'intercept',
      fromId: curP.player_id,
      toX: nextX,
      toY: nextY,
      duration: interDur,
      loft: 0,
    });
    curPos = { x: nextX, y: nextY };
  }

  const shooter = lp.shooter_id ? byId.get(lp.shooter_id) || null : null;
  const assister = lp.assister_id && lp.assister_id !== lp.shooter_id ? byId.get(lp.assister_id) || null : null;
  const isShotEvent =
    eventType === 'goal' || eventType === 'shot_saved' || eventType === 'corner' || eventType === 'shot_missed';

  const calcCarryDur = (x0: number, y0: number, x1: number, y1: number) =>
    clamp(Math.hypot(x1 - x0, y1 - y0) / 5.4, 1.2, 3.8);

  if (isShotEvent && shooter) {
    // Build smoothly from CURRENT ball position into final third -> assister -> shooter -> shot!
    const distToOppGoal = isAway ? curPos.x : 100 - curPos.x;
    const recent = new Set<number>([curP.player_id, shooter.player_id]);
    if (assister) recent.add(assister.player_id);

    // If still in own half, play a crisp progressive build-up pass first
    if (distToOppGoal > 52) {
      const midLink = pickRealisticReceiver(curP, curPos, attPlayers, defPlayers, sim, isAway, recent, tempo, true);
      if (midLink.player_id !== curP.player_id) {
        const mPos = getLivePos(sim, midLink, isAway);
        const cX = clamp(curPos.x + dir * 6.5, 10, 90);
        const cY = clamp(curPos.y + (mPos.y - curPos.y) * 0.12, 10, 90);
        const destX = clamp(cX + dir * 20, 26, 74);
        const destY = clamp(mPos.y, 16, 84);
        const pDur = clamp(Math.hypot(destX - cX, destY - cY) / 26, 1.4, 3.2);
        phases.push(
          { kind: 'carry', fromId: curP.player_id, toX: cX, toY: cY, duration: calcCarryDur(curPos.x, curPos.y, cX, cY), loft: 0 },
          { kind: 'pass', fromId: curP.player_id, toId: midLink.player_id, toX: destX, toY: destY, duration: pDur, loft: pDur > 2.4 ? 0.22 : 0.05 }
        );
        curP = midLink;
        curPos = { x: destX, y: destY };
      }
    }

    // Pass to assister in final third (smoothly advancing from their actual live zone — no cross-pitch teleport!)
    const creator = assister || pickRealisticReceiver(curP, curPos, attPlayers, defPlayers, sim, isAway, new Set([curP.player_id, shooter.player_id]), tempo, true);
    if (creator && creator.player_id !== curP.player_id && creator.player_id !== shooter.player_id) {
      const cLive = getLivePos(sim, creator, isAway);
      const cX = clamp(curPos.x + dir * 5.5, 14, 86);
      const cY = curPos.y;
      const desiredAx = isAway ? clamp(Math.min(cX - 10, 28), 18, 38) : clamp(Math.max(cX + 10, 72), 62, 82);
      const aX = clamp(lerp(cLive.x, desiredAx, 0.58), 16, 84);
      const aY = clamp(lerp(cLive.y, curPos.y, 0.25), 14, 86);
      const pDur = clamp(Math.hypot(aX - cX, aY - cY) / 26, 1.3, 3.0);
      phases.push(
        { kind: 'carry', fromId: curP.player_id, toX: cX, toY: cY, duration: calcCarryDur(curPos.x, curPos.y, cX, cY), loft: 0 },
        { kind: 'pass', fromId: curP.player_id, toId: creator.player_id, toX: aX, toY: aY, duration: pDur, loft: pDur > 2.3 ? 0.20 : 0.05 }
      );
      curP = creator;
      curPos = { x: aX, y: aY };
    }

    // Key pass into the box for shooter (anchored near shooter's live lane!)
    const shLive = getLivePos(sim, shooter, isAway);
    const shootX = isAway ? clamp(lerp(shLive.x, 15.5, 0.72), 12.5, 22) : clamp(lerp(shLive.x, 84.5, 0.72), 78, 87.5);
    const shootY = clamp(lerp(shLive.y, 50, 0.45) + (Math.random() - 0.5) * 10, 32, 68);
    if (curP.player_id !== shooter.player_id) {
      const carryToX = clamp(curPos.x + dir * 5.5, 14, 86);
      const carryToY = clamp(curPos.y + (50 - curPos.y) * 0.18, 16, 84);
      const keyDur = clamp(Math.hypot(shootX - carryToX, shootY - carryToY) / 27, 1.2, 2.8);
      phases.push(
        { kind: 'carry', fromId: curP.player_id, toX: carryToX, toY: carryToY, duration: calcCarryDur(curPos.x, curPos.y, carryToX, carryToY), loft: 0 },
        { kind: 'pass', fromId: curP.player_id, toId: shooter.player_id, toX: shootX, toY: shootY, duration: keyDur, loft: 0.10 }
      );
    }

    // Shooter controls & strikes immediately in stride!
    const touchX = clamp(shootX + dir * 3.2, 10, 90);
    const touchY = clamp(shootY + (50 - shootY) * 0.15, 34, 66);
    const goalY = typeof lp.goal_y === 'number' ? lp.goal_y : 50;
    phases.push({ kind: 'carry', fromId: shooter.player_id, toX: touchX, toY: touchY, duration: 1.3, loft: 0 });

    const defGk = defPlayers.find((p) => getSlotPos(p) === 'GK');
    const defOut = defPlayers.find((p) => getSlotPos(p) === 'CB' || getSlotPos(p) === 'LB' || getSlotPos(p) === 'RB') || defPlayers[0];

    if (eventType === 'goal') {
      const gx = isAway ? 0.8 : 99.2;
      const gy = clamp(goalY, 43.4, 56.6);
      phases.push(
        { kind: 'shot', fromId: shooter.player_id, toX: gx, toY: gy, duration: 2.0, loft: 0.32, outcome: 'goal' },
        { kind: 'hold', fromId: shooter.player_id, toX: gx, toY: gy, duration: 3.6, loft: 0, outcome: 'goal' }
      );
    } else if (eventType === 'shot_saved' || eventType === 'corner') {
      const sx = isAway ? 4.2 : 95.8;
      const sy = clamp(goalY, 43.8, 56.2);
      phases.push({
        kind: 'shot',
        fromId: shooter.player_id,
        toId: defGk?.player_id,
        toX: sx,
        toY: sy,
        duration: 2.0,
        loft: 0.28,
        outcome: eventType === 'corner' ? 'corner' : 'saved',
      });
      if (eventType === 'corner') {
        const cy = sy < 50 ? 2.4 : 97.6;
        const cornerX = isAway ? 1.8 : 98.2;
        const taker = assister || attPlayers.find((p) => ['LW', 'RW', 'AM', 'CM'].includes(getSlotPos(p))) || shooter;
        const targetMan = attPlayers.find((p) => p.player_id !== taker.player_id && ['ST', 'CB'].includes(getSlotPos(p))) || shooter;
        const boxX = isAway ? 14 : 86;
        const boxY = clamp(50 + (Math.random() - 0.5) * 18, 38, 62);
        // Quick corner setup (2.4s) -> whip inswinging cross -> immediate continuation!
        phases.push(
          { kind: 'pass', fromId: defGk?.player_id || shooter.player_id, toX: cornerX, toY: cy, duration: 1.8, loft: 0.2 },
          { kind: 'hold', fromId: taker.player_id, toX: cornerX, toY: cy, duration: 2.4, loft: 0 },
          { kind: 'pass', fromId: taker.player_id, toId: targetMan.player_id, toX: boxX, toY: boxY, duration: 2.5, loft: 0.45 },
          { kind: 'carry', fromId: targetMan.player_id, toX: clamp(boxX - dir * 5, 12, 88), toY: clamp(boxY + 5, 20, 80), duration: 2.0, loft: 0 }
        );
      } else {
        // Quick GK hold (2.2s) -> immediate distribution pass out to defender/midfielder -> keep playing!
        const distX = isAway ? 24 : 76;
        const distY = sy < 50 ? 22 : 78;
        phases.push(
          { kind: 'hold', fromId: defGk?.player_id || shooter.player_id, toX: isAway ? 6.0 : 94.0, toY: sy, duration: 2.2, loft: 0 },
          { kind: 'pass', fromId: defGk?.player_id || shooter.player_id, toId: defOut?.player_id, toX: distX, toY: distY, duration: 2.2, loft: 0.16 }
        );
      }
    } else {
      const missY = goalY < 50 ? 37.2 : 62.8;
      const gkX = isAway ? 5.5 : 94.5;
      const distX = isAway ? 24 : 76;
      const distY = missY < 50 ? 24 : 76;
      // Quick goal kick reset (2.2s) -> immediate distribution into open play!
      phases.push(
        { kind: 'shot', fromId: shooter.player_id, toX: isAway ? 0.6 : 99.4, toY: missY, duration: 2.2, loft: 0.42, outcome: 'missed' },
        { kind: 'hold', fromId: defGk?.player_id || shooter.player_id, toX: gkX, toY: 50, duration: 2.2, loft: 0 },
        { kind: 'pass', fromId: defGk?.player_id || shooter.player_id, toId: defOut?.player_id, toX: distX, toY: distY, duration: 2.2, loft: 0.14 }
      );
    }
  } else if (eventType === 'foul' || eventType === 'yellow' || eventType === 'red') {
    const cX = clamp(curPos.x + dir * 6.5, 14, 86);
    const cY = curPos.y;
    const fx = clamp(cX + dir * 10, 22, 78);
    const fy = clamp(curPos.y + (Math.random() - 0.5) * 14, 16, 84);
    const rcv = pickRealisticReceiver(curP, curPos, attPlayers, defPlayers, sim, isAway, new Set([curP.player_id]), tempo, true);
    const passToX = clamp(fx - dir * 5, 16, 84);
    const pDur = clamp(Math.hypot(passToX - cX, fy - cY) / 25, 1.4, 2.8);
    // Crisp, short free-kick pause (2.8s normal foul / 4.0s yellow or red card), then IMMEDIATELY take the free kick!
    const foulWait = eventType === 'foul' ? 2.8 : 4.0;
    const fkTarget = pickRealisticReceiver(rcv, { x: fx, y: fy }, attPlayers, defPlayers, sim, isAway, new Set([rcv.player_id]), tempo, true);
    const fkPos = getLivePos(sim, fkTarget, isAway);
    const fkDestX = clamp(fx + dir * 16, 16, 86);
    const fkDestY = clamp(fkPos.y * 0.65 + fy * 0.35, 14, 86);
    const fkDist = Math.hypot(fkDestX - fx, fkDestY - fy);
    const fkPassDur = clamp(fkDist / 26, 1.5, 3.0);
    const fkCarryX = clamp(fkDestX + dir * 7.5, 12, 88);
    const fkCarryY = clamp(fkDestY + (50 - fkDestY) * 0.18, 12, 88);
    phases.push(
      { kind: 'carry', fromId: curP.player_id, toX: cX, toY: cY, duration: calcCarryDur(curPos.x, curPos.y, cX, cY), loft: 0 },
      { kind: 'pass', fromId: curP.player_id, toId: rcv.player_id, toX: passToX, toY: fy, duration: pDur, loft: 0.05 },
      { kind: 'carry', fromId: rcv.player_id, toX: fx, toY: fy, duration: calcCarryDur(passToX, fy, fx, fy), loft: 0 },
      {
        kind: 'foul',
        fromId: rcv.player_id,
        foulerId: lp.fouler_id || undefined,
        toX: fx,
        toY: fy,
        duration: foulWait,
        loft: 0,
        outcome: eventType as 'foul' | 'yellow' | 'red',
      },
      { kind: 'pass', fromId: rcv.player_id, toId: fkTarget.player_id, toX: fkDestX, toY: fkDestY, duration: fkPassDur, loft: fkDist > 22 ? 0.3 : 0.06 },
      { kind: 'carry', fromId: fkTarget.player_id, toX: fkCarryX, toY: fkCarryY, duration: calcCarryDur(fkDestX, fkDestY, fkCarryX, fkCarryY), loft: 0 }
    );
  } else {
    // Fluid reactive open-play build-up: generate 2 live steps at a time so passes ALWAYS target real current player positions!
    const recent = new Set<number>([curP.player_id]);
    for (let s = 0; s < 2; s++) {
      const inDeepFinal = isAway ? curPos.x < 28 : curPos.x > 72;
      const nextP = pickRealisticReceiver(curP, curPos, attPlayers, defPlayers, sim, isAway, recent, tempo, !inDeepFinal);
      recent.add(nextP.player_id);

      // Realistic dribble: advance in own/mid third; cut inside or recycle laterally when in final third
      const adv = inDeepFinal ? (Math.random() < 0.45 ? -2.5 : 3.0) : (tempo === 2 ? 8.5 : 6.0);
      const carryX = clamp(curPos.x + dir * adv, 14, 86);
      const carryY = clamp(curPos.y + (Math.random() - 0.5) * 9, 10, 90);

      const nextLive = getLivePos(sim, nextP, isAway);
      const targetX = clamp(nextLive.x + dir * (inDeepFinal ? 1.0 : 3.5), 14, 86);
      const targetY = clamp(nextLive.y + (Math.random() - 0.5) * 4, 10, 90);

      const passDist = Math.hypot(targetX - carryX, targetY - carryY);
      const passDur = clamp(passDist / 26, 1.2, 2.9);
      const carryDur = calcCarryDur(curPos.x, curPos.y, carryX, carryY);
      const loft = passDist > 26 ? clamp((passDist - 22) / 52, 0.14, 0.36) : 0.03;

      phases.push(
        { kind: 'carry', fromId: curP.player_id, toX: carryX, toY: carryY, duration: carryDur, loft: 0 },
        { kind: 'pass', fromId: curP.player_id, toId: nextP.player_id, toX: targetX, toY: targetY, duration: passDur, loft }
      );
      curP = nextP;
      curPos = { x: targetX, y: targetY };
    }
  }

  sim.script = phases;
  sim.phaseIdx = 0;
  sim.phaseElapsed = 0;
  sim.phaseStartX = sim.ball.x;
  sim.phaseStartY = sim.ball.y;
  sim.lastScriptMinute = tickKey;
}

/**
 * Computes cohesive 4-line defensive & attacking shape with true offside-line awareness,
 * realistic athlete running speeds, and disciplined pressing.
 */
/**
 * Appends a seamless FM-style continuation (dribble + realistic pass to an open teammate)
 * whenever the current minute's script finishes early, eliminating ALL end-of-minute freezing!
 */
function appendSeamlessContinuation(st: any, sim: BroadcastSimState): void {
  const isAway = sim.ball.possSide === 'away';
  const dir = isAway ? -1 : 1;
  const attPlayers: BroadcastPlayer[] = (isAway ? st.away?.players : st.home?.players) || [];
  const defPlayers: BroadcastPlayer[] = (isAway ? st.home?.players : st.away?.players) || [];
  if (attPlayers.length < 2) return;

  const tempo = (isAway ? st.away?.tempo : st.home?.tempo) ?? 1;
  const ballPos = { x: clamp(sim.ball.x, 8, 92), y: clamp(sim.ball.y, 10, 90) };
  let curP = attPlayers.find((p) => p.player_id === sim.ball.carrierId) || null;
  if (!curP) {
    let bestD = 1e9;
    for (const p of attPlayers) {
      if (getSlotPos(p) === 'GK') continue;
      const pp = getLivePos(sim, p, isAway);
      const d = Math.hypot(pp.x - ballPos.x, pp.y - ballPos.y);
      if (d < bestD) {
        bestD = d;
        curP = p;
      }
    }
  }
  if (!curP) return;

  const recent = new Set<number>([curP.player_id]);
  const lastPh = sim.script[sim.script.length - 1];
  if (lastPh?.fromId) recent.add(lastPh.fromId);

  const inFinalThird = isAway ? ballPos.x < 32 : ballPos.x > 68;
  // When already in the final third, naturally circulate/recycle laterally or back to midfield rather than running into the end line!
  const nextP = pickRealisticReceiver(curP, ballPos, attPlayers, defPlayers, sim, isAway, recent, tempo, !inFinalThird);
  const nextPos = getLivePos(sim, nextP, isAway);
  const leadX = clamp(nextPos.x + dir * (inFinalThird ? 1.2 : 3.8), 12, 88);
  const leadY = clamp(nextPos.y + (Math.random() - 0.5) * 5, 10, 90);
  const passDist = Math.hypot(leadX - ballPos.x, leadY - ballPos.y);
  const passDur = clamp(passDist / 26, 1.2, 2.9);
  const loft = passDist > 26 ? 0.30 : passDist > 16 ? 0.10 : 0.03;

  const carryAdv = inFinalThird ? (Math.random() < 0.5 ? -2.0 : 3.0) : 6.8;
  const carryX = clamp(leadX + dir * carryAdv, 12, 88);
  const carryY = clamp(leadY + (Math.random() - 0.5) * 8, 10, 90);
  const carryDist = Math.hypot(carryX - leadX, carryY - leadY);
  const carryDur = clamp(carryDist / 5.4, 1.2, 3.0);

  sim.script.push(
    { kind: 'pass', fromId: curP.player_id, toId: nextP.player_id, toX: leadX, toY: leadY, duration: passDur, loft },
    { kind: 'carry', fromId: nextP.player_id, toX: carryX, toY: carryY, duration: carryDur, loft: 0 }
  );
  // Keep script array bounded so memory never grows
  if (sim.script.length > 24 && sim.phaseIdx > 10) {
    const trim = sim.phaseIdx - 2;
    sim.script.splice(0, trim);
    sim.phaseIdx -= trim;
  }
}

/**
 * Single sub-stepped physics tick for FM-Classic 60fps continuous motion (zero stutter 1x..64x).
 */
function stepBroadcastSubTick(
  st: any,
  sim: BroadcastSimState,
  homePlayers: BroadcastPlayer[],
  awayPlayers: BroadcastPlayer[],
  allPlayers: Array<{ p: BroadcastPlayer; isAway: boolean }>,
  dtRealSub: number,
  simDtSub: number,
  isPlaying: boolean
): void {
  // Advance choreography script seamlessly (never stops dead at end of minute!)
  let activePhase: PlayPhase | null = sim.script[sim.phaseIdx] || null;
  if (isPlaying && !st.halftime && !st.finished && activePhase) {
    sim.phaseElapsed += simDtSub;

    // Immediately release next pass as soon as carrier arrives in stride (ZERO standing still at dribble endpoint!)
    if ((activePhase.kind === 'carry' || activePhase.kind === 'intercept') && sim.players[activePhase.fromId]) {
      const cSp = sim.players[activePhase.fromId];
      if (Math.hypot(cSp.x - activePhase.toX, cSp.y - activePhase.toY) < 1.5 && sim.phaseElapsed > 0.35) {
        sim.phaseElapsed = activePhase.duration;
      }
    }

    let safety = 0;
    while (activePhase && sim.phaseElapsed >= activePhase.duration && safety < 6) {
      safety++;
      // After brief goal celebration hold, transition to a clean kickoff reset so players jog back to their halves before restart!
      if (activePhase.kind === 'hold' && activePhase.outcome === 'goal') {
        sim.phaseElapsed = 0;
        const restartSide = sim.ball.possSide === 'home' ? 'away' : 'home';
        sim.ball.possSide = restartSide;
        sim.ball.x = 50;
        sim.ball.y = 50;
        sim.ball.z = 0;
        const restartArr = restartSide === 'home' ? homePlayers : awayPlayers;
        const kicker = restartArr.find((p) => getSlotPos(p) === 'ST') || restartArr[restartArr.length - 1];
        const midPartner = restartArr.find((p) => p.player_id !== kicker?.player_id && ['CM', 'DM', 'AM'].includes(getSlotPos(p))) || restartArr[0];
        sim.ball.carrierId = kicker?.player_id || null;
        sim.script = [
          { kind: 'kickoff_reset', fromId: kicker?.player_id || 0, toX: 50, toY: 50, duration: 3.2, loft: 0 },
          ...(kicker && midPartner
            ? [{ kind: 'pass' as const, fromId: kicker.player_id, toId: midPartner.player_id, toX: restartSide === 'home' ? 40 : 60, toY: 50, duration: 1.8, loft: 0.02 }]
            : []),
        ];
        sim.phaseIdx = 0;
        activePhase = sim.script[0];
        sim.phaseStartX = 50;
        sim.phaseStartY = 50;
        continue;
      }

      // If a GK save/goal-kick pass handed the ball to the defending team, flip possSide seamlessly!
      if (activePhase.toId) {
        const toOnHome = homePlayers.some((p) => p.player_id === activePhase!.toId);
        const toOnAway = awayPlayers.some((p) => p.player_id === activePhase!.toId);
        if (toOnHome) sim.ball.possSide = 'home';
        else if (toOnAway) sim.ball.possSide = 'away';
      }

      // If we reached the end of the minute's script during open play, immediately chain continuous FM-style play!
      if (sim.phaseIdx >= sim.script.length - 1) {
        appendSeamlessContinuation(st, sim);
        if (sim.phaseIdx >= sim.script.length - 1) {
          sim.phaseElapsed = activePhase.duration;
          break;
        }
      }

      sim.phaseElapsed -= activePhase.duration;

      if (activePhase.kind === 'shot') {
        if (activePhase.outcome === 'goal') {
          sim.goalRipple = { side: activePhase.toX > 50 ? 'right' : 'left', timer: 2.2, y: activePhase.toY };
          sim.fxRing = { x: activePhase.toX > 50 ? 97 : 3, y: activePhase.toY, timer: 1.8, maxTime: 1.8, color: '#FACC15', label: 'GOAL!' };
        } else if (activePhase.outcome === 'saved' || activePhase.outcome === 'corner') {
          sim.fxRing = { x: activePhase.toX, y: activePhase.toY, timer: 1.2, maxTime: 1.2, color: '#38BDF8', label: '扑救' };
        }
      }

      sim.phaseIdx += 1;
      activePhase = sim.script[sim.phaseIdx];
      sim.phaseStartX = sim.ball.x;
      sim.phaseStartY = sim.ball.y;

      if (activePhase.kind === 'foul') {
        const col = activePhase.outcome === 'red' ? '#EF4444' : activePhase.outcome === 'yellow' ? '#F59E0B' : '#CBD5E1';
        const lbl = activePhase.outcome === 'red' ? '红牌' : activePhase.outcome === 'yellow' ? '黄牌' : '犯规';
        sim.fxRing = { x: activePhase.toX, y: activePhase.toY, timer: 1.6, maxTime: 1.6, color: col, label: lbl };
      }

      if (activePhase.kind === 'shot') {
        const defSide = sim.ball.possSide === 'home' ? awayPlayers : homePlayers;
        const defGk = defSide.find((p) => getSlotPos(p) === 'GK');
        if (defGk && sim.players[defGk.player_id]) {
          sim.players[defGk.player_id].diveTimer = 1.0;
          sim.players[defGk.player_id].diveTargetY = clamp(activePhase.toY, 42, 58);
        }
      }
    }
  }

  // Update ball position
  sim.passHint = null;
  if (activePhase && !st.halftime && !st.finished) {
    const t = clamp(sim.phaseElapsed / Math.max(0.01, activePhase.duration), 0, 1);

    if (activePhase.kind === 'carry' || activePhase.kind === 'intercept') {
      const carrierSp = sim.players[activePhase.fromId];
      if (activePhase.kind === 'intercept' && carrierSp && Math.hypot(carrierSp.x - sim.ball.x, carrierSp.y - sim.ball.y) > 3.2) {
        sim.ball.inFlight = false;
        sim.ball.carrierId = null;
        sim.ball.z *= 0.8;
      } else {
        sim.ball.inFlight = false;
        sim.ball.carrierId = activePhase.fromId;
        if (carrierSp) {
          const targetBx = carrierSp.x + Math.cos(carrierSp.angle) * 1.25;
          const targetBy = carrierSp.y + Math.sin(carrierSp.angle) * 1.25;
          // Smoothly tether ball to carrier's feet so pickups never snap visually
          const tether = Math.min(1, dtRealSub * 22);
          sim.ball.x += (targetBx - sim.ball.x) * tether;
          sim.ball.y += (targetBy - sim.ball.y) * tether;
        }
        sim.ball.z = Math.abs(Math.sin(sim.timeSec * 12)) * 0.04;
      }
    } else if (activePhase.kind === 'pass' || activePhase.kind === 'shot') {
      sim.ball.inFlight = true;
      sim.ball.carrierId = null;
      let tx = activePhase.toX;
      let ty = activePhase.toY;
      if (activePhase.kind === 'pass' && activePhase.toId && sim.players[activePhase.toId]) {
        const rSp = sim.players[activePhase.toId];
        tx = activePhase.toX * 0.35 + rSp.x * 0.65;
        ty = activePhase.toY * 0.35 + rSp.y * 0.65;
      }
      const flightT = activePhase.kind === 'shot' ? 1 - Math.pow(1 - t, 1.45) : 1 - Math.pow(1 - t, 1.3);
      sim.ball.x = sim.phaseStartX + (tx - sim.phaseStartX) * flightT;
      sim.ball.y = sim.phaseStartY + (ty - sim.phaseStartY) * flightT;
      sim.ball.z = 4 * t * (1 - t) * activePhase.loft;
      sim.ball.spin += dtRealSub * (activePhase.kind === 'shot' ? 28 : 15);

      sim.passHint = {
        x0: sim.phaseStartX,
        y0: sim.phaseStartY,
        x1: tx,
        y1: ty,
        alpha: (1 - t * 0.7) * (activePhase.kind === 'shot' ? 0.55 : 0.28),
        isShot: activePhase.kind === 'shot',
      };
    } else if (activePhase.kind === 'hold' || activePhase.kind === 'foul' || activePhase.kind === 'kickoff_reset') {
      sim.ball.inFlight = false;
      sim.ball.carrierId = activePhase.outcome === 'goal' || activePhase.kind === 'kickoff_reset' ? null : activePhase.fromId;
      sim.ball.x += (activePhase.toX - sim.ball.x) * Math.min(1, dtRealSub * 10);
      sim.ball.y += (activePhase.toY - sim.ball.y) * Math.min(1, dtRealSub * 10);
      sim.ball.z *= 0.85;
    }
  } else {
    sim.ball.x += (50 - sim.ball.x) * Math.min(1, dtRealSub * 6);
    sim.ball.y += (50 - sim.ball.y) * Math.min(1, dtRealSub * 6);
    sim.ball.z = 0;
    sim.ball.carrierId = null;
  }

  // Ball motion trail
  if (sim.ball.inFlight) {
    sim.ballTrail.push({ x: sim.ball.x, y: sim.ball.y, z: sim.ball.z, alpha: 1 });
    if (sim.ballTrail.length > 9) sim.ballTrail.shift();
  }
  for (let i = sim.ballTrail.length - 1; i >= 0; i--) {
    sim.ballTrail[i].alpha -= dtRealSub * 3.4;
    if (sim.ballTrail[i].alpha <= 0) sim.ballTrail.splice(i, 1);
  }

  // Compute cohesive, full-pitch 4-line defensive & attacking blocks (ZERO step-function jumping!)
  const bx = sim.ball.x;
  const by = sim.ball.y;
  const homeHasBall = sim.ball.possSide === 'home';
  const hMent = st.home?.mentality ?? 0;
  const aMent = st.away?.mentality ?? 0;
  const hPress = st.home?.pressing ?? 1;
  const aPress = st.away?.pressing ?? 1;

  // Back line pushes past halfway when pinning opponent in, and drops onto own 18-yard box when defending deep!
  const homeDefLineX = homeHasBall
    ? clamp(15 + (bx - 12) * 0.54 + hMent * 2.8, 13, 58)
    : clamp(10.5 + (bx - 10) * 0.55 + (hPress - 1) * 3.8 + hMent * 1.6, 11.5, 45);

  const awayDefLineX = !homeHasBall
    ? clamp(85 - (88 - bx) * 0.54 - aMent * 2.8, 42, 87)
    : clamp(89.5 - (90 - bx) * 0.55 - (aPress - 1) * 3.8 - aMent * 1.6, 55, 88.5);

  // Identify 1 disciplined ball-side presser (+ 2nd cover presser on medium/high press)
  const isResetting = activePhase?.kind === 'kickoff_reset';
  const defSideList = homeHasBall ? awayPlayers : homePlayers;
  const defPressLevel = homeHasBall ? aPress : hPress;
  let primaryPresserId = -1;
  let coverPresserId = -1;
  if (!st.halftime && !st.finished && !isResetting && (isPlaying || Number(st.minute ?? 0) > 0)) {
    const scored = defSideList
      .filter((p) => getSlotPos(p) !== 'GK')
      .map((p) => {
        const sp = sim.players[p.player_id];
        return { id: p.player_id, d: Math.hypot((sp?.x ?? p.x) - bx, (sp?.y ?? p.y) - by) };
      })
      .sort((a, b) => a.d - b.d);
    const pressRange = defPressLevel === 2 ? 36 : defPressLevel === 1 ? 28 : 22;
    if (scored[0] && scored[0].d < pressRange) primaryPresserId = scored[0].id;
    if (defPressLevel >= 1 && scored[1] && scored[1].d < (defPressLevel === 2 ? 26 : 19)) {
      coverPresserId = scored[1].id;
    }
  }

  // Pre-index paired roles (e.g. 2 strikers / 2 CMs) so partners split channels & never stack on top of each other!
  const slotPeerIndex = new Map<number, { idx: number; count: number }>();
  for (const sideArr of [homePlayers, awayPlayers]) {
    const byRole = new Map<string, BroadcastPlayer[]>();
    for (const p of sideArr) {
      const s = getSlotPos(p);
      let arr = byRole.get(s);
      if (!arr) { arr = []; byRole.set(s, arr); }
      arr.push(p);
    }
    for (const arr of byRole.values()) {
      arr.sort((a, b) => (a.base_y ?? a.y) - (b.base_y ?? b.y));
      arr.forEach((p, idx) => slotPeerIndex.set(p.player_id, { idx, count: arr.length }));
    }
  }

  // Compute realistic, dynamic full-pitch tactical target for each of the 22 players
  const targets: Record<number, { tx: number; ty: number; sprint: boolean; isAway: boolean }> = {};

  for (const { p, isAway } of allPlayers) {
    const teamObj = isAway ? st.away : st.home;
    const hasBall = isAway ? !homeHasBall : homeHasBall;
    const dir = isAway ? -1 : 1;
    const slot = getSlotPos(p);
    const { bx: baseX, by: baseY } = baseCoords(p, isAway);
    const widthPref = teamObj?.width ?? 1;
    const pressPref = teamObj?.pressing ?? 1;
    const mentPref = teamObj?.mentality ?? 0;
    const myDefLine = isAway ? awayDefLineX : homeDefLineX;
    const oppDefLine = isAway ? homeDefLineX : awayDefLineX;
    const peer = slotPeerIndex.get(p.player_id) || { idx: 0, count: 1 };

    // Smooth 0..1 progression in attacking direction & defensive deepness (0 = opponent in own third, 1 = defending own box!)
    const attProg = isAway ? (100 - bx) / 100 : bx / 100;
    const defDeepness = isAway ? smoothstep(38, 82, bx) : smoothstep(62, 18, bx);
    const midBlend = smoothstep(0.22, 0.56, attProg);
    const finalThirdBlend = smoothstep(0.54, 0.80, attProg);
    const isCornerOrBoxSiege = !hasBall && (isAway ? bx > 80 : bx < 20);

    let tx = baseX;
    let ty = baseY;
    let sprint = false;

    if (st.halftime || st.finished || isResetting || (Number(st.minute ?? 0) === 0 && !isPlaying)) {
      const ko = kickoffCoords(p, isAway);
      tx = ko.x;
      ty = ko.y;
      if (isResetting && activePhase?.fromId === p.player_id) {
        tx = isAway ? 51.0 : 49.0;
        ty = 50;
      }
      sprint = Boolean(isResetting);
    } else if (slot === 'GK') {
      const sp = sim.players[p.player_id];
      if (sp && sp.diveTimer > 0) {
        sp.diveTimer = Math.max(0, sp.diveTimer - dtRealSub);
        tx = isAway ? 96.2 : 3.8;
        ty = sp.diveTargetY;
        sprint = true;
      } else {
        const gkPush = smoothstep(0.42, 0.78, attProg) * (hasBall ? 8.0 : 2.2);
        tx = isAway ? 95.2 - gkPush : 4.8 + gkPush;
        ty = clamp(50 + (by - 50) * 0.24, 42, 58);
      }
    } else if (activePhase && activePhase.fromId === p.player_id && (activePhase.kind === 'carry' || activePhase.kind === 'intercept')) {
      tx = activePhase.toX;
      ty = activePhase.toY;
      sprint = true;
    } else if (activePhase && activePhase.toId === p.player_id && activePhase.kind === 'pass') {
      tx = activePhase.toX;
      ty = activePhase.toY;
      sprint = true;
    } else if (activePhase && activePhase.kind === 'foul' && activePhase.foulerId === p.player_id) {
      tx = activePhase.toX - dir * 1.8;
      ty = activePhase.toY + 1.4;
      sprint = true;
    } else if (p.player_id === primaryPresserId) {
      const ownGoalX = isAway ? 98 : 2;
      const dx = ownGoalX - bx;
      const dy = 50 - by;
      const len = Math.max(1, Math.hypot(dx, dy));
      tx = clamp(bx + (dx / len) * 2.9, 7, 93);
      ty = clamp(by + (dy / len) * 2.5, 7, 93);
      sprint = true;
    } else if (p.player_id === coverPresserId) {
      const ownGoalX = isAway ? 98 : 2;
      tx = clamp(bx + (ownGoalX - bx) * 0.18, 12, 88);
      ty = clamp(by + (baseY > by ? 7.5 : -7.5), 11, 89);
      sprint = false;
    } else {
      // Strong ball-oriented zonal shifting when defending; dynamic width expansion in possession
      const latShift = (by - 50) * (hasBall ? 0.22 : 0.38);
      const widthScale = hasBall
        ? widthPref === 2
          ? 1.12
          : widthPref === 0
          ? 0.86
          : 1.02
        : lerp(0.76, 0.62, defDeepness);

      const runPhase = (p.player_id * 1.73) % 6.28;
      const runCycle = isPlaying ? Math.sin(sim.matchTimeSec * 0.34 + runPhase) : 0;
      const crossCycle = isPlaying ? Math.cos(sim.matchTimeSec * 0.27 + runPhase * 1.3) : 0;

      if (isDefender(slot)) {
        if (slot === 'CB') {
          tx = myDefLine + (baseX - (isAway ? 78 : 22)) * 0.14;
          // In deep defense, CBs compact tightly inside penalty-box width; in possession, split wide to build out!
          const cbSpread = hasBall ? lerp(1.12, 0.92, midBlend) : lerp(0.76, 0.56, defDeepness);
          ty = 50 + (baseY - 50) * cbSpread + latShift * 0.78;
        } else {
          // Dynamic Fullbacks: bomb down the touchline on ball-side overlap; tuck in as inverted rest-defense on weak side!
          const isLeftSide = baseY < 50;
          const onBallFlank = isLeftSide ? smoothstep(66, 26, by) : smoothstep(34, 74, by);
          if (hasBall) {
            const overlapPush = midBlend * (8.5 + 17.5 * onBallFlank) + finalThirdBlend * (6.0 * onBallFlank + 2.5);
            tx = clamp(myDefLine + dir * overlapPush, 14, 88);
            const touchlineY = isLeftSide ? 10.5 : 89.5;
            const invertedY = isLeftSide ? 30 : 70;
            const normalY = 50 + (baseY - 50) * 0.96 + latShift * 0.55;
            // Overlap goes ultra-wide; weak-side fullback tucks inside slightly to protect transitions!
            ty = lerp(lerp(normalY, invertedY, finalThirdBlend * 0.38), touchlineY, midBlend * onBallFlank * 0.85);
          } else {
            // Defending: drop compactly into the back-4/5 line and tuck weak-side fullback into the box!
            const defFbPush = lerp(3.5, 0.5, defDeepness) * onBallFlank;
            tx = clamp(myDefLine + dir * defFbPush, 12, 88);
            const boxTuckY = isLeftSide ? 24 : 76;
            const rawDefY = 50 + (baseY - 50) * lerp(0.82, 0.66, defDeepness) + latShift * 0.75;
            ty = lerp(rawDefY, boxTuckY, defDeepness * (1 - onBallFlank) * 0.45);
          }
        }
      } else if (isMidfielder(slot)) {
        if (!hasBall) {
          // Compact defending midfield screen: compresses to 7-12m ahead of back line in own third!
          const baseDefGap = slot === 'DM' ? 7.2 : slot === 'AM' ? 14.5 : 10.5;
          const compressedGap = lerp(baseDefGap + 3.5, Math.max(5.5, baseDefGap - 2.5), defDeepness);
          tx = myDefLine + dir * compressedGap;
          ty = 50 + (baseY - 50) * widthScale + latShift * 0.95;
        } else if (slot === 'DM') {
          // Deep-lying playmaker / pivot: connects CBs & final third, shifts laterally to offer safe passing triangle!
          tx = myDefLine + dir * (10.5 + midBlend * 8.5 + finalThirdBlend * 4.5);
          ty = clamp(50 + (by - 50) * 0.42 + (baseY - 50) * 0.45, 24, 76);
        } else if (slot === 'AM') {
          // #10 roams pockets between opponent lines & makes late box runs!
          const pocketX = oppDefLine - dir * (4.2 - finalThirdBlend * 2.2);
          tx = lerp(myDefLine + dir * 21, pocketX, smoothstep(0.20, 0.62, attProg)) + runCycle * 2.8;
          // Drift toward half-space opposite the ball or central slot
          const halfSpaceY = by < 50 ? 58 : 42;
          ty = lerp(50 + (baseY - 50) * widthScale + latShift, halfSpaceY, finalThirdBlend * 0.55) + crossCycle * 3.0;
        } else {
          // Box-to-box CMs: ball-side CM crashes forward into final third / box, partner holds central balance!
          const isBallSideCm = (baseY < 50 && by < 52) || (baseY >= 50 && by >= 48);
          const surge = isBallSideCm ? (midBlend * 11 + finalThirdBlend * 10) : (midBlend * 6 + finalThirdBlend * 4);
          tx = myDefLine + dir * (12.5 + surge) + runCycle * 2.6;
          const maxBoxX = oppDefLine - dir * (isBallSideCm ? 2.5 : 7.5);
          tx = isAway ? Math.max(maxBoxX, tx) : Math.min(maxBoxX, tx);
          ty = 50 + (baseY - 50) * widthScale + latShift * 0.85 + crossCycle * 2.4;
        }
      } else {
        // FORWARDS & WINGERS — TRUE TWO-WAY FOOTBALL!
        if (!hasBall) {
          if (slot === 'ST') {
            // Strikers ACTUALLY DEFEND!
            // - When opponent builds up deep & pressing >= 1: press opponent's CBs / deep playmaker!
            // - When defending mid-block or own third: drop back into own half (13-19m ahead of back line) to screen midfield & block the D!
            // - On corner / deep box siege: drop near own box edge!
            const isDeeperSt = peer.count >= 2 && ((peer.idx === 0 && by < 50) || (peer.idx === 1 && by >= 50));
            const pressHighFactor = (1 - defDeepness) * (pressPref === 2 ? 1.0 : pressPref === 1 ? 0.55 : 0.15);
            const highPressX = clamp(bx - dir * 5.5, 16, 84);
            const blockGap = isCornerOrBoxSiege
              ? (isDeeperSt ? 10.5 : 15.5)
              : lerp(21.5, isDeeperSt ? 12.5 : 16.5, defDeepness) - (pressPref === 0 ? 2.8 : 0);
            const blockX = myDefLine + dir * blockGap;
            tx = lerp(blockX, highPressX, pressHighFactor * 0.65);
            // Keep pair clearly separated horizontally & laterally (never stacked on top of each other!)
            const stLane = peer.count >= 2 ? (peer.idx === 0 ? -10 : 10) : 0;
            ty = clamp(50 + stLane + (by - 50) * 0.34, 24, 76);
            if (defDeepness > 0.55) sprint = true;
          } else {
            // Defending Wingers (LW/RW/LM/RM) track ALL THE WAY BACK into a compact 4-4-2 / 4-5-1 bank!
            const isLeftWing = baseY < 50;
            const onBallSide = (isLeftWing && by < 50) || (!isLeftWing && by >= 50);
            const wingDefGap = isCornerOrBoxSiege
              ? (onBallSide ? 6.0 : 9.0)
              : lerp(18.5, onBallSide ? 7.5 : 10.5, defDeepness) - (pressPref === 0 ? 2.5 : 0);
            tx = myDefLine + dir * wingDefGap;
            const narrowY = isLeftWing ? 22 : 78;
            ty = lerp(50 + (baseY - 50) * 0.80 + latShift, narrowY + (by - 50) * 0.25, defDeepness * 0.65);
            if (defDeepness > 0.55 && onBallSide) sprint = true;
          }
        } else if (slot === 'ST') {
          // Attacking Strikers: split channels! In 2-ST systems, one drops into False-9 pocket while partner stretches back line!
          const dropsDeep = peer.count >= 2 ? peer.idx === 0 : attProg < 0.48;
          const linkUpX = myDefLine + dir * (22 + midBlend * 6);
          const shoulderX = oppDefLine - dir * (dropsDeep ? 5.2 - finalThirdBlend * 2.5 : 0.8);
          tx = lerp(linkUpX, shoulderX, smoothstep(0.16, 0.58, attProg)) + runCycle * 3.2;
          tx = isAway ? clamp(tx, 9.5, 68) : clamp(tx, 32, 90.5);

          // Split left/right channels & near-post/far-post runs cleanly!
          const channelBase =
            peer.count >= 2
              ? (peer.idx === 0 ? 37 : 63)
              : 50 + (by < 50 ? 6 : -6); // Solo ST subtly peels to far-channel for diagonal through-ball!
          ty = clamp(channelBase + (by - 50) * 0.16 + crossCycle * 4.0, 24, 76);
        } else {
          // Attacking Wingers: hold width during buildup, cut into half-space on ball-side, crash far post on weak-side!
          const isLeftWing = baseY < 50;
          const onBallSide = (isLeftWing && by < 50) || (!isLeftWing && by >= 50);
          const buildWingX = myDefLine + dir * (20 + mentPref * 2);
          const finalWingX = oppDefLine - dir * (onBallSide ? 3.0 : 0.9);
          tx = lerp(buildWingX, finalWingX, smoothstep(0.20, 0.64, attProg)) + runCycle * 2.8;
          tx = isAway ? clamp(tx, 10, 70) : clamp(tx, 30, 90);
          const wideY = isLeftWing ? 12.5 : 87.5;
          const halfSpaceY = isLeftWing ? 29 : 71;
          const farPostY = isLeftWing ? 36 : 64;
          ty = lerp(wideY, onBallSide ? halfSpaceY : farPostY, finalThirdBlend) + crossCycle * 2.2;
        }
      }
    }

    targets[p.player_id] = {
      tx: clamp(tx, 4.5, 95.5),
      ty: clamp(ty, 6, 94),
      sprint,
      isAway,
    };
  }

  // Strong target-level spacing repulsion: teammates keep wide passing lanes (6.4u), opponents avoid stacking (3.8u)!
  const ids = allPlayers.map((x) => x.p.player_id);
  for (let i = 0; i < ids.length; i++) {
    const idA = ids[i];
    const tA = targets[idA];
    const aIsBallActor =
      (activePhase && (activePhase.fromId === idA || activePhase.toId === idA)) || idA === primaryPresserId;
    for (let j = i + 1; j < ids.length; j++) {
      const idB = ids[j];
      const tB = targets[idB];
      const bIsBallActor =
        (activePhase && (activePhase.fromId === idB || activePhase.toId === idB)) || idB === primaryPresserId;
      const sameTeam = tA.isAway === tB.isAway;
      const minSep = sameTeam ? 6.4 : 3.8;
      const dx = tA.tx - tB.tx;
      const dy = tA.ty - tB.ty;
      const d = Math.hypot(dx, dy);
      if (d < minSep) {
        const safeD = Math.max(0.05, d);
        const ux = d > 0.05 ? dx / safeD : (idA % 2 === 0 ? 0.7 : -0.7);
        const uy = d > 0.05 ? dy / safeD : (idB % 2 === 0 ? 0.7 : -0.7);
        const push = (minSep - d) * (sameTeam ? 0.56 : 0.45);
        if (!aIsBallActor) {
          tA.tx = clamp(tA.tx + ux * push, 4.5, 95.5);
          tA.ty = clamp(tA.ty + uy * push, 6, 94);
        }
        if (!bIsBallActor) {
          tB.tx = clamp(tB.tx - ux * push, 4.5, 95.5);
          tB.ty = clamp(tB.ty - uy * push, 6, 94);
        }
      }
    }
  }

  // Smooth sub-stepped athletic velocity & acceleration integration (natural pacing, zero stop-start braking!)
  const effDt = isPlaying && simDtSub > 0 ? simDtSub : dtRealSub * 3.5;
  for (const { p } of allPlayers) {
    const sp = sim.players[p.player_id];
    const tgt = targets[p.player_id];
    if (!sp || !tgt) continue;

    const dx = tgt.tx - sp.x;
    const dy = tgt.ty - sp.y;
    const dist = Math.hypot(dx, dy);
    const isCarrierNow = sim.ball.carrierId === p.player_id;
    const maxSpd = isCarrierNow ? 6.4 : tgt.sprint ? 8.2 : 5.6;
    const desiredSpd = Math.min(maxSpd, dist * 1.95);
    const dvx = dist > 0.02 ? (dx / dist) * desiredSpd : 0;
    const dvy = dist > 0.02 ? (dy / dist) * desiredSpd : 0;

    // Critically damped steering blend (silky inertia, zero jerky snaps!)
    const blend = 1 - Math.exp(-5.8 * Math.min(0.4, effDt));
    sp.vx += (dvx - sp.vx) * blend;
    sp.vy += (dvy - sp.vy) * blend;

    sp.x = clamp(sp.x + sp.vx * effDt, 3.5, 96.5);
    sp.y = clamp(sp.y + sp.vy * effDt, 5, 95);

    const curSpd = Math.hypot(sp.vx, sp.vy);
    const desiredAngle =
      curSpd > 1.2 ? Math.atan2(sp.vy, sp.vx) : Math.atan2(sim.ball.y - sp.y, sim.ball.x - sp.x);
    let diff = desiredAngle - sp.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    sp.angle += diff * Math.min(1, dtRealSub * 10);
  }

  // Post-integration soft collision separation so player discs NEVER visually stack on top of each other!
  for (let i = 0; i < allPlayers.length; i++) {
    const a = allPlayers[i];
    const spA = sim.players[a.p.player_id];
    if (!spA) continue;
    for (let j = i + 1; j < allPlayers.length; j++) {
      const b = allPlayers[j];
      const spB = sim.players[b.p.player_id];
      if (!spB) continue;
      const sameTeam = a.isAway === b.isAway;
      const minBody = sameTeam ? 3.8 : 2.8;
      const dx = spA.x - spB.x;
      const dy = spA.y - spB.y;
      const d = Math.hypot(dx, dy);
      if (d < minBody) {
        const safeD = Math.max(0.05, d);
        const ux = d > 0.05 ? dx / safeD : 0.7;
        const uy = d > 0.05 ? dy / safeD : 0.7;
        const sep = (minBody - d) * 0.35;
        const aCarry = sim.ball.carrierId === a.p.player_id;
        const bCarry = sim.ball.carrierId === b.p.player_id;
        if (!aCarry) {
          spA.x = clamp(spA.x + ux * sep, 3.5, 96.5);
          spA.y = clamp(spA.y + uy * sep, 5, 95);
        }
        if (!bCarry) {
          spB.x = clamp(spB.x - ux * sep, 3.5, 96.5);
          spB.y = clamp(spB.y - uy * sep, 5, 95);
        }
      }
    }
  }
}

export function stepBroadcastSimulation(
  st: any,
  sim: BroadcastSimState,
  dtReal: number,
  matchDtSec: number,
  isPlaying: boolean
): void {
  sim.timeSec += dtReal;
  ensurePlayersInitialized(st, sim);

  const homePlayers: BroadcastPlayer[] = st.home?.players || [];
  const awayPlayers: BroadcastPlayer[] = st.away?.players || [];
  const allPlayers: Array<{ p: BroadcastPlayer; isAway: boolean }> = [
    ...homePlayers.map((p) => ({ p, isAway: false })),
    ...awayPlayers.map((p) => ({ p, isAway: true })),
  ];

  // Rebuild script whenever engine advances to a new tick (including stoppage minutes 45+1, 90+3!)
  const curTickKey = Number(st.total_ticks ?? st.minute ?? 0);
  if (sim.lastScriptMinute !== curTickKey && !st.halftime && !st.finished) {
    buildMinuteChoreography(st, sim);
  }

  // Clear any lingering action rings or pass arrows at halftime / full-time!
  if (st.halftime || st.finished) {
    sim.fxRing = null;
    sim.passHint = null;
  }

  // Decay FX
  if (sim.goalRipple) {
    sim.goalRipple.timer -= dtReal;
    if (sim.goalRipple.timer <= 0) sim.goalRipple = null;
  }
  if (sim.fxRing) {
    sim.fxRing.timer -= dtReal;
    if (sim.fxRing.timer <= 0) sim.fxRing = null;
  }

  // FM-Classic visual cadence: smooth sub-stepping into <= 0.10 match-sec physics slices across 1x..64x!
  const visualDt = isPlaying && matchDtSec > 0 ? Math.min(dtReal * 24, matchDtSec) : 0;
  sim.matchTimeSec += visualDt;
  const subSteps = visualDt > 0 ? Math.max(1, Math.min(6, Math.ceil(visualDt / 0.10))) : 1;
  const dtRealSub = dtReal / subSteps;
  const simDtSub = visualDt / subSteps;

  for (let s = 0; s < subSteps; s++) {
    stepBroadcastSubTick(st, sim, homePlayers, awayPlayers, allPlayers, dtRealSub, simDtSub, isPlaying);
  }
}

interface LabelBox {
  pid: number;
  px: number;
  py: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
  text: string;
  isCarrier: boolean;
}

// Offscreen cached pitch canvas & text width cache (zero redundant measureText/gradient work at 60fps!)
let cachedPitchCanvas: HTMLCanvasElement | null = null;
let cachedPitchKey = '';
const nameWidthCache = new Map<string, number>();

function getCachedPitchCanvas(W: number, H: number, dpr: number, padX: number, padY: number, pw: number, ph: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const key = `${W}x${H}@${dpr}`;
  if (cachedPitchCanvas && cachedPitchKey === key) return cachedPitchCanvas;

  const off = document.createElement('canvas');
  off.width = Math.round(W * dpr);
  off.height = Math.round(H * dpr);
  const ctx = off.getContext('2d');
  if (!ctx) return null;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // 1. Clean Natural Stadium Turf Surround
  ctx.fillStyle = '#1B5E38';
  ctx.fillRect(0, 0, W, H);

  // 2. Photographic Sunlit Broadcast Grass Stripes
  ctx.save();
  ctx.beginPath();
  ctx.rect(padX, padY, pw, ph);
  ctx.clip();

  const stripes = 14;
  const sw = pw / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#247948' : '#2A8551';
    ctx.fillRect(padX + i * sw, padY, sw + 0.8, ph);
  }

  const light = ctx.createRadialGradient(W / 2, H / 2, 80, W / 2, H / 2, W * 0.62);
  light.addColorStop(0, 'rgba(255, 255, 255, 0.065)');
  light.addColorStop(0.7, 'rgba(255, 255, 255, 0.0)');
  light.addColorStop(1, 'rgba(8, 28, 17, 0.16)');
  ctx.fillStyle = light;
  ctx.fillRect(padX, padY, pw, ph);
  ctx.restore();

  // 3. Crisp Anti-Aliased FIFA Chalk Markings
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.86)';
  ctx.lineWidth = 1.9;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeRect(padX, padY, pw, ph);

  ctx.beginPath();
  ctx.moveTo(W / 2, padY);
  ctx.lineTo(W / 2, padY + ph);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(W / 2, H / 2, ph * 0.162, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(W / 2, H / 2, 3.4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fill();

  const boxW = pw * 0.158;
  const boxH = ph * 0.565;
  const boxY = padY + (ph - boxH) / 2;
  ctx.strokeRect(padX, boxY, boxW, boxH);
  ctx.strokeRect(padX + pw - boxW, boxY, boxW, boxH);

  const sW = pw * 0.056;
  const sH = ph * 0.275;
  const sY = padY + (ph - sH) / 2;
  ctx.strokeRect(padX, sY, sW, sH);
  ctx.strokeRect(padX + pw - sW, sY, sW, sH);

  const penSpotDist = pw * 0.11;
  ctx.beginPath();
  ctx.arc(padX + penSpotDist, H / 2, 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(padX + pw - penSpotDist, H / 2, 2.8, 0, Math.PI * 2);
  ctx.fill();

  const dRad = ph * 0.145;
  const dAng = Math.acos((boxW - penSpotDist) / dRad);
  ctx.beginPath();
  ctx.arc(padX + penSpotDist, H / 2, dRad, -dAng, dAng);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(padX + pw - penSpotDist, H / 2, dRad, Math.PI - dAng, Math.PI + dAng);
  ctx.stroke();

  const cRad = 12;
  ctx.beginPath(); ctx.arc(padX, padY, cRad, 0, Math.PI / 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(padX + pw, padY, cRad, Math.PI / 2, Math.PI); ctx.stroke();
  ctx.beginPath(); ctx.arc(padX, padY + ph, cRad, -Math.PI / 2, 0); ctx.stroke();
  ctx.beginPath(); ctx.arc(padX + pw, padY + ph, cRad, Math.PI, Math.PI * 1.5); ctx.stroke();
  ctx.restore();

  cachedPitchCanvas = off;
  cachedPitchKey = key;
  return off;
}

/**
 * Renders a silky-smooth 60fps FM-Classic broadcast 2D tactical pitch (1080x680 @ up to 2x DPR):
 * - Offscreen-cached turf & FIFA markings (<0.2ms blit per frame!)
 * - Refined circular FM-Pro kit discs + haloed floating typography
 * - 3D height-aware soccer ball, crisp pass lines & animated goal net ripple
 */
export function renderBroadcastCanvas(
  canvas: HTMLCanvasElement,
  st: any,
  sim: BroadcastSimState
): void {
  const W = 1080;
  const H = 680;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.round(W * dpr);
  const targetH = Math.round(H * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const padX = 44;
  const padY = 32;
  const pw = W - padX * 2;
  const ph = H - padY * 2;
  const toX = (x: number) => padX + (x / 100) * pw;
  const toY = (y: number) => padY + (y / 100) * ph;

  // 1-3. Instant Offscreen Blit of Cached Turf & Markings
  const pitchBg = getCachedPitchCanvas(W, H, dpr, padX, padY, pw, ph);
  if (pitchBg) {
    ctx.drawImage(pitchBg, 0, 0, W, H);
  } else {
    ctx.fillStyle = '#247948';
    ctx.fillRect(0, 0, W, H);
  }

  ctx.save();

  // 4. Clean Metallic Goal Frames & Animated Netting
  const gW = 20;
  const gH = ph * 0.172;
  const gY = padY + (ph - gH) / 2;
  const drawGoalNet = (side: 'left' | 'right') => {
    const gx = side === 'left' ? padX - gW : padX + pw;
    const ripple = sim.goalRipple && sim.goalRipple.side === side ? sim.goalRipple : null;
    const bulge = ripple ? Math.sin(ripple.timer * 22) * (ripple.timer / 2.2) * 5.5 : 0;

    ctx.save();
    ctx.fillStyle = ripple ? 'rgba(254, 240, 138, 0.24)' : 'rgba(255, 255, 255, 0.11)';
    ctx.beginPath();
    if (side === 'left') {
      ctx.moveTo(gx + gW, gY);
      ctx.quadraticCurveTo(gx - bulge, gY + gH / 2, gx, gY + gH);
      ctx.lineTo(gx + gW, gY + gH);
    } else {
      ctx.moveTo(gx, gY);
      ctx.lineTo(gx + gW, gY);
      ctx.quadraticCurveTo(gx + gW + bulge, gY + gH / 2, gx + gW, gY + gH);
      ctx.lineTo(gx, gY + gH);
    }
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.rect(gx - Math.abs(bulge), gY, gW + Math.abs(bulge) * 2, gH);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 0.8;
    for (let k = -gH; k < gH + gW; k += 7) {
      ctx.beginPath();
      ctx.moveTo(gx, gY + k);
      ctx.lineTo(gx + gW + (side === 'right' ? bulge : -bulge), gY + k + gW);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(gx + gW, gY + k);
      ctx.lineTo(gx + (side === 'left' ? -bulge : bulge), gY + k + gW);
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.lineWidth = 2.4;
    ctx.strokeRect(gx, gY, gW, gH);
  };
  drawGoalNet('left');
  drawGoalNet('right');
  ctx.restore();

  // 5. Crisp Subtle Pass / Shot Trajectory Line
  if (sim.passHint && sim.passHint.alpha > 0.03) {
    const h = sim.passHint;
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash(h.isShot ? [6, 4] : [4, 5]);
    ctx.moveTo(toX(h.x0), toY(h.y0));
    ctx.lineTo(toX(h.x1), toY(h.y1));
    ctx.strokeStyle = h.isShot
      ? `rgba(253, 224, 71, ${h.alpha})`
      : `rgba(255, 255, 255, ${h.alpha})`;
    ctx.lineWidth = h.isShot ? 2.2 : 1.4;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 6. Action Ripple FX (Goal / Save / Card)
  if (sim.fxRing) {
    const fx = sim.fxRing;
    const progress = 1 - fx.timer / fx.maxTime;
    const rx = toX(fx.x);
    const ry = toY(fx.y);
    ctx.save();
    ctx.beginPath();
    ctx.arc(rx, ry, 14 + progress * 32, 0, Math.PI * 2);
    ctx.strokeStyle = fx.color;
    ctx.globalAlpha = Math.max(0, 1 - progress);
    ctx.lineWidth = 2.6;
    ctx.stroke();
    if (fx.label) {
      ctx.globalAlpha = Math.min(1, (1 - progress) * 1.4);
      ctx.font = '800 12px "Noto Sans SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.strokeText(fx.label, rx, ry - 22 - progress * 12);
      ctx.fillStyle = fx.color;
      ctx.fillText(fx.label, rx, ry - 22 - progress * 12);
    }
    ctx.restore();
  }

  // 7. Sleek Circular FM-Pro Kit Discs (Zero Robotic Capsules)
  const labelBoxes: LabelBox[] = [];

  const drawTeamPlayers = (
    players: BroadcastPlayer[],
    primary: string,
    rimColor: string,
    gkColor: string,
    teamTone: 'home' | 'away'
  ) => {
    for (const p of players) {
      const sp = sim.players[p.player_id] || {
        x: p.x,
        y: p.y,
        vx: 0,
        vy: 0,
        angle: teamTone === 'away' ? Math.PI : 0,
        diveTimer: 0,
        diveTargetY: 50,
      };
      const px = toX(sp.x);
      const py = toY(sp.y);
      const isGk = getSlotPos(p) === 'GK';
      const isCarrier = sim.ball.carrierId === p.player_id;
      const fillCol = isGk ? gkColor : primary;

      // Active ball-carrier subtle pulsing radar ring
      if (isCarrier) {
        const pulse = 1 + Math.sin(sim.timeSec * 7.5) * 0.09;
        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, 17.5 * pulse, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(253, 224, 71, 0.16)';
        ctx.fill();
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.92)';
        ctx.stroke();
        ctx.restore();
      }

      // Soft grounded contact shadow
      ctx.beginPath();
      ctx.ellipse(px + 1, py + 9.5, 11, 4.2, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(7, 24, 14, 0.30)';
      ctx.fill();

      // Main sleek circular kit disc
      const R = 11.4;
      ctx.beginPath();
      ctx.arc(px, py, R, 0, Math.PI * 2);
      ctx.fillStyle = fillCol;
      ctx.fill();

      // Subtle top-left studio lighting gradient
      const gloss = ctx.createRadialGradient(px - 3.5, py - 4, 1, px, py, R + 1);
      gloss.addColorStop(0, 'rgba(255,255,255,0.28)');
      gloss.addColorStop(0.55, 'rgba(255,255,255,0.0)');
      gloss.addColorStop(1, 'rgba(0,0,0,0.22)');
      ctx.fillStyle = gloss;
      ctx.fill();

      // Clean white/gold rim
      ctx.lineWidth = isCarrier ? 2.2 : 1.75;
      ctx.strokeStyle = isCarrier ? '#FDE047' : '#FFFFFF';
      ctx.stroke();

      // Tiny refined directional facing indicator dot on outer rim
      const fx = px + Math.cos(sp.angle) * (R + 2.3);
      const fy = py + Math.sin(sp.angle) * (R + 2.3);
      ctx.beginPath();
      ctx.arc(fx, fy, 2.0, 0, Math.PI * 2);
      ctx.fillStyle = isCarrier ? '#FDE047' : rimColor;
      ctx.fill();

      // Crisp centered shirt number
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 11px "Barlow Condensed", "Inter", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(p.shirt_num), px, py + 0.5);

      // Hairline stamina bar tucked right below circle (only prominent when fatiguing)
      const stamPct = clamp((p.stamina ?? 90) / 100, 0.08, 1);
      const barW = 20;
      const barY = py + R + 3.2;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      ctx.fillRect(px - barW / 2, barY, barW, 2.2);
      ctx.fillStyle = stamPct >= 0.74 ? '#4ADE80' : stamPct >= 0.56 ? '#FBBF24' : '#F87171';
      ctx.fillRect(px - barW / 2, barY, Math.max(2, barW * stamPct), 2.2);

      // Yellow card indicator if booked
      if ((p.yellow || 0) >= 1) {
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(px + 8.5, py - 11.5, 4.5, 6.5);
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 0.7;
        ctx.strokeRect(px + 8.5, py - 11.5, 4.5, 6.5);
      }

      // Queue floating surname label (cached width -> zero per-frame measureText stalls!)
      const rawLast = shortPlayerName(p.name);
      const shortName = rawLast.length > 5 ? rawLast.slice(0, 5) : rawLast;
      let w = nameWidthCache.get(shortName);
      if (w === undefined) {
        ctx.font = '700 10.5px "Noto Sans SC", sans-serif';
        w = Math.max(28, Math.ceil(ctx.measureText(shortName).width + 6));
        nameWidthCache.set(shortName, w);
      }
      const h = 13;
      const defaultY = teamTone === 'away' ? py - R - 11 : py + R + 13.5;
      labelBoxes.push({
        pid: p.player_id,
        px,
        py,
        cx: px,
        cy: clamp(defaultY, padY + 9, padY + ph - 9),
        w,
        h,
        text: shortName,
        isCarrier,
      });
    }
  };

  drawTeamPlayers(st.home?.players || [], '#1D4ED8', '#93C5FD', '#D97706', 'home');
  drawTeamPlayers(st.away?.players || [], '#DC2626', '#FCA5A5', '#0891B2', 'away');

  // 8. 3D Height-Aware Soccer Ball & Crisp Trail
  const bxPx = toX(sim.ball.x);
  const byPx = toY(sim.ball.y);
  const bz = clamp(sim.ball.z, 0, 1);

  for (let i = 0; i < sim.ballTrail.length - 1; i++) {
    const pt = sim.ballTrail[i];
    const txPx = toX(pt.x);
    const tyPx = toY(pt.y) - pt.z * 13;
    const ratio = (i + 1) / sim.ballTrail.length;
    ctx.beginPath();
    ctx.arc(txPx, tyPx, 4.2 * ratio, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 255, 255, ${Math.max(0, pt.alpha * 0.24 * ratio)})`;
    ctx.fill();
  }

  // Ball ground shadow
  ctx.beginPath();
  ctx.ellipse(
    bxPx + 1.5 + bz * 5.5,
    byPx + 4.8 + bz * 3.5,
    Math.max(3.2, 6.2 - bz * 2.0),
    Math.max(1.6, 2.8 - bz * 0.9),
    0,
    0,
    Math.PI * 2
  );
  ctx.fillStyle = `rgba(0,0,0,${Math.max(0.14, 0.32 - bz * 0.14)})`;
  ctx.fill();

  const ballDrawY = byPx - bz * 13;
  const ballR = 6.0 + bz * 2.4;
  ctx.save();
  ctx.beginPath();
  ctx.arc(bxPx, ballDrawY, ballR, 0, Math.PI * 2);
  const ballGrad = ctx.createRadialGradient(bxPx - 1.8, ballDrawY - 2, 0.8, bxPx, ballDrawY, ballR + 1);
  ballGrad.addColorStop(0, '#FFFFFF');
  ballGrad.addColorStop(0.75, '#E2E8F0');
  ballGrad.addColorStop(1, '#94A3B8');
  ctx.fillStyle = ballGrad;
  ctx.fill();
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = '#0F172A';
  ctx.stroke();

  ctx.translate(bxPx, ballDrawY);
  ctx.rotate(sim.ball.spin);
  ctx.fillStyle = '#1E293B';
  ctx.beginPath();
  ctx.arc(0, 0, ballR * 0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 9. Zero-Overlap Smart Floating Nameplate Collision Resolver (8 iterations)
  const gapX = 5;
  const gapY = 5;
  for (let iter = 0; iter < 8; iter++) {
    for (let i = 0; i < labelBoxes.length; i++) {
      const a = labelBoxes[i];
      for (let j = i + 1; j < labelBoxes.length; j++) {
        const b = labelBoxes[j];
        const overlapX = (a.w + b.w) / 2 + gapX - Math.abs(a.cx - b.cx);
        const overlapY = (a.h + b.h) / 2 + gapY - Math.abs(a.cy - b.cy);
        if (overlapX > 0 && overlapY > 0) {
          if (overlapY <= overlapX * 1.25) {
            const dirY = a.cy <= b.cy ? -1 : 1;
            const shift = overlapY / 2 + 0.6;
            a.cy += dirY * shift;
            b.cy -= dirY * shift;
          } else {
            const dirX = a.cx <= b.cx ? -1 : 1;
            const shift = overlapX / 2 + 0.6;
            a.cx += dirX * shift;
            b.cx -= dirX * shift;
          }
        }
      }
      a.cx = clamp(a.cx, padX + a.w / 2 + 4, padX + pw - a.w / 2 - 4);
      a.cy = clamp(a.cy, padY + a.h / 2 + 4, padY + ph - a.h / 2 - 4);
    }
  }

  // Draw crisp floating haloed surname labels (zero heavy black boxes!)
  ctx.save();
  ctx.font = '700 10.5px "Noto Sans SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  for (const lb of labelBoxes) {
    ctx.lineWidth = 3.4;
    ctx.strokeStyle = 'rgba(11, 28, 19, 0.88)';
    ctx.strokeText(lb.text, lb.cx, lb.cy);
    ctx.fillStyle = lb.isCarrier ? '#FEF08A' : '#FFFFFF';
    ctx.fillText(lb.text, lb.cx, lb.cy);
  }
  ctx.restore();
}

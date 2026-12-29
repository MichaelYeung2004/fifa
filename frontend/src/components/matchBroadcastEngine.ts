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
  kind: 'carry' | 'pass' | 'shot' | 'hold' | 'foul';
  fromId: number;
  toId?: number;
  fromX?: number;
  fromY?: number;
  toX: number;
  toY: number;
  duration: number; // in match-seconds (sum per minute ~ 60)
  loft: number; // 0..1 aerial arc height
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
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function hashSeed(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function getSlotPos(p: BroadcastPlayer): string {
  return p.slot_pos || p.slot_label || p.pos || 'CM';
}

function baseCoords(p: BroadcastPlayer, isAway: boolean): { bx: number; by: number } {
  if (typeof p.base_x === 'number' && typeof p.base_y === 'number') {
    return { bx: p.base_x, by: p.base_y };
  }
  return { bx: isAway ? 100 - p.x : p.x, by: p.y };
}

function pickFromGroup(
  players: BroadcastPlayer[],
  preferred: string[],
  excludeIds: Set<number>,
  seed: number
): BroadcastPlayer | null {
  const cands = players.filter((p) => !excludeIds.has(p.player_id) && preferred.includes(getSlotPos(p)));
  if (cands.length > 0) {
    return cands[Math.floor(hashSeed(seed) * cands.length)];
  }
  const outfield = players.filter((p) => !excludeIds.has(p.player_id) && getSlotPos(p) !== 'GK');
  if (outfield.length > 0) {
    return outfield[Math.floor(hashSeed(seed + 13) * outfield.length)];
  }
  return players[0] || null;
}

function playerAnchor(sim: BroadcastSimState, p: BroadcastPlayer, isAway: boolean): { x: number; y: number } {
  const sp = sim.players[p.player_id];
  if (sp) return { x: sp.x, y: sp.y };
  const b = baseCoords(p, isAway);
  return { x: b.bx, y: b.by };
}

/**
 * Generates a realistic 60-match-second passing, running, pressing, and finishing sequence
 * driven by the backend's minute event (`last_play`).
 */
export function buildMinuteChoreography(st: any, sim: BroadcastSimState): void {
  const minute = Number(st.minute ?? 0);
  const lp = st.last_play || {};
  const possSide: 'home' | 'away' = lp.poss_side === 'away' ? 'away' : 'home';
  const isAway = possSide === 'away';
  const dir = isAway ? -1 : 1;
  const attPlayers: BroadcastPlayer[] = (isAway ? st.away?.players : st.home?.players) || [];
  const defPlayers: BroadcastPlayer[] = (isAway ? st.home?.players : st.away?.players) || [];

  if (!attPlayers.length) {
    sim.script = [];
    sim.phaseIdx = 0;
    sim.phaseElapsed = 0;
    sim.lastScriptMinute = minute;
    return;
  }

  // Ensure every player has an initialized sim position
  for (const [sideArr, awayFlag] of [
    [st.home?.players || [], false],
    [st.away?.players || [], true],
  ] as Array<[BroadcastPlayer[], boolean]>) {
    for (const p of sideArr) {
      if (!sim.players[p.player_id]) {
        const b = baseCoords(p, awayFlag);
        sim.players[p.player_id] = {
          x: p.x ?? b.bx,
          y: p.y ?? b.by,
          vx: 0,
          vy: 0,
          angle: awayFlag ? Math.PI : 0,
          diveTimer: 0,
          diveTargetY: 50,
        };
      }
    }
  }

  sim.ball.possSide = possSide;
  const eventType: string = lp.event_type || 'buildup';
  const seed = minute * 37 + (st.home?.goals || 0) * 11 + (st.away?.goals || 0) * 17;
  const byId = new Map<number, BroadcastPlayer>();
  attPlayers.forEach((p) => byId.set(p.player_id, p));
  defPlayers.forEach((p) => byId.set(p.player_id, p));

  const phases: PlayPhase[] = [];

  // Minute 0 kickoff sequence (center circle pass -> CB/DM -> flank)
  if (minute === 0) {
    const stP = pickFromGroup(attPlayers, ['ST', 'AM', 'CM'], new Set(), seed + 1);
    const midP = pickFromGroup(attPlayers, ['CM', 'DM'], new Set(stP ? [stP.player_id] : []), seed + 2);
    const cbP = pickFromGroup(attPlayers, ['CB', 'LB', 'RB'], new Set([stP?.player_id || -1, midP?.player_id || -1]), seed + 3);
    const wingP = pickFromGroup(attPlayers, ['LW', 'RW', 'AM', 'RB', 'LB'], new Set([stP?.player_id || -1, midP?.player_id || -1, cbP?.player_id || -1]), seed + 4);
    if (stP && midP && cbP && wingP) {
      sim.ball.x = 50;
      sim.ball.y = 50;
      sim.ball.carrierId = stP.player_id;
      phases.push(
        { kind: 'hold', fromId: stP.player_id, toX: 50, toY: 50, duration: 5, loft: 0 },
        { kind: 'pass', fromId: stP.player_id, toId: midP.player_id, toX: 50 - dir * 10, toY: 48, duration: 4, loft: 0.05 },
        { kind: 'carry', fromId: midP.player_id, toX: 50 - dir * 8, toY: 42, duration: 10, loft: 0 },
        { kind: 'pass', fromId: midP.player_id, toId: cbP.player_id, toX: 50 - dir * 20, toY: 36, duration: 4.5, loft: 0.08 },
        { kind: 'carry', fromId: cbP.player_id, toX: 50 - dir * 12, toY: 32, duration: 11, loft: 0 },
        { kind: 'pass', fromId: cbP.player_id, toId: wingP.player_id, toX: 50 + dir * 8, toY: 22, duration: 5.5, loft: 0.35 },
        { kind: 'carry', fromId: wingP.player_id, toX: 50 + dir * 18, toY: 24, duration: 20, loft: 0 }
      );
    }
    sim.script = phases;
    sim.phaseIdx = 0;
    sim.phaseElapsed = 0;
    sim.phaseStartX = sim.ball.x;
    sim.phaseStartY = sim.ball.y;
    sim.lastScriptMinute = minute;
    return;
  }

  // Helper to get a good attacking chain [p1, p2, p3, ...]
  const used = new Set<number>();
  const shooter = lp.shooter_id ? byId.get(lp.shooter_id) || null : null;
  const assister = lp.assister_id && lp.assister_id !== lp.shooter_id ? byId.get(lp.assister_id) || null : null;

  const isScoringOrShot = eventType === 'goal' || eventType === 'shot_saved' || eventType === 'corner' || eventType === 'shot_missed';

  if (isScoringOrShot && shooter) {
    used.add(shooter.player_id);
    if (assister) used.add(assister.player_id);

    const p1 = pickFromGroup(attPlayers, ['CB', 'LB', 'RB', 'DM', 'GK'], used, seed + 2) || attPlayers[0];
    used.add(p1.player_id);
    const p2 = pickFromGroup(attPlayers, ['DM', 'CM', 'LB', 'RB'], used, seed + 5) || p1;
    used.add(p2.player_id);
    const p3 = assister || pickFromGroup(attPlayers, ['AM', 'LW', 'RW', 'CM'], used, seed + 9) || p2;

    const flankSign = hashSeed(seed + 19) > 0.5 ? 1 : -1;
    const x1 = isAway ? 68 : 32;
    const y1 = clamp(50 + flankSign * 14, 18, 82);
    const x2 = isAway ? 50 : 50;
    const y2 = clamp(50 - flankSign * 10, 20, 80);
    const x3 = isAway ? 26 : 74;
    const y3 = clamp(50 + flankSign * 26, 14, 86);
    const shootX = isAway ? 14.5 + hashSeed(seed + 23) * 6 : 85.5 - hashSeed(seed + 23) * 6;
    const shootY = clamp(50 + (hashSeed(seed + 29) - 0.5) * 28, 30, 70);
    const goalY = typeof lp.goal_y === 'number' ? lp.goal_y : 50;

    // Step 1: Deep build-up
    phases.push(
      { kind: 'carry', fromId: p1.player_id, toX: x1, toY: y1, duration: 8, loft: 0 },
      { kind: 'pass', fromId: p1.player_id, toId: p2.player_id, toX: x2, toY: y2, duration: 4.5, loft: 0.1 }
    );
    // Step 2: Progressive carry & switch/channel pass to assister
    phases.push(
      { kind: 'carry', fromId: p2.player_id, toX: x2 + dir * 7, toY: y2 + flankSign * 5, duration: 9, loft: 0 },
      { kind: 'pass', fromId: p2.player_id, toId: p3.player_id, toX: x3, toY: y3, duration: 5, loft: 0.28 }
    );
    // Step 3: Assister drives & delivers key pass / cutback into box
    phases.push(
      { kind: 'carry', fromId: p3.player_id, toX: x3 + dir * 7, toY: clamp(y3 - flankSign * 6, 16, 84), duration: 9.5, loft: 0 },
      { kind: 'pass', fromId: p3.player_id, toId: shooter.player_id, toX: shootX, toY: shootY, duration: 4.5, loft: 0.18 }
    );
    // Step 4: Shooter takes a touch & strikes
    phases.push({ kind: 'carry', fromId: shooter.player_id, toX: shootX + dir * 2.4, toY: shootY + (50 - shootY) * 0.15, duration: 4.5, loft: 0 });

    if (eventType === 'goal') {
      phases.push(
        {
          kind: 'shot',
          fromId: shooter.player_id,
          toX: isAway ? 0.6 : 99.4,
          toY: clamp(goalY, 43.2, 56.8),
          duration: 3.6,
          loft: 0.42,
          outcome: 'goal',
        },
        {
          kind: 'hold',
          fromId: shooter.player_id,
          toX: isAway ? 1.2 : 98.8,
          toY: clamp(goalY, 43.2, 56.8),
          duration: 11.4,
          loft: 0,
          outcome: 'goal',
        }
      );
    } else if (eventType === 'shot_saved' || eventType === 'corner') {
      const defGk = defPlayers.find((p) => getSlotPos(p) === 'GK');
      const saveX = isAway ? 3.8 : 96.2;
      const saveY = clamp(goalY, 43.5, 56.5);
      phases.push({
        kind: 'shot',
        fromId: shooter.player_id,
        toId: defGk?.player_id,
        toX: saveX,
        toY: saveY,
        duration: 3.6,
        loft: 0.36,
        outcome: eventType === 'corner' ? 'corner' : 'saved',
      });
      if (eventType === 'corner') {
        const cornerY = saveY < 50 ? 2 : 98;
        phases.push({
          kind: 'pass',
          fromId: defGk?.player_id || shooter.player_id,
          toX: isAway ? 1.2 : 98.8,
          toY: cornerY,
          duration: 4.5,
          loft: 0.25,
        });
        phases.push({
          kind: 'hold',
          fromId: defGk?.player_id || shooter.player_id,
          toX: isAway ? 1.2 : 98.8,
          toY: cornerY,
          duration: 7,
          loft: 0,
        });
      } else {
        phases.push({
          kind: 'hold',
          fromId: defGk?.player_id || shooter.player_id,
          toX: isAway ? 5.5 : 94.5,
          toY: saveY,
          duration: 11.4,
          loft: 0,
        });
      }
    } else {
      // Shot missed wide
      const missY = goalY < 50 ? 37.5 : 62.5;
      phases.push(
        {
          kind: 'shot',
          fromId: shooter.player_id,
          toX: isAway ? 0.5 : 99.5,
          toY: missY,
          duration: 4.0,
          loft: 0.52,
          outcome: 'missed',
        },
        {
          kind: 'hold',
          fromId: shooter.player_id,
          toX: isAway ? 0.8 : 99.2,
          toY: missY,
          duration: 11,
          loft: 0,
        }
      );
    }
  } else if (eventType === 'foul' || eventType === 'yellow' || eventType === 'red') {
    const p1 = pickFromGroup(attPlayers, ['CB', 'DM', 'CM'], used, seed + 3) || attPlayers[0];
    used.add(p1.player_id);
    const p2 = pickFromGroup(attPlayers, ['CM', 'AM', 'LW', 'RW', 'ST'], used, seed + 7) || p1;
    const fx = clamp(st.ball?.x ?? 50, 26, 74);
    const fy = clamp(st.ball?.y ?? 50, 16, 84);
    phases.push(
      { kind: 'carry', fromId: p1.player_id, toX: clamp(fx - dir * 14, 20, 80), toY: clamp(fy + 8, 15, 85), duration: 12, loft: 0 },
      { kind: 'pass', fromId: p1.player_id, toId: p2.player_id, toX: fx - dir * 5, toY: fy, duration: 5, loft: 0.1 },
      { kind: 'carry', fromId: p2.player_id, toX: fx, toY: fy, duration: 15, loft: 0 },
      {
        kind: 'foul',
        fromId: p2.player_id,
        foulerId: lp.fouler_id || undefined,
        toX: fx,
        toY: fy,
        duration: 28,
        loft: 0,
        outcome: eventType as 'foul' | 'yellow' | 'red',
      }
    );
  } else {
    // Systematic tactical build-up & possession circulation (4-5 crisp passes)
    const teamObj = isAway ? st.away : st.home;
    const tempo = teamObj?.tempo ?? 1;
    const ment = teamObj?.mentality ?? 0;

    // Pick 5 distinct players forming a realistic triangle/switch pattern
    const chain: BroadcastPlayer[] = [];
    const currentCarrier = sim.ball.carrierId ? byId.get(sim.ball.carrierId) : null;
    if (currentCarrier && attPlayers.some((p) => p.player_id === currentCarrier.player_id)) {
      chain.push(currentCarrier);
      used.add(currentCarrier.player_id);
    } else {
      const startP = pickFromGroup(attPlayers, ['CB', 'DM', 'LB', 'RB', 'GK'], used, seed + 1);
      if (startP) {
        chain.push(startP);
        used.add(startP.player_id);
      }
    }

    const patternGroups: string[][] =
      tempo === 2
        ? [['DM', 'CM'], ['LW', 'RW', 'AM'], ['ST', 'AM'], ['LW', 'RW', 'CM']]
        : tempo === 0
        ? [['CB', 'LB', 'RB'], ['DM', 'CM'], ['CM', 'AM'], ['LB', 'RB', 'LW', 'RW']]
        : [['DM', 'CM', 'CB'], ['LB', 'RB', 'LW', 'RW'], ['AM', 'CM'], ['ST', 'LW', 'RW']];

    for (let i = 0; i < patternGroups.length; i++) {
      const nxt = pickFromGroup(attPlayers, patternGroups[i], used, seed + 11 + i * 7);
      if (nxt) {
        chain.push(nxt);
        used.add(nxt.player_id);
      }
    }

    const totalPasses = Math.max(1, chain.length - 1);
    const stepBudget = 60 / totalPasses;
    for (let i = 0; i < chain.length - 1; i++) {
      const a = chain[i];
      const b = chain[i + 1];
      const aAnc = playerAnchor(sim, a, isAway);
      const bBase = baseCoords(b, isAway);

      // Push ball zone naturally along attacking direction with mentality
      const zonePush = (i + 1) * (tempo === 2 ? 7.5 : 5.2) * dir + ment * 2.5 * dir;
      const carryX = clamp(aAnc.x + dir * (4 + hashSeed(seed + i * 3) * 5), 12, 88);
      const carryY = clamp(aAnc.y + (hashSeed(seed + i * 5) - 0.5) * 14, 12, 88);

      const recvX = clamp(bBase.bx + zonePush + (hashSeed(seed + i * 9) - 0.5) * 10, 14, 86);
      const recvY = clamp(bBase.by + (hashSeed(seed + i * 13) - 0.5) * 16, 10, 90);

      const dist = Math.hypot(recvX - carryX, recvY - carryY);
      const passDur = clamp(2.8 + dist * 0.065, 3.0, 6.2);
      const carryDur = Math.max(4.0, stepBudget - passDur);
      const loft = dist > 26 ? clamp((dist - 22) / 48, 0.15, 0.55) : 0.04;

      phases.push(
        { kind: 'carry', fromId: a.player_id, toX: carryX, toY: carryY, duration: carryDur, loft: 0 },
        { kind: 'pass', fromId: a.player_id, toId: b.player_id, toX: recvX, toY: recvY, duration: passDur, loft }
      );
    }
  }

  sim.script = phases;
  sim.phaseIdx = 0;
  sim.phaseElapsed = 0;
  sim.phaseStartX = sim.ball.x;
  sim.phaseStartY = sim.ball.y;
  sim.lastScriptMinute = minute;
}

/**
 * Advances the 22-player tactical AI, ball flight, pressing, GK dives, and FX by `dtReal` seconds.
 */
export function stepBroadcastSimulation(
  st: any,
  sim: BroadcastSimState,
  dtReal: number,
  matchDtSec: number,
  isPlaying: boolean
): void {
  sim.timeSec += dtReal;

  const homePlayers: BroadcastPlayer[] = st.home?.players || [];
  const awayPlayers: BroadcastPlayer[] = st.away?.players || [];
  const allPlayers: Array<{ p: BroadcastPlayer; isAway: boolean }> = [
    ...homePlayers.map((p) => ({ p, isAway: false })),
    ...awayPlayers.map((p) => ({ p, isAway: true })),
  ];

  // Initialize any newly subbed-in players smoothly
  for (const { p, isAway } of allPlayers) {
    if (!sim.players[p.player_id]) {
      const b = baseCoords(p, isAway);
      sim.players[p.player_id] = {
        x: p.x ?? b.bx,
        y: p.y ?? b.by,
        vx: 0,
        vy: 0,
        angle: isAway ? Math.PI : 0,
        diveTimer: 0,
        diveTargetY: 50,
      };
    }
  }

  // Build script if needed (initial minute or new minute from backend)
  if (sim.lastScriptMinute !== Number(st.minute ?? 0) && !st.halftime && !st.finished) {
    buildMinuteChoreography(st, sim);
  }

  // Decay visual effects
  if (sim.goalRipple) {
    sim.goalRipple.timer -= dtReal;
    if (sim.goalRipple.timer <= 0) sim.goalRipple = null;
  }
  if (sim.fxRing) {
    sim.fxRing.timer -= dtReal;
    if (sim.fxRing.timer <= 0) sim.fxRing = null;
  }

  // Advance choreography script
  let activePhase: PlayPhase | null = sim.script[sim.phaseIdx] || null;
  if (isPlaying && !st.halftime && !st.finished && activePhase) {
    sim.phaseElapsed += matchDtSec;
    while (activePhase && sim.phaseElapsed >= activePhase.duration && sim.phaseIdx < sim.script.length - 1) {
      sim.phaseElapsed -= activePhase.duration;

      // Trigger arrival FX for completed phase
      if (activePhase.kind === 'shot') {
        if (activePhase.outcome === 'goal') {
          sim.goalRipple = {
            side: activePhase.toX > 50 ? 'right' : 'left',
            timer: 2.2,
            y: activePhase.toY,
          };
          sim.fxRing = {
            x: activePhase.toX > 50 ? 97 : 3,
            y: activePhase.toY,
            timer: 1.8,
            maxTime: 1.8,
            color: '#FACC15',
            label: 'GOAL!',
          };
        } else if (activePhase.outcome === 'saved' || activePhase.outcome === 'corner') {
          sim.fxRing = {
            x: activePhase.toX,
            y: activePhase.toY,
            timer: 1.3,
            maxTime: 1.3,
            color: '#38BDF8',
            label: '扑救!',
          };
        }
      }

      sim.phaseIdx += 1;
      activePhase = sim.script[sim.phaseIdx];
      sim.phaseStartX = sim.ball.x;
      sim.phaseStartY = sim.ball.y;

      // Trigger foul FX on entering foul phase
      if (activePhase.kind === 'foul') {
        const col = activePhase.outcome === 'red' ? '#EF4444' : activePhase.outcome === 'yellow' ? '#F59E0B' : '#94A3B8';
        const lbl = activePhase.outcome === 'red' ? '红牌' : activePhase.outcome === 'yellow' ? '黄牌' : '犯规';
        sim.fxRing = { x: activePhase.toX, y: activePhase.toY, timer: 1.8, maxTime: 1.8, color: col, label: lbl };
      }

      // Trigger GK dive when a shot starts
      if (activePhase.kind === 'shot') {
        const defSide = sim.ball.possSide === 'home' ? awayPlayers : homePlayers;
        const defGk = defSide.find((p) => getSlotPos(p) === 'GK');
        if (defGk && sim.players[defGk.player_id]) {
          sim.players[defGk.player_id].diveTimer = 1.1;
          sim.players[defGk.player_id].diveTargetY = clamp(activePhase.toY, 42, 58);
        }
      }
    }
  }

  // Update ball position from active phase
  sim.passHint = null;
  if (activePhase && !st.halftime && !st.finished) {
    const t = clamp(sim.phaseElapsed / Math.max(0.01, activePhase.duration), 0, 1);
    const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

    if (activePhase.kind === 'carry') {
      sim.ball.inFlight = false;
      sim.ball.carrierId = activePhase.fromId;
      const carrierSp = sim.players[activePhase.fromId];
      if (carrierSp) {
        // Ball stays slightly ahead of carrier's feet in facing direction
        sim.ball.x = carrierSp.x + Math.cos(carrierSp.angle) * 1.35;
        sim.ball.y = carrierSp.y + Math.sin(carrierSp.angle) * 1.35;
      } else {
        sim.ball.x = sim.phaseStartX + (activePhase.toX - sim.phaseStartX) * ease;
        sim.ball.y = sim.phaseStartY + (activePhase.toY - sim.phaseStartY) * ease;
      }
      sim.ball.z = Math.abs(Math.sin(sim.timeSec * 14)) * 0.06;
    } else if (activePhase.kind === 'pass' || activePhase.kind === 'shot') {
      sim.ball.inFlight = true;
      sim.ball.carrierId = null;
      // Track moving receiver for passes so passes connect cleanly into stride!
      let tx = activePhase.toX;
      let ty = activePhase.toY;
      if (activePhase.kind === 'pass' && activePhase.toId && sim.players[activePhase.toId]) {
        const rSp = sim.players[activePhase.toId];
        tx = activePhase.toX * 0.45 + rSp.x * 0.55;
        ty = activePhase.toY * 0.45 + rSp.y * 0.55;
      }
      // Fast start, slight grass friction deceleration for ground passes; fast zip for shots
      const flightT = activePhase.kind === 'shot' ? 1 - Math.pow(1 - t, 1.55) : 1 - Math.pow(1 - t, 1.35);
      sim.ball.x = sim.phaseStartX + (tx - sim.phaseStartX) * flightT;
      sim.ball.y = sim.phaseStartY + (ty - sim.phaseStartY) * flightT;
      sim.ball.z = 4 * t * (1 - t) * activePhase.loft;
      sim.ball.spin += dtReal * (activePhase.kind === 'shot' ? 28 : 16);

      sim.passHint = {
        x0: sim.phaseStartX,
        y0: sim.phaseStartY,
        x1: tx,
        y1: ty,
        alpha: (1 - t * 0.65) * (activePhase.kind === 'shot' ? 0.62 : 0.36),
        isShot: activePhase.kind === 'shot',
      };
    } else if (activePhase.kind === 'hold' || activePhase.kind === 'foul') {
      sim.ball.inFlight = false;
      sim.ball.carrierId = activePhase.outcome === 'goal' ? null : activePhase.fromId;
      sim.ball.x += (activePhase.toX - sim.ball.x) * Math.min(1, dtReal * 8);
      sim.ball.y += (activePhase.toY - sim.ball.y) * Math.min(1, dtReal * 8);
      sim.ball.z *= 0.85;
    }
  } else {
    // Halftime / fulltime / pre-kickoff
    const bx = st.ball?.x ?? 50;
    const by = st.ball?.y ?? 50;
    sim.ball.x += (bx - sim.ball.x) * Math.min(1, dtReal * 6);
    sim.ball.y += (by - sim.ball.y) * Math.min(1, dtReal * 6);
    sim.ball.z = 0;
    sim.ball.carrierId = st.ball?.carrier_id ?? null;
  }

  // Update ball trail
  if (sim.ball.inFlight || isPlaying) {
    sim.ballTrail.push({ x: sim.ball.x, y: sim.ball.y, z: sim.ball.z, alpha: 1 });
    if (sim.ballTrail.length > 12) sim.ballTrail.shift();
  }
  for (let i = sim.ballTrail.length - 1; i >= 0; i--) {
    sim.ballTrail[i].alpha -= dtReal * (sim.ball.inFlight ? 2.4 : 4.2);
    if (sim.ballTrail[i].alpha <= 0) sim.ballTrail.splice(i, 1);
  }

  // Identify active defenders pressing the ball
  const defSideList = sim.ball.possSide === 'home' ? awayPlayers : homePlayers;
  const defTeamObj = sim.ball.possSide === 'home' ? st.away : st.home;
  const pressCount = (defTeamObj?.pressing ?? 1) === 2 ? 2 : 1;
  const pressers = new Set<number>();
  if (!st.halftime && !st.finished && Number(st.minute ?? 0) > 0) {
    const scored = defSideList
      .filter((p) => getSlotPos(p) !== 'GK')
      .map((p) => {
        const sp = sim.players[p.player_id];
        const d = Math.hypot((sp?.x ?? p.x) - sim.ball.x, (sp?.y ?? p.y) - sim.ball.y);
        return { id: p.player_id, d };
      })
      .sort((a, b) => a.d - b.d);
    for (let i = 0; i < Math.min(pressCount, scored.length); i++) {
      if (scored[i].d < 34) pressers.add(scored[i].id);
    }
  }

  // Compute live tactical targets for all 22 players
  const targets: Record<number, { tx: number; ty: number; urgent: boolean }> = {};
  const bx = sim.ball.x;
  const by = sim.ball.y;

  for (const { p, isAway } of allPlayers) {
    const teamObj = isAway ? st.away : st.home;
    const hasBall = (isAway && sim.ball.possSide === 'away') || (!isAway && sim.ball.possSide === 'home');
    const dir = isAway ? -1 : 1;
    const slot = getSlotPos(p);
    const { bx: baseX, by: baseY } = baseCoords(p, isAway);
    const ment = teamObj?.mentality ?? 0;
    const press = teamObj?.pressing ?? 1;
    const width = teamObj?.width ?? 1;

    let tx = baseX;
    let ty = baseY;
    let urgent = false;

    if (st.halftime || st.finished || (Number(st.minute ?? 0) === 0 && !isPlaying)) {
      // Authentic kickoff formation: each team strictly in its own half!
      if (slot === 'GK') {
        tx = isAway ? 95.2 : 4.8;
        ty = 50;
      } else {
        const ownX = isAway
          ? 52 + (baseX - 10) * 0.44
          : 48 - (90 - baseX) * 0.44;
        tx = isAway ? clamp(ownX, 52.5, 92) : clamp(ownX, 8, 47.5);
        ty = clamp(baseY, 12, 88);
      }
    } else if (slot === 'GK') {
      const sp = sim.players[p.player_id];
      if (sp && sp.diveTimer > 0) {
        sp.diveTimer = Math.max(0, sp.diveTimer - dtReal);
        tx = isAway ? 96.4 : 3.6;
        ty = sp.diveTargetY;
        urgent = true;
      } else {
        const ballDistFromGoal = isAway ? 100 - bx : bx;
        const stepOut = ballDistFromGoal < 35 ? 2.4 : ballDistFromGoal < 55 ? 1.2 : 0;
        tx = isAway ? 95.8 - stepOut : 4.2 + stepOut;
        ty = clamp(50 + (by - 50) * 0.22, 41, 59);
      }
    } else if (activePhase && activePhase.fromId === p.player_id && activePhase.kind === 'carry') {
      // Ball carrier drives smoothly toward carry target
      tx = activePhase.toX;
      ty = activePhase.toY;
      urgent = true;
    } else if (activePhase && activePhase.toId === p.player_id && activePhase.kind === 'pass') {
      // Pass receiver moves proactively to meet the pass in space!
      tx = activePhase.toX;
      ty = activePhase.toY;
      urgent = true;
    } else if (activePhase && activePhase.kind === 'foul' && activePhase.foulerId === p.player_id) {
      // Fouler closes right onto the foul spot
      tx = activePhase.toX - dir * 1.8;
      ty = activePhase.toY + 1.4;
      urgent = true;
    } else if (pressers.has(p.player_id)) {
      // Active defender closes down ball carrier on goal-side
      const goalX = isAway ? 96 : 4;
      const dx = goalX - bx;
      const dy = 50 - by;
      const len = Math.max(1, Math.hypot(dx, dy));
      tx = clamp(bx + (dx / len) * 3.1, 6, 94);
      ty = clamp(by + (dy / len) * 2.6, 6, 94);
      urgent = true;
    } else {
      // Coordinated team shape: attacking expansion & off-the-ball runs vs defensive compactness
      const widthScale = hasBall
        ? width === 2
          ? 1.16
          : width === 0
          ? 0.92
          : 1.05
        : 0.84;
      const mentShift = ment * 4.4 * dir;
      const pressShift = (press - 1) * 3.2 * dir * (hasBall ? 0.45 : 1.0);
      const pullX = (bx - 50) * (hasBall ? 0.52 : 0.46);
      const pullY = (by - 50) * (hasBall ? 0.30 : 0.38);

      // Subtle living off-the-ball breathing & channel runs
      const phaseSeed = (p.player_id % 19) * 0.7;
      const runWaveX = Math.sin(sim.timeSec * 1.35 + phaseSeed) * (hasBall ? 3.2 : 1.5);
      const runWaveY = Math.cos(sim.timeSec * 1.15 + phaseSeed * 1.3) * (hasBall ? 2.6 : 1.4);

      let extraRunX = 0;
      let extraRunY = 0;
      if (hasBall) {
        if (slot === 'ST') {
          // Striker pushes high onto defensive shoulder & attacks penalty box
          extraRunX = dir * 6.5;
          extraRunY = (by > 50 ? -6 : 6) + Math.sin(sim.timeSec * 1.6 + phaseSeed) * 4;
        } else if (slot === 'LW' || slot === 'RW' || slot === 'LM' || slot === 'RM') {
          // Wingers stretch flanks or cut inside in final third
          const inFinalThird = isAway ? bx < 35 : bx > 65;
          extraRunX = dir * 5.2;
          extraRunY = inFinalThird ? (baseY < 50 ? 6 : -6) : baseY < 50 ? -4 : 4;
        } else if (slot === 'LB' || slot === 'RB' || slot === 'LWB' || slot === 'RWB') {
          // Fullback overlaps when ball is on their wing
          const sameFlank = (baseY < 50 && by < 50) || (baseY > 50 && by > 50);
          extraRunX = dir * (sameFlank ? 7.0 : 2.0);
        }
      }

      tx = baseX + pullX + mentShift + pressShift + extraRunX + runWaveX;
      ty = 50 + (baseY - 50) * widthScale + pullY + extraRunY + runWaveY;
    }

    targets[p.player_id] = {
      tx: clamp(tx, 4.5, 95.5),
      ty: clamp(ty, 5.5, 94.5),
      urgent,
    };
  }

  // Soft separation repulsion so players maintain realistic spacing & never stack
  const ids = allPlayers.map((x) => x.p.player_id);
  for (let i = 0; i < ids.length; i++) {
    const idA = ids[i];
    const tA = targets[idA];
    if (tA.urgent) continue;
    for (let j = i + 1; j < ids.length; j++) {
      const idB = ids[j];
      const tB = targets[idB];
      const dx = tA.tx - tB.tx;
      const dy = tA.ty - tB.ty;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < 4.2) {
        const push = (4.2 - d) * 0.45;
        const ux = dx / d;
        const uy = dy / d;
        tA.tx = clamp(tA.tx + ux * push, 4.5, 95.5);
        tA.ty = clamp(tA.ty + uy * push, 5.5, 94.5);
        if (!tB.urgent) {
          tB.tx = clamp(tB.tx - ux * push, 4.5, 95.5);
          tB.ty = clamp(tB.ty - uy * push, 5.5, 94.5);
        }
      }
    }
  }

  // Smooth exponential movement & directional facing rotation
  const speedScale = clamp(matchDtSec / Math.max(0.001, dtReal) / 4, 0.7, 3.6);
  for (const { p } of allPlayers) {
    const sp = sim.players[p.player_id];
    const tgt = targets[p.player_id];
    if (!sp || !tgt) continue;

    const k = (tgt.urgent ? 5.6 : 2.9) * Math.min(2.6, 0.75 + speedScale * 0.42);
    const alpha = 1 - Math.exp(-k * dtReal);
    const nx = sp.x + (tgt.tx - sp.x) * alpha;
    const ny = sp.y + (tgt.ty - sp.y) * alpha;
    sp.vx = (nx - sp.x) / Math.max(0.004, dtReal);
    sp.vy = (ny - sp.y) / Math.max(0.004, dtReal);
    sp.x = nx;
    sp.y = ny;

    // Face movement direction when sprinting, otherwise smoothly track the ball
    const spd = Math.hypot(sp.vx, sp.vy);
    const desiredAngle =
      spd > 2.4
        ? Math.atan2(sp.vy, sp.vx)
        : Math.atan2(sim.ball.y - sp.y, sim.ball.x - sp.x);
    let diff = desiredAngle - sp.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    sp.angle += diff * Math.min(1, dtReal * 10);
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
  stamina: number;
  isCarrier: boolean;
  teamTone: 'home' | 'away';
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Renders the ultra-HD 1080x680 broadcast stadium, 2.5D directional players,
 * 3D-height soccer ball, passing lines, animated goal net ripple, and zero-overlap nameplates.
 */
export function renderBroadcastCanvas(
  canvas: HTMLCanvasElement,
  st: any,
  sim: BroadcastSimState
): void {
  const W = 1080;
  const H = 680;
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const targetW = Math.round(W * dpr);
  const targetH = Math.round(H * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const padX = 52;
  const padY = 42;
  const pw = W - padX * 2;
  const ph = H - padY * 2;
  const toX = (x: number) => padX + (x / 100) * pw;
  const toY = (y: number) => padY + (y / 100) * ph;

  // 1. Stadium Outer Track & Broadcast Surround
  const surroundGrad = ctx.createLinearGradient(0, 0, 0, H);
  surroundGrad.addColorStop(0, '#0E3A22');
  surroundGrad.addColorStop(0.5, '#134D2D');
  surroundGrad.addColorStop(1, '#0D351F');
  ctx.fillStyle = surroundGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle LED Perimeter Ad Boards (Top & Bottom)
  const drawPerimeterBoard = (yPos: number) => {
    roundRectPath(ctx, padX + 18, yPos, pw - 36, 13, 3);
    ctx.fillStyle = '#0F172A';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.save();
    ctx.font = '700 8.5px "Barlow Condensed", "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const segs = [
      { txt: 'PITCH CHRONICLE', col: '#34D399' },
      { txt: '绿茵纪元 · MATCHDAY LIVE', col: '#F8FAFC' },
      { txt: `${st.home?.club_name || 'HOME'} vs ${st.away?.club_name || 'AWAY'}`, col: '#FDE047' },
      { txt: 'TACTICAL BROADCAST 2D', col: '#38BDF8' },
      { txt: 'PITCH CHRONICLE', col: '#34D399' },
    ];
    const segW = (pw - 36) / segs.length;
    segs.forEach((sg, idx) => {
      ctx.fillStyle = sg.col;
      ctx.fillText(sg.txt, padX + 18 + segW * (idx + 0.5), yPos + 6.8);
    });
    ctx.restore();
  };
  drawPerimeterBoard(10);
  drawPerimeterBoard(H - 23);

  // Technical Dugout Boxes along Top Touchline
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([4, 3]);
  ctx.strokeRect(W / 2 - 140, padY - 14, 92, 11);
  ctx.strokeRect(W / 2 + 48, padY - 14, 92, 11);
  ctx.setLineDash([]);

  // 2. Precision-Mowed Broadcast Grass Pitch (16 stripes + subtle cross-mow)
  ctx.save();
  ctx.beginPath();
  ctx.rect(padX, padY, pw, ph);
  ctx.clip();

  const stripes = 16;
  const sw = pw / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#1E8447' : '#269653';
    ctx.fillRect(padX + i * sw, padY, sw + 0.8, ph);
  }

  // Subtle horizontal cross-cut grass sheen for broadcast realism
  const hStripes = 10;
  const sh = ph / hStripes;
  for (let j = 0; j < hStripes; j++) {
    if (j % 2 === 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.028)';
      ctx.fillRect(padX, padY + j * sh, pw, sh);
    }
  }

  // Stadium 4-corner floodlight soft specular sheen
  const centerLight = ctx.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, W * 0.58);
  centerLight.addColorStop(0, 'rgba(255,255,255,0.08)');
  centerLight.addColorStop(0.68, 'rgba(255,255,255,0.0)');
  centerLight.addColorStop(1, 'rgba(0,0,0,0.16)');
  ctx.fillStyle = centerLight;
  ctx.fillRect(padX, padY, pw, ph);
  ctx.restore();

  // 3. Crisp Complete FIFA Pitch Markings
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 2.1;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeRect(padX, padY, pw, ph);

  // Halfway Line, Center Circle & Kickoff Spot
  ctx.beginPath();
  ctx.moveTo(W / 2, padY);
  ctx.lineTo(W / 2, padY + ph);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(W / 2, H / 2, ph * 0.162, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(W / 2, H / 2, 3.8, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  // 18-Yard & 6-Yard Penalty Boxes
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

  // Penalty Spots & D-Arcs
  const penSpotDist = pw * 0.11;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(padX + penSpotDist, H / 2, 3.0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(padX + pw - penSpotDist, H / 2, 3.0, 0, Math.PI * 2);
  ctx.fill();

  const dRad = ph * 0.145;
  const dAng = Math.acos((boxW - penSpotDist) / dRad);
  ctx.beginPath();
  ctx.arc(padX + penSpotDist, H / 2, dRad, -dAng, dAng);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(padX + pw - penSpotDist, H / 2, dRad, Math.PI - dAng, Math.PI + dAng);
  ctx.stroke();

  // 4 Corner Arcs & Corner Flags
  const cRad = 13;
  ctx.beginPath(); ctx.arc(padX, padY, cRad, 0, Math.PI / 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(padX + pw, padY, cRad, Math.PI / 2, Math.PI); ctx.stroke();
  ctx.beginPath(); ctx.arc(padX, padY + ph, cRad, -Math.PI / 2, 0); ctx.stroke();
  ctx.beginPath(); ctx.arc(padX + pw, padY + ph, cRad, Math.PI, Math.PI * 1.5); ctx.stroke();

  const drawCornerFlag = (cx: number, cy: number, flipX: number) => {
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + flipX * 8, cy - 3);
    ctx.lineTo(cx, cy - 6);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
  };
  drawCornerFlag(padX, padY, -1);
  drawCornerFlag(padX + pw, padY, 1);
  drawCornerFlag(padX, padY + ph, -1);
  drawCornerFlag(padX + pw, padY + ph, 1);

  // 4. 3D Goal Frames & Animated Netting
  const gW = 22;
  const gH = ph * 0.175;
  const gY = padY + (ph - gH) / 2;
  const drawGoalNet = (side: 'left' | 'right') => {
    const gx = side === 'left' ? padX - gW : padX + pw;
    const ripple = sim.goalRipple && sim.goalRipple.side === side ? sim.goalRipple : null;
    const bulge = ripple ? Math.sin(ripple.timer * 22) * (ripple.timer / 2.2) * 5.5 : 0;

    ctx.save();
    // Goal shadow on turf
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(gx + (side === 'left' ? -2 : 2), gY + 3, gW, gH);

    // Translucent net fill
    ctx.fillStyle = ripple ? 'rgba(254, 240, 138, 0.28)' : 'rgba(255, 255, 255, 0.14)';
    ctx.beginPath();
    if (side === 'left') {
      ctx.moveTo(gx + gW, gY);
      ctx.quadraticCurveTo(gx - bulge, gY + gH / 2, gx, gY + gH);
      ctx.lineTo(gx + gW, gY + gH);
      ctx.lineTo(gx + gW, gY);
    } else {
      ctx.moveTo(gx, gY);
      ctx.lineTo(gx + gW, gY);
      ctx.quadraticCurveTo(gx + gW + bulge, gY + gH / 2, gx + gW, gY + gH);
      ctx.lineTo(gx, gY + gH);
    }
    ctx.closePath();
    ctx.fill();

    // Fine net mesh lines
    ctx.beginPath();
    ctx.rect(gx - Math.abs(bulge), gY, gW + Math.abs(bulge) * 2, gH);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.lineWidth = 0.85;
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

    // Solid metallic posts & crossbar
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.8;
    ctx.strokeRect(gx, gY, gW, gH);

    // Bright post caps on goal line
    const postX = side === 'left' ? padX : padX + pw;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath(); ctx.arc(postX, gY, 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(postX, gY + gH, 3.2, 0, Math.PI * 2); ctx.fill();
  };
  drawGoalNet('left');
  drawGoalNet('right');
  ctx.restore();

  // 5. Subtle Live Passing / Shooting Trajectory Arc on Turf
  if (sim.passHint && sim.passHint.alpha > 0.03) {
    const h = sim.passHint;
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash(h.isShot ? [7, 4] : [5, 5]);
    ctx.moveTo(toX(h.x0), toY(h.y0));
    ctx.lineTo(toX(h.x1), toY(h.y1));
    ctx.strokeStyle = h.isShot
      ? `rgba(250, 204, 21, ${h.alpha})`
      : `rgba(255, 255, 255, ${h.alpha})`;
    ctx.lineWidth = h.isShot ? 2.4 : 1.6;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 6. Tactical Action Rings (Goal / Save / Foul / Card)
  if (sim.fxRing) {
    const fx = sim.fxRing;
    const progress = 1 - fx.timer / fx.maxTime;
    const rx = toX(fx.x);
    const ry = toY(fx.y);
    ctx.save();
    ctx.beginPath();
    ctx.arc(rx, ry, 14 + progress * 34, 0, Math.PI * 2);
    ctx.strokeStyle = fx.color;
    ctx.globalAlpha = Math.max(0, 1 - progress);
    ctx.lineWidth = 3;
    ctx.stroke();
    if (fx.label) {
      ctx.globalAlpha = Math.min(1, (1 - progress) * 1.4);
      ctx.font = '900 12px "Noto Sans SC", sans-serif';
      const tw = ctx.measureText(fx.label).width + 14;
      roundRectPath(ctx, rx - tw / 2, ry - 32 - progress * 12, tw, 20, 6);
      ctx.fillStyle = '#0F172A';
      ctx.fill();
      ctx.strokeStyle = fx.color;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = fx.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(fx.label, rx, ry - 22 - progress * 12);
    }
    ctx.restore();
  }

  // 7. Render 2.5D Directional Players & Collect Labels for Collision-Free Layout
  const labelBoxes: LabelBox[] = [];

  const drawTeamPlayers = (
    players: BroadcastPlayer[],
    primary: string,
    accent: string,
    gkColor: string,
    teamTone: 'home' | 'away'
  ) => {
    for (const p of players) {
      const sp = sim.players[p.player_id] || { x: p.x, y: p.y, vx: 0, vy: 0, angle: teamTone === 'away' ? Math.PI : 0, diveTimer: 0, diveTargetY: 50 };
      const px = toX(sp.x);
      const py = toY(sp.y);
      const isGk = getSlotPos(p) === 'GK';
      const isCarrier = sim.ball.carrierId === p.player_id;
      const bodyColor = isGk ? gkColor : primary;

      // Active ball-carrier pulsing golden tactical aura
      if (isCarrier) {
        const pulse = 1 + Math.sin(sim.timeSec * 8) * 0.08;
        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, 20 * pulse, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(250, 204, 21, 0.20)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.92)';
        ctx.stroke();
        ctx.restore();
      }

      // Soft grounded floodlight contact shadow
      ctx.beginPath();
      ctx.ellipse(px + 2, py + 11.5, 13.5, 5.2, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.30)';
      ctx.fill();

      // 2.5D Rotated Athletic Shoulders + Facing Chevron
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(sp.angle);

      // Forward facing subtle directional pointer
      ctx.beginPath();
      ctx.moveTo(15.5, 0);
      ctx.lineTo(10.5, -4.5);
      ctx.lineTo(10.5, 4.5);
      ctx.closePath();
      ctx.fillStyle = isCarrier ? '#FDE047' : 'rgba(255,255,255,0.82)';
      ctx.fill();

      // Athletic Shoulders / Jersey Torso Capsule (perpendicular to facing angle)
      roundRectPath(ctx, -7.5, -14.5, 15, 29, 7.2);
      ctx.fillStyle = bodyColor;
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

      // Subtle shoulder sleeve accent stripes
      ctx.fillStyle = isGk ? '#FEF08A' : accent;
      ctx.fillRect(-3.5, -13.5, 7, 3.5);
      ctx.fillRect(-3.5, 10, 7, 3.5);
      ctx.restore();

      // Centered Crisp Circular Kit Medallion (keeps shirt number upright & super readable)
      ctx.beginPath();
      ctx.arc(px, py, 10.6, 0, Math.PI * 2);
      ctx.fillStyle = bodyColor;
      ctx.fill();

      // 3D studio top-left specular highlight
      const gloss = ctx.createRadialGradient(px - 3.5, py - 4, 1, px, py, 11.5);
      gloss.addColorStop(0, 'rgba(255,255,255,0.34)');
      gloss.addColorStop(0.55, 'rgba(255,255,255,0.0)');
      gloss.addColorStop(1, 'rgba(0,0,0,0.24)');
      ctx.fillStyle = gloss;
      ctx.fill();

      ctx.lineWidth = isCarrier ? 2.2 : 1.7;
      ctx.strokeStyle = isCarrier ? '#FDE047' : '#FFFFFF';
      ctx.stroke();

      // Crisp Shirt Number
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 11.5px "Barlow Condensed", "Inter", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(p.shirt_num), px, py + 0.6);

      // Yellow card micro-indicator on player shoulder if booked
      if ((p.yellow || 0) >= 1) {
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(px + 9, py - 12, 5, 7);
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(px + 9, py - 12, 5, 7);
      }

      // Queue nameplate box for collision-free placement
      const rawLast = shortPlayerName(p.name);
      const shortName = rawLast.length > 5 ? rawLast.slice(0, 5) : rawLast;
      ctx.font = '700 10.5px "Noto Sans SC", sans-serif';
      const w = Math.max(36, Math.ceil(ctx.measureText(shortName).width + 12));
      const h = 16;
      const defaultY = teamTone === 'away' ? py - 24 : py + 23;
      labelBoxes.push({
        pid: p.player_id,
        px,
        py,
        cx: px,
        cy: clamp(defaultY, padY + 10, padY + ph - 12),
        w,
        h,
        text: shortName,
        stamina: p.stamina ?? 90,
        isCarrier,
        teamTone,
      });
    }
  };

  drawTeamPlayers(st.home?.players || [], '#1D4ED8', '#60A5FA', '#D97706', 'home');
  drawTeamPlayers(st.away?.players || [], '#DC2626', '#FCA5A5', '#0891B2', 'away');

  // 8. 3D Height-Aware Soccer Ball & Motion Trail
  const bxPx = toX(sim.ball.x);
  const byPx = toY(sim.ball.y);
  const bz = clamp(sim.ball.z, 0, 1);

  for (let i = 0; i < sim.ballTrail.length - 1; i++) {
    const pt = sim.ballTrail[i];
    const txPx = toX(pt.x);
    const tyPx = toY(pt.y) - pt.z * 13;
    const ratio = (i + 1) / sim.ballTrail.length;
    ctx.beginPath();
    ctx.arc(txPx, tyPx, 4.6 * ratio, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 255, 255, ${Math.max(0, pt.alpha * 0.28 * ratio)})`;
    ctx.fill();
  }

  // Ball ground shadow (offsets & shrinks cleanly with aerial height z)
  ctx.beginPath();
  ctx.ellipse(
    bxPx + 2 + bz * 6,
    byPx + 5.5 + bz * 4,
    Math.max(3.5, 6.8 - bz * 2.2),
    Math.max(1.8, 3.2 - bz * 1.0),
    0,
    0,
    Math.PI * 2
  );
  ctx.fillStyle = `rgba(0,0,0,${Math.max(0.14, 0.34 - bz * 0.16)})`;
  ctx.fill();

  // Elevated ball sprite
  const ballDrawY = byPx - bz * 14;
  const ballR = 6.6 + bz * 2.6;
  ctx.save();
  ctx.beginPath();
  ctx.arc(bxPx, ballDrawY, ballR, 0, Math.PI * 2);
  const ballGrad = ctx.createRadialGradient(bxPx - 2, ballDrawY - 2.5, 1, bxPx, ballDrawY, ballR + 1);
  ballGrad.addColorStop(0, '#FFFFFF');
  ballGrad.addColorStop(0.72, '#E2E8F0');
  ballGrad.addColorStop(1, '#94A3B8');
  ctx.fillStyle = ballGrad;
  ctx.fill();
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = '#0F172A';
  ctx.stroke();

  // Rotating soccer ball pentagon panels
  ctx.translate(bxPx, ballDrawY);
  ctx.rotate(sim.ball.spin);
  ctx.fillStyle = '#1E293B';
  ctx.beginPath();
  ctx.arc(0, 0, ballR * 0.34, 0, Math.PI * 2);
  ctx.fill();
  for (let pIdx = 0; pIdx < 3; pIdx++) {
    const ang = (pIdx * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.arc(Math.cos(ang) * ballR * 0.72, Math.sin(ang) * ballR * 0.72, ballR * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 9. Zero-Overlap Smart Nameplate Collision Resolver (8 iterations: box-box + player disc clearance)
  const gapX = 6;
  const gapY = 7;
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
            const shift = overlapY / 2 + 0.8;
            a.cy += dirY * shift;
            b.cy -= dirY * shift;
          } else {
            const dirX = a.cx <= b.cx ? -1 : 1;
            const shift = overlapX / 2 + 0.8;
            a.cx += dirX * shift;
            b.cx -= dirX * shift;
          }
        }
      }
      a.cx = clamp(a.cx, padX + a.w / 2 + 4, padX + pw - a.w / 2 - 4);
      a.cy = clamp(a.cy, padY + a.h / 2 + 4, padY + ph - a.h / 2 - 6);
    }
  }

  // Draw crisp, non-overlapping nameplates & micro-stamina bars
  for (const lb of labelBoxes) {
    const distFromAnchor = Math.hypot(lb.cx - lb.px, lb.cy - lb.py);
    if (distFromAnchor > 27) {
      ctx.beginPath();
      ctx.moveTo(lb.px, lb.py);
      ctx.lineTo(lb.cx, lb.cy);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    const x0 = lb.cx - lb.w / 2;
    const y0 = lb.cy - lb.h / 2;
    roundRectPath(ctx, x0, y0, lb.w, lb.h, 4.5);
    ctx.fillStyle = lb.isCarrier ? 'rgba(15, 23, 42, 0.94)' : 'rgba(15, 23, 42, 0.80)';
    ctx.fill();
    ctx.strokeStyle = lb.isCarrier
      ? '#FACC15'
      : lb.teamTone === 'home'
      ? 'rgba(96, 165, 250, 0.55)'
      : 'rgba(248, 113, 113, 0.55)';
    ctx.lineWidth = lb.isCarrier ? 1.2 : 0.8;
    ctx.stroke();

    ctx.fillStyle = lb.isCarrier ? '#FEF08A' : '#F8FAFC';
    ctx.font = '700 10.5px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lb.text, lb.cx, lb.cy + 0.5);

    // Compact stamina micro-bar tucked cleanly at bottom edge of pill
    const stamPct = clamp((lb.stamina ?? 90) / 100, 0.08, 1);
    const barW = Math.max(24, lb.w - 8);
    const bx0 = lb.cx - barW / 2;
    const by0 = y0 + lb.h + 1.8;
    roundRectPath(ctx, bx0, by0, barW, 2.6, 1.3);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
    ctx.fill();
    roundRectPath(ctx, bx0, by0, Math.max(3, barW * stamPct), 2.6, 1.3);
    ctx.fillStyle = stamPct >= 0.72 ? '#22C55E' : stamPct >= 0.55 ? '#F59E0B' : '#EF4444';
    ctx.fill();
  }

  // 10. Live Possession Broadcast Pill (Bottom-Left Turf Corner, non-obtrusive)
  if (!st.halftime && !st.finished && Number(st.minute ?? 0) > 0) {
    const possClub = sim.ball.possSide === 'home' ? st.home?.club_name : st.away?.club_name;
    const possDot = sim.ball.possSide === 'home' ? '#3B82F6' : '#EF4444';
    const label = `${possClub || ''} 控球组织`;
    ctx.save();
    ctx.font = '700 10.5px "Noto Sans SC", sans-serif';
    const tw = ctx.measureText(label).width + 26;
    const px0 = padX + 10;
    const py0 = padY + ph - 26;
    roundRectPath(ctx, px0, py0, tw, 20, 6);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.76)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px0 + 10, py0 + 10, 4, 0, Math.PI * 2);
    ctx.fillStyle = possDot;
    ctx.fill();
    ctx.fillStyle = '#F8FAFC';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, px0 + 19, py0 + 10.5);
    ctx.restore();
  }
}

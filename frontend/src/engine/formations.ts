export interface FormationSlot {
  label: string;
  pos: string;
  x: number;
  y: number;
}

export const FORMATIONS: Record<string, FormationSlot[]> = {
  '4-3-3': [
    { label: 'GK', pos: 'GK', x: 7, y: 50 },
    { label: 'LB', pos: 'LB', x: 24, y: 15 },
    { label: 'LCB', pos: 'CB', x: 22, y: 38 },
    { label: 'RCB', pos: 'CB', x: 22, y: 62 },
    { label: 'RB', pos: 'RB', x: 24, y: 85 },
    { label: 'DM', pos: 'DM', x: 42, y: 50 },
    { label: 'LCM', pos: 'CM', x: 54, y: 30 },
    { label: 'RCM', pos: 'CM', x: 54, y: 70 },
    { label: 'LW', pos: 'LW', x: 76, y: 17 },
    { label: 'ST', pos: 'ST', x: 82, y: 50 },
    { label: 'RW', pos: 'RW', x: 76, y: 83 },
  ],
  '4-2-3-1': [
    { label: 'GK', pos: 'GK', x: 7, y: 50 },
    { label: 'LB', pos: 'LB', x: 24, y: 15 },
    { label: 'LCB', pos: 'CB', x: 22, y: 38 },
    { label: 'RCB', pos: 'CB', x: 22, y: 62 },
    { label: 'RB', pos: 'RB', x: 24, y: 85 },
    { label: 'LDM', pos: 'DM', x: 42, y: 36 },
    { label: 'RDM', pos: 'DM', x: 42, y: 64 },
    { label: 'LW', pos: 'LW', x: 66, y: 17 },
    { label: 'AM', pos: 'AM', x: 65, y: 50 },
    { label: 'RW', pos: 'RW', x: 66, y: 83 },
    { label: 'ST', pos: 'ST', x: 83, y: 50 },
  ],
  '4-4-2': [
    { label: 'GK', pos: 'GK', x: 7, y: 50 },
    { label: 'LB', pos: 'LB', x: 24, y: 15 },
    { label: 'LCB', pos: 'CB', x: 22, y: 38 },
    { label: 'RCB', pos: 'CB', x: 22, y: 62 },
    { label: 'RB', pos: 'RB', x: 24, y: 85 },
    { label: 'LM', pos: 'LW', x: 52, y: 16 },
    { label: 'LCM', pos: 'CM', x: 48, y: 39 },
    { label: 'RCM', pos: 'CM', x: 48, y: 61 },
    { label: 'RM', pos: 'RW', x: 52, y: 84 },
    { label: 'LST', pos: 'ST', x: 80, y: 38 },
    { label: 'RST', pos: 'ST', x: 80, y: 62 },
  ],
  '3-5-2': [
    { label: 'GK', pos: 'GK', x: 7, y: 50 },
    { label: 'LCB', pos: 'CB', x: 22, y: 24 },
    { label: 'CCB', pos: 'CB', x: 20, y: 50 },
    { label: 'RCB', pos: 'CB', x: 22, y: 76 },
    { label: 'LWB', pos: 'LB', x: 46, y: 12 },
    { label: 'DM', pos: 'DM', x: 41, y: 50 },
    { label: 'LCM', pos: 'CM', x: 55, y: 32 },
    { label: 'RCM', pos: 'CM', x: 55, y: 68 },
    { label: 'RWB', pos: 'RB', x: 46, y: 88 },
    { label: 'LST', pos: 'ST', x: 80, y: 38 },
    { label: 'RST', pos: 'ST', x: 80, y: 62 },
  ],
  '3-4-2-1': [
    { label: 'GK', pos: 'GK', x: 7, y: 50 },
    { label: 'LCB', pos: 'CB', x: 22, y: 24 },
    { label: 'CCB', pos: 'CB', x: 20, y: 50 },
    { label: 'RCB', pos: 'CB', x: 22, y: 76 },
    { label: 'LWB', pos: 'LB', x: 48, y: 12 },
    { label: 'LCM', pos: 'CM', x: 45, y: 38 },
    { label: 'RCM', pos: 'CM', x: 45, y: 62 },
    { label: 'RWB', pos: 'RB', x: 48, y: 88 },
    { label: 'LAM', pos: 'AM', x: 69, y: 32 },
    { label: 'RAM', pos: 'AM', x: 69, y: 68 },
    { label: 'ST', pos: 'ST', x: 83, y: 50 },
  ],
  '4-1-4-1': [
    { label: 'GK', pos: 'GK', x: 7, y: 50 },
    { label: 'LB', pos: 'LB', x: 24, y: 15 },
    { label: 'LCB', pos: 'CB', x: 22, y: 38 },
    { label: 'RCB', pos: 'CB', x: 22, y: 62 },
    { label: 'RB', pos: 'RB', x: 24, y: 85 },
    { label: 'DM', pos: 'DM', x: 39, y: 50 },
    { label: 'LM', pos: 'LW', x: 58, y: 15 },
    { label: 'LCM', pos: 'CM', x: 56, y: 38 },
    { label: 'RCM', pos: 'CM', x: 56, y: 62 },
    { label: 'RM', pos: 'RW', x: 58, y: 85 },
    { label: 'ST', pos: 'ST', x: 82, y: 50 },
  ],
  '5-3-2': [
    { label: 'GK', pos: 'GK', x: 7, y: 50 },
    { label: 'LWB', pos: 'LB', x: 28, y: 12 },
    { label: 'LCB', pos: 'CB', x: 20, y: 31 },
    { label: 'CCB', pos: 'CB', x: 18, y: 50 },
    { label: 'RCB', pos: 'CB', x: 20, y: 69 },
    { label: 'RWB', pos: 'RB', x: 28, y: 88 },
    { label: 'DM', pos: 'DM', x: 44, y: 50 },
    { label: 'LCM', pos: 'CM', x: 54, y: 31 },
    { label: 'RCM', pos: 'CM', x: 54, y: 69 },
    { label: 'LST', pos: 'ST', x: 79, y: 38 },
    { label: 'RST', pos: 'ST', x: 79, y: 62 },
  ],
};

const POS_COMPAT: Record<string, Record<string, number>> = {
  GK: { GK: 1.0 },
  CB: { CB: 1.0, DM: 0.86, LB: 0.84, RB: 0.84, CM: 0.72 },
  LB: { LB: 1.0, RB: 0.88, CB: 0.84, LW: 0.82, DM: 0.78, CM: 0.74 },
  RB: { RB: 1.0, LB: 0.88, CB: 0.84, RW: 0.82, DM: 0.78, CM: 0.74 },
  DM: { DM: 1.0, CM: 0.94, CB: 0.86, AM: 0.8, LB: 0.76, RB: 0.76 },
  CM: { CM: 1.0, DM: 0.94, AM: 0.92, LW: 0.8, RW: 0.8, LB: 0.74, RB: 0.74 },
  AM: { AM: 1.0, CM: 0.92, LW: 0.89, RW: 0.89, ST: 0.86, DM: 0.78 },
  LW: { LW: 1.0, RW: 0.94, AM: 0.88, ST: 0.87, CM: 0.78, LB: 0.76 },
  RW: { RW: 1.0, LW: 0.94, AM: 0.88, ST: 0.87, CM: 0.78, RB: 0.76 },
  ST: { ST: 1.0, LW: 0.87, RW: 0.87, AM: 0.85, CM: 0.68 },
};

export function posFit(playerPos: string, slotPos: string): number {
  if (playerPos === slotPos) return 1.0;
  if (slotPos === 'GK' || playerPos === 'GK') return 0.35;
  return POS_COMPAT[slotPos]?.[playerPos] ?? 0.58;
}

export function autoPickLineup(players: any[], formation = '4-3-3'): { starters: number[]; bench: number[] } {
  const slots = FORMATIONS[formation] || FORMATIONS['4-3-3'];
  let avail = players.filter((p) => !p.injured_days && !p.is_youth);
  if (avail.length < 11) avail = players.filter((p) => !p.injured_days);
  if (avail.length < 11) avail = [...players];

  const used = new Set<number>();
  const starters: number[] = [];

  for (const sl of slots) {
    let best: any = null;
    let bestScore = -1;
    for (const p of avail) {
      if (used.has(p.player_id)) continue;
      const fit = posFit(p.pos, sl.pos);
      const eff = p.ovr * fit * (0.72 + 0.28 * ((p.fitness ?? 95) / 100));
      if (eff > bestScore) {
        bestScore = eff;
        best = p;
      }
    }
    if (best) {
      used.add(best.player_id);
      starters.push(best.player_id);
    }
  }

  const rem = avail.filter((p) => !used.has(p.player_id));
  const gks = rem.filter((p) => p.pos === 'GK').sort((a, b) => b.ovr - a.ovr);
  const out = rem.filter((p) => p.pos !== 'GK').sort((a, b) => b.ovr - a.ovr);
  const bench: number[] = [];
  if (gks[0]) bench.push(gks[0].player_id);
  for (const p of out) {
    if (bench.length >= 7) break;
    bench.push(p.player_id);
  }
  return { starters, bench };
}

// Unified API facade: uses client-side browser engine (100% GitHub Pages compatible!)
import { localApi } from './engine/worldEngine';

export const api = localApi;

export function fmtEur(val: number | undefined | null): string {
  const n = Number(val || 0);
  if (Math.abs(n) >= 1e8) return `€${(n / 1e6).toFixed(0)}M`;
  if (Math.abs(n) >= 1e6) return `€${(n / 1e6).toFixed(1)}M`;
  if (Math.abs(n) >= 1e3) return `€${(n / 1e3).toFixed(0)}K`;
  return `€${Math.round(n)}`;
}

export function fmtSeason(y: number): string {
  return `${y}/${String(y + 1).slice(-2)}`;
}

export function shortPlayerName(name: string): string {
  if (!name) return '';
  if (name === '克里斯蒂亚诺·罗纳尔多') return 'C罗';
  if (name.includes('·')) {
    const parts = name.split('·');
    return parts[parts.length - 1];
  }
  if (name.includes(' ')) {
    const parts = name.split(' ');
    return parts[parts.length - 1];
  }
  return name;
}

export const LEAGUE_ZH: Record<string, string> = {
  GB1: '英超联赛',
  ES1: '西甲联赛',
  IT1: '意甲联赛',
  L1: '德甲联赛',
  FR1: '法甲联赛',
  GB2: '英冠联赛',
  ES2: '西乙联赛',
  IT2: '意乙联赛',
  L2: '德乙联赛',
  FR2: '法乙联赛',
  UCL: '欧洲冠军联赛',
  UEL: '欧联杯',
  UECL: '欧协联',
  CUP: '国内杯赛',
  OTHER: '其他联赛',
  FREE: '自由市场',
};

export const POS_ZH: Record<string, string> = {
  GK: '门将',
  CB: '中卫',
  LB: '左后卫',
  RB: '右后卫',
  DM: '后腰',
  CM: '中前卫',
  AM: '前腰',
  LW: '左边锋',
  RW: '右边锋',
  ST: '前锋',
};

export function ovrBadgeClass(ovr: number): string {
  if (ovr >= 86) return 'bg-amber-100 text-amber-800 border-amber-300';
  if (ovr >= 79) return 'bg-emerald-100 text-emerald-800 border-emerald-300';
  if (ovr >= 72) return 'bg-sky-100 text-sky-800 border-sky-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export function posBadgeClass(pos: string): string {
  if (pos === 'GK') return 'bg-amber-50 text-amber-700 border-amber-200';
  if (['CB', 'LB', 'RB'].includes(pos)) return 'bg-blue-50 text-blue-700 border-blue-200';
  if (['DM', 'CM', 'AM'].includes(pos)) return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  return 'bg-rose-50 text-rose-700 border-rose-200';
}

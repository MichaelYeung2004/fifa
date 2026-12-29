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

const WEEKDAY_ZH_SHORT = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;

export function weekdayZh(dateStr?: string | null): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return WEEKDAY_ZH_SHORT[dow] || '';
}

export function fmtFullDateWithWeekday(dateStr?: string | null): string {
  if (!dateStr) return '';
  const wd = weekdayZh(dateStr);
  return wd ? `${dateStr} ${wd}` : dateStr;
}

export function fmtMatchDateTime(dateStr?: string | null, kickoffTime?: string | null, includeYear = false): string {
  if (!dateStr) return '';
  const base = includeYear ? dateStr : dateStr.slice(5);
  const wd = weekdayZh(dateStr);
  const parts = [base];
  if (wd) parts.push(wd);
  if (kickoffTime) parts.push(kickoffTime);
  return parts.join(' ');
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
  GB3: '英甲联赛',
  GB4: '英乙联赛',
  GB5: '英格兰全国联赛',
  GB21: '英格兰U21联赛',
  ES2: '西乙联赛',
  ES3: '西协甲联赛',
  ES4: '西协乙联赛',
  ES5: '西班牙低级别联赛',
  IT2: '意乙联赛',
  IT3: '意丙联赛',
  IT4: '意丁联赛',
  IT5: '意大利地区联赛',
  L2: '德乙联赛',
  L3: '德丙联赛',
  L4: '德国地区联赛',
  L5: '德国高级联赛',
  FR2: '法乙联赛',
  FR3: '法丙联赛',
  FR4: '法丁联赛',
  FR5: '法国低级别联赛',
  UCL: '欧洲冠军联赛',
  UEL: '欧联杯',
  UECL: '欧协联',
  CUP: '国内杯赛',
  LCUP: '联赛杯',
  SA1: '沙特职业联赛',
  PO1: '葡超联赛',
  PO2: '葡甲联赛',
  PT23: '葡萄牙U23联赛',
  NL1: '荷甲联赛',
  NL2: '荷乙联赛',
  TR1: '土超联赛',
  TR2: '土甲联赛',
  BE1: '比甲联赛',
  BE2: '比乙联赛',
  SC1: '苏超联赛',
  GR1: '希腊超级联赛',
  GRS2: '希腊甲级联赛',
  A1: '奥地利超级联赛',
  C1: '瑞士超级联赛',
  C2: '瑞士挑战联赛',
  DK1: '丹麦超级联赛',
  NO1: '挪威超级联赛',
  SE1: '瑞典超级联赛',
  SE2: '瑞典甲级联赛',
  UKR1: '乌克兰超级联赛',
  UKR2: '乌克兰甲级联赛',
  PL1: '波兰超级联赛',
  PL2: '波兰甲级联赛',
  TS1: '捷克甲级联赛',
  TS2: '捷克乙级联赛',
  KR1: '克罗地亚甲级联赛',
  SLO1: '斯洛伐克超级联赛',
  SK2: '斯洛伐克乙级联赛',
  UNG1: '匈牙利甲级联赛',
  UN2: '匈牙利乙级联赛',
  RU1: '俄超联赛',
  RU2: '俄甲联赛',
  MLS1: '美职联',
  USL: '美国冠军联赛',
  MEXA: '墨西哥超级联赛',
  MEXB: '墨西哥超级联赛',
  MEX2: '墨西哥甲级联赛',
  BRA1: '巴甲联赛',
  BRA2: '巴乙联赛',
  ARG1: '阿超联赛',
  ARG2: '阿乙联赛',
  ARG3: '阿丙联赛',
  CSL: '中超联赛',
  JAP1: '日职联',
  JAP2: '日乙联赛',
  RSK1: '韩国K联赛',
  AUS1: '澳大利亚A联赛',
  QSL: '卡塔尔星级联赛',
  OTHER: '海外其他联赛',
  FREE: '自由市场',
};

const COUNTRY_NAME_FIX: Record<string, string> = {
  '图尔基耶': '土耳其',
  '莫纳科': '法国',
  '利埃克特恩斯': '列支敦士登',
  '安多拉': '安道尔',
};

export function clubLeagueLabel(leagueCode?: string, country?: string): string {
  const code = String(leagueCode || '').trim();
  if (code && code !== 'OTHER' && LEAGUE_ZH[code]) return LEAGUE_ZH[code];
  if (code) {
    if (code.startsWith('IT3')) return '意丙联赛';
    if (code.startsWith('IT4')) return '意丁联赛';
    if (code.startsWith('IJ') || code.startsWith('ITJ')) return '意大利青年联赛';
    if (code.startsWith('E3G')) return '西协甲联赛';
    if (code.startsWith('CN2') || code.startsWith('C3')) return '法国全国联赛';
    if (code.startsWith('TR4') || code.startsWith('TR3')) return '土耳其低级别联赛';
    if (code.startsWith('PT3')) return '葡乙联赛';
    if (code === 'MNP3' || code === 'USC3') return '美国低级别联赛';
  }
  const rawCtry = String(country || '').trim();
  const cleanCtry = COUNTRY_NAME_FIX[rawCtry] || rawCtry;
  if (cleanCtry && cleanCtry !== '其他' && cleanCtry !== 'Other' && cleanCtry !== 'World') {
    return `${cleanCtry}联赛`;
  }
  return code === 'FREE' ? '自由市场' : '海外地区联赛';
}

export const CUP_NAME_BY_LEAGUE: Record<string, string> = {
  GB1: '英格兰足总杯',
  GB2: '英格兰足总杯',
  GB3: '英格兰足总杯',
  ES1: '西班牙国王杯',
  ES2: '西班牙国王杯',
  ES3: '西班牙国王杯',
  IT1: '意大利杯',
  IT2: '意大利杯',
  IT3: '意大利杯',
  L1: '德国杯',
  L2: '德国杯',
  L3: '德国杯',
  FR1: '法国杯',
  FR2: '法国杯',
  FR3: '法国杯',
};

export const LCUP_NAME_BY_LEAGUE: Record<string, string> = {
  GB1: '英格兰联赛杯',
  GB2: '英格兰联赛杯',
  GB3: '英格兰联赛杯',
  ES1: '西班牙超级杯',
  ES2: '西班牙超级杯',
  IT1: '意大利超级杯',
  IT2: '意大利超级杯',
  L1: '德国超级杯',
  L2: '德国超级杯',
  FR1: '法国联赛杯',
  FR2: '法国联赛杯',
  FR3: '法国联赛杯',
};

export function compLabel(comp: string, leagueCode?: string, season?: number): string {
  if (comp === 'CUP' && leagueCode && CUP_NAME_BY_LEAGUE[leagueCode]) return CUP_NAME_BY_LEAGUE[leagueCode];
  if (comp === 'LCUP' && leagueCode) {
    if ((leagueCode === 'FR1' || leagueCode === 'FR2' || leagueCode === 'FR3') && season && season >= 2020) {
      return '法国超级杯';
    }
    if (LCUP_NAME_BY_LEAGUE[leagueCode]) return LCUP_NAME_BY_LEAGUE[leagueCode];
  }
  return LEAGUE_ZH[comp] || comp;
}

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

export function scoutPotentialBadge(sp?: { stars?: number; stars_text?: string; label?: string; tier?: string; uncertainty?: string } | null): {
  stars: string;
  label: string;
  cls: string;
  title: string;
} {
  const tier = sp?.tier || 'good';
  const stars = sp?.stars_text || '★★★☆☆';
  const label = sp?.label || '联赛主力';
  const cls =
    tier === 'elite'
      ? 'bg-amber-50 text-amber-800 border-amber-300'
      : tier === 'high'
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : tier === 'good'
      ? 'bg-sky-50 text-sky-800 border-sky-200'
      : 'bg-slate-100 text-slate-600 border-slate-200';
  const title = `球探潜力评估：${label}${sp?.uncertainty ? `（${sp.uncertainty}）` : ''} · 专业版不显示精确潜力数值，真实上限受出场、状态、伤病与平行宇宙发展影响`;
  return { stars, label, cls, title };
}

export function posBadgeClass(pos: string): string {
  if (pos === 'GK') return 'bg-amber-50 text-amber-700 border-amber-200';
  if (['CB', 'LB', 'RB'].includes(pos)) return 'bg-blue-50 text-blue-700 border-blue-200';
  if (['DM', 'CM', 'AM'].includes(pos)) return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  return 'bg-rose-50 text-rose-700 border-rose-200';
}

export function fitnessStatus(fitness: number): { label: string; textCls: string; barCls: string } {
  const f = Math.round(fitness ?? 95);
  if (f >= 85) return { label: '充沛', textCls: 'text-emerald-700', barCls: 'bg-emerald-500' };
  if (f >= 72) return { label: '良好', textCls: 'text-green-700', barCls: 'bg-green-500' };
  if (f >= 58) return { label: '疲惫', textCls: 'text-amber-700', barCls: 'bg-amber-500' };
  return { label: '透支', textCls: 'text-rose-700', barCls: 'bg-rose-500' };
}

export const SQUAD_ROLE_META: Record<string, { label: string; badgeCls: string; desc: string }> = {
  key: { label: '绝对主力', badgeCls: 'bg-indigo-50 text-indigo-800 border-indigo-200', desc: '期望几乎每场首发，缺阵会迅速不满' },
  starter: { label: '常规首发', badgeCls: 'bg-emerald-50 text-emerald-800 border-emerald-200', desc: '期望经常首发，连续坐板凳会心态下滑' },
  rotation: { label: '替补轮换', badgeCls: 'bg-slate-100 text-slate-700 border-slate-200', desc: '接受轮换替补，首发或替补登场都会加心态' },
  prospect: { label: '重点培养', badgeCls: 'bg-amber-50 text-amber-800 border-amber-200', desc: '不因未出场闹情绪，获得出场机会大幅涨心态' },
};

export function moraleStatus(morale: number): { label: string; badgeCls: string; dotCls: string; textCls: string } {
  const m = Math.round(morale ?? 75);
  if (m >= 86) return { label: '斗志昂扬', badgeCls: 'bg-emerald-50 text-emerald-800 border-emerald-200', dotCls: 'bg-emerald-500', textCls: 'text-emerald-700' };
  if (m >= 72) return { label: '心态良好', badgeCls: 'bg-green-50 text-green-800 border-green-200', dotCls: 'bg-green-500', textCls: 'text-green-700' };
  if (m >= 58) return { label: '心态平稳', badgeCls: 'bg-slate-100 text-slate-700 border-slate-200', dotCls: 'bg-slate-400', textCls: 'text-slate-600' };
  if (m >= 44) return { label: '略显焦虑', badgeCls: 'bg-amber-50 text-amber-800 border-amber-200', dotCls: 'bg-amber-500', textCls: 'text-amber-700' };
  return { label: '情绪低迷', badgeCls: 'bg-rose-50 text-rose-700 border-rose-200', dotCls: 'bg-rose-500', textCls: 'text-rose-700' };
}

export function boardConfidenceStatus(confidence: number, hasUltimatum = false): { label: string; badgeCls: string; barCls: string; textCls: string } {
  if (hasUltimatum) {
    return { label: '最后通牒', badgeCls: 'bg-rose-600 text-white border-rose-700', barCls: 'bg-rose-600', textCls: 'text-rose-700' };
  }
  const c = Math.round(confidence ?? 68);
  if (c >= 82) return { label: '非常稳固', badgeCls: 'bg-emerald-50 text-emerald-800 border-emerald-200', barCls: 'bg-emerald-600', textCls: 'text-emerald-700' };
  if (c >= 64) return { label: '信任良好', badgeCls: 'bg-green-50 text-green-800 border-green-200', barCls: 'bg-green-600', textCls: 'text-green-700' };
  if (c >= 45) return { label: '表现平稳', badgeCls: 'bg-slate-100 text-slate-700 border-slate-200', barCls: 'bg-slate-500', textCls: 'text-slate-700' };
  if (c >= 30) return { label: '压力上升', badgeCls: 'bg-amber-50 text-amber-800 border-amber-200', barCls: 'bg-amber-500', textCls: 'text-amber-700' };
  return { label: '帅位告急', badgeCls: 'bg-rose-50 text-rose-800 border-rose-200', barCls: 'bg-rose-600', textCls: 'text-rose-700' };
}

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

export const OUTFIELD_POSITIONS = ['CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST'] as const;

// Curated iconic 2010-2026 versatile players (normalized lowercase keys without dots/spaces)
const REAL_VERSATILE_PLAYERS: Record<string, string[]> = {
  // Real Madrid / Spain
  '费德里科巴尔韦德': ['CM', 'RW', 'RB', 'DM'],
  'federicovalverde': ['CM', 'RW', 'RB', 'DM'],
  '爱德华多卡马文加': ['CM', 'DM', 'LB'],
  'eduardocamavinga': ['CM', 'DM', 'LB'],
  '大卫阿拉巴': ['CB', 'LB', 'DM'],
  'davidalaba': ['CB', 'LB', 'DM'],
  '基利安姆巴佩': ['LW', 'ST', 'RW'],
  'kylianmbappe': ['LW', 'ST', 'RW'],
  '克里斯蒂亚诺罗纳尔多': ['LW', 'ST', 'RW'],
  'cristianoronaldo': ['LW', 'ST', 'RW'],
  '裘德贝林厄姆': ['AM', 'CM', 'ST'],
  'judebellingham': ['AM', 'CM', 'ST'],
  '罗德里戈': ['RW', 'LW', 'ST'],
  'rodrygo': ['RW', 'LW', 'ST'],
  '维尼修斯': ['LW', 'ST'],
  'viniciusjunior': ['LW', 'ST'],
  '加雷斯贝尔': ['RW', 'LW', 'LB'],
  'garethbale': ['RW', 'LW', 'LB'],
  '卢卡莫德里奇': ['CM', 'AM', 'DM'],
  'lukamodric': ['CM', 'AM', 'DM'],
  '托尼克罗斯': ['CM', 'DM'],
  'tonikroos': ['CM', 'DM'],
  '纳乔': ['CB', 'LB', 'RB'],
  '奥雷连楚阿梅尼': ['DM', 'CB', 'CM'],
  'aurelientchouameni': ['DM', 'CB', 'CM'],
  // Barcelona / Spain
  '利昂内尔梅西': ['RW', 'AM', 'ST'],
  'lionelmessi': ['RW', 'AM', 'ST'],
  '内马尔': ['LW', 'AM', 'RW'],
  'neymar': ['LW', 'AM', 'RW'],
  '拉明亚马尔': ['RW', 'LW', 'AM'],
  'lamineyamal': ['RW', 'LW', 'AM'],
  '佩德里': ['CM', 'AM', 'LW'],
  'pedri': ['CM', 'AM', 'LW'],
  '加维': ['CM', 'LW', 'AM'],
  'gavi': ['CM', 'LW', 'AM'],
  '拉菲尼亚': ['RW', 'LW', 'AM'],
  'raphinha': ['RW', 'LW', 'AM'],
  '弗兰基德容': ['CM', 'DM', 'CB'],
  'frenkiedejong': ['CM', 'DM', 'CB'],
  '朱尔孔德': ['CB', 'RB'],
  'juleskounde': ['CB', 'RB'],
  '罗纳德阿劳霍': ['CB', 'RB'],
  'ronaldaraujo': ['CB', 'RB'],
  '哈维尔马斯切拉诺': ['DM', 'CB'],
  'javiermascherano': ['DM', 'CB'],
  '安托万格列兹曼': ['AM', 'ST', 'RW', 'LW'],
  'antoinegriezmann': ['AM', 'ST', 'RW', 'LW'],
  '胡利安阿尔瓦雷斯': ['ST', 'AM', 'RW'],
  'julianalvarez': ['ST', 'AM', 'RW'],
  '马科斯略伦特': ['CM', 'RB', 'RW', 'DM'],
  'marcosllorente': ['CM', 'RB', 'RW', 'DM'],
  // Premier League
  '凯尔沃克': ['RB', 'CB'],
  'kylewalker': ['RB', 'CB'],
  '约翰斯通斯': ['CB', 'DM', 'RB'],
  'johnstones': ['CB', 'DM', 'RB'],
  '贝尔纳多席尔瓦': ['RW', 'CM', 'AM'],
  'bernardosilva': ['RW', 'CM', 'AM'],
  '菲尔福登': ['LW', 'AM', 'RW'],
  'philfoden': ['LW', 'AM', 'RW'],
  '凯文德布劳内': ['AM', 'CM', 'RW'],
  'kevindebruyne': ['AM', 'CM', 'RW'],
  '约什科格瓦迪奥尔': ['CB', 'LB'],
  'joskogvardiol': ['CB', 'LB'],
  '若昂坎塞洛': ['RB', 'LB', 'RW'],
  'joaocancelo': ['RB', 'LB', 'RW'],
  '罗德里': ['DM', 'CM', 'CB'],
  'rodri': ['DM', 'CM', 'CB'],
  '布卡约萨卡': ['RW', 'LW', 'LB'],
  'bukayosaka': ['RW', 'LW', 'LB'],
  '凯哈弗茨': ['AM', 'ST', 'CM'],
  'kaihavertz': ['AM', 'ST', 'CM'],
  '德克兰赖斯': ['DM', 'CM', 'CB'],
  'declanrice': ['DM', 'CM', 'CB'],
  '本怀特': ['RB', 'CB'],
  'benwhite': ['RB', 'CB'],
  '莱安德罗特罗萨德': ['LW', 'ST', 'AM'],
  'leandrotrossard': ['LW', 'ST', 'AM'],
  '加布里埃尔热苏斯': ['ST', 'RW', 'LW'],
  'gabrieljesus': ['ST', 'RW', 'LW'],
  '特伦特亚历山大阿诺德': ['RB', 'CM', 'DM'],
  'trentalexanderarnold': ['RB', 'CM', 'DM'],
  '穆罕默德萨拉赫': ['RW', 'ST'],
  'mohamedsalah': ['RW', 'ST'],
  '萨迪奥马内': ['LW', 'ST', 'RW'],
  'sadiomane': ['LW', 'ST', 'RW'],
  '迪奥戈若塔': ['LW', 'ST', 'RW'],
  'diogojota': ['LW', 'ST', 'RW'],
  '路易斯迪亚斯': ['LW', 'RW', 'ST'],
  'luisdiaz': ['LW', 'RW', 'ST'],
  '罗伯托菲尔米诺': ['ST', 'AM'],
  'robertofirmino': ['ST', 'AM'],
  '法比尼奥': ['DM', 'CB', 'RB'],
  'fabinho': ['DM', 'CB', 'RB'],
  '亚历克西斯麦卡利斯特': ['CM', 'DM', 'AM'],
  'alexismacallister': ['CM', 'DM', 'AM'],
  '科尔帕尔默': ['RW', 'AM', 'ST'],
  'colepalmer': ['RW', 'AM', 'ST'],
  '孙兴慜': ['LW', 'ST', 'RW'],
  'heungminson': ['LW', 'ST', 'RW'],
  '韦恩鲁尼': ['ST', 'AM', 'CM'],
  'waynerooney': ['ST', 'AM', 'CM'],
  '马库斯拉什福德': ['LW', 'ST', 'RW'],
  'marcusrashford': ['LW', 'ST', 'RW'],
  '布鲁诺费尔南德斯': ['AM', 'CM', 'RW'],
  'brunofernandes': ['AM', 'CM', 'RW'],
  '保罗博格巴': ['CM', 'AM', 'LW'],
  'paulpogba': ['CM', 'AM', 'LW'],
  '恩戈洛坎特': ['DM', 'CM'],
  'ngolokante': ['DM', 'CM'],
  '特奥埃尔南德斯': ['LB', 'LW', 'CB'],
  'theohernandez': ['LB', 'LW', 'CB'],
  '韦斯利斯内德': ['AM', 'CM', 'LW'],
  'wesleysneijder': ['AM', 'CM', 'LW'],
  '萨穆埃尔埃托奥': ['ST', 'RW', 'LW'],
  'samueletoo': ['ST', 'RW', 'LW'],
  '迭戈米利托': ['ST'],
  'diegomilito': ['ST'],
  '克里斯托弗恩昆库': ['AM', 'ST', 'LW'],
  'christophernkunku': ['AM', 'ST', 'LW'],
  // Bundesliga / Serie A / Ligue 1
  '约书亚基米希': ['DM', 'RB', 'CM'],
  'joshuakimmich': ['DM', 'RB', 'CM'],
  '菲利普拉姆': ['RB', 'LB', 'DM'],
  'philipplahm': ['RB', 'LB', 'DM'],
  '托马斯穆勒': ['AM', 'RW', 'ST'],
  'thomasmuller': ['AM', 'RW', 'ST'],
  '贾马尔穆西亚拉': ['AM', 'LW', 'CM'],
  'jamalmusiala': ['AM', 'LW', 'CM'],
  '弗洛里安维尔茨': ['AM', 'LW', 'CM'],
  'florianwirtz': ['AM', 'LW', 'CM'],
  '阿方索戴维斯': ['LB', 'LW'],
  'alphonsodavies': ['LB', 'LW'],
  '杰里米弗林蓬': ['RB', 'RW'],
  'jeremiefrimpong': ['RB', 'RW'],
  '亚历杭德罗格里马尔多': ['LB', 'LW'],
  'alejandrogrimaldo': ['LB', 'LW'],
  '勒鲁瓦萨内': ['RW', 'LW'],
  'leroysane': ['RW', 'LW'],
  '塞尔日格纳布里': ['RW', 'LW', 'ST'],
  'sergegnabry': ['RW', 'LW', 'ST'],
  '金斯利科曼': ['LW', 'RW'],
  'kingsleycoman': ['LW', 'RW'],
  '马尔基尼奥斯': ['CB', 'DM', 'RB'],
  'marquinhos': ['CB', 'DM', 'RB'],
  '阿什拉夫哈基米': ['RB', 'RW', 'LB'],
  'achrafhakimi': ['RB', 'RW', 'LB'],
  '安赫尔迪马利亚': ['RW', 'LW', 'AM', 'CM'],
  'angeldimaria': ['RW', 'LW', 'AM', 'CM'],
  '伊万佩里西奇': ['LW', 'LB', 'RW'],
  'ivanperisic': ['LW', 'LB', 'RW'],
  '胡安夸德拉多': ['RW', 'RB'],
  'juancuadrado': ['RW', 'RB'],
  '哈坎恰尔汗奥卢': ['DM', 'CM', 'AM'],
  'hakancalhanoglu': ['DM', 'CM', 'AM'],
  '尼科洛巴雷拉': ['CM', 'DM'],
  'nicolobarella': ['CM', 'DM'],
  '保罗迪巴拉': ['AM', 'ST', 'RW'],
  'paulodybala': ['AM', 'ST', 'RW'],
  '哈里凯恩': ['ST', 'AM'],
  'harrykane': ['ST', 'AM'],
  '埃尔林哈兰德': ['ST'],
  'erlinghaaland': ['ST'],
  '罗伯特莱万多夫斯基': ['ST'],
  'robertlewandowski': ['ST'],
  '兹拉坦伊布拉希莫维奇': ['ST'],
  'zlatanibrahimovic': ['ST'],
  '埃登阿扎尔': ['LW', 'AM', 'RW'],
  'edenhazard': ['LW', 'AM', 'RW'],
};

function normPosKey(s: string): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s·•・∙.\-–—_'’`",/()]+/g, '');
}

export function computeSecondaryPositions(p: any): string[] {
  const main = String(p?.pos || 'CM');
  if (main === 'GK') return [];

  // 1. Check curated real-world versatile stars first (guard against homonyms like obscure RW "罗德里")
  const kZh = normPosKey(p?.name || '');
  const kEn = normPosKey(p?.en_name || '');
  const curated = REAL_VERSATILE_PLAYERS[kZh] || (kEn ? REAL_VERSATILE_PLAYERS[kEn] : undefined);
  if (curated && curated.includes(main) && (Number(p?.ovr ?? 0) >= 72 || Number(p?.potential ?? 0) >= 80)) {
    return Array.from(new Set(curated.filter((pos) => pos !== main))).slice(0, 3);
  }

  // 2. Attribute-driven realistic secondary positions for all other outfield players
  const pac = Number(p?.pac ?? p?.ovr ?? 65);
  const sho = Number(p?.sho ?? p?.ovr ?? 60);
  const pas = Number(p?.pas ?? p?.ovr ?? 65);
  const dri = Number(p?.dri ?? p?.ovr ?? 65);
  const def = Number(p?.def ?? p?.ovr ?? 60);
  const h = Number(p?.height ?? 180);
  const pid = Number(p?.player_id ?? 1);
  const out: string[] = [];
  const add = (pos: string) => {
    if (pos !== main && !out.includes(pos) && out.length < 2) out.push(pos);
  };

  if (main === 'CB') {
    if (pas >= 64 && def >= 68 && pac >= 62) add('DM');
    if (pac >= 72 && h <= 186) add(pid % 2 === 0 ? 'RB' : 'LB');
  } else if (main === 'LB') {
    if (pac >= 74 && dri >= 68) add('LW');
    if (def >= 72 && h >= 181) add('CB');
    else if (pid % 4 === 0) add('RB');
  } else if (main === 'RB') {
    if (pac >= 74 && dri >= 68) add('RW');
    if (def >= 72 && h >= 181) add('CB');
    else if (pid % 4 === 0) add('LB');
  } else if (main === 'DM') {
    if (pas >= 66) add('CM');
    if (def >= 72 && h >= 181) add('CB');
  } else if (main === 'CM') {
    if (def >= 66) add('DM');
    if (pas >= 70 && dri >= 70) add('AM');
    if (out.length < 2 && pac >= 77 && dri >= 74) add(pid % 2 === 0 ? 'RW' : 'LW');
  } else if (main === 'AM') {
    if (pas >= 70) add('CM');
    if (pac >= 74 && dri >= 72) add(pid % 2 === 0 ? 'RW' : 'LW');
    if (out.length < 2 && sho >= 72) add('ST');
  } else if (main === 'LW') {
    if (dri >= 68) add('RW');
    if (sho >= 72) add('ST');
    else if (pas >= 71) add('AM');
  } else if (main === 'RW') {
    if (dri >= 68) add('LW');
    if (sho >= 72) add('ST');
    else if (pas >= 71) add('AM');
  } else if (main === 'ST') {
    if (pac >= 80 && dri >= 76 && h <= 184) add(pid % 2 === 0 ? 'LW' : 'RW');
    if (pas >= 75 && dri >= 77 && h <= 187) add('AM');
  }

  return out;
}

export function posFit(playerPos: string, slotPos: string, secondaryPositions?: string[]): number {
  if (playerPos === slotPos) return 1.0;
  if (slotPos === 'GK' || playerPos === 'GK') return 0.35;
  if (secondaryPositions && secondaryPositions.includes(slotPos)) return 0.98;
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
      const fit = posFit(p.pos, sl.pos, p.secondary_positions);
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

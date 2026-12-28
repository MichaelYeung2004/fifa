import React, { useEffect, useState } from 'react';
import { Wand2, Save, ArrowUpCircle, Tag, DollarSign, ShieldAlert, Check, Plane, RotateCcw, ShoppingCart, X } from 'lucide-react';
import { api, fmtEur, LEAGUE_ZH, ovrBadgeClass, posBadgeClass } from '../api';

interface Props {
  saveId: string;
  onRefreshGlobal: () => void;
}

const MENTALITIES = [
  { v: -2, label: '铁桶阵' },
  { v: -1, label: '稳守反击' },
  { v: 0, label: '攻守平衡' },
  { v: 1, label: '积极进攻' },
  { v: 2, label: '全力压上' },
];
const LEVELS_PRESS = ['低位收缩', '中场压迫', '高位逼抢'];
const LEVELS_TEMPO = ['慢速控球', '均衡节奏', '快速反击'];
const LEVELS_WIDTH = ['收缩中路', '标准宽度', '两翼齐飞'];

export const SquadTacticsView: React.FC<Props> = ({ saveId, onRefreshGlobal }) => {
  const [data, setData] = useState<any>(null);
  const [formation, setFormation] = useState('4-3-3');
  const [tactics, setTactics] = useState({ mentality: 0, pressing: 1, tempo: 1, width: 1 });
  const [starterIds, setStarterIds] = useState<number[]>([]);
  const [benchIds, setBenchIds] = useState<number[]>([]);
  const [swapPid, setSwapPid] = useState<number | null>(null);
  const [squadTab, setSquadTab] = useState<'first' | 'youth' | 'loaned'>('first');
  const [loanModal, setLoanModal] = useState<{ player: any; destinations: any[] } | null>(null);
  const [toast, setToast] = useState('');

  const load = async () => {
    const r = await api.getSquad(saveId);
    setData(r);
    setFormation(r.formation);
    setTactics(r.tactics);
    setStarterIds(r.starter_ids);
    setBenchIds(r.bench_ids);
  };

  useEffect(() => {
    load();
  }, [saveId]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  if (!data) return <div className="py-16 text-center text-sm text-slate-400">正在加载阵容与战术板...</div>;

  const allPlayers: any[] = [...data.first_team, ...data.youth_team];
  const byId: Record<number, any> = {};
  allPlayers.forEach((p) => { byId[p.player_id] = p; });
  const slots = data.formations_map[formation] || data.formations_map['4-3-3'];

  const handlePlayerClick = (pid: number) => {
    if (swapPid === null) {
      setSwapPid(pid);
      return;
    }
    if (swapPid === pid) {
      setSwapPid(null);
      return;
    }
    const s = [...starterIds];
    const b = [...benchIds];
    const i1s = s.indexOf(swapPid);
    const i2s = s.indexOf(pid);
    const i1b = b.indexOf(swapPid);
    const i2b = b.indexOf(pid);

    if (i1s !== -1 && i2s !== -1) {
      [s[i1s], s[i2s]] = [s[i2s], s[i1s]];
    } else if (i1s !== -1 && i2b !== -1) {
      s[i1s] = pid;
      b[i2b] = swapPid;
    } else if (i1b !== -1 && i2s !== -1) {
      s[i2s] = swapPid;
      b[i1b] = pid;
    } else if (i1s !== -1 && i2s === -1 && i2b === -1) {
      s[i1s] = pid;
    } else if (i2s !== -1 && i1s === -1 && i1b === -1) {
      s[i2s] = swapPid;
    } else if (i1b !== -1 && i2s === -1 && i2b === -1) {
      b[i1b] = pid;
    } else if (i2b !== -1 && i1s === -1 && i1b === -1) {
      b[i2b] = swapPid;
    }
    setStarterIds(s);
    setBenchIds(b);
    setSwapPid(null);
  };

  const handleSave = async (autoPick = false) => {
    const res = await api.saveTactics(saveId, {
      formation,
      ...tactics,
      starters: starterIds,
      bench: benchIds,
      auto_pick: autoPick,
    });
    setStarterIds(res.starter_ids);
    setBenchIds(res.bench_ids);
    showToast(autoPick ? '已按当前阵型自动排布最强首发十一人！' : '战术与首发阵容已保存！');
    onRefreshGlobal();
  };

  const handlePromote = async (pid: number, name: string) => {
    await api.promoteYouth(saveId, pid);
    await load();
    onRefreshGlobal();
    showToast(`${name} 已正式提拔至一线队！`);
  };

  const handleToggleList = async (pid: number) => {
    await api.toggleTransferList(saveId, pid);
    await load();
  };

  const handleQuickSell = async (pid: number, name: string) => {
    if (!confirm(`确定要以当前市场估价快速出售 ${name} 吗？`)) return;
    try {
      const res = await api.quickSell(saveId, pid);
      await load();
      onRefreshGlobal();
      showToast(res.message);
    } catch (e: any) {
      showToast(e.message);
    }
  };

  const handleOpenLoanOut = async (pid: number) => {
    try {
      const res = await api.getLoanDestinations(saveId, pid);
      setLoanModal(res);
    } catch (e: any) {
      showToast(e.message);
    }
  };

  const handleConfirmLoanOut = async (dest: any) => {
    if (!loanModal) return;
    const res = await api.loanOutPlayer(saveId, loanModal.player.player_id, dest.club_id, dest.loan_fee, dest.wage_share);
    setLoanModal(null);
    await load();
    onRefreshGlobal();
    showToast(res.message);
  };

  const handleRecall = async (pid: number) => {
    const res = await api.recallLoanPlayer(saveId, pid);
    await load();
    onRefreshGlobal();
    showToast(res.message);
  };

  const handleTriggerBuyout = async (p: any) => {
    if (!confirm(`确定激活买断条款，以 ${fmtEur(p.loan_buy_option)} 永久买断 ${p.name} 吗？`)) return;
    try {
      const res = await api.triggerBuyOption(saveId, p.player_id);
      await load();
      onRefreshGlobal();
      showToast(res.message);
    } catch (e: any) {
      showToast(e.message);
    }
  };

  const loanedOutList: any[] = data.loaned_out || [];
  const activeList = squadTab === 'first' ? data.first_team : squadTab === 'youth' ? data.youth_team : loanedOutList;

  return (
    <div className="space-y-5">
      {toast && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2">
          <Check className="w-4 h-4" />
          {toast}
        </div>
      )}

      {/* Top Section: 2D Tactical Pitch + Tactical Sliders */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left 7 cols: Interactive 2D Pitch Board */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">首发阵容战术板（{formation}）</h2>
              <p className="text-[11px] text-slate-500">
                {swapPid ? `已选中 ${byId[swapPid]?.name}，点击任意其他球员即可互换位置` : '点击场上或替补/名单中的两名球员即可自由调整首发'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => handleSave(true)}
                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5" /> 智能排阵
              </button>
              <button
                onClick={() => handleSave(false)}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" /> 保存阵容
              </button>
            </div>
          </div>

          {/* Crisp Mowed-Grass 2D Tactical Board */}
          <div
            className="relative w-full aspect-[16/10] rounded-2xl overflow-hidden border border-emerald-700/20 shadow-inner select-none"
            style={{
              background:
                'repeating-linear-gradient(90deg, #228B4E 0px, #228B4E 46px, #279957 46px, #279957 92px)',
            }}
          >
            {/* Pitch SVG Markings */}
            <svg viewBox="0 0 100 62.5" className="absolute inset-0 w-full h-full pointer-events-none opacity-75">
              <rect x="2" y="2" width="96" height="58.5" fill="none" stroke="white" strokeWidth="0.4" />
              <line x1="50" y1="2" x2="50" y2="60.5" stroke="white" strokeWidth="0.4" />
              <circle cx="50" cy="31.25" r="8.5" fill="none" stroke="white" strokeWidth="0.4" />
              <rect x="2" y="14" width="14" height="34.5" fill="none" stroke="white" strokeWidth="0.4" />
              <rect x="84" y="14" width="14" height="34.5" fill="none" stroke="white" strokeWidth="0.4" />
              <rect x="2" y="22" width="5.5" height="18.5" fill="none" stroke="white" strokeWidth="0.4" />
              <rect x="92.5" y="22" width="5.5" height="18.5" fill="none" stroke="white" strokeWidth="0.4" />
            </svg>

            {slots.map((sl: any, idx: number) => {
              const pid = starterIds[idx];
              const p = byId[pid];
              const isSelected = pid && swapPid === pid;
              return (
                <div
                  key={idx}
                  onClick={() => pid && handlePlayerClick(pid)}
                  style={{ left: `${sl.x}%`, top: `${sl.y}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center cursor-pointer group"
                >
                  <div
                    className={`w-10 h-10 rounded-full flex flex-col items-center justify-center shadow-md border-2 transition ${
                      isSelected
                        ? 'bg-amber-400 border-white text-slate-900 scale-110 ring-4 ring-amber-300/60'
                        : 'bg-white border-emerald-900 text-slate-900 group-hover:scale-105'
                    }`}
                  >
                    <span className="text-[11px] font-extrabold leading-none tabular-nums">{p ? p.ovr : '--'}</span>
                    <span className="text-[8px] font-bold text-emerald-700 leading-none mt-0.5">{sl.label}</span>
                  </div>
                  <div className="mt-1 px-1.5 py-0.5 rounded bg-slate-900/80 text-white text-[10px] font-medium max-w-[78px] truncate shadow-xs">
                    {p ? p.name.split(' ').slice(-1)[0] : '空缺'}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bench Strip */}
          <div className="mt-3 pt-3 border-t border-slate-100">
            <div className="text-[11px] font-semibold text-slate-500 mb-2">替补席（7人）</div>
            <div className="flex flex-wrap gap-2">
              {benchIds.map((pid) => {
                const p = byId[pid];
                if (!p) return null;
                const isSelected = swapPid === pid;
                return (
                  <button
                    key={pid}
                    onClick={() => handlePlayerClick(pid)}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs flex items-center gap-1.5 cursor-pointer transition ${
                      isSelected
                        ? 'bg-amber-50 border-amber-400 text-amber-900 ring-2 ring-amber-200'
                        : 'bg-slate-50 border-slate-200 hover:border-emerald-300 text-slate-700'
                    }`}
                  >
                    <span className="font-mono text-[10px] text-slate-400">{p.pos}</span>
                    <span className="font-semibold">{p.name.split(' ').slice(-1)[0]}</span>
                    <span className="font-bold text-emerald-700 tabular-nums">{p.ovr}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right 5 cols: Formation & Tactical Instructions */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-5">
          <div>
            <h3 className="text-sm font-bold text-slate-900 mb-2.5">阵型选择</h3>
            <div className="grid grid-cols-4 gap-2">
              {Object.keys(data.formations_map).map((f) => (
                <button
                  key={f}
                  onClick={() => setFormation(f)}
                  className={`py-2 rounded-xl text-xs font-bold tabular-nums border cursor-pointer transition ${
                    formation === f
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-emerald-300'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs font-bold text-slate-700 mb-2">比赛心态</div>
            <div className="grid grid-cols-5 gap-1.5">
              {MENTALITIES.map((m) => (
                <button
                  key={m.v}
                  onClick={() => setTactics({ ...tactics, mentality: m.v })}
                  className={`py-2 px-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition ${
                    tactics.mentality === m.v
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {[
            { key: 'pressing', title: '逼抢强度（高逼抢提升抢断但增加体能消耗）', opts: LEVELS_PRESS },
            { key: 'tempo', title: '传控节奏', opts: LEVELS_TEMPO },
            { key: 'width', title: '进攻宽度', opts: LEVELS_WIDTH },
          ].map((item) => (
            <div key={item.key}>
              <div className="text-xs font-bold text-slate-700 mb-2">{item.title}</div>
              <div className="grid grid-cols-3 gap-2">
                {item.opts.map((label, idx) => (
                  <button
                    key={idx}
                    onClick={() => setTactics({ ...tactics, [item.key]: idx })}
                    className={`py-2 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                      (tactics as any)[item.key] === idx
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-400'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Section: Full Roster & Youth Academy Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSquadTab('first')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition ${
                squadTab === 'first' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              一线队 ({data.first_team.length})
            </button>
            <button
              onClick={() => setSquadTab('youth')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition ${
                squadTab === 'youth' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              U19 青训梯队 ({data.youth_team.length})
            </button>
            <button
              onClick={() => setSquadTab('loaned')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition flex items-center gap-1 ${
                squadTab === 'loaned' ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Plane className="w-3.5 h-3.5" /> 外租锻炼 ({loanedOutList.length})
            </button>
          </div>
          <span className="text-xs text-slate-400">点击球员行可与场上首发互换 · 绿/红数值代表你的培养与用人决策带来的变化</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50/80 text-slate-500 border-b border-slate-100">
              <tr>
                <th className="py-2.5 px-4 text-left">状态 / 球员</th>
                <th className="py-2.5 px-2 text-center">位置</th>
                <th className="py-2.5 px-2 text-center">年龄</th>
                <th className="py-2.5 px-2 text-center">能力 (历史)</th>
                <th className="py-2.5 px-2 text-center">决策增减</th>
                <th className="py-2.5 px-2 text-center">潜力</th>
                <th className="py-2.5 px-2 text-center">速/射/传/盘/防/体</th>
                <th className="py-2.5 px-2 text-center">体能</th>
                <th className="py-2.5 px-2 text-center">本季数据</th>
                <th className="py-2.5 px-2 text-right">身价 / 周薪</th>
                <th className="py-2.5 px-4 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeList.map((p: any) => {
                const isStarter = starterIds.includes(p.player_id);
                const isBench = benchIds.includes(p.player_id);
                const isSwapping = swapPid === p.player_id;
                const dd = Number(p.dynamic_delta || 0);
                return (
                  <tr
                    key={p.player_id}
                    onClick={() => squadTab === 'first' && handlePlayerClick(p.player_id)}
                    className={`transition ${
                      isSwapping
                        ? 'bg-amber-50'
                        : isStarter
                        ? 'bg-emerald-50/30 hover:bg-emerald-50/60'
                        : 'hover:bg-slate-50'
                    } ${squadTab === 'first' ? 'cursor-pointer' : ''}`}
                  >
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-2">
                        {isStarter && <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">首发</span>}
                        {isBench && <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold">替补</span>}
                        {p.injured_days > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold flex items-center gap-0.5">
                            <ShieldAlert className="w-3 h-3" /> 伤{p.injured_days}天
                          </span>
                        )}
                        <div>
                          <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                            <span>{p.name}</span>
                            {p.is_loaned_in && (
                              <span className="px-1.5 py-0.2 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-semibold">
                                租入 · {p.loan_parent_name}
                              </span>
                            )}
                            {squadTab === 'loaned' && (
                              <span className="px-1.5 py-0.2 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-semibold">
                                效力于 {p.host_club_name} ({LEAGUE_ZH[p.host_league_code] || p.host_league_code})
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {p.nationality} · {p.is_loaned_in ? `承担 ${Math.round((p.loan_wage_share ?? 1) * 100)}% 薪水` : squadTab === 'loaned' ? `对方承担 ${Math.round((p.loan_wage_share ?? 1) * 100)}% 薪水` : `合同至 ${p.contract_until}`}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-center">
                      <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${posBadgeClass(p.pos)}`}>{p.pos}</span>
                    </td>
                    <td className="py-2.5 px-2 text-center tabular-nums text-slate-600">{p.age}</td>
                    <td className="py-2.5 px-2 text-center tabular-nums">
                      <span className={`font-bold px-1.5 py-0.5 rounded border ${ovrBadgeClass(p.ovr)}`}>{p.ovr}</span>
                      <span className="text-[10px] text-slate-400 ml-1">({p.base_ovr})</span>
                    </td>
                    <td className="py-2.5 px-2 text-center tabular-nums">
                      {Math.abs(dd) >= 0.1 ? (
                        <span className={`px-1.5 py-0.5 rounded-full text-[11px] font-semibold ${dd > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                          {dd > 0 ? '+' : ''}{dd.toFixed(1)}
                        </span>
                      ) : (
                        <span className="text-slate-300">-</span>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-center tabular-nums font-bold text-indigo-700">{p.potential}</td>
                    <td className="py-2.5 px-2 text-center font-mono text-[11px] text-slate-600 tabular-nums">
                      {p.pac}/{p.sho}/{p.pas}/{p.dri}/{p.def}/{p.phy}
                    </td>
                    <td className="py-2.5 px-2 text-center">
                      <div className="w-12 mx-auto bg-slate-100 h-1.5 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${p.fitness >= 80 ? 'bg-emerald-500' : p.fitness >= 60 ? 'bg-amber-500' : 'bg-rose-500'}`}
                          style={{ width: `${Math.round(p.fitness)}%` }}
                        />
                      </div>
                      <div className="text-[10px] text-slate-400 tabular-nums mt-0.5">{Math.round(p.fitness)}%</div>
                    </td>
                    <td className="py-2.5 px-2 text-center text-slate-600 tabular-nums">
                      {p.season_apps}场 {p.season_goals}球 {p.season_assists}助
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      <div className="font-semibold text-slate-800">{fmtEur(p.market_value)}</div>
                      <div className="text-[10px] text-slate-400">{fmtEur(p.wage)}/周</div>
                    </td>
                    <td className="py-2.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1.5">
                        {squadTab === 'loaned' ? (
                          <button
                            onClick={() => handleRecall(p.player_id)}
                            className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" /> 提前召回
                          </button>
                        ) : squadTab === 'youth' ? (
                          <>
                            <button
                              onClick={() => handlePromote(p.player_id, p.name)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <ArrowUpCircle className="w-3.5 h-3.5" /> 提拔
                            </button>
                            <button
                              onClick={() => handleOpenLoanOut(p.player_id)}
                              className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <Plane className="w-3 h-3" /> 外租锻炼
                            </button>
                          </>
                        ) : p.is_loaned_in ? (
                          p.loan_buy_option > 0 ? (
                            <button
                              onClick={() => handleTriggerBuyout(p)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <ShoppingCart className="w-3 h-3" /> 买断 {fmtEur(p.loan_buy_option)}
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">纯租借</span>
                          )
                        ) : (
                          <>
                            <button
                              onClick={() => handleOpenLoanOut(p.player_id)}
                              className="px-2 py-1 rounded-lg text-[11px] font-medium border border-sky-200 text-sky-700 hover:bg-sky-50 flex items-center gap-0.5 cursor-pointer"
                              title="外租至其他俱乐部锻炼并节省薪水"
                            >
                              <Plane className="w-3 h-3" /> 外租
                            </button>
                            <button
                              onClick={() => handleToggleList(p.player_id)}
                              className={`px-2 py-1 rounded-lg text-[11px] font-medium border flex items-center gap-1 cursor-pointer ${
                                p.transfer_listed
                                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              <Tag className="w-3 h-3" /> {p.transfer_listed ? '已挂牌' : '挂牌'}
                            </button>
                            <button
                              onClick={() => handleQuickSell(p.player_id, p.name)}
                              className="px-2 py-1 rounded-lg text-[11px] font-medium border border-rose-200 text-rose-700 hover:bg-rose-50 flex items-center gap-0.5 cursor-pointer"
                              title="快速出售变现"
                            >
                              <DollarSign className="w-3 h-3" /> 速卖
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Loan Out Destination Picker Modal */}
      {loanModal && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Plane className="w-4 h-4 text-sky-600" />
                  外租锻炼方案：{loanModal.player.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  能力 {loanModal.player.ovr} / 潜力 {loanModal.player.potential} · 选择一家有意向的俱乐部外租至本赛季末（外租可获得稳定出场并加速成长！）
                </p>
              </div>
              <button onClick={() => setLoanModal(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              {loanModal.destinations.map((d: any) => (
                <div
                  key={d.club_id}
                  className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-sky-400 flex items-center justify-between gap-3 transition"
                >
                  <div>
                    <div className="font-bold text-sm text-slate-900">
                      {d.club_name}{' '}
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600 ml-1">
                        {LEAGUE_ZH[d.league_code] || d.league_code}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1 tabular-nums">
                      定位：<strong className="text-emerald-700">{d.role}</strong> · 承担 <strong>{Math.round(d.wage_share * 100)}%</strong> 薪水 · 租借费 <strong>{fmtEur(d.loan_fee)}</strong>
                    </div>
                  </div>
                  <button
                    onClick={() => handleConfirmLoanOut(d)}
                    className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    确认外租
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

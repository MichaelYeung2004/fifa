import React, { useEffect, useState } from 'react';
import { Wand2, Save, ArrowUpCircle, Tag, DollarSign, ShieldAlert, Check, Plane, RotateCcw, ShoppingCart, X } from 'lucide-react';
import { api, fmtEur, LEAGUE_ZH, ovrBadgeClass, posBadgeClass, shortPlayerName } from '../api';

interface Props {
  saveId: string;
  onRefreshGlobal: () => void;
}

const MENTALITIES = [
  { v: -2, label: '铁桶阵' },
  { v: -1, label: '反击' },
  { v: 0, label: '平衡' },
  { v: 1, label: '进攻' },
  { v: 2, label: '全攻' },
];
const LEVELS_PRESS = ['低位', '中场', '高位'];
const LEVELS_TEMPO = ['控球', '均衡', '快攻'];
const LEVELS_WIDTH = ['中路', '标准', '拉边'];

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
    setTimeout(() => setToast(''), 2800);
  };

  if (!data) return <div className="py-16 text-center text-xs text-slate-400">正在加载阵容...</div>;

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
    showToast(autoPick ? '已自动排布最佳首发' : '阵容与战术已保存');
    onRefreshGlobal();
  };

  const handlePromote = async (pid: number, name: string) => {
    await api.promoteYouth(saveId, pid);
    await load();
    onRefreshGlobal();
    showToast(`${name} 已提拔至一线队`);
  };

  const handleToggleList = async (pid: number) => {
    await api.toggleTransferList(saveId, pid);
    await load();
  };

  const handleQuickSell = async (pid: number, name: string) => {
    if (!confirm(`确定快速出售 ${name}？`)) return;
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
    if (!confirm(`确定以 ${fmtEur(p.loan_buy_option)} 买断 ${p.name}？`)) return;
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

  const renderActions = (p: any) => (
    <div className="flex items-center justify-end gap-1.5 flex-wrap" onClick={(e) => e.stopPropagation()}>
      {squadTab === 'loaned' ? (
        <button
          onClick={() => handleRecall(p.player_id)}
          className="px-2.5 py-1 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" /> 召回
        </button>
      ) : squadTab === 'youth' ? (
        <>
          <button
            onClick={() => handlePromote(p.player_id, p.name)}
            className="px-2.5 py-1 rounded-md bg-green-700 hover:bg-green-800 text-white text-[11px] font-medium flex items-center gap-1 cursor-pointer"
          >
            <ArrowUpCircle className="w-3 h-3" /> 提拔
          </button>
          <button
            onClick={() => handleOpenLoanOut(p.player_id)}
            className="px-2 py-1 rounded-md bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
          >
            <Plane className="w-3 h-3" /> 外租
          </button>
        </>
      ) : p.is_loaned_in ? (
        p.loan_buy_option > 0 ? (
          <button
            onClick={() => handleTriggerBuyout(p)}
            className="px-2.5 py-1 rounded-md bg-green-700 hover:bg-green-800 text-white text-[11px] font-medium flex items-center gap-1 cursor-pointer"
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
            className="px-2 py-1 rounded-md text-[11px] font-medium border border-slate-200 text-slate-700 hover:bg-slate-50 flex items-center gap-0.5 cursor-pointer"
          >
            <Plane className="w-3 h-3" /> 外租
          </button>
          <button
            onClick={() => handleToggleList(p.player_id)}
            className={`px-2 py-1 rounded-md text-[11px] font-medium border flex items-center gap-0.5 cursor-pointer ${
              p.transfer_listed ? 'bg-amber-50 border-amber-300 text-amber-800' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Tag className="w-3 h-3" /> {p.transfer_listed ? '已挂牌' : '挂牌'}
          </button>
          <button
            onClick={() => handleQuickSell(p.player_id, p.name)}
            className="px-2 py-1 rounded-md text-[11px] font-medium border border-red-200 text-red-700 hover:bg-red-50 flex items-center gap-0.5 cursor-pointer"
          >
            <DollarSign className="w-3 h-3" /> 出售
          </button>
        </>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {toast && (
        <div className="bg-green-50 border border-green-200 text-green-800 px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5">
          <Check className="w-4 h-4" />
          {toast}
        </div>
      )}

      {/* Top Section: VERTICAL Portrait Tactical Pitch + Tactics Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Vertical Portrait Pitch (GK at bottom, Attacking upward!) */}
        <div className="lg:col-span-6 bg-white rounded-xl border border-slate-200 p-4 flex flex-col items-center">
          <div className="w-full flex items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">首发阵容 · {formation}</h2>
              <p className="text-[11px] text-slate-500">
                {swapPid ? `已选中 ${shortPlayerName(byId[swapPid]?.name)}，点击另一名球员互换` : '点击任意两名球员调整首发位置'}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => handleSave(true)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5" /> 智能
              </button>
              <button
                onClick={() => handleSave(false)}
                className="px-3 py-1.5 rounded-lg bg-green-700 hover:bg-green-800 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" /> 保存
              </button>
            </div>
          </div>

          {/* Crisp Vertical Football Pitch */}
          <div
            className="relative w-full max-w-[400px] aspect-[3/4] rounded-xl overflow-hidden border border-green-900/20 shadow-inner select-none"
            style={{
              background:
                'repeating-linear-gradient(180deg, #1E7E45 0px, #1E7E45 38px, #238C4E 38px, #238C4E 76px)',
            }}
          >
            {/* Vertical Pitch SVG Markings */}
            <svg viewBox="0 0 75 100" className="absolute inset-0 w-full h-full pointer-events-none opacity-70">
              <rect x="3" y="3" width="69" height="94" fill="none" stroke="white" strokeWidth="0.45" />
              {/* Halfway line & center circle */}
              <line x1="3" y1="50" x2="72" y2="50" stroke="white" strokeWidth="0.45" />
              <circle cx="37.5" cy="50" r="8.5" fill="none" stroke="white" strokeWidth="0.45" />
              <circle cx="37.5" cy="50" r="0.8" fill="white" />
              {/* Top penalty area (Opponent Goal) */}
              <rect x="17" y="3" width="41" height="14" fill="none" stroke="white" strokeWidth="0.45" />
              <rect x="27" y="3" width="21" height="5.5" fill="none" stroke="white" strokeWidth="0.45" />
              {/* Bottom penalty area (Own Goal) */}
              <rect x="17" y="83" width="41" height="14" fill="none" stroke="white" strokeWidth="0.45" />
              <rect x="27" y="91.5" width="21" height="5.5" fill="none" stroke="white" strokeWidth="0.45" />
            </svg>

            {slots.map((sl: any, idx: number) => {
              const pid = starterIds[idx];
              const p = byId[pid];
              const isSelected = pid && swapPid === pid;
              // Map horizontal (x=depth, y=lateral) -> vertical (left=lateral, top=91 - depth*0.92)
              const leftPct = Math.max(11, Math.min(89, sl.y));
              const topPct = Math.max(12, Math.min(90, 95 - sl.x * 0.96));
              return (
                <div
                  key={idx}
                  onClick={() => pid && handlePlayerClick(pid)}
                  style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center cursor-pointer group"
                >
                  <div
                    className={`w-10 h-10 rounded-full flex flex-col items-center justify-center shadow border-2 transition ${
                      isSelected
                        ? 'bg-amber-400 border-white text-slate-900 scale-110 ring-4 ring-amber-300/60'
                        : 'bg-white border-green-950 text-slate-900 group-hover:scale-105'
                    }`}
                  >
                    <span className="text-[11px] font-extrabold leading-none tabular-nums">{p ? p.ovr : '--'}</span>
                    <span className="text-[8px] font-bold text-green-800 leading-none mt-0.5">{sl.label}</span>
                  </div>
                  <div className="mt-1 px-1.5 py-0.5 rounded bg-slate-900/80 text-white text-[10px] font-medium max-w-[74px] truncate">
                    {p ? shortPlayerName(p.name) : '空缺'}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bench Strip */}
          <div className="w-full mt-3 pt-3 border-t border-slate-100">
            <div className="text-[11px] font-semibold text-slate-500 mb-2">替补席</div>
            <div className="flex flex-wrap gap-1.5">
              {benchIds.map((pid) => {
                const p = byId[pid];
                if (!p) return null;
                const isSelected = swapPid === pid;
                return (
                  <button
                    key={pid}
                    onClick={() => handlePlayerClick(pid)}
                    className={`px-2 py-1 rounded-md border text-xs flex items-center gap-1.5 cursor-pointer transition ${
                      isSelected
                        ? 'bg-amber-50 border-amber-400 text-amber-950'
                        : 'bg-slate-50 border-slate-200 hover:border-slate-400 text-slate-700'
                    }`}
                  >
                    <span className="font-mono text-[10px] text-slate-400">{p.pos}</span>
                    <span className="font-semibold">{shortPlayerName(p.name)}</span>
                    <span className="font-bold text-green-700 tabular-nums">{p.ovr}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Tactical Instructions */}
        <div className="lg:col-span-6 bg-white rounded-xl border border-slate-200 p-4 space-y-4 h-fit">
          <div>
            <h3 className="text-xs font-bold text-slate-700 mb-2">阵型选择</h3>
            <div className="grid grid-cols-4 gap-1.5">
              {Object.keys(data.formations_map).map((f) => (
                <button
                  key={f}
                  onClick={() => setFormation(f)}
                  className={`py-2 rounded-lg text-xs font-bold tabular-nums border cursor-pointer transition ${
                    formation === f
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400'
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
                      ? 'bg-green-700 text-white border-green-700'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {[
            { key: 'pressing', title: '逼抢强度', opts: LEVELS_PRESS },
            { key: 'tempo', title: '传球节奏', opts: LEVELS_TEMPO },
            { key: 'width', title: '进攻宽度', opts: LEVELS_WIDTH },
          ].map((item) => (
            <div key={item.key}>
              <div className="text-xs font-bold text-slate-700 mb-1.5">{item.title}</div>
              <div className="grid grid-cols-3 gap-1.5">
                {item.opts.map((label, idx) => (
                  <button
                    key={idx}
                    onClick={() => setTactics({ ...tactics, [item.key]: idx })}
                    className={`py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                      (tactics as any)[item.key] === idx
                        ? 'bg-green-50 text-green-800 border-green-600'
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

      {/* Bottom Roster: Tabs + Responsive Mobile Cards + Desktop Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setSquadTab('first')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                squadTab === 'first' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              一线队 ({data.first_team.length})
            </button>
            <button
              onClick={() => setSquadTab('youth')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                squadTab === 'youth' ? 'bg-green-700 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              U19 青训 ({data.youth_team.length})
            </button>
            <button
              onClick={() => setSquadTab('loaned')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                squadTab === 'loaned' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              外租 ({loanedOutList.length})
            </button>
          </div>
          <span className="text-[11px] text-slate-400 hidden sm:inline">点击一线队球员可与首发互换</span>
        </div>

        {/* Mobile Card List (md:hidden) */}
        <div className="md:hidden divide-y divide-slate-100">
          {activeList.map((p: any) => {
            const isStarter = starterIds.includes(p.player_id);
            const isBench = benchIds.includes(p.player_id);
            const isSwapping = swapPid === p.player_id;
            const dd = Number(p.dynamic_delta || 0);
            return (
              <div
                key={p.player_id}
                onClick={() => squadTab === 'first' && handlePlayerClick(p.player_id)}
                className={`p-3.5 space-y-2 ${isSwapping ? 'bg-amber-50' : isStarter ? 'bg-green-50/30' : ''}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${posBadgeClass(p.pos)}`}>{p.pos}</span>
                      <span className="font-bold text-sm text-slate-900">{p.name}</span>
                      {isStarter && <span className="px-1.5 py-0.2 rounded bg-green-700 text-white text-[10px] font-bold">首发</span>}
                      {isBench && <span className="px-1.5 py-0.2 rounded bg-slate-200 text-slate-700 text-[10px] font-bold">替补</span>}
                      {p.is_loaned_in && <span className="px-1.5 py-0.2 rounded bg-sky-50 text-sky-700 text-[10px] font-semibold">租入·{p.loan_parent_name}</span>}
                      {squadTab === 'loaned' && <span className="px-1.5 py-0.2 rounded bg-sky-50 text-sky-700 text-[10px] font-semibold">外租·{p.host_club_name}</span>}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                      {p.age}岁 · {p.nationality} · 身价 {fmtEur(p.market_value)} · 体能 {Math.round(p.fitness)}%
                    </div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <span className={`font-bold px-2 py-0.5 rounded border text-xs ${ovrBadgeClass(p.ovr)}`}>{p.ovr}</span>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      潜 {p.potential}
                      {Math.abs(dd) >= 0.1 && (
                        <span className={`ml-1 font-semibold ${dd > 0 ? 'text-green-700' : 'text-red-600'}`}>
                          {dd > 0 ? '+' : ''}{dd.toFixed(1)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                    速{p.pac} 射{p.sho} 传{p.pas} 盘{p.dri} 防{p.def} 体{p.phy}
                  </span>
                  {renderActions(p)}
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Table (hidden md:block) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
              <tr>
                <th className="py-2.5 px-4 text-left">球员</th>
                <th className="py-2.5 px-2 text-center">位置</th>
                <th className="py-2.5 px-2 text-center">年龄</th>
                <th className="py-2.5 px-2 text-center">能力 (基准)</th>
                <th className="py-2.5 px-2 text-center">成长</th>
                <th className="py-2.5 px-2 text-center">潜力</th>
                <th className="py-2.5 px-2 text-center">速/射/传/盘/防/体</th>
                <th className="py-2.5 px-2 text-center">体能</th>
                <th className="py-2.5 px-2 text-center">数据</th>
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
                      isSwapping ? 'bg-amber-50' : isStarter ? 'bg-green-50/30 hover:bg-green-50/60' : 'hover:bg-slate-50'
                    } ${squadTab === 'first' ? 'cursor-pointer' : ''}`}
                  >
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-2">
                        {isStarter && <span className="px-1.5 py-0.5 rounded bg-green-700 text-white text-[10px] font-bold">首发</span>}
                        {isBench && <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold">替补</span>}
                        {p.injured_days > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold flex items-center gap-0.5">
                            <ShieldAlert className="w-3 h-3" /> 伤{p.injured_days}天
                          </span>
                        )}
                        <div>
                          <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                            <span>{p.name}</span>
                            {p.is_loaned_in && (
                              <span className="px-1.5 py-0.2 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[10px]">
                                租入·{p.loan_parent_name}
                              </span>
                            )}
                            {squadTab === 'loaned' && (
                              <span className="px-1.5 py-0.2 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[10px]">
                                外租·{p.host_club_name}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400">{p.nationality} · 合同至 {p.contract_until}</div>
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
                        <span className={`font-semibold text-[11px] ${dd > 0 ? 'text-green-700' : 'text-red-600'}`}>
                          {dd > 0 ? '+' : ''}{dd.toFixed(1)}
                        </span>
                      ) : (
                        <span className="text-slate-300">-</span>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-center tabular-nums font-bold text-slate-700">{p.potential}</td>
                    <td className="py-2.5 px-2 text-center font-mono text-[11px] text-slate-500 tabular-nums">
                      {p.pac}/{p.sho}/{p.pas}/{p.dri}/{p.def}/{p.phy}
                    </td>
                    <td className="py-2.5 px-2 text-center tabular-nums text-slate-600">{Math.round(p.fitness)}%</td>
                    <td className="py-2.5 px-2 text-center text-slate-600 tabular-nums">
                      {p.season_apps}场 {p.season_goals}球 {p.season_assists}助
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      <div className="font-semibold text-slate-800">{fmtEur(p.market_value)}</div>
                      <div className="text-[10px] text-slate-400">{fmtEur(p.wage)}/周</div>
                    </td>
                    <td className="py-2.5 px-4 text-right">{renderActions(p)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Loan Out Destination Picker Modal */}
      {loanModal && (
        <div className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-lg max-w-md w-full p-5 space-y-3.5">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">外租方案 · {loanModal.player.name}</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  能力 {loanModal.player.ovr} / 潜力 {loanModal.player.potential} · 选择外租俱乐部至赛季末
                </p>
              </div>
              <button onClick={() => setLoanModal(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2">
              {loanModal.destinations.map((d: any) => (
                <div key={d.club_id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-xs text-slate-900 truncate">
                      {d.club_name} <span className="text-[10px] font-normal text-slate-500 ml-1">{LEAGUE_ZH[d.league_code] || d.league_code}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                      {d.role} · 承担 {Math.round(d.wage_share * 100)}% 薪水 · 费 {fmtEur(d.loan_fee)}
                    </div>
                  </div>
                  <button
                    onClick={() => handleConfirmLoanOut(d)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    确认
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

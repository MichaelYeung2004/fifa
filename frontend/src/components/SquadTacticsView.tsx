import React, { useEffect, useRef, useState } from 'react';
import {
  Wand2, Save, ArrowUpCircle, Tag, DollarSign, ShieldAlert, Check, Plane, RotateCcw, ShoppingCart, X, GripVertical, Eye, ChevronDown, ChevronUp, FileText, AlertCircle
} from 'lucide-react';
import { api, clubLeagueLabel, compLabel, fitnessStatus, fmtEur, fmtMatchDateTime, LEAGUE_ZH, moraleStatus, ovrBadgeClass, POS_ZH, posBadgeClass, scoutPotentialBadge, shortPlayerName, SQUAD_ROLE_META } from '../api';
import { posFit } from '../engine/formations';

interface Props {
  saveId: string;
  gameMode?: 'pro' | 'beginner';
  onRefreshGlobal: () => void;
  onInspectClub?: (clubId: number) => void;
}

interface DragState {
  pid: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  isTouch: boolean;
  active: boolean;
}

interface DropTarget {
  kind: 'slot' | 'bench' | 'player';
  slotIdx?: number;
  pid?: number;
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

export const SquadTacticsView: React.FC<Props> = ({ saveId, gameMode = 'pro', onRefreshGlobal, onInspectClub }) => {
  const isBeginner = gameMode === 'beginner';
  const [data, setData] = useState<any>(null);
  const [preview, setPreview] = useState<any>(null);
  const [scoutOpen, setScoutOpen] = useState(true);
  const [formation, setFormation] = useState('4-3-3');
  const [tactics, setTactics] = useState({ mentality: 0, pressing: 1, tempo: 1, width: 1 });
  const [starterIds, setStarterIds] = useState<number[]>([]);
  const [benchIds, setBenchIds] = useState<number[]>([]);
  const [swapPid, setSwapPid] = useState<number | null>(null);
  const [squadTab, setSquadTab] = useState<'first' | 'youth' | 'loaned'>('first');
  const [loanModal, setLoanModal] = useState<{ player: any; destinations: any[]; error?: string } | null>(null);
  const [loanBusy, setLoanBusy] = useState(false);
  const [sellModal, setSellModal] = useState<{ player: any; offers: any[]; feedback?: string } | null>(null);
  const [roleModal, setRoleModal] = useState<{ player: any; previews: Record<string, { delta: number; reason: string }>; error?: string } | null>(null);
  const [renewModal, setRenewModal] = useState<{
    player: any;
    years: number;
    wage: number;
    role: 'key' | 'starter' | 'rotation' | 'prospect';
    preview: any;
    feedback?: { ok?: boolean; text: string; expectedWage?: number } | null;
    busy?: boolean;
  } | null>(null);
  const [sellingBusy, setSellingBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Pointer-based drag & drop (works seamlessly on desktop mouse & mobile touch)
  const [drag, setDrag] = useState<DragState | null>(null);
  const [hoverTarget, setHoverTarget] = useState<DropTarget | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const hoverTargetRef = useRef<DropTarget | null>(null);
  const justDraggedAtRef = useRef<number>(0);

  // Latest lineup refs for window pointerup handler
  const starterIdsRef = useRef<number[]>(starterIds);
  const benchIdsRef = useRef<number[]>(benchIds);
  const formationRef = useRef<string>(formation);
  const tacticsRef = useRef(tactics);
  starterIdsRef.current = starterIds;
  benchIdsRef.current = benchIds;
  formationRef.current = formation;
  tacticsRef.current = tactics;

  const load = async () => {
    const [r, pv] = await Promise.all([api.getSquad(saveId), api.getMatchPreview(saveId)]);
    setData(r);
    setPreview(pv);
    setFormation(r.formation);
    setTactics(r.tactics);
    setStarterIds(r.starter_ids);
    setBenchIds(r.bench_ids);
  };

  useEffect(() => {
    load();
  }, [saveId]);

  useEffect(() => {
    if (!renewModal?.player) return;
    api
      .previewContractRenewal(saveId, renewModal.player.player_id, Math.round(renewModal.wage), renewModal.years, renewModal.role)
      .then((pv) => setRenewModal((cur) => (cur && cur.player.player_id === renewModal.player.player_id ? { ...cur, preview: pv } : cur)))
      .catch(() => {});
  }, [saveId, renewModal?.player?.player_id, renewModal?.wage, renewModal?.years, renewModal?.role]);

  const showToast = (msg: string, isError = false) => {
    setToast({ text: msg, isError });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), isError ? 3600 : 2800);
  };

  const persistLineup = async (nextStarters: number[], nextBench: number[], msg?: string) => {
    setStarterIds(nextStarters);
    setBenchIds(nextBench);
    try {
      const res = await api.saveTactics(saveId, {
        formation: formationRef.current,
        ...tacticsRef.current,
        starters: nextStarters,
        bench: nextBench,
        auto_pick: false,
      });
      setStarterIds(res.starter_ids);
      setBenchIds(res.bench_ids);
      if (msg) showToast(msg);
      onRefreshGlobal();
    } catch {
      // keep local state even if save fails
    }
  };

  const performSwap = (sourcePid: number, target: DropTarget) => {
    const s = [...starterIdsRef.current];
    const b = [...benchIdsRef.current];

    // Dropping onto a specific pitch slot index (handles empty slots too)
    if (target.kind === 'slot' && typeof target.slotIdx === 'number') {
      const targetSlotIdx = target.slotIdx;
      const targetPid = s[targetSlotIdx];
      if (targetPid === sourcePid) return;

      const srcStarterIdx = s.indexOf(sourcePid);
      const srcBenchIdx = b.indexOf(sourcePid);

      if (srcStarterIdx !== -1) {
        s[srcStarterIdx] = targetPid;
        s[targetSlotIdx] = sourcePid;
      } else if (srcBenchIdx !== -1) {
        s[targetSlotIdx] = sourcePid;
        if (targetPid !== undefined) {
          b[srcBenchIdx] = targetPid;
        } else {
          b.splice(srcBenchIdx, 1);
        }
      } else {
        s[targetSlotIdx] = sourcePid;
      }
      persistLineup(s.filter((id) => id !== undefined), b, '已完成换人并自动保存');
      return;
    }

    const targetPid = target.pid;
    if (!targetPid || targetPid === sourcePid) return;

    const i1s = s.indexOf(sourcePid);
    const i2s = s.indexOf(targetPid);
    const i1b = b.indexOf(sourcePid);
    const i2b = b.indexOf(targetPid);

    if (i1s !== -1 && i2s !== -1) {
      [s[i1s], s[i2s]] = [s[i2s], s[i1s]];
    } else if (i1s !== -1 && i2b !== -1) {
      s[i1s] = targetPid;
      b[i2b] = sourcePid;
    } else if (i1b !== -1 && i2s !== -1) {
      s[i2s] = sourcePid;
      b[i1b] = targetPid;
    } else if (i1b !== -1 && i2b !== -1) {
      [b[i1b], b[i2b]] = [b[i2b], b[i1b]];
    } else if (i1s !== -1 && i2s === -1 && i2b === -1) {
      s[i1s] = targetPid;
    } else if (i2s !== -1 && i1s === -1 && i1b === -1) {
      s[i2s] = sourcePid;
    } else if (i1b !== -1 && i2s === -1 && i2b === -1) {
      b[i1b] = targetPid;
    } else if (i2b !== -1 && i1s === -1 && i1b === -1) {
      b[i2b] = sourcePid;
    } else {
      return;
    }

    persistLineup(s, b, '已完成换人并自动保存');
  };

  const hitTestDropTarget = (x: number, y: number): DropTarget | null => {
    const els = document.elementsFromPoint(x, y);
    for (const el of els) {
      const node = (el as HTMLElement).closest?.('[data-drop-kind]') as HTMLElement | null;
      if (!node) continue;
      const kind = node.dataset.dropKind as DropTarget['kind'] | undefined;
      if (!kind) continue;
      const slotIdx = node.dataset.dropSlot !== undefined ? Number(node.dataset.dropSlot) : undefined;
      const pid = node.dataset.dropPid !== undefined ? Number(node.dataset.dropPid) : undefined;
      return { kind, slotIdx, pid };
    }
    return null;
  };

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur) return;
      const dx = e.clientX - cur.startX;
      const dy = e.clientY - cur.startY;
      const dist = Math.hypot(dx, dy);
      if (!cur.active && dist < 6) return;

      if (!cur.active) {
        setSwapPid(null);
      }
      e.preventDefault();
      const next: DragState = { ...cur, x: e.clientX, y: e.clientY, active: true };
      dragRef.current = next;
      setDrag(next);

      const hit = cur.isTouch
        ? hitTestDropTarget(e.clientX, e.clientY - 32) || hitTestDropTarget(e.clientX, e.clientY)
        : hitTestDropTarget(e.clientX, e.clientY);
      hoverTargetRef.current = hit;
      setHoverTarget(hit);
    };

    const onPointerUp = () => {
      const cur = dragRef.current;
      if (!cur) return;
      const hit = hoverTargetRef.current;
      dragRef.current = null;
      hoverTargetRef.current = null;
      setDrag(null);
      setHoverTarget(null);

      if (cur.active) {
        justDraggedAtRef.current = Date.now();
        if (hit) {
          performSwap(cur.pid, hit);
        }
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [saveId]);

  const startPointerDrag = (e: React.PointerEvent, pid: number) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const state: DragState = {
      pid,
      startX: e.clientX,
      startY: e.clientY,
      x: e.clientX,
      y: e.clientY,
      isTouch: e.pointerType === 'touch',
      active: false,
    };
    dragRef.current = state;
  };

  if (!data) return <div className="py-16 text-center text-xs text-slate-400">正在加载阵容...</div>;

  const allPlayers: any[] = [...data.first_team, ...data.youth_team];
  const byId: Record<number, any> = {};
  allPlayers.forEach((p) => { byId[p.player_id] = p; });
  const slots = data.formations_map[formation] || data.formations_map['4-3-3'];

  const handlePlayerClick = (pid: number) => {
    if (Date.now() - justDraggedAtRef.current < 240) return;
    if (swapPid === null) {
      setSwapPid(pid);
      return;
    }
    if (swapPid === pid) {
      setSwapPid(null);
      return;
    }
    performSwap(swapPid, { kind: 'player', pid });
    setSwapPid(null);
  };

  const handleUpdateBeginnerTactics = async (nextForm: string, nextTactics: typeof tactics) => {
    setFormation(nextForm);
    setTactics(nextTactics);
    if (!isBeginner) return;
    const res = await api.saveTactics(saveId, {
      formation: nextForm,
      ...nextTactics,
      auto_pick: true,
    });
    setStarterIds(res.starter_ids);
    setBenchIds(res.bench_ids);
    showToast('战术已保存，AI 已同步排布最佳阵容');
    onRefreshGlobal();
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

  const handleOpenRoleModal = async (e: React.MouseEvent, p: any) => {
    e.stopPropagation();
    const roles: ('key' | 'starter' | 'rotation' | 'prospect')[] = ['key', 'starter', 'rotation', 'prospect'];
    const previews: Record<string, { delta: number; reason: string }> = {};
    for (const r of roles) {
      previews[r] = await api.previewRoleChange(saveId, p.player_id, r);
    }
    setRoleModal({ player: p, previews });
  };

  const handleConfirmRoleChange = async (newRole: 'key' | 'starter' | 'rotation' | 'prospect') => {
    if (!roleModal) return;
    try {
      const res: any = await api.changePlayerRole(saveId, roleModal.player.player_id, newRole);
      setRoleModal(null);
      await load();
      onRefreshGlobal();
      if (res.message) showToast(res.message);
    } catch (e: any) {
      setRoleModal({ ...roleModal, error: e.message });
    }
  };

  const handleOpenSellOffers = async (pid: number) => {
    if (!windowOpen) {
      showToast(tw?.closed_reason || '当前非转会窗（夏窗 7-8 月 / 冬窗 1 月），暂无法出售球员', true);
      return;
    }
    try {
      const res = await api.getSellOffers(saveId, pid);
      setSellModal({ player: res.player, offers: res.offers });
    } catch (e: any) {
      showToast(e.message || '获取报价失败', true);
    }
  };

  const handleAcceptSellOffer = async (offer: any) => {
    if (!sellModal || sellingBusy) return;
    setSellingBusy(true);
    try {
      const res: any = await api.acceptSellOffer(saveId, sellModal.player.player_id, offer);
      if (res.accepted) {
        setSellModal(null);
        await load();
        onRefreshGlobal();
        showToast(res.message);
      } else {
        setSellModal({ ...sellModal, feedback: res.reason || '球员拒绝了该俱乐部的个人条款' });
      }
    } catch (e: any) {
      setSellModal({ ...sellModal, feedback: e.message });
    } finally {
      setSellingBusy(false);
    }
  };

  const handleOpenLoanOut = async (pid: number) => {
    if (!windowOpen) {
      showToast(tw?.closed_reason || '当前非转会窗（夏窗 7-8 月 / 冬窗 1 月），暂无法外租球员', true);
      return;
    }
    try {
      const res = await api.getLoanDestinations(saveId, pid);
      setLoanModal({ ...res, error: undefined });
    } catch (e: any) {
      showToast(e.message || '无法外租该球员', true);
    }
  };

  const handleConfirmLoanOut = async (dest: any) => {
    if (!loanModal || loanBusy) return;
    setLoanBusy(true);
    setLoanModal((cur) => (cur ? { ...cur, error: undefined } : cur));
    try {
      const res = await api.loanOutPlayer(saveId, loanModal.player.player_id, dest.club_id, dest.loan_fee, dest.wage_share);
      setLoanModal(null);
      await load();
      onRefreshGlobal();
      showToast(res.message);
    } catch (e: any) {
      const errMsg = e?.message || '外租操作失败，请重试';
      setLoanModal((cur) => (cur ? { ...cur, error: errMsg } : cur));
      showToast(errMsg, true);
    } finally {
      setLoanBusy(false);
    }
  };

  const handleRecall = async (pid: number) => {
    try {
      const res = await api.recallLoanPlayer(saveId, pid);
      await load();
      onRefreshGlobal();
      showToast(res.message);
    } catch (e: any) {
      showToast(e?.message || '召回失败', true);
    }
  };

  const handleTriggerBuyout = async (p: any) => {
    if (!confirm(`确定以 ${fmtEur(p.loan_buy_option)} 买断 ${p.name}？`)) return;
    try {
      const res = await api.triggerBuyOption(saveId, p.player_id);
      await load();
      onRefreshGlobal();
      showToast(res.message);
    } catch (e: any) {
      showToast(e?.message || '买断失败', true);
    }
  };

  const handleOpenRenew = async (p: any) => {
    const curSeason = Number(data?.season || 2010);
    const curRem = Math.max(0, Number(p.contract_until || curSeason + 1) - curSeason);
    const defYears = Math.min(5, Math.max(curRem + 1, p.age >= 34 ? 2 : p.age >= 30 ? 3 : 4));
    const defWage = Math.max(2000, Math.round((p.wage * 1.1) / 500) * 500);
    const defRole = (p.squad_role as 'key' | 'starter' | 'rotation' | 'prospect') || (p.ovr >= 84 ? 'key' : p.ovr >= 76 ? 'starter' : 'rotation');
    setRenewModal({ player: p, years: defYears, wage: defWage, role: defRole, preview: null, feedback: null, busy: false });
    try {
      const pv = await api.previewContractRenewal(saveId, p.player_id, defWage, defYears, defRole);
      const suggestedWage = pv?.expected_wage || defWage;
      setRenewModal((cur) => (cur && cur.player.player_id === p.player_id ? { ...cur, wage: suggestedWage, preview: pv } : cur));
    } catch {
      // keep fallback
    }
  };

  const handleSubmitRenew = async () => {
    if (!renewModal) return;
    setRenewModal((cur) => (cur ? { ...cur, busy: true, feedback: null } : cur));
    try {
      const res: any = await api.renewPlayerContract(
        saveId,
        renewModal.player.player_id,
        Math.round(renewModal.wage),
        renewModal.years,
        renewModal.role
      );
      if (res.accepted) {
        setRenewModal((cur) => (cur ? { ...cur, busy: false, feedback: { ok: true, text: res.message || '续约成功' } } : cur));
        await load();
        onRefreshGlobal();
        showToast(res.message || '续约成功');
      } else {
        setRenewModal((cur) =>
          cur ? { ...cur, busy: false, feedback: { ok: false, text: res.reason || '球员拒绝了续约报价', expectedWage: res.expected_wage } } : cur
        );
      }
    } catch (e: any) {
      setRenewModal((cur) => (cur ? { ...cur, busy: false, feedback: { ok: false, text: e.message } } : cur));
    }
  };

  const tw = data.transfer_window || null;
  const windowOpen = tw ? Boolean(tw.is_open) : true;
  const loanedOutList: any[] = data.loaned_out || [];
  const activeList = squadTab === 'first' ? data.first_team : squadTab === 'youth' ? data.youth_team : loanedOutList;
  const draggedPlayer = drag?.active ? byId[drag.pid] : null;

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
            onClick={() => handleOpenRenew(p)}
            className="px-2 py-1 rounded-md bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
          >
            <FileText className="w-3 h-3" /> 续约
          </button>
          <button
            onClick={() => handleOpenLoanOut(p.player_id)}
            title={!windowOpen ? tw?.closed_reason : '外租锻炼'}
            className={`px-2 py-1 rounded-md border text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
              !windowOpen
                ? 'bg-slate-50 text-slate-400 border-slate-200 hover:bg-slate-100'
                : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
            }`}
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
            onClick={() => handleOpenRenew(p)}
            className={`px-2 py-1 rounded-md text-[11px] font-medium border flex items-center gap-0.5 cursor-pointer ${
              Number(p.contract_until) <= Number(data?.season || 2010) + 1
                ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100 font-semibold'
                : 'bg-white border-emerald-200 text-emerald-800 hover:bg-emerald-50'
            }`}
          >
            <FileText className="w-3 h-3" /> 续约
          </button>
          <button
            onClick={() => handleOpenLoanOut(p.player_id)}
            title={!windowOpen ? tw?.closed_reason : '外租锻炼'}
            className={`px-2 py-1 rounded-md text-[11px] font-medium border flex items-center gap-0.5 cursor-pointer ${
              !windowOpen
                ? 'bg-slate-50 border-slate-200 text-slate-400 hover:bg-slate-100'
                : 'border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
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
            onClick={() => handleOpenSellOffers(p.player_id)}
            title={!windowOpen ? tw?.closed_reason : '接收报价并出售'}
            className={`px-2 py-1 rounded-md text-[11px] font-medium border flex items-center gap-0.5 cursor-pointer ${
              !windowOpen
                ? 'bg-slate-50 border-slate-200 text-slate-400 hover:bg-slate-100'
                : 'border-red-200 text-red-700 hover:bg-red-50'
            }`}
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
        <div
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-[60] max-w-md w-[92vw] sm:w-auto px-4 py-2.5 rounded-xl shadow-lg border text-xs font-semibold flex items-center gap-2 ${
            toast.isError
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-emerald-900 border-emerald-700 text-white'
          }`}
        >
          {toast.isError ? <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" /> : <Check className="w-4 h-4 text-emerald-300 shrink-0" />}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Pre-Match Opponent Scouting Panel (Opponent Starting XI, Preferred Tactics & Counter Tips) */}
      {preview?.opponent && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div
            onClick={() => setScoutOpen((v) => !v)}
            className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-slate-50/80 border-b border-slate-100 cursor-pointer"
          >
            <div className="flex flex-wrap items-center gap-2 text-xs min-w-0">
              <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold shrink-0 flex items-center gap-1">
                <Eye className="w-3 h-3" /> 赛前对手侦察
              </span>
              <span className="font-bold text-slate-900">
                下场 {preview.match.is_home ? '主场' : '客场'} vs{' '}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onInspectClub && onInspectClub(preview.opponent.club_id);
                  }}
                  className="text-green-800 underline decoration-green-700/40 hover:text-green-700 cursor-pointer"
                >
                  {preview.opponent.name}
                </button>
              </span>
              <span className="text-[11px] text-slate-500 tabular-nums">
                {fmtMatchDateTime(preview.match.match_date, preview.match.kickoff_time, true)} · {compLabel(preview.match.competition, preview.opponent.league_code, preview.match.season)} · {preview.match.round_label}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] shrink-0">
              <span className="px-2 py-0.5 rounded bg-white border border-slate-200 font-semibold text-slate-700">
                {preview.opponent.from_last_match ? '上场阵型' : '惯用阵型'} {preview.opponent.formation} · {preview.opponent.style_label}
              </span>
              <span className="hidden sm:inline text-slate-500 tabular-nums">
                首发均分 {preview.opponent.avg_ovr} vs 我方 {preview.my_team.avg_ovr}
              </span>
              {scoutOpen ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
            </div>
          </div>

          {scoutOpen && (
            <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Left: Opponent Projected Starting XI */}
              <div className="lg:col-span-7 space-y-2">
                <div className="px-2.5 py-1.5 rounded-lg bg-amber-50/80 border border-amber-200/80 text-[11px] text-amber-900 flex items-center justify-between gap-2">
                  <span>
                    {preview.opponent.scout_source_label || '基于对手近期比赛情报（双方临场均可能变阵或轮换）'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-slate-800">
                    对手预计首发 11 人（参考阵型 {preview.opponent.formation} · 排名第 {preview.opponent.rank || '-'} / {preview.opponent.pts}分）
                  </span>
                  <div className="flex items-center gap-1">
                    <span className="text-slate-400 mr-1">近5场</span>
                    {(preview.opponent.form || []).length > 0 ? (
                      preview.opponent.form.map((f: string, idx: number) => (
                        <span
                          key={idx}
                          className={`w-4 h-4 rounded text-[9px] font-bold flex items-center justify-center ${
                            f === 'W' ? 'bg-green-100 text-green-800' : f === 'D' ? 'bg-slate-200 text-slate-700' : 'bg-rose-100 text-rose-700'
                          }`}
                        >
                          {f === 'W' ? '胜' : f === 'D' ? '平' : '负'}
                        </span>
                      ))
                    ) : (
                      <span className="text-slate-400">未开赛</span>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[11px]">
                  {preview.opponent.starters.map((sp: any) => (
                    <div
                      key={sp.player_id}
                      className="px-2 py-1.5 rounded-lg bg-slate-50 border border-slate-100 flex items-center justify-between gap-1.5 tabular-nums"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className={`px-1 py-0.2 rounded border text-[9px] font-bold shrink-0 ${posBadgeClass(sp.pos)}`}>
                          {sp.slot_label}
                        </span>
                        <span className="font-semibold text-slate-800 truncate">{shortPlayerName(sp.name)}</span>
                      </div>
                      <span className={`px-1 py-0.2 rounded border text-[10px] font-bold shrink-0 ${ovrBadgeClass(sp.ovr)}`}>
                        {sp.ovr}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Right: Opponent Tactics & Scout Counter-Advice */}
              <div className="lg:col-span-5 space-y-2.5">
                <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold">
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">心态：{preview.opponent.mentality_label}</span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">逼抢：{preview.opponent.pressing_label}</span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">节奏：{preview.opponent.tempo_label}</span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">宽度：{preview.opponent.width_label}</span>
                </div>
                <div className="bg-emerald-50/60 border border-emerald-200/80 rounded-lg p-2.5 space-y-1 text-[11px] text-slate-700">
                  <div className="font-bold text-emerald-900">球探战术建议</div>
                  {(preview.tactical_advice || []).map((tip: string, idx: number) => (
                    <div key={idx} className="leading-relaxed">· {tip}</div>
                  ))}
                </div>
                {onInspectClub && (
                  <button
                    type="button"
                    onClick={() => onInspectClub(preview.opponent.club_id)}
                    className="text-[11px] font-semibold text-green-700 hover:text-green-800 cursor-pointer"
                  >
                    查看 {preview.opponent.name} 完整俱乐部概况与全部名单 →
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Top Section: VERTICAL Portrait Tactical Pitch + Tactics Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Vertical Portrait Pitch (GK at bottom, Attacking upward) */}
        <div className="lg:col-span-6 bg-white rounded-xl border border-slate-200 p-4 flex flex-col items-center">
          <div className="w-full flex items-center justify-between gap-2 mb-3">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900">
                {isBeginner ? `AI 智能首发 · ${formation}` : `首发阵容 · ${formation}`}
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {isBeginner
                  ? '新手版：你只需在右侧确定战术，首发与轮换由 AI 自动安排'
                  : drag?.active
                  ? `拖拽 ${shortPlayerName(draggedPlayer?.name)} 到目标位置松手即可互换`
                  : swapPid
                  ? `已选中 ${shortPlayerName(byId[swapPid]?.name)}，点击另一名球员互换`
                  : '长按/拖拽场上或替补球员直接换位'}
              </p>
            </div>
            {!isBeginner ? (
              <div className="flex items-center gap-1.5 shrink-0">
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
            ) : (
              <span className="px-2.5 py-1 rounded-md bg-green-50 text-green-800 border border-green-200 text-[11px] font-semibold shrink-0">
                AI 托管中
              </span>
            )}
          </div>

          {/* Broadcast HD Vertical Football Pitch */}
          <div
            className="relative w-full max-w-[420px] aspect-[3/4] rounded-2xl overflow-hidden border-[3px] border-[#155E34] shadow-md select-none"
            style={{
              background:
                'radial-gradient(ellipse 85% 65% at 50% 45%, rgba(255,255,255,0.08) 0%, rgba(0,0,0,0.14) 100%), repeating-linear-gradient(180deg, #1E8247 0px, #1E8247 36px, #249252 36px, #249252 72px)',
            }}
          >
            {/* Full FIFA HD Pitch Markings (Goal nets, D-arcs, Penalty spots, Corner arcs) */}
            <svg viewBox="0 0 300 400" className="absolute inset-0 w-full h-full pointer-events-none">
              <defs>
                <pattern id="goalNetSquad" width="6" height="6" patternUnits="userSpaceOnUse">
                  <path d="M0 6 L6 0 M0 0 L6 6" stroke="rgba(255,255,255,0.35)" strokeWidth="0.7" />
                </pattern>
              </defs>
              {/* Top & Bottom Goal Nets */}
              <rect x="122" y="4" width="56" height="10" fill="url(#goalNetSquad)" stroke="rgba(255,255,255,0.8)" strokeWidth="1.4" rx="1.5" />
              <rect x="122" y="386" width="56" height="10" fill="url(#goalNetSquad)" stroke="rgba(255,255,255,0.8)" strokeWidth="1.4" rx="1.5" />

              {/* Outer Boundary */}
              <rect x="14" y="14" width="272" height="372" fill="none" stroke="rgba(255,255,255,0.82)" strokeWidth="1.6" />
              {/* Halfway Line & Center Circle */}
              <line x1="14" y1="200" x2="286" y2="200" stroke="rgba(255,255,255,0.82)" strokeWidth="1.5" />
              <circle cx="150" cy="200" r="36" fill="none" stroke="rgba(255,255,255,0.82)" strokeWidth="1.5" />
              <circle cx="150" cy="200" r="2.6" fill="rgba(255,255,255,0.9)" />

              {/* Top Penalty Area, 6-Yard Box, Spot & D-Arc */}
              <rect x="68" y="14" width="164" height="58" fill="none" stroke="rgba(255,255,255,0.82)" strokeWidth="1.5" />
              <rect x="108" y="14" width="84" height="22" fill="none" stroke="rgba(255,255,255,0.82)" strokeWidth="1.4" />
              <circle cx="150" cy="54" r="2.2" fill="rgba(255,255,255,0.9)" />
              <path d="M 122 72 A 34 34 0 0 0 178 72" fill="none" stroke="rgba(255,255,255,0.82)" strokeWidth="1.5" />

              {/* Bottom Penalty Area, 6-Yard Box, Spot & D-Arc */}
              <rect x="68" y="328" width="164" height="58" fill="none" stroke="rgba(255,255,255,0.82)" strokeWidth="1.5" />
              <rect x="108" y="364" width="84" height="22" fill="none" stroke="rgba(255,255,255,0.82)" strokeWidth="1.4" />
              <circle cx="150" cy="346" r="2.2" fill="rgba(255,255,255,0.9)" />
              <path d="M 122 328 A 34 34 0 0 1 178 328" fill="none" stroke="rgba(255,255,255,0.82)" strokeWidth="1.5" />

              {/* 4 Corner Arcs */}
              <path d="M 14 24 A 10 10 0 0 0 24 14" fill="none" stroke="rgba(255,255,255,0.82)" strokeWidth="1.4" />
              <path d="M 276 14 A 10 10 0 0 0 286 24" fill="none" stroke="rgba(255,255,255,0.82)" strokeWidth="1.4" />
              <path d="M 14 376 A 10 10 0 0 1 24 386" fill="none" stroke="rgba(255,255,255,0.82)" strokeWidth="1.4" />
              <path d="M 276 386 A 10 10 0 0 1 286 376" fill="none" stroke="rgba(255,255,255,0.82)" strokeWidth="1.4" />
            </svg>

            {slots.map((sl: any, idx: number) => {
              const pid = starterIds[idx];
              const p = byId[pid];
              const isGk = sl.pos === 'GK';
              const isSelected = Boolean(pid && swapPid === pid);
              const isDraggingThis = Boolean(drag?.active && pid && drag.pid === pid);
              const isDropHover = Boolean(
                drag?.active &&
                hoverTarget?.kind === 'slot' &&
                hoverTarget.slotIdx === idx &&
                drag.pid !== pid
              );
              const leftPct = Math.max(12, Math.min(88, sl.y));
              const topPct = Math.max(13, Math.min(89, 95 - sl.x * 0.94));
              const kitFill = isDropHover || isSelected
                ? '#F59E0B'
                : isGk
                ? '#D97706'
                : '#FFFFFF';
              const kitStroke = isDropHover || isSelected
                ? '#FFFFFF'
                : isGk
                ? '#FEF3C7'
                : '#0F172A';
              const kitText = isDropHover || isSelected || isGk ? '#FFFFFF' : '#0F172A';
              const kitAccent = isDropHover || isSelected
                ? '#FDE68A'
                : isGk
                ? '#B45309'
                : '#059669';
              const slotFit = p ? posFit(p.pos, sl.pos, p.secondary_positions) : 1;
              const isOutOfPos = Boolean(p && slotFit < 0.9);

              return (
                <div
                  key={idx}
                  data-drop-kind="slot"
                  data-drop-slot={idx}
                  data-drop-pid={pid ?? ''}
                  onPointerDown={(e) => !isBeginner && pid && startPointerDrag(e, pid)}
                  onClick={() => !isBeginner && pid && handlePlayerClick(pid)}
                  style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center p-1 rounded-xl touch-none select-none transition ${
                    isBeginner ? 'cursor-default' : pid ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                  } ${isDraggingThis ? 'opacity-30 scale-90' : ''} ${isDropHover ? 'scale-110 z-20' : 'z-10 hover:scale-105'}`}
                >
                  {/* Crisp SVG Football Jersey Token */}
                  <div className={`relative w-12 h-11 flex items-center justify-center drop-shadow-[0_3px_4px_rgba(0,0,0,0.35)] ${isSelected || isDropHover ? 'scale-110' : ''}`}>
                    <svg viewBox="0 0 48 44" className="w-full h-full">
                      <path
                        d="M15 4 L20 7 Q24 9.5 28 7 L33 4 L45 12 L40 21 L35 18 L35 40 Q35 41.5 33.5 41.5 L14.5 41.5 Q13 41.5 13 40 L13 18 L8 21 L3 12 Z"
                        fill={kitFill}
                        stroke={kitStroke}
                        strokeWidth="1.8"
                        strokeLinejoin="round"
                      />
                      {/* Collar trim & center kit stripe */}
                      <path d="M18 6 Q24 11 30 6" fill="none" stroke={kitAccent} strokeWidth="2.4" strokeLinecap="round" />
                      <rect x="21.5" y="10" width="5" height="30" fill={kitAccent} opacity={isGk ? '0.28' : '0.14'} />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center pt-1 pointer-events-none">
                      <span
                        className="text-[13px] font-black leading-none tabular-nums font-display"
                        style={{ color: kitText }}
                      >
                        {p ? p.ovr : '--'}
                      </span>
                      <span
                        className="text-[7px] font-extrabold leading-none mt-0.5 tracking-tight"
                        style={{ color: isGk || isSelected || isDropHover ? 'rgba(255,255,255,0.9)' : '#047857' }}
                      >
                        {sl.label}
                      </span>
                    </div>
                    {p && (
                      <span
                        title={`心态 ${Math.round(p.morale ?? 75)} · ${moraleStatus(p.morale).label}${p.morale_reason ? `（${p.morale_reason}）` : ''}`}
                        className={`absolute top-0 right-0.5 w-2.5 h-2.5 rounded-full border-[1.5px] border-white shadow-xs ${moraleStatus(p.morale).dotCls}`}
                      />
                    )}
                    {isOutOfPos && p && (
                      <span
                        title={`客串位置：${p.name} 主位置 ${POS_ZH[p.pos] || p.pos}${p.secondary_positions?.length ? `（兼 ${p.secondary_positions.map((x: string) => POS_ZH[x] || x).join('/')}）` : ''}，踢 ${sl.label} 发挥约 ${Math.round(slotFit * 100)}%`}
                        className={`absolute -top-1 -left-2 px-1 py-0.2 rounded text-[8px] font-black leading-tight shadow-xs whitespace-nowrap ${
                          slotFit < 0.7 ? 'bg-rose-600 text-white' : 'bg-amber-400 text-slate-950'
                        }`}
                      >
                        {Math.round(slotFit * 100)}%
                      </span>
                    )}
                  </div>

                  {/* Sleek Broadcast Nameplate + Stamina Bar */}
                  <div
                    className={`mt-0.5 px-2 py-0.5 rounded-md text-[10px] font-bold max-w-[78px] truncate shadow-xs ${
                      isDropHover || isSelected
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-950/82 text-white backdrop-blur-[2px]'
                    }`}
                  >
                    {p ? shortPlayerName(p.name) : '空缺'}
                  </div>
                  {p && (
                    <div
                      title={`体力 ${Math.round(p.fitness ?? 95)}%`}
                      className="mt-0.5 w-11 h-[3.5px] rounded-full bg-black/45 overflow-hidden border border-white/15"
                    >
                      <div
                        className={`h-full rounded-full ${fitnessStatus(p.fitness).barCls}`}
                        style={{ width: `${Math.max(8, Math.min(100, Math.round(p.fitness ?? 95)))}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Draggable Bench Strip */}
          <div className="w-full mt-3 pt-3 border-t border-slate-100">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-semibold text-slate-600">
                {isBeginner ? '替补席（由 AI 临场自动换人）' : '替补席（可直接拖入球场换人）'}
              </span>
              <span className="text-[10px] text-slate-400">{benchIds.length} 人</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {benchIds.map((pid) => {
                const p = byId[pid];
                if (!p) return null;
                const isSelected = swapPid === pid;
                const isDraggingThis = Boolean(drag?.active && drag.pid === pid);
                const isDropHover = Boolean(
                  drag?.active &&
                  hoverTarget?.kind === 'bench' &&
                  hoverTarget.pid === pid &&
                  drag.pid !== pid
                );
                return (
                  <div
                    key={pid}
                    data-drop-kind={isBeginner ? undefined : 'bench'}
                    data-drop-pid={isBeginner ? undefined : pid}
                    onPointerDown={(e) => !isBeginner && startPointerDrag(e, pid)}
                    onClick={() => !isBeginner && handlePlayerClick(pid)}
                    className={`px-2 py-1.5 rounded-lg border text-xs flex items-center gap-1.5 select-none transition ${
                      isBeginner ? 'bg-slate-50 border-slate-200 text-slate-700' : 'touch-none cursor-grab active:cursor-grabbing'
                    } ${
                      !isBeginner && isDraggingThis
                        ? 'opacity-30 scale-95 bg-slate-100 border-slate-300'
                        : !isBeginner && isDropHover
                        ? 'bg-amber-100 border-amber-500 text-amber-950 ring-2 ring-amber-300 scale-105'
                        : !isBeginner && isSelected
                        ? 'bg-amber-50 border-amber-400 text-amber-950'
                        : !isBeginner && drag?.active && drag.pid !== pid
                        ? 'bg-slate-50 border-dashed border-slate-400 text-slate-700'
                        : 'bg-slate-50 border-slate-200 hover:border-slate-400 text-slate-700'
                    }`}
                  >
                    {!isBeginner && <GripVertical className="w-3 h-3 text-slate-400 shrink-0" />}
                    <span className="font-mono text-[10px] text-slate-400">{p.pos}</span>
                    <span className="font-semibold">{shortPlayerName(p.name)}</span>
                    <span className="font-bold text-green-700 tabular-nums">{p.ovr}</span>
                    <span className={`text-[10px] font-semibold tabular-nums ${fitnessStatus(p.fitness).textCls}`}>
                      {Math.round(p.fitness ?? 95)}%
                    </span>
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${moraleStatus(p.morale).dotCls}`} />
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Tactical Instructions */}
        <div className="lg:col-span-6 bg-white rounded-xl border border-slate-200 p-4 space-y-4 h-fit">
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-bold text-slate-700">阵型选择</h3>
              {isBeginner && <span className="text-[11px] text-green-700 font-medium">点选即自动生效</span>}
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
              {Object.keys(data.formations_map).map((f) => (
                <button
                  key={f}
                  onClick={() => handleUpdateBeginnerTactics(f, tactics)}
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
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
              {MENTALITIES.map((m) => (
                <button
                  key={m.v}
                  onClick={() => handleUpdateBeginnerTactics(formation, { ...tactics, mentality: m.v })}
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
                    onClick={() => handleUpdateBeginnerTactics(formation, { ...tactics, [item.key]: idx })}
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
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            {isBeginner ? '可在此挂牌、出售、外租球员或提拔青训' : '按住左侧手柄可直接拖入球场或替补席'}
          </span>
        </div>

        {/* Mobile & Tablet Card List (xl:hidden) */}
        <div className="xl:hidden divide-y divide-slate-100">
          {activeList.map((p: any) => {
            const isStarter = starterIds.includes(p.player_id);
            const isBench = benchIds.includes(p.player_id);
            const isSwapping = swapPid === p.player_id;
            const isDropHover = Boolean(
              drag?.active &&
              squadTab === 'first' &&
              hoverTarget?.kind === 'player' &&
              hoverTarget.pid === p.player_id &&
              drag.pid !== p.player_id
            );
            const dd = Number(p.dynamic_delta || 0);
            return (
              <div
                key={p.player_id}
                data-drop-kind={squadTab === 'first' ? 'player' : undefined}
                data-drop-pid={squadTab === 'first' ? p.player_id : undefined}
                onClick={() => !isBeginner && squadTab === 'first' && handlePlayerClick(p.player_id)}
                className={`p-3.5 space-y-2 transition ${
                  isDropHover ? 'bg-amber-100' : isSwapping ? 'bg-amber-50' : isStarter ? 'bg-green-50/30' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    {!isBeginner && squadTab === 'first' && (
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          startPointerDrag(e, p.player_id);
                        }}
                        className="mt-0.5 p-1 -ml-1 rounded text-slate-400 hover:text-slate-700 touch-none cursor-grab active:cursor-grabbing shrink-0"
                        title="拖拽换人"
                      >
                        <GripVertical className="w-4 h-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${posBadgeClass(p.pos)}`}>
                          {p.pos} {POS_ZH[p.pos] || ''}
                        </span>
                        {Array.isArray(p.secondary_positions) && p.secondary_positions.length > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium whitespace-nowrap">
                            兼 {p.secondary_positions.map((sp: string) => POS_ZH[sp] || sp).join('/')}
                          </span>
                        )}
                        <span className="font-bold text-sm text-slate-900">{p.name}</span>
                        {isStarter && <span className="px-1.5 py-0.2 rounded bg-emerald-600 text-white text-[10px] font-bold whitespace-nowrap shrink-0">首发</span>}
                        {isBench && <span className="px-1.5 py-0.2 rounded bg-slate-200 text-slate-700 text-[10px] font-bold whitespace-nowrap shrink-0">替补席</span>}
                        {!isStarter && !isBench && squadTab === 'first' && <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-400 text-[10px] font-medium whitespace-nowrap shrink-0">未入选</span>}
                        {squadTab !== 'loaned' && p.squad_role && (
                          isBeginner ? (
                            <span
                              className={`px-1.5 py-0.2 rounded border text-[10px] font-semibold whitespace-nowrap inline-block ${SQUAD_ROLE_META[p.squad_role]?.badgeCls || 'bg-slate-100 text-slate-600 border-slate-200'}`}
                            >
                              {SQUAD_ROLE_META[p.squad_role]?.label || '替补轮换'}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => handleOpenRoleModal(e, p)}
                              className={`px-1.5 py-0.2 rounded border text-[10px] font-semibold whitespace-nowrap inline-block cursor-pointer ${SQUAD_ROLE_META[p.squad_role]?.badgeCls || 'bg-slate-100 text-slate-600 border-slate-200'}`}
                            >
                              {SQUAD_ROLE_META[p.squad_role]?.label || '替补轮换'}
                            </button>
                          )
                        )}
                        {p.is_loaned_in && <span className="px-1.5 py-0.2 rounded bg-sky-50 text-sky-700 text-[10px] font-semibold">租入·{p.loan_parent_name}</span>}
                        {squadTab === 'loaned' && <span className="px-1.5 py-0.2 rounded bg-sky-50 text-sky-700 text-[10px] font-semibold">外租·{p.host_club_name}</span>}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>{p.age}岁 · {p.nationality} · 身价 {fmtEur(p.market_value)} · 合同至 {p.contract_until}</span>
                        {!p.is_loaned_in && squadTab !== 'loaned' && Number(p.contract_until) <= Number(data.season || 2010) + 1 && (
                          <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-bold whitespace-nowrap">
                            合同剩1年
                          </span>
                        )}
                        <span className={`font-semibold ${fitnessStatus(p.fitness).textCls}`}>
                          体力 {Math.round(p.fitness ?? 95)}%
                        </span>
                        <span className={`px-1.5 py-0.2 rounded border text-[10px] font-semibold ${moraleStatus(p.morale).badgeCls}`}>
                          心态 {Math.round(p.morale ?? 75)} · {moraleStatus(p.morale).label}
                        </span>
                      </div>
                      {p.morale_reason && (
                        <div className="text-[10px] text-slate-400 mt-0.5 truncate">{p.morale_reason}</div>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <span className={`font-bold px-2 py-0.5 rounded border text-xs ${ovrBadgeClass(p.ovr)}`}>{p.ovr}</span>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {!isBeginner ? (
                        <span className="text-amber-600" title={scoutPotentialBadge(p.scout_potential).title}>
                          {scoutPotentialBadge(p.scout_potential).stars}
                        </span>
                      ) : (
                        <>潜 {p.potential}</>
                      )}
                      {Math.abs(dd) >= 0.1 && (
                        <span className={`ml-1 font-semibold ${dd > 0 ? 'text-green-700' : 'text-red-600'}`}>
                          {dd > 0 ? '+' : ''}{dd.toFixed(1)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1.5 border-t border-slate-100/80">
                  <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                    速{p.pac} 射{p.sho} 传{p.pas} 盘{p.dri} 防{p.def} 体{p.phy}
                  </span>
                  {renderActions(p)}
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Table (hidden xl:block) */}
        <div className="hidden xl:block overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
              <tr>
                <th className="py-2.5 px-4 text-left">球员</th>
                <th className="py-2.5 px-2 text-center">位置</th>
                <th className="py-2.5 px-2 text-center">{isBeginner ? '定位 (AI月度调整)' : '定位承诺'}</th>
                <th className="py-2.5 px-2 text-center">年龄</th>
                <th className="py-2.5 px-2 text-center">能力 (基准)</th>
                <th className="py-2.5 px-2 text-center">成长</th>
                <th className="py-2.5 px-2 text-center">{isBeginner ? '潜力' : '球探潜力'}</th>
                <th className="py-2.5 px-2 text-center">速/射/传/盘/防/体</th>
                <th className="py-2.5 px-2 text-center">体力</th>
                <th className="py-2.5 px-2 text-center">心态</th>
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
                const isDropHover = Boolean(
                  drag?.active &&
                  squadTab === 'first' &&
                  hoverTarget?.kind === 'player' &&
                  hoverTarget.pid === p.player_id &&
                  drag.pid !== p.player_id
                );
                const dd = Number(p.dynamic_delta || 0);
                return (
                  <tr
                    key={p.player_id}
                    data-drop-kind={squadTab === 'first' ? 'player' : undefined}
                    data-drop-pid={squadTab === 'first' ? p.player_id : undefined}
                    onClick={() => !isBeginner && squadTab === 'first' && handlePlayerClick(p.player_id)}
                    className={`transition ${
                      isDropHover
                        ? 'bg-amber-100'
                        : isSwapping
                        ? 'bg-amber-50'
                        : isStarter
                        ? 'bg-green-50/30 hover:bg-green-50/60'
                        : 'hover:bg-slate-50'
                    } ${!isBeginner && squadTab === 'first' ? 'cursor-pointer' : ''}`}
                  >
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-2">
                        {!isBeginner && squadTab === 'first' && (
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              startPointerDrag(e, p.player_id);
                            }}
                            className="p-0.5 -ml-1 text-slate-300 hover:text-slate-600 touch-none cursor-grab active:cursor-grabbing shrink-0"
                            title="拖拽换人"
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </div>
                        )}
                        {isStarter && <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold whitespace-nowrap shrink-0 w-11 text-center">首发</span>}
                        {isBench && <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold whitespace-nowrap shrink-0 w-11 text-center">替补席</span>}
                        {!isStarter && !isBench && squadTab === 'first' && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-400 text-[10px] font-medium whitespace-nowrap shrink-0 w-11 text-center">未入选</span>
                        )}
                        {p.injured_days > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold flex items-center gap-0.5 whitespace-nowrap shrink-0">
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
                          <div className="text-[10px] text-slate-400 flex items-center gap-1.5 flex-wrap">
                            <span>
                              {POS_ZH[p.pos] || p.pos}
                              {Array.isArray(p.secondary_positions) && p.secondary_positions.length > 0
                                ? `（兼 ${p.secondary_positions.map((sp: string) => POS_ZH[sp] || sp).join('/')}）`
                                : ''}{' '}
                              · {p.nationality} · 合同至 {p.contract_until}
                            </span>
                            {!p.is_loaned_in && squadTab !== 'loaned' && Number(p.contract_until) <= Number(data.season || 2010) + 1 && (
                              <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[9px] font-bold whitespace-nowrap">
                                合同剩1年
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-center whitespace-nowrap">
                      <div className="inline-flex flex-col items-center gap-0.5">
                        <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold inline-block whitespace-nowrap ${posBadgeClass(p.pos)}`}>
                          {p.pos} {POS_ZH[p.pos] || ''}
                        </span>
                        {Array.isArray(p.secondary_positions) && p.secondary_positions.length > 0 && (
                          <span className="text-[9px] text-slate-500 whitespace-nowrap">
                            兼 {p.secondary_positions.join('/')}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-center whitespace-nowrap">
                      {squadTab !== 'loaned' && p.squad_role ? (
                        isBeginner ? (
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap inline-block ${
                              SQUAD_ROLE_META[p.squad_role]?.badgeCls || 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {SQUAD_ROLE_META[p.squad_role]?.label || '替补轮换'}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => handleOpenRoleModal(e, p)}
                            title={p.role_can_change ? '点击调整队内定位（每月限1次）' : '本月已调整，下月可再修改'}
                            className={`px-2 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap inline-block cursor-pointer transition hover:opacity-80 ${
                              SQUAD_ROLE_META[p.squad_role]?.badgeCls || 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {SQUAD_ROLE_META[p.squad_role]?.label || '替补轮换'}
                            {!p.role_can_change && <span className="ml-0.5 opacity-60">·已调</span>}
                          </button>
                        )
                      ) : (
                        <span className="text-slate-300">-</span>
                      )}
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
                    <td className="py-2.5 px-2 text-center tabular-nums">
                      {!isBeginner ? (
                        (() => {
                          const sp = scoutPotentialBadge(p.scout_potential);
                          return (
                            <span title={sp.title} className={`inline-flex flex-col items-center px-1.5 py-0.5 rounded border text-[10px] leading-tight whitespace-nowrap ${sp.cls}`}>
                              <span className="tracking-tighter">{sp.stars}</span>
                              <span className="text-[9px] opacity-80">{sp.label}</span>
                            </span>
                          );
                        })()
                      ) : (
                        <span className="font-bold text-slate-700">{p.potential}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-[11px] text-slate-500 tabular-nums">
                      {p.pac}/{p.sho}/{p.pas}/{p.dri}/{p.def}/{p.phy}
                    </td>
                    <td className="py-2.5 px-2 text-center tabular-nums">
                      <div className="inline-flex flex-col items-center gap-0.5">
                        <span className={`text-[11px] font-bold ${fitnessStatus(p.fitness).textCls}`}>
                          {Math.round(p.fitness ?? 95)}%
                        </span>
                        <div className="w-10 h-1 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className={`h-full ${fitnessStatus(p.fitness).barCls}`}
                            style={{ width: `${Math.max(5, Math.min(100, Math.round(p.fitness ?? 95)))}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-center" title={p.morale_reason || moraleStatus(p.morale).label}>
                      <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold tabular-nums ${moraleStatus(p.morale).badgeCls}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${moraleStatus(p.morale).dotCls}`} />
                        {Math.round(p.morale ?? 75)} {moraleStatus(p.morale).label}
                      </span>
                    </td>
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

      {/* Floating Drag Ghost Badge (Desktop Mouse + Mobile Touch) */}
      {drag?.active && draggedPlayer && (
        <div
          style={{
            left: drag.x,
            top: drag.isTouch ? drag.y - 36 : drag.y - 8,
          }}
          className="fixed -translate-x-1/2 -translate-y-1/2 z-50 pointer-events-none flex flex-col items-center"
        >
          <div className="w-11 h-11 rounded-full bg-amber-400 border-2 border-white shadow-xl flex flex-col items-center justify-center text-slate-950">
            <span className="text-xs font-black leading-none tabular-nums">{draggedPlayer.ovr}</span>
            <span className="text-[8px] font-bold leading-none mt-0.5">{draggedPlayer.pos}</span>
          </div>
          <div className="mt-1 px-2 py-0.5 rounded bg-slate-900 text-white text-[11px] font-bold shadow-md whitespace-nowrap">
            {shortPlayerName(draggedPlayer.name)}
          </div>
        </div>
      )}

      {/* Monthly Squad Role Change Modal */}
      {roleModal && (
        <div className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-lg max-w-md w-full p-5 space-y-3.5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">队内定位承诺 · {roleModal.player.name}</h3>
                <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  {roleModal.player.pos} · {roleModal.player.age}岁 · 能力 {roleModal.player.ovr} · 当前心态 {Math.round(roleModal.player.morale ?? 75)}
                </p>
              </div>
              <button onClick={() => setRoleModal(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className={`px-3 py-2 rounded-lg text-xs font-medium ${
              roleModal.player.role_can_change
                ? 'bg-slate-50 border border-slate-200 text-slate-700'
                : 'bg-amber-50 border border-amber-200 text-amber-900'
            }`}>
              {roleModal.player.role_can_change
                ? `本月（${data.current_month}）有 1 次调整机会；定位会直接决定每场首发/替补/未出场时的心态变化。`
                : `该球员在本月（${data.current_month}）已调整过定位，需等到下个月才能再次调整。`}
            </div>

            {roleModal.error && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">{roleModal.error}</div>
            )}

            <div className="space-y-2">
              {(['key', 'starter', 'rotation', 'prospect'] as const).map((r) => {
                const isCur = roleModal.player.squad_role === r;
                const info = SQUAD_ROLE_META[r];
                const pv = roleModal.previews[r];
                return (
                  <button
                    key={r}
                    type="button"
                    disabled={isCur || !roleModal.player.role_can_change}
                    onClick={() => handleConfirmRoleChange(r)}
                    className={`w-full text-left p-3 rounded-lg border transition flex items-center justify-between gap-3 ${
                      isCur
                        ? 'bg-emerald-50/70 border-emerald-500 cursor-default'
                        : !roleModal.player.role_can_change
                        ? 'bg-slate-50 border-slate-200 opacity-55 cursor-not-allowed'
                        : 'bg-white border-slate-200 hover:border-slate-400 cursor-pointer'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${info.badgeCls}`}>{info.label}</span>
                        {isCur && <span className="text-[10px] font-bold text-emerald-700">当前定位</span>}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1">{info.desc}</div>
                    </div>
                    {!isCur && pv && (
                      <div className={`text-xs font-bold tabular-nums shrink-0 ${pv.delta > 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                        心态 {pv.delta > 0 ? `+${pv.delta}` : pv.delta}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Multi-Club Global Sell Offers Modal (with Player Consent!) */}
      {sellModal && (
        <div className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-lg max-w-lg w-full p-5 space-y-3.5 max-h-[88vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">全球转会报价 · {sellModal.player.name}</h3>
                <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  {sellModal.player.pos}（{POS_ZH[sellModal.player.pos] || sellModal.player.pos}） · {sellModal.player.age}岁 · 能力 {sellModal.player.ovr} /{' '}
                  {isBeginner ? `潜力 ${sellModal.player.potential}` : `球探 ${scoutPotentialBadge(sellModal.player.scout_potential).stars} ${scoutPotentialBadge(sellModal.player.scout_potential).label}`} · 身价 {fmtEur(sellModal.player.market_value)} · 现周薪 {fmtEur(sellModal.player.wage)}
                </p>
              </div>
              <button onClick={() => setSellModal(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {sellModal.feedback && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed">
                {sellModal.feedback}
              </div>
            )}

            <div className="space-y-2.5">
              {sellModal.offers.map((o: any) => {
                const wCls =
                  o.willingness_pct >= 80
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : o.willingness_pct >= 58
                    ? 'bg-green-50 text-green-800 border-green-200'
                    : o.willingness_pct >= 40
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-rose-50 text-rose-700 border-rose-200';
                return (
                  <div key={o.club_id} className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-xs text-slate-900">{o.club_name}</span>
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-white border border-slate-200 text-slate-600">
                            {clubLeagueLabel(o.league_code, o.country)}
                          </span>
                          <span className={`text-[10px] px-1.5 py-0.2 rounded font-semibold ${
                            o.league_code === 'SA1' || o.league_code === 'CSL'
                              ? 'bg-amber-100 text-amber-900'
                              : o.is_rival
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-slate-200 text-slate-700'
                          }`}>
                            {o.tag}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                          开出周薪 <strong className="text-slate-700">{fmtEur(o.offered_wage)}/周</strong> · 俱乐部声望 {o.reputation}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-extrabold text-green-700 tabular-nums">{fmtEur(o.fee)}</div>
                        <button
                          onClick={() => handleAcceptSellOffer(o)}
                          disabled={sellingBusy}
                          className="mt-1 px-3 py-1 rounded-md bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          {sellingBusy ? '谈判中...' : '接受报价'}
                        </button>
                      </div>
                    </div>
                    <div className="pt-1.5 border-t border-slate-200/70 flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-500 truncate">{o.player_stance}</span>
                      <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold shrink-0 tabular-nums ${wCls}`}>
                        球员意愿 {o.willingness_pct}% · {o.willingness_label}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Contract Renewal Modal (1-5 Years) */}
      {renewModal && (
        <div className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-lg max-w-md w-full p-5 space-y-3.5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2 shrink-0">
              <div>
                <div className="flex items-center gap-2">
                  <span className={`px-1.5 py-0.5 rounded border text-[11px] font-bold whitespace-nowrap ${posBadgeClass(renewModal.player.pos)}`}>
                    {renewModal.player.pos} {POS_ZH[renewModal.player.pos] || ''}
                  </span>
                  <h3 className="text-base font-bold text-slate-900">合同续约谈判 · {renewModal.player.name}</h3>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  {renewModal.player.age}岁 · 能力 {renewModal.player.ovr} /{' '}
                  {isBeginner ? `潜 ${renewModal.player.potential}` : `球探 ${scoutPotentialBadge(renewModal.player.scout_potential).stars}`} · 现合同至 {renewModal.player.contract_until} 年 · 现周薪 {fmtEur(renewModal.player.wage)}
                </p>
              </div>
              <button onClick={() => setRenewModal(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-3 text-xs">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-slate-600 font-medium">续约年限</span>
                  <span className="font-bold text-emerald-700 tabular-nums">
                    {renewModal.years} 年（合同至 {Number(data.season || 2010) + renewModal.years} 年夏窗）
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {[1, 2, 3, 4, 5].map((yr) => (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => setRenewModal((cur) => (cur ? { ...cur, years: yr, feedback: null } : cur))}
                      className={`py-1.5 rounded-md border text-[11px] font-bold tabular-nums cursor-pointer transition ${
                        renewModal.years === yr
                          ? 'bg-emerald-700 text-white border-emerald-700 shadow-2xs'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {yr}年
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 font-medium">新周薪报价</span>
                  <span className="font-bold text-slate-900 tabular-nums">{fmtEur(renewModal.wage)}/周</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step={500}
                    value={renewModal.wage}
                    onChange={(e) => setRenewModal((cur) => (cur ? { ...cur, wage: Number(e.target.value), feedback: null } : cur))}
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setRenewModal((cur) =>
                        cur ? { ...cur, wage: cur.preview?.expected_wage || cur.wage, feedback: null } : cur
                      )
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                  >
                    心理周薪
                  </button>
                </div>
              </div>

              <div>
                <div className="text-slate-600 font-medium mb-1">承诺队内定位</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(['key', 'starter', 'rotation', 'prospect'] as const).map((rk) => (
                    <button
                      key={rk}
                      type="button"
                      onClick={() => setRenewModal((cur) => (cur ? { ...cur, role: rk, feedback: null } : cur))}
                      className={`py-1.5 rounded-md border text-[11px] font-semibold cursor-pointer ${
                        renewModal.role === rk ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
                      }`}
                    >
                      {SQUAD_ROLE_META[rk].label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {renewModal.preview && !renewModal.feedback?.ok && (
              <div
                className={`p-2.5 rounded-lg border text-xs ${
                  renewModal.preview.score >= 80
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : renewModal.preview.score >= 56
                    ? 'bg-green-50 border-green-200 text-green-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <div className="font-bold">球员续约态度：{renewModal.preview.label}（{renewModal.preview.score}%）</div>
                <div className="text-[11px] opacity-85 mt-0.5">{renewModal.preview.reason}</div>
              </div>
            )}

            {renewModal.feedback && (
              <div
                className={`p-3 rounded-lg text-xs flex items-start gap-2 ${
                  renewModal.feedback.ok
                    ? 'bg-green-50 border border-green-200 text-green-800'
                    : 'bg-amber-50 border border-amber-200 text-amber-900'
                }`}
              >
                {renewModal.feedback.ok ? <Check className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />}
                <div>
                  <div>{renewModal.feedback.text}</div>
                  {renewModal.feedback.expectedWage && !renewModal.feedback.ok && (() => {
                    const baseTarget = Math.round(renewModal.feedback!.expectedWage! * 1.12);
                    const nextWage = baseTarget > renewModal.wage
                      ? baseTarget
                      : renewModal.wage < renewModal.feedback!.expectedWage! * 3.0
                      ? Math.max(renewModal.wage + 1000, Math.round(renewModal.wage * 1.2))
                      : 0;
                    return (
                      <div className="flex flex-wrap items-center gap-3 mt-1">
                        {nextWage > renewModal.wage && (
                          <button
                            type="button"
                            onClick={() =>
                              setRenewModal((cur) => (cur ? { ...cur, wage: nextWage, feedback: null } : cur))
                            }
                            className="underline font-semibold cursor-pointer"
                          >
                            提薪至 {fmtEur(nextWage)}/周
                          </button>
                        )}
                        {renewModal.role !== 'key' && (
                          <button
                            type="button"
                            onClick={() =>
                              setRenewModal((cur) => (cur ? { ...cur, role: 'key', feedback: null } : cur))
                            }
                            className="underline font-semibold cursor-pointer"
                          >
                            提高定位至「绝对主力」
                          </button>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                onClick={() => setRenewModal(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 cursor-pointer"
              >
                关闭
              </button>
              {!renewModal.feedback?.ok && (
                <button
                  onClick={handleSubmitRenew}
                  disabled={renewModal.busy}
                  className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                >
                  {renewModal.busy ? '谈判中...' : '提交续约报价'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Loan Out Destination Picker Modal */}
      {loanModal && (
        <div className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-lg max-w-md w-full p-5 space-y-3.5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">外租方案 · {loanModal.player.name}</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  能力 {loanModal.player.ovr} / {isBeginner ? `潜力 ${loanModal.player.potential}` : `球探 ${scoutPotentialBadge(loanModal.player.scout_potential).stars} ${scoutPotentialBadge(loanModal.player.scout_potential).label}`} · 选择外租俱乐部至赛季末
                </p>
              </div>
              <button onClick={() => setLoanModal(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2">
              {loanModal.error && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium">
                  {loanModal.error}
                </div>
              )}
              {loanModal.destinations.map((d: any) => (
                <div key={d.club_id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-xs text-slate-900 truncate">
                      {d.club_name} <span className="text-[10px] font-normal text-slate-500 ml-1">{clubLeagueLabel(d.league_code, d.country)}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                      {d.role} · 承担 {Math.round(d.wage_share * 100)}% 薪水 · 费 {fmtEur(d.loan_fee)}
                    </div>
                  </div>
                  <button
                    disabled={loanBusy}
                    onClick={() => handleConfirmLoanOut(d)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    {loanBusy ? '处理中...' : '确认'}
                  </button>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                disabled={loanBusy}
                onClick={() => handleOpenLoanOut(loanModal.player.player_id)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                换一批下家
              </button>
              <button
                type="button"
                onClick={() => setLoanModal(null)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard, Users, ShoppingBag, Dumbbell, Trophy, Wallet, LogOut, Calendar, Save, FolderOpen, Check, Cloud
} from 'lucide-react';
import { api, fmtEur, fmtSeason, LEAGUE_ZH } from './api';
import { AuthUser, getActiveAuthUser, logoutUser, subscribeAuthChanges, updateAccountProfile } from './engine/authStore';
import { CloudSyncState, flushPendingCloudUploads, listCloudSaves, subscribeCloudSyncStatus } from './engine/cloudSaveSync';
import { hydrateGlobalAiPolicy } from './engine/aiCloudEvolution';
import { AuthView } from './components/AuthView';
import { StartScreen } from './components/StartScreen';
import { DashboardView } from './components/DashboardView';
import { SquadTacticsView } from './components/SquadTacticsView';
import { TransferMarketView } from './components/TransferMarketView';
import { TrainingView } from './components/TrainingView';
import { CompetitionsView } from './components/CompetitionsView';
import { FinancesView } from './components/FinancesView';
import { LiveMatchView } from './components/LiveMatchView';
import { JobMarketView } from './components/JobMarketView';
import { CoachingMobilityModal } from './components/CoachingMobilityModal';
import { ClubProfileModal } from './components/ClubProfileModal';
import { CeremonyOverlay, CeremonyPayload } from './components/CeremonyOverlay';
import { SaveLoadModal } from './components/SaveLoadModal';

type NavTab = 'dashboard' | 'squad' | 'transfers' | 'training' | 'competitions' | 'finances';

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [showRecovery, setShowRecovery] = useState(false);
  const [recoveryPwd, setRecoveryPwd] = useState('');
  const [recoveryMsg, setRecoveryMsg] = useState('');
  const [saveId, setSaveId] = useState<string | null>(() => localStorage.getItem('fm_active_save'));
  const [tab, setTab] = useState<NavTab>('dashboard');
  const [compSubTab, setCompSubTab] = useState<'league' | 'calendar' | 'UCL' | 'UEL' | 'UECL' | 'cup' | 'lcup'>('league');
  const [dash, setDash] = useState<any>(null);
  const [advancing, setAdvancing] = useState(false);
  const [activeMatchId, setActiveMatchId] = useState<number | null>(null);
  const [rolloverBanner, setRolloverBanner] = useState<any>(null);
  const [aiReport, setAiReport] = useState<any>(null);
  const [trainingBrief, setTrainingBrief] = useState<any>(null);
  const [showMobility, setShowMobility] = useState(false);
  const [inspectClubId, setInspectClubId] = useState<number | null>(null);
  const [ceremonies, setCeremonies] = useState<CeremonyPayload[]>([]);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [saveToast, setSaveToast] = useState<string>('');
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [refreshTick, setRefreshTick] = useState<number>(0);
  const [cloudState, setCloudState] = useState<CloudSyncState>('idle');
  const [saveLoadError, setSaveLoadError] = useState<string>('');

  useEffect(() => subscribeCloudSyncStatus((info) => setCloudState(info.state)), []);

  const enqueueCeremonies = (items: CeremonyPayload[]) => {
    if (!items.length) return;
    setCeremonies((prev) => [...prev, ...items]);
  };

  useEffect(() => {
    void hydrateGlobalAiPolicy();
    let mounted = true;
    getActiveAuthUser()
      .then((u) => {
        if (mounted) {
          setUser(u);
          setAuthReady(true);
        }
      })
      .catch(() => {
        if (mounted) setAuthReady(true);
      });
    const unsub = subscribeAuthChanges(
      (u) => {
        if (mounted) {
          setUser(u);
          setAuthReady(true);
        }
      },
      () => {
        if (mounted) setShowRecovery(true);
      }
    );
    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  const handleLogout = async () => {
    await flushPendingCloudUploads().catch(() => {});
    await logoutUser();
    setActiveMatchId(null);
    setSaveId(null);
    setDash(null);
    setUser(null);
  };

  const handleRecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryMsg('');
    try {
      await updateAccountProfile(undefined, recoveryPwd);
      setRecoveryPwd('');
      setShowRecovery(false);
    } catch (err: any) {
      setRecoveryMsg(err.message || '重置失败');
    }
  };

  const loadDashboard = async (sid: string) => {
    try {
      const d = await api.getDashboard(sid);
      setSaveLoadError('');
      setDash(d);
    } catch (err: any) {
      localStorage.removeItem('fm_active_save');
      setSaveLoadError(err?.message || '读取存档失败：存档数据不完整或已损坏');
      setSaveId(null);
      setDash(null);
    }
  };

  useEffect(() => {
    if (!saveId) {
      localStorage.removeItem('fm_active_save');
      return;
    }
    if (!user) return;
    localStorage.setItem('fm_active_save', saveId);
    let cancelled = false;
    (async () => {
      // Prime cloud metadata first so if another device saved newer progress, loadSave auto-pulls it!
      await listCloudSaves().catch(() => {});
      if (!cancelled) await loadDashboard(saveId);
    })();
    return () => { cancelled = true; };
  }, [saveId, user?.id]);

  const handleQuickSaveNow = async () => {
    if (!saveId) return;
    try {
      const res = await api.quickSave(saveId);
      setLastSavedAt(res.saved_at);
      const t = new Date(res.saved_at);
      const hhmmss = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}:${String(t.getSeconds()).padStart(2, '0')}`;
      setSaveToast(`已存档 · ${res.current_date} (${hhmmss})`);
      setTimeout(() => setSaveToast(''), 2800);
    } catch {
      setSaveToast('存档失败，请重试');
      setTimeout(() => setSaveToast(''), 2800);
    }
  };

  // Global Ctrl+S / Cmd+S quick save shortcut while inside a career
  useEffect(() => {
    if (!saveId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleQuickSaveNow();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [saveId]);

  const handleAdvance = async () => {
    if (!saveId) return;
    setAdvancing(true);
    try {
      const res: any = await api.advance(saveId, 65);
      if (res?.training_summary) {
        setTrainingBrief(res.training_summary);
      }
      await loadDashboard(saveId);
    } finally {
      setAdvancing(false);
    }
  };

  const handleAiPlayMatch = async (matchId: number) => {
    if (!saveId) return;
    setAdvancing(true);
    try {
      setTrainingBrief(null);
      const report: any = await api.aiPlayMatch(saveId, matchId);
      setAiReport(report);
      const q: CeremonyPayload[] = [];
      if (report?.trophy_won) q.push({ type: 'trophy', data: report.trophy_won });
      if (report?.sacked_event) q.push({ type: 'sacked', data: report.sacked_event });
      enqueueCeremonies(q);
      await loadDashboard(saveId);
    } finally {
      setAdvancing(false);
    }
  };

  const handleAiPlayNext = async () => {
    if (!saveId) return;
    setAdvancing(true);
    try {
      setTrainingBrief(null);
      const res: any = await api.aiAdvanceAndPlayNext(saveId);
      if (res.report) {
        setAiReport(res.report);
        const q: CeremonyPayload[] = [];
        if (res.report.trophy_won) q.push({ type: 'trophy', data: res.report.trophy_won });
        if (res.report.sacked_event) q.push({ type: 'sacked', data: res.report.sacked_event });
        enqueueCeremonies(q);
      }
      await loadDashboard(saveId);
    } finally {
      setAdvancing(false);
    }
  };

  const handleSeasonRollover = async () => {
    if (!saveId) return;
    setAdvancing(true);
    try {
      const res: any = await api.seasonRollover(saveId);
      setRolloverBanner(null);
      const q: CeremonyPayload[] = [];
      if (res.season_summary) {
        q.push({ type: 'season', data: res.season_summary });
      }
      if (res.board_review?.sacked) {
        q.push({
          type: 'sacked',
          data: {
            club_name: res.season_summary?.club_name || dash?.club?.name || '俱乐部',
            club_logo: res.season_summary?.club_logo || dash?.club?.logo_url || '',
            reason: res.board_review.sack_reason,
            date: `${res.new_season}-06-15`,
            wins: res.season_summary?.w || 0,
            draws: res.season_summary?.d || 0,
            losses: res.season_summary?.l || 0,
            new_reputation: res.board_review.new_reputation,
          },
        });
      }
      enqueueCeremonies(q);
      await loadDashboard(saveId);
      setTab('dashboard');
    } finally {
      setAdvancing(false);
    }
  };

  const handleResign = async () => {
    if (!saveId) return;
    setAdvancing(true);
    try {
      await api.resignManager(saveId);
      setActiveMatchId(null);
      setAiReport(null);
      await loadDashboard(saveId);
      setTab('dashboard');
    } finally {
      setAdvancing(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F2F4F7] flex items-center justify-center text-xs text-slate-500">
        正在验证登录状态...
      </div>
    );
  }

  if (showRecovery) {
    return (
      <div className="min-h-screen bg-[#F2F4F7] flex items-center justify-center p-4">
        <div className="bg-white rounded-xl border border-slate-200 max-w-sm w-full p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900">设置新密码</h2>
          <form onSubmit={handleRecoverySubmit} className="space-y-3">
            <input
              type="password"
              required
              minLength={6}
              value={recoveryPwd}
              onChange={(e) => setRecoveryPwd(e.target.value)}
              placeholder="输入新密码（至少 6 位）"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
            {recoveryMsg && <div className="text-xs text-red-600">{recoveryMsg}</div>}
            <button type="submit" className="w-full py-2.5 rounded-lg bg-green-700 text-white text-sm font-semibold cursor-pointer">
              保存新密码
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthView onAuthenticated={(u) => setUser(u)} />;
  }

  if (!saveId) {
    return (
      <StartScreen
        user={user}
        loadError={saveLoadError}
        onClearLoadError={() => setSaveLoadError('')}
        onSelectSave={(id) => { setSaveLoadError(''); setTab('dashboard'); setSaveId(id); }}
        onLogout={handleLogout}
        onUpdateUser={(u) => setUser(u)}
      />
    );
  }

  if (!dash) {
    return (
      <div className="min-h-screen bg-[#F2F4F7] flex items-center justify-center text-xs text-slate-500">
        正在载入执教档案...
      </div>
    );
  }

  const gameMode: 'pro' | 'beginner' = dash.meta.game_mode === 'beginner' ? 'beginner' : 'pro';
  const isBeginner = gameMode === 'beginner';

  const navItems: { id: NavTab; label: string; short: string; icon: any; badge?: number }[] = isBeginner
    ? [
        { id: 'dashboard', label: '主帅主页', short: '主页', icon: LayoutDashboard, badge: dash.unread_inbox || undefined },
        { id: 'squad', label: '战术与阵容', short: '战术', icon: Users },
        { id: 'transfers', label: '转会市场', short: '转会', icon: ShoppingBag, badge: dash.pending_offers || undefined },
        { id: 'competitions', label: '赛事赛程', short: '赛事', icon: Trophy },
        { id: 'finances', label: '俱乐部财务', short: '财务', icon: Wallet },
      ]
    : [
        { id: 'dashboard', label: '主帅主页', short: '主页', icon: LayoutDashboard, badge: dash.unread_inbox || undefined },
        { id: 'squad', label: '阵容战术', short: '阵容', icon: Users },
        { id: 'transfers', label: '转会市场', short: '转会', icon: ShoppingBag, badge: dash.pending_offers || undefined },
        { id: 'training', label: '日常训练', short: '训练', icon: Dumbbell },
        { id: 'competitions', label: '赛事赛程', short: '赛事', icon: Trophy },
        { id: 'finances', label: '俱乐部财务', short: '财务', icon: Wallet },
      ];

  const selectTab = (id: NavTab, subTab?: 'league' | 'calendar') => {
    setActiveMatchId(null);
    if (id === 'competitions' && subTab) setCompSubTab(subTab);
    setTab(id);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    if (id === 'dashboard' && dash.unread_inbox > 0) {
      api.markInboxRead(saveId).then(() => loadDashboard(saveId));
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F5] text-slate-900 flex overflow-x-clip">
      {/* Desktop Left Bright Editorial Sidebar */}
      <aside className="w-60 bg-white text-slate-800 border-r border-slate-200/90 hidden md:flex flex-col justify-between sticky top-0 h-screen shrink-0">
        <div>
          <div className="p-4 border-b border-slate-100 flex items-center gap-3">
            {dash.club.logo_url ? (
              <div className="w-10 h-10 rounded-xl bg-slate-50 border border-slate-200/80 p-1.5 flex items-center justify-center shrink-0">
                <img src={dash.club.logo_url} alt="" className="w-full h-full object-contain" />
              </div>
            ) : (
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-black text-xs shrink-0">
                {dash.club.name.slice(0, 2)}
              </div>
            )}
            <div className="min-w-0">
              <div className="font-bold text-sm text-slate-900 truncate">{dash.club.name}</div>
              <div className="text-[11px] text-slate-500 truncate">
                {fmtSeason(Number(dash.meta.current_season))} · {LEAGUE_ZH[dash.club.league_code]}
              </div>
            </div>
          </div>

          <nav className="p-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = !activeMatchId && tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => selectTab(item.id)}
                  className={`w-full px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between transition cursor-pointer ${
                    active
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200/80 shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className={`w-4 h-4 ${active ? 'text-emerald-600' : 'text-slate-400'}`} />
                    {item.label}
                  </span>
                  {item.badge ? (
                    <span className="px-1.5 py-0.2 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-3.5 border-t border-slate-100 space-y-2.5">
          <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3 text-xs space-y-1.5 tabular-nums">
            <div className="flex items-center justify-between text-slate-500">
              <span className="flex items-center gap-1"><Calendar className="w-3 h-3" /> 日期</span>
              <span className="font-semibold text-slate-800">{dash.meta.current_date}</span>
            </div>
            <div className="flex items-center justify-between text-slate-500">
              <span>预算</span>
              <span className="font-black text-emerald-700 font-display text-sm">{fmtEur(dash.club.transfer_budget)}</span>
            </div>
            <div className="flex items-center justify-between text-slate-500 pt-1.5 border-t border-slate-200/70">
              <span>模式</span>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                  isBeginner ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-amber-100 text-amber-900 border border-amber-200'
                }`}
              >
                {isBeginner ? '新手版' : '专业版'}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={handleQuickSaveNow}
              title="立即保存当前进度（快捷键 Ctrl+S）"
              className="py-2 px-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer transition"
            >
              <Save className="w-3.5 h-3.5" /> 随时存档
            </button>
            <button
              onClick={() => setShowSaveModal(true)}
              title="新建快照存档位、读档回滚或导出备份"
              className="py-2 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-1 cursor-pointer transition"
            >
              <FolderOpen className="w-3.5 h-3.5 text-emerald-700" /> 读档管理
            </button>
          </div>
          {lastSavedAt && (
            <div className="text-[10px] text-emerald-700 font-medium px-1 flex items-center gap-1 tabular-nums">
              <Check className="w-3 h-3 shrink-0" />
              最近存档：{new Date(lastSavedAt).toTimeString().slice(0, 8)}
            </div>
          )}
          <div className="text-[10px] px-1 flex items-center justify-between gap-1 text-slate-400">
            <span className="truncate">{user.email}</span>
            <span className={`inline-flex items-center gap-0.5 shrink-0 font-medium ${
              cloudState === 'syncing' ? 'text-sky-600' : cloudState === 'synced' ? 'text-emerald-600' : cloudState === 'error' ? 'text-amber-600' : 'text-slate-400'
            }`}>
              <Cloud className="w-3 h-3" />
              {cloudState === 'syncing' ? '同步中' : cloudState === 'synced' ? '已云同步' : cloudState === 'error' ? '本地' : '云端'}
            </span>
          </div>
          <button
            onClick={() => { setActiveMatchId(null); setAiReport(null); setShowMobility(false); setSaveId(null); }}
            className="w-full py-2 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-600 flex items-center justify-center gap-1.5 cursor-pointer transition"
          >
            <LogOut className="w-3.5 h-3.5" /> 切换存档
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Sticky Light Top Header */}
        <header className="md:hidden bg-white text-slate-900 border-b border-slate-200 px-3.5 h-13 flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-2.5 min-w-0">
            {dash.club.logo_url ? (
              <div className="w-7 h-7 rounded-lg bg-slate-50 border border-slate-200 p-0.5 flex items-center justify-center shrink-0">
                <img src={dash.club.logo_url} alt="" className="w-full h-full object-contain" />
              </div>
            ) : (
              <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white text-[10px] font-black flex items-center justify-center shrink-0">
                {dash.club.name.slice(0, 1)}
              </div>
            )}
            <div className="min-w-0">
              <div className="font-bold text-xs text-slate-900 truncate leading-tight">{dash.club.name}</div>
              <div className="text-[10px] text-slate-500 tabular-nums leading-tight">
                {dash.meta.current_date} · <span className="text-emerald-700 font-semibold">{fmtEur(dash.club.transfer_budget)}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                isBeginner ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-amber-50 text-amber-900 border border-amber-200'
              }`}
            >
              {isBeginner ? '新手版' : '专业版'}
            </span>
            <button
              onClick={() => setShowSaveModal(true)}
              className="px-2.5 py-1 rounded-md bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <Save className="w-3 h-3" /> 存/读档
            </button>
          </div>
        </header>

        <main className="p-3 sm:p-5 lg:p-6 pb-24 md:pb-8 max-w-[1360px] w-full mx-auto space-y-4">
          {rolloverBanner && (
            <div className="bg-white border-l-4 border-green-700 border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs space-y-0.5">
                <div className="font-bold text-slate-900">
                  已进入 {fmtSeason(rolloverBanner.new_season)} 新赛季 · 新增 {rolloverBanner.new_youth_count} 名历史青训
                  {rolloverBanner.board_review?.grade && (
                    <span className="ml-2 px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 text-[11px]">
                      上季评级 {rolloverBanner.board_review.grade}
                    </span>
                  )}
                </div>
                <div className="text-slate-600">
                  {rolloverBanner.board_review?.summary && <>{rolloverBanner.board_review.summary} · </>}
                  新赛季预算 <strong>{fmtEur(rolloverBanner.finance_report?.new_budget)}</strong>（历史基准 {fmtEur(rolloverBanner.finance_report?.hist_base_budget)}）
                </div>
              </div>
              <button
                onClick={() => setRolloverBanner(null)}
                className="px-3 py-1 rounded-md bg-slate-900 text-white text-xs font-medium cursor-pointer"
              >
                关闭
              </button>
            </div>
          )}

          {!isBeginner && dash.is_unemployed ? (
            <JobMarketView
              saveId={saveId}
              dash={dash}
              onAcceptedJob={async () => {
                setActiveMatchId(null);
                setAiReport(null);
                await loadDashboard(saveId);
                setTab('dashboard');
              }}
              onSeasonRollover={handleSeasonRollover}
              onInspectClub={(cid) => setInspectClubId(cid)}
            />
          ) : !isBeginner && activeMatchId ? (
            <LiveMatchView
              saveId={saveId}
              matchId={activeMatchId}
              myLeague={dash.club.league_code}
              onFinishMatch={async (commitRes?: any) => {
                setActiveMatchId(null);
                const q: CeremonyPayload[] = [];
                if (commitRes?.trophy_won) q.push({ type: 'trophy', data: commitRes.trophy_won });
                if (commitRes?.sacked_event) q.push({ type: 'sacked', data: commitRes.sacked_event });
                enqueueCeremonies(q);
                await loadDashboard(saveId);
              }}
              onInspectClub={(cid) => setInspectClubId(cid)}
            />
          ) : tab === 'dashboard' ? (
            <DashboardView
              data={dash}
              gameMode={gameMode}
              aiReport={aiReport}
              trainingBrief={trainingBrief}
              advancing={advancing}
              onAdvance={handleAdvance}
              onStartMatch={(mid) => { setTrainingBrief(null); setActiveMatchId(mid); }}
              onAiPlayMatch={handleAiPlayMatch}
              onAiPlayNext={handleAiPlayNext}
              onDismissReport={() => setAiReport(null)}
              onDismissTraining={() => setTrainingBrief(null)}
              onSeasonRollover={handleSeasonRollover}
              onResign={handleResign}
              onOpenMobility={() => setShowMobility(true)}
              onInspectClub={(cid) => setInspectClubId(cid)}
              onNavigate={(t, sub) => selectTab(t as NavTab, sub as any)}
            />
          ) : tab === 'squad' ? (
            <SquadTacticsView
              key={`sq-${saveId}-${refreshTick}`}
              saveId={saveId}
              gameMode={gameMode}
              onRefreshGlobal={() => loadDashboard(saveId)}
              onInspectClub={(cid) => setInspectClubId(cid)}
            />
          ) : tab === 'transfers' ? (
            <TransferMarketView
              key={`tr-${saveId}-${refreshTick}`}
              saveId={saveId}
              gameMode={gameMode}
              onRefreshGlobal={() => loadDashboard(saveId)}
              onInspectClub={(cid) => setInspectClubId(cid)}
            />
          ) : tab === 'training' && !isBeginner ? (
            <TrainingView key={`tn-${saveId}-${refreshTick}`} saveId={saveId} />
          ) : tab === 'competitions' ? (
            <CompetitionsView
              key={`cp-${saveId}-${refreshTick}`}
              saveId={saveId}
              myClubId={dash.club.club_id}
              initialTab={compSubTab}
              onInspectClub={(cid) => setInspectClubId(cid)}
            />
          ) : (
            <FinancesView key={`fn-${saveId}-${refreshTick}`} saveId={saveId} onInspectClub={(cid) => setInspectClubId(cid)} />
          )}
        </main>
      </div>

      {/* Mobile Native-Style Bottom Tab Bar */}
      {!isBeginner && showMobility && saveId && (
        <CoachingMobilityModal
          saveId={saveId}
          onClose={() => setShowMobility(false)}
          onClubChanged={async () => {
            setActiveMatchId(null);
            setAiReport(null);
            await loadDashboard(saveId);
            setTab('dashboard');
          }}
          onRefreshDashboard={async () => {
            await loadDashboard(saveId);
          }}
          onInspectClub={(cid) => setInspectClubId(cid)}
        />
      )}

      {inspectClubId && saveId && (
        <ClubProfileModal
          saveId={saveId}
          clubId={inspectClubId}
          gameMode={gameMode}
          onClose={() => setInspectClubId(null)}
          onInspectClub={(cid) => setInspectClubId(cid)}
        />
      )}

      {showSaveModal && saveId && (
        <SaveLoadModal
          activeSaveId={saveId}
          ownerEmail={user.email}
          currentClubName={dash.club.name}
          currentSeason={Number(dash.meta.current_season)}
          currentDate={dash.meta.current_date}
          currentBudget={dash.club.transfer_budget}
          inLiveMatch={Boolean(activeMatchId)}
          onClose={() => setShowSaveModal(false)}
          onQuickSaved={(ts) => setLastSavedAt(ts)}
          onLoadedSave={async (loadedId) => {
            setActiveMatchId(null);
            setAiReport(null);
            setTrainingBrief(null);
            setShowMobility(false);
            if (loadedId !== saveId) {
              setSaveId(loadedId);
            } else {
              await loadDashboard(loadedId);
            }
            setRefreshTick((t) => t + 1);
            setSaveToast('已读档恢复至所选进度');
            setTimeout(() => setSaveToast(''), 2800);
          }}
          onSwitchToStartScreen={() => {
            setActiveMatchId(null);
            setAiReport(null);
            setShowMobility(false);
            setSaveId(null);
          }}
        />
      )}

      {saveToast && (
        <div className="fixed bottom-20 md:bottom-5 right-4 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-lg border border-slate-700 text-xs font-bold flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{saveToast}</span>
        </div>
      )}

      {ceremonies.length > 0 && (
        <CeremonyOverlay
          ceremony={ceremonies[0]}
          onClose={() => setCeremonies((prev) => prev.slice(1))}
        />
      )}
      <nav className="md:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 z-30 pb-safe">
        <div className={isBeginner ? 'grid grid-cols-5' : 'grid grid-cols-6'}>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = !activeMatchId && tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => selectTab(item.id)}
                className={`relative py-2 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                  active ? 'text-green-700 font-bold' : 'text-slate-500'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.short}</span>
                {item.badge ? (
                  <span className="absolute top-1.5 right-3 w-1.5 h-1.5 rounded-full bg-red-500" />
                ) : null}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default App;

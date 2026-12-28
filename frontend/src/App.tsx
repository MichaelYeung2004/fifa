import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard, Users, ShoppingBag, Dumbbell, Trophy, Wallet, LogOut, Calendar
} from 'lucide-react';
import { api, fmtEur, fmtSeason, LEAGUE_ZH } from './api';
import { AuthUser, getActiveAuthUser, logoutUser, subscribeAuthChanges, updateAccountProfile } from './engine/authStore';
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
  const [showMobility, setShowMobility] = useState(false);
  const [inspectClubId, setInspectClubId] = useState<number | null>(null);

  useEffect(() => {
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
      setDash(d);
    } catch {
      localStorage.removeItem('fm_active_save');
      setSaveId(null);
      setDash(null);
    }
  };

  useEffect(() => {
    if (saveId) {
      localStorage.setItem('fm_active_save', saveId);
      loadDashboard(saveId);
    } else {
      localStorage.removeItem('fm_active_save');
    }
  }, [saveId]);

  const handleAdvance = async () => {
    if (!saveId) return;
    setAdvancing(true);
    try {
      await api.advance(saveId, 45);
      await loadDashboard(saveId);
    } finally {
      setAdvancing(false);
    }
  };

  const handleAiPlayMatch = async (matchId: number) => {
    if (!saveId) return;
    setAdvancing(true);
    try {
      const report = await api.aiPlayMatch(saveId, matchId);
      setAiReport(report);
      await loadDashboard(saveId);
    } finally {
      setAdvancing(false);
    }
  };

  const handleAiPlayNext = async () => {
    if (!saveId) return;
    setAdvancing(true);
    try {
      const res = await api.aiAdvanceAndPlayNext(saveId);
      if (res.report) setAiReport(res.report);
      await loadDashboard(saveId);
    } finally {
      setAdvancing(false);
    }
  };

  const handleSeasonRollover = async () => {
    if (!saveId) return;
    setAdvancing(true);
    try {
      const res = await api.seasonRollover(saveId);
      setRolloverBanner(res);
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
        onSelectSave={(id) => { setTab('dashboard'); setSaveId(id); }}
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
    if (id === 'dashboard' && dash.unread_inbox > 0) {
      api.markInboxRead(saveId).then(() => loadDashboard(saveId));
    }
  };

  return (
    <div className="min-h-screen bg-[#F2F4F7] text-slate-900 flex">
      {/* Desktop Left Sidebar */}
      <aside className="w-56 bg-white border-r border-slate-200 hidden md:flex flex-col justify-between sticky top-0 h-screen shrink-0">
        <div>
          <div className="p-4 border-b border-slate-100 flex items-center gap-2.5">
            {dash.club.logo_url ? (
              <img src={dash.club.logo_url} alt="" className="w-8 h-8 object-contain shrink-0" />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-green-700 text-white flex items-center justify-center font-bold text-xs">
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

          <nav className="p-2.5 space-y-0.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = !activeMatchId && tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => selectTab(item.id)}
                  className={`w-full px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-between transition cursor-pointer ${
                    active
                      ? 'bg-green-50 text-green-800 border-l-2 border-green-700'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </span>
                  {item.badge ? (
                    <span className="px-1.5 py-0.2 rounded-full bg-green-700 text-white text-[10px] font-bold">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-3.5 border-t border-slate-100 space-y-2">
          <div className="rounded-lg bg-slate-50 p-2.5 text-xs space-y-1 tabular-nums">
            <div className="flex items-center justify-between text-slate-500">
              <span className="flex items-center gap-1"><Calendar className="w-3 h-3" /> 日期</span>
              <span className="font-semibold text-slate-800">{dash.meta.current_date}</span>
            </div>
            <div className="flex items-center justify-between text-slate-500">
              <span>预算</span>
              <span className="font-bold text-green-700">{fmtEur(dash.club.transfer_budget)}</span>
            </div>
            <div className="flex items-center justify-between text-slate-500 pt-1 border-t border-slate-200/70">
              <span>模式</span>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                  isBeginner ? 'bg-green-700 text-white' : 'bg-slate-900 text-white'
                }`}
              >
                {isBeginner ? '新手版' : '专业版'}
              </span>
            </div>
          </div>
          <div className="text-[11px] text-slate-400 truncate px-1">{user.email}</div>
          <button
            onClick={() => { setActiveMatchId(null); setAiReport(null); setSaveId(null); }}
            className="w-full py-2 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-600 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> 切换存档
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Sticky Top Header */}
        <header className="md:hidden bg-white border-b border-slate-200 px-3.5 h-12 flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-2 min-w-0">
            {dash.club.logo_url ? (
              <img src={dash.club.logo_url} alt="" className="w-6 h-6 object-contain shrink-0" />
            ) : (
              <div className="w-6 h-6 rounded bg-green-700 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                {dash.club.name.slice(0, 1)}
              </div>
            )}
            <div className="min-w-0">
              <div className="font-bold text-xs text-slate-900 truncate leading-tight">{dash.club.name}</div>
              <div className="text-[10px] text-slate-500 tabular-nums leading-tight">
                {dash.meta.current_date} · {fmtEur(dash.club.transfer_budget)}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`px-2 py-1 rounded-md text-[10px] font-bold ${
                isBeginner ? 'bg-green-700 text-white' : 'bg-slate-900 text-white'
              }`}
            >
              {isBeginner ? '新手版' : '专业版'}
            </span>
            <button
              onClick={() => { setActiveMatchId(null); setAiReport(null); setShowMobility(false); setSaveId(null); }}
              className="px-2.5 py-1 rounded-md border border-slate-200 text-[11px] font-medium text-slate-600"
            >
              存档
            </button>
          </div>
        </header>

        <main className="p-3.5 sm:p-5 lg:p-6 pb-20 md:pb-8 max-w-[1360px] w-full mx-auto space-y-4">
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
                  {rolloverBanner.notable_wonderkids?.length > 0 && (
                    <> · 新星：{rolloverBanner.notable_wonderkids.slice(0, 4).map((w: any) => `${w.name}(${w.club})`).join('、')}</>
                  )}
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
              onFinishMatch={async () => {
                setActiveMatchId(null);
                await loadDashboard(saveId);
              }}
              onInspectClub={(cid) => setInspectClubId(cid)}
            />
          ) : tab === 'dashboard' ? (
            <DashboardView
              data={dash}
              gameMode={gameMode}
              aiReport={aiReport}
              advancing={advancing}
              onAdvance={handleAdvance}
              onStartMatch={(mid) => setActiveMatchId(mid)}
              onAiPlayMatch={handleAiPlayMatch}
              onAiPlayNext={handleAiPlayNext}
              onDismissReport={() => setAiReport(null)}
              onSeasonRollover={handleSeasonRollover}
              onResign={handleResign}
              onOpenMobility={() => setShowMobility(true)}
              onInspectClub={(cid) => setInspectClubId(cid)}
              onNavigate={(t, sub) => selectTab(t as NavTab, sub as any)}
            />
          ) : tab === 'squad' ? (
            <SquadTacticsView
              saveId={saveId}
              gameMode={gameMode}
              onRefreshGlobal={() => loadDashboard(saveId)}
              onInspectClub={(cid) => setInspectClubId(cid)}
            />
          ) : tab === 'transfers' ? (
            <TransferMarketView
              saveId={saveId}
              onRefreshGlobal={() => loadDashboard(saveId)}
              onInspectClub={(cid) => setInspectClubId(cid)}
            />
          ) : tab === 'training' && !isBeginner ? (
            <TrainingView saveId={saveId} />
          ) : tab === 'competitions' ? (
            <CompetitionsView
              saveId={saveId}
              myClubId={dash.club.club_id}
              initialTab={compSubTab}
              onInspectClub={(cid) => setInspectClubId(cid)}
            />
          ) : (
            <FinancesView saveId={saveId} onInspectClub={(cid) => setInspectClubId(cid)} />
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
          onClose={() => setInspectClubId(null)}
          onInspectClub={(cid) => setInspectClubId(cid)}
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

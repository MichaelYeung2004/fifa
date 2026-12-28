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

type NavTab = 'dashboard' | 'squad' | 'transfers' | 'training' | 'competitions' | 'finances';

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [showRecovery, setShowRecovery] = useState(false);
  const [recoveryPwd, setRecoveryPwd] = useState('');
  const [recoveryMsg, setRecoveryMsg] = useState('');
  const [saveId, setSaveId] = useState<string | null>(() => localStorage.getItem('fm_active_save'));
  const [tab, setTab] = useState<NavTab>('dashboard');
  const [dash, setDash] = useState<any>(null);
  const [advancing, setAdvancing] = useState(false);
  const [activeMatchId, setActiveMatchId] = useState<number | null>(null);
  const [rolloverBanner, setRolloverBanner] = useState<any>(null);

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

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center text-sm text-slate-500">
        正在验证登录状态...
      </div>
    );
  }

  if (showRecovery) {
    return (
      <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-lg max-w-md w-full p-6 space-y-4">
          <h2 className="text-lg font-bold text-slate-900">设置新密码</h2>
          <p className="text-xs text-slate-500">邮箱验证通过！请输入你的新登录密码（至少 6 位）。</p>
          <form onSubmit={handleRecoverySubmit} className="space-y-3">
            <input
              type="password"
              required
              minLength={6}
              value={recoveryPwd}
              onChange={(e) => setRecoveryPwd(e.target.value)}
              placeholder="输入新密码"
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
            />
            {recoveryMsg && <div className="text-xs text-rose-600">{recoveryMsg}</div>}
            <button type="submit" className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer">
              确认修改密码并进入游戏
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
      <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center text-sm text-slate-500">
        正在载入执教档案...
      </div>
    );
  }

  const navItems: { id: NavTab; label: string; icon: any; badge?: number }[] = [
    { id: 'dashboard', label: '主帅主页', icon: LayoutDashboard, badge: dash.unread_inbox || undefined },
    { id: 'squad', label: '阵容与战术', icon: Users },
    { id: 'transfers', label: '转会市场', icon: ShoppingBag, badge: dash.pending_offers || undefined },
    { id: 'training', label: '日常训练', icon: Dumbbell },
    { id: 'competitions', label: '赛事与赛程', icon: Trophy },
    { id: 'finances', label: '动态财政', icon: Wallet },
  ];

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-slate-900 flex">
      {/* Crisp Light Left Sidebar */}
      <aside className="w-60 bg-white border-r border-slate-200 hidden md:flex flex-col justify-between sticky top-0 h-screen shrink-0">
        <div>
          <div className="p-4 border-b border-slate-100 flex items-center gap-2.5">
            {dash.club.logo_url ? (
              <img src={dash.club.logo_url} alt="" className="w-9 h-9 object-contain" />
            ) : (
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold text-sm">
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
                  onClick={() => {
                    setActiveMatchId(null);
                    setTab(item.id);
                    if (item.id === 'dashboard' && dash.unread_inbox > 0) {
                      api.markInboxRead(saveId).then(() => loadDashboard(saveId));
                    }
                  }}
                  className={`w-full px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between transition cursor-pointer ${
                    active
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </span>
                  {item.badge ? (
                    <span className="px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Club Quick Info & Exit */}
        <div className="p-4 border-t border-slate-100 space-y-3">
          <div className="rounded-xl bg-slate-50 border border-slate-100 p-3 text-xs space-y-1 tabular-nums">
            <div className="flex items-center justify-between text-slate-500">
              <span className="flex items-center gap-1"><Calendar className="w-3 h-3" /> 日期</span>
              <span className="font-semibold text-slate-800">{dash.meta.current_date}</span>
            </div>
            <div className="flex items-center justify-between text-slate-500">
              <span>转会预算</span>
              <span className="font-bold text-emerald-700">{fmtEur(dash.club.transfer_budget)}</span>
            </div>
          </div>
          <div className="text-[11px] text-slate-400 truncate px-1">{user.email}</div>
          <button
            onClick={() => { setActiveMatchId(null); setSaveId(null); }}
            className="w-full py-2 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-600 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> 返回开局 / 切换存档
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Top Nav */}
        <div className="md:hidden bg-white border-b border-slate-200 px-3 py-2 flex items-center gap-1.5 overflow-x-auto sticky top-0 z-20">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => { setActiveMatchId(null); setTab(item.id); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                tab === item.id && !activeMatchId ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <main className="p-5 lg:p-6 max-w-[1440px] w-full mx-auto space-y-5">
          {/* Season Rollover Celebration Banner */}
          {rolloverBanner && (
            <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="text-xs space-y-1">
                <div className="font-bold text-sm text-indigo-950">
                  🎉 已进入 {fmtSeason(rolloverBanner.new_season)} 新赛季！新增 {rolloverBanner.new_youth_count} 名全球历史青训新星！
                </div>
                <div className="text-indigo-800">
                  新赛季转会预算：<strong>{fmtEur(rolloverBanner.finance_report?.new_budget)}</strong>（历史同年基准 {fmtEur(rolloverBanner.finance_report?.hist_base_budget)}）
                  {rolloverBanner.notable_wonderkids?.length > 0 && (
                    <> · 本届瞩目青训：{rolloverBanner.notable_wonderkids.slice(0, 4).map((w: any) => `${w.name}(${w.club})`).join('、')}</>
                  )}
                </div>
              </div>
              <button
                onClick={() => setRolloverBanner(null)}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                知道了
              </button>
            </div>
          )}

          {activeMatchId ? (
            <LiveMatchView
              saveId={saveId}
              matchId={activeMatchId}
              onFinishMatch={async () => {
                setActiveMatchId(null);
                await loadDashboard(saveId);
              }}
            />
          ) : tab === 'dashboard' ? (
            <DashboardView
              data={dash}
              advancing={advancing}
              onAdvance={handleAdvance}
              onStartMatch={(mid) => setActiveMatchId(mid)}
              onSeasonRollover={handleSeasonRollover}
              onNavigate={(t) => setTab(t as NavTab)}
            />
          ) : tab === 'squad' ? (
            <SquadTacticsView saveId={saveId} onRefreshGlobal={() => loadDashboard(saveId)} />
          ) : tab === 'transfers' ? (
            <TransferMarketView saveId={saveId} onRefreshGlobal={() => loadDashboard(saveId)} />
          ) : tab === 'training' ? (
            <TrainingView saveId={saveId} />
          ) : tab === 'competitions' ? (
            <CompetitionsView saveId={saveId} myClubId={dash.club.club_id} />
          ) : (
            <FinancesView saveId={saveId} />
          )}
        </main>
      </div>
    </div>
  );
}

export default App;

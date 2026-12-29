import React, { useEffect, useRef, useState } from 'react';
import { Trash2, Play, Shield, ChevronRight, LogOut, Download, Upload, Settings, X, Check, Cloud, RefreshCw } from 'lucide-react';
import { api, fmtEur, fmtSeason, LEAGUE_ZH, ovrBadgeClass, shortPlayerName } from '../api';
import { AuthUser, updateAccountProfile } from '../engine/authStore';
import { CloudSyncState, subscribeCloudSyncStatus } from '../engine/cloudSaveSync';

interface Props {
  user: AuthUser;
  loadError?: string;
  onClearLoadError?: () => void;
  onSelectSave: (saveId: string) => void;
  onLogout: () => void;
  onUpdateUser: (u: AuthUser) => void;
}

const LEAGUE_GROUPS = [
  {
    tierLabel: '一级联赛',
    leagues: [
      { code: 'GB1', label: '英超' },
      { code: 'ES1', label: '西甲' },
      { code: 'IT1', label: '意甲' },
      { code: 'L1', label: '德甲' },
      { code: 'FR1', label: '法甲' },
    ],
  },
  {
    tierLabel: '二级联赛',
    leagues: [
      { code: 'GB2', label: '英冠' },
      { code: 'ES2', label: '西乙' },
      { code: 'IT2', label: '意乙' },
      { code: 'L2', label: '德乙' },
      { code: 'FR2', label: '法乙' },
    ],
  },
];

export const StartScreen: React.FC<Props> = ({ user, loadError, onClearLoadError, onSelectSave, onLogout, onUpdateUser }) => {
  const [saves, setSaves] = useState<any[]>([]);
  const [meta, setMeta] = useState<any>(null);
  const [season, setSeason] = useState<number>(2010);
  const [league, setLeague] = useState<string>('GB1');
  const [clubs, setClubs] = useState<any[]>([]);
  const [selectedClub, setSelectedClub] = useState<any>(null);
  const [gameMode, setGameMode] = useState<'pro' | 'beginner'>('beginner');
  const [managerName, setManagerName] = useState<string>(user.nickname || '主教练');
  const [loadingClubs, setLoadingClubs] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [accNickname, setAccNickname] = useState(user.nickname);
  const [newPwd, setNewPwd] = useState('');
  const [accMsg, setAccMsg] = useState('');
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<CloudSyncState>('idle');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refreshSaves = (forceCloud = false) => {
    setSyncingCloud(true);
    const p = forceCloud ? api.syncCloudSaves(user.email) : api.getSaves(user.email);
    p.then((r) => setSaves(r.saves || []))
      .catch(() => {})
      .finally(() => setSyncingCloud(false));
  };

  useEffect(() => {
    const unsub = subscribeCloudSyncStatus((info) => setCloudStatus(info.state));
    api.getSeasons().then(setMeta).catch((e) => setError(e.message));
    refreshSaves(false);
    return unsub;
  }, [user.email]);

  useEffect(() => {
    setLoadingClubs(true);
    setSelectedClub(null);
    api
      .getClubs(season, league)
      .then((r) => {
        setClubs(r.clubs || []);
        if (r.clubs?.length) setSelectedClub(r.clubs[0]);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoadingClubs(false));
  }, [season, league]);

  const handleStart = async () => {
    if (!selectedClub) return;
    setCreating(true);
    setError('');
    try {
      const res = await api.createSave(season, selectedClub.club_id, managerName.trim() || user.nickname || '主教练', user.email, gameMode);
      onSelectSave(res.save_id);
    } catch (e: any) {
      setError(e.message);
      setCreating(false);
    }
  };

  const handleDeleteSave = async (e: React.MouseEvent, saveId: string, label?: string) => {
    e.stopPropagation();
    if (!window.confirm(`确定要永久删除存档「${label || saveId}」吗？删除后无法恢复。`)) return;
    await api.deleteSave(saveId);
    setSaves((prev) => prev.filter((s) => s.save_id !== saveId));
  };

  const handleExportSave = async (e: React.MouseEvent, saveId: string, clubName: string, yr: number) => {
    e.stopPropagation();
    const json = await api.exportSaveJson(saveId);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fm_${clubName}_${yr}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setError('');
    if (onClearLoadError) onClearLoadError();
    try {
      const txt = await f.text();
      await api.importSaveJson(txt, user.email);
      refreshSaves();
    } catch (err: any) {
      setError(err.message || '导入失败：存档文件无效');
    } finally {
      e.target.value = '';
    }
  };

  const handleUpdateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setAccMsg('');
    try {
      const updated = await updateAccountProfile(accNickname, newPwd || undefined);
      onUpdateUser(updated);
      setManagerName(updated.nickname);
      setNewPwd('');
      setAccMsg('已保存');
    } catch (err: any) {
      setAccMsg(`错误：${err.message}`);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F5] text-slate-900 pb-24 lg:pb-12">
      {/* Crisp Bright Matchday Header */}
      <header className="bg-white border-b border-slate-200 border-t-[3px] border-t-emerald-600 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-15 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white font-black text-base font-display flex items-center justify-center shrink-0 shadow-xs">
              FC
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-black tracking-tight text-slate-900 truncate flex items-center gap-2">
                <span>绿茵纪元</span>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-display tracking-wider">
                  2010–2026
                </span>
              </h1>
              <p className="text-[11px] text-slate-500 hidden sm:block">
                {meta ? `收录 ${meta.total_players.toLocaleString()} 名真实历史球员 · 五大联赛一二级全部球队任意年代开档` : '正在加载真实历史数据库...'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2">
            <span className="hidden md:inline-block text-xs text-slate-600 bg-slate-100 px-2.5 py-1 rounded-md">
              {user.nickname} · {user.email}
            </span>
            <button
              onClick={() => { setShowAccountModal(true); setAccMsg(''); }}
              className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer transition"
              title="账号设置"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              onClick={onLogout}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1 cursor-pointer transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">退出</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-4 sm:space-y-5">
        {(error || loadError) && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-3.5 py-2.5 rounded-lg text-xs flex items-start justify-between gap-2">
            <span>{error || loadError}</span>
            <button
              type="button"
              onClick={() => { setError(''); if (onClearLoadError) onClearLoadError(); }}
              className="text-red-500 hover:text-red-700 shrink-0 cursor-pointer"
              title="关闭提示"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Saved Careers */}
        <section className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wide">我的存档 ({saves.length})</h2>
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                cloudStatus === 'syncing' || syncingCloud
                  ? 'bg-sky-50 text-sky-700 border border-sky-200'
                  : cloudStatus === 'error'
                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              }`}>
                <Cloud className="w-3 h-3" />
                {cloudStatus === 'syncing' || syncingCloud ? '正在同步云端...' : cloudStatus === 'error' ? '本地模式' : '多端云同步已开启'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => refreshSaves(true)}
                disabled={syncingCloud}
                className="px-2.5 py-1 rounded-md border border-emerald-200 bg-emerald-50/60 hover:bg-emerald-50 text-[11px] font-semibold text-emerald-800 flex items-center gap-1 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3 h-3 ${syncingCloud ? 'animate-spin' : ''}`} /> 同步云端
              </button>
              <input ref={fileInputRef} type="file" accept=".json" onChange={handleImportFile} className="hidden" />
              <button
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1 rounded-md border border-slate-200 hover:bg-slate-50 text-[11px] font-medium text-slate-600 flex items-center gap-1 cursor-pointer"
              >
                <Upload className="w-3 h-3" /> 导入存档
              </button>
            </div>
          </div>
          {saves.length === 0 ? (
            <div className="text-xs text-slate-400 py-1">暂无存档，在下方选择赛季与球队开始执教。</div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {saves.map((s) => (
                <div
                  key={s.save_id}
                  onClick={() => onSelectSave(s.save_id)}
                  className="cursor-pointer rounded-lg border border-slate-200 hover:border-green-600 p-3 transition flex items-center justify-between"
                >
                  <div className="min-w-0 flex-1 pr-1">
                    <div className="font-semibold text-sm text-slate-900 flex items-center gap-1.5 flex-wrap">
                      <span className="truncate max-w-[140px]">{s.save_slot_name || s.club_name}</span>
                      {s.is_manual_slot && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                          快照
                        </span>
                      )}
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                        {LEAGUE_ZH[s.league_code] || s.league_code}
                      </span>
                      <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                        s.game_mode === 'beginner' ? 'bg-green-50 text-green-800 border border-green-200' : 'bg-slate-900 text-white'
                      }`}>
                        {s.game_mode === 'beginner' ? '新手版' : '专业版'}
                      </span>
                      {s.cloud_synced && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 shrink-0 inline-flex items-center gap-0.5">
                          <Cloud className="w-2.5 h-2.5" /> {s.cloud_only ? '云端' : '已同步'}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-2 tabular-nums flex-wrap">
                      {s.save_slot_name && <span className="text-slate-700 font-medium">{s.club_name}</span>}
                      <span>{fmtSeason(s.season)}</span>
                      <span>{s.current_date}</span>
                      {s.transfer_budget > 0 && <span className="text-green-700 font-semibold">{fmtEur(s.transfer_budget)}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      onClick={(e) => handleExportSave(e, s.save_id, s.club_name, s.season)}
                      className="p-1.5 text-slate-400 hover:text-green-700"
                      title="导出"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={(e) => handleDeleteSave(e, s.save_id, s.save_slot_name || s.club_name)}
                      className="p-1.5 text-slate-400 hover:text-red-600"
                      title="删除"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    <ChevronRight className="w-4 h-4 text-slate-300" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* New Career Creator */}
        <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-900">新建执教生涯</h2>
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500">主教练</span>
              <input
                value={managerName}
                onChange={(e) => setManagerName(e.target.value)}
                className="px-2.5 py-1 text-xs rounded-md border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-green-700 w-32"
              />
            </div>
          </div>

          {/* Game Mode Selector: Beginner FIRST, Pro SECOND (Bright Clean Cards) */}
          <div className="px-4 py-3.5 border-b border-slate-100 bg-white">
            <div className="text-[11px] font-bold text-slate-500 mb-2">选择玩法模式（两种模式存档相互独立）</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setGameMode('beginner')}
                className={`text-left p-3.5 rounded-xl border-2 transition cursor-pointer ${
                  gameMode === 'beginner'
                    ? 'border-emerald-600 bg-emerald-50/70 text-slate-900 shadow-2xs'
                    : 'border-slate-200 bg-white text-slate-800 hover:border-emerald-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-black text-slate-900">新手版</span>
                  <span className={`text-[10px] px-2 py-0.5 rounded font-bold ${gameMode === 'beginner' ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-800 border border-emerald-200'}`}>
                    推荐 · 纯粹建队
                  </span>
                </div>
                <p className="text-[11px] mt-1.5 leading-relaxed text-slate-600">
                  专注买人、卖人与布置战术；首发排阵、训练与比赛全由 AI 托管，无下课与跳槽压力，上手即玩。
                </p>
              </button>

              <button
                type="button"
                onClick={() => setGameMode('pro')}
                className={`text-left p-3.5 rounded-xl border-2 transition cursor-pointer ${
                  gameMode === 'pro'
                    ? 'border-amber-500 bg-amber-50/60 text-slate-900 shadow-2xs'
                    : 'border-slate-200 bg-white text-slate-800 hover:border-amber-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-black text-slate-900">专业版</span>
                  <span className={`text-[10px] px-2 py-0.5 rounded font-bold ${gameMode === 'pro' ? 'bg-amber-500 text-white' : 'bg-amber-50 text-amber-800 border border-amber-200'}`}>
                    硬核 · 真实生涯
                  </span>
                </div>
                <p className="text-[11px] mt-1.5 leading-relaxed text-slate-600">
                  买人卖人、拖拽首发、定制训练、2D 临场指挥，并开启董事会考核、解雇下课、豪门挖角与跳槽换东家。
                </p>
              </button>
            </div>
          </div>

          {/* Season Timeline (horizontal scroll on mobile) */}
          <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-100">
            <div className="text-[11px] font-semibold text-slate-500 mb-2">选择开局赛季</div>
            <div className="flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible">
              {Array.from({ length: 16 }, (_, i) => 2010 + i).map((yr) => (
                <button
                  key={yr}
                  onClick={() => setSeason(yr)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold tabular-nums shrink-0 transition cursor-pointer ${
                    season === yr
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-400'
                  }`}
                >
                  {fmtSeason(yr)}
                </button>
              ))}
            </div>
          </div>

          {/* League Selector (Tier 1 + Tier 2 across all 5 countries) */}
          <div className="px-4 py-2.5 border-b border-slate-100 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-500">选择联赛（支持当年一级与二级全部球队）</span>
              <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">{LEAGUE_ZH[league] || league} · {clubs.length} 队</span>
            </div>
            <div className="space-y-1.5">
              {LEAGUE_GROUPS.map((grp) => (
                <div key={grp.tierLabel} className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  <span className="text-[10px] font-bold text-slate-400 w-12 shrink-0">{grp.tierLabel}</span>
                  {grp.leagues.map((lg) => (
                    <button
                      key={lg.code}
                      type="button"
                      onClick={() => setLeague(lg.code)}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold shrink-0 transition cursor-pointer ${
                        league === lg.code
                          ? 'bg-green-700 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {lg.label}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>

          {/* Club Grid + Desktop Detail Panel */}
          <div className="grid grid-cols-1 lg:grid-cols-12">
            <div className="lg:col-span-8 p-3.5 sm:p-4 lg:max-h-[480px] lg:overflow-y-auto lg:border-r border-slate-100">
              {loadingClubs ? (
                <div className="py-12 text-center text-xs text-slate-400">正在加载 {fmtSeason(season)} 赛季俱乐部...</div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {clubs.map((c) => {
                    const active = selectedClub?.club_id === c.club_id;
                    return (
                      <div
                        key={c.club_id}
                        onClick={() => setSelectedClub(c)}
                        className={`cursor-pointer rounded-lg p-3 border transition ${
                          active
                            ? 'border-green-700 bg-green-50/40 ring-1 ring-green-700/30'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {c.logo_url ? (
                              <img src={c.logo_url} alt="" className="w-7 h-7 object-contain shrink-0" />
                            ) : (
                              <div className="w-7 h-7 rounded bg-slate-100 flex items-center justify-center shrink-0">
                                <Shield className="w-3.5 h-3.5 text-slate-400" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-bold text-sm text-slate-900 truncate flex items-center gap-1.5">
                                <span className="truncate">{c.name}</span>
                                {c.is_reserve_team && (
                                  <span className="text-[9px] font-semibold px-1 py-0.5 rounded bg-slate-100 text-slate-500 shrink-0">B队</span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                预算 <span className="text-green-700 font-semibold tabular-nums">{fmtEur(c.transfer_budget)}</span> · 声望 {c.reputation}
                              </div>
                            </div>
                          </div>
                          <span className={`text-xs font-bold px-1.5 py-0.5 rounded border tabular-nums shrink-0 ${ovrBadgeClass(Math.round(c.xi_ovr))}`}>
                            {c.xi_ovr}
                          </span>
                        </div>
                        <div className="mt-2 pt-1.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                          <span className="truncate">{c.stars?.map((s: any) => shortPlayerName(s.name)).join('、')}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Desktop Right Detail */}
            <div className="hidden lg:flex lg:col-span-4 p-4 bg-slate-50/50 flex-col justify-between">
              {selectedClub ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    {selectedClub.logo_url ? (
                      <img src={selectedClub.logo_url} alt="" className="w-11 h-11 object-contain" />
                    ) : (
                      <div className="w-11 h-11 rounded-lg bg-white border border-slate-200 flex items-center justify-center">
                        <Shield className="w-5 h-5 text-slate-400" />
                      </div>
                    )}
                    <div>
                      <div className="text-[11px] font-semibold text-slate-500">
                        {fmtSeason(season)} · {LEAGUE_ZH[league]}
                      </div>
                      <h3 className="text-lg font-bold text-slate-900">{selectedClub.name}</h3>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="bg-white rounded-lg p-3 border border-slate-200">
                      <div className="text-[11px] text-slate-500">当年转会预算</div>
                      <div className="text-base font-bold text-green-700 tabular-nums mt-0.5">
                        {fmtEur(selectedClub.transfer_budget)}
                      </div>
                    </div>
                    <div className="bg-white rounded-lg p-3 border border-slate-200">
                      <div className="text-[11px] text-slate-500">首发均分 / 声望</div>
                      <div className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
                        {selectedClub.xi_ovr} / {selectedClub.reputation}
                      </div>
                    </div>
                  </div>

                  <div className="bg-white rounded-lg p-3 border border-slate-200">
                    <div className="text-xs font-semibold text-slate-700 mb-2">核心球员</div>
                    <div className="space-y-1.5">
                      {selectedClub.stars?.map((st: any, idx: number) => (
                        <div key={idx} className="flex items-center justify-between text-xs py-1 border-b border-slate-50 last:border-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{st.pos}</span>
                            <span className="font-medium text-slate-800">{st.name}</span>
                          </div>
                          <span className={`font-bold px-1.5 py-0.5 rounded border tabular-nums ${ovrBadgeClass(st.base_ovr)}`}>
                            {st.base_ovr}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-slate-400 py-10 text-center">请选择俱乐部</div>
              )}

              <button
                onClick={handleStart}
                disabled={!selectedClub || creating}
                className="mt-4 w-full py-2.5 px-4 rounded-lg bg-green-700 hover:bg-green-800 disabled:bg-slate-300 text-white font-semibold text-sm transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{creating ? '正在生成历史数据库...' : `以${gameMode === 'beginner' ? '新手版' : '专业版'}执教 ${selectedClub?.name || ''}`}</span>
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Mobile Sticky Bottom Launch Bar */}
      {selectedClub && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 px-4 py-3 pb-safe z-30 flex items-center justify-between gap-3 shadow-lg">
          <div className="min-w-0">
            <div className="font-bold text-sm text-slate-900 truncate">{selectedClub.name}</div>
            <div className="text-[11px] text-slate-500 tabular-nums">
              {gameMode === 'beginner' ? '新手版' : '专业版'} · {fmtSeason(season)} · 预算 {fmtEur(selectedClub.transfer_budget)}
            </div>
          </div>
          <button
            onClick={handleStart}
            disabled={creating}
            className="px-5 py-2.5 rounded-lg bg-green-700 hover:bg-green-800 disabled:bg-slate-300 text-white text-xs font-bold shrink-0 cursor-pointer"
          >
            {creating ? '载入中...' : '开始执教'}
          </button>
        </div>
      )}

      {/* Account Settings Modal */}
      {showAccountModal && (
        <div className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-lg max-w-sm w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">账号设置</h3>
              <button onClick={() => setShowAccountModal(false)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-slate-500 bg-slate-50 px-3 py-2 rounded-lg">{user.email}</div>
            <form onSubmit={handleUpdateAccount} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">主教练名称</label>
                <input
                  value={accNickname}
                  onChange={(e) => setAccNickname(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">新密码（可选）</label>
                <input
                  type="password"
                  value={newPwd}
                  onChange={(e) => setNewPwd(e.target.value)}
                  placeholder="留空则不修改"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200"
                />
              </div>
              {accMsg && (
                <div className={`p-2 rounded-lg flex items-center gap-1.5 ${accMsg.startsWith('错误') ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>
                  <Check className="w-3.5 h-3.5" /> {accMsg}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setShowAccountModal(false)} className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 cursor-pointer">
                  关闭
                </button>
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-green-700 text-white font-semibold cursor-pointer">
                  保存
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

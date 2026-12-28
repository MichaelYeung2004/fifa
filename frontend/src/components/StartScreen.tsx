import React, { useEffect, useState } from 'react';
import { Calendar, Trophy, Users, Wallet, Trash2, Play, Sparkles, Shield, ChevronRight } from 'lucide-react';
import { api, fmtEur, fmtSeason, LEAGUE_ZH, ovrBadgeClass } from '../api';

interface Props {
  onSelectSave: (saveId: string) => void;
}

const BIG5 = [
  { code: 'GB1', label: '英超联赛', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿' },
  { code: 'ES1', label: '西甲联赛', flag: '🇪🇸' },
  { code: 'IT1', label: '意甲联赛', flag: '🇮🇹' },
  { code: 'L1', label: '德甲联赛', flag: '🇩🇪' },
  { code: 'FR1', label: '法甲联赛', flag: '🇫🇷' },
];

export const StartScreen: React.FC<Props> = ({ onSelectSave }) => {
  const [saves, setSaves] = useState<any[]>([]);
  const [meta, setMeta] = useState<any>(null);
  const [season, setSeason] = useState<number>(2010);
  const [league, setLeague] = useState<string>('GB1');
  const [clubs, setClubs] = useState<any[]>([]);
  const [selectedClub, setSelectedClub] = useState<any>(null);
  const [managerName, setManagerName] = useState<string>('主教练');
  const [loadingClubs, setLoadingClubs] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.getSeasons().then(setMeta).catch((e) => setError(e.message));
    api.getSaves().then((r) => setSaves(r.saves || [])).catch(() => {});
  }, []);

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
      const res = await api.createSave(season, selectedClub.club_id, managerName.trim() || '主教练');
      onSelectSave(res.save_id);
    } catch (e: any) {
      setError(e.message);
      setCreating(false);
    }
  };

  const handleDeleteSave = async (e: React.MouseEvent, saveId: string) => {
    e.stopPropagation();
    await api.deleteSave(saveId);
    setSaves((prev) => prev.filter((s) => s.save_id !== saveId));
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-slate-900">
      {/* Crisp Light Top Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">PitchChronicle 足球经理</h1>
              <p className="text-xs text-slate-500">
                2010–2026 真实历史数据库 · {meta ? `${meta.total_players.toLocaleString()} 名真实球员` : '加载数据库中...'} · 动态财政与青训涌现
              </p>
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 bg-slate-50 px-3 py-1.5 rounded-full border border-slate-200">
            <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
            <span>真实历史青训时间线 + 玩家决策动态数值成长</span>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-6 space-y-6">
        {error && (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-sm">
            {error}
          </div>
        )}

        {/* Saved Careers Row */}
        {saves.length > 0 && (
          <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
                <Play className="w-4 h-4 text-emerald-600" />
                继续已保存的执教生涯
              </h2>
              <span className="text-xs text-slate-400">{saves.length} 个本地存档</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {saves.map((s) => (
                <div
                  key={s.save_id}
                  onClick={() => onSelectSave(s.save_id)}
                  className="group cursor-pointer rounded-xl border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/30 p-3.5 transition flex items-center justify-between"
                >
                  <div>
                    <div className="font-semibold text-slate-900 flex items-center gap-2">
                      <span>{s.club_name}</span>
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                        {LEAGUE_ZH[s.league_code] || s.league_code}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1 flex items-center gap-3 tabular-nums">
                      <span>{fmtSeason(s.season)} 赛季</span>
                      <span>{s.current_date}</span>
                      <span className="text-emerald-700 font-medium">{fmtEur(s.transfer_budget)}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={(e) => handleDeleteSave(e, s.save_id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                      title="删除存档"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 transition" />
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* New Career Creator */}
        <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">开启全新历史执教生涯</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                自由选择 2010–2025 任意赛季开局。每年的球队阵容、转会预算、赛程与青训小将均严格还原当年历史！
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <label className="text-xs font-medium text-slate-600">主教练姓名</label>
              <input
                value={managerName}
                onChange={(e) => setManagerName(e.target.value)}
                placeholder="输入教练姓名"
                className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 w-40"
              />
            </div>
          </div>

          {/* Step 1: Era Timeline */}
          <div className="px-5 py-4 bg-slate-50/70 border-b border-slate-100">
            <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-emerald-600" />
              第一步：选择开局年代（2010/11 — 2025/26）
            </div>
            <div className="flex flex-wrap gap-1.5">
              {Array.from({ length: 16 }, (_, i) => 2010 + i).map((yr) => (
                <button
                  key={yr}
                  onClick={() => setSeason(yr)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold tabular-nums transition cursor-pointer ${
                    season === yr
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-white text-slate-600 border border-slate-200 hover:border-emerald-300 hover:text-emerald-700'
                  }`}
                >
                  {fmtSeason(yr)}
                </button>
              ))}
            </div>
          </div>

          {/* Step 2: League Selector */}
          <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {BIG5.map((lg) => (
                <button
                  key={lg.code}
                  onClick={() => setLeague(lg.code)}
                  className={`px-3.5 py-2 rounded-xl text-sm font-semibold transition flex items-center gap-1.5 cursor-pointer ${
                    league === lg.code
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  <span>{lg.flag}</span>
                  <span>{lg.label}</span>
                </button>
              ))}
            </div>
            <span className="text-xs text-slate-500">
              {fmtSeason(season)} 赛季共 {clubs.length} 支真实参赛球队
            </span>
          </div>

          {/* Step 3: Club Grid + Selected Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-12">
            <div className="lg:col-span-8 p-5 max-h-[470px] overflow-y-auto border-r border-slate-100">
              {loadingClubs ? (
                <div className="py-16 text-center text-sm text-slate-400">正在加载 {fmtSeason(season)} 赛季真实俱乐部数据...</div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {clubs.map((c) => {
                    const active = selectedClub?.club_id === c.club_id;
                    return (
                      <div
                        key={c.club_id}
                        onClick={() => setSelectedClub(c)}
                        className={`cursor-pointer rounded-xl p-3.5 border transition ${
                          active
                            ? 'border-emerald-500 bg-emerald-50/50 ring-2 ring-emerald-500/20'
                            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {c.logo_url ? (
                              <img src={c.logo_url} alt="" className="w-8 h-8 object-contain shrink-0" />
                            ) : (
                              <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                                <Shield className="w-4 h-4 text-slate-400" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold text-sm text-slate-900 truncate">{c.name}</div>
                              <div className="text-[11px] text-slate-500 truncate">
                                当年主帅：{c.hist_manager || '未知'} · 声望 {c.reputation}
                              </div>
                            </div>
                          </div>
                          <span className={`text-xs font-bold px-2 py-0.5 rounded-md border tabular-nums shrink-0 ${ovrBadgeClass(Math.round(c.xi_ovr))}`}>
                            {c.xi_ovr}
                          </span>
                        </div>
                        <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                          <span className="text-emerald-700 font-semibold tabular-nums flex items-center gap-1">
                            <Wallet className="w-3.5 h-3.5" />
                            预算 {fmtEur(c.transfer_budget)}
                          </span>
                          <span className="text-slate-400 truncate max-w-[160px]">
                            {c.stars?.map((s: any) => s.name.split(' ').slice(-1)[0]).join(' · ')}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right Sidebar: Selected Club Detail & Launch */}
            <div className="lg:col-span-4 p-5 bg-slate-50/50 flex flex-col justify-between">
              {selectedClub ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    {selectedClub.logo_url ? (
                      <img src={selectedClub.logo_url} alt="" className="w-12 h-12 object-contain" />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center">
                        <Shield className="w-6 h-6 text-emerald-600" />
                      </div>
                    )}
                    <div>
                      <div className="text-xs font-semibold text-emerald-700">
                        {fmtSeason(season)} · {LEAGUE_ZH[league]}
                      </div>
                      <h3 className="text-lg font-bold text-slate-900">{selectedClub.name}</h3>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="bg-white rounded-xl p-3 border border-slate-200">
                      <div className="text-[11px] text-slate-500">当年历史转会预算</div>
                      <div className="text-base font-bold text-emerald-700 tabular-nums mt-0.5">
                        {fmtEur(selectedClub.transfer_budget)}
                      </div>
                    </div>
                    <div className="bg-white rounded-xl p-3 border border-slate-200">
                      <div className="text-[11px] text-slate-500">首发均分 / 声望</div>
                      <div className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
                        {selectedClub.xi_ovr} <span className="text-xs font-normal text-slate-400">/ {selectedClub.reputation}</span>
                      </div>
                    </div>
                  </div>

                  <div className="bg-white rounded-xl p-3.5 border border-slate-200">
                    <div className="text-xs font-semibold text-slate-700 mb-2 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-emerald-600" />
                      {fmtSeason(season)} 赛季核心球星
                    </div>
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

                  <div className="text-xs text-slate-500 leading-relaxed bg-blue-50/60 border border-blue-100 rounded-xl p-3">
                    <span className="font-semibold text-blue-800">历史时间线提示：</span>
                    从 {season} 年开局，仅包含当年已进入青训或一线队的真实球员（如 2010 年开局尚未出现姆巴佩，他将在 2013/14 赛季以 15 岁摩纳哥青训身份涌现！）。
                  </div>
                </div>
              ) : (
                <div className="text-sm text-slate-400 py-10 text-center">请在左侧选择一支俱乐部</div>
              )}

              <button
                onClick={handleStart}
                disabled={!selectedClub || creating}
                className="mt-5 w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white font-semibold text-sm shadow-sm transition flex items-center justify-center gap-2 cursor-pointer"
              >
                {creating ? (
                  <span>正在初始化 {fmtSeason(season)} 全球历史数据库...</span>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    <span>接管 {selectedClub?.name} · 开启执教</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};

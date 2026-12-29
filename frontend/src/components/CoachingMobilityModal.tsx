import React, { useEffect, useState } from 'react';
import { X, Briefcase, Award, AlertTriangle, CheckCircle2, HeartHandshake } from 'lucide-react';
import { api, fmtEur, fmtSeason, LEAGUE_ZH } from '../api';

interface Props {
  saveId: string;
  onClose: () => void;
  onClubChanged: () => Promise<void>;
  onRefreshDashboard: () => Promise<void>;
  onInspectClub?: (clubId: number) => void;
}

export const CoachingMobilityModal: React.FC<Props> = ({
  saveId,
  onClose,
  onClubChanged,
  onRefreshDashboard,
  onInspectClub,
}) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [subTab, setSubTab] = useState<'offers' | 'vacancies' | 'history'>('offers');
  const [leagueFilter, setLeagueFilter] = useState<string>('ALL');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'warn'; text: string } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.getCoachingMobility(saveId);
      setData(res);
      if ((res.poaching_offers || []).length === 0 && subTab === 'offers') {
        setSubTab('vacancies');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [saveId]);

  const handleRespondOffer = async (offerId: number, action: 'accept' | 'reject') => {
    setBusyId(offerId);
    setFeedback(null);
    try {
      const res = await api.respondPoachingOffer(saveId, offerId, action);
      if (res.accepted) {
        await onClubChanged();
        onClose();
        return;
      }
      setFeedback({ type: 'ok', text: res.message });
      await onRefreshDashboard();
      await load();
    } catch (e: any) {
      setFeedback({ type: 'warn', text: e.message || '操作失败' });
    } finally {
      setBusyId(null);
    }
  };

  const handleApply = async (clubId: number) => {
    setBusyId(clubId);
    setFeedback(null);
    try {
      const res = await api.applyForClubJob(saveId, clubId);
      setFeedback({ type: res.hired ? 'ok' : 'warn', text: res.message });
      await onRefreshDashboard();
      await load();
      if (res.hired) setSubTab('offers');
    } catch (e: any) {
      setFeedback({ type: 'warn', text: e.message || '投递失败' });
    } finally {
      setBusyId(null);
    }
  };

  const offers: any[] = data?.poaching_offers || [];
  const vacancies: any[] = (data?.vacancies || []).filter((v: any) => {
    if (leagueFilter === 'ALL') return true;
    if (leagueFilter === 'TIER2') return !v.is_tier1;
    return v.league_code === leagueFilter;
  });
  const career = data?.manager_career || {};
  const totalTrophies =
    (career.trophies_league || 0) +
    (career.trophies_ucl || 0) +
    (career.trophies_uel || 0) +
    (career.trophies_uecl || 0) +
    (career.trophies_cup || 0);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-xl border border-slate-200 w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-white">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-green-700" />
              <span>主帅跳槽与全局帅位市场</span>
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              当前执教：{data?.current_club?.name || '-'} · 主帅声望 <strong>{career.reputation || 68}</strong> · 生涯冠军 {totalTrophies} 座
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="px-4 sm:px-5 border-b border-slate-200 flex items-center gap-1 sm:gap-2 overflow-x-auto shrink-0 min-h-[44px] bg-white">
          <button
            onClick={() => setSubTab('offers')}
            className={`px-3 py-2.5 text-xs font-bold border-b-2 transition whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'offers' ? 'border-emerald-700 text-emerald-800' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            收到的挖角/合同邀约 ({offers.length})
          </button>
          <button
            onClick={() => setSubTab('vacancies')}
            className={`px-3 py-2.5 text-xs font-bold border-b-2 transition whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'vacancies' ? 'border-emerald-700 text-emerald-800' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            全球帅位与主动应聘
          </button>
          <button
            onClick={() => setSubTab('history')}
            className={`px-3 py-2.5 text-xs font-bold border-b-2 transition whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'history' ? 'border-emerald-700 text-emerald-800' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            个人执教履历 ({career.history?.length || 0})
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5 bg-[#F8FAFC]">
          {feedback && (
            <div
              className={`rounded-lg px-3.5 py-2.5 text-xs border ${
                feedback.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-xs text-slate-400">正在同步全球俱乐部帅位动态...</div>
          ) : subTab === 'offers' ? (
            offers.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-6 text-center space-y-2">
                <div className="text-sm font-bold text-slate-800">暂未收到新的正式挖角邀约</div>
                <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                  带队打出亮眼战绩后，其他豪门会在赛季中或夏窗主动发来违约金挖角邀约；你也可以切换到「全球帅位与主动应聘」主动向心仪俱乐部投递简历。
                </p>
                <button
                  onClick={() => setSubTab('vacancies')}
                  className="mt-2 px-4 py-2 rounded-lg bg-green-700 text-white text-xs font-semibold cursor-pointer"
                >
                  查看全球帅位列表
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {offers.map((o: any) => (
                  <div key={o.offer_id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {o.logo_url ? (
                          <img src={o.logo_url} alt="" className="w-10 h-10 object-contain shrink-0" />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-xs font-bold text-slate-700">
                            {o.club_name.slice(0, 2)}
                          </div>
                        )}
                        <div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onInspectClub && onInspectClub(o.club_id)}
                              className="font-bold text-sm text-slate-900 hover:text-green-700 hover:underline cursor-pointer"
                            >
                              {o.club_name}
                            </button>
                            <span className="px-2 py-0.5 rounded bg-green-50 border border-green-200 text-green-800 text-[10px] font-bold">
                              {o.source === 'application' ? '面试通过 · 正式合同' : '主动挖角邀约'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                            {LEAGUE_ZH[o.league_code] || o.league_code} · 俱乐部声望 {o.reputation} · 当前第 {o.current_rank}/{o.total_teams} 名 · 有效期至 {o.expires_date}
                          </div>
                        </div>
                      </div>
                      <div className="text-right text-xs tabular-nums">
                        <div className="text-slate-400 text-[10px]">新东家转会预算</div>
                        <div className="font-bold text-green-700 text-sm">{fmtEur(o.transfer_budget)}</div>
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 rounded-lg p-2.5">{o.pitch}</p>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
                      <span>
                        目标：<strong className="text-slate-800">{o.objective_label}</strong>
                        {o.buyout_fee > 0 && <> · 支付给老东家违约金 <strong className="text-slate-800">{fmtEur(o.buyout_fee)}</strong></>}
                      </span>
                      <div className="flex items-center gap-2 w-full sm:w-auto">
                        <button
                          onClick={() => handleRespondOffer(o.offer_id, 'reject')}
                          disabled={busyId !== null}
                          className="flex-1 sm:flex-none px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <HeartHandshake className="w-3.5 h-3.5 text-slate-500" />
                          <span>拒绝留队（+信任）</span>
                        </button>
                        <button
                          onClick={() => handleRespondOffer(o.offer_id, 'accept')}
                          disabled={busyId !== null}
                          className="flex-1 sm:flex-none px-4 py-2 rounded-lg bg-green-700 hover:bg-green-800 disabled:bg-slate-300 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{busyId === o.offer_id ? '正在签约...' : '接受并跳槽上任'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : subTab === 'vacancies' ? (
            <div className="space-y-3">
              <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-[11px] text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  在任期间主动向其他俱乐部投递简历存在媒体泄密风险：若面试失败，现东家董事会信任度可能大幅下降；向同城/百年死敌投递更会引发高层震怒。
                </span>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {[
                  { id: 'ALL', label: '全部联赛' },
                  { id: 'GB1', label: '英超' },
                  { id: 'ES1', label: '西甲' },
                  { id: 'IT1', label: '意甲' },
                  { id: 'L1', label: '德甲' },
                  { id: 'FR1', label: '法甲' },
                  { id: 'TIER2', label: '次级联赛' },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setLeagueFilter(f.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                      leagueFilter === f.id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {vacancies.map((v: any) => (
                  <div key={v.club_id} className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-col justify-between gap-2.5">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {v.logo_url ? (
                            <img src={v.logo_url} alt="" className="w-8 h-8 object-contain shrink-0" />
                          ) : (
                            <div className="w-8 h-8 rounded bg-slate-100 flex items-center justify-center text-[11px] font-bold text-slate-700 shrink-0">
                              {v.club_name.slice(0, 2)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-bold text-xs text-slate-900 truncate flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onInspectClub && onInspectClub(v.club_id)}
                                className="hover:text-green-700 hover:underline truncate cursor-pointer"
                              >
                                {v.club_name}
                              </button>
                              {v.is_rival && <span className="px-1.5 py-0.2 rounded bg-rose-100 text-rose-700 text-[9px] font-bold">死敌</span>}
                            </div>
                            <div className="text-[11px] text-slate-500 tabular-nums">
                              {LEAGUE_ZH[v.league_code]} · 声望 {v.reputation} · {v.played_games > 0 ? `第${v.current_rank}/${v.total_teams}` : '未开赛'}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                            v.vacancy_status === '帅位空缺'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : v.vacancy_status === '帅位动摇'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {v.vacancy_status}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 bg-slate-50 rounded-lg p-2 text-[11px] tabular-nums">
                        <div>
                          <div className="text-slate-400">转会预算</div>
                          <div className="font-bold text-green-700">{fmtEur(v.transfer_budget)}</div>
                        </div>
                        <div>
                          <div className="text-slate-400">违约金</div>
                          <div className="font-bold text-slate-800">{v.buyout_fee > 0 ? fmtEur(v.buyout_fee) : '免签'}</div>
                        </div>
                        <div>
                          <div className="text-slate-400">录用概率</div>
                          <div className={`font-bold ${v.hire_chance_pct >= 58 ? 'text-emerald-700' : v.hire_chance_pct >= 35 ? 'text-amber-700' : 'text-rose-700'}`}>
                            {v.hire_chance_pct}%（{v.hire_chance_label}）
                          </div>
                        </div>
                      </div>

                      <div className="text-[11px] text-slate-500 leading-relaxed">
                        目标：<strong className="text-slate-700">{v.objective_label}</strong> · {v.assessment}
                      </div>
                    </div>

                    <button
                      onClick={() => handleApply(v.club_id)}
                      disabled={v.already_applied || busyId !== null}
                      className="w-full py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-semibold cursor-pointer"
                    >
                      {v.already_applied ? '本赛季已投递' : busyId === v.club_id ? '面试评估中...' : '投递执教申请'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums">
                <div className="bg-slate-50 rounded-lg p-2.5">
                  <div className="text-[11px] text-slate-400">主帅声望</div>
                  <div className="text-base font-bold text-slate-900">{career.reputation || 68}</div>
                </div>
                <div className="bg-slate-50 rounded-lg p-2.5">
                  <div className="text-[11px] text-slate-400">生涯总战绩</div>
                  <div className="font-bold text-slate-900">{career.total_wins || 0}胜 {career.total_draws || 0}平 {career.total_losses || 0}负</div>
                </div>
                <div className="bg-slate-50 rounded-lg p-2.5">
                  <div className="text-[11px] text-slate-400">联赛 / 欧冠 / 杯赛</div>
                  <div className="font-bold text-green-700">
                    {career.trophies_league || 0} / {career.trophies_ucl || 0} / {(career.trophies_cup || 0) + (career.trophies_uel || 0) + (career.trophies_uecl || 0)}
                  </div>
                </div>
                <div className="bg-slate-50 rounded-lg p-2.5">
                  <div className="text-[11px] text-slate-400">下课 / 辞职</div>
                  <div className="font-bold text-slate-700">{career.times_sacked || 0} / {career.resignations || 0}</div>
                </div>
              </div>

              <div className="divide-y divide-slate-100 text-xs">
                {(career.history || []).map((h: any, idx: number) => (
                  <div key={idx} className="py-2.5 flex flex-wrap items-center justify-between gap-2 tabular-nums">
                    <div className="flex items-center gap-2">
                      <Award className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-bold text-slate-900">{h.club_name}</span>
                      <span className="text-[11px] text-slate-400">
                        {LEAGUE_ZH[h.league_code] || h.league_code} · {fmtSeason(h.from_season)}–{fmtSeason(h.to_season)}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-slate-600">{h.wins}胜 {h.draws}平 {h.losses}负</span>
                      {h.best_rank < 99 && <span className="text-[11px] text-slate-400">最高第{h.best_rank}</span>}
                      {h.trophies > 0 && <span className="text-green-700 font-semibold">{h.trophies} 冠</span>}
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          h.status === '执教中'
                            ? 'bg-green-50 text-green-800'
                            : h.status === '跳槽离任'
                            ? 'bg-sky-50 text-sky-800'
                            : h.status === '解雇下课'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {h.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

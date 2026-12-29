import React, { useEffect, useState } from 'react';
import { Trophy, Calendar, Award } from 'lucide-react';
import { api, compLabel, fmtMatchDateTime, fmtSeason, LEAGUE_ZH } from '../api';

interface Props {
  saveId: string;
  myClubId: number;
  initialTab?: 'league' | 'calendar' | 'UCL' | 'UEL' | 'UECL' | 'cup' | 'lcup';
  onInspectClub?: (clubId: number) => void;
}

const LEAGUE_TIERS: { label: string; codes: string[] }[] = [
  { label: '顶级', codes: ['GB1', 'ES1', 'IT1', 'L1', 'FR1'] },
  { label: '次级', codes: ['GB2', 'ES2', 'IT2', 'L2', 'FR2'] },
  { label: '三级', codes: ['GB3', 'ES3', 'IT3', 'L3', 'FR3'] },
  { label: '四级', codes: ['GB4', 'ES4', 'IT4', 'L4', 'FR4'] },
];

const EURO_INFO: Record<string, { title: string; subtitle: string; dot: string }> = {
  UCL: {
    title: '欧洲冠军联赛 (UCL)',
    subtitle: '4组双循环6轮 · 每组前2晋级8强 · 冠军奖金 €115M',
    dot: 'bg-indigo-600',
  },
  UEL: {
    title: '欧罗巴联赛 (UEL)',
    subtitle: '4组双循环6轮 · 每组前2晋级8强 · 冠军直通下季欧冠',
    dot: 'bg-amber-500',
  },
  UECL: {
    title: '欧洲协会联赛 (UECL)',
    subtitle: '4组双循环6轮 · 每组前2晋级8强 · 冠军直通下季欧联',
    dot: 'bg-emerald-600',
  },
};

export const CompetitionsView: React.FC<Props> = ({ saveId, myClubId, initialTab = 'league', onInspectClub }) => {
  const [tab, setTab] = useState<'league' | 'calendar' | 'UCL' | 'UEL' | 'UECL' | 'cup' | 'lcup'>(initialTab);
  const [selectedLeague, setSelectedLeague] = useState<string>('');
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const load = async (lg?: string) => {
    const r = await api.getCompetitions(saveId, lg);
    setData(r);
    if (!selectedLeague) setSelectedLeague(r.selected_league);
  };

  useEffect(() => {
    load(selectedLeague || undefined);
  }, [saveId, selectedLeague]);

  if (!data) return <div className="py-16 text-center text-sm text-slate-400">正在加载赛事数据...</div>;

  const totalTeams = data.standings.length;
  const isTopTier = ['GB1', 'ES1', 'IT1', 'L1', 'FR1'].includes(data.selected_league);
  const zones = data.zones || {
    ucl: ['GB1', 'ES1'].includes(data.selected_league) ? 4 : 3,
    uel: 2,
    uecl: data.season >= 2021 ? 1 : 0,
    promo_direct: isTopTier ? 0 : 2,
    promo_playoff_range: isTopTier ? null : [3, 6],
    promo_playoff_label: isTopTier ? '' : '3-6名升级附加赛',
    rel_direct: 3,
    rel_playoff: 0,
    rel_playoff_label: '',
    promo_label: isTopTier ? '' : `前2名直升${LEAGUE_ZH[data.upper_league] || '上级'}`,
    rel_label: `后3名直降${LEAGUE_ZH[data.lower_league] || '下级'}`,
  };
  const nonReserveRows = data.standings.filter((r: any) => !r.is_reserve_team);
  const promoDirectIds = new Set(
    isTopTier ? [] : nonReserveRows.slice(0, zones.promo_direct || 0).map((r: any) => r.club_id)
  );
  const promoPlayoffIds = new Set(
    isTopTier || !zones.promo_playoff_range
      ? []
      : nonReserveRows
          .slice(zones.promo_playoff_range[0] - 1, zones.promo_playoff_range[1])
          .map((r: any) => r.club_id)
  );
  const uclCut = zones.ucl || 0;
  const uelCut = uclCut + (zones.uel || 0);
  const ueclCut = uelCut + (zones.uecl || 0);
  const relDirectStart = totalTeams - (zones.rel_direct || 0) + 1;
  const relPlayoffStart = relDirectStart - (zones.rel_playoff || 0);
  const latestPyrMoves = (data.pyramid_history || [])
    .filter((h: any) => (h.moves || []).some((m: any) => m.upper === data.selected_league || m.lower === data.selected_league))
    .slice(-1)[0];

  const isEuroTab = tab === 'UCL' || tab === 'UEL' || tab === 'UECL';
  const euroObj = isEuroTab ? data.euro?.[tab] : null;
  const isLeaguePhaseEuro = euroObj?.format === 'league_phase_36' && Array.isArray(euroObj.league_phase) && euroObj.league_phase.length > 0;
  const euroGroupKeys = euroObj ? Object.keys(euroObj.groups || {}).filter((k) => (euroObj.groups[k] || []).length > 0) : [];
  const isEightGroupEuro = !isLeaguePhaseEuro && euroGroupKeys.length > 4;

  return (
    <div className="space-y-4">
      {/* Top Tabs */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 max-w-full">
          {[
            { id: 'league', label: '联赛积分', dot: '' },
            { id: 'calendar', label: '本队赛程', dot: '' },
            { id: 'cup', label: data.cup_name, dot: '' },
            ...(data.lcup_name ? [{ id: 'lcup', label: data.lcup_name, dot: '' }] : []),
            { id: 'UCL', label: '欧冠', dot: 'bg-indigo-600' },
            { id: 'UEL', label: '欧联杯', dot: 'bg-amber-500' },
            ...(data.has_uecl ? [{ id: 'UECL', label: '欧协联', dot: 'bg-emerald-600' }] : []),
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition shrink-0 flex items-center gap-1.5 ${
                tab === t.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {t.dot && <span className={`w-1.5 h-1.5 rounded-full ${t.dot}`} />}
              {t.label}
            </button>
          ))}
        </div>
        <span className="hidden sm:inline text-xs font-semibold text-slate-500 tabular-nums">{fmtSeason(data.season)} 赛季</span>
      </div>

      {tab === 'league' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-2.5 space-y-1.5">
            {LEAGUE_TIERS.map((group) => (
              <div key={group.label} className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider w-8 shrink-0">{group.label}</span>
                {group.codes.map((lg) => (
                  <button
                    key={lg}
                    onClick={() => setSelectedLeague(lg)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition shrink-0 ${
                      data.selected_league === lg
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300 hover:bg-white'
                    }`}
                  >
                    {LEAGUE_ZH[lg]}
                  </button>
                ))}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Standings Table */}
            <div className="lg:col-span-8 bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-900">{LEAGUE_ZH[data.selected_league]} 积分榜</h3>
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 tabular-nums">{totalTeams} 队</span>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
                  {isTopTier ? (
                    <>
                      <span className="flex items-center gap-1 text-indigo-700"><i className="w-2 h-2 rounded-full bg-indigo-500 inline-block" /> 欧冠(前{zones.ucl})</span>
                      <span className="flex items-center gap-1 text-amber-700"><i className="w-2 h-2 rounded-full bg-amber-500 inline-block" /> 欧联</span>
                      {zones.uecl > 0 && (
                        <span className="flex items-center gap-1 text-emerald-700"><i className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> 欧协</span>
                      )}
                      {zones.rel_playoff > 0 && (
                        <span className="flex items-center gap-1 text-orange-600"><i className="w-2 h-2 rounded-full bg-orange-400 inline-block" /> {zones.rel_playoff_label}</span>
                      )}
                      <span className="flex items-center gap-1 text-rose-600"><i className="w-2 h-2 rounded-full bg-rose-500 inline-block" /> {zones.rel_label}</span>
                    </>
                  ) : (
                    <>
                      {zones.promo_direct > 0 && (
                        <span className="flex items-center gap-1 text-emerald-700"><i className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> {zones.promo_label}</span>
                      )}
                      {zones.promo_playoff_range && (
                        <span className="flex items-center gap-1 text-sky-700"><i className="w-2 h-2 rounded-full bg-sky-500 inline-block" /> {zones.promo_playoff_label}</span>
                      )}
                      {zones.rel_playoff > 0 && (
                        <span className="flex items-center gap-1 text-orange-600"><i className="w-2 h-2 rounded-full bg-orange-400 inline-block" /> {zones.rel_playoff_label}</span>
                      )}
                      {zones.rel_direct > 0 && (
                        <span className="flex items-center gap-1 text-rose-600"><i className="w-2 h-2 rounded-full bg-rose-500 inline-block" /> {zones.rel_label}</span>
                      )}
                    </>
                  )}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="py-2 px-2.5 text-center w-9">#</th>
                      <th className="py-2 px-2 text-left">球队</th>
                      <th className="py-2 px-1.5 text-center">赛</th>
                      <th className="py-2 px-1.5 text-center">胜</th>
                      <th className="py-2 px-1.5 text-center">平</th>
                      <th className="py-2 px-1.5 text-center">负</th>
                      <th className="hidden sm:table-cell py-2 px-1.5 text-center">进/失</th>
                      <th className="py-2 px-1.5 text-center">净</th>
                      <th className="hidden md:table-cell py-2 px-2 text-center">近5场</th>
                      <th className="py-2 px-3 text-right">分</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.standings.map((r: any) => {
                      const isMe = r.club_id === myClubId;
                      let rankCls = 'text-slate-500';
                      if (isTopTier) {
                        if (r.rank <= uclCut) rankCls = 'bg-indigo-100 text-indigo-800';
                        else if (r.rank <= uelCut) rankCls = 'bg-amber-100 text-amber-800';
                        else if (zones.uecl > 0 && r.rank <= ueclCut) rankCls = 'bg-emerald-100 text-emerald-800';
                        else if (r.rank >= relDirectStart) rankCls = 'bg-rose-100 text-rose-700';
                        else if (zones.rel_playoff > 0 && r.rank >= relPlayoffStart) rankCls = 'bg-orange-100 text-orange-700';
                      } else if (promoDirectIds.has(r.club_id)) {
                        rankCls = 'bg-emerald-100 text-emerald-800';
                      } else if (promoPlayoffIds.has(r.club_id)) {
                        rankCls = 'bg-sky-100 text-sky-800';
                      } else if (zones.rel_direct > 0 && r.rank >= relDirectStart) {
                        rankCls = 'bg-rose-100 text-rose-700';
                      } else if (zones.rel_playoff > 0 && r.rank >= relPlayoffStart) {
                        rankCls = 'bg-orange-100 text-orange-700';
                      }
                      return (
                        <tr key={r.club_id} className={isMe ? 'bg-emerald-50/80 font-bold' : 'hover:bg-slate-50'}>
                          <td className="py-2 px-2.5 text-center tabular-nums">
                            <span className={`inline-block w-5 py-0.5 rounded text-[11px] font-bold ${rankCls}`}>{r.rank}</span>
                          </td>
                          <td className={`py-2 px-2 truncate max-w-[130px] sm:max-w-none ${isMe ? 'text-emerald-800' : 'text-slate-900 font-medium'}`}>
                            <button
                              type="button"
                              onClick={() => onInspectClub && onInspectClub(r.club_id)}
                              className="hover:text-emerald-700 hover:underline text-left cursor-pointer"
                            >
                              {r.name}
                            </button>
                            {!isTopTier && r.is_reserve_team && (
                              <span className="ml-1.5 text-[9px] font-semibold px-1 py-0.5 rounded bg-slate-100 text-slate-500">B队不可升级</span>
                            )}
                          </td>
                          <td className="py-2 px-1.5 text-center tabular-nums text-slate-600">{r.p}</td>
                          <td className="py-2 px-1.5 text-center tabular-nums text-slate-600">{r.w}</td>
                          <td className="py-2 px-1.5 text-center tabular-nums text-slate-600">{r.d}</td>
                          <td className="py-2 px-1.5 text-center tabular-nums text-slate-600">{r.l}</td>
                          <td className="hidden sm:table-cell py-2 px-1.5 text-center tabular-nums text-slate-500">{r.gf}/{r.ga}</td>
                          <td className="py-2 px-1.5 text-center tabular-nums text-slate-600">{r.gd > 0 ? `+${r.gd}` : r.gd}</td>
                          <td className="hidden md:table-cell py-2 px-2 text-center">
                            <div className="flex items-center justify-center gap-0.5">
                              {r.form.map((f: string, idx: number) => (
                                <span
                                  key={idx}
                                  className={`w-4 h-4 rounded text-[9px] font-bold flex items-center justify-center ${
                                    f === 'W' ? 'bg-emerald-100 text-emerald-700' : f === 'L' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'
                                  }`}
                                >
                                  {f}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="py-2 px-3 text-right font-extrabold text-slate-900 tabular-nums">{r.pts}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {latestPyrMoves && (
                <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 text-[11px] text-slate-600 space-y-1">
                  <div className="font-bold text-slate-700">{fmtSeason(latestPyrMoves.season)} 赛季末升降级变动</div>
                  {(latestPyrMoves.moves || [])
                    .filter((m: any) => m.upper === data.selected_league || m.lower === data.selected_league)
                    .map((m: any, idx: number) => (
                      <div key={idx} className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                          <span className="text-emerald-700 font-medium">
                            ↑ 升入{LEAGUE_ZH[m.upper]}（来自{LEAGUE_ZH[m.lower]}）：{(m.promoted || []).map((c: any) => c.name).join('、') || '无'}
                          </span>
                          <span className="text-rose-600 font-medium">
                            ↓ 降入{LEAGUE_ZH[m.lower]}（来自{LEAGUE_ZH[m.upper]}）：{(m.relegated || []).map((c: any) => c.name).join('、') || '无'}
                          </span>
                        </div>
                        {(m.playoffs || []).length > 0 && (
                          <div className="text-[10px] text-sky-700 font-medium">
                            ★ 附加赛结果：{(m.playoffs || []).join('；')}
                          </div>
                        )}
                      </div>
                    ))}
                </div>
              )}
            </div>

            {/* Golden Boot Leaderboard */}
            <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 p-4">
              <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
                <Award className="w-4 h-4 text-amber-500" />
                射手榜 TOP 12
              </h3>
              {data.top_scorers.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">开赛后实时更新射手榜</div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {data.top_scorers.map((s: any, idx: number) => (
                    <div key={s.player_id} className="flex items-center justify-between text-xs py-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className={`w-5 text-center font-bold tabular-nums ${idx < 3 ? 'text-amber-600' : 'text-slate-400'}`}>{idx + 1}</span>
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">{s.name}</div>
                          <div className="text-[10px] text-slate-400 truncate">{s.club_name}</div>
                        </div>
                      </div>
                      <div className="text-right tabular-nums shrink-0">
                        <span className="font-extrabold text-emerald-700">{s.season_goals} 球</span>
                        <span className="text-[10px] text-slate-400 ml-1.5">{s.season_assists} 助</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* European Competition View */}
      {isEuroTab && euroObj && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3">
            <span className={`w-2.5 h-8 rounded-full shrink-0 ${EURO_INFO[tab].dot}`} />
            <div>
              <h3 className="text-sm font-bold text-slate-900">{EURO_INFO[tab].title}</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {isLeaguePhaseEuro
                  ? tab === 'UECL'
                    ? '36队瑞士轮联赛阶段 · 6档各碰1队共6轮 · 同协会回避 · 前8直通16强 · 第9-24名两回合附加赛 · 冠军直通下季欧联'
                    : tab === 'UEL'
                    ? '36队瑞士轮联赛阶段 · 4档各碰2队共8轮 · 同协会回避 · 前8直通16强 · 第9-24名两回合附加赛 · 冠军直通下季欧冠'
                    : '36队瑞士轮联赛阶段 · 4档各碰2队共8轮 · 同协会回避 · 前8直通16强 · 第9-24名两回合附加赛 · 冠军奖金 €115M'
                  : isEightGroupEuro
                  ? '32强 · 8组双循环6轮 · 每组前2晋级16强 · 冠军奖金 €115M'
                  : EURO_INFO[tab].subtitle}
              </p>
            </div>
          </div>

          {isLeaguePhaseEuro ? (
            <div className="space-y-4">
              {/* My Club's 8 League Phase Fixtures pinned directly above the 36-team table! */}
              {Array.isArray(euroObj.my_league_matches) && euroObj.my_league_matches.length > 0 && (
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                      本队联赛阶段 {euroObj.my_league_matches.length} 场对阵
                    </h4>
                    <span className="text-[10px] text-slate-400">{tab === 'UECL' ? '3 主 3 客 · 同协会回避 · 覆盖全部 6 档对手' : '4 主 4 客 · 同协会回避 · 覆盖全部 4 档对手'}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    {euroObj.my_league_matches.map((m: any) => {
                      const res = m.played
                        ? m.my_goals > m.opp_goals
                          ? 'W'
                          : m.my_goals < m.opp_goals
                          ? 'L'
                          : 'D'
                        : null;
                      const resCls =
                        res === 'W'
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          : res === 'L'
                          ? 'bg-rose-100 text-rose-700 border-rose-200'
                          : res === 'D'
                          ? 'bg-amber-100 text-amber-800 border-amber-200'
                          : 'bg-slate-100 text-slate-500 border-slate-200';
                      return (
                        <div key={m.match_id} className="rounded-lg border border-slate-200/90 bg-slate-50/70 px-2.5 py-2 text-xs flex flex-col justify-between gap-1.5">
                          <div className="flex items-center justify-between gap-1 text-[10px] text-slate-500">
                            <span className="font-bold text-slate-700">第 {m.round_num} 轮</span>
                            <span className="font-mono tabular-nums">{fmtMatchDateTime(m.match_date, m.kickoff_time)}</span>
                          </div>
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="min-w-0 flex items-center gap-1.5">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                                  m.is_home ? 'bg-indigo-100 text-indigo-800' : 'bg-slate-200 text-slate-700'
                                }`}
                              >
                                {m.is_home ? '主' : '客'}
                              </span>
                              <button
                                type="button"
                                onClick={() => onInspectClub && onInspectClub(m.opponent_id)}
                                className="font-semibold text-slate-900 hover:text-emerald-700 hover:underline truncate text-left cursor-pointer"
                              >
                                {m.opponent_name}
                              </button>
                            </div>
                            <span className={`px-1.5 py-0.5 rounded border text-[11px] font-extrabold tabular-nums shrink-0 ${resCls}`}>
                              {m.played ? `${m.my_goals}-${m.opp_goals}` : '待赛'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-slate-400">
                            <span className="truncate">{LEAGUE_ZH[m.opponent_league] || m.opponent_league}</span>
                            {m.opponent_pot > 0 && <span className="shrink-0">第{m.opponent_pot}档</span>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-900">{tab === 'UCL' ? '欧冠' : tab === 'UEL' ? '欧联杯' : '欧协联'}联赛阶段 36 队总积分榜</span>
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                      2024/25 新赛制 · {tab === 'UECL' ? '6轮' : '8轮'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
                    <span className="flex items-center gap-1 text-emerald-700"><i className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> 前8直通16强</span>
                    <span className="flex items-center gap-1 text-sky-700"><i className="w-2 h-2 rounded-full bg-sky-500 inline-block" /> 第9-24名两回合附加赛</span>
                    <span className="flex items-center gap-1 text-rose-600"><i className="w-2 h-2 rounded-full bg-rose-400 inline-block" /> 第25-36名淘汰</span>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="text-slate-400 border-b border-slate-100 bg-white">
                      <tr>
                        <th className="py-2 px-2.5 text-center w-9">#</th>
                        <th className="py-2 px-2 text-left">球队</th>
                        <th className="py-2 px-1.5 text-center">赛</th>
                        <th className="py-2 px-1.5 text-center">胜/平/负</th>
                        <th className="hidden sm:table-cell py-2 px-1.5 text-center">进/失</th>
                        <th className="py-2 px-1.5 text-center">净</th>
                        <th className="py-2 px-3 text-right">分</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {(euroObj.league_phase || []).map((r: any) => {
                        const isMe = r.club_id === myClubId;
                        const badgeCls =
                          r.rank <= 8
                            ? 'bg-emerald-100 text-emerald-800'
                            : r.rank <= 24
                            ? 'bg-sky-100 text-sky-800'
                            : 'bg-rose-50 text-rose-600';
                        return (
                          <tr key={r.club_id} className={isMe ? 'bg-emerald-50/80 font-bold' : 'hover:bg-slate-50'}>
                            <td className="py-2 px-2.5 text-center tabular-nums">
                              <span className={`inline-block w-6 py-0.5 rounded text-[11px] font-bold ${badgeCls}`}>{r.rank}</span>
                            </td>
                            <td className="py-2 px-2 text-slate-900 font-medium truncate max-w-[160px] sm:max-w-none">
                              <button
                                type="button"
                                onClick={() => onInspectClub && onInspectClub(r.club_id)}
                                className="hover:text-emerald-700 hover:underline text-left cursor-pointer"
                              >
                                {r.name}
                              </button>
                              <span className="ml-1.5 text-[10px] text-slate-400">{LEAGUE_ZH[r.league_code] || r.league_code}</span>
                            </td>
                            <td className="py-2 px-1.5 text-center tabular-nums text-slate-500">{r.p}</td>
                            <td className="py-2 px-1.5 text-center tabular-nums text-slate-500">{r.w}/{r.d}/{r.l}</td>
                            <td className="hidden sm:table-cell py-2 px-1.5 text-center tabular-nums text-slate-500">{r.gf}/{r.ga}</td>
                            <td className="py-2 px-1.5 text-center tabular-nums text-slate-600">{r.gd > 0 ? `+${r.gd}` : r.gd}</td>
                            <td className="py-2 px-3 text-right font-extrabold text-slate-900 tabular-nums">{r.pts}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {euroGroupKeys.map((gName) => {
                const rows = euroObj.groups?.[gName] || [];
                return (
                  <div key={gName} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                    <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">{gName} 组</span>
                      <span className="text-[10px] text-emerald-700 font-semibold">前2晋级</span>
                    </div>
                    <table className="w-full text-xs">
                      <thead className="text-slate-400 border-b border-slate-100">
                        <tr>
                          <th className="py-2 px-2.5 text-center w-8">#</th>
                          <th className="py-2 px-2 text-left">球队</th>
                          <th className="py-2 px-1.5 text-center">赛</th>
                          <th className="py-2 px-1.5 text-center">胜/平/负</th>
                          <th className="py-2 px-1.5 text-center">净</th>
                          <th className="py-2 px-3 text-right">分</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50">
                        {rows.map((r: any) => {
                          const isMe = r.club_id === myClubId;
                          return (
                            <tr key={r.club_id} className={isMe ? 'bg-emerald-50/70 font-bold' : ''}>
                              <td className="py-2 px-2.5 text-center tabular-nums">
                                <span className={`inline-block w-5 rounded text-[11px] font-bold ${r.rank <= 2 ? 'bg-emerald-100 text-emerald-800' : 'text-slate-400'}`}>
                                  {r.rank}
                                </span>
                              </td>
                              <td className="py-2 px-2 text-slate-900 font-medium truncate max-w-[140px]">
                                <button
                                  type="button"
                                  onClick={() => onInspectClub && onInspectClub(r.club_id)}
                                  className="hover:text-emerald-700 hover:underline text-left cursor-pointer"
                                >
                                  {r.name}
                                </button>
                              </td>
                              <td className="py-2 px-1.5 text-center tabular-nums text-slate-500">{r.p}</td>
                              <td className="py-2 px-1.5 text-center tabular-nums text-slate-500">{r.w}/{r.d}/{r.l}</td>
                              <td className="py-2 px-1.5 text-center tabular-nums text-slate-600">{r.gd > 0 ? `+${r.gd}` : r.gd}</td>
                              <td className="py-2 px-3 text-right font-extrabold text-slate-900 tabular-nums">{r.pts}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                );
              })}
            </div>
          )}

          {/* Knockout Stage Bracket */}
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <h4 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
              <Trophy className="w-4 h-4 text-slate-700" />
              {isLeaguePhaseEuro
                ? '淘汰赛对阵（淘汰赛附加赛 / 16强 / 8强 / 半决赛 / 决赛）'
                : isEightGroupEuro
                ? '淘汰赛对阵（16强 / 8强 / 半决赛 / 决赛）'
                : '淘汰赛对阵（8强 / 半决赛 / 决赛）'}
            </h4>
            {euroObj.knockout_matches?.length === 0 ? (
              <div className="py-7 text-center text-xs text-slate-400 bg-slate-50 rounded-lg border border-slate-100">
                {isLeaguePhaseEuro
                  ? '联赛阶段 8 轮结束后，前8名直通16强，第9-24名进入淘汰赛附加赛'
                  : isEightGroupEuro
                  ? '小组赛 6 轮结束后自动生成 1/8 决赛（16强）对阵'
                  : '小组赛 6 轮结束后自动生成 1/4 决赛对阵'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {euroObj.knockout_matches.map((m: any) => {
                  const isMine = m.home_club_id === myClubId || m.away_club_id === myClubId;
                  return (
                    <div
                      key={m.match_id}
                      className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                        isMine ? 'bg-emerald-50/70 border-emerald-300' : 'bg-slate-50 border-slate-100'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold text-slate-500">{m.round_label} · {fmtMatchDateTime(m.match_date, m.kickoff_time)}</div>
                        <div className="font-semibold text-slate-900 mt-1 truncate">
                          <button type="button" onClick={() => onInspectClub && onInspectClub(m.home_club_id)} className="hover:text-emerald-700 hover:underline cursor-pointer">{m.home_name}</button>
                          <span className="text-slate-400 mx-1">vs</span>
                          <button type="button" onClick={() => onInspectClub && onInspectClub(m.away_club_id)} className="hover:text-emerald-700 hover:underline cursor-pointer">{m.away_name}</button>
                        </div>
                      </div>
                      <div className="text-sm font-extrabold tabular-nums shrink-0">
                        {m.played ? (
                          <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-900">
                            {m.home_goals} - {m.away_goals}
                            {m.extra_time ? <span className="ml-1 text-[10px] text-emerald-700 font-bold">(加时)</span> : null}
                            {typeof m.agg_home === 'number' && typeof m.agg_away === 'number' ? (
                              <span className="ml-1 text-[10px] text-indigo-700 font-bold">(总{m.agg_home}-{m.agg_away})</span>
                            ) : null}
                            {m.penalties ? <span className="ml-1 text-[10px] text-amber-700 font-bold">(点{m.penalties.home}-{m.penalties.away})</span> : null}
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-slate-400">待赛</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'cup' && (
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
            <Trophy className="w-4 h-4 text-slate-700" />
            {data.cup_name} 淘汰赛
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {data.cup_matches.map((m: any) => {
              const isMine = m.home_club_id === myClubId || m.away_club_id === myClubId;
              return (
                <div
                  key={m.match_id}
                  className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                    isMine ? 'bg-emerald-50/70 border-emerald-300' : 'bg-slate-50 border-slate-100'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold text-slate-500">{m.round_label} · {fmtMatchDateTime(m.match_date, m.kickoff_time)}</div>
                    <div className="font-semibold text-slate-900 mt-1 truncate">
                      {m.home_name} <span className="text-slate-400 mx-1">vs</span> {m.away_name}
                    </div>
                  </div>
                  <div className="text-sm font-extrabold tabular-nums shrink-0">
                    {m.played ? (
                      <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-900">
                        {m.home_goals} - {m.away_goals}
                        {m.extra_time ? <span className="ml-1 text-[10px] text-emerald-700 font-bold">(加时)</span> : null}
                        {m.penalties ? <span className="ml-1 text-[10px] text-amber-700 font-bold">(点{m.penalties.home}-{m.penalties.away})</span> : null}
                      </span>
                    ) : (
                      <span className="text-xs font-medium text-slate-400">待赛</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'lcup' && (
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
            <Trophy className="w-4 h-4 text-slate-700" />
            {data.lcup_name || '联赛杯'} 淘汰赛
          </h3>
          {!data.lcup_matches || data.lcup_matches.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 bg-slate-50 rounded-lg border border-slate-100">
              本赛季暂无该项杯赛对阵（进入下赛季或新建存档后将完整生成）
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {data.lcup_matches.map((m: any) => {
                const isMine = m.home_club_id === myClubId || m.away_club_id === myClubId;
                return (
                  <div
                    key={m.match_id}
                    className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                      isMine ? 'bg-emerald-50/70 border-emerald-300' : 'bg-slate-50 border-slate-100'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold text-slate-500">{m.round_label} · {m.match_date}</div>
                      <div className="font-semibold text-slate-900 mt-1 truncate">
                        {m.home_name} <span className="text-slate-400 mx-1">vs</span> {m.away_name}
                      </div>
                    </div>
                    <div className="text-sm font-extrabold tabular-nums shrink-0">
                      {m.played ? (
                        <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-900">
                          {m.home_goals} - {m.away_goals}
                        </span>
                      ) : (
                        <span className="text-xs font-medium text-slate-400">待赛</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'calendar' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-emerald-700" />
              本赛季赛程（{data.my_fixtures.length} 场）
            </h3>
          </div>
          <div className="max-h-[560px] overflow-y-auto divide-y divide-slate-100">
            {data.my_fixtures.map((m: any) => {
              const isHome = m.home_club_id === myClubId;
              return (
                <div key={m.match_id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs hover:bg-slate-50">
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="font-mono text-slate-500 tabular-nums">{fmtMatchDateTime(m.match_date, m.kickoff_time, true)}</span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
                      {compLabel(m.competition, data.my_league, data.season)}
                    </span>
                    <span className="text-slate-400">{m.round_label}</span>
                  </div>
                  <div className="flex items-center justify-between sm:flex-1 sm:justify-center gap-2 font-semibold text-slate-800">
                    <div className="truncate">
                      <button type="button" onClick={() => onInspectClub && onInspectClub(m.home_club_id)} className={`hover:underline cursor-pointer ${isHome ? 'text-emerald-700 font-bold' : ''}`}>{m.home_name}</button>
                      <span className="mx-2 tabular-nums font-bold text-slate-900">
                        {m.played ? `${m.home_goals} - ${m.away_goals}` : 'vs'}
                      </span>
                      {m.played && m.extra_time && <span className="mr-1 text-[10px] text-emerald-700 font-bold">(加时)</span>}
                      {m.played && m.penalties && <span className="mr-1 text-[10px] text-amber-700 font-bold">(点{m.penalties.home}-{m.penalties.away})</span>}
                      <button type="button" onClick={() => onInspectClub && onInspectClub(m.away_club_id)} className={`hover:underline cursor-pointer ${!isHome ? 'text-emerald-700 font-bold' : ''}`}>{m.away_name}</button>
                    </div>
                    <span className={`sm:hidden text-[10px] font-semibold shrink-0 ${m.played ? 'text-slate-400' : 'text-emerald-700'}`}>
                      {m.played ? '完场' : '待赛'}
                    </span>
                  </div>
                  <div className="hidden sm:block w-12 text-right">
                    <span className={`text-[11px] font-semibold ${m.played ? 'text-slate-400' : 'text-emerald-700'}`}>
                      {m.played ? '完场' : '待赛'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

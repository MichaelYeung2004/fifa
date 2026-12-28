import React, { useEffect, useState } from 'react';
import { Trophy, Calendar, Award } from 'lucide-react';
import { api, fmtSeason, LEAGUE_ZH } from '../api';

interface Props {
  saveId: string;
  myClubId: number;
}

const LEAGUES = ['GB1', 'ES1', 'IT1', 'L1', 'FR1', 'GB2', 'ES2', 'IT2', 'L2', 'FR2'];

const EURO_INFO: Record<string, { title: string; subtitle: string; badge: string }> = {
  UCL: {
    title: '🏆 欧洲冠军联赛 (UEFA Champions League)',
    subtitle: '4个小组双循环6轮 → 每组前2晋级8强淘汰赛 · 冠军奖金 €115M + 商业赞助大幅飙升',
    badge: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  UEL: {
    title: '🟠 欧罗巴联赛 (UEFA Europa League)',
    subtitle: '4个小组双循环6轮 → 每组前2晋级8强淘汰赛 · 冠军奖金 €45M + 自动直通下赛季欧冠正赛！',
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  UECL: {
    title: '🟢 欧洲协会联赛 (UEFA Conference League)',
    subtitle: '4个小组双循环6轮 → 每组前2晋级8强淘汰赛 · 冠军奖金 €22M + 自动直通下赛季欧联杯正赛！',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
};

export const CompetitionsView: React.FC<Props> = ({ saveId, myClubId }) => {
  const [tab, setTab] = useState<'league' | 'UCL' | 'UEL' | 'UECL' | 'cup' | 'calendar'>('league');
  const [selectedLeague, setSelectedLeague] = useState<string>('');
  const [data, setData] = useState<any>(null);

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
  const uclCut = ['GB1', 'ES1'].includes(data.selected_league) ? 4 : ['IT1', 'L1'].includes(data.selected_league) ? 3 : 2;
  const uelCut = uclCut + (data.selected_league === 'FR1' ? 4 : 3);
  const ueclCut = uelCut + (data.selected_league === 'FR1' ? 4 : 3);

  const isEuroTab = tab === 'UCL' || tab === 'UEL' || tab === 'UECL';
  const euroObj = isEuroTab ? data.euro?.[tab] : null;

  return (
    <div className="space-y-5">
      {/* Top Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'league', label: '五大联赛与次级' },
            { id: 'UCL', label: '🏆 欧冠 (UCL)' },
            { id: 'UEL', label: '🟠 欧联杯 (UEL)' },
            { id: 'UECL', label: '🟢 欧协联 (UECL)' },
            { id: 'cup', label: `🏅 ${data.cup_name}` },
            { id: 'calendar', label: '📅 本队赛程' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as any)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer transition ${
                tab === t.id ? 'bg-slate-900 text-white shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <span className="text-xs font-semibold text-emerald-700">{fmtSeason(data.season)} 赛季完整赛制</span>
      </div>

      {tab === 'league' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {LEAGUES.map((lg) => (
              <button
                key={lg}
                onClick={() => setSelectedLeague(lg)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                  data.selected_league === lg
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-300'
                }`}
              >
                {LEAGUE_ZH[lg]}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Standings Table */}
            <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">{LEAGUE_ZH[data.selected_league]} 实时积分榜</h3>
                <div className="flex flex-wrap items-center gap-3 text-[11px]">
                  {isTopTier ? (
                    <>
                      <span className="flex items-center gap-1 text-indigo-700"><i className="w-2 h-2 rounded-full bg-indigo-500 inline-block" /> 欧冠</span>
                      <span className="flex items-center gap-1 text-amber-700"><i className="w-2 h-2 rounded-full bg-amber-500 inline-block" /> 欧联</span>
                      <span className="flex items-center gap-1 text-emerald-700"><i className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> 欧协联</span>
                      <span className="flex items-center gap-1 text-rose-600"><i className="w-2 h-2 rounded-full bg-rose-500 inline-block" /> 降级区</span>
                    </>
                  ) : (
                    <span className="flex items-center gap-1 text-emerald-700"><i className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> 升级区（前3名）</span>
                  )}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
                    <tr>
                      <th className="py-2.5 px-3 text-center w-10">#</th>
                      <th className="py-2.5 px-3 text-left">球队</th>
                      <th className="py-2.5 px-2 text-center">赛</th>
                      <th className="py-2.5 px-2 text-center">胜</th>
                      <th className="py-2.5 px-2 text-center">平</th>
                      <th className="py-2.5 px-2 text-center">负</th>
                      <th className="py-2.5 px-2 text-center">进/失</th>
                      <th className="py-2.5 px-2 text-center">净胜</th>
                      <th className="py-2.5 px-2 text-center">近5场</th>
                      <th className="py-2.5 px-4 text-right">积分</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.standings.map((r: any) => {
                      const isMe = r.club_id === myClubId;
                      let rankCls = 'text-slate-500';
                      if (isTopTier) {
                        if (r.rank <= uclCut) rankCls = 'bg-indigo-100 text-indigo-800';
                        else if (r.rank <= uelCut) rankCls = 'bg-amber-100 text-amber-800';
                        else if (r.rank <= ueclCut) rankCls = 'bg-emerald-100 text-emerald-800';
                        else if (r.rank > totalTeams - 3) rankCls = 'bg-rose-100 text-rose-700';
                      } else if (r.rank <= 3) {
                        rankCls = 'bg-emerald-100 text-emerald-800';
                      }
                      return (
                        <tr key={r.club_id} className={isMe ? 'bg-emerald-50/80 font-bold' : 'hover:bg-slate-50'}>
                          <td className="py-2.5 px-3 text-center tabular-nums">
                            <span className={`inline-block w-6 py-0.5 rounded text-[11px] font-bold ${rankCls}`}>{r.rank}</span>
                          </td>
                          <td className={`py-2.5 px-3 ${isMe ? 'text-emerald-800' : 'text-slate-900 font-medium'}`}>{r.name}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums text-slate-600">{r.p}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums text-slate-600">{r.w}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums text-slate-600">{r.d}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums text-slate-600">{r.l}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums text-slate-500">{r.gf}/{r.ga}</td>
                          <td className="py-2.5 px-2 text-center tabular-nums text-slate-600">{r.gd > 0 ? `+${r.gd}` : r.gd}</td>
                          <td className="py-2.5 px-2 text-center">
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
                          <td className="py-2.5 px-4 text-right font-extrabold text-slate-900 tabular-nums">{r.pts}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Golden Boot Leaderboard */}
            <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
                <Award className="w-4 h-4 text-amber-500" />
                射手榜 TOP 12
              </h3>
              {data.top_scorers.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">联赛开赛后将实时统计射手榜</div>
              ) : (
                <div className="space-y-2">
                  {data.top_scorers.map((s: any, idx: number) => (
                    <div key={s.player_id} className="flex items-center justify-between text-xs py-2 border-b border-slate-50 last:border-0">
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

      {/* Full European Competition View (UCL / UEL / UECL: Group Stage + Knockout!) */}
      {isEuroTab && euroObj && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
            <h3 className="text-base font-bold text-slate-900">{EURO_INFO[tab].title}</h3>
            <p className="text-xs text-slate-500 mt-1">{EURO_INFO[tab].subtitle}</p>
          </div>

          {/* 4-Group Stage Tables (2x2 Grid) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {['A', 'B', 'C', 'D'].map((gName) => {
              const rows = euroObj.groups?.[gName] || [];
              return (
                <div key={gName} className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">{gName} 组积分榜</span>
                    <span className="text-[10px] text-emerald-700 font-semibold">前2名晋级淘汰赛</span>
                  </div>
                  <table className="w-full text-xs">
                    <thead className="text-slate-400 border-b border-slate-100">
                      <tr>
                        <th className="py-2 px-3 text-center w-8">#</th>
                        <th className="py-2 px-2 text-left">球队</th>
                        <th className="py-2 px-2 text-center">赛</th>
                        <th className="py-2 px-2 text-center">胜/平/负</th>
                        <th className="py-2 px-2 text-center">净胜</th>
                        <th className="py-2 px-3 text-right">积分</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50">
                      {rows.map((r: any) => {
                        const isMe = r.club_id === myClubId;
                        return (
                          <tr key={r.club_id} className={isMe ? 'bg-emerald-50/70 font-bold' : ''}>
                            <td className="py-2 px-3 text-center tabular-nums">
                              <span className={`inline-block w-5 rounded text-[11px] font-bold ${r.rank <= 2 ? 'bg-emerald-100 text-emerald-800' : 'text-slate-400'}`}>
                                {r.rank}
                              </span>
                            </td>
                            <td className="py-2 px-2 text-slate-900 font-medium truncate max-w-[160px]">{r.name}</td>
                            <td className="py-2 px-2 text-center tabular-nums text-slate-500">{r.p}</td>
                            <td className="py-2 px-2 text-center tabular-nums text-slate-500">{r.w}/{r.d}/{r.l}</td>
                            <td className="py-2 px-2 text-center tabular-nums text-slate-600">{r.gd > 0 ? `+${r.gd}` : r.gd}</td>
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

          {/* Knockout Stage Bracket */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
            <h4 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
              <Trophy className="w-4 h-4 text-indigo-600" />
              淘汰赛阶段（1/4决赛 → 半决赛 → 决赛）
            </h4>
            {euroObj.knockout_matches?.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-slate-100">
                小组赛全部 6 轮（9月–12月）结束后，各组前两名将自动抽签生成 1/4 决赛对阵！
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {euroObj.knockout_matches.map((m: any) => {
                  const isMine = m.home_club_id === myClubId || m.away_club_id === myClubId;
                  return (
                    <div
                      key={m.match_id}
                      className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
                        isMine ? 'bg-emerald-50/70 border-emerald-300' : 'bg-slate-50 border-slate-100'
                      }`}
                    >
                      <div>
                        <div className="text-[10px] font-bold text-indigo-600">{m.round_label} · {m.match_date}</div>
                        <div className="font-semibold text-slate-900 mt-1">
                          {m.home_name} <span className="text-slate-400 mx-1">vs</span> {m.away_name}
                        </div>
                      </div>
                      <div className="text-sm font-extrabold tabular-nums">
                        {m.played ? (
                          <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-900">
                            {m.home_goals} - {m.away_goals}
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-slate-400">未开赛</span>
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
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900 mb-4 flex items-center gap-2">
            <Trophy className="w-4 h-4 text-indigo-600" />
            {data.cup_name} 淘汰赛对阵
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.cup_matches.map((m: any) => {
              const isMine = m.home_club_id === myClubId || m.away_club_id === myClubId;
              return (
                <div
                  key={m.match_id}
                  className={`p-3.5 rounded-xl border text-xs flex items-center justify-between ${
                    isMine ? 'bg-emerald-50/70 border-emerald-300' : 'bg-slate-50 border-slate-100'
                  }`}
                >
                  <div>
                    <div className="text-[10px] font-bold text-indigo-600">{m.round_label} · {m.match_date}</div>
                    <div className="font-semibold text-slate-900 mt-1">
                      {m.home_name} <span className="text-slate-400 mx-1">vs</span> {m.away_name}
                    </div>
                  </div>
                  <div className="text-sm font-extrabold tabular-nums">
                    {m.played ? (
                      <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-900">
                        {m.home_goals} - {m.away_goals}
                      </span>
                    ) : (
                      <span className="text-xs font-medium text-slate-400">未开赛</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'calendar' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-emerald-600" />
              本赛季完整赛程（共 {data.my_fixtures.length} 场）
            </h3>
          </div>
          <div className="max-h-[540px] overflow-y-auto divide-y divide-slate-100">
            {data.my_fixtures.map((m: any) => {
              const isHome = m.home_club_id === myClubId;
              return (
                <div key={m.match_id} className="px-5 py-3 flex items-center justify-between text-xs hover:bg-slate-50">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-slate-400 tabular-nums w-24">{m.match_date}</span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-medium w-24 text-center truncate">
                      {LEAGUE_ZH[m.competition] || m.competition}
                    </span>
                    <span className="text-slate-400 w-20 truncate">{m.round_label}</span>
                  </div>
                  <div className="flex-1 text-center font-semibold text-slate-800">
                    <span className={isHome ? 'text-emerald-700 font-bold' : ''}>{m.home_name}</span>
                    <span className="mx-3 tabular-nums">
                      {m.played ? `${m.home_goals} - ${m.away_goals}` : 'vs'}
                    </span>
                    <span className={!isHome ? 'text-emerald-700 font-bold' : ''}>{m.away_name}</span>
                  </div>
                  <div className="w-16 text-right">
                    {m.played ? (
                      <span className="text-[11px] font-semibold text-slate-400">已完赛</span>
                    ) : (
                      <span className="text-[11px] font-semibold text-emerald-600">待赛</span>
                    )}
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

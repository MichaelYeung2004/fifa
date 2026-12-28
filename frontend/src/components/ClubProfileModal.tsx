import React, { useEffect, useState } from 'react';
import { X, Users, Shield, Trophy, TrendingUp } from 'lucide-react';
import { api, compLabel, fmtEur, fmtSeason, LEAGUE_ZH, ovrBadgeClass, posBadgeClass, shortPlayerName } from '../api';

interface Props {
  saveId: string;
  clubId: number;
  onClose: () => void;
  onInspectClub?: (clubId: number) => void;
}

export const ClubProfileModal: React.FC<Props> = ({ saveId, clubId, onClose, onInspectClub }) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'overview' | 'squad' | 'youth'>('overview');

  useEffect(() => {
    setLoading(true);
    setTab('overview');
    api
      .getClubProfile(saveId, clubId)
      .then((res) => setData(res))
      .finally(() => setLoading(false));
  }, [saveId, clubId]);

  const club = data?.club;
  const standing = data?.standing;
  const tp = data?.tactical_profile;
  const stats = data?.squad_stats;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-2.5 sm:p-5" onClick={onClose}>
      <div
        className="bg-white rounded-xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-white">
          {loading || !club ? (
            <div className="text-xs text-slate-500">正在加载俱乐部资料...</div>
          ) : (
            <div className="flex items-center gap-3 min-w-0">
              {club.logo_url ? (
                <img src={club.logo_url} alt="" className="w-10 h-10 object-contain shrink-0" />
              ) : (
                <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-xs font-bold text-slate-700 shrink-0">
                  {club.name.slice(0, 2)}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">{club.name}</h2>
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                    {LEAGUE_ZH[club.league_code] || club.league_code}
                    {standing ? ` · 第 ${standing.rank}/${standing.total_teams}` : ''}
                  </span>
                  {club.euro_comp && club.euro_comp !== 'NONE' && (
                    <span className="px-2 py-0.5 rounded bg-green-50 border border-green-200 text-green-800 text-[10px] font-semibold">
                      {LEAGUE_ZH[club.euro_comp]}
                    </span>
                  )}
                  {data.is_my_club && (
                    <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-semibold">当前执教</span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 tabular-nums">
                  <span>{fmtSeason(data.season)} 赛季</span>
                  <span>·</span>
                  <span>俱乐部声望 {club.reputation}</span>
                  <span>·</span>
                  <span>常用阵型 {tp?.formation}（{tp?.style_label}）</span>
                </div>
              </div>
            </div>
          )}
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-tabs */}
        {!loading && club && (
          <div className="px-4 sm:px-5 border-b border-slate-200 flex items-center gap-1 sm:gap-2 overflow-x-auto shrink-0 bg-white">
            {[
              { id: 'overview', label: '概况与常用战术', icon: Shield },
              { id: 'squad', label: `一线队名单 (${data.first_team.length})`, icon: Users },
              { id: 'youth', label: `青训新星 (${data.youth_team.length})`, icon: TrendingUp },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id as any)}
                  className={`px-3 py-2.5 text-xs font-bold border-b-2 transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    tab === t.id ? 'border-emerald-700 text-emerald-800' : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-[#F8FAFC] space-y-4">
          {loading || !club ? (
            <div className="py-16 text-center text-xs text-slate-400">正在汇总球队阵容与战术情报...</div>
          ) : tab === 'overview' ? (
            <>
              {/* 4-KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums">
                <div className="bg-white rounded-xl border border-slate-200 p-3">
                  <div className="text-[11px] text-slate-400">联赛战绩</div>
                  <div className="text-base font-bold text-slate-900 mt-0.5">
                    {standing ? `第 ${standing.rank} · ${standing.pts}分` : '非五大/次级联赛'}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {standing ? `${standing.w}胜 ${standing.d}平 ${standing.l}负 (净${standing.gd >= 0 ? '+' : ''}${standing.gd})` : club.country}
                  </div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-3">
                  <div className="text-[11px] text-slate-400">首发均分 / 均龄</div>
                  <div className="text-base font-bold text-slate-900 mt-0.5">
                    {stats.avg_ovr} <span className="text-xs font-normal text-slate-400">/ {stats.avg_age}岁</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    一线队 {stats.first_team_count}人 · 青训 {stats.youth_count}人
                  </div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-3">
                  <div className="text-[11px] text-slate-400">转会预算</div>
                  <div className="text-base font-bold text-green-700 mt-0.5">{fmtEur(club.transfer_budget)}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">周薪 {fmtEur(stats.weekly_wages)}/周</div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-3">
                  <div className="text-[11px] text-slate-400">全队总身价</div>
                  <div className="text-base font-bold text-slate-900 mt-0.5">{fmtEur(stats.total_market_value)}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1">
                    <Trophy className="w-3 h-3 text-amber-500 shrink-0" />
                    <span className="truncate">
                      联赛{club.titles_league || 0} · 欧冠{club.titles_ucl || 0} · 杯赛{club.titles_cup || 0}
                    </span>
                  </div>
                </div>
              </div>

              {/* Tactical Pitch + Details */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Left: Mini Vertical Pitch showing Opponent's Preferred XI */}
                <div className="lg:col-span-6 bg-white rounded-xl border border-slate-200 p-4 flex flex-col items-center">
                  <div className="w-full flex items-center justify-between mb-2.5">
                    <div>
                      <h3 className="text-xs font-bold text-slate-900">常用首发 11 人 · {tp.formation}</h3>
                      <p className="text-[11px] text-slate-500">{tp.style_label}</p>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold tabular-nums">
                      均分 {stats.avg_ovr}
                    </span>
                  </div>

                  <div
                    className="relative w-full max-w-[320px] aspect-[3/4] rounded-xl overflow-hidden border border-green-800/30 select-none"
                    style={{
                      background:
                        'repeating-linear-gradient(180deg, #278B50 0px, #278B50 28px, #2D995A 28px, #2D995A 56px)',
                    }}
                  >
                    <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 300 400" preserveAspectRatio="none">
                      <rect x="12" y="12" width="276" height="376" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1.5" />
                      <line x1="12" y1="200" x2="288" y2="200" stroke="rgba(255,255,255,0.45)" strokeWidth="1.5" />
                      <circle cx="150" cy="200" r="34" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1.5" />
                      <rect x="82" y="12" width="136" height="54" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1.5" />
                      <rect x="82" y="334" width="136" height="54" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1.5" />
                    </svg>

                    {tp.starters.map((p: any, idx: number) => {
                      const leftPct = Math.max(10, Math.min(90, p.slot_y));
                      const topPct = Math.max(10, Math.min(91, 98 - p.slot_x));
                      return (
                        <div
                          key={p.player_id || idx}
                          style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                          className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                        >
                          <div className="w-8 h-8 rounded-full bg-white text-slate-900 border-2 border-slate-900/80 shadow flex flex-col items-center justify-center leading-none">
                            <span className="text-[11px] font-black tabular-nums">{p.ovr}</span>
                            <span className="text-[7px] font-bold text-slate-500">{p.slot_label}</span>
                          </div>
                          <span className="mt-0.5 px-1.5 py-0.2 rounded bg-slate-900/85 text-white text-[9px] font-semibold max-w-[68px] truncate">
                            {shortPlayerName(p.name)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Right: Tactical Breakdown, Key Threats, Recent Form */}
                <div className="lg:col-span-6 space-y-3.5">
                  <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
                    <h3 className="text-xs font-bold text-slate-900">战术风格拆解</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{tp.style_desc}</p>
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div className="bg-slate-50 rounded-lg p-2">
                        <span className="text-slate-400">比赛心态</span>
                        <div className="font-bold text-slate-800 mt-0.5">{tp.mentality_label}</div>
                      </div>
                      <div className="bg-slate-50 rounded-lg p-2">
                        <span className="text-slate-400">逼抢强度</span>
                        <div className="font-bold text-slate-800 mt-0.5">{tp.pressing_label}</div>
                      </div>
                      <div className="bg-slate-50 rounded-lg p-2">
                        <span className="text-slate-400">进攻节奏</span>
                        <div className="font-bold text-slate-800 mt-0.5">{tp.tempo_label}</div>
                      </div>
                      <div className="bg-slate-50 rounded-lg p-2">
                        <span className="text-slate-400">阵型宽度</span>
                        <div className="font-bold text-slate-800 mt-0.5">{tp.width_label}</div>
                      </div>
                    </div>
                  </div>

                  {/* Key Players */}
                  <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
                    <h3 className="text-xs font-bold text-slate-900">核心球星</h3>
                    <div className="divide-y divide-slate-100 text-xs">
                      {tp.key_players.map((p: any) => (
                        <div key={p.player_id} className="py-1.5 flex items-center justify-between gap-2 tabular-nums">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0 ${posBadgeClass(p.pos)}`}>{p.pos}</span>
                            <span className="font-semibold text-slate-900 truncate">{p.name}</span>
                            <span className="text-[10px] text-slate-400">{p.age}岁</span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[11px] text-slate-500">{p.season_goals}球 {p.season_assists}助</span>
                            <span className={`px-1.5 py-0.5 rounded border text-[11px] font-bold ${ovrBadgeClass(p.ovr)}`}>{p.ovr}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Recent Form & Matches */}
                  <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold text-slate-900">近期战绩</h3>
                      <div className="flex items-center gap-1">
                        {(data.recent_form || []).map((r: string, i: number) => (
                          <span
                            key={i}
                            className={`w-4 h-4 rounded text-[9px] font-bold flex items-center justify-center ${
                              r === 'W' ? 'bg-green-100 text-green-800' : r === 'D' ? 'bg-slate-200 text-slate-700' : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {r === 'W' ? '胜' : r === 'D' ? '平' : '负'}
                          </span>
                        ))}
                      </div>
                    </div>
                    {data.recent_matches.length === 0 ? (
                      <div className="text-[11px] text-slate-400">本赛季暂未完赛</div>
                    ) : (
                      <div className="space-y-1.5 text-[11px]">
                        {data.recent_matches.map((m: any) => {
                          const isH = m.home_club_id === club.club_id;
                          const mg = isH ? m.home_goals : m.away_goals;
                          const og = isH ? m.away_goals : m.home_goals;
                          const oppId = isH ? m.away_club_id : m.home_club_id;
                          const oppName = isH ? m.away_name : m.home_name;
                          return (
                            <div key={m.match_id} className="flex items-center justify-between gap-2 py-1 px-2 rounded bg-slate-50 tabular-nums">
                              <span className="text-slate-400">{m.match_date}</span>
                              <span className="text-slate-500">{compLabel(m.competition, club.league_code)}</span>
                              <button
                                type="button"
                                onClick={() => onInspectClub && oppId !== club.club_id && onInspectClub(oppId)}
                                className="flex-1 text-left font-medium text-slate-800 hover:text-green-700 truncate cursor-pointer"
                              >
                                {isH ? '主' : '客'} vs {oppName}
                              </button>
                              <span className={`font-bold ${mg > og ? 'text-green-700' : mg < og ? 'text-rose-600' : 'text-slate-600'}`}>
                                {m.home_goals}-{m.away_goals}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </>
          ) : (
            /* First Team or Youth Squad Roster */
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-100 text-[11px]">
                    <tr>
                      <th className="py-2 px-3 text-left">球员</th>
                      <th className="py-2 px-2 text-center">位置</th>
                      <th className="py-2 px-2 text-center">年龄</th>
                      <th className="py-2 px-2 text-center">能力</th>
                      <th className="py-2 px-2 text-center">潜力</th>
                      <th className="py-2 px-2 text-center hidden sm:table-cell">本季数据</th>
                      <th className="py-2 px-3 text-right">身价</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(tab === 'squad' ? data.first_team : data.youth_team).map((p: any) => (
                      <tr key={p.player_id} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-semibold text-slate-900">
                          {p.name}
                          <span className="ml-1.5 text-[10px] font-normal text-slate-400">{p.nationality}</span>
                        </td>
                        <td className="py-2 px-2 text-center">
                          <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${posBadgeClass(p.pos)}`}>{p.pos}</span>
                        </td>
                        <td className="py-2 px-2 text-center tabular-nums text-slate-600">{p.age}</td>
                        <td className="py-2 px-2 text-center tabular-nums">
                          <span className={`px-1.5 py-0.5 rounded border font-bold ${ovrBadgeClass(p.ovr)}`}>{p.ovr}</span>
                        </td>
                        <td className="py-2 px-2 text-center tabular-nums font-semibold text-slate-700">{p.potential}</td>
                        <td className="py-2 px-2 text-center tabular-nums text-slate-500 hidden sm:table-cell">
                          {p.season_apps}场 {p.season_goals}球 {p.season_assists}助
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums font-semibold text-slate-800">{fmtEur(p.market_value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

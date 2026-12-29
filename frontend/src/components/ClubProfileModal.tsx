import React, { useEffect, useState } from 'react';
import { X, Users, Shield, Trophy, TrendingUp } from 'lucide-react';
import { api, clubLeagueLabel, compLabel, fmtEur, fmtMatchDateTime, fmtSeason, LEAGUE_ZH, ovrBadgeClass, POS_ZH, posBadgeClass, scoutPotentialBadge, shortPlayerName } from '../api';

interface Props {
  saveId: string;
  clubId: number;
  gameMode?: 'pro' | 'beginner';
  onClose: () => void;
  onInspectClub?: (clubId: number) => void;
}

export const ClubProfileModal: React.FC<Props> = ({ saveId, clubId, gameMode = 'pro', onClose, onInspectClub }) => {
  const isPro = gameMode === 'pro';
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
                    {clubLeagueLabel(club.league_code, club.country)}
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
          <div className="px-4 sm:px-5 border-b border-slate-200 flex items-center gap-1 sm:gap-2 overflow-x-auto shrink-0 min-h-[44px] bg-white">
            {[
              { id: 'overview', label: '概况与常用战术', icon: Shield },
              { id: 'squad', label: `一线队名单 (${data.first_team.length})`, icon: Users },
              { id: 'youth', label: `青训新星 (${stats?.youth_count ?? data.youth_team.length}${stats && stats.youth_count > data.youth_team.length ? `·前${data.youth_team.length}` : ''})`, icon: TrendingUp },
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
                  <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1 flex-wrap leading-snug">
                    <Trophy className="w-3 h-3 text-amber-500 shrink-0" />
                    <span>联赛{club.titles_league || 0}</span>
                    <span>·</span>
                    <span>欧冠{club.titles_ucl || 0}</span>
                    <span>·</span>
                    <span>杯赛{club.titles_cup || 0}</span>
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
                    className="relative w-full max-w-[340px] aspect-[3/4] rounded-2xl overflow-hidden border-[3px] border-[#155E34] shadow-md select-none"
                    style={{
                      background:
                        'radial-gradient(ellipse 85% 65% at 50% 45%, rgba(255,255,255,0.08) 0%, rgba(0,0,0,0.14) 100%), repeating-linear-gradient(180deg, #1E8247 0px, #1E8247 30px, #249252 30px, #249252 60px)',
                    }}
                  >
                    <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 300 400" preserveAspectRatio="none">
                      <defs>
                        <pattern id="goalNetClub" width="6" height="6" patternUnits="userSpaceOnUse">
                          <path d="M0 6 L6 0 M0 0 L6 6" stroke="rgba(255,255,255,0.35)" strokeWidth="0.7" />
                        </pattern>
                      </defs>
                      <rect x="122" y="4" width="56" height="10" fill="url(#goalNetClub)" stroke="rgba(255,255,255,0.8)" strokeWidth="1.4" rx="1.5" />
                      <rect x="122" y="386" width="56" height="10" fill="url(#goalNetClub)" stroke="rgba(255,255,255,0.8)" strokeWidth="1.4" rx="1.5" />
                      <rect x="14" y="14" width="272" height="372" fill="none" stroke="rgba(255,255,255,0.8)" strokeWidth="1.6" />
                      <line x1="14" y1="200" x2="286" y2="200" stroke="rgba(255,255,255,0.8)" strokeWidth="1.5" />
                      <circle cx="150" cy="200" r="35" fill="none" stroke="rgba(255,255,255,0.8)" strokeWidth="1.5" />
                      <circle cx="150" cy="200" r="2.4" fill="rgba(255,255,255,0.9)" />
                      <rect x="68" y="14" width="164" height="58" fill="none" stroke="rgba(255,255,255,0.8)" strokeWidth="1.5" />
                      <rect x="108" y="14" width="84" height="22" fill="none" stroke="rgba(255,255,255,0.8)" strokeWidth="1.4" />
                      <circle cx="150" cy="54" r="2" fill="rgba(255,255,255,0.9)" />
                      <path d="M 122 72 A 34 34 0 0 0 178 72" fill="none" stroke="rgba(255,255,255,0.8)" strokeWidth="1.5" />
                      <rect x="68" y="328" width="164" height="58" fill="none" stroke="rgba(255,255,255,0.8)" strokeWidth="1.5" />
                      <rect x="108" y="364" width="84" height="22" fill="none" stroke="rgba(255,255,255,0.8)" strokeWidth="1.4" />
                      <circle cx="150" cy="346" r="2" fill="rgba(255,255,255,0.9)" />
                      <path d="M 122 328 A 34 34 0 0 1 178 328" fill="none" stroke="rgba(255,255,255,0.8)" strokeWidth="1.5" />
                    </svg>

                    {tp.starters.map((p: any, idx: number) => {
                      const leftPct = Math.max(12, Math.min(88, p.slot_y));
                      const topPct = Math.max(12, Math.min(90, 96 - p.slot_x * 0.94));
                      const isGk = p.slot_label === 'GK' || p.pos === 'GK';
                      return (
                        <div
                          key={p.player_id || idx}
                          style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                          className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                        >
                          <div className="relative w-10 h-9 flex items-center justify-center drop-shadow-[0_2px_3px_rgba(0,0,0,0.35)]">
                            <svg viewBox="0 0 48 44" className="w-full h-full">
                              <path
                                d="M15 4 L20 7 Q24 9.5 28 7 L33 4 L45 12 L40 21 L35 18 L35 40 Q35 41.5 33.5 41.5 L14.5 41.5 Q13 41.5 13 40 L13 18 L8 21 L3 12 Z"
                                fill={isGk ? '#D97706' : '#FFFFFF'}
                                stroke={isGk ? '#FEF3C7' : '#0F172A'}
                                strokeWidth="1.8"
                                strokeLinejoin="round"
                              />
                              <path d="M18 6 Q24 11 30 6" fill="none" stroke={isGk ? '#B45309' : '#059669'} strokeWidth="2.4" strokeLinecap="round" />
                            </svg>
                            <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
                              <span className={`text-[11px] font-black leading-none tabular-nums font-display ${isGk ? 'text-white' : 'text-slate-900'}`}>
                                {p.ovr}
                              </span>
                              <span className={`text-[6.5px] font-bold leading-none mt-0.5 ${isGk ? 'text-amber-100' : 'text-emerald-700'}`}>
                                {p.slot_label}
                              </span>
                            </div>
                          </div>
                          <span className="mt-0.5 px-1.5 py-0.2 rounded bg-slate-950/85 text-white text-[9px] font-bold max-w-[68px] truncate">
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
                              <span className="text-slate-400">{fmtMatchDateTime(m.match_date, m.kickoff_time)}</span>
                              <span className="text-slate-500">{compLabel(m.competition, club.league_code, data.season)}</span>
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
                      <th className="py-2 px-2 text-center">{isPro ? '球探潜力' : '潜力'}</th>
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
                        <td className="py-2 px-2 text-center whitespace-nowrap">
                          <div className="inline-flex flex-col items-center gap-0.5">
                            <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold inline-block whitespace-nowrap ${posBadgeClass(p.pos)}`}>
                              {p.pos} {POS_ZH[p.pos] || ''}
                            </span>
                            {Array.isArray(p.secondary_positions) && p.secondary_positions.length > 0 && (
                              <span className="text-[9px] text-slate-500">兼 {p.secondary_positions.join('/')}</span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-2 text-center tabular-nums text-slate-600">{p.age}</td>
                        <td className="py-2 px-2 text-center tabular-nums">
                          <span className={`px-1.5 py-0.5 rounded border font-bold ${ovrBadgeClass(p.ovr)}`}>{p.ovr}</span>
                        </td>
                        <td className="py-2 px-2 text-center tabular-nums">
                          {isPro ? (
                            (() => {
                              const sp = scoutPotentialBadge(p.scout_potential);
                              return (
                                <span title={sp.title} className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap inline-block ${sp.cls}`}>
                                  {sp.stars}
                                </span>
                              );
                            })()
                          ) : (
                            <span className="font-semibold text-slate-700">{p.potential}</span>
                          )}
                        </td>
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

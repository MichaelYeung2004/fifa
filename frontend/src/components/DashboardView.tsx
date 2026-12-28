import React from 'react';
import {
  Calendar, Trophy, Wallet, TrendingUp, Users, Mail, Play, FastForward,
  ArrowUpRight, ArrowDownRight, Sparkles, Activity
} from 'lucide-react';
import { fmtEur, fmtSeason, LEAGUE_ZH, ovrBadgeClass, posBadgeClass } from '../api';

interface Props {
  data: any;
  advancing: boolean;
  onAdvance: () => void;
  onStartMatch: (matchId: number) => void;
  onSeasonRollover: () => void;
  onNavigate: (tab: string) => void;
}

export const DashboardView: React.FC<Props> = ({
  data,
  advancing,
  onAdvance,
  onStartMatch,
  onSeasonRollover,
  onNavigate,
}) => {
  const { meta, club, my_standing, mini_standings, next_match, recent_matches, inbox, squad_summary, top_players, season_finished } = data;
  const season = Number(meta.current_season);
  const curDate = meta.current_date;
  const isMatchToday = next_match && next_match.match_date <= curDate;
  const budgetDiffPct = club.hist_base_budget > 0
    ? Math.round(((club.transfer_budget - club.hist_base_budget) / club.hist_base_budget) * 100)
    : 0;

  return (
    <div className="space-y-5">
      {/* Top Hero Matchday & Action Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          {club.logo_url ? (
            <img src={club.logo_url} alt="" className="w-14 h-14 object-contain" />
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 font-bold text-xl">
              {club.name.slice(0, 2)}
            </div>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold text-slate-900">{club.name}</h2>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                {LEAGUE_ZH[club.league_code] || club.league_code} · 第 {my_standing?.rank || '-'} 名
              </span>
              {club.euro_comp && club.euro_comp !== 'NONE' && (
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                  club.euro_comp === 'UCL'
                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                    : club.euro_comp === 'UEL'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}>
                  {LEAGUE_ZH[club.euro_comp] || club.euro_comp}：{club.euro_stage || '小组赛'}
                </span>
              )}
            </div>
            <div className="text-xs text-slate-500 mt-1.5 flex flex-wrap items-center gap-4 tabular-nums">
              <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5 text-slate-400" /> {curDate} ({fmtSeason(season)} 赛季)</span>
              <span>主教练：{meta.manager_name}</span>
              <span>俱乐部声望：<strong className="text-slate-700">{club.reputation}</strong></span>
              <span>历史冠军：联赛 {club.titles_league} · 欧冠 {club.titles_ucl} · 欧联 {club.titles_uel || 0} · 欧协 {club.titles_uecl || 0} · 杯赛 {club.titles_cup}</span>
            </div>
          </div>
        </div>

        {/* Action Panel */}
        <div className="flex flex-wrap items-center gap-3">
          {season_finished ? (
            <button
              onClick={onSeasonRollover}
              disabled={advancing}
              className="px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-semibold text-sm shadow-sm transition flex items-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>{advancing ? '正在结算赛季、升降级与新届青训...' : `结束 ${fmtSeason(season)} 赛季 → 进入 ${fmtSeason(season + 1)}`}</span>
            </button>
          ) : isMatchToday ? (
            <button
              onClick={() => onStartMatch(next_match.match_id)}
              className="px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm shadow-sm transition flex items-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>开球！2D 临场执教 ({next_match.home_name} vs {next_match.away_name})</span>
            </button>
          ) : (
            <button
              onClick={onAdvance}
              disabled={advancing}
              className="px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white font-semibold text-sm shadow-sm transition flex items-center gap-2 cursor-pointer"
            >
              <FastForward className="w-4 h-4" />
              <span>
                {advancing
                  ? '正在推进赛程与周训练...'
                  : next_match
                  ? `推进至比赛日 (${next_match.match_date})`
                  : '推进至赛季结算'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div onClick={() => onNavigate('finances')} className="cursor-pointer bg-white rounded-2xl border border-slate-200 hover:border-emerald-300 p-4 shadow-xs transition">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>可用转会预算</span>
            <Wallet className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">{fmtEur(club.transfer_budget)}</div>
          <div className="text-[11px] mt-1 flex items-center gap-1 tabular-nums">
            <span className="text-slate-400">历史同年基准 {fmtEur(club.hist_base_budget)}</span>
            {budgetDiffPct !== 0 && (
              <span className={`font-semibold flex items-center ${budgetDiffPct > 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                {budgetDiffPct > 0 ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                {budgetDiffPct > 0 ? '+' : ''}{budgetDiffPct}%
              </span>
            )}
          </div>
        </div>

        <div onClick={() => onNavigate('competitions')} className="cursor-pointer bg-white rounded-2xl border border-slate-200 hover:border-emerald-300 p-4 shadow-xs transition">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>联赛积分与排名</span>
            <Trophy className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
            第 {my_standing?.rank || '-'} 名 <span className="text-sm font-medium text-slate-400">/ {my_standing?.pts || 0} 分</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {my_standing ? `${my_standing.p} 赛 · ${my_standing.w}胜 ${my_standing.d}平 ${my_standing.l}负 · 净胜 ${my_standing.gd >= 0 ? '+' : ''}${my_standing.gd}` : '赛季尚未开打'}
          </div>
        </div>

        <div onClick={() => onNavigate('squad')} className="cursor-pointer bg-white rounded-2xl border border-slate-200 hover:border-emerald-300 p-4 shadow-xs transition">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>一线队均分 / 梯队</span>
            <Users className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {squad_summary.avg_ovr ? Number(squad_summary.avg_ovr).toFixed(1) : '-'}
            <span className="text-xs font-normal text-slate-400 ml-2">一线 {squad_summary.total - squad_summary.youth_cnt} · U19 {squad_summary.youth_cnt}</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            平均体能 {Math.round(squad_summary.avg_fitness || 95)}% · 伤病 {squad_summary.injured_cnt || 0} 人
          </div>
        </div>

        <div onClick={() => onNavigate('training')} className="cursor-pointer bg-white rounded-2xl border border-slate-200 hover:border-emerald-300 p-4 shadow-xs transition">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>更衣室士气与周薪</span>
            <Activity className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {Math.round(squad_summary.avg_morale || 75)}<span className="text-sm font-normal text-slate-400"> / 100</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
            当前周薪 {fmtEur(squad_summary.weekly_wages)} / 预算 {fmtEur(club.wage_budget_weekly)}
          </div>
        </div>
      </div>

      {/* Main 12-col Dashboard Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left 7 cols: Next Fixture + Core Stars + Recent Matches */}
        <div className="lg:col-span-7 space-y-5">
          {/* Next Match Card */}
          {next_match && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
                  下一场比赛 · {LEAGUE_ZH[next_match.competition] || next_match.competition} · {next_match.round_label}
                </span>
                <span className="text-xs font-medium text-slate-500 tabular-nums">{next_match.match_date}</span>
              </div>
              <div className="flex items-center justify-between bg-slate-50 rounded-xl p-4 border border-slate-100">
                <div className="flex-1 text-right pr-4">
                  <div className={`font-bold text-base ${next_match.home_club_id === club.club_id ? 'text-emerald-700' : 'text-slate-900'}`}>
                    {next_match.home_name}
                  </div>
                  <div className="text-[11px] text-slate-400">主场</div>
                </div>
                <div className="px-4 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-500">VS</div>
                <div className="flex-1 text-left pl-4">
                  <div className={`font-bold text-base ${next_match.away_club_id === club.club_id ? 'text-emerald-700' : 'text-slate-900'}`}>
                    {next_match.away_name}
                  </div>
                  <div className="text-[11px] text-slate-400">客场</div>
                </div>
              </div>
            </div>
          )}

          {/* Core Squad Stars with Historical Base vs Player Decision Delta */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-600" />
                球队核心球员（真实历史基准 + 执教动态成长）
              </h3>
              <button onClick={() => onNavigate('squad')} className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 cursor-pointer">
                管理完整阵容 →
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-100 text-left">
                    <th className="pb-2 font-medium">球员</th>
                    <th className="pb-2 font-medium">位置</th>
                    <th className="pb-2 font-medium text-center">当前 / 历史基准</th>
                    <th className="pb-2 font-medium text-center">决策影响</th>
                    <th className="pb-2 font-medium text-center">赛季数据</th>
                    <th className="pb-2 font-medium text-right">身价</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {top_players.map((p: any) => {
                    const dd = Number(p.dynamic_delta || 0);
                    return (
                      <tr key={p.player_id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 font-semibold text-slate-800">{p.name}</td>
                        <td className="py-2.5">
                          <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${posBadgeClass(p.pos)}`}>{p.pos}</span>
                        </td>
                        <td className="py-2.5 text-center tabular-nums">
                          <span className={`font-bold px-1.5 py-0.5 rounded border ${ovrBadgeClass(p.ovr)}`}>{p.ovr}</span>
                          <span className="text-slate-400 ml-1.5">/ {p.base_ovr}</span>
                        </td>
                        <td className="py-2.5 text-center tabular-nums">
                          {Math.abs(dd) >= 0.1 ? (
                            <span className={`px-1.5 py-0.5 rounded-full font-semibold text-[11px] ${dd > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                              {dd > 0 ? '+' : ''}{dd.toFixed(1)}
                            </span>
                          ) : (
                            <span className="text-slate-300">0.0</span>
                          )}
                        </td>
                        <td className="py-2.5 text-center text-slate-600 tabular-nums">
                          {p.season_apps}场 · {p.season_goals}球 {p.season_assists}助
                        </td>
                        <td className="py-2.5 text-right font-semibold text-slate-700 tabular-nums">{fmtEur(p.market_value)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Recent Results */}
          {recent_matches.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <h3 className="text-sm font-bold text-slate-800 mb-3">近期战绩</h3>
              <div className="space-y-2">
                {recent_matches.map((m: any) => {
                  const isHome = m.home_club_id === club.club_id;
                  const myG = isHome ? m.home_goals : m.away_goals;
                  const opG = isHome ? m.away_goals : m.home_goals;
                  const badge = myG > opG ? 'bg-emerald-100 text-emerald-700' : myG < opG ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700';
                  const tag = myG > opG ? '胜' : myG < opG ? '负' : '平';
                  return (
                    <div key={m.match_id} className="flex items-center justify-between text-xs px-3 py-2 rounded-xl bg-slate-50 border border-slate-100">
                      <span className="text-slate-400 tabular-nums w-20">{m.match_date}</span>
                      <span className="text-slate-500 w-20 truncate">{LEAGUE_ZH[m.competition] || m.competition}</span>
                      <span className="flex-1 text-center font-medium text-slate-800">
                        {m.home_name} <strong className="mx-1.5 tabular-nums">{m.home_goals} - {m.away_goals}</strong> {m.away_name}
                      </span>
                      <span className={`w-6 h-6 rounded-full flex items-center justify-center font-bold ${badge}`}>{tag}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right 5 cols: Mini Standings + Manager Inbox */}
        <div className="lg:col-span-5 space-y-5">
          {/* Mini League Table */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-slate-800">{LEAGUE_ZH[club.league_code]} 积分榜前列</h3>
              <button onClick={() => onNavigate('competitions')} className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 cursor-pointer">
                完整积分与赛程 →
              </button>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-slate-100">
                  <th className="pb-2 text-left w-7">#</th>
                  <th className="pb-2 text-left">球队</th>
                  <th className="pb-2 text-center">赛</th>
                  <th className="pb-2 text-center">净胜</th>
                  <th className="pb-2 text-right">积分</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {mini_standings.map((r: any) => {
                  const isMe = r.club_id === club.club_id;
                  return (
                    <tr key={r.club_id} className={isMe ? 'bg-emerald-50/70 font-bold' : 'hover:bg-slate-50'}>
                      <td className="py-2 tabular-nums">
                        <span className={`inline-block w-5 text-center rounded ${r.rank <= 4 ? 'text-emerald-700 font-bold' : 'text-slate-500'}`}>
                          {r.rank}
                        </span>
                      </td>
                      <td className={`py-2 truncate max-w-[140px] ${isMe ? 'text-emerald-800' : 'text-slate-800'}`}>{r.name}</td>
                      <td className="py-2 text-center text-slate-500 tabular-nums">{r.p}</td>
                      <td className="py-2 text-center text-slate-500 tabular-nums">{r.gd > 0 ? `+${r.gd}` : r.gd}</td>
                      <td className="py-2 text-right font-bold text-slate-900 tabular-nums">{r.pts}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Manager Inbox */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
            <h3 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
              <Mail className="w-4 h-4 text-emerald-600" />
              俱乐部收件箱
            </h3>
            <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
              {inbox.map((msg: any) => (
                <div key={msg.msg_id} className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-xs text-slate-900">{msg.title}</span>
                    <span className="text-[10px] text-slate-400 tabular-nums shrink-0">{msg.msg_date}</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1 whitespace-pre-line leading-relaxed">{msg.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

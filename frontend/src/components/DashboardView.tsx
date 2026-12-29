import React, { useState } from 'react';
import { Calendar, Play, FastForward, ArrowUpRight, ArrowDownRight, X, ShieldAlert } from 'lucide-react';
import { boardConfidenceStatus, compLabel, fitnessStatus, fmtEur, fmtFullDateWithWeekday, fmtMatchDateTime, fmtSeason, LEAGUE_ZH, moraleStatus, ovrBadgeClass, posBadgeClass } from '../api';

interface Props {
  data: any;
  gameMode: 'pro' | 'beginner';
  aiReport: any;
  trainingBrief?: any;
  advancing: boolean;
  onAdvance: () => void;
  onStartMatch: (matchId: number) => void;
  onAiPlayMatch: (matchId: number) => void;
  onAiPlayNext: () => void;
  onDismissReport: () => void;
  onDismissTraining?: () => void;
  onSeasonRollover: () => void;
  onResign: () => void;
  onOpenMobility: () => void;
  onInspectClub?: (clubId: number) => void;
  onNavigate: (tab: string, subTab?: string) => void;
}

export const DashboardView: React.FC<Props> = ({
  data,
  gameMode,
  aiReport,
  trainingBrief,
  advancing,
  onAdvance,
  onStartMatch,
  onAiPlayMatch,
  onAiPlayNext,
  onDismissReport,
  onDismissTraining,
  onSeasonRollover,
  onResign,
  onOpenMobility,
  onInspectClub,
  onNavigate,
}) => {
  const [confirmResign, setConfirmResign] = useState(false);
  const { meta, club, my_standing, mini_standings, next_match, upcoming_fixtures, recent_matches, inbox, squad_summary, top_players, season_finished, board, manager_career, poaching_offers } = data;
  const boardConf = Math.round(board?.confidence ?? 68);
  const boardSt = boardConfidenceStatus(boardConf, Boolean(board?.ultimatum));
  const patienceLabel = board?.patience === 'strict' ? '严苛豪门' : board?.patience === 'patient' ? '耐心建队' : '常规考核';
  const season = Number(meta.current_season);
  const curDate = meta.current_date;
  const isBeginner = gameMode === 'beginner';
  const isMatchToday = next_match && next_match.match_date <= curDate;
  const budgetDiffPct = club.hist_base_budget > 0
    ? Math.round(((club.transfer_budget - club.hist_base_budget) / club.hist_base_budget) * 100)
    : 0;

  return (
    <div className="space-y-4">
      {/* Bright Editorial Club Hero Card */}
      <div className="stadium-card-header rounded-2xl p-4 sm:p-5 text-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-slate-200 border-t-[3px] border-t-emerald-600 shadow-2xs">
        <div className="flex items-center gap-3.5">
          {club.logo_url ? (
            <div className="w-14 h-14 rounded-xl bg-slate-50 border border-slate-200/80 p-2 flex items-center justify-center shrink-0">
              <img src={club.logo_url} alt="" className="w-full h-full object-contain" />
            </div>
          ) : (
            <div className="w-14 h-14 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-black text-base shrink-0">
              {club.name.slice(0, 2)}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">{club.name}</h2>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-bold">
                {LEAGUE_ZH[club.league_code]} 第{my_standing?.rank || '-'}
              </span>
              {club.euro_comp && club.euro_comp !== 'NONE' && (
                <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold">
                  {LEAGUE_ZH[club.euro_comp]}
                </span>
              )}
              {isBeginner && (
                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                  新手版 · AI 托管
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-500 mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 tabular-nums">
              <span className="flex items-center gap-1"><Calendar className="w-3 h-3 text-slate-400" /> {fmtFullDateWithWeekday(curDate)}（{fmtSeason(season)} 赛季）</span>
              <span>俱乐部声望 <strong className="text-slate-700">{club.reputation}</strong></span>
            </div>
            <div className="text-[11px] text-slate-600 mt-1.5 flex flex-wrap items-center gap-1.5 tabular-nums">
              <span className="px-2 py-0.5 rounded bg-amber-50/70 border border-amber-200/70 text-amber-900 font-medium">联赛冠军 {club.titles_league || 0}</span>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">欧冠冠军 {club.titles_ucl || 0}</span>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">欧联杯冠军 {club.titles_uel || 0}</span>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">欧协联冠军 {club.titles_uecl || 0}</span>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">国内杯赛冠军 {club.titles_cup || 0}</span>
            </div>
          </div>
        </div>

        <div className="w-full sm:w-auto flex flex-wrap items-center gap-2">
          {season_finished ? (
            <button
              onClick={onSeasonRollover}
              disabled={advancing}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:bg-slate-300 text-white font-bold text-xs transition cursor-pointer shadow-xs"
            >
              {advancing ? '正在生成赛季总结...' : `赛季总结 → 进入 ${fmtSeason(season + 1)}`}
            </button>
          ) : isBeginner ? (
            isMatchToday ? (
              <button
                onClick={() => onAiPlayMatch(next_match.match_id)}
                disabled={advancing}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{advancing ? 'AI 执教比赛中...' : `开始比赛（AI 执教）· ${next_match.home_name} vs ${next_match.away_name}`}</span>
              </button>
            ) : (
              <>
                <button
                  onClick={onAdvance}
                  disabled={advancing}
                  className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <FastForward className="w-3.5 h-3.5" />
                  <span>{advancing ? '备战训练中...' : next_match ? `推进至比赛日（${fmtMatchDateTime(next_match.match_date, next_match.kickoff_time)}）` : '推进至赛季结束'}</span>
                </button>
                {next_match && (
                  <button
                    onClick={onAiPlayNext}
                    disabled={advancing}
                    className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center gap-1 cursor-pointer"
                    title="直接跳过训练日并由 AI 踢完下一场"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    <span>直接比赛</span>
                  </button>
                )}
              </>
            )
          ) : isMatchToday ? (
            <button
              onClick={() => onStartMatch(next_match.match_id)}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>开始比赛 · {next_match.home_name} vs {next_match.away_name}</span>
            </button>
          ) : (
            <button
              onClick={onAdvance}
              disabled={advancing}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
            >
              <FastForward className="w-3.5 h-3.5" />
              <span>{advancing ? '备战训练中...' : next_match ? `推进至比赛日（${fmtMatchDateTime(next_match.match_date, next_match.kickoff_time)}）` : '推进至赛季结束'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Training & Matchday Arrival Brief */}
      {trainingBrief && (
        <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="space-y-0.5">
            <div className="font-bold text-emerald-950 flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">备战完成 · 比赛日</span>
              <span>已推进 {trainingBrief.days_passed} 天至 {fmtFullDateWithWeekday(trainingBrief.arrived_date)}</span>
              {trainingBrief.training_sessions > 0 && (
                <span className="text-emerald-800">· 完成 {trainingBrief.training_sessions} 次周训（{trainingBrief.team_focus}）</span>
              )}
            </div>
            <div className="text-[11px] text-emerald-900/80 flex flex-wrap items-center gap-x-3 gap-y-0.5 tabular-nums">
              <span>全队体能：{trainingBrief.avg_fitness_before}% → <strong>{trainingBrief.avg_fitness_after}%</strong></span>
              {trainingBrief.recovered_players?.length > 0 && (
                <span>伤愈复出：{trainingBrief.recovered_players.join('、')}</span>
              )}
              {trainingBrief.new_offers > 0 && (
                <span className="font-semibold text-amber-800">收到 {trainingBrief.new_offers} 份新转会报价</span>
              )}
              <span className="text-emerald-700">可在开赛前先去「阵容战术」参考对手近期情报并布置阵型</span>
            </div>
          </div>
          {onDismissTraining && (
            <button onClick={onDismissTraining} className="p-1 text-emerald-700 hover:text-emerald-950 cursor-pointer shrink-0">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Active Board Ultimatum Alert Banner (Pro Mode only) */}
      {!isBeginner && board?.ultimatum && (
        <div className="bg-rose-50 border border-rose-200 border-l-4 border-l-rose-600 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-bold text-rose-900">
                董事会最后通牒：剩余 {board.ultimatum.matches_left} 场必须拿到至少 {board.ultimatum.points_needed} 分（已拿 {board.ultimatum.points_earned} 分）
              </div>
              <div className="text-rose-700">
                触发原因：{board.ultimatum.reason} · 若考核失败将被立即解雇
              </div>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-md bg-rose-600 text-white text-[11px] font-bold tabular-nums shrink-0">
            {board.ultimatum.points_earned} / {board.ultimatum.points_needed} 分
          </span>
        </div>
      )}

      {/* Beginner Mode Post-Match AI Report Card */}
      {aiReport && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-bold text-[10px]">AI 完赛战报</span>
              <span className="text-slate-500">
                {compLabel(aiReport.competition, club.league_code, season)} · {aiReport.round_label} · {fmtMatchDateTime(aiReport.match_date, aiReport.kickoff_time)}
              </span>
            </div>
            <button onClick={onDismissReport} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center justify-between bg-slate-50 rounded-lg px-4 py-3">
            <div className={`flex-1 text-right pr-3 text-sm font-bold truncate ${aiReport.player_side === 'home' ? 'text-green-800' : 'text-slate-900'}`}>
              {aiReport.home_name}
            </div>
            <div className="flex flex-col items-center">
              <div className="px-3.5 py-1 rounded-md bg-slate-900 text-white text-base font-black tabular-nums">
                {aiReport.home_goals} - {aiReport.away_goals}
              </div>
              <div className="mt-1 flex flex-wrap items-center justify-center gap-1">
                {aiReport.extra_time && (
                  <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                    加时赛
                  </span>
                )}
                {aiReport.aggregate && (
                  <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold tabular-nums">
                    总比分 {aiReport.aggregate.home} - {aiReport.aggregate.away}
                  </span>
                )}
                {aiReport.penalties && (
                  <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold tabular-nums">
                    点球 {aiReport.penalties.home} - {aiReport.penalties.away}
                  </span>
                )}
              </div>
            </div>
            <div className={`flex-1 text-left pl-3 text-sm font-bold truncate ${aiReport.player_side === 'away' ? 'text-green-800' : 'text-slate-900'}`}>
              {aiReport.away_name}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center text-[11px] tabular-nums bg-slate-50/70 rounded-lg p-2">
            <div>
              <div className="text-slate-400">控球率</div>
              <div className="font-bold text-slate-800">{aiReport.home_poss}% - {aiReport.away_poss}%</div>
            </div>
            <div>
              <div className="text-slate-400">射门</div>
              <div className="font-bold text-slate-800">{aiReport.home_shots} - {aiReport.away_shots}</div>
            </div>
            <div>
              <div className="text-slate-400">预期进球 xG</div>
              <div className="font-bold text-slate-800">{Number(aiReport.home_xg || 0).toFixed(2)} - {Number(aiReport.away_xg || 0).toFixed(2)}</div>
            </div>
          </div>

          {aiReport.scorers?.length > 0 && (
            <div className="text-[11px] text-slate-600 flex flex-wrap gap-x-3 gap-y-1 items-center">
              <span className="font-semibold text-slate-500">进球：</span>
              {aiReport.scorers.map((s: any, idx: number) => (
                <span key={idx} className="inline-flex items-center gap-1 tabular-nums">
                  <span className={`w-1.5 h-1.5 rounded-full ${s.side === 'home' ? 'bg-blue-600' : 'bg-rose-500'}`} />
                  <span>{s.minute}' {s.player_name}</span>
                  <span className="text-[10px] text-slate-400">({s.side === 'home' ? aiReport.home_name : aiReport.away_name})</span>
                </span>
              ))}
            </div>
          )}

          {aiReport.ai_decisions?.length > 0 && (
            <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-600 space-y-0.5">
              <div className="font-semibold text-slate-700">AI 临场决策记录</div>
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                {aiReport.ai_decisions.map((d: string, i: number) => (
                  <span key={i} className="text-slate-500">· {d}</span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2x2 Mobile / 4-col Desktop Editorial KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div onClick={() => onNavigate('finances')} className="cursor-pointer bg-white rounded-xl border border-slate-200/90 border-l-4 border-l-emerald-700 p-3.5 hover:shadow-sm transition">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-semibold text-slate-500">转会预算</span>
            {data.transfer_window && (
              <span
                className={`px-1.5 py-0.2 rounded text-[10px] font-bold whitespace-nowrap ${
                  data.transfer_window.is_open
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                {data.transfer_window.is_open ? `${data.transfer_window.window_name}开放` : '休窗期'}
              </span>
            )}
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums mt-0.5 font-display">{fmtEur(club.transfer_budget)}</div>
          <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1 tabular-nums">
            <span>基准 {fmtEur(club.hist_base_budget)}</span>
            {budgetDiffPct !== 0 && (
              <span className={`font-semibold inline-flex items-center ${budgetDiffPct > 0 ? 'text-green-700' : 'text-red-600'}`}>
                {budgetDiffPct > 0 ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                {budgetDiffPct > 0 ? '+' : ''}{budgetDiffPct}%
              </span>
            )}
          </div>
        </div>

        <div onClick={() => onNavigate('competitions')} className="cursor-pointer bg-white rounded-xl border border-slate-200/90 border-l-4 border-l-slate-900 p-3.5 hover:shadow-sm transition">
          <div className="text-[11px] font-semibold text-slate-500">联赛排名</div>
          <div className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums mt-0.5 font-display">
            第 {my_standing?.rank || '-'} <span className="text-xs font-semibold text-slate-400">/ {my_standing?.pts || 0}分</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
            {my_standing ? `${my_standing.w}胜 ${my_standing.d}平 ${my_standing.l}负` : '未开赛'}
          </div>
        </div>

        <div onClick={() => onNavigate('squad')} className="cursor-pointer bg-white rounded-xl border border-slate-200/90 border-l-4 border-l-sky-700 p-3.5 hover:shadow-sm transition">
          <div className="text-[11px] font-semibold text-slate-500">{isBeginner ? '当前战术 / 首发均分' : '首发 11 人均分'}</div>
          <div className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums mt-0.5 font-display">
            {isBeginner ? `${club.formation || '4-3-3'} · ` : ''}
            {(squad_summary.xi_ovr ?? squad_summary.avg_ovr) ? Number(squad_summary.xi_ovr ?? squad_summary.avg_ovr).toFixed(1) : '-'}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums flex items-center gap-1.5 flex-wrap">
            <span>
              一线队 {squad_summary.total - squad_summary.youth_cnt}人(均分{Number(squad_summary.avg_ovr || 0).toFixed(1)}) · 青训 {squad_summary.youth_cnt}人 · 伤病 {squad_summary.injured_cnt || 0}人
            </span>
            {(squad_summary.expiring_cnt || 0) > 0 && (
              <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-bold">
                合同剩1年 {squad_summary.expiring_cnt}人
              </span>
            )}
          </div>
        </div>

        <div onClick={() => onNavigate(isBeginner ? 'squad' : 'training')} className="cursor-pointer bg-white rounded-xl border border-slate-200/90 border-l-4 border-l-amber-500 p-3.5 hover:shadow-sm transition">
          <div className="text-[11px] font-semibold text-slate-500">全队体力 / 心态</div>
          <div className="text-lg sm:text-xl font-black text-slate-900 tabular-nums mt-0.5 flex items-center gap-1.5 flex-wrap font-display">
            <span className={fitnessStatus(squad_summary.avg_fitness || 95).textCls}>
              {Math.round(squad_summary.avg_fitness || 95)}%
            </span>
            <span className="text-slate-300 font-normal">/</span>
            <span className={`text-xs font-semibold px-1.5 py-0.5 rounded border font-sans ${moraleStatus(squad_summary.avg_morale || 75).badgeCls}`}>
              {Math.round(squad_summary.avg_morale || 75)} {moraleStatus(squad_summary.avg_morale || 75).label}
            </span>
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
            {(squad_summary.tired_cnt > 0 || squad_summary.unhappy_cnt > 0) ? (
              <span className="text-amber-700 font-medium">
                {squad_summary.tired_cnt > 0 ? `${squad_summary.tired_cnt}人疲惫` : ''}
                {squad_summary.tired_cnt > 0 && squad_summary.unhappy_cnt > 0 ? ' · ' : ''}
                {squad_summary.unhappy_cnt > 0 ? `${squad_summary.unhappy_cnt}人心态偏低` : ''}
              </span>
            ) : (
              isBeginner ? 'AI 智能托管训练' : `周薪 ${fmtEur(squad_summary.weekly_wages)}`
            )}
          </div>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 space-y-4">
          {next_match && (
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span className="font-semibold text-slate-700">
                  下一场 · {compLabel(next_match.competition, club.league_code, season)} · {next_match.round_label}
                </span>
                <span className="tabular-nums font-medium text-slate-600">{fmtMatchDateTime(next_match.match_date, next_match.kickoff_time, true)}</span>
              </div>
              <div className="flex items-center justify-between bg-slate-50 rounded-lg px-4 py-3">
                <button
                  type="button"
                  onClick={() => onInspectClub && onInspectClub(next_match.home_club_id)}
                  className={`flex-1 text-right pr-3 font-bold text-sm truncate hover:underline cursor-pointer ${next_match.home_club_id === club.club_id ? 'text-green-800' : 'text-slate-900'}`}
                >
                  {next_match.home_name}
                </button>
                <span className="px-2.5 py-0.5 rounded bg-white border border-slate-200 text-[11px] font-bold text-slate-400">VS</span>
                <button
                  type="button"
                  onClick={() => onInspectClub && onInspectClub(next_match.away_club_id)}
                  className={`flex-1 text-left pl-3 font-bold text-sm truncate hover:underline cursor-pointer ${next_match.away_club_id === club.club_id ? 'text-green-800' : 'text-slate-900'}`}
                >
                  {next_match.away_name}
                </button>
              </div>

              {next_match.opponent_formation && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50/70 border border-slate-100 text-[11px]">
                  <div className="text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>
                      {next_match.opponent_from_last_match ? '对手上场情报' : '对手惯用情报'}：
                      <strong className="text-slate-900">{next_match.opponent_formation}</strong>（{next_match.opponent_style} · 临场可变阵）
                    </span>
                    {next_match.opponent_rank && <span className="text-slate-400">· 第{next_match.opponent_rank}名</span>}
                    {next_match.opponent_avg_ovr && <span className="text-slate-400 tabular-nums">· 首发均分 {next_match.opponent_avg_ovr}</span>}
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    {onInspectClub && next_match.opponent_id && (
                      <button
                        type="button"
                        onClick={() => onInspectClub(next_match.opponent_id)}
                        className="text-slate-600 hover:text-green-700 font-semibold cursor-pointer"
                      >
                        对手概况
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onNavigate('squad')}
                      className="text-green-700 hover:text-green-800 font-semibold cursor-pointer"
                    >
                      赛前侦察/调战术 →
                    </button>
                  </div>
                </div>
              )}

              {/* Upcoming Schedule Preview */}
              {upcoming_fixtures && upcoming_fixtures.length > 1 && (
                <div className="pt-2.5 border-t border-slate-100">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-slate-800">后续赛程</span>
                    <button
                      onClick={() => onNavigate('competitions', 'calendar')}
                      className="text-xs text-green-700 font-medium cursor-pointer"
                    >
                      查看完整赛程 →
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {upcoming_fixtures.slice(1, 6).map((m: any) => {
                      const isHome = m.home_club_id === club.club_id;
                      const oppName = isHome ? m.away_name : m.home_name;
                      return (
                        <div key={m.match_id} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">{fmtMatchDateTime(m.match_date, m.kickoff_time)}</span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium shrink-0">
                              {compLabel(m.competition, club.league_code, season)}
                            </span>
                            <span className="text-[10px] text-slate-400 hidden sm:inline truncate">{m.round_label}</span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className={`text-[10px] px-1.5 py-0.2 rounded font-semibold ${isHome ? 'bg-green-50 text-green-800' : 'bg-slate-100 text-slate-600'}`}>
                              {isHome ? '主场' : '客场'}
                            </span>
                            <button
                              type="button"
                              onClick={() => onInspectClub && onInspectClub(isHome ? m.away_club_id : m.home_club_id)}
                              className="font-semibold text-slate-800 hover:text-green-700 hover:underline truncate max-w-[110px] sm:max-w-[150px] cursor-pointer"
                            >
                              {oppName}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Core Squad */}
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold text-slate-800">核心阵容</h3>
              <button onClick={() => onNavigate('squad')} className="text-xs text-green-700 font-medium cursor-pointer">
                {isBeginner ? '战术与卖人 →' : '全部阵容 →'}
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {top_players.map((p: any) => {
                const dd = Number(p.dynamic_delta || 0);
                return (
                  <div key={p.player_id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold shrink-0 ${posBadgeClass(p.pos)}`}>{p.pos}</span>
                      <span className="font-semibold text-slate-900 truncate">{p.name}</span>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                      <span className="text-[11px] text-slate-400 hidden sm:inline">{p.season_apps}场 {p.season_goals}球 {p.season_assists}助</span>
                      <span className={`font-bold px-1.5 py-0.5 rounded border ${ovrBadgeClass(p.ovr)}`}>{p.ovr}</span>
                      {Math.abs(dd) >= 0.1 && (
                        <span className={`text-[10px] font-semibold ${dd > 0 ? 'text-green-700' : 'text-red-600'}`}>
                          {dd > 0 ? '+' : ''}{dd.toFixed(1)}
                        </span>
                      )}
                      <span className="text-slate-600 font-medium w-14 text-right">{fmtEur(p.market_value)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {recent_matches.length > 0 && (
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <h3 className="text-xs font-bold text-slate-800 mb-2.5">近期赛果</h3>
              <div className="space-y-1.5">
                {recent_matches.map((m: any) => {
                  const isHome = m.home_club_id === club.club_id;
                  const myG = isHome ? m.home_goals : m.away_goals;
                  const opG = isHome ? m.away_goals : m.home_goals;
                  const myP = m.penalties ? (isHome ? m.penalties.home : m.penalties.away) : 0;
                  const opP = m.penalties ? (isHome ? m.penalties.away : m.penalties.home) : 0;
                  const won = m.penalties ? myP > opP : myG > opG;
                  const lost = m.penalties ? myP < opP : myG < opG;
                  const cls = won ? 'bg-green-100 text-green-800' : lost ? 'bg-red-100 text-red-700' : 'bg-slate-200 text-slate-700';
                  const tag = won ? '胜' : lost ? '负' : '平';
                  return (
                    <div key={m.match_id} className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-lg bg-slate-50">
                      <span className="text-[11px] text-slate-400 tabular-nums hidden sm:inline w-28 shrink-0">{fmtMatchDateTime(m.match_date, m.kickoff_time)}</span>
                      <span className="flex-1 text-center font-medium text-slate-800 truncate">
                        {m.home_name} <strong className="mx-1.5 tabular-nums">{m.home_goals}-{m.away_goals}</strong>
                        {m.extra_time && <span className="text-[10px] text-emerald-700 font-bold mr-1">(加时)</span>}
                        {m.penalties && <span className="text-[10px] text-amber-700 font-bold mr-1">(点{m.penalties.home}-{m.penalties.away})</span>}
                        {m.away_name}
                      </span>
                      <span className={`w-5 h-5 rounded flex items-center justify-center text-[10px] font-bold shrink-0 ${cls}`}>{tag}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-4">
          {/* Board Confidence & Season Objectives Card (Pro Mode only) */}
          {!isBeginner && board && (
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-bold text-slate-800">董事会评估与帅位</h3>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">{patienceLabel}</span>
                </div>
                <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${boardSt.badgeCls}`}>
                  {boardSt.label} · {boardConf}/100
                </span>
              </div>

              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div className={`h-full rounded-full transition-all ${boardSt.barCls}`} style={{ width: `${boardConf}%` }} />
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px] bg-slate-50 rounded-lg p-2.5">
                <div>
                  <div className="text-slate-400">联赛目标</div>
                  <div className="font-semibold text-slate-800 mt-0.5">{board.objective?.label || '稳居联赛中游'}</div>
                </div>
                <div>
                  <div className="text-slate-400">欧战/杯赛预期</div>
                  <div className="font-semibold text-slate-800 mt-0.5">{board.objective?.euro_goal || '专注国内赛事'}</div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-600 truncate">{board.last_note}</span>
                {board.recent_results?.length > 0 && (
                  <div className="flex items-center gap-1 shrink-0">
                    {board.recent_results.slice(0, 5).map((r: string, i: number) => (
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
                )}
              </div>

              {poaching_offers?.length > 0 && (
                <button
                  onClick={onOpenMobility}
                  className="w-full px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 hover:bg-emerald-100/70 text-emerald-900 text-xs font-semibold flex items-center justify-between gap-2 transition cursor-pointer"
                >
                  <span className="truncate">
                    收到 {poaching_offers.length} 份挖角邀约：{poaching_offers[0].club_name}（预算 {fmtEur(poaching_offers[0].transfer_budget)}）
                  </span>
                  <span className="text-emerald-700 shrink-0">查看 →</span>
                </button>
              )}

              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums">
                <span>
                  主帅声望 <strong className="text-slate-800">{manager_career?.reputation || 68}</strong>
                  {' · '}
                  生涯 {manager_career?.total_wins || 0}胜{manager_career?.total_draws || 0}平{manager_career?.total_losses || 0}负
                </span>
                <div className="flex items-center gap-2.5">
                  <button
                    onClick={onOpenMobility}
                    className="text-green-700 hover:text-green-800 font-semibold cursor-pointer"
                  >
                    换东家 / 跳槽
                  </button>
                  {!confirmResign ? (
                    <button
                      onClick={() => setConfirmResign(true)}
                      className="text-slate-400 hover:text-rose-600 font-medium cursor-pointer"
                    >
                      主动辞职
                    </button>
                  ) : (
                    <span className="flex items-center gap-1.5">
                      <button
                        onClick={() => { setConfirmResign(false); onResign(); }}
                        className="px-2 py-0.5 rounded bg-rose-600 text-white font-semibold cursor-pointer"
                      >
                        确认辞职
                      </button>
                      <button
                        onClick={() => setConfirmResign(false)}
                        className="text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        取消
                      </button>
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Mini League Table */}
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-xs font-bold text-slate-800">{LEAGUE_ZH[club.league_code]} 积分榜</h3>
              <button onClick={() => onNavigate('competitions')} className="text-xs text-green-700 font-medium cursor-pointer">
                完整榜单 →
              </button>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-slate-100 text-[11px]">
                  <th className="pb-1.5 text-left w-6">#</th>
                  <th className="pb-1.5 text-left">球队</th>
                  <th className="pb-1.5 text-center">赛</th>
                  <th className="pb-1.5 text-center">净胜</th>
                  <th className="pb-1.5 text-right">积分</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {mini_standings.map((r: any) => {
                  const isMe = r.club_id === club.club_id;
                  return (
                    <tr key={r.club_id} className={isMe ? 'bg-green-50/70 font-bold' : 'hover:bg-slate-50'}>
                      <td className="py-1.5 tabular-nums text-slate-500">{r.rank}</td>
                      <td className={`py-1.5 truncate max-w-[140px] ${isMe ? 'text-green-800' : 'text-slate-800'}`}>
                        <button
                          type="button"
                          onClick={() => onInspectClub && onInspectClub(r.club_id)}
                          className="hover:text-green-700 hover:underline text-left truncate max-w-full cursor-pointer"
                        >
                          {r.name}
                        </button>
                      </td>
                      <td className="py-1.5 text-center text-slate-500 tabular-nums">{r.p}</td>
                      <td className="py-1.5 text-center text-slate-500 tabular-nums">{r.gd > 0 ? `+${r.gd}` : r.gd}</td>
                      <td className="py-1.5 text-right font-bold text-slate-900 tabular-nums">{r.pts}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Club News / Inbox */}
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <h3 className="text-xs font-bold text-slate-800 mb-2.5">俱乐部消息</h3>
            <div className="space-y-2 max-h-[300px] overflow-y-auto">
              {inbox.map((msg: any) => (
                <div key={msg.msg_id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-xs text-slate-900">{msg.title.replace(/^[^\u4e00-\u9fa5A-Za-z0-9]+/, '')}</span>
                    <span className="text-[10px] text-slate-400 tabular-nums shrink-0">{msg.msg_date}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1 whitespace-pre-line leading-relaxed">{msg.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

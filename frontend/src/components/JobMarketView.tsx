import React, { useState } from 'react';
import { Briefcase, Calendar, FastForward, Award, CheckCircle2 } from 'lucide-react';
import { api, fmtEur, fmtSeason, LEAGUE_ZH } from '../api';

interface Props {
  saveId: string;
  dash: any;
  onAcceptedJob: () => Promise<void>;
  onSeasonRollover: () => Promise<void>;
  onInspectClub?: (clubId: number) => void;
}

export const JobMarketView: React.FC<Props> = ({ saveId, dash, onAcceptedJob, onSeasonRollover, onInspectClub }) => {
  const [busy, setBusy] = useState(false);
  const [acceptingId, setAcceptingId] = useState<number | null>(null);
  const [msg, setMsg] = useState('');

  const board = dash.board || {};
  const career = dash.manager_career || {};
  const offers: any[] = dash.job_offers || [];
  const season = Number(dash.meta.current_season);
  const curDate = dash.meta.current_date;
  const seasonFinished = Boolean(dash.season_finished);
  const totalTrophies =
    (career.trophies_league || 0) +
    (career.trophies_ucl || 0) +
    (career.trophies_uel || 0) +
    (career.trophies_uecl || 0) +
    (career.trophies_cup || 0);
  const winRate = career.total_matches > 0 ? Math.round((career.total_wins / career.total_matches) * 100) : 0;

  const handleWaitTwoWeeks = async () => {
    setBusy(true);
    setMsg('');
    try {
      const res = await api.advanceUnemployed(saveId, 14);
      setMsg(res.status === 'season_finished' ? '本赛季已结束，可进入新赛季接收夏窗新邀约。' : `已推进至 ${res.current_date}，执教邀约列表已更新。`);
      await onAcceptedJob();
    } catch (e: any) {
      setMsg(e.message || '推进失败');
    } finally {
      setBusy(false);
    }
  };

  const handleAccept = async (clubId: number) => {
    setAcceptingId(clubId);
    setMsg('');
    try {
      await api.acceptJobOffer(saveId, clubId);
      await onAcceptedJob();
    } catch (e: any) {
      setMsg(e.message || '签约失败');
    } finally {
      setAcceptingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Departure / Sacking Banner */}
      <div className={`bg-white rounded-xl border p-4 sm:p-5 space-y-3 ${board.sacked ? 'border-rose-200 border-l-4 border-l-rose-600' : 'border-slate-200 border-l-4 border-l-slate-700'}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${board.sacked ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-800'}`}>
                {board.sacked ? '官方解雇公告' : '自由主帅市场'}
              </span>
              <span className="text-xs text-slate-500 tabular-nums flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" /> {curDate}（{fmtSeason(season)} 赛季）
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              {board.sacked ? `你已被解除主教练职务，进入主帅再就业市场` : `你已离任，正在评估新东家执教邀约`}
            </h2>
            {board.sack_reason && (
              <p className="text-xs text-slate-600 leading-relaxed">{board.sack_reason}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {seasonFinished ? (
              <button
                onClick={onSeasonRollover}
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-xs font-semibold cursor-pointer"
              >
                进入 {fmtSeason(season + 1)} 新赛季（刷新夏窗邀约）
              </button>
            ) : (
              <button
                onClick={handleWaitTwoWeeks}
                disabled={busy}
                className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <FastForward className="w-3.5 h-3.5" />
                <span>{busy ? '推进中...' : '等待 14 天刷新邀约'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Career Stats Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2 border-t border-slate-100 text-xs tabular-nums">
          <div className="bg-slate-50 rounded-lg p-2.5">
            <div className="text-[11px] text-slate-500">主帅声望</div>
            <div className="text-base font-bold text-slate-900">{career.reputation || 68}</div>
          </div>
          <div className="bg-slate-50 rounded-lg p-2.5">
            <div className="text-[11px] text-slate-500">执教总战绩</div>
            <div className="text-sm font-bold text-slate-900">
              {career.total_wins || 0}胜 {career.total_draws || 0}平 {career.total_losses || 0}负
            </div>
          </div>
          <div className="bg-slate-50 rounded-lg p-2.5">
            <div className="text-[11px] text-slate-500">生涯胜率</div>
            <div className="text-base font-bold text-green-700">{winRate}%</div>
          </div>
          <div className="bg-slate-50 rounded-lg p-2.5">
            <div className="text-[11px] text-slate-500">生涯冠军</div>
            <div className="text-base font-bold text-slate-900">{totalTrophies} 座</div>
          </div>
          <div className="bg-slate-50 rounded-lg p-2.5">
            <div className="text-[11px] text-slate-500">下课 / 离任次数</div>
            <div className="text-base font-bold text-slate-700">
              {career.times_sacked || 0} / {career.resignations || 0}
            </div>
          </div>
        </div>
      </div>

      {msg && (
        <div className="bg-white border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs text-slate-700">
          {msg}
        </div>
      )}

      {/* Available Club Offers */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <Briefcase className="w-4 h-4 text-green-700" />
            <span>可接手俱乐部邀约（根据你的声望 {career.reputation || 68} 匹配）</span>
          </h3>
          <span className="text-[11px] text-slate-500">世界时间线与全部球员历史数据保持连续</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {offers.map((o: any) => (
            <div key={o.club_id} className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-3 hover:border-green-600 transition">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {o.logo_url ? (
                      <img src={o.logo_url} alt="" className="w-9 h-9 object-contain shrink-0" />
                    ) : (
                      <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center text-xs font-bold text-slate-700 shrink-0">
                        {o.club_name.slice(0, 2)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onInspectClub && onInspectClub(o.club_id)}
                        className="font-bold text-sm text-slate-900 hover:text-green-700 hover:underline truncate block text-left cursor-pointer"
                      >
                        {o.club_name}
                      </button>
                      <div className="text-[11px] text-slate-500">
                        {LEAGUE_ZH[o.league_code] || o.league_code} · 声望 {o.reputation}
                      </div>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-green-50 border border-green-200 text-green-800 text-[10px] font-bold shrink-0">
                    {o.offer_tag}
                  </span>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">{o.pitch}</p>

                <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-lg p-2 text-[11px] tabular-nums">
                  <div>
                    <div className="text-slate-400">当前排名</div>
                    <div className="font-bold text-slate-900">
                      {o.played_games > 0 ? `第 ${o.current_rank} / ${o.total_teams}` : '未开赛'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">阵容均分</div>
                    <div className="font-bold text-slate-900">{o.avg_ovr}</div>
                  </div>
                  <div>
                    <div className="text-slate-400">转会预算</div>
                    <div className="font-bold text-green-700">{fmtEur(o.transfer_budget)}</div>
                  </div>
                </div>

                <div className="text-[11px] text-slate-500">
                  赛季目标：<strong className="text-slate-800">{o.objective_label}</strong>
                </div>
              </div>

              <button
                onClick={() => handleAccept(o.club_id)}
                disabled={acceptingId !== null || busy}
                className="w-full py-2 rounded-lg bg-green-700 hover:bg-green-800 disabled:bg-slate-300 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{acceptingId === o.club_id ? '签约入主中...' : `接受 ${o.club_name} 执教邀约`}</span>
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Managerial Career History */}
      {career.history?.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <h3 className="text-xs font-bold text-slate-800 mb-2.5 flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-slate-600" />
            <span>个人执教履历</span>
          </h3>
          <div className="divide-y divide-slate-100 text-xs">
            {career.history.map((h: any, idx: number) => (
              <div key={idx} className="py-2 flex flex-wrap items-center justify-between gap-2 tabular-nums">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900">{h.club_name}</span>
                  <span className="text-[11px] text-slate-400">
                    {LEAGUE_ZH[h.league_code] || h.league_code} · {fmtSeason(h.from_season)}–{fmtSeason(h.to_season)}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-slate-600">{h.wins}胜 {h.draws}平 {h.losses}负</span>
                  {h.trophies > 0 && <span className="text-green-700 font-semibold">{h.trophies} 冠</span>}
                  <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                    h.status === '解雇下课' ? 'bg-rose-50 text-rose-700' : h.status === '执教中' ? 'bg-green-50 text-green-800' : 'bg-slate-100 text-slate-600'
                  }`}>
                    {h.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

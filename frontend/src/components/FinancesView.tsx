import React, { useEffect, useState } from 'react';
import { Wallet, TrendingUp, TrendingDown, Building2, Tv, Ticket, Users, Globe } from 'lucide-react';
import { api, fmtEur, fmtSeason, LEAGUE_ZH } from '../api';

interface Props {
  saveId: string;
  onInspectClub?: (clubId: number) => void;
}

export const FinancesView: React.FC<Props> = ({ saveId, onInspectClub }) => {
  const [data, setData] = useState<any>(null);
  const [lgFilter, setLgFilter] = useState<string>('ALL');

  useEffect(() => {
    api.getFinances(saveId).then(setData);
  }, [saveId]);

  if (!data) return <div className="py-16 text-center text-sm text-slate-400">正在加载俱乐部财务报表...</div>;

  const { club, weekly_wages, loan_wages_saved, annual_wages, top_earners, history, club_rankings } = data;
  const diff = club.transfer_budget - club.hist_base_budget;
  const diffPct = club.hist_base_budget > 0 ? Math.round((diff / club.hist_base_budget) * 100) : 0;
  const maxBar = Math.max(1, ...history.map((h: any) => Math.max(h.transfer_budget, h.hist_base_budget)));
  const filteredClubs = (club_rankings || []).filter((c: any) =>
    lgFilter === 'ALL' ? true : lgFilter === 'TIER2' ? ['GB2', 'ES2', 'IT2', 'L2', 'FR2'].includes(c.league_code) : c.league_code === lgFilter
  );

  return (
    <div className="space-y-4">
      {/* Dynamic vs Historical Overview */}
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-emerald-700" />
            <h2 className="text-sm font-bold text-slate-900">俱乐部财政 · {club.name}</h2>
          </div>
          <div className={`px-2.5 py-1 rounded-lg border text-xs font-bold flex items-center gap-1 tabular-nums ${
            diff >= 0 ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}>
            {diff >= 0 ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
            较历史同年 {diff >= 0 ? '+' : ''}{fmtEur(diff)} ({diffPct >= 0 ? '+' : ''}{diffPct}%)
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5 mt-4">
          <div className="rounded-lg bg-emerald-50/60 border border-emerald-200 p-3">
            <div className="text-[11px] text-emerald-800 font-medium">可用转会预算</div>
            <div className="text-lg sm:text-xl font-extrabold text-emerald-700 tabular-nums mt-0.5">{fmtEur(club.transfer_budget)}</div>
            <div className="text-[10px] text-emerald-700/75 mt-1 tabular-nums">历史同年 {fmtEur(club.hist_base_budget)}</div>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
            <div className="text-[11px] text-slate-500 font-medium">现金余额</div>
            <div className="text-lg sm:text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">{fmtEur(club.balance)}</div>
            <div className="text-[10px] text-slate-500 mt-1 tabular-nums">净转会 {fmtEur(club.season_transfer_income - club.season_transfer_spend)}</div>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
            <div className="text-[11px] text-slate-500 font-medium">周薪支出</div>
            <div className="text-lg sm:text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">{fmtEur(weekly_wages)}</div>
            <div className="text-[10px] text-slate-500 mt-1 tabular-nums truncate">
              上限 {fmtEur(club.wage_budget_weekly)} · 年薪 {fmtEur(annual_wages)}
              {loan_wages_saved > 0 ? ` · 省${fmtEur(loan_wages_saved)}` : ''}
            </div>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
            <div className="text-[11px] text-slate-500 font-medium">俱乐部声望</div>
            <div className="text-lg sm:text-xl font-extrabold text-slate-900 tabular-nums mt-0.5">{club.reputation} <span className="text-xs font-normal text-slate-400">/ 99</span></div>
            <div className="text-[10px] text-slate-500 mt-1 truncate">{LEAGUE_ZH[club.league_code]} · 奖金 {fmtEur(club.season_prize_money)}</div>
          </div>
        </div>
      </div>

      {/* Revenue Pillars + Top Wage Earners */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">年度收入结构</h3>
          {[
            { icon: Tv, label: '联赛转播分成', val: club.tv_revenue, color: 'text-blue-700 bg-blue-50' },
            { icon: Building2, label: '商业与球衣赞助', val: club.commercial_revenue, color: 'text-emerald-700 bg-emerald-50' },
            { icon: Ticket, label: '比赛日门票收入', val: club.matchday_revenue, color: 'text-amber-700 bg-amber-50' },
          ].map((r, i) => (
            <div key={i} className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${r.color}`}>
                  <r.icon className="w-4 h-4" />
                </div>
                <span className="text-xs font-medium text-slate-700">{r.label}</span>
              </div>
              <span className="text-sm font-extrabold text-slate-900 tabular-nums">{fmtEur(r.val)}</span>
            </div>
          ))}

          {/* Multi-season Budget Comparison */}
          <div className="pt-3 border-t border-slate-100">
            <h4 className="text-xs font-bold text-slate-700 mb-2.5">各赛季预算走势（实际 vs 历史）</h4>
            <div className="space-y-2.5">
              {history.map((h: any) => (
                <div key={h.season} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] tabular-nums">
                    <span className="font-semibold text-slate-700">
                      {fmtSeason(h.season)} {LEAGUE_ZH[h.league_code] || h.league_code}
                    </span>
                    <span className="text-emerald-700 font-bold">
                      {fmtEur(h.transfer_budget)} <span className="text-slate-400 font-normal">/ 史 {fmtEur(h.hist_base_budget)}</span>
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden flex">
                    <div
                      className="bg-emerald-600 h-full rounded-full"
                      style={{ width: `${Math.max(4, Math.round((h.transfer_budget / maxBar) * 100))}%` }}
                    />
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden flex">
                    <div
                      className="bg-slate-400 h-full rounded-full"
                      style={{ width: `${Math.max(4, Math.round((h.hist_base_budget / maxBar) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Top Wage Earners */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-700" />
            <h3 className="text-sm font-bold text-slate-900">队内周薪排行 TOP 10</h3>
          </div>

          {/* Mobile list */}
          <div className="md:hidden divide-y divide-slate-100">
            {top_earners.map((p: any) => (
              <div key={p.player_id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 truncate">{p.name}</div>
                  <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                    {p.pos} · 能力 {p.ovr} · 合同至 {p.contract_until}
                  </div>
                </div>
                <div className="text-right tabular-nums shrink-0">
                  <div className="font-bold text-emerald-700">{fmtEur(p.wage)}/周</div>
                  <div className="text-[10px] text-slate-400">身价 {fmtEur(p.market_value)}</div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block p-4 pt-2">
            <table className="w-full text-xs">
              <thead className="text-slate-400 border-b border-slate-100">
                <tr>
                  <th className="py-2 text-left">球员</th>
                  <th className="py-2 text-center">位置</th>
                  <th className="py-2 text-center">能力</th>
                  <th className="py-2 text-center">合同</th>
                  <th className="py-2 text-right">身价</th>
                  <th className="py-2 text-right">周薪</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {top_earners.map((p: any) => (
                  <tr key={p.player_id} className="hover:bg-slate-50">
                    <td className="py-2.5 font-semibold text-slate-900">{p.name}</td>
                    <td className="py-2.5 text-center text-slate-500">{p.pos}</td>
                    <td className="py-2.5 text-center font-bold text-slate-800 tabular-nums">{p.ovr}</td>
                    <td className="py-2.5 text-center text-slate-500 tabular-nums">{p.contract_until}</td>
                    <td className="py-2.5 text-right text-slate-600 tabular-nums">{fmtEur(p.market_value)}</td>
                    <td className="py-2.5 text-right font-bold text-emerald-700 tabular-nums">{fmtEur(p.wage)}/周</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Global Dynamic Finance Leaderboard */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Globe className="w-4 h-4 text-emerald-700" />
            全欧俱乐部财政榜（{filteredClubs.length} 队）
          </h3>
          <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-0.5">
            {[
              { id: 'ALL', label: '全部' },
              { id: 'GB1', label: '英超' },
              { id: 'ES1', label: '西甲' },
              { id: 'IT1', label: '意甲' },
              { id: 'L1', label: '德甲' },
              { id: 'FR1', label: '法甲' },
              { id: 'TIER2', label: '次级' },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setLgFilter(f.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition shrink-0 ${
                  lgFilter === f.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Mobile List */}
        <div className="md:hidden divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
          {filteredClubs.slice(0, 60).map((c: any, idx: number) => {
            const isMe = c.club_id === club.club_id;
            return (
              <div key={c.club_id} className={`px-4 py-2.5 flex items-center justify-between gap-2 text-xs ${isMe ? 'bg-emerald-50/70' : ''}`}>
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-5 text-center text-slate-400 tabular-nums shrink-0">{idx + 1}</span>
                  <div className="min-w-0">
                    <div className={`font-semibold truncate ${isMe ? 'text-emerald-800' : 'text-slate-900'}`}>
                      <button type="button" onClick={() => onInspectClub && onInspectClub(c.club_id)} className="hover:text-emerald-700 hover:underline cursor-pointer">
                        {c.name}
                      </button>
                      {c.titles_ucl > 0 && <span className="ml-1 text-[10px] text-indigo-700 font-bold">欧冠×{c.titles_ucl}</span>}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {LEAGUE_ZH[c.league_code] || c.league_code} · 声望 {c.reputation}
                    </div>
                  </div>
                </div>
                <div className="text-right tabular-nums shrink-0">
                  <div className="font-bold text-emerald-700">{fmtEur(c.transfer_budget)}</div>
                  <div className="text-[10px]">
                    {c.divergence_pct !== 0 ? (
                      <span className={c.divergence_pct > 0 ? 'text-emerald-700 font-semibold' : 'text-rose-600 font-semibold'}>
                        {c.divergence_pct > 0 ? '+' : ''}{c.divergence_pct}%
                      </span>
                    ) : (
                      <span className="text-slate-400">基准 {fmtEur(c.hist_base_budget)}</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto max-h-[380px] overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-100 sticky top-0">
              <tr>
                <th className="py-2.5 px-4 text-center w-10">#</th>
                <th className="py-2.5 px-3 text-left">俱乐部</th>
                <th className="py-2.5 px-2 text-center">联赛</th>
                <th className="py-2.5 px-2 text-center">声望</th>
                <th className="py-2.5 px-2 text-right">动态预算</th>
                <th className="py-2.5 px-2 text-right">历史基准</th>
                <th className="py-2.5 px-4 text-right">偏离</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredClubs.slice(0, 60).map((c: any, idx: number) => {
                const isMe = c.club_id === club.club_id;
                return (
                  <tr key={c.club_id} className={isMe ? 'bg-emerald-50/70 font-bold' : 'hover:bg-slate-50'}>
                    <td className="py-2 px-4 text-center text-slate-400 tabular-nums">{idx + 1}</td>
                    <td className={`py-2 px-3 ${isMe ? 'text-emerald-800' : 'text-slate-900 font-medium'}`}>
                      <button type="button" onClick={() => onInspectClub && onInspectClub(c.club_id)} className="hover:text-emerald-700 hover:underline cursor-pointer">
                        {c.name}
                      </button>
                      {c.titles_ucl > 0 && <span className="ml-1.5 text-[10px] text-indigo-700 font-bold">欧冠×{c.titles_ucl}</span>}
                    </td>
                    <td className="py-2 px-2 text-center text-slate-500">{LEAGUE_ZH[c.league_code] || c.league_code}</td>
                    <td className="py-2 px-2 text-center tabular-nums text-slate-700">{c.reputation}</td>
                    <td className="py-2 px-2 text-right font-bold text-emerald-700 tabular-nums">{fmtEur(c.transfer_budget)}</td>
                    <td className="py-2 px-2 text-right text-slate-400 tabular-nums">{fmtEur(c.hist_base_budget)}</td>
                    <td className="py-2 px-4 text-right tabular-nums">
                      {c.divergence_pct !== 0 ? (
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${c.divergence_pct > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                          {c.divergence_pct > 0 ? '+' : ''}{c.divergence_pct}%
                        </span>
                      ) : (
                        <span className="text-slate-300">0%</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

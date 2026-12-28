import React, { useEffect, useState } from 'react';
import { Wallet, TrendingUp, TrendingDown, Building2, Tv, Ticket, Users, Globe } from 'lucide-react';
import { api, fmtEur, fmtSeason, LEAGUE_ZH } from '../api';

interface Props {
  saveId: string;
}

export const FinancesView: React.FC<Props> = ({ saveId }) => {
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
    <div className="space-y-5">
      {/* Hero Dynamic vs Historical Comparison */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Wallet className="w-5 h-5 text-emerald-600" />
              动态俱乐部财政中心 · {club.name}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              本规则对<strong>五大联赛及次级联赛全部 200+ 支俱乐部通用</strong>：每支球队开局锚定当年真实历史预算，此后完全随升级/降级、联赛名次、欧冠征程、商业声望与转会/租借收支动态演化！
            </p>
          </div>
          <div className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 tabular-nums ${
            diff >= 0 ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}>
            {diff >= 0 ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
            对比历史同年：{diff >= 0 ? '+' : ''}{fmtEur(diff)} ({diffPct >= 0 ? '+' : ''}{diffPct}%)
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-5">
          <div className="rounded-xl bg-emerald-50/60 border border-emerald-200 p-4">
            <div className="text-xs text-emerald-800 font-medium">当前可用转会预算</div>
            <div className="text-2xl font-extrabold text-emerald-700 tabular-nums mt-1">{fmtEur(club.transfer_budget)}</div>
            <div className="text-[11px] text-emerald-700/70 mt-1 tabular-nums">历史同年基准：{fmtEur(club.hist_base_budget)}</div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
            <div className="text-xs text-slate-500 font-medium">俱乐部现金余额</div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1">{fmtEur(club.balance)}</div>
            <div className="text-[11px] text-slate-500 mt-1 tabular-nums">本季净转会：{fmtEur(club.season_transfer_income - club.season_transfer_spend)}</div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
            <div className="text-xs text-slate-500 font-medium">实际周薪支出 / 预算上限</div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1">{fmtEur(weekly_wages)}</div>
            <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
              预算 {fmtEur(club.wage_budget_weekly)}/周 · 年薪 {fmtEur(annual_wages)}
              {loan_wages_saved > 0 ? ` · 外租省薪 ${fmtEur(loan_wages_saved)}/周` : ''}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
            <div className="text-xs text-slate-500 font-medium">俱乐部声望 / 赛事级别</div>
            <div className="text-2xl font-extrabold text-indigo-700 tabular-nums mt-1">{club.reputation} <span className="text-xs font-normal text-slate-400">/ 99</span></div>
            <div className="text-[11px] text-slate-500 mt-1">{LEAGUE_ZH[club.league_code]} · 本季奖金 {fmtEur(club.season_prize_money)}</div>
          </div>
        </div>
      </div>

      {/* Revenue Pillars + Historical Trajectory */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
          <h3 className="text-sm font-bold text-slate-900 mb-2">年度核心收入结构</h3>
          {[
            { icon: Tv, label: '联赛转播分成（降级将暴跌 ~65%）', val: club.tv_revenue, color: 'text-blue-600 bg-blue-50' },
            { icon: Building2, label: '商业与球衣赞助（随声望与欧冠战绩动态变化）', val: club.commercial_revenue, color: 'text-emerald-600 bg-emerald-50' },
            { icon: Ticket, label: '主场比赛日门票收入', val: club.matchday_revenue, color: 'text-amber-600 bg-amber-50' },
          ].map((r, i) => (
            <div key={i} className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 border border-slate-100">
              <div className="flex items-center gap-3">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${r.color}`}>
                  <r.icon className="w-4 h-4" />
                </div>
                <span className="text-xs font-medium text-slate-700 max-w-[200px]">{r.label}</span>
              </div>
              <span className="text-sm font-extrabold text-slate-900 tabular-nums">{fmtEur(r.val)}</span>
            </div>
          ))}

          {/* Multi-season Budget Comparison */}
          <div className="pt-3 border-t border-slate-100">
            <h4 className="text-xs font-bold text-slate-700 mb-3">各赛季转会预算对比（动态实际 vs 历史基准）</h4>
            <div className="space-y-2.5">
              {history.map((h: any) => (
                <div key={h.season} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] tabular-nums">
                    <span className="font-semibold text-slate-700">
                      {fmtSeason(h.season)} ({LEAGUE_ZH[h.league_code] || h.league_code})
                    </span>
                    <span className="text-emerald-700 font-bold">
                      {fmtEur(h.transfer_budget)} <span className="text-slate-400 font-normal">/ 史 {fmtEur(h.hist_base_budget)}</span>
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden flex">
                    <div
                      className="bg-emerald-500 h-full rounded-full"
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
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-600" />
            队内薪资排行 TOP 10
          </h3>
          <table className="w-full text-xs">
            <thead className="text-slate-400 border-b border-slate-100">
              <tr>
                <th className="py-2 text-left">球员</th>
                <th className="py-2 text-center">位置</th>
                <th className="py-2 text-center">能力</th>
                <th className="py-2 text-center">合同到期</th>
                <th className="py-2 text-right">当前身价</th>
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

      {/* Universal Global Dynamic Finance Table (ALL Big 5 + 2nd tier clubs!) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Globe className="w-4 h-4 text-emerald-600" />
              欧洲全部俱乐部实时动态财政榜（{filteredClubs.length} 支球队）
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              任意球队夺冠/进欧冠/升级都会在此预算飙升，任意豪门降级都会预算暴跌，全部动态对比其真实历史同年基准
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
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
                onClick={() => setLgFilter(f.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition ${
                  lgFilter === f.id ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-100 sticky top-0">
              <tr>
                <th className="py-2.5 px-4 text-center w-10">#</th>
                <th className="py-2.5 px-3 text-left">俱乐部</th>
                <th className="py-2.5 px-2 text-center">所在联赛</th>
                <th className="py-2.5 px-2 text-center">声望</th>
                <th className="py-2.5 px-2 text-right">当前动态预算</th>
                <th className="py-2.5 px-2 text-right">历史同年基准</th>
                <th className="py-2.5 px-4 text-right">动态偏离</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredClubs.slice(0, 60).map((c: any, idx: number) => {
                const isMe = c.club_id === club.club_id;
                return (
                  <tr key={c.club_id} className={isMe ? 'bg-emerald-50/70 font-bold' : 'hover:bg-slate-50'}>
                    <td className="py-2 px-4 text-center text-slate-400 tabular-nums">{idx + 1}</td>
                    <td className={`py-2 px-3 ${isMe ? 'text-emerald-800' : 'text-slate-900 font-medium'}`}>
                      {c.name}
                      {c.titles_ucl > 0 && <span className="ml-1.5 text-[10px] text-indigo-600 font-bold">🏆×{c.titles_ucl}</span>}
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

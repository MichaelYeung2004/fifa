import React, { useEffect, useState } from 'react';
import { Search, Sparkles, Handshake, History, Check, X, AlertCircle, Wallet } from 'lucide-react';
import { api, fmtEur, LEAGUE_ZH, ovrBadgeClass, posBadgeClass } from '../api';

interface Props {
  saveId: string;
  onRefreshGlobal: () => void;
}

const POS_LIST = ['', 'GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST'];

export const TransferMarketView: React.FC<Props> = ({ saveId, onRefreshGlobal }) => {
  const [subTab, setSubTab] = useState<'search' | 'offers' | 'history'>('search');
  const [q, setQ] = useState('');
  const [pos, setPos] = useState('');
  const [minOvr, setMinOvr] = useState(0);
  const [maxAge, setMaxAge] = useState(45);
  const [league, setLeague] = useState('');
  const [onlyYouth, setOnlyYouth] = useState(false);
  const [onlyWonderkids, setOnlyWonderkids] = useState(false);
  const [sortBy, setSortBy] = useState('ovr');
  const [page, setPage] = useState(1);

  const [results, setResults] = useState<any>({ total: 0, players: [], club_budget: {} });
  const [offersData, setOffersData] = useState<any>({ offers: [], history: [] });
  const [loading, setLoading] = useState(false);

  // Negotiation Modal (Permanent Transfer OR Loan Deal)
  const [target, setTarget] = useState<any>(null);
  const [dealMode, setDealMode] = useState<'buy' | 'loan'>('buy');
  const [bidFee, setBidFee] = useState<number>(0);
  const [loanFee, setLoanFee] = useState<number>(0);
  const [wageShare, setWageShare] = useState<number>(0.8);
  const [includeBuyOpt, setIncludeBuyOpt] = useState<boolean>(true);
  const [buyOptionFee, setBuyOptionFee] = useState<number>(0);
  const [bidFeedback, setBidFeedback] = useState<{ ok?: boolean; text: string; counter?: number } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const runSearch = async (targetPage = 1) => {
    setLoading(true);
    try {
      const r = await api.searchTransfers(saveId, {
        q,
        pos,
        min_ovr: minOvr,
        max_age: maxAge,
        league,
        only_youth: onlyYouth,
        only_wonderkids: onlyWonderkids,
        sort_by: sortBy,
        page: targetPage,
      });
      setResults(r);
      setPage(targetPage);
    } finally {
      setLoading(false);
    }
  };

  const loadOffers = async () => {
    const r = await api.getOffers(saveId);
    setOffersData(r);
  };

  useEffect(() => {
    runSearch(1);
    loadOffers();
  }, [saveId]);

  useEffect(() => {
    const t = setTimeout(() => runSearch(1), 220);
    return () => clearTimeout(t);
  }, [q, pos, minOvr, maxAge, league, onlyYouth, onlyWonderkids, sortBy]);

  const applyPreset = (preset: string) => {
    setQ('');
    setPos('');
    setLeague('');
    setOnlyYouth(false);
    setOnlyWonderkids(false);
    setMinOvr(0);
    setMaxAge(45);
    if (preset === 'wonderkids') {
      setOnlyWonderkids(true);
      setSortBy('potential');
    } else if (preset === 'youth') {
      setOnlyYouth(true);
      setSortBy('potential');
    } else if (preset === 'stars') {
      setMinOvr(84);
      setSortBy('ovr');
    } else if (preset === 'free') {
      setLeague('FREE');
      setSortBy('ovr');
    } else {
      setSortBy('ovr');
    }
  };

  const openNegotiation = (p: any, mode: 'buy' | 'loan' = 'buy') => {
    setTarget(p);
    setDealMode(p.club_id === 0 ? 'buy' : mode);
    setBidFee(p.asking_price || 0);
    setLoanFee(p.loan_fee_est || Math.round((p.market_value || 0) * 0.08));
    setWageShare(p.age <= 22 ? 0.7 : 0.9);
    setIncludeBuyOpt(true);
    setBuyOptionFee(p.buy_option_est || Math.round((p.market_value || 0) * 1.12));
    setBidFeedback(null);
  };

  const handleSubmitBid = async () => {
    if (!target) return;
    setSubmitting(true);
    setBidFeedback(null);
    try {
      const res: any =
        dealMode === 'loan'
          ? await api.submitLoanBid(saveId, target.player_id, Math.round(loanFee), wageShare, includeBuyOpt ? Math.round(buyOptionFee) : 0)
          : await api.submitBid(saveId, target.player_id, Math.round(bidFee));
      if (res.accepted) {
        setBidFeedback({ ok: true, text: res.message || '签约成功！' });
        onRefreshGlobal();
        runSearch(page);
        loadOffers();
      } else {
        setBidFeedback({ ok: false, text: res.reason || '报价被拒绝', counter: res.counter_price });
      }
    } catch (e: any) {
      setBidFeedback({ ok: false, text: e.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRespondOffer = async (offerId: number, action: 'accept' | 'reject') => {
    await api.respondOffer(saveId, offerId, action);
    await loadOffers();
    onRefreshGlobal();
  };

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setSubTab('search')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'search' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Search className="w-3.5 h-3.5" /> 全球球探库 ({results.total?.toLocaleString() || 0})
          </button>
          <button
            onClick={() => setSubTab('offers')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'offers' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Handshake className="w-3.5 h-3.5" /> 收到的报价
            {offersData.offers?.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px]">{offersData.offers.length}</span>
            )}
          </button>
          <button
            onClick={() => setSubTab('history')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              subTab === 'history' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <History className="w-3.5 h-3.5" /> 转会记录 ({offersData.history?.length || 0})
          </button>
        </div>

        <div className="flex items-center gap-4 text-xs tabular-nums">
          <span className="flex items-center gap-1.5 bg-emerald-50 text-emerald-800 px-3 py-1.5 rounded-lg border border-emerald-200 font-semibold">
            <Wallet className="w-3.5 h-3.5" />
            可用转会预算：{fmtEur(results.club_budget?.transfer_budget)}
          </span>
          <span className="text-slate-500">俱乐部声望：<strong>{results.club_budget?.reputation}</strong></span>
        </div>
      </div>

      {subTab === 'search' && (
        <div className="space-y-4">
          {/* Filters & Quick Presets */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-500 mr-1">球探快捷筛选：</span>
              {[
                { id: 'all', label: '全部活跃球员' },
                { id: 'wonderkids', label: '🌟 21岁以下超级妖人' },
                { id: 'youth', label: '🌱 当年青训小将' },
                { id: 'stars', label: '💎 84+ 世界级巨星' },
                { id: 'free', label: '🆓 自由市场免签' },
              ].map((pr) => (
                <button
                  key={pr.id}
                  onClick={() => applyPreset(pr.id)}
                  className="px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-xs font-medium text-slate-700 hover:text-emerald-800 transition cursor-pointer"
                >
                  {pr.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-6 gap-2.5">
              <div className="col-span-2 relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="搜索球员姓名 / 俱乐部 / 国籍..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                />
              </div>

              <select
                value={pos}
                onChange={(e) => setPos(e.target.value)}
                className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
              >
                <option value="">全部位置</option>
                {POS_LIST.filter(Boolean).map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>

              <select
                value={league}
                onChange={(e) => setLeague(e.target.value)}
                className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
              >
                <option value="">全球联赛</option>
                {['GB1', 'ES1', 'IT1', 'L1', 'FR1', 'OTHER', 'FREE'].map((lg) => (
                  <option key={lg} value={lg}>{LEAGUE_ZH[lg]}</option>
                ))}
              </select>

              <select
                value={maxAge}
                onChange={(e) => setMaxAge(Number(e.target.value))}
                className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
              >
                <option value={45}>不限年龄</option>
                <option value={19}>≤ 19 岁</option>
                <option value={21}>≤ 21 岁</option>
                <option value={24}>≤ 24 岁</option>
                <option value={28}>≤ 28 岁</option>
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
              >
                <option value="ovr">按当前能力排序</option>
                <option value="potential">按历史潜力排序</option>
                <option value="value_desc">按身价从高到低</option>
                <option value="value_asc">按身价从低到高</option>
                <option value="age_asc">按最年轻排序</option>
              </select>
            </div>
          </div>

          {/* Search Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="py-2.5 px-4 text-left">球员</th>
                    <th className="py-2.5 px-2 text-left">现效力俱乐部</th>
                    <th className="py-2.5 px-2 text-center">位置</th>
                    <th className="py-2.5 px-2 text-center">年龄</th>
                    <th className="py-2.5 px-2 text-center">能力</th>
                    <th className="py-2.5 px-2 text-center">潜力</th>
                    <th className="py-2.5 px-2 text-center">速/射/传/盘/防/体</th>
                    <th className="py-2.5 px-2 text-right">身价 / 参考要价</th>
                    <th className="py-2.5 px-4 text-right">报价</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr><td colSpan={9} className="py-12 text-center text-slate-400">球探正在检索全球数据库...</td></tr>
                  ) : results.players.length === 0 ? (
                    <tr><td colSpan={9} className="py-12 text-center text-slate-400">该年代未找到符合条件的活跃球员（未来新星会在其真实青训年份涌现）</td></tr>
                  ) : (
                    results.players.map((p: any) => (
                      <tr key={p.player_id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                            <span>{p.name}</span>
                            {p.is_youth === 1 && (
                              <span className="px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]">U19</span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400">{p.nationality} · 合同至 {p.contract_until}</div>
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="font-medium text-slate-700 truncate max-w-[150px]">{p.club_name || '自由球员'}</div>
                          <div className="text-[10px] text-slate-400">{LEAGUE_ZH[p.club_league] || '其他联赛'}</div>
                        </td>
                        <td className="py-2.5 px-2 text-center">
                          <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${posBadgeClass(p.pos)}`}>{p.pos}</span>
                        </td>
                        <td className="py-2.5 px-2 text-center tabular-nums text-slate-600">{p.age}</td>
                        <td className="py-2.5 px-2 text-center tabular-nums">
                          <span className={`font-bold px-1.5 py-0.5 rounded border ${ovrBadgeClass(p.ovr)}`}>{p.ovr}</span>
                        </td>
                        <td className="py-2.5 px-2 text-center tabular-nums font-bold text-indigo-700">
                          {p.potential}
                          {p.age <= 21 && p.potential >= 86 && <Sparkles className="w-3 h-3 inline ml-0.5 text-amber-500" />}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono text-[11px] text-slate-500 tabular-nums">
                          {p.pac}/{p.sho}/{p.pas}/{p.dri}/{p.def}/{p.phy}
                        </td>
                        <td className="py-2.5 px-2 text-right tabular-nums">
                          <div className="font-semibold text-slate-800">{fmtEur(p.market_value)}</div>
                          <div className="text-[10px] text-emerald-700">要价 ~{fmtEur(p.asking_price)}</div>
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => openNegotiation(p, 'buy')}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              {p.club_id === 0 ? '免签' : '转会'}
                            </button>
                            {p.club_id > 0 && !p.is_already_loaned && (
                              <button
                                onClick={() => openNegotiation(p, 'loan')}
                                className="px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-[11px] font-semibold cursor-pointer"
                              >
                                租借
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span>第 {page} 页 · 共 {results.total?.toLocaleString()} 名活跃球员</span>
              <div className="flex items-center gap-2">
                <button
                  disabled={page <= 1}
                  onClick={() => runSearch(page - 1)}
                  className="px-3 py-1 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
                >
                  上一页
                </button>
                <button
                  disabled={results.players.length < 40}
                  onClick={() => runSearch(page + 1)}
                  className="px-3 py-1 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 cursor-pointer"
                >
                  下一页
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'offers' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900 mb-3">其他俱乐部对我方球员的正式报价</h3>
          {offersData.offers.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              目前暂无待处理报价。将不需要的球员在「阵容战术」中挂牌，或在夏窗/冬窗推进赛程即可收到 AI 俱乐部报价！
            </div>
          ) : (
            <div className="space-y-3">
              {offersData.offers.map((o: any) => (
                <div key={o.offer_id} className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="font-bold text-sm text-slate-900">
                      {o.from_club_name} 报价求购 <span className="text-emerald-700">{o.player_name}</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1 tabular-nums">
                      位置 {o.pos} · 能力 {o.ovr} / 潜力 {o.potential} · 当前身价 {fmtEur(o.market_value)} · 报价日期 {o.created_date}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div className="text-[11px] text-slate-400">转会费报价</div>
                      <div className="text-lg font-extrabold text-emerald-700 tabular-nums">{fmtEur(o.fee)}</div>
                    </div>
                    <button
                      onClick={() => handleRespondOffer(o.offer_id, 'accept')}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-4 h-4" /> 接受出售
                    </button>
                    <button
                      onClick={() => handleRespondOffer(o.offer_id, 'reject')}
                      className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-rose-50 hover:text-rose-700 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-4 h-4" /> 拒绝
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'history' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900 mb-3">俱乐部转会历史</h3>
          {offersData.history.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">暂无转会记录</div>
          ) : (
            <table className="w-full text-xs">
              <thead className="text-slate-400 border-b border-slate-100">
                <tr>
                  <th className="py-2 text-left">日期</th>
                  <th className="py-2 text-left">球员</th>
                  <th className="py-2 text-left">原俱乐部</th>
                  <th className="py-2 text-left">新俱乐部</th>
                  <th className="py-2 text-center">交易方式</th>
                  <th className="py-2 text-right">费用</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {offersData.history.map((t: any) => (
                  <tr key={t.transfer_id}>
                    <td className="py-2.5 text-slate-400 tabular-nums">{t.transfer_date}</td>
                    <td className="py-2.5 font-semibold text-slate-900">{t.player_name}</td>
                    <td className="py-2.5 text-slate-600">{t.from_club_name}</td>
                    <td className="py-2.5 text-slate-800 font-medium">{t.to_club_name}</td>
                    <td className="py-2.5 text-center">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        String(t.transfer_type || '').includes('租') ? 'bg-sky-50 text-sky-700 border border-sky-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      }`}>
                        {t.transfer_type || '永久转会'}
                      </span>
                    </td>
                    <td className="py-2.5 text-right font-bold text-emerald-700 tabular-nums">{fmtEur(t.fee)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Negotiation Modal */}
      {target && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className={`px-2 py-0.5 rounded border text-xs font-bold ${posBadgeClass(target.pos)}`}>{target.pos}</span>
                  <h3 className="text-lg font-bold text-slate-900">{target.name}</h3>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {target.club_name || '自由球员'} · {target.age}岁 · {target.nationality} · 合同至 {target.contract_until}
                </p>
              </div>
              <button onClick={() => setTarget(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                <div className="text-[10px] text-slate-400">当前能力</div>
                <div className="text-lg font-extrabold text-slate-900 tabular-nums">{target.ovr}</div>
              </div>
              <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                <div className="text-[10px] text-slate-400">历史潜力</div>
                <div className="text-lg font-extrabold text-indigo-700 tabular-nums">{target.potential}</div>
              </div>
              <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                <div className="text-[10px] text-slate-400">市场身价</div>
                <div className="text-lg font-extrabold text-emerald-700 tabular-nums">{fmtEur(target.market_value)}</div>
              </div>
            </div>

            <div className="grid grid-cols-6 gap-1.5 text-center text-[11px] font-mono tabular-nums">
              {[
                ['速', target.pac], ['射', target.sho], ['传', target.pas],
                ['盘', target.dri], ['防', target.def], ['体', target.phy],
              ].map(([k, v]: any) => (
                <div key={k} className="bg-slate-50 rounded-lg py-1.5 border border-slate-100">
                  <div className="text-[10px] text-slate-400">{k}</div>
                  <div className="font-bold text-slate-800">{v}</div>
                </div>
              ))}
            </div>

            {/* Mode Switch: Permanent Transfer vs Loan Deal */}
            {target.club_id > 0 && !target.is_already_loaned && (
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100">
                <button
                  onClick={() => { setDealMode('buy'); setBidFeedback(null); }}
                  className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                    dealMode === 'buy' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  永久转会报价
                </button>
                <button
                  onClick={() => { setDealMode('loan'); setBidFeedback(null); }}
                  className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                    dealMode === 'loan' ? 'bg-sky-600 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  租借引进（含可选买断）
                </button>
              </div>
            )}

            {dealMode === 'buy' ? (
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">转会费报价（可用 {fmtEur(results.club_budget?.transfer_budget)}）</span>
                  <span className="font-bold text-emerald-700 tabular-nums">{fmtEur(bidFee)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={Math.max(1_000_000, Math.min(results.club_budget?.transfer_budget || 200_000_000, Math.round((target.asking_price || 10_000_000) * 1.8)))}
                  step={Math.max(50_000, Math.round((target.asking_price || 1_000_000) / 40))}
                  value={bidFee}
                  onChange={(e) => setBidFee(Number(e.target.value))}
                  className="w-full accent-emerald-600"
                />
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    value={bidFee}
                    onChange={(e) => setBidFee(Number(e.target.value))}
                    className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 tabular-nums"
                  />
                  <button
                    onClick={() => setBidFee(target.asking_price)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs text-slate-700 cursor-pointer"
                  >
                    匹配参考价
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3 pt-2 border-t border-slate-100 text-xs">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-semibold text-slate-700">单赛季租借费（至赛季末归队）</span>
                    <span className="font-bold text-sky-700 tabular-nums">{fmtEur(loanFee)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      value={loanFee}
                      onChange={(e) => setLoanFee(Number(e.target.value))}
                      className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 tabular-nums"
                    />
                    <button
                      onClick={() => setLoanFee(target.loan_fee_est || Math.round(target.market_value * 0.08))}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs text-slate-700 cursor-pointer"
                    >
                      建议租借费
                    </button>
                  </div>
                </div>

                <div>
                  <div className="font-semibold text-slate-700 mb-1.5">薪水承担比例（原周薪 {fmtEur(target.wage)}）</div>
                  <div className="grid grid-cols-3 gap-2">
                    {[0.5, 0.75, 1.0].map((sh) => (
                      <button
                        key={sh}
                        onClick={() => setWageShare(sh)}
                        className={`py-1.5 rounded-lg border font-bold cursor-pointer ${
                          wageShare === sh ? 'bg-sky-50 border-sky-400 text-sky-800' : 'bg-white border-slate-200 text-slate-600'
                        }`}
                      >
                        {Math.round(sh * 100)}%（{fmtEur(target.wage * sh)}）
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeBuyOpt}
                      onChange={(e) => setIncludeBuyOpt(e.target.checked)}
                      className="accent-sky-600"
                    />
                    附带可选买断条款（租借期间随时可按锁定价买断）
                  </label>
                  {includeBuyOpt && (
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500">买断费：</span>
                      <input
                        type="number"
                        value={buyOptionFee}
                        onChange={(e) => setBuyOptionFee(Number(e.target.value))}
                        className="flex-1 px-2.5 py-1 text-xs rounded-lg border border-slate-200 bg-white tabular-nums"
                      />
                      <span className="font-bold text-emerald-700 tabular-nums">{fmtEur(buyOptionFee)}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {bidFeedback && (
              <div
                className={`p-3 rounded-xl text-xs flex items-start gap-2 ${
                  bidFeedback.ok
                    ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                    : 'bg-amber-50 border border-amber-200 text-amber-800'
                }`}
              >
                {bidFeedback.ok ? <Check className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />}
                <div>
                  <div>{bidFeedback.text}</div>
                  {bidFeedback.counter && (
                    <button
                      onClick={() => (dealMode === 'loan' ? setLoanFee(bidFeedback.counter!) : setBidFee(bidFeedback.counter!))}
                      className="mt-1.5 underline font-semibold cursor-pointer"
                    >
                      一键调整报价至 {fmtEur(bidFeedback.counter)}
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                关闭
              </button>
              {!bidFeedback?.ok && (
                <button
                  onClick={handleSubmitBid}
                  disabled={submitting}
                  className={`px-4 py-2 rounded-xl text-white text-xs font-semibold cursor-pointer ${
                    dealMode === 'loan' ? 'bg-sky-600 hover:bg-sky-700' : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {submitting ? '正在谈判...' : dealMode === 'loan' ? '提交租借报价' : '提交正式报价'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

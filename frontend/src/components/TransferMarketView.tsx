import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, Check, X, AlertCircle } from 'lucide-react';
import { api, clubLeagueLabel, fmtEur, LEAGUE_ZH, ovrBadgeClass, POS_ZH, posBadgeClass, scoutPotentialBadge } from '../api';

interface Props {
  saveId: string;
  gameMode?: 'pro' | 'beginner';
  onRefreshGlobal: () => void;
  onInspectClub?: (clubId: number) => void;
}

const POS_LIST = ['', 'GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST'];
const WORLD_LEAGUE_FILTERS = [
  'GB1', 'ES1', 'IT1', 'L1', 'FR1',
  'GB2', 'ES2', 'IT2', 'L2', 'FR2',
  'SA1', 'PO1', 'NL1', 'TR1', 'BE1', 'SC1', 'GR1', 'A1', 'C1', 'DK1', 'NO1', 'SE1', 'UKR1', 'PL1', 'TS1', 'KR1', 'RU1',
  'MLS1', 'MEXA', 'BRA1', 'ARG1', 'CSL', 'JAP1', 'RSK1', 'AUS1', 'QSL', 'FREE',
];
const ROLE_OPTIONS: { id: 'key' | 'starter' | 'rotation' | 'prospect'; label: string }[] = [
  { id: 'key', label: '绝对主力' },
  { id: 'starter', label: '常规首发' },
  { id: 'rotation', label: '替补轮换' },
  { id: 'prospect', label: '重点培养' },
];

export const TransferMarketView: React.FC<Props> = ({ saveId, gameMode = 'pro', onRefreshGlobal, onInspectClub }) => {
  const isPro = gameMode === 'pro';
  const [subTab, setSubTab] = useState<'search' | 'offers' | 'history'>('search');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'mine' | 'world'>('all');
  const [q, setQ] = useState('');
  const [pos, setPos] = useState('');
  const [minOvr, setMinOvr] = useState<string>('');
  const [maxOvr, setMaxOvr] = useState<string>('');
  const [minAge, setMinAge] = useState<string>('');
  const [maxAge, setMaxAge] = useState<string>('');
  const [minPriceM, setMinPriceM] = useState<string>('');
  const [maxPriceM, setMaxPriceM] = useState<string>('');
  const [contractFilter, setContractFilter] = useState<string>('');
  const [league, setLeague] = useState('');
  const [onlyYouth, setOnlyYouth] = useState(false);
  const [onlyWonderkids, setOnlyWonderkids] = useState(false);
  const [sortBy, setSortBy] = useState('ovr');
  const [page, setPage] = useState(1);

  const [results, setResults] = useState<any>({ total: 0, players: [], club_budget: {} });
  const [offersData, setOffersData] = useState<any>({ offers: [], history: [] });
  const [loading, setLoading] = useState(false);

  const [target, setTarget] = useState<any>(null);
  const [dealMode, setDealMode] = useState<'buy' | 'loan'>('buy');
  const [bidFee, setBidFee] = useState<number>(0);
  const [offeredWage, setOfferedWage] = useState<number>(0);
  const [contractYears, setContractYears] = useState<number>(4);
  const [rolePromise, setRolePromise] = useState<'key' | 'starter' | 'rotation' | 'prospect'>('starter');
  const [consentPreview, setConsentPreview] = useState<any>(null);
  const [loanFee, setLoanFee] = useState<number>(0);
  const [wageShare, setWageShare] = useState<number>(0.75);
  const [includeBuyOpt, setIncludeBuyOpt] = useState<boolean>(true);
  const [buyOptionFee, setBuyOptionFee] = useState<number>(0);
  const [bidFeedback, setBidFeedback] = useState<{ ok?: boolean; text: string; counter?: number; expectedWage?: number } | null>(null);
  const [offerMsg, setOfferMsg] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const searchReqIdRef = useRef(0);

  const runSearch = async (targetPage = 1) => {
    const reqId = ++searchReqIdRef.current;
    setLoading(true);
    try {
      const minOvrNum = Math.max(0, Number(minOvr) || 0);
      const maxOvrNum = Math.max(0, Number(maxOvr) || 0);
      const minAgeNum = Math.max(0, Number(minAge) || 0);
      const maxAgeNum = Number(maxAge) > 0 ? Number(maxAge) : 45;
      const minPriceEur = Number(minPriceM) > 0 ? Math.round(Number(minPriceM) * 1_000_000) : 0;
      const maxPriceEur = Number(maxPriceM) > 0 ? Math.round(Number(maxPriceM) * 1_000_000) : 0;
      const r = await api.searchTransfers(saveId, {
        q,
        pos,
        min_ovr: minOvrNum,
        max_ovr: maxOvrNum,
        min_age: minAgeNum,
        max_age: maxAgeNum,
        min_price: minPriceEur,
        max_price: maxPriceEur,
        contract_filter: contractFilter,
        league,
        only_youth: onlyYouth,
        only_wonderkids: onlyWonderkids,
        sort_by: sortBy,
        page: targetPage,
      });
      if (reqId !== searchReqIdRef.current) return;
      setResults(r);
      setPage(targetPage);
    } finally {
      if (reqId === searchReqIdRef.current) setLoading(false);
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
  }, [q, pos, minOvr, maxOvr, minAge, maxAge, minPriceM, maxPriceM, contractFilter, league, onlyYouth, onlyWonderkids, sortBy]);

  const resetFilters = () => {
    setQ('');
    setPos('');
    setLeague('');
    setOnlyYouth(false);
    setOnlyWonderkids(false);
    setMinOvr('');
    setMaxOvr('');
    setMinAge('');
    setMaxAge('');
    setMinPriceM('');
    setMaxPriceM('');
    setContractFilter('');
    setSortBy('ovr');
  };

  const applyPreset = (preset: string) => {
    resetFilters();
    if (preset === 'wonderkids') { setOnlyWonderkids(true); setMaxAge('21'); setSortBy('potential'); }
    else if (preset === 'youth') { setOnlyYouth(true); setSortBy('potential'); }
    else if (preset === 'stars') { setMinOvr('84'); setSortBy('ovr'); }
    else if (preset === 'free') { setContractFilter('free'); setLeague('FREE'); setSortBy('ovr'); }
    else if (preset === 'expiring') { setContractFilter('expiring'); setSortBy('ovr'); }
    else if (preset === 'affordable') {
      const budgetM = Math.max(1, Math.floor((results.club_budget?.transfer_budget || 0) / 1_000_000));
      setMaxPriceM(String(budgetM));
      setSortBy('ovr');
    }
  };

  const openNegotiation = (p: any, mode: 'buy' | 'loan' = 'buy') => {
    const dMode = p.club_id === 0 ? 'buy' : mode;
    const defWage = p.expected_wage || Math.round((p.wage || 5000) * 1.15);
    const defRole = p.default_role || (p.ovr >= 84 ? 'key' : p.ovr >= 76 ? 'starter' : 'rotation');
    const defYears = p.default_contract_years || (p.age >= 34 ? 2 : p.age >= 30 ? 3 : 4);
    setTarget(p);
    setDealMode(dMode);
    setBidFee(p.asking_price || 0);
    setOfferedWage(defWage);
    setContractYears(defYears);
    setRolePromise(defRole);
    setConsentPreview(p.willingness_preview || null);
    setLoanFee(p.loan_fee_est || Math.round((p.market_value || 0) * 0.08));
    setWageShare(p.age <= 22 ? 0.75 : 1.0);
    setIncludeBuyOpt(true);
    setBuyOptionFee(p.buy_option_est || Math.round((p.market_value || 0) * 1.12));
    setBidFeedback(null);
  };

  useEffect(() => {
    if (!target) return;
    api
      .previewPlayerConsent(saveId, target.player_id, Math.round(offeredWage), rolePromise, dealMode === 'loan', contractYears)
      .then(setConsentPreview)
      .catch(() => {});
  }, [saveId, target?.player_id, offeredWage, rolePromise, dealMode, contractYears]);

  const handleSubmitBid = async () => {
    if (!target) return;
    setSubmitting(true);
    setBidFeedback(null);
    try {
      const res: any =
        dealMode === 'loan'
          ? await api.submitLoanBid(saveId, target.player_id, Math.round(loanFee), wageShare, includeBuyOpt ? Math.round(buyOptionFee) : 0, rolePromise)
          : await api.submitBid(saveId, target.player_id, Math.round(bidFee), Math.round(offeredWage), rolePromise, contractYears);
      if (res.accepted) {
        const signedPid = target.player_id;
        setResults((prev: any) => ({
          ...prev,
          total: Math.max(0, prev.total - 1),
          players: prev.players.filter((x: any) => x.player_id !== signedPid),
        }));
        setBidFeedback({ ok: true, text: res.message || '签约成功' });
        onRefreshGlobal();
        runSearch(page);
        loadOffers();
      } else {
        setBidFeedback({ ok: false, text: res.reason || '报价被拒绝', counter: res.counter_price, expectedWage: res.expected_wage });
      }
    } catch (e: any) {
      setBidFeedback({ ok: false, text: e.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRespondOffer = async (offerId: number, action: 'accept' | 'reject') => {
    const res: any = await api.respondOffer(saveId, offerId, action);
    if (res?.message) {
      setOfferMsg(res.message);
      setTimeout(() => setOfferMsg(''), 4500);
    }
    await loadOffers();
    onRefreshGlobal();
  };

  const tw = results.transfer_window || offersData.transfer_window || null;
  const windowOpen = tw ? Boolean(tw.is_open) : true;

  return (
    <div className="space-y-4">
      {/* Transfer Window Live Status Banner */}
      {tw && (
        <div
          className={`rounded-xl border px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
            tw.is_open
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap ${
                tw.is_open ? 'bg-emerald-700 text-white' : 'bg-amber-600 text-white'
              }`}
            >
              {tw.is_open ? `${tw.window_name}开放中` : '休窗期'}
            </span>
            {tw.is_open ? (
              <span className="font-medium">
                {tw.range_text} · 距离截止还剩 <strong className="tabular-nums">{tw.days_remaining}</strong> 天（{tw.close_date} 关闭）
              </span>
            ) : (
              <span className="font-medium">
                俱乐部间转会与租借已关闭 · 下次开窗：<strong>{tw.next_open_date}（{tw.next_window_name}，还剩 {tw.days_until_open} 天）</strong>
              </span>
            )}
          </div>
          {!tw.is_open && (
            <span className="text-[11px] text-amber-800/80">
              休窗期仍支持球探考察、自由球员免签与队内续约
            </span>
          )}
        </div>
      )}

      {/* Top Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setSubTab('search')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
              subTab === 'search' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            球探库 ({results.total?.toLocaleString() || 0})
          </button>
          <button
            onClick={() => setSubTab('offers')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer flex items-center gap-1 ${
              subTab === 'offers' ? 'bg-green-700 text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            收到报价
            {offersData.offers?.length > 0 && (
              <span className="px-1.5 rounded-full bg-red-500 text-white text-[10px]">{offersData.offers.length}</span>
            )}
          </button>
          <button
            onClick={() => setSubTab('history')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
              subTab === 'history' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            记录 ({offersData.history?.length || 0})
          </button>
        </div>

        <div className="text-xs tabular-nums flex items-center gap-2.5 flex-wrap">
          <span className="font-bold text-green-700">预算 {fmtEur(results.club_budget?.transfer_budget)}</span>
          {results.club_budget?.wage_budget_weekly > 0 && (() => {
            const curW = Number(results.club_budget?.weekly_wages || 0);
            const budW = Number(results.club_budget?.wage_budget_weekly || 0);
            const capW = Number(results.club_budget?.wage_cap_weekly || Math.round(budW * 1.1));
            const overCap = curW > capW;
            const overBud = curW > budW;
            return (
              <span
                title={`基准周薪预算 ${fmtEur(budW)}/周，董事会红线 ${fmtEur(capW)}/周（超出红线后无法继续引援或加薪续约）`}
                className={`px-1.5 py-0.5 rounded border ${
                  overCap
                    ? 'bg-rose-50 border-rose-200 text-rose-700 font-bold'
                    : overBud
                    ? 'bg-amber-50 border-amber-200 text-amber-800 font-semibold'
                    : 'bg-slate-50 border-slate-200 text-slate-600'
                }`}
              >
                周薪 {fmtEur(curW)} / {fmtEur(budW)}
                {overCap ? ' · 已超红线' : overBud ? ' · 缓冲中' : ''}
              </span>
            );
          })()}
          <span className="text-slate-400">声望 {results.club_budget?.reputation}</span>
        </div>
      </div>

      {subTab === 'search' && (
        <div className="space-y-3">
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex gap-1.5 flex-wrap min-w-0 max-w-full flex-1">
                {[
                  { id: 'all', label: '全部球员' },
                  { id: 'affordable', label: `预算内可买 (≤${fmtEur(results.club_budget?.transfer_budget)})` },
                  { id: 'wonderkids', label: isPro ? 'U21 球探推荐' : 'U21 妖人' },
                  { id: 'youth', label: '当年青训' },
                  { id: 'stars', label: '84+ 巨星' },
                  { id: 'expiring', label: '合同剩1年' },
                  { id: 'free', label: '自由免签' },
                ].map((pr) => (
                  <button
                    key={pr.id}
                    onClick={() => applyPreset(pr.id)}
                    className={`px-2.5 py-1 rounded-md border text-xs font-medium shrink-0 cursor-pointer transition ${
                      pr.id === 'affordable'
                        ? 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-800 font-semibold'
                        : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                    }`}
                  >
                    {pr.label}
                  </button>
                ))}
              </div>
              {(q || pos || league || minOvr || maxOvr || minAge || maxAge || minPriceM || maxPriceM || contractFilter || onlyYouth || onlyWonderkids) && (
                <button
                  onClick={resetFilters}
                  className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 cursor-pointer px-1.5 py-0.5"
                >
                  重置筛选
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2">
              <div className="col-span-2 sm:col-span-3 xl:col-span-2 relative min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="搜索姓名/英文/外号/球队/国籍（如 凯尔沃克 / 皇马 姆巴佩 / C罗）"
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-green-700"
                />
              </div>

              <select value={pos} onChange={(e) => setPos(e.target.value)} className="min-w-0 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50">
                <option value="">全部位置</option>
                {POS_LIST.filter(Boolean).map((p) => <option key={p} value={p}>{p} · {POS_ZH[p] || p}</option>)}
              </select>

              <select value={league} onChange={(e) => setLeague(e.target.value)} className="min-w-0 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50">
                <option value="">全球联赛</option>
                {WORLD_LEAGUE_FILTERS.map((lg) => <option key={lg} value={lg}>{LEAGUE_ZH[lg] || lg}</option>)}
              </select>

              <select value={contractFilter} onChange={(e) => setContractFilter(e.target.value)} className="min-w-0 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50">
                <option value="">全部合同</option>
                <option value="free">自由球员（免签）</option>
                <option value="expiring">合同剩1年（低价捡漏）</option>
              </select>

              <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="min-w-0 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50">
                <option value="ovr">能力从高到低</option>
                <option value="potential">{isPro ? '球探评价从高到低' : '潜力从高到低'}</option>
                <option value="price_asc">参考要价从低到高</option>
                <option value="price_desc">参考要价从高到低</option>
                <option value="value_desc">身价从高到低</option>
                <option value="value_asc">身价从低到高</option>
                <option value="age_asc">年龄从小到大</option>
              </select>
            </div>

            {/* Granular Numeric Range Filters: OVR >= / <=, Price <= / >= (€M), Age >= / <= */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs">
              <div className="min-w-0 bg-slate-50 rounded-lg border border-slate-200 px-2.5 py-2 space-y-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[11px] font-semibold text-slate-600 shrink-0">能力</span>
                  <span className="text-slate-400 shrink-0">≥</span>
                  <input
                    type="number"
                    min={40}
                    max={99}
                    value={minOvr}
                    onChange={(e) => setMinOvr(e.target.value)}
                    placeholder="如 75"
                    className="flex-1 min-w-0 px-2 py-1 text-xs rounded border border-slate-200 bg-white tabular-nums focus:outline-none focus:border-green-700"
                  />
                  <span className="text-slate-400 shrink-0">≤</span>
                  <input
                    type="number"
                    min={40}
                    max={99}
                    value={maxOvr}
                    onChange={(e) => setMaxOvr(e.target.value)}
                    placeholder="99"
                    className="flex-1 min-w-0 px-2 py-1 text-xs rounded border border-slate-200 bg-white tabular-nums focus:outline-none focus:border-green-700"
                  />
                </div>
                <div className="flex items-center gap-1 flex-wrap">
                  <span className="text-[10px] text-slate-400 mr-0.5">快捷：</span>
                  {[75, 80, 85].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setMinOvr(minOvr === String(v) ? '' : String(v))}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer transition ${
                        minOvr === String(v) ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {v}+
                    </button>
                  ))}
                </div>
              </div>

              <div className="min-w-0 bg-slate-50 rounded-lg border border-slate-200 px-2.5 py-2 space-y-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[11px] font-semibold text-slate-600 shrink-0">参考价(€M)</span>
                  <span className="text-slate-400 shrink-0">≥</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={minPriceM}
                    onChange={(e) => setMinPriceM(e.target.value)}
                    placeholder="0"
                    className="flex-1 min-w-0 px-2 py-1 text-xs rounded border border-slate-200 bg-white tabular-nums focus:outline-none focus:border-green-700"
                  />
                  <span className="text-slate-400 shrink-0">≤</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={maxPriceM}
                    onChange={(e) => setMaxPriceM(e.target.value)}
                    placeholder="不限"
                    className="flex-1 min-w-0 px-2 py-1 text-xs rounded border border-slate-200 bg-white tabular-nums focus:outline-none focus:border-green-700"
                  />
                </div>
                <div className="flex items-center gap-1 flex-wrap">
                  <span className="text-[10px] text-slate-400 mr-0.5">快捷：</span>
                  {[5, 20, 50].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setMaxPriceM(maxPriceM === String(v) ? '' : String(v))}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer transition ${
                        maxPriceM === String(v) ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      ≤{v}M
                    </button>
                  ))}
                </div>
              </div>

              <div className="min-w-0 bg-slate-50 rounded-lg border border-slate-200 px-2.5 py-2 space-y-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[11px] font-semibold text-slate-600 shrink-0">年龄</span>
                  <span className="text-slate-400 shrink-0">≥</span>
                  <input
                    type="number"
                    min={15}
                    max={45}
                    value={minAge}
                    onChange={(e) => setMinAge(e.target.value)}
                    placeholder="15"
                    className="flex-1 min-w-0 px-2 py-1 text-xs rounded border border-slate-200 bg-white tabular-nums focus:outline-none focus:border-green-700"
                  />
                  <span className="text-slate-400 shrink-0">≤</span>
                  <input
                    type="number"
                    min={15}
                    max={45}
                    value={maxAge}
                    onChange={(e) => setMaxAge(e.target.value)}
                    placeholder="45"
                    className="flex-1 min-w-0 px-2 py-1 text-xs rounded border border-slate-200 bg-white tabular-nums focus:outline-none focus:border-green-700"
                  />
                </div>
                <div className="flex items-center gap-1 flex-wrap">
                  <span className="text-[10px] text-slate-400 mr-0.5">快捷：</span>
                  {[21, 24, 28].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setMaxAge(maxAge === String(v) ? '' : String(v))}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer transition ${
                        maxAge === String(v) ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      ≤{v}岁
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            {/* Mobile & Tablet Player Cards */}
            <div className="lg:hidden divide-y divide-slate-100">
              {loading ? (
                <div className="py-10 text-center text-xs text-slate-400">检索中...</div>
              ) : results.players.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">该年代暂无匹配球员</div>
              ) : (
                results.players.map((p: any) => (
                  <div key={p.player_id} className="p-3.5 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${posBadgeClass(p.pos)}`}>
                          {p.pos} {POS_ZH[p.pos] || ''}
                        </span>
                        {Array.isArray(p.secondary_positions) && p.secondary_positions.length > 0 && (
                          <span className="px-1 py-0.2 rounded bg-slate-100 text-slate-600 text-[10px] whitespace-nowrap">
                            兼 {p.secondary_positions.join('/')}
                          </span>
                        )}
                        <span className="font-bold text-sm text-slate-900 truncate">{p.name}</span>
                        {p.is_youth === 1 && <span className="px-1 rounded bg-green-50 text-green-700 text-[10px]">U19</span>}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        {p.club_id > 0 && onInspectClub ? (
                          <button type="button" onClick={() => onInspectClub(p.club_id)} className="text-slate-700 hover:text-green-700 hover:underline font-medium cursor-pointer">
                            {p.club_name}
                          </button>
                        ) : (
                          <span>{p.club_name}</span>
                        )}
                        <span className="text-slate-400">({clubLeagueLabel(p.club_league, p.club_country)})</span>
                        <span>· {p.age}岁</span>
                        <span>· {p.nationality}</span>
                        <span className="font-semibold text-emerald-700 whitespace-nowrap">· 要价 {fmtEur(p.asking_price)}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-center tabular-nums">
                        <span className={`font-bold px-1.5 py-0.5 rounded border text-xs ${ovrBadgeClass(p.ovr)}`}>{p.ovr}</span>
                        {isPro ? (
                          <div className="text-[9px] text-amber-600 mt-0.5 whitespace-nowrap" title={scoutPotentialBadge(p.scout_potential).title}>
                            {scoutPotentialBadge(p.scout_potential).stars}
                          </div>
                        ) : (
                          <div className="text-[10px] text-slate-400">潜{p.potential}</div>
                        )}
                      </div>
                      <div className="flex flex-col gap-1">
                        <button
                          onClick={() => openNegotiation(p, 'buy')}
                          disabled={p.club_id > 0 && !windowOpen}
                          title={p.club_id > 0 && !windowOpen ? tw?.closed_reason : undefined}
                          className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                            p.club_id > 0 && !windowOpen
                              ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                              : 'bg-green-700 text-white cursor-pointer'
                          }`}
                        >
                          {p.club_id === 0 ? '免签' : windowOpen ? '转会' : '休窗'}
                        </button>
                        {p.club_id > 0 && !p.is_already_loaned && (
                          <button
                            onClick={() => openNegotiation(p, 'loan')}
                            disabled={!windowOpen}
                            title={!windowOpen ? tw?.closed_reason : undefined}
                            className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                              !windowOpen ? 'bg-slate-50 text-slate-300 cursor-not-allowed' : 'bg-slate-100 text-slate-700 cursor-pointer'
                            }`}
                          >
                            租借
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="py-2.5 px-4 text-left">球员</th>
                    <th className="py-2.5 px-2 text-left">俱乐部</th>
                    <th className="py-2.5 px-2 text-center">位置</th>
                    <th className="py-2.5 px-2 text-center">年龄</th>
                    <th className="py-2.5 px-2 text-center">能力</th>
                    <th className="py-2.5 px-2 text-center">{isPro ? '球探潜力' : '潜力'}</th>
                    <th className="py-2.5 px-2 text-center">速/射/传/盘/防/体</th>
                    <th className="py-2.5 px-2 text-right">身价 / 参考价</th>
                    <th className="py-2.5 px-4 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr><td colSpan={9} className="py-12 text-center text-slate-400">检索中...</td></tr>
                  ) : results.players.length === 0 ? (
                    <tr><td colSpan={9} className="py-12 text-center text-slate-400">该年代未找到符合条件的活跃球员</td></tr>
                  ) : (
                    results.players.map((p: any) => (
                      <tr key={p.player_id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                            <span>{p.name}</span>
                            {p.is_youth === 1 && <span className="px-1.5 py-0.2 rounded bg-green-50 text-green-700 text-[10px]">U19</span>}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {POS_ZH[p.pos] || p.pos}
                            {Array.isArray(p.secondary_positions) && p.secondary_positions.length > 0
                              ? `（兼 ${p.secondary_positions.map((sp: string) => POS_ZH[sp] || sp).join('/')}）`
                              : ''}{' '}
                            · {p.nationality} · 合同至 {p.contract_until}
                          </div>
                        </td>
                        <td className="py-2.5 px-2">
                          {p.club_id > 0 && onInspectClub ? (
                            <button
                              type="button"
                              onClick={() => onInspectClub(p.club_id)}
                              className="font-medium text-slate-700 hover:text-green-700 hover:underline truncate max-w-[140px] block text-left cursor-pointer"
                            >
                              {p.club_name}
                            </button>
                          ) : (
                            <div className="font-medium text-slate-700 truncate max-w-[140px]">{p.club_name || '自由球员'}</div>
                          )}
                          <div className="text-[10px] text-slate-400">{clubLeagueLabel(p.club_league, p.club_country)}</div>
                        </td>
                        <td className="py-2.5 px-2 text-center whitespace-nowrap">
                          <div className="inline-flex flex-col items-center gap-0.5">
                            <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold inline-block whitespace-nowrap ${posBadgeClass(p.pos)}`}>
                              {p.pos} {POS_ZH[p.pos] || ''}
                            </span>
                            {Array.isArray(p.secondary_positions) && p.secondary_positions.length > 0 && (
                              <span className="text-[9px] text-slate-500 whitespace-nowrap">
                                兼 {p.secondary_positions.join('/')}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-center tabular-nums text-slate-600">{p.age}</td>
                        <td className="py-2.5 px-2 text-center tabular-nums">
                          <span className={`font-bold px-1.5 py-0.5 rounded border ${ovrBadgeClass(p.ovr)}`}>{p.ovr}</span>
                        </td>
                        <td className="py-2.5 px-2 text-center tabular-nums">
                          {isPro ? (
                            (() => {
                              const sp = scoutPotentialBadge(p.scout_potential);
                              return (
                                <span title={sp.title} className={`inline-flex flex-col items-center px-1.5 py-0.5 rounded border text-[10px] leading-tight whitespace-nowrap ${sp.cls}`}>
                                  <span className="tracking-tighter">{sp.stars}</span>
                                  <span className="text-[9px] opacity-80">{sp.label}</span>
                                </span>
                              );
                            })()
                          ) : (
                            <span className="font-bold text-slate-700">{p.potential}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono text-[11px] text-slate-500 tabular-nums">
                          {p.pac}/{p.sho}/{p.pas}/{p.dri}/{p.def}/{p.phy}
                        </td>
                        <td className="py-2.5 px-2 text-right tabular-nums">
                          <div className="font-semibold text-slate-800">{fmtEur(p.market_value)}</div>
                          <div className="text-[10px] text-green-700">~{fmtEur(p.asking_price)}</div>
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => openNegotiation(p, 'buy')}
                              disabled={p.club_id > 0 && !windowOpen}
                              title={p.club_id > 0 && !windowOpen ? tw?.closed_reason : undefined}
                              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                                p.club_id > 0 && !windowOpen
                                  ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                                  : 'bg-green-700 hover:bg-green-800 text-white cursor-pointer'
                              }`}
                            >
                              {p.club_id === 0 ? '免签' : windowOpen ? '转会' : '休窗'}
                            </button>
                            {p.club_id > 0 && !p.is_already_loaned && (
                              <button
                                onClick={() => openNegotiation(p, 'loan')}
                                disabled={!windowOpen}
                                title={!windowOpen ? tw?.closed_reason : undefined}
                                className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold ${
                                  !windowOpen
                                    ? 'bg-slate-50 text-slate-300 border-slate-100 cursor-not-allowed'
                                    : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200 cursor-pointer'
                                }`}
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

            <div className="px-4 py-2.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span>第 {page} 页 · 共 {results.total?.toLocaleString()} 人</span>
              <div className="flex items-center gap-1.5">
                <button disabled={page <= 1} onClick={() => runSearch(page - 1)} className="px-2.5 py-1 rounded border border-slate-200 disabled:opacity-40 cursor-pointer">
                  上一页
                </button>
                <button disabled={results.players.length < 40} onClick={() => runSearch(page + 1)} className="px-2.5 py-1 rounded border border-slate-200 disabled:opacity-40 cursor-pointer">
                  下一页
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'offers' && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <h3 className="text-xs font-bold text-slate-800">收到的全球俱乐部报价</h3>
          {offerMsg && (
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium">
              {offerMsg}
            </div>
          )}
          {offersData.offers.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">暂无待处理报价</div>
          ) : (
            <div className="space-y-2.5">
              {offersData.offers.map((o: any) => (
                <div key={o.offer_id} className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-bold text-xs text-slate-900 flex items-center gap-1.5 flex-wrap">
                        <span>{o.from_club_name}</span>
                        {o.from_league_code && (
                          <span className="text-[10px] font-normal px-1.5 py-0.2 rounded bg-white border border-slate-200 text-slate-600">
                            {clubLeagueLabel(o.from_league_code, o.from_country)}
                          </span>
                        )}
                        <span>求购</span>
                        <span className="text-green-700">{o.player_name}</span>
                        {o.offer_tag && (
                          <span className="px-1.5 py-0.2 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                            {o.offer_tag}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                        {o.pos}（{POS_ZH[o.pos] || o.pos}） · 能力 {o.ovr} / {isPro ? `球探 ${scoutPotentialBadge(o.scout_potential).stars} ${scoutPotentialBadge(o.scout_potential).label}` : `潜力 ${o.potential}`} · 身价 {fmtEur(o.market_value)}
                        {o.offered_wage ? ` · 对方开周薪 ${fmtEur(o.offered_wage)}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-base font-extrabold text-green-700 tabular-nums mr-1">{fmtEur(o.fee)}</span>
                      <button onClick={() => handleRespondOffer(o.offer_id, 'accept')} className="px-3 py-1.5 rounded-lg bg-green-700 text-white text-xs font-semibold cursor-pointer">
                        接受
                      </button>
                      <button onClick={() => handleRespondOffer(o.offer_id, 'reject')} className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-semibold cursor-pointer">
                        拒绝
                      </button>
                    </div>
                  </div>
                  {o.player_stance && (
                    <div className="pt-1.5 border-t border-slate-200/70 flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-500">{o.player_stance}</span>
                      <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-semibold text-slate-700 shrink-0 tabular-nums">
                        球员意愿 {o.willingness_pct}% · {o.willingness_label}
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'history' && (
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-slate-800">转会与租借动态</h3>
            <div className="flex items-center gap-1 text-[11px]">
              {[
                { id: 'all', label: '全部交易' },
                { id: 'mine', label: '本队交易' },
                { id: 'world', label: '足坛 AI 转会' },
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setHistoryFilter(f.id as any)}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer transition ${
                    historyFilter === f.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
          {(() => {
            const myCid = Number(offersData.my_club_id || 0);
            const list = (offersData.history || []).filter((t: any) => {
              if (historyFilter === 'mine') return !t.is_ai_deal || t.from_club_id === myCid || t.to_club_id === myCid;
              if (historyFilter === 'world') return Boolean(t.is_ai_deal);
              return true;
            });
            if (list.length === 0) {
              return <div className="py-8 text-center text-xs text-slate-400">暂无记录（夏窗/冬窗推进日期后将自动产生全球俱乐部转会动态）</div>;
            }
            return (
              <div className="divide-y divide-slate-100 text-xs">
                {list.map((t: any) => {
                  const isMine = !t.is_ai_deal || t.from_club_id === myCid || t.to_club_id === myCid;
                  const typeTag = t.transfer_type || '转会';
                  const tagCls =
                    typeTag.includes('重磅') || typeTag.includes('沙特') || typeTag.includes('中超')
                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                      : typeTag.includes('新星')
                      ? 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                      : isMine
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-slate-100 text-slate-600';
                  return (
                    <div key={t.transfer_id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
                          <span className="truncate">{t.player_name}</span>
                          {t.player_pos && (
                            <span className={`px-1 py-0.2 rounded border text-[9px] font-bold ${posBadgeClass(t.player_pos)}`}>
                              {t.player_pos}
                            </span>
                          )}
                          {t.player_ovr && (
                            <span className="text-[10px] font-bold text-slate-500 tabular-nums">
                              {t.player_ovr}{t.player_age ? ` · ${t.player_age}岁` : ''}
                            </span>
                          )}
                          <span className={`text-[10px] font-semibold px-1.5 py-0.2 rounded ${tagCls}`}>{typeTag}</span>
                        </div>
                        <div className="text-[11px] text-slate-400 truncate mt-0.5">
                          <span className="tabular-nums">{t.transfer_date}</span> ·{' '}
                          {t.from_club_id > 0 && onInspectClub ? (
                            <button type="button" onClick={() => onInspectClub(t.from_club_id)} className="hover:text-emerald-700 hover:underline cursor-pointer">
                              {t.from_club_name}
                            </button>
                          ) : (
                            <span>{t.from_club_name}</span>
                          )}{' '}
                          →{' '}
                          {t.to_club_id > 0 && onInspectClub ? (
                            <button type="button" onClick={() => onInspectClub(t.to_club_id)} className="font-medium text-slate-600 hover:text-emerald-700 hover:underline cursor-pointer">
                              {t.to_club_name}
                            </button>
                          ) : (
                            <span className="font-medium text-slate-600">{t.to_club_name}</span>
                          )}
                        </div>
                      </div>
                      <span className="font-bold text-green-700 tabular-nums shrink-0">{t.fee > 0 ? fmtEur(t.fee) : '免签'}</span>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {/* Negotiation Modal (Portal -> immune to stacking contexts & sticky headers/bottom bars!) */}
      {target && createPortal(
        <div className="fixed inset-0 !m-0 bg-slate-900/50 z-[80] flex items-center justify-center p-3 sm:p-4" onClick={() => setTarget(null)}>
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-md w-full max-h-[88vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto flex-1">
            <div className="flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`px-1.5 py-0.5 rounded border text-[11px] font-bold whitespace-nowrap ${posBadgeClass(target.pos)}`}>
                    {target.pos} {POS_ZH[target.pos] || ''}
                  </span>
                  {Array.isArray(target.secondary_positions) && target.secondary_positions.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold whitespace-nowrap">
                      兼 {target.secondary_positions.map((sp: string) => POS_ZH[sp] || sp).join(' / ')}
                    </span>
                  )}
                  <h3 className="text-base font-bold text-slate-900">{target.name}</h3>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {target.club_name} · {target.age}岁 · {target.nationality} · 能力 {target.ovr} /{' '}
                  {isPro
                    ? `球探 ${scoutPotentialBadge(target.scout_potential).stars} ${scoutPotentialBadge(target.scout_potential).label}`
                    : `潜 ${target.potential}`}
                </p>
              </div>
              <button onClick={() => setTarget(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-6 gap-1 text-center text-[11px] font-mono tabular-nums">
              {[['速', target.pac], ['射', target.sho], ['传', target.pas], ['盘', target.dri], ['防', target.def], ['体', target.phy]].map(([k, v]: any) => (
                <div key={k} className="bg-slate-50 rounded py-1 border border-slate-100">
                  <div className="text-[10px] text-slate-400">{k}</div>
                  <div className="font-bold text-slate-800">{v}</div>
                </div>
              ))}
            </div>

            {target.club_id > 0 && !target.is_already_loaned && (
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-slate-100">
                <button
                  onClick={() => { setDealMode('buy'); setBidFeedback(null); }}
                  className={`py-1.5 rounded-md text-xs font-semibold cursor-pointer ${dealMode === 'buy' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'}`}
                >
                  永久转会
                </button>
                <button
                  onClick={() => { setDealMode('loan'); setBidFeedback(null); }}
                  className={`py-1.5 rounded-md text-xs font-semibold cursor-pointer ${dealMode === 'loan' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'}`}
                >
                  租借引进
                </button>
              </div>
            )}

            {dealMode === 'buy' ? (
              <div className="space-y-3 text-xs">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600 font-medium">1. 俱乐部转会费（预算 {fmtEur(results.club_budget?.transfer_budget)}）</span>
                    <span className="font-bold text-green-700 tabular-nums">{fmtEur(bidFee)}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(1_000_000, Math.min(results.club_budget?.transfer_budget || 200_000_000, Math.round((target.asking_price || 10_000_000) * 1.8)))}
                    step={Math.max(50_000, Math.round((target.asking_price || 1_000_000) / 40))}
                    value={bidFee}
                    onChange={(e) => setBidFee(Number(e.target.value))}
                    className="w-full accent-green-700"
                  />
                  <div className="flex items-center gap-2">
                    <input type="number" value={bidFee} onChange={(e) => setBidFee(Number(e.target.value))} className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 tabular-nums" />
                    <button onClick={() => setBidFee(target.asking_price)} className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 cursor-pointer">
                      参考价
                    </button>
                  </div>
                </div>

                {/* Personal Terms: Contract Years + Weekly Wage + Role Promise */}
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="font-semibold text-slate-800">2. 球员个人条款（需球员同意方可签约）</div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-slate-600">签约年限</span>
                      <span className="font-bold text-emerald-700 tabular-nums">
                        {contractYears} 年（合同至 {(consentPreview?.contract_until || (results.season ? results.season + contractYears : 2010 + contractYears))} 年夏窗）
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {[1, 2, 3, 4, 5].map((yr) => (
                        <button
                          key={yr}
                          type="button"
                          onClick={() => setContractYears(yr)}
                          className={`py-1.5 rounded-md border text-[11px] font-bold tabular-nums cursor-pointer transition ${
                            contractYears === yr
                              ? 'bg-emerald-700 text-white border-emerald-700 shadow-2xs'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {yr}年
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">开出周薪（现周薪 {fmtEur(target.wage)}）</span>
                      <span className="font-bold text-slate-900 tabular-nums">{fmtEur(offeredWage)}/周</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        step={1000}
                        value={offeredWage}
                        onChange={(e) => setOfferedWage(Number(e.target.value))}
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => setOfferedWage(consentPreview?.expected_wage || target.expected_wage || target.wage)}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 cursor-pointer shrink-0"
                      >
                        心理周薪
                      </button>
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-600 mb-1">队内定位承诺（签约后生效，影响每场心态，每月可调整1次）</div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {ROLE_OPTIONS.map((ro) => (
                        <button
                          key={ro.id}
                          type="button"
                          onClick={() => setRolePromise(ro.id)}
                          className={`py-1.5 rounded-md border text-[11px] font-semibold cursor-pointer ${
                            rolePromise === ro.id ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
                          }`}
                        >
                          {ro.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-slate-600">单季租借费</span>
                    <span className="font-bold text-slate-900 tabular-nums">{fmtEur(loanFee)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input type="number" value={loanFee} onChange={(e) => setLoanFee(Number(e.target.value))} className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 tabular-nums" />
                    <button onClick={() => setLoanFee(target.loan_fee_est || Math.round(target.market_value * 0.08))} className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 cursor-pointer shrink-0">
                      建议价
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-slate-600">承担薪水比例（周薪 {fmtEur(target.wage)}）</span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      我方承担 {fmtEur(Math.round((target.wage || 0) * wageShare))}/周
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[0.5, 0.75, 1.0].map((sh) => (
                      <button
                        key={sh}
                        type="button"
                        onClick={() => setWageShare(sh)}
                        className={`py-1.5 rounded-lg border font-semibold cursor-pointer transition ${
                          wageShare === sh
                            ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {Math.round(sh * 100)}%
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-slate-600 mb-1">承诺出场定位</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {ROLE_OPTIONS.map((ro) => (
                      <button
                        key={ro.id}
                        type="button"
                        onClick={() => setRolePromise(ro.id)}
                        className={`py-1.5 rounded-md border text-[11px] font-semibold cursor-pointer ${
                          rolePromise === ro.id ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        {ro.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                  <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                    <input type="checkbox" checked={includeBuyOpt} onChange={(e) => setIncludeBuyOpt(e.target.checked)} className="accent-green-700" />
                    附带可选买断条款
                  </label>
                  {includeBuyOpt && (
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500">买断费</span>
                      <input type="number" value={buyOptionFee} onChange={(e) => setBuyOptionFee(Number(e.target.value))} className="flex-1 px-2 py-1 rounded border border-slate-200 bg-white tabular-nums" />
                      <span className="font-bold text-green-700 tabular-nums">{fmtEur(buyOptionFee)}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Live Board Wage Redline Check */}
            {!bidFeedback?.ok && results.club_budget?.wage_budget_weekly > 0 && (() => {
              const curW = Number(results.club_budget?.weekly_wages || 0);
              const budW = Number(results.club_budget?.wage_budget_weekly || 0);
              const capW = Number(results.club_budget?.wage_cap_weekly || Math.round(budW * 1.1));
              const addedW = dealMode === 'loan' ? Math.round((target.wage || 0) * wageShare) : Math.max(0, Math.round(offeredWage || 0));
              if (curW + addedW <= capW) return null;
              return (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <div>
                    <div className="font-bold">周薪将超董事会红线，无法完成签约</div>
                    <div className="text-[11px] mt-0.5 tabular-nums">
                      当前周薪 {fmtEur(curW)} + 新增 {fmtEur(addedW)} = {fmtEur(curW + addedW)}/周（红线 {fmtEur(capW)}/周，基准预算 {fmtEur(budW)}/周）。需先出售或外租高薪球员释放至少 {fmtEur(curW + addedW - capW)}/周空间。
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Live Player Consent Preview */}
            {consentPreview && !bidFeedback?.ok && (
              <div className={`p-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                consentPreview.score >= 80
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : consentPreview.score >= 56
                  ? 'bg-green-50 border-green-200 text-green-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}>
                <div className="min-w-0">
                  <div className="font-bold">球员加盟态度：{consentPreview.label}（{consentPreview.score}%）</div>
                  <div className="text-[11px] opacity-85 mt-0.5">{consentPreview.reason}</div>
                </div>
              </div>
            )}

            {bidFeedback && (
              <div className={`p-3 rounded-lg text-xs flex items-start gap-2 ${bidFeedback.ok ? 'bg-green-50 border border-green-200 text-green-800' : 'bg-amber-50 border border-amber-200 text-amber-900'}`}>
                {bidFeedback.ok ? <Check className="w-4 h-4 shrink-0 mt-0.5" /> : <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />}
                <div>
                  <div>{bidFeedback.text}</div>
                  {bidFeedback.counter && (
                    <button
                      onClick={() => (dealMode === 'loan' ? setLoanFee(bidFeedback.counter!) : setBidFee(bidFeedback.counter!))}
                      className="mt-1 underline font-semibold cursor-pointer mr-3"
                    >
                      调整为 {fmtEur(bidFeedback.counter)}
                    </button>
                  )}
                  {dealMode === 'buy' && bidFeedback.expectedWage && (() => {
                    const baseTarget = Math.round(bidFeedback.expectedWage * 1.15);
                    const nextWage = baseTarget > offeredWage
                      ? baseTarget
                      : offeredWage < bidFeedback.expectedWage * 3.5
                      ? Math.max(offeredWage + 1000, Math.round(offeredWage * 1.25))
                      : 0;
                    return (
                      <div className="flex flex-wrap items-center gap-3 mt-1">
                        {nextWage > offeredWage && (
                          <button
                            type="button"
                            onClick={() => setOfferedWage(nextWage)}
                            className="underline font-semibold cursor-pointer"
                          >
                            提薪至 {fmtEur(nextWage)}/周
                          </button>
                        )}
                        {rolePromise !== 'key' && (
                          <button
                            type="button"
                            onClick={() => setRolePromise('key')}
                            className="underline font-semibold cursor-pointer"
                          >
                            提高定位至「绝对主力」
                          </button>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}

            </div>

            <div className="px-4 sm:px-5 py-3 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2 shrink-0">
              <button onClick={() => setTarget(null)} className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-600 cursor-pointer">
                关闭
              </button>
              {!bidFeedback?.ok && (
                <button onClick={handleSubmitBid} disabled={submitting} className="px-4 py-2 rounded-lg bg-green-700 hover:bg-green-800 text-white text-xs font-semibold cursor-pointer">
                  {submitting ? '谈判中...' : dealMode === 'loan' ? '提交租借报价' : '提交报价'}
                </button>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

import React, { useEffect, useRef } from 'react';
import {
  Trophy, Award, TrendingUp, AlertOctagon, Sparkles, ArrowRight, ShieldAlert, Star, Target, Zap, Crown
} from 'lucide-react';
import { fmtEur, fmtSeason, LEAGUE_ZH } from '../api';

export type CeremonyPayload =
  | { type: 'trophy'; data: any }
  | { type: 'season'; data: any }
  | { type: 'sacked'; data: any };

interface Props {
  ceremony: CeremonyPayload;
  onClose: () => void;
}

const ParticleCanvas: React.FC<{ mode: 'gold' | 'rain' | 'stadium' }> = ({ mode }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const W = () => canvas.width;
    const H = () => canvas.height;

    if (mode === 'gold') {
      const colors = ['#F59E0B', '#FBBF24', '#FDE68A', '#FFFFFF', '#10B981', '#D97706'];
      const pieces = Array.from({ length: 120 }, () => ({
        x: Math.random() * W(),
        y: Math.random() * H() - H(),
        w: 6 + Math.random() * 8,
        h: 4 + Math.random() * 5,
        vy: 1.6 + Math.random() * 3.1,
        vx: (Math.random() - 0.5) * 1.6,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.12,
        color: colors[Math.floor(Math.random() * colors.length)],
        wobble: Math.random() * Math.PI * 2,
      }));
      const draw = () => {
        ctx.clearRect(0, 0, W(), H());
        for (const p of pieces) {
          p.wobble += 0.045;
          p.x += p.vx + Math.sin(p.wobble) * 0.65;
          p.y += p.vy;
          p.rot += p.vrot;
          if (p.y > H() + 20) {
            p.y = -20;
            p.x = Math.random() * W();
          }
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.globalAlpha = 0.85;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          ctx.restore();
        }
        rafId = requestAnimationFrame(draw);
      };
      rafId = requestAnimationFrame(draw);
    } else if (mode === 'rain') {
      const drops = Array.from({ length: 95 }, () => ({
        x: Math.random() * W(),
        y: Math.random() * H(),
        len: 14 + Math.random() * 22,
        vy: 9 + Math.random() * 7,
        vx: -1.6,
        alpha: 0.12 + Math.random() * 0.22,
      }));
      const draw = () => {
        ctx.clearRect(0, 0, W(), H());
        ctx.lineWidth = 1.2;
        for (const d of drops) {
          d.x += d.vx;
          d.y += d.vy;
          if (d.y > H() + 20) {
            d.y = -25;
            d.x = Math.random() * (W() + 120);
          }
          ctx.strokeStyle = `rgba(226, 232, 240, ${d.alpha})`;
          ctx.beginPath();
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x + d.vx * 1.4, d.y + d.len);
          ctx.stroke();
        }
        rafId = requestAnimationFrame(draw);
      };
      rafId = requestAnimationFrame(draw);
    } else {
      const motes = Array.from({ length: 40 }, () => ({
        x: Math.random() * W(),
        y: Math.random() * H(),
        r: 1.5 + Math.random() * 2.5,
        vy: -0.35 - Math.random() * 0.45,
        alpha: 0.18 + Math.random() * 0.32,
      }));
      const draw = () => {
        ctx.clearRect(0, 0, W(), H());
        for (const m of motes) {
          m.y += m.vy;
          if (m.y < -10) {
            m.y = H() + 10;
            m.x = Math.random() * W();
          }
          ctx.fillStyle = `rgba(52, 211, 153, ${m.alpha})`;
          ctx.beginPath();
          ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
          ctx.fill();
        }
        rafId = requestAnimationFrame(draw);
      };
      rafId = requestAnimationFrame(draw);
    }

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [mode]);

  return <canvas ref={ref} className="fixed inset-0 pointer-events-none z-0" />;
};

export const CeremonyOverlay: React.FC<Props> = ({ ceremony, onClose }) => {
  // 1. Trophy Celebration Ceremony (Luminous Champagne Gold + Ivory Editorial Plaque)
  if (ceremony.type === 'trophy') {
    const t = ceremony.data;
    return (
      <div className="fixed inset-0 z-[70] bg-slate-900/55 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
        <ParticleCanvas mode="gold" />
        <div className="relative z-10 max-w-lg w-full rounded-3xl overflow-hidden border border-amber-300/80 bg-white text-slate-900 shadow-[0_24px_70px_rgba(15,23,42,0.32)] ceremony-pop">
          {/* Luminous Gold Hero */}
          <div className="relative px-6 pt-8 pb-7 text-center bg-gradient-to-b from-amber-50 via-amber-50/40 to-white border-b border-amber-100">
            <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-amber-100/90 border border-amber-300/80 text-amber-900 text-[11px] font-extrabold tracking-wider uppercase mb-5">
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              <span>CHAMPIONS · 冠军加冕</span>
            </div>

            <div className="relative mx-auto w-24 h-24 rounded-full bg-gradient-to-br from-amber-300 via-amber-500 to-yellow-600 p-[3px] shadow-[0_12px_36px_rgba(245,158,11,0.38)] mb-4">
              <div className="w-full h-full rounded-full bg-white flex items-center justify-center">
                <Trophy className="w-11 h-11 text-amber-500" />
              </div>
            </div>

            <div className="text-xs text-slate-500 font-semibold tracking-wide">
              {fmtSeason(t.season)} 赛季 · {t.date}
            </div>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 mt-1 font-display">
              {t.comp_name}冠军
            </h2>
            <div className="mt-2.5 inline-flex items-center justify-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-amber-200 shadow-2xs">
              {t.club_logo && <img src={t.club_logo} alt="" className="w-6 h-6 object-contain" />}
              <span className="text-base font-extrabold text-amber-800">{t.club_name}</span>
            </div>
          </div>

          <div className="p-6 space-y-4">
            <div className="grid grid-cols-2 gap-3 text-center tabular-nums">
              <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5">
                <div className="text-[11px] font-medium text-slate-500">决赛比分</div>
                <div className="text-xl font-black text-slate-900 mt-0.5 font-display">
                  {t.score_line || '夺冠'}
                </div>
                {t.opponent_name && <div className="text-[11px] text-slate-500 mt-0.5">击败 {t.opponent_name}</div>}
              </div>
              <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/80 p-3.5">
                <div className="text-[11px] font-medium text-emerald-800">冠军奖金</div>
                <div className="text-xl font-black text-emerald-700 mt-0.5 font-display">
                  +{fmtEur(t.prize_money)}
                </div>
                <div className="text-[11px] text-emerald-700/80 mt-0.5">商业赞助与声望飙升</div>
              </div>
            </div>

            <button
              onClick={onClose}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-extrabold text-sm shadow-sm transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>高举奖杯 · 继续征程</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 2. Sacked Press Release Card (Crisp Newspaper Breaking News Aesthetic)
  if (ceremony.type === 'sacked') {
    const s = ceremony.data;
    return (
      <div className="fixed inset-0 z-[70] bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
        <ParticleCanvas mode="rain" />
        <div className="relative z-10 max-w-lg w-full rounded-3xl overflow-hidden border border-rose-200 bg-white text-slate-900 shadow-2xl ceremony-pop">
          <div className="bg-rose-600 text-white px-5 py-2.5 flex items-center justify-between text-[11px] font-black tracking-wider uppercase">
            <span className="flex items-center gap-1.5">
              <AlertOctagon className="w-3.5 h-3.5" />
              <span>BREAKING NEWS · 俱乐部官方公告</span>
            </span>
            <span className="tabular-nums opacity-90">{s.date}</span>
          </div>

          <div className="p-6 text-center space-y-4">
            <div className="mx-auto w-20 h-20 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center shadow-2xs">
              {s.club_logo ? (
                <img src={s.club_logo} alt="" className="w-12 h-12 object-contain grayscale opacity-75" />
              ) : (
                <ShieldAlert className="w-10 h-10 text-rose-500" />
              )}
            </div>

            <div>
              <h2 className="text-2xl font-black text-slate-900 font-display">你已被 {s.club_name} 解雇</h2>
              <p className="text-xs text-rose-900 mt-2.5 leading-relaxed bg-rose-50 border border-rose-200/80 rounded-xl p-3.5 text-left">
                {s.reason}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 text-center tabular-nums">
              <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3">
                <div className="text-[11px] text-slate-500">本段执教战绩</div>
                <div className="text-sm font-extrabold text-slate-900 mt-0.5">
                  {s.wins}胜 {s.draws}平 {s.losses}负
                </div>
              </div>
              <div className="bg-rose-50/60 border border-rose-200/80 rounded-xl p-3">
                <div className="text-[11px] text-rose-700">当前主帅声望</div>
                <div className="text-sm font-extrabold text-rose-700 mt-0.5">{s.new_reputation}</div>
              </div>
            </div>

            <button
              onClick={onClose}
              className="w-full py-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-sm transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>离开训练基地 · 进入再就业市场</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 3. Grand End-of-Season Editorial Summary Report (Luminous White + Emerald/Gold Magazine Design)
  const sum = ceremony.data;
  const isGlory = sum.won_league || sum.promoted || (sum.trophies && sum.trophies.length > 0);
  const isRelegated = Boolean(sum.relegated);
  const particleMode: 'gold' | 'rain' | 'stadium' = isRelegated ? 'rain' : isGlory ? 'gold' : 'stadium';
  const fin = sum.finance || {};
  const budDiff =
    fin.hist_base_budget > 0
      ? Math.round(((fin.new_budget - fin.hist_base_budget) / fin.hist_base_budget) * 100)
      : 0;
  const repDelta = (fin.new_rep || 75) - (fin.old_rep || 75);
  const grade = sum.board_review?.grade;
  const totalGames = Math.max(1, (sum.w || 0) + (sum.d || 0) + (sum.l || 0));

  const heroGrad = isRelegated
    ? 'from-rose-700 via-rose-800 to-slate-900'
    : isGlory
    ? 'from-emerald-700 via-emerald-800 to-teal-900'
    : 'from-emerald-700 via-emerald-800 to-slate-900';

  const topAccentStrip = isRelegated
    ? 'from-rose-500 via-red-500 to-rose-600'
    : isGlory
    ? 'from-amber-400 via-yellow-400 to-emerald-500'
    : 'from-emerald-500 via-teal-500 to-emerald-600';

  const headline = isRelegated
    ? '遗憾降级 · 暂别顶级舞台'
    : sum.won_league
    ? '王者登顶 · 夺得联赛冠军'
    : sum.promoted
    ? '成功冲超 · 重返顶级联赛'
    : sum.trophies?.length > 0
    ? `荣耀加冕 · 斩获 ${sum.trophies.length} 座奖杯`
    : sum.next_euro === 'UCL'
    ? '锁定欧冠席位 · 圆满收官'
    : '赛季落幕 · 蓄力新征程';

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/55 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <ParticleCanvas mode={particleMode} />
      <div className="relative z-10 max-w-2xl w-full max-h-[92vh] rounded-3xl overflow-hidden border border-slate-200/90 bg-white text-slate-900 shadow-[0_28px_80px_rgba(15,23,42,0.34)] flex flex-col ceremony-pop">
        {/* Top Metallic Ribbon */}
        <div className={`h-1.5 w-full bg-gradient-to-r ${topAccentStrip} shrink-0`} />

        {/* Editorial Stadium Hero Banner */}
        <div className={`relative px-5 sm:px-7 py-6 bg-gradient-to-br ${heroGrad} text-white shrink-0 overflow-hidden`}>
          {/* Subtle decorative geometric sheen */}
          <div className="pointer-events-none absolute -right-14 -top-14 w-56 h-56 rounded-full bg-white/8 blur-2xl" />
          <div className="pointer-events-none absolute -left-10 -bottom-16 w-48 h-48 rounded-full bg-amber-300/10 blur-2xl" />

          <div className="relative flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div
                className={`w-14 h-14 rounded-2xl bg-white p-2 flex items-center justify-center shrink-0 shadow-md ${
                  isGlory ? 'ring-2 ring-amber-300' : 'ring-1 ring-white/40'
                }`}
              >
                {sum.club_logo ? (
                  <img
                    src={sum.club_logo}
                    alt=""
                    className={`w-full h-full object-contain ${isRelegated ? 'grayscale opacity-75' : ''}`}
                  />
                ) : (
                  <span className="font-black text-emerald-800 text-lg">{sum.club_name?.slice(0, 2)}</span>
                )}
              </div>
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 backdrop-blur-xs text-[10px] font-bold tracking-wider text-white/95 mb-1.5">
                  {isGlory ? <Crown className="w-3 h-3 text-amber-300" /> : <Sparkles className="w-3 h-3 text-emerald-300" />}
                  <span>{fmtSeason(sum.season)} 赛季官方年鉴 · {LEAGUE_ZH[sum.old_league] || sum.old_league}</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-white leading-tight font-display truncate">
                  {sum.club_name} · {headline}
                </h2>
              </div>
            </div>

            {grade && (
              <div
                className={`w-14 h-14 rounded-2xl flex flex-col items-center justify-center shrink-0 shadow-md font-display border-2 ${
                  grade === 'S'
                    ? 'bg-gradient-to-br from-amber-300 to-amber-500 text-slate-950 border-amber-100'
                    : grade === 'A'
                    ? 'bg-gradient-to-br from-emerald-400 to-emerald-600 text-white border-emerald-200'
                    : grade === 'F' || grade === 'D'
                    ? 'bg-gradient-to-br from-rose-500 to-rose-700 text-white border-rose-300'
                    : 'bg-white/20 text-white border-white/40 backdrop-blur-xs'
                }`}
              >
                <span className="text-[9px] font-extrabold leading-none opacity-85">赛季评级</span>
                <span className="text-2xl font-black leading-none mt-0.5">{grade}</span>
              </div>
            )}
          </div>
        </div>

        {/* Clean Bright Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 bg-[#FAFBFA]">
          {/* 4-Card Season Record Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
            <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-2xs text-center">
              <div className="text-[11px] font-medium text-slate-500">最终排名</div>
              <div
                className={`text-2xl font-black mt-1 font-display leading-none ${
                  isRelegated ? 'text-rose-600' : sum.rank === 1 ? 'text-amber-600' : 'text-slate-900'
                }`}
              >
                第 {sum.rank}
                <span className="text-xs font-semibold text-slate-400 ml-0.5">/{sum.total_teams}</span>
              </div>
              <div className="text-[10px] text-slate-400 mt-1">{LEAGUE_ZH[sum.old_league] || sum.old_league}</div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-2xs text-center">
              <div className="text-[11px] font-medium text-slate-500">赛季积分</div>
              <div className="text-2xl font-black text-emerald-700 mt-1 font-display leading-none">{sum.pts} 分</div>
              <div className="text-[10px] text-slate-500 mt-1 font-medium">
                {sum.w}胜 {sum.d}平 {sum.l}负
              </div>
              <div className="mt-1.5 h-1.5 rounded-full bg-slate-100 overflow-hidden flex">
                <div className="bg-emerald-500 h-full" style={{ width: `${((sum.w || 0) / totalGames) * 100}%` }} />
                <div className="bg-amber-400 h-full" style={{ width: `${((sum.d || 0) / totalGames) * 100}%` }} />
                <div className="bg-rose-400 h-full" style={{ width: `${((sum.l || 0) / totalGames) * 100}%` }} />
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-2xs text-center">
              <div className="text-[11px] font-medium text-slate-500">进失球 / 净胜球</div>
              <div className="text-2xl font-black text-slate-900 mt-1 font-display leading-none">
                {sum.gf}:{sum.ga}
              </div>
              <div
                className={`text-[11px] font-bold mt-1 ${
                  sum.gf - sum.ga >= 0 ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                净胜 {sum.gf - sum.ga >= 0 ? `+${sum.gf - sum.ga}` : sum.gf - sum.ga}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-2xs text-center flex flex-col justify-center">
              <div className="text-[11px] font-medium text-slate-500">下赛季资格</div>
              <div
                className={`text-sm font-black mt-1.5 ${
                  isRelegated
                    ? 'text-rose-600'
                    : sum.next_euro !== 'NONE'
                    ? 'text-emerald-700'
                    : 'text-slate-800'
                }`}
              >
                {isRelegated
                  ? `降入 ${LEAGUE_ZH[sum.new_league]}`
                  : sum.promoted
                  ? `升入 ${LEAGUE_ZH[sum.new_league]}`
                  : sum.next_euro !== 'NONE'
                  ? LEAGUE_ZH[sum.next_euro]
                  : LEAGUE_ZH[sum.new_league]}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">{fmtSeason(sum.new_season)}</div>
            </div>
          </div>

          {/* Trophies Won Ribbon */}
          {sum.trophies?.length > 0 && (
            <div className="rounded-2xl bg-gradient-to-r from-amber-50 via-yellow-50/80 to-amber-50 border border-amber-200/90 p-4 space-y-2.5">
              <div className="text-xs font-extrabold text-amber-900 flex items-center gap-1.5">
                <Trophy className="w-4 h-4 text-amber-600" />
                <span>本赛季荣誉锦标</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {sum.trophies.map((t: any, idx: number) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-amber-300/80 text-amber-900 text-xs font-extrabold shadow-2xs"
                  >
                    <Trophy className="w-3.5 h-3.5 text-amber-500" />
                    {t.comp_name}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Squad Season Awards (2x2 Luminous Cards) */}
          {(sum.awards?.top_scorer || sum.awards?.top_assister || sum.awards?.mvp || sum.awards?.most_improved) && (
            <div className="space-y-2.5">
              <div className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                <Award className="w-4 h-4 text-emerald-600" />
                <span>队内赛季最佳评选</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {sum.awards?.top_scorer && (
                  <div className="bg-white border border-amber-200/80 rounded-2xl p-3.5 flex items-center justify-between gap-2.5 shadow-2xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                        <Target className="w-4 h-4 text-amber-600" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold text-amber-700">队内金靴</div>
                        <div className="font-extrabold text-slate-900 truncate mt-0.5">{sum.awards.top_scorer.name}</div>
                      </div>
                    </div>
                    <div className="text-right tabular-nums shrink-0">
                      <div className="font-black text-amber-600 text-lg font-display leading-none">
                        {sum.awards.top_scorer.goals} 球
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{sum.awards.top_scorer.assists} 助攻</div>
                    </div>
                  </div>
                )}

                {sum.awards?.top_assister && (
                  <div className="bg-white border border-sky-200/80 rounded-2xl p-3.5 flex items-center justify-between gap-2.5 shadow-2xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-center shrink-0">
                        <Sparkles className="w-4 h-4 text-sky-600" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold text-sky-700">队内助攻王</div>
                        <div className="font-extrabold text-slate-900 truncate mt-0.5">{sum.awards.top_assister.name}</div>
                      </div>
                    </div>
                    <div className="text-right tabular-nums shrink-0">
                      <div className="font-black text-sky-600 text-lg font-display leading-none">
                        {sum.awards.top_assister.assists} 助
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{sum.awards.top_assister.goals} 进球</div>
                    </div>
                  </div>
                )}

                {sum.awards?.mvp && (
                  <div className="bg-white border border-emerald-200/80 rounded-2xl p-3.5 flex items-center justify-between gap-2.5 shadow-2xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                        <Star className="w-4 h-4 text-emerald-600" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold text-emerald-700">赛季最佳球员 MVP</div>
                        <div className="font-extrabold text-slate-900 truncate mt-0.5">{sum.awards.mvp.name}</div>
                      </div>
                    </div>
                    <div className="text-right tabular-nums shrink-0">
                      <div className="font-black text-emerald-700 text-lg font-display leading-none">
                        {sum.awards.mvp.avg_rating} 分
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">出战 {sum.awards.mvp.apps} 场</div>
                    </div>
                  </div>
                )}

                {sum.awards?.most_improved && (
                  <div className="bg-white border border-teal-200/80 rounded-2xl p-3.5 flex items-center justify-between gap-2.5 shadow-2xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center shrink-0">
                        <Zap className="w-4 h-4 text-teal-600" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold text-teal-700">最佳进步球员</div>
                        <div className="font-extrabold text-slate-900 truncate mt-0.5">
                          {sum.awards.most_improved.name}{' '}
                          <span className="text-slate-400 font-normal">({sum.awards.most_improved.age}岁)</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right tabular-nums shrink-0">
                      <div className="font-black text-teal-700 text-lg font-display leading-none">
                        +{sum.awards.most_improved.delta}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">现能力 {sum.awards.most_improved.ovr}</div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* New Season Finance & Board Review Card */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 space-y-3 shadow-2xs text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-extrabold text-slate-800 flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-emerald-600" />
                <span>{fmtSeason(sum.new_season)} 新赛季财政与声望展望</span>
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-[11px] tabular-nums text-slate-700 font-semibold">
                俱乐部声望 {fin.old_rep} →{' '}
                <strong className={repDelta >= 0 ? 'text-emerald-700' : 'text-rose-600'}>
                  {fin.new_rep} ({repDelta >= 0 ? `+${repDelta}` : repDelta})
                </strong>
              </span>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-100 p-3 flex flex-wrap items-center justify-between gap-2 tabular-nums">
              <div>
                <div className="text-[11px] text-slate-500">新赛季初始转会预算</div>
                <div
                  className={`text-2xl font-black font-display mt-0.5 leading-none ${
                    isRelegated ? 'text-rose-600' : 'text-emerald-700'
                  }`}
                >
                  {fmtEur(fin.new_budget)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] text-slate-400">历史同年基准 {fmtEur(fin.hist_base_budget)}</div>
                <span
                  className={`inline-block mt-1 px-2 py-0.5 rounded-md text-[11px] font-bold ${
                    budDiff >= 0
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-rose-100 text-rose-700'
                  }`}
                >
                  {budDiff >= 0 ? `超历史基准 +${budDiff}%` : `低于历史基准 ${budDiff}%`}
                </span>
              </div>
            </div>

            {sum.board_review?.summary && (
              <div className="rounded-xl bg-emerald-50/50 border border-emerald-100 px-3.5 py-2.5 text-[11px] text-slate-700 leading-relaxed">
                <span className="font-bold text-emerald-900 mr-1">董事会评语：</span>
                {sum.board_review.summary}
              </div>
            )}
          </div>
        </div>

        {/* Clean Footer CTA */}
        <div className="px-5 sm:px-6 py-4 border-t border-slate-100 bg-white shrink-0">
          <button
            onClick={onClose}
            className={`w-full py-3.5 rounded-xl font-extrabold text-sm shadow-sm transition flex items-center justify-center gap-2 cursor-pointer ${
              isRelegated
                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                : isGlory
                ? 'bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white'
                : 'bg-emerald-700 hover:bg-emerald-800 text-white'
            }`}
          >
            <span>
              {sum.board_review?.sacked
                ? '查看董事会最终决定'
                : isRelegated
                ? `卧薪尝胆 · 开启 ${fmtSeason(sum.new_season)} 新赛季`
                : `开启 ${fmtSeason(sum.new_season)} 新赛季`}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useRef } from 'react';
import { Trophy, Award, TrendingUp, AlertOctagon, Sparkles, ArrowRight, ShieldAlert, Flame } from 'lucide-react';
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
      const pieces = Array.from({ length: 130 }, () => ({
        x: Math.random() * W(),
        y: Math.random() * H() - H(),
        w: 6 + Math.random() * 8,
        h: 4 + Math.random() * 5,
        vy: 1.8 + Math.random() * 3.4,
        vx: (Math.random() - 0.5) * 1.8,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.14,
        color: colors[Math.floor(Math.random() * colors.length)],
        wobble: Math.random() * Math.PI * 2,
      }));
      const draw = () => {
        ctx.clearRect(0, 0, W(), H());
        for (const p of pieces) {
          p.wobble += 0.05;
          p.x += p.vx + Math.sin(p.wobble) * 0.7;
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
          ctx.globalAlpha = 0.88;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          ctx.restore();
        }
        rafId = requestAnimationFrame(draw);
      };
      rafId = requestAnimationFrame(draw);
    } else if (mode === 'rain') {
      const drops = Array.from({ length: 110 }, () => ({
        x: Math.random() * W(),
        y: Math.random() * H(),
        len: 14 + Math.random() * 22,
        vy: 9 + Math.random() * 8,
        vx: -1.8,
        alpha: 0.14 + Math.random() * 0.24,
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
      const motes = Array.from({ length: 42 }, () => ({
        x: Math.random() * W(),
        y: Math.random() * H(),
        r: 1.2 + Math.random() * 2.2,
        vy: -0.35 - Math.random() * 0.45,
        alpha: 0.15 + Math.random() * 0.35,
      }));
      const draw = () => {
        ctx.clearRect(0, 0, W(), H());
        for (const m of motes) {
          m.y += m.vy;
          if (m.y < -10) {
            m.y = H() + 10;
            m.x = Math.random() * W();
          }
          ctx.fillStyle = `rgba(167, 243, 208, ${m.alpha})`;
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
  if (ceremony.type === 'trophy') {
    const t = ceremony.data;
    return (
      <div className="fixed inset-0 z-[70] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
        <ParticleCanvas mode="gold" />
        <div className="relative z-10 max-w-lg w-full rounded-2xl overflow-hidden border border-amber-400/50 bg-[#0D1512] text-white shadow-2xl ceremony-pop">
          {/* Spotlight header */}
          <div className="relative px-6 pt-8 pb-6 text-center bg-gradient-to-b from-amber-500/25 via-emerald-950/60 to-transparent">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 text-[11px] font-bold tracking-wider uppercase mb-4">
              <Sparkles className="w-3.5 h-3.5" />
              <span>CHAMPIONS · 冠军诞生</span>
            </div>

            <div className="relative mx-auto w-24 h-24 rounded-full bg-gradient-to-br from-amber-300 via-amber-500 to-yellow-700 p-[3px] shadow-[0_0_50px_rgba(245,158,11,0.45)] mb-4">
              <div className="w-full h-full rounded-full bg-[#111916] flex items-center justify-center relative overflow-hidden">
                <Trophy className="w-12 h-12 text-amber-300 drop-shadow" />
              </div>
            </div>

            <div className="text-xs text-amber-200/80 font-semibold tracking-wide">
              {fmtSeason(t.season)} 赛季 · {t.date}
            </div>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white mt-1 font-display">
              {t.comp_name}冠军
            </h2>
            <div className="mt-2 flex items-center justify-center gap-2">
              {t.club_logo && <img src={t.club_logo} alt="" className="w-7 h-7 object-contain" />}
              <span className="text-lg font-extrabold text-amber-300">{t.club_name}</span>
            </div>
          </div>

          <div className="px-6 pb-6 space-y-4">
            <div className="grid grid-cols-2 gap-2.5 text-center bg-white/5 border border-white/10 rounded-xl p-3.5 tabular-nums">
              <div>
                <div className="text-[11px] text-slate-400">决赛比分</div>
                <div className="text-lg font-black text-white mt-0.5 font-display">
                  {t.score_line || '夺冠'}
                </div>
                {t.opponent_name && <div className="text-[10px] text-slate-400">击败 {t.opponent_name}</div>}
              </div>
              <div>
                <div className="text-[11px] text-slate-400">冠军奖金</div>
                <div className="text-lg font-black text-emerald-400 mt-0.5 font-display">
                  +{fmtEur(t.prize_money)}
                </div>
                <div className="text-[10px] text-slate-400">商业赞助与声望飙升</div>
              </div>
            </div>

            <button
              onClick={onClose}
              className="w-full py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>高举奖杯 · 继续征程</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (ceremony.type === 'sacked') {
    const s = ceremony.data;
    return (
      <div className="fixed inset-0 z-[70] bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
        <ParticleCanvas mode="rain" />
        <div className="relative z-10 max-w-lg w-full rounded-2xl overflow-hidden border border-rose-500/50 bg-[#120D10] text-white shadow-2xl ceremony-pop">
          {/* Breaking News Strip */}
          <div className="bg-rose-700 px-5 py-2 flex items-center justify-between text-[11px] font-black tracking-wider uppercase">
            <span className="flex items-center gap-1.5">
              <AlertOctagon className="w-3.5 h-3.5" />
              <span>BREAKING NEWS · 俱乐部官方通告</span>
            </span>
            <span className="tabular-nums opacity-85">{s.date}</span>
          </div>

          <div className="p-6 text-center space-y-4">
            <div className="mx-auto w-20 h-20 rounded-full bg-rose-950/80 border border-rose-500/40 flex items-center justify-center">
              {s.club_logo ? (
                <img src={s.club_logo} alt="" className="w-12 h-12 object-contain grayscale opacity-80" />
              ) : (
                <ShieldAlert className="w-10 h-10 text-rose-400" />
              )}
            </div>

            <div>
              <h2 className="text-2xl font-black text-white font-display">你已被 {s.club_name} 解雇</h2>
              <p className="text-xs text-rose-200/90 mt-2 leading-relaxed bg-rose-950/50 border border-rose-500/20 rounded-xl p-3">
                {s.reason}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-center bg-white/5 border border-white/10 rounded-xl p-3 tabular-nums">
              <div>
                <div className="text-[11px] text-slate-400">本段执教战绩</div>
                <div className="text-sm font-bold text-white mt-0.5">
                  {s.wins}胜 {s.draws}平 {s.losses}负
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">当前主帅声望</div>
                <div className="text-sm font-bold text-rose-300 mt-0.5">{s.new_reputation}</div>
              </div>
            </div>

            <button
              onClick={onClose}
              className="w-full py-3 rounded-xl bg-white hover:bg-slate-100 text-slate-950 font-extrabold text-sm transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>离开训练基地 · 进入再就业市场</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Grand End-of-Season Summary Ceremony
  const sum = ceremony.data;
  const isGlory = sum.won_league || sum.promoted || (sum.trophies && sum.trophies.length > 0);
  const isRelegated = Boolean(sum.relegated);
  const particleMode: 'gold' | 'rain' | 'stadium' = isRelegated ? 'rain' : isGlory ? 'gold' : 'stadium';
  const fin = sum.finance || {};
  const budDiff = fin.hist_base_budget > 0 ? Math.round(((fin.new_budget - fin.hist_base_budget) / fin.hist_base_budget) * 100) : 0;
  const repDelta = (fin.new_rep || 75) - (fin.old_rep || 75);
  const grade = sum.board_review?.grade;

  const headerTheme = isRelegated
    ? 'from-rose-950 via-[#1A0D10] to-[#111318] border-rose-500/40'
    : isGlory
    ? 'from-amber-900/70 via-[#10241A] to-[#0E1412] border-amber-400/40'
    : 'from-emerald-950 via-[#0F1E18] to-[#0F1418] border-emerald-500/30';

  const headline = isRelegated
    ? '惨痛降级 · 坠入次级联赛'
    : sum.won_league
    ? '王者登顶 · 夺得顶级联赛冠军'
    : sum.promoted
    ? '成功冲超 · 重返顶级舞台'
    : sum.trophies?.length > 0
    ? `荣耀加冕 · 斩获 ${sum.trophies.length} 座冠军奖杯`
    : sum.next_euro === 'UCL'
    ? '锁定欧冠席位 · 圆满收官'
    : '赛季落幕 · 蓄力新征程';

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <ParticleCanvas mode={particleMode} />
      <div className={`relative z-10 max-w-2xl w-full max-h-[92vh] rounded-2xl overflow-hidden border bg-gradient-to-b ${headerTheme} text-white shadow-2xl flex flex-col ceremony-pop`}>
        {/* Top Hero Banner */}
        <div className="px-5 sm:px-6 pt-6 pb-4 border-b border-white/10 shrink-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {sum.club_logo && (
                <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/15 p-1.5 flex items-center justify-center shrink-0">
                  <img src={sum.club_logo} alt="" className={`w-full h-full object-contain ${isRelegated ? 'grayscale' : ''}`} />
                </div>
              )}
              <div className="min-w-0">
                <div className="text-[11px] font-bold tracking-wider uppercase text-slate-300 flex items-center gap-2">
                  <span>{fmtSeason(sum.season)} 赛季总结报告</span>
                  <span>·</span>
                  <span>{LEAGUE_ZH[sum.old_league] || sum.old_league}</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-white mt-0.5 leading-tight font-display">
                  {sum.club_name} · {headline}
                </h2>
              </div>
            </div>

            {grade && (
              <div
                className={`w-12 h-12 rounded-xl flex flex-col items-center justify-center border shrink-0 font-display ${
                  grade === 'S'
                    ? 'bg-amber-400 text-slate-950 border-amber-200'
                    : grade === 'A'
                    ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                    : grade === 'F' || grade === 'D'
                    ? 'bg-rose-600 text-white border-rose-400'
                    : 'bg-white/15 text-white border-white/25'
                }`}
              >
                <span className="text-[9px] font-bold leading-none opacity-80">评级</span>
                <span className="text-2xl font-black leading-none">{grade}</span>
              </div>
            )}
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
          {/* Season Record Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center tabular-nums">
            <div className="bg-white/6 border border-white/10 rounded-xl p-3">
              <div className="text-[11px] text-slate-400">最终排名</div>
              <div className={`text-xl font-black mt-0.5 font-display ${isRelegated ? 'text-rose-400' : sum.rank === 1 ? 'text-amber-300' : 'text-white'}`}>
                第 {sum.rank} <span className="text-xs font-normal text-slate-400">/ {sum.total_teams}</span>
              </div>
            </div>
            <div className="bg-white/6 border border-white/10 rounded-xl p-3">
              <div className="text-[11px] text-slate-400">积分与胜平负</div>
              <div className="text-xl font-black text-white mt-0.5 font-display">{sum.pts} 分</div>
              <div className="text-[10px] text-slate-400">{sum.w}胜 {sum.d}平 {sum.l}负</div>
            </div>
            <div className="bg-white/6 border border-white/10 rounded-xl p-3">
              <div className="text-[11px] text-slate-400">进失球 / 净胜球</div>
              <div className="text-lg font-black text-white mt-0.5 font-display">{sum.gf} : {sum.ga}</div>
              <div className="text-[10px] text-slate-400">净胜 {sum.gf - sum.ga >= 0 ? `+${sum.gf - sum.ga}` : sum.gf - sum.ga}</div>
            </div>
            <div className="bg-white/6 border border-white/10 rounded-xl p-3">
              <div className="text-[11px] text-slate-400">下赛季欧战/级别</div>
              <div className={`text-sm font-extrabold mt-1.5 ${isRelegated ? 'text-rose-400' : sum.next_euro !== 'NONE' ? 'text-emerald-300' : 'text-slate-200'}`}>
                {isRelegated
                  ? `降入 ${LEAGUE_ZH[sum.new_league]}`
                  : sum.promoted
                  ? `升入 ${LEAGUE_ZH[sum.new_league]}`
                  : sum.next_euro !== 'NONE'
                  ? LEAGUE_ZH[sum.next_euro]
                  : LEAGUE_ZH[sum.new_league]}
              </div>
            </div>
          </div>

          {/* Trophies Won This Season */}
          {sum.trophies?.length > 0 && (
            <div className="bg-amber-400/10 border border-amber-400/30 rounded-xl p-3.5 space-y-2">
              <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                <Trophy className="w-4 h-4" />
                <span>本赛季荣誉锦标</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {sum.trophies.map((t: any, idx: number) => (
                  <span key={idx} className="px-3 py-1 rounded-lg bg-amber-400/20 border border-amber-300/35 text-amber-100 text-xs font-bold">
                    {t.comp_name}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Squad Season Awards */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
              <Award className="w-4 h-4 text-emerald-400" />
              <span>队内赛季最佳奖项</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              {sum.awards?.top_scorer && (
                <div className="bg-white/6 border border-white/10 rounded-xl p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] text-amber-300 font-bold">队内金靴</div>
                    <div className="font-bold text-white truncate mt-0.5">{sum.awards.top_scorer.name}</div>
                  </div>
                  <div className="text-right tabular-nums shrink-0">
                    <div className="font-black text-amber-300 text-base font-display">{sum.awards.top_scorer.goals} 球</div>
                    <div className="text-[10px] text-slate-400">{sum.awards.top_scorer.assists} 助攻</div>
                  </div>
                </div>
              )}
              {sum.awards?.top_assister && (
                <div className="bg-white/6 border border-white/10 rounded-xl p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] text-sky-300 font-bold">队内助攻王</div>
                    <div className="font-bold text-white truncate mt-0.5">{sum.awards.top_assister.name}</div>
                  </div>
                  <div className="text-right tabular-nums shrink-0">
                    <div className="font-black text-sky-300 text-base font-display">{sum.awards.top_assister.assists} 助</div>
                    <div className="text-[10px] text-slate-400">{sum.awards.top_assister.goals} 进球</div>
                  </div>
                </div>
              )}
              {sum.awards?.mvp && (
                <div className="bg-white/6 border border-white/10 rounded-xl p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] text-emerald-300 font-bold">赛季最佳球员（MVP）</div>
                    <div className="font-bold text-white truncate mt-0.5">{sum.awards.mvp.name}</div>
                  </div>
                  <div className="text-right tabular-nums shrink-0">
                    <div className="font-black text-emerald-300 text-base font-display">{sum.awards.mvp.avg_rating} 分</div>
                    <div className="text-[10px] text-slate-400">出战 {sum.awards.mvp.apps} 场</div>
                  </div>
                </div>
              )}
              {sum.awards?.most_improved && (
                <div className="bg-white/6 border border-white/10 rounded-xl p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] text-lime-300 font-bold">最佳进步球员</div>
                    <div className="font-bold text-white truncate mt-0.5">
                      {sum.awards.most_improved.name} <span className="text-slate-400 font-normal">({sum.awards.most_improved.age}岁)</span>
                    </div>
                  </div>
                  <div className="text-right tabular-nums shrink-0">
                    <div className="font-black text-lime-300 text-base font-display">+{sum.awards.most_improved.delta}</div>
                    <div className="text-[10px] text-slate-400">现能力 {sum.awards.most_improved.ovr}</div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Dynamic Finance & New Season Wonderkids */}
          <div className="bg-white/6 border border-white/10 rounded-xl p-3.5 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-slate-200 flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                <span>{fmtSeason(sum.new_season)} 新赛季财政与声望变动</span>
              </span>
              <span className="text-[11px] tabular-nums text-slate-300">
                俱乐部声望 {fin.old_rep} → <strong className={repDelta >= 0 ? 'text-emerald-300' : 'text-rose-400'}>{fin.new_rep} ({repDelta >= 0 ? `+${repDelta}` : repDelta})</strong>
              </span>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-2 tabular-nums">
              <div>
                <span className="text-slate-400">新赛季转会预算：</span>
                <span className={`text-lg font-black font-display ${isRelegated ? 'text-rose-400' : 'text-emerald-300'}`}>
                  {fmtEur(fin.new_budget)}
                </span>
              </div>
              <span className="text-[11px] text-slate-400">
                历史同年基准 {fmtEur(fin.hist_base_budget)}（{budDiff >= 0 ? `+${budDiff}%` : `${budDiff}%`}）
              </span>
            </div>
            {sum.board_review?.summary && (
              <div className="text-[11px] text-slate-300 pt-2 border-t border-white/10">
                董事会评语：{sum.board_review.summary}
              </div>
            )}
          </div>

          {sum.notable_wonderkids?.length > 0 && (
            <div className="bg-white/5 border border-white/10 rounded-xl p-3.5 space-y-2 text-xs">
              <div className="font-bold text-slate-200 flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 text-amber-400" />
                <span>{sum.new_season} 届历史青训营开启（新增 {sum.new_youth_count} 名真实新星）</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {sum.notable_wonderkids.map((w: any, idx: number) => (
                  <span key={idx} className="px-2.5 py-1 rounded-lg bg-white/10 text-slate-100 text-[11px]">
                    <strong>{w.name}</strong> <span className="text-slate-400">{w.pos} · {w.club}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer CTA */}
        <div className="px-5 sm:px-6 py-4 border-t border-white/10 bg-black/25 shrink-0">
          <button
            onClick={onClose}
            className={`w-full py-3 rounded-xl font-extrabold text-sm transition flex items-center justify-center gap-2 cursor-pointer ${
              isRelegated
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : isGlory
                ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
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

import React, { useEffect, useRef, useState } from 'react';
import {
  Play, Pause, FastForward, Megaphone, RefreshCw, Sliders, CheckCircle2, Trophy
} from 'lucide-react';
import { api, LEAGUE_ZH } from '../api';

interface Props {
  saveId: string;
  matchId: number;
  onFinishMatch: () => void;
}

const FORMATIONS = ['4-3-3', '4-2-3-1', '4-4-2', '3-5-2', '3-4-2-1', '4-1-4-1', '5-3-2'];
const MENTALITIES = [
  { v: -2, label: '铁桶阵' },
  { v: -1, label: '稳守反击' },
  { v: 0, label: '平衡' },
  { v: 1, label: '积极进攻' },
  { v: 2, label: '全力压上' },
];
const SHOUTS = [
  { k: 'encourage', label: '👏 鼓励士气' },
  { k: 'focus', label: '🎯 要求专注' },
  { k: 'attack', label: '🔥 全军压上' },
  { k: 'tighten', label: '🛡️ 收缩防线' },
  { k: 'berate', label: '⚡ 严厉训斥' },
];

export const LiveMatchView: React.FC<Props> = ({ saveId, matchId, onFinishMatch }) => {
  const [state, setState] = useState<any>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(2); // 1=800ms, 2=420ms, 4=180ms
  const [coachTab, setCoachTab] = useState<'tactics' | 'subs' | 'shouts'>('tactics');
  const [selectedOut, setSelectedOut] = useState<number | null>(null);
  const [goalBanner, setGoalBanner] = useState<string>('');
  const [committing, setCommitting] = useState(false);

  // Smooth Canvas animation refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetRef = useRef<any>(null);
  const smoothPosRef = useRef<Record<string, { x: number; y: number }>>({});
  const smoothBallRef = useRef<{ x: number; y: number }>({ x: 50, y: 50 });
  const steppingRef = useRef(false);

  useEffect(() => {
    api.matchStart(saveId, matchId).then((s) => {
      setState(s);
      targetRef.current = s;
    });
  }, [saveId, matchId]);

  // Step timer loop
  useEffect(() => {
    if (!playing || !state || state.finished) return;
    const ms = speed === 1 ? 820 : speed === 2 ? 420 : 190;
    const timer = setInterval(async () => {
      if (steppingRef.current) return;
      steppingRef.current = true;
      try {
        const next = await api.matchStep(saveId, matchId, 1, false);
        setState(next);
        targetRef.current = next;
        if (next.last_event_type === 'goal') {
          setGoalBanner(next.last_event_text);
          setTimeout(() => setGoalBanner(''), 2600);
        }
        if (next.halftime || next.finished) {
          setPlaying(false);
        }
      } finally {
        steppingRef.current = false;
      }
    }, ms);
    return () => clearInterval(timer);
  }, [playing, speed, saveId, matchId, state?.finished]);

  // 60 FPS Smooth 2D Pitch Canvas Renderer
  useEffect(() => {
    let rafId = 0;
    const render = () => {
      const canvas = canvasRef.current;
      const st = targetRef.current;
      if (canvas && st) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const W = canvas.width;
          const H = canvas.height;
          const pad = 26;
          const pw = W - pad * 2;
          const ph = H - pad * 2;
          const toX = (x: number) => pad + (x / 100) * pw;
          const toY = (y: number) => pad + (y / 100) * ph;

          // 1. Mowed emerald grass stripes
          const stripes = 12;
          const sw = W / stripes;
          for (let i = 0; i < stripes; i++) {
            ctx.fillStyle = i % 2 === 0 ? '#238C4F' : '#289C58';
            ctx.fillRect(i * sw, 0, sw + 1, H);
          }

          // 2. Crisp white pitch markings
          ctx.strokeStyle = 'rgba(255,255,255,0.82)';
          ctx.lineWidth = 2;
          ctx.strokeRect(pad, pad, pw, ph);
          // Halfway line & center circle
          ctx.beginPath();
          ctx.moveTo(W / 2, pad);
          ctx.lineTo(W / 2, pad + ph);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(W / 2, H / 2, ph * 0.16, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(W / 2, H / 2, 3, 0, Math.PI * 2);
          ctx.fillStyle = '#fff';
          ctx.fill();

          // Penalty boxes
          const boxW = pw * 0.15;
          const boxH = ph * 0.54;
          const boxY = pad + (ph - boxH) / 2;
          ctx.strokeRect(pad, boxY, boxW, boxH);
          ctx.strokeRect(pad + pw - boxW, boxY, boxW, boxH);
          // 6-yard boxes
          const sW = pw * 0.055;
          const sH = ph * 0.28;
          const sY = pad + (ph - sH) / 2;
          ctx.strokeRect(pad, sY, sW, sH);
          ctx.strokeRect(pad + pw - sW, sY, sW, sH);

          // Goals
          ctx.fillStyle = 'rgba(255,255,255,0.28)';
          const gH = ph * 0.16;
          const gY = pad + (ph - gH) / 2;
          ctx.fillRect(pad - 9, gY, 9, gH);
          ctx.fillRect(pad + pw, gY, 9, gH);
          ctx.strokeRect(pad - 9, gY, 9, gH);
          ctx.strokeRect(pad + pw, gY, 9, gH);

          // 3. Interpolate & draw players
          const drawTeam = (players: any[], fill: string, stroke: string, textCol: string) => {
            for (const p of players) {
              const key = `${p.player_id}`;
              const prev = smoothPosRef.current[key] || { x: p.x, y: p.y };
              const nx = prev.x + (p.x - prev.x) * 0.14;
              const ny = prev.y + (p.y - prev.y) * 0.14;
              smoothPosRef.current[key] = { x: nx, y: ny };

              const px = toX(nx);
              const py = toY(ny);

              // Subtle ground shadow
              ctx.beginPath();
              ctx.ellipse(px, py + 9, 10, 4, 0, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(0,0,0,0.22)';
              ctx.fill();

              // Player disc
              ctx.beginPath();
              ctx.arc(px, py, 11, 0, Math.PI * 2);
              ctx.fillStyle = fill;
              ctx.fill();
              ctx.lineWidth = st.ball?.carrier_id === p.player_id ? 3 : 2;
              ctx.strokeStyle = st.ball?.carrier_id === p.player_id ? '#FACC15' : stroke;
              ctx.stroke();

              // Shirt number
              ctx.fillStyle = textCol;
              ctx.font = 'bold 10px sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(String(p.shirt_num), px, py + 0.5);

              // Last name pill (home below disc, away above disc to prevent overlap during tight marking!)
              const rawLast = p.name.split(' ').slice(-1)[0];
              const shortName = rawLast.length > 10 ? rawLast.slice(0, 9) + '…' : rawLast;
              ctx.font = '600 9px sans-serif';
              const tw = ctx.measureText(shortName).width + 6;
              const isAwayTeam = fill === '#DC2626';
              const labelY = isAwayTeam ? py - 24 : py + 12;
              ctx.fillStyle = 'rgba(15,23,42,0.78)';
              ctx.fillRect(px - tw / 2, labelY, tw, 12);
              ctx.fillStyle = '#FFFFFF';
              ctx.fillText(shortName, px, labelY + 6.5);
            }
          };

          drawTeam(st.home.players || [], '#1E3A8A', '#FFFFFF', '#FFFFFF');
          drawTeam(st.away.players || [], '#DC2626', '#FFFFFF', '#FFFFFF');

          // 4. Interpolate & draw soccer ball
          const b = st.ball || { x: 50, y: 50 };
          smoothBallRef.current.x += (b.x - smoothBallRef.current.x) * 0.22;
          smoothBallRef.current.y += (b.y - smoothBallRef.current.y) * 0.22;
          const bx = toX(smoothBallRef.current.x);
          const by = toY(smoothBallRef.current.y);

          ctx.beginPath();
          ctx.arc(bx, by + 3, 5.5, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(0,0,0,0.25)';
          ctx.fill();

          ctx.beginPath();
          ctx.arc(bx, by, 5.8, 0, Math.PI * 2);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = '#111827';
          ctx.stroke();
        }
      }
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleSkipToEnd = async () => {
    setPlaying(false);
    const fin = await api.matchStep(saveId, matchId, 1, true);
    setState(fin);
    targetRef.current = fin;
  };

  const handleCommitAndReturn = async () => {
    setCommitting(true);
    try {
      await api.matchCommit(saveId, matchId);
      onFinishMatch();
    } finally {
      setCommitting(false);
    }
  };

  const handleLiveTactics = async (patch: any) => {
    if (!state) return;
    const myTeam = state.player_side === 'home' ? state.home : state.away;
    const payload = {
      formation: patch.formation ?? myTeam.formation,
      mentality: patch.mentality ?? myTeam.mentality,
      pressing: patch.pressing ?? myTeam.pressing,
      tempo: patch.tempo ?? myTeam.tempo,
      width: patch.width ?? myTeam.width,
    };
    const next = await api.matchLiveTactics(saveId, matchId, payload);
    setState(next);
    targetRef.current = next;
  };

  const handleShout = async (shoutKey: string) => {
    const next = await api.matchLiveShout(saveId, matchId, shoutKey);
    setState(next);
    targetRef.current = next;
  };

  const handleSub = async (inPid: number) => {
    if (!selectedOut) return;
    const next = await api.matchLiveSub(saveId, matchId, selectedOut, inPid);
    setState(next);
    targetRef.current = next;
    setSelectedOut(null);
  };

  if (!state) return <div className="py-20 text-center text-sm text-slate-400">正在进场热身，准备开球...</div>;

  const myTeam = state.player_side === 'home' ? state.home : state.away;
  const momentumPct = Math.max(8, Math.min(92, 50 + state.momentum * 0.42));

  return (
    <div className="space-y-4">
      {/* Crisp Broadcast Scoreboard Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-bold border border-emerald-200 flex items-center gap-1">
              <Trophy className="w-3.5 h-3.5" /> {LEAGUE_ZH[state.competition] || state.competition}
            </span>
            <span className="tabular-nums">{state.match_date}</span>
          </div>

          {/* Scoreboard Center */}
          <div className="flex items-center gap-4">
            <div className="text-right">
              <div className="text-sm sm:text-base font-extrabold text-blue-900 flex items-center justify-end gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-800 inline-block" />
                {state.home.club_name}
              </div>
              <div className="text-[10px] text-slate-400">{state.home.formation} {state.player_side === 'home' ? '· 我方' : ''}</div>
            </div>
            <div className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xl font-black tabular-nums tracking-wider flex items-center gap-3">
              <span>{state.home.goals}</span>
              <span className="text-slate-500 text-sm">-</span>
              <span>{state.away.goals}</span>
            </div>
            <div className="text-left">
              <div className="text-sm sm:text-base font-extrabold text-red-700 flex items-center gap-1.5">
                {state.away.club_name}
                <span className="w-2.5 h-2.5 rounded-full bg-red-600 inline-block" />
              </div>
              <div className="text-[10px] text-slate-400">{state.away.formation} {state.player_side === 'away' ? '· 我方' : ''}</div>
            </div>
          </div>

          {/* Match Clock & Playback Controls */}
          <div className="flex items-center gap-2">
            <div className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-black text-sm tabular-nums min-w-[60px] text-center">
              {state.finished ? '完场' : state.halftime ? '半场' : `${state.minute}'`}
            </div>
            {!state.finished ? (
              <>
                <button
                  onClick={() => setPlaying(!playing)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                    playing
                      ? 'bg-amber-500 hover:bg-amber-600 text-white'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  }`}
                >
                  {playing ? <><Pause className="w-3.5 h-3.5" /> 暂停</> : <><Play className="w-3.5 h-3.5 fill-current" /> {state.minute === 0 ? '开球' : '继续'}</>}
                </button>
                <div className="flex rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
                  {[1, 2, 4].map((sp) => (
                    <button
                      key={sp}
                      onClick={() => setSpeed(sp)}
                      className={`px-2.5 py-1.5 text-xs font-bold cursor-pointer ${
                        speed === sp ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {sp}x
                    </button>
                  ))}
                </div>
                <button
                  onClick={handleSkipToEnd}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1 cursor-pointer"
                  title="跳过至终场"
                >
                  <FastForward className="w-3.5 h-3.5" /> 终场
                </button>
              </>
            ) : (
              <button
                onClick={handleCommitAndReturn}
                disabled={committing}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <CheckCircle2 className="w-4 h-4" />
                {committing ? '正在结算数据...' : '确认赛果并返回俱乐部'}
              </button>
            )}
          </div>
        </div>

        {/* Momentum Bar */}
        <div className="mt-3 flex items-center gap-2 text-[10px] text-slate-400">
          <span className="font-semibold text-blue-800">主队势头</span>
          <div className="flex-1 h-1.5 rounded-full bg-red-200 overflow-hidden">
            <div className="h-full bg-blue-700 transition-all duration-300" style={{ width: `${momentumPct}%` }} />
          </div>
          <span className="font-semibold text-red-700">客队势头</span>
        </div>
      </div>

      {/* Main 12-Col Matchday Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left 8 cols: 2D Animated Pitch Canvas + Live Touchline Controls */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-xs relative overflow-hidden">
            <canvas
              ref={canvasRef}
              width={860}
              height={520}
              className="w-full h-auto rounded-xl block"
            />
            {/* Goal Celebration Banner Overlay */}
            {goalBanner && (
              <div className="absolute inset-x-6 top-6 bg-amber-400/95 text-slate-950 px-5 py-3 rounded-2xl shadow-lg border-2 border-white text-center font-extrabold text-sm animate-bounce">
                {goalBanner}
              </div>
            )}
            {/* Bottom Live Ticker */}
            <div className="mt-2.5 px-3 py-2 rounded-xl bg-slate-50 border border-slate-100 text-xs font-medium text-slate-700 flex items-center justify-between">
              <span className="truncate">{state.last_event_text}</span>
              <span className="text-[11px] text-slate-400 shrink-0 ml-3 tabular-nums">
                我方换人 {myTeam.subs_used}/{myTeam.max_subs}
              </span>
            </div>
          </div>

          {/* Touchline Coaching Panel */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3 mb-3">
              <button
                onClick={() => setCoachTab('tactics')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  coachTab === 'tactics' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" /> 临场战术与变阵
              </button>
              <button
                onClick={() => setCoachTab('subs')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  coachTab === 'subs' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" /> 临场换人 ({myTeam.subs_used}/{myTeam.max_subs})
              </button>
              <button
                onClick={() => setCoachTab('shouts')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  coachTab === 'shouts' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                <Megaphone className="w-3.5 h-3.5" /> 场边喊话激励
              </button>
            </div>

            {coachTab === 'tactics' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="font-semibold text-slate-600 mb-1.5">临场阵型</div>
                  <div className="flex flex-wrap gap-1.5">
                    {FORMATIONS.map((f) => (
                      <button
                        key={f}
                        onClick={() => handleLiveTactics({ formation: f })}
                        className={`px-2.5 py-1 rounded-lg border font-bold tabular-nums cursor-pointer ${
                          myTeam.formation === f ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="font-semibold text-slate-600 mb-1.5">进攻心态</div>
                  <div className="flex flex-wrap gap-1.5">
                    {MENTALITIES.map((m) => (
                      <button
                        key={m.v}
                        onClick={() => handleLiveTactics({ mentality: m.v })}
                        className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
                          myTeam.mentality === m.v ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="font-semibold text-slate-600 mb-1.5">逼抢强度</div>
                  <div className="flex gap-1.5">
                    {['低位回收', '中场压迫', '高位疯狂逼抢'].map((l, idx) => (
                      <button
                        key={idx}
                        onClick={() => handleLiveTactics({ pressing: idx })}
                        className={`flex-1 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                          myTeam.pressing === idx ? 'bg-emerald-50 text-emerald-800 border-emerald-400' : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="font-semibold text-slate-600 mb-1.5">传球节奏</div>
                  <div className="flex gap-1.5">
                    {['耐心倒脚', '均衡推进', '快速反击'].map((l, idx) => (
                      <button
                        key={idx}
                        onClick={() => handleLiveTactics({ tempo: idx })}
                        className={`flex-1 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                          myTeam.tempo === idx ? 'bg-emerald-50 text-emerald-800 border-emerald-400' : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {coachTab === 'subs' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="font-semibold text-slate-600 mb-2">1. 选择要换下的场上球员（关注体能与评分）</div>
                  <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
                    {myTeam.players.map((p: any) => (
                      <button
                        key={p.player_id}
                        onClick={() => setSelectedOut(p.player_id)}
                        className={`w-full px-2.5 py-1.5 rounded-lg border flex items-center justify-between cursor-pointer transition ${
                          selectedOut === p.player_id
                            ? 'bg-amber-50 border-amber-400 text-amber-950'
                            : 'bg-slate-50 border-slate-100 hover:border-slate-300'
                        }`}
                      >
                        <span className="font-medium truncate">
                          <span className="font-mono text-[10px] text-slate-400 mr-1.5">{p.slot_label}</span>
                          {p.name}
                        </span>
                        <span className="flex items-center gap-2 shrink-0 tabular-nums">
                          <span className={`font-bold ${p.stamina < 60 ? 'text-rose-600' : 'text-emerald-700'}`}>{Math.round(p.stamina)}%体</span>
                          <span className="px-1.5 py-0.2 rounded bg-white border border-slate-200 font-bold">{p.rating}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="font-semibold text-slate-600 mb-2">2. 点击替补球员立即换上</div>
                  <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
                    {myTeam.bench.map((b: any) => (
                      <button
                        key={b.player_id}
                        disabled={!selectedOut || myTeam.subs_used >= myTeam.max_subs}
                        onClick={() => handleSub(b.player_id)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 hover:border-emerald-400 disabled:opacity-45 flex items-center justify-between cursor-pointer transition"
                      >
                        <span className="font-medium truncate">
                          <span className="font-mono text-[10px] text-slate-400 mr-1.5">{b.pos}</span>
                          {b.name}
                        </span>
                        <span className="font-bold text-emerald-700 tabular-nums">能力 {b.ovr}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {coachTab === 'shouts' && (
              <div className="flex flex-wrap gap-2">
                {SHOUTS.map((s) => (
                  <button
                    key={s.k}
                    disabled={state.finished}
                    onClick={() => handleShout(s.k)}
                    className="px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 text-xs font-semibold text-slate-800 hover:text-indigo-800 transition cursor-pointer"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right 4 cols: Live Stats + Chinese Play-by-Play Commentary */}
        <div className="lg:col-span-4 space-y-4">
          {/* Live Stats Card */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-2.5 text-xs">
            <h3 className="font-bold text-slate-900">实时技术统计</h3>
            {[
              { label: '控球率', h: `${state.home.possession}%`, a: `${state.away.possession}%`, hp: state.home.possession },
              { label: '射门次数', h: state.home.shots, a: state.away.shots, hp: (state.home.shots / Math.max(1, state.home.shots + state.away.shots)) * 100 },
              { label: '射正球门', h: state.home.sot, a: state.away.sot, hp: (state.home.sot / Math.max(1, state.home.sot + state.away.sot)) * 100 },
              { label: '预期进球 xG', h: state.home.xg.toFixed(2), a: state.away.xg.toFixed(2), hp: (state.home.xg / Math.max(0.01, state.home.xg + state.away.xg)) * 100 },
              { label: '角球', h: state.home.corners, a: state.away.corners, hp: (state.home.corners / Math.max(1, state.home.corners + state.away.corners)) * 100 },
            ].map((row, idx) => (
              <div key={idx} className="space-y-1">
                <div className="flex items-center justify-between tabular-nums">
                  <span className="font-bold text-blue-900">{row.h}</span>
                  <span className="text-slate-400 text-[11px]">{row.label}</span>
                  <span className="font-bold text-red-700">{row.a}</span>
                </div>
                <div className="h-1.5 rounded-full bg-red-100 overflow-hidden">
                  <div className="h-full bg-blue-700 rounded-full transition-all duration-300" style={{ width: `${row.hp}%` }} />
                </div>
              </div>
            ))}
          </div>

          {/* Live Commentary Feed */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
            <h3 className="font-bold text-xs text-slate-900 mb-2.5">实况文字直播</h3>
            <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
              {[...state.events].reverse().map((ev: any, i: number) => (
                <div
                  key={i}
                  className={`p-2.5 rounded-xl text-xs border leading-relaxed ${
                    ev.type === 'goal'
                      ? 'bg-amber-50 border-amber-300 text-amber-950 font-bold'
                      : ev.type === 'red'
                      ? 'bg-rose-50 border-rose-200 text-rose-800 font-semibold'
                      : ev.type === 'sub' || ev.type === 'shout' || ev.type === 'tactic'
                      ? 'bg-indigo-50/70 border-indigo-200 text-indigo-900'
                      : 'bg-slate-50 border-slate-100 text-slate-700'
                  }`}
                >
                  <span className="font-mono font-bold text-slate-400 mr-2 tabular-nums">{ev.minute}'</span>
                  <span>{ev.text}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

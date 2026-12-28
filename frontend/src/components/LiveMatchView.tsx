import React, { useEffect, useRef, useState } from 'react';
import {
  Play, Pause, FastForward, Megaphone, RefreshCw, Sliders, CheckCircle2, Trophy, Eye
} from 'lucide-react';
import { api, compLabel, fitnessStatus, moraleStatus, ovrBadgeClass, posBadgeClass, shortPlayerName } from '../api';

interface Props {
  saveId: string;
  matchId: number;
  myLeague?: string;
  onFinishMatch: (commitRes?: any) => void;
  onInspectClub?: (clubId: number) => void;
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
  { k: 'encourage', label: '鼓励士气' },
  { k: 'focus', label: '要求专注' },
  { k: 'attack', label: '全军压上' },
  { k: 'tighten', label: '收缩防线' },
  { k: 'berate', label: '严厉训斥' },
];

export const LiveMatchView: React.FC<Props> = ({ saveId, matchId, myLeague, onFinishMatch, onInspectClub }) => {
  const [state, setState] = useState<any>(null);
  const [preview, setPreview] = useState<any>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(2);
  const [coachTab, setCoachTab] = useState<'tactics' | 'subs' | 'shouts' | 'opponent'>('opponent');
  const [selectedOut, setSelectedOut] = useState<number | null>(null);
  const [goalBanner, setGoalBanner] = useState<string>('');
  const [committing, setCommitting] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetRef = useRef<any>(null);
  const smoothPosRef = useRef<Record<string, { x: number; y: number }>>({});
  const smoothBallRef = useRef<{ x: number; y: number }>({ x: 50, y: 50 });
  const steppingRef = useRef(false);

  useEffect(() => {
    Promise.all([api.matchStart(saveId, matchId), api.getMatchPreview(saveId, matchId)]).then(([s, pv]) => {
      setState(s);
      targetRef.current = s;
      setPreview(pv);
      if (s.minute > 0) setCoachTab('tactics');
    });
  }, [saveId, matchId]);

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

          const stripes = 12;
          const sw = W / stripes;
          for (let i = 0; i < stripes; i++) {
            ctx.fillStyle = i % 2 === 0 ? '#238C4F' : '#289C58';
            ctx.fillRect(i * sw, 0, sw + 1, H);
          }

          ctx.strokeStyle = 'rgba(255,255,255,0.82)';
          ctx.lineWidth = 2;
          ctx.strokeRect(pad, pad, pw, ph);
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

          const boxW = pw * 0.15;
          const boxH = ph * 0.54;
          const boxY = pad + (ph - boxH) / 2;
          ctx.strokeRect(pad, boxY, boxW, boxH);
          ctx.strokeRect(pad + pw - boxW, boxY, boxW, boxH);
          const sW = pw * 0.055;
          const sH = ph * 0.28;
          const sY = pad + (ph - sH) / 2;
          ctx.strokeRect(pad, sY, sW, sH);
          ctx.strokeRect(pad + pw - sW, sY, sW, sH);

          ctx.fillStyle = 'rgba(255,255,255,0.28)';
          const gH = ph * 0.16;
          const gY = pad + (ph - gH) / 2;
          ctx.fillRect(pad - 9, gY, 9, gH);
          ctx.fillRect(pad + pw, gY, 9, gH);
          ctx.strokeRect(pad - 9, gY, 9, gH);
          ctx.strokeRect(pad + pw, gY, 9, gH);

          const drawTeam = (players: any[], fill: string, stroke: string, textCol: string) => {
            for (const p of players) {
              const key = `${p.player_id}`;
              const prev = smoothPosRef.current[key] || { x: p.x, y: p.y };
              const nx = prev.x + (p.x - prev.x) * 0.14;
              const ny = prev.y + (p.y - prev.y) * 0.14;
              smoothPosRef.current[key] = { x: nx, y: ny };

              const px = toX(nx);
              const py = toY(ny);

              ctx.beginPath();
              ctx.ellipse(px, py + 9, 10, 4, 0, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(0,0,0,0.22)';
              ctx.fill();

              ctx.beginPath();
              ctx.arc(px, py, 11, 0, Math.PI * 2);
              ctx.fillStyle = fill;
              ctx.fill();
              ctx.lineWidth = st.ball?.carrier_id === p.player_id ? 3 : 2;
              ctx.strokeStyle = st.ball?.carrier_id === p.player_id ? '#FACC15' : stroke;
              ctx.stroke();

              ctx.fillStyle = textCol;
              ctx.font = 'bold 10px sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(String(p.shirt_num), px, py + 0.5);

              const rawLast = shortPlayerName(p.name);
              const shortName = rawLast.length > 5 ? rawLast.slice(0, 5) : rawLast;
              ctx.font = '600 9px sans-serif';
              const tw = ctx.measureText(shortName).width + 6;
              const isAwayTeam = fill === '#DC2626';
              const labelY = isAwayTeam ? py - 24 : py + 12;
              ctx.fillStyle = 'rgba(15,23,42,0.8)';
              ctx.fillRect(px - tw / 2, labelY, tw, 12);
              ctx.fillStyle = '#FFFFFF';
              ctx.fillText(shortName, px, labelY + 6.5);

              // Mini stamina bar under/over name pill
              const stamPct = Math.max(0.08, Math.min(1, (p.stamina ?? 90) / 100));
              const barW = 24;
              const barY = isAwayTeam ? labelY - 3.5 : labelY + 13;
              ctx.fillStyle = 'rgba(15,23,42,0.55)';
              ctx.fillRect(px - barW / 2, barY, barW, 2.5);
              ctx.fillStyle = stamPct >= 0.72 ? '#22C55E' : stamPct >= 0.55 ? '#F59E0B' : '#EF4444';
              ctx.fillRect(px - barW / 2, barY, barW * stamPct, 2.5);
            }
          };

          drawTeam(st.home.players || [], '#1E3A8A', '#FFFFFF', '#FFFFFF');
          drawTeam(st.away.players || [], '#DC2626', '#FFFFFF', '#FFFFFF');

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
      const res = await api.matchCommit(saveId, matchId);
      onFinishMatch(res);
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
    <div className="space-y-3.5">
      {/* Broadcast Scoreboard Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-bold border border-emerald-200 flex items-center gap-1 shrink-0">
              <Trophy className="w-3 h-3" /> {compLabel(state.competition, myLeague)}
            </span>
            <span className="tabular-nums truncate">{state.match_date}</span>
          </div>
          <div className="px-2.5 py-0.5 rounded bg-slate-100 text-slate-900 font-black text-xs tabular-nums shrink-0">
            {state.finished ? '完场' : state.halftime ? '半场' : `${state.minute}'`}
          </div>
        </div>

        {/* Score Row */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
          <div className="text-right min-w-0">
            <div className="text-xs sm:text-base font-extrabold text-blue-900 flex items-center justify-end gap-1.5 truncate">
              <span className="w-2 h-2 rounded-full bg-blue-800 shrink-0" />
              <span className="truncate">{state.home.club_name}</span>
            </div>
            <div className="text-[10px] text-slate-400">{state.home.formation}{state.player_side === 'home' ? ' · 我方' : ''}</div>
          </div>

          <div className="px-3.5 sm:px-4 py-1.5 rounded-lg bg-slate-900 text-white text-lg sm:text-xl font-black tabular-nums tracking-wider flex items-center gap-2.5">
            <span>{state.home.goals}</span>
            <span className="text-slate-500 text-sm">-</span>
            <span>{state.away.goals}</span>
          </div>

          <div className="text-left min-w-0">
            <div className="text-xs sm:text-base font-extrabold text-red-700 flex items-center gap-1.5 truncate">
              <span className="truncate">{state.away.club_name}</span>
              <span className="w-2 h-2 rounded-full bg-red-600 shrink-0" />
            </div>
            <div className="text-[10px] text-slate-400">{state.away.formation}{state.player_side === 'away' ? ' · 我方' : ''}</div>
          </div>
        </div>

        {/* Playback Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-2 text-[10px] text-slate-400 flex-1 min-w-[140px]">
            <span className="font-semibold text-blue-800 shrink-0">主队势头</span>
            <div className="flex-1 h-1.5 rounded-full bg-red-200 overflow-hidden">
              <div className="h-full bg-blue-700 transition-all duration-300" style={{ width: `${momentumPct}%` }} />
            </div>
            <span className="font-semibold text-red-700 shrink-0">客队势头</span>
          </div>

          <div className="flex items-center gap-1.5">
            {!state.finished ? (
              <>
                <button
                  onClick={() => setPlaying(!playing)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition ${
                    playing
                      ? 'bg-amber-500 hover:bg-amber-600 text-white'
                      : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                  }`}
                >
                  {playing ? <><Pause className="w-3.5 h-3.5" /> 暂停</> : <><Play className="w-3.5 h-3.5 fill-current" /> {state.minute === 0 ? '开球' : '继续'}</>}
                </button>
                <div className="flex rounded-lg border border-slate-200 overflow-hidden bg-slate-50">
                  {[1, 2, 4].map((sp) => (
                    <button
                      key={sp}
                      onClick={() => setSpeed(sp)}
                      className={`px-2 py-1.5 text-xs font-bold cursor-pointer ${
                        speed === sp ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {sp}x
                    </button>
                  ))}
                </div>
                <button
                  onClick={handleSkipToEnd}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1 cursor-pointer"
                >
                  <FastForward className="w-3.5 h-3.5" /> 终场
                </button>
              </>
            ) : (
              <button
                onClick={handleCommitAndReturn}
                disabled={committing}
                className="px-4 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                {committing ? '结算中...' : '确认赛果并返回'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Matchday Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 space-y-3.5">
          <div className="bg-white rounded-xl border border-slate-200 p-2.5 sm:p-3 relative overflow-hidden">
            <canvas
              ref={canvasRef}
              width={860}
              height={520}
              className="w-full h-auto rounded-lg block"
            />
            {goalBanner && (
              <div className="absolute inset-x-4 top-4 bg-amber-400 text-slate-950 px-4 py-2.5 rounded-xl shadow-md border-2 border-white text-center font-extrabold text-xs sm:text-sm">
                {goalBanner}
              </div>
            )}
            <div className="mt-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-100 text-xs font-medium text-slate-700 flex items-center justify-between gap-2">
              <span className="truncate">{state.last_event_text}</span>
              <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                换人 {myTeam.subs_used}/{myTeam.max_subs}
              </span>
            </div>
          </div>

          {/* Touchline Coaching Panel */}
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4">
            <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 pb-3 mb-3">
              <button
                onClick={() => setCoachTab('opponent')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  coachTab === 'opponent' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                <Eye className="w-3.5 h-3.5" /> 对手首发与战术
              </button>
              <button
                onClick={() => setCoachTab('tactics')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  coachTab === 'tactics' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" /> 临场战术
              </button>
              <button
                onClick={() => setCoachTab('subs')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  coachTab === 'subs' ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" /> 换人 ({myTeam.subs_used}/{myTeam.max_subs})
              </button>
              <button
                onClick={() => setCoachTab('shouts')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  coachTab === 'shouts' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                <Megaphone className="w-3.5 h-3.5" /> 场边喊话
              </button>
            </div>

            {coachTab === 'opponent' && (
              <div className="space-y-3 text-xs">
                {(() => {
                  const oppTeam = state.player_side === 'home' ? state.away : state.home;
                  const oppInfo = preview?.opponent;
                  const mentLbl = MENTALITIES.find((m) => m.v === oppTeam.mentality)?.label || '平衡';
                  const pressLbl = ['低位回收', '中场压迫', '高位逼抢'][oppTeam.pressing] || '中场压迫';
                  const tempoLbl = ['耐心倒脚', '均衡推进', '快速反击'][oppTeam.tempo] || '均衡推进';
                  return (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                        <div className="space-y-0.5">
                          <div className="font-bold text-slate-900 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onInspectClub && onInspectClub(oppTeam.club_id)}
                              className="hover:text-green-700 hover:underline cursor-pointer"
                            >
                              {oppTeam.club_name}
                            </button>
                            <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold">
                              阵型 {oppTeam.formation}
                            </span>
                            {oppInfo?.style_label && (
                              <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700 text-[10px] font-semibold">
                                {oppInfo.style_label}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            心态：{mentLbl} · 逼抢：{pressLbl} · 节奏：{tempoLbl}
                            {oppInfo?.rank ? ` · 联赛第 ${oppInfo.rank} 名` : ''}
                          </div>
                        </div>
                        {onInspectClub && (
                          <button
                            type="button"
                            onClick={() => onInspectClub(oppTeam.club_id)}
                            className="text-[11px] font-semibold text-green-700 hover:text-green-800 cursor-pointer"
                          >
                            俱乐部概况 →
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                        {oppTeam.players.map((p: any) => (
                          <div
                            key={p.player_id}
                            className="px-2 py-1.5 rounded-lg bg-slate-50 border border-slate-100 flex items-center justify-between gap-1.5 tabular-nums"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className={`px-1 py-0.2 rounded border text-[9px] font-bold shrink-0 ${posBadgeClass(p.pos)}`}>
                                {p.slot_label || p.pos}
                              </span>
                              <span className="font-semibold text-slate-800 truncate">{shortPlayerName(p.name)}</span>
                            </div>
                            <span className={`px-1 py-0.2 rounded border text-[10px] font-bold shrink-0 ${ovrBadgeClass(p.ovr)}`}>
                              {p.ovr}
                            </span>
                          </div>
                        ))}
                      </div>

                      {preview?.tactical_advice?.length > 0 && (
                        <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-2.5 text-[11px] text-slate-700 space-y-1">
                          <div className="font-bold text-emerald-900">赛前克制建议（开球前可切到「临场战术」针对性布阵）</div>
                          {preview.tactical_advice.map((tip: string, i: number) => (
                            <div key={i}>· {tip}</div>
                          ))}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            )}

            {coachTab === 'tactics' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
                <div>
                  <div className="font-semibold text-slate-600 mb-1.5">临场阵型</div>
                  <div className="flex flex-wrap gap-1.5">
                    {FORMATIONS.map((f) => (
                      <button
                        key={f}
                        onClick={() => handleLiveTactics({ formation: f })}
                        className={`px-2.5 py-1 rounded-lg border font-bold tabular-nums cursor-pointer ${
                          myTeam.formation === f ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-slate-50 text-slate-700 border-slate-200'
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
                    {['低位回收', '中场压迫', '高位逼抢'].map((l, idx) => (
                      <button
                        key={idx}
                        onClick={() => handleLiveTactics({ pressing: idx })}
                        className={`flex-1 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                          myTeam.pressing === idx ? 'bg-emerald-50 text-emerald-800 border-emerald-500' : 'bg-white text-slate-600 border-slate-200'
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
                          myTeam.tempo === idx ? 'bg-emerald-50 text-emerald-800 border-emerald-500' : 'bg-white text-slate-600 border-slate-200'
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
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
                <div>
                  <div className="font-semibold text-slate-600 mb-1.5">1. 选择换下场上球员</div>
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
                        <span className="flex items-center gap-1.5 shrink-0 tabular-nums">
                          <span className={`font-bold ${fitnessStatus(p.stamina).textCls}`}>{Math.round(p.stamina)}%</span>
                          <span className={`text-[10px] px-1 py-0.2 rounded border ${moraleStatus(p.morale ?? 75).badgeCls}`}>
                            {moraleStatus(p.morale ?? 75).label}
                          </span>
                          <span className="px-1.5 py-0.2 rounded bg-white border border-slate-200 font-bold">{p.rating}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="font-semibold text-slate-600 mb-1.5">2. 点击替补换上</div>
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
                        <span className="flex items-center gap-1.5 shrink-0 tabular-nums">
                          <span className={`text-[10px] font-semibold ${fitnessStatus(b.fitness ?? 95).textCls}`}>
                            体力 {Math.round(b.fitness ?? 95)}%
                          </span>
                          <span className="font-bold text-emerald-700">能力 {b.ovr}</span>
                        </span>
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
                    className="px-3.5 py-2 rounded-lg bg-slate-50 hover:bg-slate-900 border border-slate-200 hover:border-slate-900 text-xs font-semibold text-slate-800 hover:text-white transition cursor-pointer"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right 4 cols: Live Stats + Commentary */}
        <div className="lg:col-span-4 space-y-3.5">
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5 text-xs">
            <h3 className="font-bold text-slate-900">技术统计</h3>
            {[
              { label: '控球率', h: `${state.home.possession}%`, a: `${state.away.possession}%`, hp: state.home.possession },
              { label: '射门', h: state.home.shots, a: state.away.shots, hp: (state.home.shots / Math.max(1, state.home.shots + state.away.shots)) * 100 },
              { label: '射正', h: state.home.sot, a: state.away.sot, hp: (state.home.sot / Math.max(1, state.home.sot + state.away.sot)) * 100 },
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

          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <h3 className="font-bold text-xs text-slate-900 mb-2.5">文字直播</h3>
            <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
              {[...state.events].reverse().map((ev: any, i: number) => (
                <div
                  key={i}
                  className={`p-2.5 rounded-lg text-xs border leading-relaxed ${
                    ev.type === 'goal'
                      ? 'bg-amber-50 border-amber-300 text-amber-950 font-bold'
                      : ev.type === 'red'
                      ? 'bg-rose-50 border-rose-200 text-rose-800 font-semibold'
                      : ev.type === 'sub' || ev.type === 'shout' || ev.type === 'tactic'
                      ? 'bg-slate-100 border-slate-200 text-slate-900'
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

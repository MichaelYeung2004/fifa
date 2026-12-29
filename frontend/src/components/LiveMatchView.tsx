import React, { useEffect, useRef, useState } from 'react';
import {
  Play, Pause, FastForward, Megaphone, RefreshCw, Sliders, CheckCircle2, Trophy, Eye
} from 'lucide-react';
import { api, compLabel, fitnessStatus, moraleStatus, ovrBadgeClass, posBadgeClass, shortPlayerName } from '../api';
import {
  buildMinuteChoreography,
  createBroadcastSimState,
  renderBroadcastCanvas,
  stepBroadcastSimulation,
} from './matchBroadcastEngine';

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

const SPEED_OPTIONS = [1, 2, 4, 8, 16];

function formatMatchClock(totalMatchSec: number): string {
  const clamped = Math.max(0, Math.min(5400, Math.floor(totalMatchSec)));
  const mm = Math.floor(clamped / 60);
  const ss = clamped % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export const LiveMatchView: React.FC<Props> = ({ saveId, matchId, myLeague, onFinishMatch, onInspectClub }) => {
  const [state, setState] = useState<any>(null);
  const [preview, setPreview] = useState<any>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(4);
  const [clockText, setClockText] = useState<string>('00:00');
  const [coachTab, setCoachTab] = useState<'tactics' | 'subs' | 'shouts' | 'opponent'>('opponent');
  const [selectedOut, setSelectedOut] = useState<number | null>(null);
  const [goalBanner, setGoalBanner] = useState<string>('');
  const [committing, setCommitting] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetRef = useRef<any>(null);
  const simRef = useRef(createBroadcastSimState());
  const playingRef = useRef(false);
  const speedRef = useRef(4);
  const matchSecRef = useRef(0);
  const steppingRef = useRef(false);

  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    simRef.current = createBroadcastSimState();
    Promise.all([api.matchStart(saveId, matchId), api.getMatchPreview(saveId, matchId)]).then(([s, pv]) => {
      setState(s);
      targetRef.current = s;
      setPreview(pv);
      matchSecRef.current = (s.minute || 0) * 60;
      setClockText(formatMatchClock(matchSecRef.current));
      buildMinuteChoreography(s, simRef.current);
      if (s.minute > 0) setCoachTab('tactics');
    });
  }, [saveId, matchId]);

  const stepOneMinute = async () => {
    if (steppingRef.current) return;
    steppingRef.current = true;
    try {
      const next = await api.matchStep(saveId, matchId, 1, false);
      targetRef.current = next;
      setState(next);
      buildMinuteChoreography(next, simRef.current);
      if (next.last_event_type === 'goal') {
        setGoalBanner(next.last_event_text);
        setTimeout(() => setGoalBanner(''), 3000);
      }
      if (next.halftime) {
        matchSecRef.current = 45 * 60;
        setClockText('45:00');
        setPlaying(false);
      } else if (next.finished) {
        matchSecRef.current = 90 * 60;
        setClockText('90:00');
        setPlaying(false);
      }
    } finally {
      steppingRef.current = false;
    }
  };

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let lastClockSync = 0;

    const frame = (now: number) => {
      const dtReal = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const st = targetRef.current;
      if (st) {
        // 1x speed = 1/4 real time => 4 match-seconds per real second (15 real sec / match min)
        // 16x speed => 64 match-seconds per real second (~0.94 real sec / match min)
        const isLive = playingRef.current && !st.halftime && !st.finished;
        const matchDtSec = isLive ? dtReal * 4 * speedRef.current : 0;

        if (isLive) {
          const maxAhead = Math.min(5400, (st.minute + 1) * 60 + 8);
          matchSecRef.current = Math.min(maxAhead, matchSecRef.current + matchDtSec);
          const desiredMin = Math.min(90, Math.floor(matchSecRef.current / 60));
          if (desiredMin > (st.minute || 0) && !steppingRef.current) {
            void stepOneMinute();
          }
          if (now - lastClockSync > 140) {
            lastClockSync = now;
            setClockText(formatMatchClock(matchSecRef.current));
          }
        }

        stepBroadcastSimulation(st, simRef.current, dtReal, matchDtSec, isLive);

        const canvas = canvasRef.current;
        if (canvas) {
          renderBroadcastCanvas(canvas, st, simRef.current);
        }
      }
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [saveId, matchId]);

  const handleTogglePlay = async () => {
    if (!state || state.finished) return;
    if (playing) {
      setPlaying(false);
      return;
    }
    if (state.halftime) {
      // Resume second half immediately (45 -> 46)
      await stepOneMinute();
      matchSecRef.current = 46 * 60;
      setClockText('46:00');
      setPlaying(true);
      return;
    }
    if (state.minute === 0) {
      setCoachTab('tactics');
      buildMinuteChoreography(state, simRef.current);
    }
    setPlaying(true);
  };

  const handleSkipToEnd = async () => {
    setPlaying(false);
    const fin = await api.matchStep(saveId, matchId, 1, true);
    setState(fin);
    targetRef.current = fin;
    matchSecRef.current = 90 * 60;
    setClockText('90:00');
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
          <div className="px-2.5 py-0.5 rounded-md bg-slate-900 text-white font-black text-xs tabular-nums shrink-0 flex items-center gap-1.5">
            {playing && !state.finished && !state.halftime && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            )}
            <span>
              {state.finished ? '90:00 完场' : state.halftime ? '45:00 半场' : clockText}
            </span>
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

          <div className="flex flex-wrap items-center gap-1.5">
            {!state.finished ? (
              <>
                <button
                  onClick={handleTogglePlay}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition ${
                    playing
                      ? 'bg-amber-500 hover:bg-amber-600 text-white'
                      : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                  }`}
                >
                  {playing ? <><Pause className="w-3.5 h-3.5" /> 暂停</> : <><Play className="w-3.5 h-3.5 fill-current" /> {state.minute === 0 ? '开球' : state.halftime ? '下半场' : '继续'}</>}
                </button>
                <div
                  title="1x = 真实比赛时间的 1/4（15秒/分钟），最高 16x"
                  className="flex rounded-lg border border-slate-200 overflow-hidden bg-slate-50"
                >
                  {SPEED_OPTIONS.map((sp) => (
                    <button
                      key={sp}
                      onClick={() => setSpeed(sp)}
                      className={`px-2 py-1.5 text-xs font-bold cursor-pointer tabular-nums transition ${
                        speed === sp ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {sp}x
                    </button>
                  ))}
                </div>
                <span className="hidden sm:inline text-[10px] text-slate-400 tabular-nums">
                  {speed === 1 ? '1/4实速' : `${speed}倍速`}
                </span>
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
              style={{ aspectRatio: '1080 / 680' }}
              className="w-full h-auto rounded-xl block border border-[#0E3A22] shadow-sm"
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

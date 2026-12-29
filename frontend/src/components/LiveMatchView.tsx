import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  FastForward,
  Megaphone,
  RefreshCw,
  Sliders,
  CheckCircle2,
  Trophy,
  Eye,
  Radio,
  Sparkles,
} from 'lucide-react';
import { api, compLabel, fitnessStatus, fmtMatchDateTime, moraleStatus, ovrBadgeClass, posBadgeClass, shortPlayerName } from '../api';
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

const SPEED_OPTIONS = [1, 2, 4, 8, 16, 32, 64];

function formatMatchClock(totalMatchSec: number): string {
  const clamped = Math.max(0, Math.min(7200, Math.floor(totalMatchSec)));
  const mm = Math.floor(clamped / 60);
  const ss = clamped % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

const ClubCrest: React.FC<{ logo?: string; name: string; accent: 'home' | 'away' }> = ({ logo, name, accent }) => {
  const [failed, setFailed] = useState(false);
  const borderCls = accent === 'home' ? 'border-b-blue-600' : 'border-b-red-600';
  const fallbackBg = accent === 'home' ? 'bg-blue-50 text-blue-800' : 'bg-red-50 text-red-700';

  return (
    <div
      className={`w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-white border border-slate-200/90 border-b-2 ${borderCls} shadow-2xs flex items-center justify-center p-1.5 shrink-0 overflow-hidden`}
    >
      {logo && !failed ? (
        <img
          src={logo}
          alt={name}
          onError={() => setFailed(true)}
          className="w-full h-full object-contain"
        />
      ) : (
        <div className={`w-full h-full rounded-lg flex items-center justify-center text-sm font-black ${fallbackBg}`}>
          {(name || '?').slice(0, 1)}
        </div>
      )}
    </div>
  );
};

export const LiveMatchView: React.FC<Props> = ({ saveId, matchId, myLeague, onFinishMatch, onInspectClub }) => {
  const [state, setState] = useState<any>(null);
  const [preview, setPreview] = useState<any>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(4);
  const [coachTab, setCoachTab] = useState<'tactics' | 'subs' | 'shouts' | 'opponent'>('opponent');
  const [selectedOut, setSelectedOut] = useState<number | null>(null);
  const [goalBanner, setGoalBanner] = useState<{
    minute: number | string;
    scorer: string;
    assister: string;
    club: string;
    scoreLine: string;
  } | null>(null);
  const [committing, setCommitting] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const clockSpanRef = useRef<HTMLSpanElement | null>(null);
  const targetRef = useRef<any>(null);
  const simRef = useRef(createBroadcastSimState());
  const playingRef = useRef(false);
  const speedRef = useRef(4);
  const matchSecRef = useRef(0);
  const steppingRef = useRef(false);
  const shownGoalCountRef = useRef(0);
  const goalBannerTimerRef = useRef<number | null>(null);

  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  const formatLiveBroadcastClock = (sec: number, st?: any): string => {
    const s = st || targetRef.current;
    const subSec = Math.max(0, Math.min(59, Math.floor(sec) % 60));
    const secStr = String(subSec).padStart(2, '0');
    if (s && s.stoppage_added > 0) {
      return `${s.minute}+${s.stoppage_elapsed}:${secStr}`;
    }
    if (s) {
      if (s.halftime) return '45:00';
      if (s.finished) return `${s.minute}:00`;
      const baseMin = Math.max(0, Math.min(s.extra_time ? 120 : 90, s.minute || 0));
      return `${String(baseMin).padStart(2, '0')}:${secStr}`;
    }
    return formatMatchClock(sec);
  };

  const syncClockDom = (sec: number, st?: any) => {
    if (clockSpanRef.current) {
      clockSpanRef.current.textContent = formatLiveBroadcastClock(sec, st);
    }
  };

  useEffect(() => {
    simRef.current = createBroadcastSimState();
    setGoalBanner(null);
    Promise.all([api.matchStart(saveId, matchId), api.getMatchPreview(saveId, matchId)]).then(([s, pv]) => {
      setState(s);
      targetRef.current = s;
      setPreview(pv);
      shownGoalCountRef.current = Array.isArray(s.goal_scorers) ? s.goal_scorers.length : 0;
      matchSecRef.current = (s.total_ticks ?? s.minute ?? 0) * 60;
      syncClockDom(matchSecRef.current, s);
      buildMinuteChoreography(s, simRef.current);
      if (s.minute > 0) setCoachTab('tactics');
    });
    return () => {
      if (goalBannerTimerRef.current) window.clearTimeout(goalBannerTimerRef.current);
    };
  }, [saveId, matchId]);

  const stepMinutes = async (count = 1) => {
    if (steppingRef.current) return;
    steppingRef.current = true;
    try {
      const next = await api.matchStep(saveId, matchId, Math.max(1, count), false);
      targetRef.current = next;
      setState(next);
      // Fire goal announcement STRICTLY ONCE per new goal (never repeats on subsequent minutes!)
      const scorersList = Array.isArray(next.goal_scorers) ? next.goal_scorers : [];
      if (scorersList.length > shownGoalCountRef.current) {
        shownGoalCountRef.current = scorersList.length;
        const latestGoal = scorersList[scorersList.length - 1];
        const clubName = latestGoal.side === 'home' ? next.home?.club_name : next.away?.club_name;
        setGoalBanner({
          minute: latestGoal.minute_label ? String(latestGoal.minute_label).replace("'", '') : latestGoal.minute,
          scorer: latestGoal.player_name || '',
          assister: latestGoal.assister_name || '',
          club: clubName || '',
          scoreLine: `${next.home?.goals ?? 0} - ${next.away?.goals ?? 0}`,
        });
        if (goalBannerTimerRef.current) window.clearTimeout(goalBannerTimerRef.current);
        const dur = speedRef.current >= 32 ? 1500 : 2800;
        goalBannerTimerRef.current = window.setTimeout(() => setGoalBanner(null), dur);
      }
      if (next.halftime) {
        matchSecRef.current = (next.total_ticks ?? 45) * 60;
        syncClockDom(matchSecRef.current, next);
        setPlaying(false);
      } else if (next.finished) {
        matchSecRef.current = (next.total_ticks ?? next.minute) * 60;
        syncClockDom(matchSecRef.current, next);
        setPlaying(false);
      } else {
        syncClockDom(matchSecRef.current, next);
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
      const dtReal = Math.min(0.034, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const st = targetRef.current;
      if (st) {
        // 1x = 1/4 real time => 4 match-seconds per real second (15 real sec / match min)
        // 64x => 256 match-seconds per real second (~0.234 real sec / match min, ~21s full match)
        const isLive = playingRef.current && !st.halftime && !st.finished;
        const matchDtSec = isLive ? dtReal * 4 * speedRef.current : 0;

        if (isLive) {
          const curTick = st.total_ticks ?? st.minute ?? 0;
          const inStoppageOrBoundary = st.stoppage_added > 0 || st.minute === 44 || st.minute === 45 || st.minute === 89 || st.minute === 90 || st.minute === 104 || st.minute === 105 || st.minute === 119 || st.minute === 120;
          const leadTicks = speedRef.current >= 32 && !inStoppageOrBoundary ? 2 : 1;
          const maxAhead = (curTick + leadTicks) * 60 + 8;
          matchSecRef.current = Math.min(maxAhead, matchSecRef.current + matchDtSec);
          const desiredTick = Math.floor(matchSecRef.current / 60);
          if (desiredTick > curTick && !steppingRef.current) {
            const delta = inStoppageOrBoundary ? 1 : Math.min(2, desiredTick - curTick);
            void stepMinutes(delta);
          }
          // Direct DOM text update (zero React re-renders during 60fps canvas animation!)
          if (now - lastClockSync > 60) {
            lastClockSync = now;
            syncClockDom(matchSecRef.current, st);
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
      await stepMinutes(1);
      const nextTick = (targetRef.current?.total_ticks ?? 46);
      matchSecRef.current = nextTick * 60;
      syncClockDom(matchSecRef.current, targetRef.current);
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
    setGoalBanner(null);
    const fin = await api.matchStep(saveId, matchId, 1, true);
    shownGoalCountRef.current = Array.isArray(fin.goal_scorers) ? fin.goal_scorers.length : 0;
    setState(fin);
    targetRef.current = fin;
    matchSecRef.current = (fin.total_ticks ?? fin.minute) * 60;
    syncClockDom(matchSecRef.current, fin);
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

  if (!state) {
    return (
      <div className="py-24 text-center space-y-2">
        <div className="w-8 h-8 mx-auto rounded-full border-2 border-emerald-600 border-t-transparent animate-spin" />
        <div className="text-sm font-medium text-slate-500">双方球员正在通道列队，准备入场开球...</div>
      </div>
    );
  }

  const myTeam = state.player_side === 'home' ? state.home : state.away;
  const momentumPct = Math.max(8, Math.min(92, 50 + state.momentum * 0.42));
  const homeScorers = (state.goal_scorers || []).filter((g: any) => g.side === 'home');
  const awayScorers = (state.goal_scorers || []).filter((g: any) => g.side === 'away');
  const hasGoals = homeScorers.length > 0 || awayScorers.length > 0;
  const isPossHome = (state.ball?.poss || 'home') === 'home';

  const statusTag = state.finished
    ? state.penalties
      ? '点球完场'
      : state.extra_time
      ? '加时完场'
      : '完场'
    : state.halftime
    ? '中场休息'
    : state.minute === 0 && !playing
    ? '赛前布阵'
    : state.extra_time && playing
    ? '加时赛进行中'
    : state.extra_time
    ? '加时赛已暂停'
    : playing
    ? '比赛进行中'
    : '已暂停';
  const matchSeason = Number(preview?.match?.season || String(state.match_date || '2025').slice(0, 4));
  const isSecondLeg = state.leg === 2 || preview?.match?.leg === 2;

  return (
    <div className="space-y-4">
      {/* Sleek TV Broadcast Scorebug Header */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
        {/* Top Meta Strip */}
        <div className="px-3.5 sm:px-4 py-2 bg-slate-50/80 border-b border-slate-100 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <span className="px-2 sm:px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-bold border border-emerald-200/80 flex items-center gap-1 shrink-0 text-[11px] sm:text-xs">
              <Trophy className="w-3 h-3" /> {compLabel(state.competition, myLeague, matchSeason)}
            </span>
            {(state.round_label || preview?.match?.round_label) && (
              <span className="hidden md:inline text-slate-500 font-medium truncate">
                {state.round_label || preview?.match?.round_label}
              </span>
            )}
            <span className="text-slate-500 font-medium tabular-nums truncate text-[11px] sm:text-xs">
              {fmtMatchDateTime(state.match_date, state.kickoff_time || preview?.match?.kickoff_time, false)}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                playing && !state.finished && !state.halftime
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {playing && !state.finished && !state.halftime && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              )}
              {statusTag}
            </span>
            <div className="px-3 py-0.5 rounded-full bg-slate-900 text-white font-black text-xs tabular-nums tracking-wide flex items-center gap-1.5">
              {playing && !state.finished && !state.halftime && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              )}
              <span ref={clockSpanRef}>{formatLiveBroadcastClock(matchSecRef.current, state)}</span>
              {state.stoppage_added > 0 && !state.finished && !state.halftime && (
                <span className="px-1.5 py-0.2 rounded bg-emerald-500/90 text-[10px] font-black text-slate-950 leading-tight">
                  +{state.stoppage_added}'
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Hero Scoreboard Row */}
        <div className="px-3.5 sm:px-6 py-3.5 sm:py-4">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2.5 sm:gap-5">
            {/* Home Team */}
            <div className="flex items-center justify-end gap-2.5 sm:gap-3.5 min-w-0">
              <div className="text-right min-w-0">
                <div className="flex items-center justify-end gap-1.5">
                  {state.player_side === 'home' && (
                    <span className="hidden sm:inline-block px-1.5 py-0.2 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold shrink-0">
                      我方
                    </span>
                  )}
                  <span className="text-sm sm:text-lg font-black text-slate-900 truncate tracking-tight">
                    {state.home.club_name}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 font-medium flex items-center justify-end gap-1.5 mt-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
                  <span>
                    {state.minute === 0 && state.player_side !== 'home'
                      ? `${state.opp_scouted_formation || preview?.opponent?.formation || state.home.formation} (预计)`
                      : state.home.formation}
                  </span>
                  <span className="hidden sm:inline">· 主场</span>
                </div>
              </div>
              <ClubCrest logo={state.home.club_logo} name={state.home.club_name} accent="home" />
            </div>

            {/* Center Score Pill */}
            <div className="flex flex-col items-center">
              <div className="px-4 sm:px-6 py-2 rounded-2xl bg-slate-950 text-white shadow-sm border border-slate-800 flex items-center gap-3 sm:gap-4 tabular-nums">
                <span className="text-2xl sm:text-3xl font-black leading-none tracking-tight">{state.home.goals}</span>
                <span className="text-slate-600 font-bold text-lg leading-none">:</span>
                <span className="text-2xl sm:text-3xl font-black leading-none tracking-tight">{state.away.goals}</span>
              </div>
              <div className="mt-1 flex flex-wrap items-center justify-center gap-1">
                {isSecondLeg && state.aggregate && (
                  <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold tabular-nums">
                    总比分 {state.aggregate.home} - {state.aggregate.away}
                  </span>
                )}
                {state.extra_time && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                    加时赛
                  </span>
                )}
                {state.penalties && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold tabular-nums">
                    点球 {state.penalties.home} - {state.penalties.away}
                  </span>
                )}
              </div>
            </div>

            {/* Away Team */}
            <div className="flex items-center justify-start gap-2.5 sm:gap-3.5 min-w-0">
              <ClubCrest logo={state.away.club_logo} name={state.away.club_name} accent="away" />
              <div className="text-left min-w-0">
                <div className="flex items-center justify-start gap-1.5">
                  <span className="text-sm sm:text-lg font-black text-slate-900 truncate tracking-tight">
                    {state.away.club_name}
                  </span>
                  {state.player_side === 'away' && (
                    <span className="hidden sm:inline-block px-1.5 py-0.2 rounded bg-red-50 text-red-700 border border-red-200 text-[10px] font-bold shrink-0">
                      我方
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-400 font-medium flex items-center justify-start gap-1.5 mt-0.5">
                  <span>
                    {state.minute === 0 && state.player_side !== 'away'
                      ? `${state.opp_scouted_formation || preview?.opponent?.formation || state.away.formation} (预计)`
                      : state.away.formation}
                  </span>
                  <span className="hidden sm:inline">· 客场</span>
                  <span className="w-1.5 h-1.5 rounded-full bg-red-600" />
                </div>
              </div>
            </div>
          </div>

          {/* Goal-Scorer Timeline */}
          {hasGoals && (
            <div className="mt-3 pt-2.5 border-t border-slate-100 grid grid-cols-2 gap-4 text-[11px]">
              <div className="flex flex-wrap justify-end gap-x-3 gap-y-1 text-slate-600">
                {homeScorers.map((g: any, idx: number) => (
                  <span key={idx} className="inline-flex items-center gap-1 font-medium">
                    <span className="font-semibold text-slate-800">{shortPlayerName(g.player_name)}</span>
                    <span className="text-emerald-700 font-mono font-bold tabular-nums">{g.minute_label || `${g.minute}'`}</span>
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap justify-start gap-x-3 gap-y-1 text-slate-600">
                {awayScorers.map((g: any, idx: number) => (
                  <span key={idx} className="inline-flex items-center gap-1 font-medium">
                    <span className="text-emerald-700 font-mono font-bold tabular-nums">{g.minute_label || `${g.minute}'`}</span>
                    <span className="font-semibold text-slate-800">{shortPlayerName(g.player_name)}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Playback & Momentum Bar */}
        <div className="px-3.5 sm:px-5 py-2.5 bg-slate-50/70 border-t border-slate-100 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5">
          {/* Momentum Bar */}
          <div className="flex items-center gap-2.5 text-[11px] flex-1 min-w-0 sm:min-w-[160px] sm:max-w-sm">
            <span className="font-bold text-blue-700 shrink-0">主势</span>
            <div className="flex-1 h-2 rounded-full bg-red-100 overflow-hidden p-[1px] border border-slate-200/70">
              <div
                className="h-full bg-gradient-to-r from-blue-600 to-blue-500 rounded-full transition-all duration-500"
                style={{ width: `${momentumPct}%` }}
              />
            </div>
            <span className="font-bold text-red-600 shrink-0">客势</span>
          </div>

          {/* Speed & Action Strip */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {!state.finished ? (
              <>
                <button
                  onClick={handleTogglePlay}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition shadow-2xs ${
                    playing
                      ? 'bg-amber-500 hover:bg-amber-600 text-white'
                      : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                  }`}
                >
                  {playing ? (
                    <>
                      <Pause className="w-3.5 h-3.5" /> 暂停
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" />
                      {state.minute === 0 ? '开球' : state.halftime ? '下半场' : '继续'}
                    </>
                  )}
                </button>

                <div
                  title="1x = 真实比赛时间的 1/4（15秒/分钟），最高 64x（约21秒完成90分钟）"
                  className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-0.5 shadow-2xs overflow-x-auto max-w-full"
                >
                  {SPEED_OPTIONS.map((sp) => (
                    <button
                      key={sp}
                      onClick={() => setSpeed(sp)}
                      className={`px-2 sm:px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer tabular-nums transition ${
                        speed === sp
                          ? 'bg-slate-900 text-white shadow-2xs'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      {sp}x
                    </button>
                  ))}
                </div>

                <button
                  onClick={handleSkipToEnd}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center gap-1 cursor-pointer transition"
                >
                  <FastForward className="w-3.5 h-3.5" />
                  <span>终场</span>
                </button>
              </>
            ) : (
              <button
                onClick={handleCommitAndReturn}
                disabled={committing}
                className="px-4 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition"
              >
                <CheckCircle2 className="w-4 h-4" />
                {committing ? '结算中...' : '确认赛果并返回'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Broadcast Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left 8 cols: 2D Broadcast Pitch + Coaching Controls */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-2.5 sm:p-3.5 space-y-2.5">
            {/* Slim Live Pitch Sub-bar */}
            <div className="flex items-center justify-between gap-2 px-1 text-[11px]">
              <div className="flex items-center gap-2 min-w-0">
                {state.finished ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-bold border bg-slate-100 text-slate-700 border-slate-200">
                    全场比赛结束
                  </span>
                ) : state.halftime ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-bold border bg-amber-50 text-amber-800 border-amber-200">
                    中场休息 · 可调整战术与换人
                  </span>
                ) : state.minute === 0 && !playing ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-bold border bg-emerald-50 text-emerald-800 border-emerald-200">
                    赛前就绪 · 点击「开球」开始比赛
                  </span>
                ) : (
                  <>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full font-bold border ${
                        isPossHome
                          ? 'bg-blue-50 text-blue-800 border-blue-200/80'
                          : 'bg-red-50 text-red-700 border-red-200/80'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${isPossHome ? 'bg-blue-600' : 'bg-red-600'} ${
                          playing ? 'animate-pulse' : ''
                        }`}
                      />
                      {isPossHome ? `${state.home.club_name} 控球` : `${state.away.club_name} 控球`}
                    </span>
                    <span className="hidden sm:inline text-slate-400 font-medium">
                      2D 实时战术转播 · {speed === 1 ? '1/4 实速' : `${speed}x 倍速`}
                    </span>
                  </>
                )}
              </div>
              <div className="flex items-center gap-3 text-slate-500 font-medium shrink-0 tabular-nums">
                <span>换人 {myTeam.subs_used}/{myTeam.max_subs}</span>
              </div>
            </div>

            {/* Pitch Viewport */}
            <div className="relative rounded-xl overflow-hidden bg-[#195E38] ring-1 ring-[#12482B] shadow-inner">
              <canvas
                ref={canvasRef}
                style={{ aspectRatio: '1080 / 680' }}
                className="w-full h-auto block"
              />
              {goalBanner && (
                <div className="absolute inset-x-2 sm:inset-x-4 top-2 sm:top-3 bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 text-slate-950 px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl shadow-lg border-2 border-white/90 text-center pointer-events-none">
                  <div className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 font-black text-[11px] sm:text-sm leading-snug">
                    <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    <span>进球！{goalBanner.minute}' {goalBanner.scorer}</span>
                    <span className="px-1.5 py-0.2 rounded bg-slate-950 text-amber-300 text-[10px] sm:text-xs font-extrabold tabular-nums">
                      {goalBanner.scoreLine}
                    </span>
                  </div>
                  <div className="text-[10px] sm:text-xs font-bold text-slate-800 leading-tight mt-0.5 break-words">
                    {goalBanner.club} 破门{goalBanner.assister ? ` · ${goalBanner.assister} 助攻` : ''}
                  </div>
                </div>
              )}
            </div>

            {/* Live Event Ticker */}
            <div
              className={`px-3 sm:px-3.5 py-2 rounded-xl border text-[11px] sm:text-xs font-medium flex items-start sm:items-center justify-between gap-2 transition ${
                state.last_event_type === 'goal'
                  ? 'bg-amber-50 border-amber-200 text-amber-950 font-bold'
                  : state.last_event_type === 'red' || state.last_event_type === 'yellow'
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : state.last_event_type === 'extra_time' || state.last_event_type === 'et_halftime'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900 font-bold'
                  : 'bg-slate-50/90 border-slate-200/70 text-slate-700'
              }`}
            >
              <div className="flex items-start sm:items-center gap-2 min-w-0">
                <Radio className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5 sm:mt-0" />
                <span className="leading-snug break-words">{state.last_event_text}</span>
              </div>
              <span className="font-mono text-[11px] font-bold text-slate-400 shrink-0 tabular-nums">
                {state.clock_label || `${state.minute}'`}
              </span>
            </div>
          </div>

          {/* Touchline Coaching Panel */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4">
            <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 pb-3 mb-3.5">
              <button
                onClick={() => setCoachTab('opponent')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                  coachTab === 'opponent'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                <Eye className="w-3.5 h-3.5" /> 对手首发与战术
              </button>
              <button
                onClick={() => setCoachTab('tactics')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                  coachTab === 'tactics'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" /> 临场战术
              </button>
              <button
                onClick={() => setCoachTab('subs')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                  coachTab === 'subs'
                    ? 'bg-emerald-700 text-white shadow-2xs'
                    : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" /> 换人 ({myTeam.subs_used}/{myTeam.max_subs})
              </button>
              <button
                onClick={() => setCoachTab('shouts')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                  coachTab === 'shouts'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/70'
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
                  const preKickoff = state.minute === 0;
                  const shownFormation = preKickoff
                    ? (state.opp_scouted_formation || oppInfo?.formation || oppTeam.formation)
                    : oppTeam.formation;
                  const shownMent = preKickoff ? (oppInfo?.tactics?.mentality ?? 0) : oppTeam.mentality;
                  const shownPress = preKickoff ? (oppInfo?.tactics?.pressing ?? 1) : oppTeam.pressing;
                  const shownTempo = preKickoff ? (oppInfo?.tactics?.tempo ?? 1) : oppTeam.tempo;
                  const mentLbl = MENTALITIES.find((m) => m.v === shownMent)?.label || '平衡';
                  const pressLbl = ['低位回收', '中场压迫', '高位逼抢'][shownPress] || '中场压迫';
                  const tempoLbl = ['耐心倒脚', '均衡推进', '快速反击'][shownTempo] || '均衡推进';
                  const shownPlayers = preKickoff && oppInfo?.starters?.length ? oppInfo.starters : oppTeam.players;
                  return (
                    <>
                      {preKickoff && (
                        <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                          {oppInfo?.scout_source_label || '赛前球探情报：仅反映对手过往比赛习惯，真实临场阵型与轮换将在开球后揭晓！'}
                        </div>
                      )}
                      {!preKickoff && state.opp_surprise_switched && state.opp_scouted_formation && (
                        <div className="px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-[11px] text-indigo-900 font-semibold">
                          【赛前变阵揭晓】对手放弃惯用的 {state.opp_scouted_formation}，本场临场改打 {oppTeam.formation}！
                        </div>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 rounded-xl p-3 border border-slate-100">
                        <div className="space-y-0.5">
                          <div className="font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => onInspectClub && onInspectClub(oppTeam.club_id)}
                              className="hover:text-emerald-700 hover:underline cursor-pointer"
                            >
                              {oppTeam.club_name}
                            </button>
                            <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10px] font-bold">
                              {preKickoff ? `预计阵型 ${shownFormation}` : `实测阵型 ${shownFormation}`}
                            </span>
                            {oppInfo?.style_label && preKickoff && (
                              <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 text-[10px] font-semibold">
                                {oppInfo.style_label}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {preKickoff ? '惯用' : '当前'}心态：{mentLbl} · 逼抢：{pressLbl} · 节奏：{tempoLbl}
                            {oppInfo?.rank ? ` · 联赛第 ${oppInfo.rank} 名` : ''}
                          </div>
                        </div>
                        {onInspectClub && (
                          <button
                            type="button"
                            onClick={() => onInspectClub(oppTeam.club_id)}
                            className="text-[11px] font-bold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                          >
                            俱乐部概况 →
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {shownPlayers.map((p: any) => (
                          <div
                            key={p.player_id}
                            className="px-2.5 py-1.5 rounded-xl bg-slate-50/80 border border-slate-100 flex items-center justify-between gap-1.5 tabular-nums"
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
                        <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-xl p-3 text-[11px] text-slate-700 space-y-1">
                          <div className="font-bold text-emerald-900">
                            {preKickoff ? '赛前球探参考建议（基于对手过往习惯，开球前可切到「临场战术」暗度陈仓）' : '球探战术参考'}
                          </div>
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
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="font-bold text-slate-700 mb-2">临场阵型</div>
                  <div className="flex flex-wrap gap-1.5">
                    {FORMATIONS.map((f) => (
                      <button
                        key={f}
                        onClick={() => handleLiveTactics({ formation: f })}
                        className={`px-2.5 py-1.5 rounded-xl border font-bold tabular-nums cursor-pointer transition ${
                          myTeam.formation === f
                            ? 'bg-emerald-700 text-white border-emerald-700 shadow-2xs'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="font-bold text-slate-700 mb-2">进攻心态</div>
                  <div className="flex flex-wrap gap-1.5">
                    {MENTALITIES.map((m) => (
                      <button
                        key={m.v}
                        onClick={() => handleLiveTactics({ mentality: m.v })}
                        className={`px-2.5 py-1.5 rounded-xl border font-semibold cursor-pointer transition ${
                          myTeam.mentality === m.v
                            ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="font-bold text-slate-700 mb-2">逼抢强度</div>
                  <div className="flex gap-1.5">
                    {['低位回收', '中场压迫', '高位逼抢'].map((l, idx) => (
                      <button
                        key={idx}
                        onClick={() => handleLiveTactics({ pressing: idx })}
                        className={`flex-1 py-1.5 rounded-xl border font-semibold cursor-pointer transition ${
                          myTeam.pressing === idx
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-500 shadow-2xs'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="font-bold text-slate-700 mb-2">传球节奏</div>
                  <div className="flex gap-1.5">
                    {['耐心倒脚', '均衡推进', '快速反击'].map((l, idx) => (
                      <button
                        key={idx}
                        onClick={() => handleLiveTactics({ tempo: idx })}
                        className={`flex-1 py-1.5 rounded-xl border font-semibold cursor-pointer transition ${
                          myTeam.tempo === idx
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-500 shadow-2xs'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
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
                  <div className="font-bold text-slate-700 mb-2">1. 选择换下场上球员</div>
                  <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                    {myTeam.players.map((p: any) => (
                      <button
                        key={p.player_id}
                        onClick={() => setSelectedOut(p.player_id)}
                        className={`w-full px-3 py-1.5 rounded-xl border flex items-center justify-between cursor-pointer transition ${
                          selectedOut === p.player_id
                            ? 'bg-amber-50 border-amber-400 text-amber-950'
                            : 'bg-slate-50/80 border-slate-100 hover:border-slate-300'
                        }`}
                      >
                        <span className="font-semibold truncate">
                          <span className="font-mono text-[10px] text-slate-400 mr-1.5">{p.slot_label}</span>
                          {p.name}
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0 tabular-nums">
                          <span className={`font-bold ${fitnessStatus(p.stamina).textCls}`}>{Math.round(p.stamina)}%</span>
                          <span className={`text-[10px] px-1 py-0.2 rounded border ${moraleStatus(p.morale ?? 75).badgeCls}`}>
                            {moraleStatus(p.morale ?? 75).label}
                          </span>
                          <span className="px-1.5 py-0.2 rounded-md bg-white border border-slate-200 font-bold">{p.rating}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="font-bold text-slate-700 mb-2">2. 点击替补换上</div>
                  <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                    {myTeam.bench.map((b: any) => (
                      <button
                        key={b.player_id}
                        disabled={!selectedOut || myTeam.subs_used >= myTeam.max_subs}
                        onClick={() => handleSub(b.player_id)}
                        className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-emerald-50 hover:border-emerald-400 disabled:opacity-45 flex items-center justify-between cursor-pointer transition"
                      >
                        <span className="font-semibold truncate">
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
                    className="px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-900 border border-slate-200 hover:border-slate-900 text-xs font-bold text-slate-800 hover:text-white transition cursor-pointer disabled:opacity-45"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right 4 cols: Live Stats + Broadcast Commentary */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="font-extrabold text-slate-900">实时技术统计</h3>
              <div className="flex items-center gap-2 text-[10px] font-bold">
                <span className="text-blue-700">主</span>
                <span className="text-slate-300">/</span>
                <span className="text-red-600">客</span>
              </div>
            </div>
            {[
              { label: '控球率', h: `${state.home.possession}%`, a: `${state.away.possession}%`, hn: state.home.possession, an: state.away.possession },
              { label: '射门', h: state.home.shots, a: state.away.shots, hn: state.home.shots, an: state.away.shots },
              { label: '射正', h: state.home.sot, a: state.away.sot, hn: state.home.sot, an: state.away.sot },
              { label: '预期进球 xG', h: state.home.xg.toFixed(2), a: state.away.xg.toFixed(2), hn: state.home.xg, an: state.away.xg },
              { label: '角球', h: state.home.corners, a: state.away.corners, hn: state.home.corners, an: state.away.corners },
              { label: '犯规', h: state.home.fouls, a: state.away.fouls, hn: state.home.fouls, an: state.away.fouls },
            ].map((row, idx) => {
              const tot = Number(row.hn) + Number(row.an);
              const hp = tot <= 0 ? 0 : (Number(row.hn) / tot) * 100;
              const ap = tot <= 0 ? 0 : 100 - hp;
              return (
                <div key={idx} className="space-y-1.5">
                  <div className="flex items-center justify-between tabular-nums">
                    <span className="font-extrabold text-slate-900">{row.h}</span>
                    <span className="text-slate-400 text-[11px] font-medium">{row.label}</span>
                    <span className="font-extrabold text-slate-900">{row.a}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden flex">
                    {tot > 0 && (
                      <>
                        <div
                          className="h-full bg-blue-600 rounded-l-full transition-all duration-300"
                          style={{ width: `${hp}%` }}
                        />
                        <div
                          className="h-full bg-red-500 rounded-r-full transition-all duration-300"
                          style={{ width: `${ap}%` }}
                        />
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 mb-3">
              <h3 className="font-extrabold text-xs text-slate-900">现场文字直播</h3>
              <span className="text-[10px] font-semibold text-slate-400 tabular-nums">
                {state.events.length} 条记录
              </span>
            </div>
            <div className="space-y-2 max-h-[390px] overflow-y-auto pr-1">
              {[...state.events].reverse().map((ev: any, i: number) => (
                <div
                  key={i}
                  className={`p-2.5 rounded-xl text-xs border-l-3 border border-slate-100 leading-relaxed flex items-start gap-2 ${
                    ev.type === 'goal'
                      ? 'bg-amber-50/90 border-l-amber-500 border-amber-200 text-amber-950 font-bold'
                      : ev.type === 'stoppage'
                      ? 'bg-indigo-50/80 border-l-indigo-500 border-indigo-200 text-indigo-950 font-semibold'
                      : ev.type === 'red' || ev.type === 'yellow'
                      ? 'bg-rose-50/80 border-l-rose-500 border-rose-200 text-rose-900 font-semibold'
                      : ev.type === 'sub' || ev.type === 'shout' || ev.type === 'tactic'
                      ? 'bg-emerald-50/60 border-l-emerald-500 border-emerald-200/70 text-slate-800'
                      : 'bg-slate-50/70 border-l-slate-300 text-slate-700'
                  }`}
                >
                  <span className="px-1.5 py-0.5 rounded bg-white/90 border border-slate-200/70 font-mono font-bold text-[10px] text-slate-500 shrink-0 tabular-nums">
                    {ev.minute_label || `${ev.minute}'`}
                  </span>
                  <span className="min-w-0 break-words">{ev.text}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

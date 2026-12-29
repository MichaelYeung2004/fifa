import React, { useEffect, useState } from 'react';
import { Dumbbell, Flame, Save, Check, TrendingUp } from 'lucide-react';
import { api, fitnessStatus, moraleStatus, ovrBadgeClass, POS_ZH, posBadgeClass, scoutPotentialBadge } from '../api';
import { OUTFIELD_POSITIONS } from '../engine/formations';

interface Props {
  saveId: string;
}

const IND_OPTIONS = [
  { v: '', label: '自动综合' },
  { v: 'pac', label: '速度 PAC' },
  { v: 'sho', label: '射门 SHO' },
  { v: 'pas', label: '传球 PAS' },
  { v: 'dri', label: '盘带 DRI' },
  { v: 'def', label: '防守 DEF' },
  { v: 'phy', label: '体能 PHY' },
];

export const TrainingView: React.FC<Props> = ({ saveId }) => {
  const [data, setData] = useState<any>(null);
  const [teamFocus, setTeamFocus] = useState('balanced');
  const [intensity, setIntensity] = useState('normal');
  const [indMap, setIndMap] = useState<Record<string, string>>({});
  const [posTrainMap, setPosTrainMap] = useState<Record<string, string>>({});
  const [savedMsg, setSavedMsg] = useState('');

  const load = async () => {
    const r = await api.getTraining(saveId);
    setData(r);
    setTeamFocus(r.plan.team_focus);
    setIntensity(r.plan.intensity);
    const m: Record<string, string> = {};
    const pm: Record<string, string> = {};
    r.players.forEach((p: any) => {
      m[String(p.player_id)] = p.individual_focus || '';
      pm[String(p.player_id)] = p.position_train || '';
    });
    setIndMap(m);
    setPosTrainMap(pm);
  };

  useEffect(() => {
    load();
  }, [saveId]);

  const handleSave = async () => {
    await api.updateTraining(saveId, {
      team_focus: teamFocus,
      intensity,
      individual_focuses: indMap,
      position_trains: posTrainMap,
    });
    await load();
    setSavedMsg('训练与位置改造方案已保存，每周一自动结算属性成长与位置熟练度');
    setTimeout(() => setSavedMsg(''), 3000);
  };

  if (!data) return <div className="py-16 text-center text-sm text-slate-400">正在加载训练中心...</div>;

  return (
    <div className="space-y-4">
      {savedMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" /> {savedMsg}
        </div>
      )}

      {/* Team Training Focus & Intensity */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Dumbbell className="w-4 h-4 text-emerald-700" />
            <h2 className="text-sm font-bold text-slate-900">每周训练计划</h2>
          </div>
          <button
            onClick={handleSave}
            className="px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" /> 保存方案
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {Object.entries(data.focus_options).map(([key, info]: any) => {
            const active = teamFocus === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setTeamFocus(key)}
                className={`text-left cursor-pointer rounded-lg p-3 border transition ${
                  active
                    ? 'border-emerald-700 bg-emerald-50/50'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="font-bold text-xs text-slate-900">{info.name}</div>
                <div className="text-[11px] text-slate-500 mt-1 leading-snug">
                  {info.attrs.length ? info.attrs.map((a: string) => a.toUpperCase()).join(' / ') : '全面恢复体能'}
                </div>
                <div className="mt-2 flex items-center justify-between text-[10px] tabular-nums">
                  <span className="text-emerald-700 font-semibold">成长 {info.growth}x</span>
                  <span className="text-slate-400">体能 {info.fatigue}x</span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="pt-3 border-t border-slate-100 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <Flame className="w-3.5 h-3.5 text-amber-600" />
            <span>训练强度</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'light', label: '轻松恢复', hint: '回复快 · 低伤病' },
              { id: 'normal', label: '标准强度', hint: '成长体能均衡' },
              { id: 'high', label: '高强度加练', hint: '成长+42%·易累' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setIntensity(opt.id)}
                className={`px-2.5 py-2 rounded-lg text-left border cursor-pointer transition ${
                  intensity === opt.id
                    ? opt.id === 'high'
                      ? 'bg-amber-50 border-amber-500 text-amber-950'
                      : 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-bold">{opt.label}</div>
                <div className={`text-[10px] mt-0.5 ${intensity === opt.id && opt.id !== 'high' ? 'text-slate-300' : 'text-slate-400'}`}>
                  {opt.hint}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Individual Player Development */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-700" />
            个人专项训练
          </h3>
          <span className="text-[11px] text-slate-400">含一线队与 U19（{data.players.length}人）</span>
        </div>

        {/* Mobile Card List */}
        <div className="md:hidden divide-y divide-slate-100">
          {data.players.map((p: any) => {
            const dd = Number(p.dynamic_delta || 0);
            return (
              <div key={p.player_id} className="p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0 whitespace-nowrap ${posBadgeClass(p.pos)}`}>
                      {p.pos} {POS_ZH[p.pos] || ''}
                    </span>
                    <span className="font-semibold text-xs text-slate-900 truncate">{p.name}</span>
                    {p.is_youth === 1 && (
                      <span className="px-1 py-0.2 rounded bg-emerald-50 text-emerald-700 text-[9px] font-bold shrink-0">U19</span>
                    )}
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 text-[11px] tabular-nums text-slate-500">
                    <span>{p.age}岁</span>
                    <span className={`font-bold px-1.5 py-0.2 rounded border ${ovrBadgeClass(p.ovr)}`}>{p.ovr}</span>
                    <span className="text-amber-600 text-[10px]" title={scoutPotentialBadge(p.scout_potential).title}>
                      {scoutPotentialBadge(p.scout_potential).stars}
                    </span>
                    <span className={`font-semibold ${dd > 0.05 ? 'text-emerald-700' : dd < -0.05 ? 'text-rose-600' : 'text-slate-400'}`}>
                      {Math.abs(dd) < 0.05 ? '0.0' : `${dd > 0 ? '+' : ''}${dd.toFixed(1)}`}
                    </span>
                    <span className={`font-semibold ${fitnessStatus(p.fitness).textCls}`}>体力 {Math.round(p.fitness)}%</span>
                    <span className={`font-semibold ${moraleStatus(p.morale).textCls}`}>{moraleStatus(p.morale).label}</span>
                  </div>
                </div>
                <div className="flex flex-col gap-1.5 shrink-0">
                  <select
                    value={indMap[String(p.player_id)] || ''}
                    onChange={(e) => setIndMap({ ...indMap, [String(p.player_id)]: e.target.value })}
                    className="px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-700"
                  >
                    {IND_OPTIONS.map((o) => (
                      <option key={o.v} value={o.v}>{o.label}</option>
                    ))}
                  </select>
                  {p.pos !== 'GK' && (
                    <select
                      value={posTrainMap[String(p.player_id)] || ''}
                      onChange={(e) => setPosTrainMap({ ...posTrainMap, [String(p.player_id)]: e.target.value })}
                      className="px-2 py-1 rounded-lg border border-emerald-200 bg-emerald-50/40 text-[11px] font-medium text-emerald-900"
                    >
                      <option value="">不改造位置</option>
                      {OUTFIELD_POSITIONS.filter((op) => op !== p.pos && !(p.secondary_positions || []).includes(op)).map((op) => (
                        <option key={op} value={op}>
                          学 {op} {POS_ZH[op]}
                          {p.position_train === op && p.position_train_progress > 0 ? ` (${Math.round(p.position_train_progress)}%)` : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
              <tr>
                <th className="py-2.5 px-4 text-left">球员</th>
                <th className="py-2.5 px-2 text-center">位置</th>
                <th className="py-2.5 px-2 text-center">年龄</th>
                <th className="py-2.5 px-2 text-center">当前 / 基准 / 球探潜力</th>
                <th className="py-2.5 px-2 text-center">训练增减</th>
                <th className="py-2.5 px-2 text-center">体力</th>
                <th className="py-2.5 px-2 text-center">心态</th>
                <th className="py-2.5 px-2 text-right">专项重点</th>
                <th className="py-2.5 px-4 text-right">位置改造</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.players.map((p: any) => {
                const dd = Number(p.dynamic_delta || 0);
                const availTrainPos = OUTFIELD_POSITIONS.filter((op) => op !== p.pos && !(p.secondary_positions || []).includes(op));
                return (
                  <tr key={p.player_id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">
                      {p.name}
                      {p.is_youth === 1 && <span className="ml-1.5 px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 text-[10px]">U19</span>}
                    </td>
                    <td className="py-2.5 px-2 text-center whitespace-nowrap">
                      <div className="inline-flex flex-col items-center gap-0.5">
                        <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold inline-block whitespace-nowrap ${posBadgeClass(p.pos)}`}>
                          {p.pos} {POS_ZH[p.pos] || ''}
                        </span>
                        {Array.isArray(p.secondary_positions) && p.secondary_positions.length > 0 && (
                          <span className="text-[9px] text-slate-500">兼 {p.secondary_positions.join('/')}</span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-center tabular-nums text-slate-600">{p.age}</td>
                    <td className="py-2.5 px-2 text-center tabular-nums">
                      <span className={`font-bold px-1.5 py-0.5 rounded border ${ovrBadgeClass(p.ovr)}`}>{p.ovr}</span>
                      <span className="text-slate-400 mx-1">/ {p.base_ovr} /</span>
                      <span
                        title={scoutPotentialBadge(p.scout_potential).title}
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap ${scoutPotentialBadge(p.scout_potential).cls}`}
                      >
                        {scoutPotentialBadge(p.scout_potential).stars}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-center tabular-nums">
                      <span className={`px-2 py-0.5 rounded-full font-semibold ${dd > 0.05 ? 'bg-emerald-50 text-emerald-700' : dd < -0.05 ? 'bg-rose-50 text-rose-700' : 'text-slate-400'}`}>
                        {Math.abs(dd) < 0.005 ? '0.00' : `${dd > 0 ? '+' : ''}${dd.toFixed(2)}`}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-center tabular-nums">
                      <span className={`font-bold ${fitnessStatus(p.fitness).textCls}`}>{Math.round(p.fitness)}%</span>
                    </td>
                    <td className="py-2.5 px-2 text-center" title={p.morale_reason || ''}>
                      <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold tabular-nums ${moraleStatus(p.morale).badgeCls}`}>
                        {Math.round(p.morale ?? 75)} {moraleStatus(p.morale).label}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-right">
                      <select
                        value={indMap[String(p.player_id)] || ''}
                        onChange={(e) => setIndMap({ ...indMap, [String(p.player_id)]: e.target.value })}
                        className="px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs focus:bg-white"
                      >
                        {IND_OPTIONS.map((o) => (
                          <option key={o.v} value={o.v}>{o.label}</option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {p.pos === 'GK' ? (
                        <span className="text-[11px] text-slate-300">-</span>
                      ) : (
                        <div className="inline-flex flex-col items-end gap-1">
                          <select
                            value={posTrainMap[String(p.player_id)] || ''}
                            onChange={(e) => setPosTrainMap({ ...posTrainMap, [String(p.player_id)]: e.target.value })}
                            className="px-2 py-1 rounded-lg border border-emerald-200 bg-emerald-50/40 text-xs text-emerald-900 focus:bg-white"
                          >
                            <option value="">不改造</option>
                            {availTrainPos.map((op) => (
                              <option key={op} value={op}>
                                练 {op} {POS_ZH[op]}
                              </option>
                            ))}
                          </select>
                          {p.position_train && posTrainMap[String(p.player_id)] === p.position_train && (
                            <div className="w-24 flex items-center gap-1.5 text-[10px] text-emerald-700 tabular-nums">
                              <div className="flex-1 h-1.5 rounded-full bg-emerald-100 overflow-hidden">
                                <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${Math.min(100, Math.round(p.position_train_progress || 0))}%` }} />
                              </div>
                              <span>{Math.round(p.position_train_progress || 0)}%</span>
                            </div>
                          )}
                        </div>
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

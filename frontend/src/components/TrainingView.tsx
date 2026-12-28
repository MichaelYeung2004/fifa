import React, { useEffect, useState } from 'react';
import { Dumbbell, Flame, Save, Check, TrendingUp } from 'lucide-react';
import { api, ovrBadgeClass, posBadgeClass } from '../api';

interface Props {
  saveId: string;
}

const IND_OPTIONS = [
  { v: '', label: '自动综合' },
  { v: 'pac', label: '冲刺速度 (PAC)' },
  { v: 'sho', label: '射门终结 (SHO)' },
  { v: 'pas', label: '传球视野 (PAS)' },
  { v: 'dri', label: '盘带控球 (DRI)' },
  { v: 'def', label: '防守拦截 (DEF)' },
  { v: 'phy', label: '对抗体能 (PHY)' },
];

export const TrainingView: React.FC<Props> = ({ saveId }) => {
  const [data, setData] = useState<any>(null);
  const [teamFocus, setTeamFocus] = useState('balanced');
  const [intensity, setIntensity] = useState('normal');
  const [indMap, setIndMap] = useState<Record<string, string>>({});
  const [savedMsg, setSavedMsg] = useState('');

  const load = async () => {
    const r = await api.getTraining(saveId);
    setData(r);
    setTeamFocus(r.plan.team_focus);
    setIntensity(r.plan.intensity);
    const m: Record<string, string> = {};
    r.players.forEach((p: any) => { m[String(p.player_id)] = p.individual_focus || ''; });
    setIndMap(m);
  };

  useEffect(() => {
    load();
  }, [saveId]);

  const handleSave = async () => {
    await api.updateTraining(saveId, {
      team_focus: teamFocus,
      intensity,
      individual_focuses: indMap,
    });
    setSavedMsg('训练计划已生效！每周一结算时将直接推动球员属性与动态能力成长。');
    setTimeout(() => setSavedMsg(''), 3500);
  };

  if (!data) return <div className="py-16 text-center text-sm text-slate-400">正在加载训练中心...</div>;

  return (
    <div className="space-y-5">
      {savedMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2">
          <Check className="w-4 h-4" /> {savedMsg}
        </div>
      )}

      {/* Team Training Focus & Intensity */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Dumbbell className="w-4 h-4 text-emerald-600" />
              全队每周训练计划
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              训练方向、强度与出场时间会持续改变每位球员的「决策增减」数值，从而打破或落后于他们的真实历史轨迹！
            </p>
          </div>
          <button
            onClick={handleSave}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-4 h-4" /> 保存训练方案
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {Object.entries(data.focus_options).map(([key, info]: any) => {
            const active = teamFocus === key;
            return (
              <div
                key={key}
                onClick={() => setTeamFocus(key)}
                className={`cursor-pointer rounded-xl p-3.5 border transition ${
                  active
                    ? 'border-emerald-500 bg-emerald-50/50 ring-2 ring-emerald-500/20'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="font-bold text-xs text-slate-900">{info.name}</div>
                <div className="text-[11px] text-slate-500 mt-1">
                  重点属性：{info.attrs.length ? info.attrs.map((a: string) => a.toUpperCase()).join(' / ') : '全面恢复体能'}
                </div>
                <div className="mt-2 flex items-center justify-between text-[10px] tabular-nums">
                  <span className="text-emerald-700 font-semibold">成长系数 {info.growth}x</span>
                  <span className="text-slate-400">体能消耗 {info.fatigue}x</span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-3">
          <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <Flame className="w-4 h-4 text-amber-500" /> 训练强度：
          </span>
          {[
            { id: 'light', label: '轻松恢复（极低伤病风险，体能回复快）' },
            { id: 'normal', label: '标准强度（成长与体能均衡）' },
            { id: 'high', label: '魔鬼高强度（成长 +42%，但疲劳球员有拉伤风险！）' },
          ].map((opt) => (
            <button
              key={opt.id}
              onClick={() => setIntensity(opt.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer transition ${
                intensity === opt.id
                  ? opt.id === 'high'
                    ? 'bg-amber-50 border-amber-400 text-amber-900'
                    : 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Individual Player Development */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-600" />
            球员个人专项打磨（含一线队 & U19 青训）
          </h3>
          <span className="text-xs text-slate-400">为年轻天才指定专项训练可显著加速成长</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
              <tr>
                <th className="py-2.5 px-4 text-left">球员</th>
                <th className="py-2.5 px-2 text-center">位置</th>
                <th className="py-2.5 px-2 text-center">年龄</th>
                <th className="py-2.5 px-2 text-center">当前 / 历史 / 潜力</th>
                <th className="py-2.5 px-2 text-center">累计决策成长</th>
                <th className="py-2.5 px-2 text-center">体能</th>
                <th className="py-2.5 px-4 text-right">个人专项重点</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.players.map((p: any) => {
                const dd = Number(p.dynamic_delta || 0);
                return (
                  <tr key={p.player_id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">
                      {p.name}
                      {p.is_youth === 1 && <span className="ml-1.5 px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 text-[10px]">U19</span>}
                    </td>
                    <td className="py-2.5 px-2 text-center">
                      <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${posBadgeClass(p.pos)}`}>{p.pos}</span>
                    </td>
                    <td className="py-2.5 px-2 text-center tabular-nums text-slate-600">{p.age}</td>
                    <td className="py-2.5 px-2 text-center tabular-nums">
                      <span className={`font-bold px-1.5 py-0.5 rounded border ${ovrBadgeClass(p.ovr)}`}>{p.ovr}</span>
                      <span className="text-slate-400 mx-1">/ {p.base_ovr} /</span>
                      <span className="font-bold text-indigo-700">{p.potential}</span>
                    </td>
                    <td className="py-2.5 px-2 text-center tabular-nums">
                      <span className={`px-2 py-0.5 rounded-full font-semibold ${dd > 0.05 ? 'bg-emerald-50 text-emerald-700' : dd < -0.05 ? 'bg-rose-50 text-rose-700' : 'text-slate-400'}`}>
                        {dd > 0 ? '+' : ''}{dd.toFixed(2)}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-center tabular-nums text-slate-600">{Math.round(p.fitness)}%</td>
                    <td className="py-2.5 px-4 text-right">
                      <select
                        value={indMap[String(p.player_id)] || ''}
                        onChange={(e) => setIndMap({ ...indMap, [String(p.player_id)]: e.target.value })}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs focus:bg-white"
                      >
                        {IND_OPTIONS.map((o) => (
                          <option key={o.v} value={o.v}>{o.label}</option>
                        ))}
                      </select>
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

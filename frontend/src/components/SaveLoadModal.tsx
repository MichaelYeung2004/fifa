import React, { useEffect, useRef, useState } from 'react';
import {
  Save, FolderOpen, Download, Upload, Trash2, RotateCcw, Plus, X, Check, Clock, ArrowLeftRight
} from 'lucide-react';
import { api, fmtEur, fmtSeason, LEAGUE_ZH } from '../api';

interface Props {
  activeSaveId: string;
  ownerEmail: string;
  currentClubName: string;
  currentSeason: number;
  currentDate: string;
  currentBudget: number;
  inLiveMatch?: boolean;
  onClose: () => void;
  onQuickSaved: (savedAt: number) => void;
  onLoadedSave: (saveId: string) => void;
  onSwitchToStartScreen: () => void;
}

function fmtSavedTime(ts?: number): string {
  if (!ts) return '刚刚';
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${mi}:${ss}`;
}

export const SaveLoadModal: React.FC<Props> = ({
  activeSaveId,
  ownerEmail,
  currentClubName,
  currentSeason,
  currentDate,
  currentBudget,
  inLiveMatch = false,
  onClose,
  onQuickSaved,
  onLoadedSave,
  onSwitchToStartScreen,
}) => {
  const [saves, setSaves] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [slotName, setSlotName] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (ok: boolean, text: string) => {
    setToast({ ok, text });
    setTimeout(() => setToast(null), 3200);
  };

  const refresh = async () => {
    setLoading(true);
    try {
      const r = await api.getSaves(ownerEmail);
      setSaves(r.saves || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
  }, [ownerEmail, activeSaveId]);

  const handleQuickSave = async () => {
    setBusy(true);
    try {
      const res = await api.quickSave(activeSaveId);
      onQuickSaved(res.saved_at);
      await refresh();
      showToast(true, `已保存当前进度（${res.current_date} · ${fmtSavedTime(res.saved_at)}）`);
    } catch (e: any) {
      showToast(false, e?.message || '保存失败');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSlot = async () => {
    setBusy(true);
    try {
      const name = slotName.trim() || `${currentDate} ${currentClubName} 快照`;
      const res = await api.saveAsSlot(activeSaveId, name);
      setSlotName('');
      onQuickSaved(res.saved_at);
      await refresh();
      showToast(true, `已创建存档位「${res.save_slot_name}」`);
    } catch (e: any) {
      showToast(false, e?.message || '创建存档位失败');
    } finally {
      setBusy(false);
    }
  };

  const handleOverwriteSlot = async (targetSlot: any) => {
    setBusy(true);
    try {
      const keepName = targetSlot.save_slot_name || `${currentDate} ${currentClubName} 快照`;
      const res = await api.saveAsSlot(activeSaveId, keepName, targetSlot.save_id);
      onQuickSaved(res.saved_at);
      await refresh();
      showToast(true, `已覆盖保存至「${res.save_slot_name}」`);
    } catch (e: any) {
      showToast(false, e?.message || '覆盖失败');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreSlot = async (slot: any) => {
    setBusy(true);
    try {
      if (slot.save_id === activeSaveId) {
        onLoadedSave(activeSaveId);
        onClose();
        return;
      }
      if (slot.is_manual_slot && slot.saved_from_id === activeSaveId) {
        await api.restoreFromSlot(activeSaveId, slot.save_id);
        onLoadedSave(activeSaveId);
        onClose();
      } else {
        onLoadedSave(slot.save_id);
        onClose();
      }
    } catch (e: any) {
      showToast(false, e?.message || '读档失败');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSlot = async (slot: any) => {
    if (slot.save_id === activeSaveId) return;
    await api.deleteSave(slot.save_id);
    await refresh();
    showToast(true, '已删除该存档位');
  };

  const handleExport = async (saveId: string, label: string, yr: number) => {
    const json = await api.exportSaveJson(saveId);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fm_${label.replace(/[^\w\u4e00-\u9fa5-]+/g, '_')}_${yr}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(true, '已导出本地 JSON 存档备份');
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setBusy(true);
    try {
      const txt = await f.text();
      await api.importSaveJson(txt, ownerEmail);
      await refresh();
      showToast(true, '本地存档导入成功，可点击「读档」直接载入');
    } catch (err: any) {
      showToast(false, err?.message || '导入失败，请确认是有效的 .json 存档文件');
    } finally {
      e.target.value = '';
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Save className="w-4 h-4 text-emerald-700" />
              <span>随时存档与读档管理</span>
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
              <span>{currentClubName}</span>
              <span>· {fmtSeason(currentSeason)}</span>
              <span>· {currentDate}</span>
              <span className="font-semibold text-emerald-700">· 预算 {fmtEur(currentBudget)}</span>
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          {toast && (
            <div
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 border ${
                toast.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{toast.text}</span>
            </div>
          )}

          {inLiveMatch && (
            <div className="px-3.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
              提示：当前正处于比赛进行中，存档会保存至本场比赛开球前的状态（可放心随时留档或读档重踢）。
            </div>
          )}

          {/* Quick Save + Create Named Checkpoint */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 flex flex-col justify-between gap-2.5">
              <div>
                <div className="text-xs font-bold text-emerald-950">快速覆盖保存当前进度</div>
                <div className="text-[11px] text-emerald-800/80 mt-0.5">
                  立即写入浏览器本地数据库（快捷键 <kbd className="px-1 py-0.2 rounded bg-white border border-emerald-200 font-mono text-[10px]">Ctrl+S</kbd>）
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleQuickSave}
                  disabled={busy}
                  className="flex-1 py-2 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
                >
                  <Save className="w-3.5 h-3.5" /> 立即保存
                </button>
                <button
                  onClick={() => handleExport(activeSaveId, currentClubName, currentSeason)}
                  disabled={busy}
                  title="导出为 .json 文件备份到本地电脑/手机"
                  className="py-2 px-3 rounded-lg bg-white hover:bg-emerald-100/60 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-1 cursor-pointer transition"
                >
                  <Download className="w-3.5 h-3.5" /> 导出
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
              <div className="text-xs font-bold text-slate-900">新建存档位（随时回滚快照）</div>
              <div className="flex gap-1.5">
                <input
                  value={slotName}
                  onChange={(e) => setSlotName(e.target.value)}
                  placeholder="备注（如 欧冠决赛前 / 夏窗开启）"
                  maxLength={40}
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-emerald-700"
                />
                <button
                  onClick={handleCreateSlot}
                  disabled={busy}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer transition"
                >
                  <Plus className="w-3.5 h-3.5" /> 另存
                </button>
              </div>
              <div className="flex flex-wrap gap-1">
                {['赛前留档', '夏窗开启', '冬窗开启', '赛季结算前'].map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setSlotName(`${currentDate} ${tag}`)}
                    className="px-2 py-0.5 rounded bg-white border border-slate-200 hover:border-emerald-500 text-[10px] text-slate-600 cursor-pointer"
                  >
                    + {tag}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* All Save Slots & Rollback List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <FolderOpen className="w-3.5 h-3.5 text-slate-500" />
                全部存档位与历史快照 ({saves.length})
              </h3>
              <div>
                <input ref={fileInputRef} type="file" accept=".json" onChange={handleImport} className="hidden" />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="px-2.5 py-1 rounded-md border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-600 flex items-center gap-1 cursor-pointer"
                >
                  <Upload className="w-3 h-3" /> 导入本地备份
                </button>
              </div>
            </div>

            {loading ? (
              <div className="py-8 text-center text-xs text-slate-400">正在读取本地存档...</div>
            ) : saves.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">暂无存档记录</div>
            ) : (
              <div className="space-y-2">
                {saves.map((s) => {
                  const isCurrent = s.save_id === activeSaveId;
                  const isRollbackOfCurrent = s.is_manual_slot && s.saved_from_id === activeSaveId;
                  return (
                    <div
                      key={s.save_id}
                      className={`rounded-xl border p-3 flex flex-wrap items-center justify-between gap-2.5 transition ${
                        isCurrent
                          ? 'bg-emerald-50/40 border-emerald-300'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-xs text-slate-900 truncate">
                            {s.save_slot_name || `${s.club_name} 主存档`}
                          </span>
                          {isCurrent && (
                            <span className="px-1.5 py-0.2 rounded bg-emerald-700 text-white text-[10px] font-bold">
                              当前进度
                            </span>
                          )}
                          {s.is_manual_slot && (
                            <span className="px-1.5 py-0.2 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                              手动快照
                            </span>
                          )}
                          <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 text-[10px] font-medium">
                            {s.game_mode === 'beginner' ? '新手版' : '专业版'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 tabular-nums">
                          <span className="font-semibold text-slate-700">{s.club_name}</span>
                          <span>{LEAGUE_ZH[s.league_code] || s.league_code}</span>
                          <span>{fmtSeason(s.season)}</span>
                          <span>{s.current_date}</span>
                          <span className="text-emerald-700 font-semibold">{fmtEur(s.transfer_budget)}</span>
                          <span className="text-slate-400 inline-flex items-center gap-0.5">
                            <Clock className="w-3 h-3" /> {fmtSavedTime(s.updated_at)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {!isCurrent && s.is_manual_slot && (
                          <button
                            onClick={() => handleOverwriteSlot(s)}
                            disabled={busy}
                            title="用当前进度覆盖此存档位"
                            className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                          >
                            覆盖
                          </button>
                        )}
                        {!isCurrent && (
                          <button
                            onClick={() => handleRestoreSlot(s)}
                            disabled={busy}
                            className="px-2.5 py-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            {isRollbackOfCurrent ? '读档回滚' : '载入'}
                          </button>
                        )}
                        <button
                          onClick={() => handleExport(s.save_id, s.save_slot_name || s.club_name, s.season)}
                          title="导出 JSON"
                          className="p-1.5 rounded-md border border-slate-200 text-slate-500 hover:text-emerald-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        {!isCurrent && (
                          <button
                            onClick={() => handleDeleteSlot(s)}
                            title="删除存档位"
                            className="p-1.5 rounded-md border border-slate-200 text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2 shrink-0">
          <button
            onClick={() => {
              onClose();
              onSwitchToStartScreen();
            }}
            className="text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" /> 返回开局 / 新建生涯
          </button>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
          >
            返回游戏
          </button>
        </div>
      </div>
    </div>
  );
};

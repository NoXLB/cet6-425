import { useState } from 'react';
import { Cloud, Copy, Download, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import type { PhraseItem, ProgressMap, VocabOverrides } from '../types';
import { exportFullBackupJson, parseFullBackupJson } from '../utils/storage';

interface BackupModalProps {
  progressMap: ProgressMap;
  vocabOverrides: VocabOverrides;
  activePhrases: PhraseItem[];
  hasVocabChanges: boolean;
  isCloudSynced: boolean;
  onImportSnapshot: (data: { progress: ProgressMap; vocabOverrides?: VocabOverrides }) => void;
  onResetAll: () => void;
  onExportPhrases: () => void;
  onResetVocab: () => void;
  onOpenSync: () => void;
  onClose: () => void;
}

export function BackupModal({
  progressMap,
  vocabOverrides,
  activePhrases,
  hasVocabChanges,
  isCloudSynced,
  onImportSnapshot,
  onResetAll,
  onExportPhrases,
  onResetVocab,
  onOpenSync,
  onClose,
}: BackupModalProps) {
  const [pasteText, setPasteText] = useState('');
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmVocabReset, setConfirmVocabReset] = useState(false);

  const handleDownload = () => {
    const json = exportFullBackupJson(progressMap, vocabOverrides);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const date = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `cet6-backup-${date}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setMessage({ type: 'ok', text: '完整备份文件（含进度、自定义与已修改词条）已导出下载' });
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(exportFullBackupJson(progressMap, vocabOverrides));
      setMessage({ type: 'ok', text: '完整备份 JSON 已复制到剪贴板' });
    } catch {
      setMessage({ type: 'err', text: '复制失败，请使用导出文件功能' });
    }
  };

  const applyImportText = (raw: string) => {
    try {
      const parsed = parseFullBackupJson(raw);
      const count = Object.keys(parsed.progress).length;
      const customCount = parsed.vocabOverrides
        ? parsed.vocabOverrides.added.length
        : 0;
      const editedCount = parsed.vocabOverrides?.edited
        ? Object.values(parsed.vocabOverrides.edited).filter((e) => !e.reverted).length
        : 0;
      onImportSnapshot({
        progress: parsed.progress,
        vocabOverrides: parsed.vocabOverrides,
      });
      setMessage({
        type: 'ok',
        text: parsed.vocabOverrides
          ? `成功恢复 ${count} 条背诵记录、${customCount} 条自定义词条${
              editedCount > 0 ? `与 ${editedCount} 条修改搭配` : ''
            }`
          : `成功恢复 ${count} 条背诵记录（旧版备份，保留本地自定义词表）`,
      });
      setPasteText('');
    } catch {
      setMessage({ type: 'err', text: '无法解析该备份内容，请确认是有效的 JSON 备份' });
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    applyImportText(text);
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-base font-bold text-slate-900">备份、词表与重置</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-sm">
          {message && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                message.type === 'ok'
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-rose-50 text-rose-700'
              }`}
            >
              {message.text}
            </div>
          )}

          {!isCloudSynced && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-indigo-100 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-900">
              <span>想让电脑与手机自动串起学习进度？可直接绑定云同步标识。</span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSync();
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 font-medium text-white hover:bg-indigo-700"
              >
                <Cloud className="h-3 w-3" />
                去配置
              </button>
            </div>
          )}

          <div>
            <p className="font-medium text-slate-800">1. 导出学习备份</p>
            <p className="mt-0.5 text-xs text-slate-500">
              备份包含当前背诵进度、自定义与已修改词条（向下兼容旧版进度备份）。
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700"
              >
                <Download className="h-3.5 w-3.5" />
                下载进度备份 (.json)
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Copy className="h-3.5 w-3.5" />
                复制 JSON
              </button>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <p className="font-medium text-slate-800">2. 导入恢复进度</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100">
                <Upload className="h-3.5 w-3.5" />
                选择备份文件
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </div>
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={3}
              placeholder="或者把备份 JSON 粘贴到这里..."
              className="mt-2.5 w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 font-mono text-xs text-slate-800 outline-none focus:border-indigo-400 focus:bg-white"
            />
            {pasteText.trim() && (
              <button
                type="button"
                onClick={() => applyImportText(pasteText)}
                className="mt-2 rounded-xl bg-slate-800 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-900"
              >
                从粘贴内容恢复
              </button>
            )}
          </div>

          <div className="border-t border-slate-100 pt-4">
            <p className="font-medium text-slate-800">3. 词表维护（当前共 {activePhrases.length} 词）</p>
            <p className="mt-0.5 text-xs text-slate-500">
              网页内增删或修改的词条会保存在本地；如需永久同步到 GitHub 仓库，可下载 <code className="rounded bg-slate-100 px-1">phrases.json</code> 并替换源码中的 <code className="rounded bg-slate-100 px-1">src/data/phrases.json</code>。
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onExportPhrases();
                  setMessage({ type: 'ok', text: '已导出当前完整词表 phrases.json' });
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                导出词表 (phrases.json)
              </button>

              {hasVocabChanges && !confirmVocabReset && (
                <button
                  type="button"
                  onClick={() => setConfirmVocabReset(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-800 hover:bg-amber-100"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  恢复默认词表
                </button>
              )}

              {hasVocabChanges && confirmVocabReset && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onResetVocab();
                      setConfirmVocabReset(false);
                      setMessage({
                        type: 'ok',
                        text: isCloudSynced ? '已恢复默认词表并同步到云端' : '已恢复默认词表',
                      });
                    }}
                    className="rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                  >
                    确认恢复默认词表
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmVocabReset(false)}
                    className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                  >
                    取消
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <p className="font-medium text-rose-700">4. 清空背诵进度</p>
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                重置全部 {activePhrases.length} 词为「未背」
              </button>
            ) : (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="text-xs text-rose-700">
                  {isCloudSynced
                    ? '确定清空所有已背记录吗？（将同时清空云端已同步记录）'
                    : '确定清空所有已背记录吗？'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onResetAll();
                    setConfirmReset(false);
                    setMessage({
                      type: 'ok',
                      text: isCloudSynced
                        ? `已重置全部 ${activePhrases.length} 词进度并更新云端`
                        : `已重置全部 ${activePhrases.length} 词进度`,
                    });
                  }}
                  className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  确认清空
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                >
                  取消
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

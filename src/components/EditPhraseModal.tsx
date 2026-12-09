import { useEffect, useId, useState } from 'react';
import { History, RotateCcw, X } from 'lucide-react';
import type { PhraseItem, WordProgress, WordStatus } from '../types';
import { isComposingKeyEvent } from '../utils/keyboard';
import { normalizeForComparison } from '../utils/matching';

interface EditPhraseModalProps {
  phrase: PhraseItem;
  originalPhrase: PhraseItem;
  isEdited: boolean;
  isBuiltIn: boolean;
  progress: WordProgress;
  categories: string[];
  onSave: (
    patch: { zh: string; en: string; category: string },
    options: { resetStatusToUnseen: boolean },
  ) => { ok: true } | { ok: false; error: string };
  onRevert: () => void;
  onClose: () => void;
}

const STATUS_LABELS: Record<WordStatus, string> = {
  unseen: '未背',
  passed: '已过',
  failed: '没过',
};

export function EditPhraseModal({
  phrase,
  originalPhrase,
  isEdited,
  isBuiltIn,
  progress,
  categories,
  onSave,
  onRevert,
  onClose,
}: EditPhraseModalProps) {
  const [zh, setZh] = useState(phrase.zh);
  const [en, setEn] = useState(phrase.en);
  const [category, setCategory] = useState(phrase.category);
  const [resetStatusToUnseen, setResetStatusToUnseen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const datalistId = useId();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isComposingKeyEvent(e)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const englishChanged = normalizeForComparison(en) !== normalizeForComparison(phrase.en);
  const inputsDifferFromOriginal =
    zh.trim() !== originalPhrase.zh ||
    en.trim() !== originalPhrase.en ||
    (category.trim() || phrase.category) !== originalPhrase.category;
  const showOriginalReference = isEdited || (isBuiltIn && inputsDifferFromOriginal);
  const hasHistory = progress.attempts > 0 || progress.status !== 'unseen';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanZh = zh.trim();
    const cleanEn = en.trim();
    const cleanCategory = category.trim() || phrase.category;

    if (!cleanZh || !cleanEn) {
      setError('中文和英文搭配不能为空');
      return;
    }

    const res = onSave(
      { zh: cleanZh, en: cleanEn, category: cleanCategory },
      { resetStatusToUnseen: englishChanged && resetStatusToUnseen },
    );

    if (!res.ok) {
      setError(res.error);
      return;
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-phrase-title"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-600">
              #{String(phrase.id).padStart(3, '0')}
            </span>
            <h3 id="edit-phrase-title" className="text-base font-bold text-slate-900">
              修改搭配
            </h3>
            {isEdited && (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">
                已改
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4 text-sm">
          {error && (
            <div className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="edit-phrase-zh" className="block text-xs font-medium text-slate-700">
              中文释义
            </label>
            <input
              id="edit-phrase-zh"
              type="text"
              value={zh}
              onChange={(e) => {
                setZh(e.target.value);
                if (error) setError(null);
              }}
              placeholder="输入中文释义..."
              autoFocus
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-400 focus:bg-white"
            />
          </div>

          <div>
            <label htmlFor="edit-phrase-en" className="block text-xs font-medium text-slate-700">
              英文搭配
            </label>
            <input
              id="edit-phrase-en"
              type="text"
              value={en}
              onChange={(e) => {
                setEn(e.target.value);
                if (error) setError(null);
              }}
              placeholder="输入英文搭配..."
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900 outline-none focus:border-indigo-400 focus:bg-white"
            />
          </div>

          <div>
            <label htmlFor="edit-phrase-category" className="block text-xs font-medium text-slate-700">
              所属主题
            </label>
            <input
              id="edit-phrase-category"
              type="text"
              list={datalistId}
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                if (error) setError(null);
              }}
              placeholder="输入或选择主题..."
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-400 focus:bg-white"
            />
            <datalist id={datalistId}>
              {categories.map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>
          </div>

          {showOriginalReference && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-700">
                  {isBuiltIn ? '原内置搭配' : '原自定义搭配'}
                </span>
                {isEdited && (
                  <button
                    type="button"
                    onClick={() => {
                      onRevert();
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 transition hover:bg-amber-100"
                  >
                    <RotateCcw className="h-3 w-3" />
                    恢复原搭配
                  </button>
                )}
              </div>
              <div className="mt-1.5 space-y-0.5 text-slate-600">
                <div>中文：{originalPhrase.zh}</div>
                <div>英文：{originalPhrase.en}</div>
              </div>
            </div>
          )}

          {hasHistory && (
            <div className="flex items-start gap-2 rounded-xl border border-indigo-100 bg-indigo-50/60 px-3.5 py-2.5 text-xs text-indigo-900">
              <History className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
              <span>
                当前状态：<strong>{STATUS_LABELS[progress.status]}</strong>（已练习{' '}
                {progress.attempts} 次）。修改或恢复搭配不会改动词条编号，背诵历史将完整保留并自动匹配云同步。
              </span>
            </div>
          )}

          {englishChanged && progress.status !== 'unseen' && (
            <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-amber-200/80 bg-amber-50/60 px-3.5 py-2.5 text-xs text-amber-950">
              <input
                type="checkbox"
                checked={resetStatusToUnseen}
                onChange={(e) => setResetStatusToUnseen(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-amber-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>
                已修改英文，顺便将状态重置为「未背」以便重新默写（历史练习次数仍保留）
              </span>
            </label>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              保存修改
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

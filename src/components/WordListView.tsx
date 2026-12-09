import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  PenLine,
  Pencil,
  Plus,
  Search,
  Trash2,
  Undo2,
  Upload,
  Volume2,
} from 'lucide-react';
import type { AccentMode, PhraseItem, ProgressMap, WordStatus } from '../types';
import { speakEnglish } from '../utils/speech';
import { getWordProgress } from '../utils/storage';
import { parseImportedPhrases } from '../utils/vocab';

interface WordListViewProps {
  phrases: PhraseItem[];
  customIds: Set<number>;
  editedIds: Set<number>;
  progressMap: ProgressMap;
  accent: AccentMode;
  deletedNotice: PhraseItem | null;
  onSetStatus: (id: number, status: WordStatus) => void;
  onPracticePhrase: (id: number) => void;
  onOpenEditPhrase: (id: number) => void;
  onAddPhrases: (items: Array<{ zh: string; en: string; category?: string }>) => {
    addedCount: number;
    skippedCount: number;
  };
  onDeletePhrase: (phrase: PhraseItem) => void;
  onUndoDelete: () => void;
  onDismissDeleteNotice: () => void;
  onExportPhrases: () => void;
}

const STATUS_FILTERS: Array<{ value: 'all' | WordStatus; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'unseen', label: '未背' },
  { value: 'failed', label: '没过' },
  { value: 'passed', label: '已过' },
];

export function WordListView({
  phrases,
  customIds,
  editedIds,
  progressMap,
  accent,
  deletedNotice,
  onSetStatus,
  onPracticePhrase,
  onOpenEditPhrase,
  onAddPhrases,
  onDeletePhrase,
  onUndoDelete,
  onDismissDeleteNotice,
  onExportPhrases,
}: WordListViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | WordStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [hideEnglish, setHideEnglish] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<number, boolean>>({});

  // Add / Batch Import panel state
  const [importOpen, setImportOpen] = useState(false);
  const [newZh, setNewZh] = useState('');
  const [newEn, setNewEn] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [batchText, setBatchText] = useState('');
  const [importFeedback, setImportFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );

  const categories = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const p of phrases) {
      if (!seen.has(p.category)) {
        seen.add(p.category);
        list.push(p.category);
      }
    }
    return list;
  }, [phrases]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return phrases.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      const status = getWordProgress(progressMap, p.id).status;
      if (statusFilter !== 'all' && status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(p.id).includes(q) ||
        p.zh.toLowerCase().includes(q) ||
        p.en.toLowerCase().includes(q)
      );
    });
  }, [phrases, progressMap, query, statusFilter, categoryFilter]);

  const toggleRevealSingle = (id: number) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSingleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const zh = newZh.trim();
    const en = newEn.trim();
    if (!zh || !en) {
      setImportFeedback({ type: 'err', text: '请同时填写中文和英文词组' });
      return;
    }
    const res = onAddPhrases([{ zh, en, category: newCategory.trim() || undefined }]);
    if (res.addedCount > 0) {
      setNewZh('');
      setNewEn('');
      setImportFeedback({ type: 'ok', text: `已添加新词「${zh}」` });
    } else {
      setImportFeedback({ type: 'err', text: '该词条已存在，未重复添加' });
    }
  };

  const applyBatchImport = (raw: string) => {
    try {
      const parsed = parseImportedPhrases(raw);
      if (parsed.length === 0) {
        setImportFeedback({
          type: 'err',
          text: '未识别到有效词条，请使用「中文 | 英文」格式或 JSON 数组',
        });
        return;
      }
      const res = onAddPhrases(parsed);
      setImportFeedback({
        type: 'ok',
        text: `成功导入 ${res.addedCount} 条新词${
          res.skippedCount > 0 ? `，跳过重复或无效 ${res.skippedCount} 条` : ''
        }`,
      });
      if (res.addedCount > 0) {
        setBatchText('');
      }
    } catch {
      setImportFeedback({
        type: 'err',
        text: '解析失败：请检查格式（支持每行「中文 | 英文」或 JSON 数组）',
      });
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    applyBatchImport(text);
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      {/* Search, Filters & Vocab Maintenance Toolbar */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm sm:p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索序号、中文或英文..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-indigo-400 focus:bg-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="按主题筛选词表"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-indigo-400 focus:bg-white sm:text-sm"
            >
              <option value="all">全部主题 ({phrases.length})</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                setHideEnglish((v) => !v);
                setRevealedIds({});
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition sm:text-sm ${
                hideEnglish
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {hideEnglish ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              {hideEnglish ? '已隐藏英文' : '隐藏英文自测'}
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_FILTERS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setStatusFilter(opt.value)}
                className={`rounded-xl px-3 py-1 text-xs font-medium transition sm:text-sm ${
                  statusFilter === opt.value
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                {opt.label}
              </button>
            ))}
            <span className="ml-1 text-xs text-slate-500">共 {filtered.length} 条</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setImportOpen((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                importOpen
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                  : 'border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100'
              }`}
            >
              <Plus className="h-3.5 w-3.5" />
              新增 / 导入词
              {importOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={onExportPhrases}
              title="下载当前完整词表 phrases.json，可直接替换源码 src/data/phrases.json"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              导出 phrases.json
            </button>
          </div>
        </div>

        {/* Collapsible Add & Batch Import Panel */}
        {importOpen && (
          <div className="mt-3 space-y-4 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3.5 sm:p-4">
            {importFeedback && (
              <div
                className={`rounded-lg px-3 py-2 text-xs font-medium ${
                  importFeedback.type === 'ok'
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-rose-50 text-rose-700'
                }`}
              >
                {importFeedback.text}
              </div>
            )}

            <form onSubmit={handleSingleAdd} className="space-y-2">
              <div className="text-xs font-semibold text-slate-700">快速新增 1 个词条</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  value={newZh}
                  onChange={(e) => setNewZh(e.target.value)}
                  placeholder="中文，如：新质生产力"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-400"
                />
                <input
                  type="text"
                  value={newEn}
                  onChange={(e) => setNewEn(e.target.value)}
                  placeholder="英文，如：new quality productive forces"
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-400"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    placeholder="主题（可选）"
                    className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-400"
                  />
                  <button
                    type="submit"
                    className="shrink-0 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    添加
                  </button>
                </div>
              </div>
            </form>

            <div className="border-t border-indigo-100/80 pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  批量导入（每行一条：<code className="rounded bg-white px-1">中文 | 英文</code>，或粘贴 JSON）
                </span>
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50">
                  <Upload className="h-3.5 w-3.5" />
                  导入 .json / .csv / .txt
                  <input
                    type="file"
                    accept=".json,.csv,.txt,application/json,text/plain,text/csv"
                    onChange={handleFileImport}
                    className="hidden"
                  />
                </label>
              </div>
              <textarea
                value={batchText}
                onChange={(e) => setBatchText(e.target.value)}
                rows={3}
                placeholder={'示例：\n碳中和 | carbon neutrality\n高质量发展 | high-quality development | 经济改革'}
                className="mt-2 w-full rounded-xl border border-slate-200 bg-white p-2.5 font-mono text-xs text-slate-800 outline-none focus:border-indigo-400"
              />
              {batchText.trim() && (
                <button
                  type="button"
                  onClick={() => applyBatchImport(batchText)}
                  className="mt-2 rounded-xl bg-slate-800 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-900"
                >
                  开始批量导入
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Undo Delete Banner */}
      {deletedNotice && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
          <span>已从当前词表删除「{deletedNotice.zh}」</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onUndoDelete}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-700"
            >
              <Undo2 className="h-3.5 w-3.5" />
              撤销删除
            </button>
            <button
              type="button"
              onClick={onDismissDeleteNotice}
              className="text-amber-700 hover:text-amber-900"
            >
              关闭
            </button>
          </div>
        </div>
      )}

      {/* Phrase Rows */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">没有符合条件的词组</div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filtered.map((item) => {
              const prog = getWordProgress(progressMap, item.id);
              const masked = hideEnglish && !revealedIds[item.id];
              const isCustom = customIds.has(item.id);
              const isEdited = editedIds.has(item.id);
              return (
                <li
                  key={item.id}
                  className="flex flex-col gap-2.5 px-4 py-3 transition hover:bg-slate-50/70 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-400">
                        #{String(item.id).padStart(3, '0')}
                      </span>
                      <span className="font-semibold text-slate-900">{item.zh}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">
                        {item.category}
                      </span>
                      {isCustom && (
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-600">
                          自定义
                        </span>
                      )}
                      {isEdited && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">
                          已改
                        </span>
                      )}
                    </div>

                    <div className="mt-1 flex items-center gap-2">
                      {masked ? (
                        <button
                          type="button"
                          onClick={() => toggleRevealSingle(item.id)}
                          className="rounded-md bg-slate-100 px-2.5 py-0.5 text-xs text-slate-500 hover:bg-slate-200"
                        >
                          点击查看英文
                        </button>
                      ) : (
                        <span
                          onClick={() => hideEnglish && toggleRevealSingle(item.id)}
                          className={`text-sm font-medium text-indigo-700 ${
                            hideEnglish ? 'cursor-pointer' : ''
                          }`}
                        >
                          {item.en}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => speakEnglish(item.en, accent)}
                        title="朗读"
                        className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 sm:justify-end">
                    <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-xs">
                      {(['unseen', 'failed', 'passed'] as WordStatus[]).map((st) => {
                        const active = prog.status === st;
                        const label = st === 'unseen' ? '未背' : st === 'failed' ? '没过' : '已过';
                        const activeCls =
                          st === 'passed'
                            ? 'bg-emerald-600 text-white'
                            : st === 'failed'
                              ? 'bg-rose-600 text-white'
                              : 'bg-slate-700 text-white';
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => onSetStatus(item.id, st)}
                            className={`rounded-lg px-2.5 py-1 font-medium transition ${
                              active ? activeCls : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => onPracticePhrase(item.id)}
                      className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100"
                    >
                      <PenLine className="h-3.5 w-3.5" />
                      去默写
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenEditPhrase(item.id)}
                      title="修改搭配"
                      aria-label={`编辑 ${item.zh}`}
                      className="rounded-xl border border-transparent p-1.5 text-slate-400 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-600"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeletePhrase(item)}
                      title="删除该词条"
                      aria-label={`删除 ${item.zh}`}
                      className="rounded-xl border border-transparent p-1.5 text-slate-400 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

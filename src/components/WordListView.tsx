import { useMemo, useState } from 'react';
import { Eye, EyeOff, PenLine, Search, Volume2 } from 'lucide-react';
import { CATEGORIES } from '../data/phrases';
import type { AccentMode, PhraseItem, ProgressMap, WordStatus } from '../types';
import { speakEnglish } from '../utils/speech';
import { getWordProgress } from '../utils/storage';

interface WordListViewProps {
  phrases: PhraseItem[];
  progressMap: ProgressMap;
  accent: AccentMode;
  onSetStatus: (id: number, status: WordStatus) => void;
  onPracticePhrase: (id: number) => void;
}

const STATUS_FILTERS: Array<{ value: 'all' | WordStatus; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'unseen', label: '未背' },
  { value: 'failed', label: '没过' },
  { value: 'passed', label: '已过' },
];

export function WordListView({
  phrases,
  progressMap,
  accent,
  onSetStatus,
  onPracticePhrase,
}: WordListViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | WordStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [hideEnglish, setHideEnglish] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<number, boolean>>({});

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

  return (
    <div className="space-y-4">
      {/* Search & Filters */}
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
              <option value="all">全部主题</option>
              {CATEGORIES.map((cat) => (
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
          </div>
          <span className="text-xs text-slate-500">共 {filtered.length} 条</span>
        </div>
      </section>

      {/* Phrase Rows */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">没有符合条件的词组</div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filtered.map((item) => {
              const prog = getWordProgress(progressMap, item.id);
              const masked = hideEnglish && !revealedIds[item.id];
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

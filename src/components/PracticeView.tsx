import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  HelpCircle,
  Lightbulb,
  Pencil,
  RotateCcw,
  Shuffle,
  SkipForward,
  Volume2,
  XCircle,
} from 'lucide-react';
import type {
  AccentMode,
  OrderMode,
  OutcomeType,
  PhraseItem,
  PracticeScope,
  ProgressMap,
  WordStatus,
} from '../types';
import { isComposingKeyEvent, shouldAdvanceOnGlobalEnter } from '../utils/keyboard';
import { comparePhraseWords, generateHint, isAnswerCorrect } from '../utils/matching';
import { speakEnglish, stopSpeaking } from '../utils/speech';
import { getWordProgress } from '../utils/storage';

interface PracticeViewProps {
  phrases: PhraseItem[];
  editedIds: Set<number>;
  progressMap: ProgressMap;
  scope: PracticeScope;
  category: string;
  order: OrderMode;
  accent: AccentMode;
  focusPhraseId: number | null;
  modalOpen: boolean;
  onClearFocusPhrase: () => void;
  onChangeScope: (scope: PracticeScope) => void;
  onChangeCategory: (category: string) => void;
  onChangeOrder: (order: OrderMode) => void;
  onRecordOutcome: (id: number, outcome: OutcomeType, usedHint: boolean) => void;
  onOpenEditPhrase: (id: number) => void;
}

const SCOPE_OPTIONS: Array<{ value: PracticeScope; label: string }> = [
  { value: 'unseen', label: '未背' },
  { value: 'failed', label: '没过 (错题)' },
  { value: 'unseen_and_failed', label: '未背 + 没过' },
  { value: 'passed', label: '已过 (复习)' },
  { value: 'all', label: '全部' },
];

const STATUS_BADGE: Record<WordStatus, { label: string; className: string }> = {
  unseen: { label: '未背', className: 'bg-slate-100 text-slate-600' },
  passed: { label: '已过', className: 'bg-emerald-100 text-emerald-700' },
  failed: { label: '没过', className: 'bg-rose-100 text-rose-700' },
};

function matchesScope(status: WordStatus, scope: PracticeScope): boolean {
  if (scope === 'all') return true;
  if (scope === 'unseen_and_failed') return status === 'unseen' || status === 'failed';
  return status === scope;
}

function shuffleIds(ids: number[]): number[] {
  const copy = [...ids];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function PracticeView({
  phrases,
  editedIds,
  progressMap,
  scope,
  category,
  order,
  accent,
  focusPhraseId,
  modalOpen,
  onClearFocusPhrase,
  onChangeScope,
  onChangeCategory,
  onChangeOrder,
  onRecordOutcome,
  onOpenEditPhrase,
}: PracticeViewProps) {
  const phraseById = useMemo(() => {
    const map = new Map<number, PhraseItem>();
    for (const p of phrases) map.set(p.id, p);
    return map;
  }, [phrases]);

  const phraseIdsSignature = useMemo(() => phrases.map((p) => p.id).join(','), [phrases]);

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

  // Keep a stable queue snapshot for the current round so grading a phrase
  // doesn't immediately vanish the card before the user finishes viewing feedback.
  const [queue, setQueue] = useState<number[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [roundFinished, setRoundFinished] = useState(false);
  const [roundNonce, setRoundNonce] = useState(0);

  // Per-card interaction state
  const [phase, setPhase] = useState<'answering' | 'revealed'>('answering');
  const [inputValue, setInputValue] = useState('');
  const [submittedInput, setSubmittedInput] = useState('');
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2>(0);
  const [outcome, setOutcome] = useState<OutcomeType | null>(null);
  const [copyInput, setCopyInput] = useState('');
  const [copyErrorNote, setCopyErrorNote] = useState(false);

  const mainInputRef = useRef<HTMLInputElement>(null);
  const copyInputRef = useRef<HTMLInputElement>(null);
  const lastSubmitKeyEventRef = useRef<KeyboardEvent | null>(null);
  const handleNextRef = useRef<() => void>(() => {});
  const latestProgressRef = useRef(progressMap);
  latestProgressRef.current = progressMap;
  const latestPhrasesRef = useRef(phrases);
  latestPhrasesRef.current = phrases;
  const latestPhraseByIdRef = useRef(phraseById);
  latestPhraseByIdRef.current = phraseById;

  const resetCardState = () => {
    stopSpeaking();
    lastSubmitKeyEventRef.current = null;
    setPhase('answering');
    setInputValue('');
    setSubmittedInput('');
    setHintLevel(0);
    setOutcome(null);
    setCopyInput('');
    setCopyErrorNote(false);
  };

  useEffect(() => () => stopSpeaking(), []);

  // Rebuild queue whenever filter settings, roundNonce, focusPhraseId, or phrase ID set changes.
  // In-place text edits keep the same IDs and update currentPhrase live without resetting the round.
  useEffect(() => {
    const map = latestProgressRef.current;
    const filteredIds = latestPhrasesRef.current
      .filter((p) => {
        if (category !== 'all' && p.category !== category) return false;
        const status = getWordProgress(map, p.id).status;
        return matchesScope(status, scope);
      })
      .map((p) => p.id);

    let nextQueue = order === 'random' ? shuffleIds(filteredIds) : filteredIds;

    if (focusPhraseId !== null && latestPhraseByIdRef.current.has(focusPhraseId)) {
      nextQueue = [focusPhraseId, ...nextQueue.filter((id) => id !== focusPhraseId)];
      onClearFocusPhrase();
    }

    setQueue(nextQueue);
    setCurrentIndex(0);
    setRoundFinished(false);
    resetCardState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, category, order, roundNonce, focusPhraseId, phraseIdsSignature]);

  const currentPhrase = !roundFinished && queue[currentIndex] !== undefined
    ? phraseById.get(queue[currentIndex]) ?? null
    : null;

  // Auto-focus answer input when moving to a new card
  useEffect(() => {
    if (phase === 'answering' && currentPhrase) {
      const timer = window.setTimeout(() => {
        mainInputRef.current?.focus();
      }, 20);
      return () => window.clearTimeout(timer);
    }
  }, [phase, currentPhrase?.id]);

  // Global Enter shortcut in revealed state (when focus is not on an interactive element or modal)
  useEffect(() => {
    if (phase !== 'revealed' || !currentPhrase || modalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        !shouldAdvanceOnGlobalEnter(e, {
          lastSubmitEvent: lastSubmitKeyEventRef.current,
          activeElement: document.activeElement as HTMLElement | null,
        })
      ) {
        return;
      }
      e.preventDefault();
      handleNextRef.current();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [phase, currentPhrase?.id, modalOpen]);

  const handleTriggerHint = () => {
    if (phase !== 'answering' || !currentPhrase) return;
    setHintLevel((prev) => (prev === 0 ? 1 : prev === 1 ? 2 : 2));
    mainInputRef.current?.focus();
  };

  const handleSubmitAnswer = () => {
    if (phase !== 'answering' || !currentPhrase) return;
    const trimmed = inputValue.trim();
    if (!trimmed) return;

    const correct = isAnswerCorrect(trimmed, currentPhrase.en);
    const usedHint = hintLevel > 0;
    const nextOutcome: OutcomeType = correct
      ? usedHint
        ? 'pass_with_hint'
        : 'pass'
      : 'fail';

    setSubmittedInput(trimmed);
    setOutcome(nextOutcome);
    setPhase('revealed');
    onRecordOutcome(currentPhrase.id, nextOutcome, usedHint);
    speakEnglish(currentPhrase.en, accent);
  };

  const handleSkip = () => {
    if (phase !== 'answering' || !currentPhrase) return;
    const usedHint = hintLevel > 0;
    setSubmittedInput('');
    setOutcome('skip');
    setPhase('revealed');
    onRecordOutcome(currentPhrase.id, 'skip', usedHint);
    speakEnglish(currentPhrase.en, accent);
  };

  const handleNext = () => {
    if (currentIndex + 1 < queue.length) {
      setCurrentIndex((prev) => prev + 1);
      resetCardState();
    } else {
      setRoundFinished(true);
      resetCardState();
    }
  };
  handleNextRef.current = handleNext;

  const handleCopyKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (isComposingKeyEvent({ isComposing: e.nativeEvent.isComposing, keyCode: e.keyCode })) {
      return;
    }
    if (e.key !== 'Enter' || !currentPhrase) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    const trimmed = copyInput.trim();
    if (!trimmed || isAnswerCorrect(trimmed, currentPhrase.en)) {
      handleNext();
    } else {
      setCopyErrorNote(true);
    }
  };

  const scopeCounts = useMemo(() => {
    const counts: Record<PracticeScope, number> = {
      unseen: 0,
      failed: 0,
      unseen_and_failed: 0,
      passed: 0,
      all: 0,
    };
    for (const p of phrases) {
      if (category !== 'all' && p.category !== category) continue;
      const status = getWordProgress(progressMap, p.id).status;
      counts.all++;
      if (status === 'unseen') {
        counts.unseen++;
        counts.unseen_and_failed++;
      } else if (status === 'failed') {
        counts.failed++;
        counts.unseen_and_failed++;
      } else {
        counts.passed++;
      }
    }
    return counts;
  }, [phrases, progressMap, category]);

  const comparison = useMemo(() => {
    if (phase !== 'revealed' || !currentPhrase || outcome === 'skip' || !submittedInput) {
      return null;
    }
    return comparePhraseWords(submittedInput, currentPhrase.en);
  }, [phase, outcome, submittedInput, currentPhrase]);

  const copyMatched = currentPhrase ? isAnswerCorrect(copyInput, currentPhrase.en) : false;
  const currentProgress = currentPhrase ? getWordProgress(progressMap, currentPhrase.id) : null;

  return (
    <div className="space-y-4">
      {/* Filter Controls */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm sm:p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {SCOPE_OPTIONS.map((opt) => {
            const active = scope === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChangeScope(opt.value)}
                className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium transition sm:text-sm ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                <span>{opt.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[11px] ${
                    active ? 'bg-indigo-500 text-white' : 'bg-white/80 text-slate-500'
                  }`}
                >
                  {scopeCounts[opt.value]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={category}
              onChange={(e) => onChangeCategory(e.target.value)}
              aria-label="按主题筛选"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-indigo-400 focus:bg-white sm:text-sm"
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
              onClick={() => onChangeOrder(order === 'sequential' ? 'random' : 'sequential')}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition sm:text-sm ${
                order === 'random'
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Shuffle className="h-3.5 w-3.5" />
              {order === 'random' ? '随机乱序' : '顺序刷词'}
            </button>

            {order === 'random' && queue.length > 1 && (
              <button
                type="button"
                onClick={() => setRoundNonce((n) => n + 1)}
                title="重新洗牌"
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                洗牌
              </button>
            )}
          </div>

          {queue.length > 0 && !roundFinished && (
            <div className="text-xs font-medium text-slate-500 sm:text-sm">
              本轮第 <span className="font-bold text-slate-800">{currentIndex + 1}</span> / {queue.length} 个
            </div>
          )}
        </div>
      </section>

      {/* Main Card or Empty/Complete State */}
      {!currentPhrase ? (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center shadow-sm sm:p-10">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900">
            {roundFinished ? '这一轮已经刷完啦！' : '当前筛选下没有待背词组'}
          </h2>
          <p className="mt-1.5 text-sm text-slate-500">
            {scope === 'failed'
              ? '错题都过了一遍，再按当前筛选刷新看看还剩多少，或切换到其他分组继续。'
              : '你可以刷新本轮，或者切换到「未背」「没过」继续巩固。'}
          </p>

          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setRoundNonce((n) => n + 1)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-indigo-700"
            >
              <RotateCcw className="h-4 w-4" />
              重新拉取当前列表
            </button>
            {scope !== 'failed' && (
              <button
                type="button"
                onClick={() => onChangeScope('failed')}
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-700 transition hover:bg-rose-100"
              >
                去刷「没过」错题
              </button>
            )}
            {scope !== 'unseen' && (
              <button
                type="button"
                onClick={() => onChangeScope('unseen')}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                去刷「未背」新词
              </button>
            )}
          </div>
        </section>
      ) : (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-7">
          {/* Card Meta Header */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-600">
                #{String(currentPhrase.id).padStart(3, '0')}
              </span>
              <span className="rounded-lg bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                {currentPhrase.category}
              </span>
              {editedIds.has(currentPhrase.id) && (
                <span className="rounded-lg bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                  已改
                </span>
              )}
              {currentProgress && (
                <span
                  className={`rounded-lg px-2 py-0.5 text-xs font-medium ${
                    STATUS_BADGE[currentProgress.status].className
                  }`}
                >
                  {STATUS_BADGE[currentProgress.status].label}
                </span>
              )}
            </div>

            <button
              type="button"
              disabled={phase === 'answering'}
              onClick={() => speakEnglish(currentPhrase.en, accent)}
              title={phase === 'answering' ? '揭示答案后可朗读' : '朗读英文'}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Volume2 className="h-3.5 w-3.5" />
              朗读
            </button>
          </div>

          {/* Chinese Prompt */}
          <div className="my-7 text-center sm:my-9">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
              请写出对应的英文表达
            </p>
            <h2 className="mt-2.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              {currentPhrase.zh}
            </h2>
          </div>

          {/* Hint Box */}
          {hintLevel > 0 && (
            <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                  <Lightbulb className="h-3.5 w-3.5" />
                  {hintLevel === 1 ? '首字母提示' : '进阶提示（前两字母）'}
                </span>
                <span className="text-[11px] text-amber-700">
                  严格模式：提示后拼对仍归入「没过」
                </span>
              </div>
              <p className="mt-2 break-words font-mono text-base font-medium tracking-wider text-amber-950 sm:text-lg">
                {generateHint(currentPhrase.en, hintLevel === 2 ? 2 : 1)}
              </p>
            </div>
          )}

          {/* Answering Phase */}
          {phase === 'answering' ? (
            <div className="space-y-4">
              <div>
                <input
                  ref={mainInputRef}
                  type="text"
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (isComposingKeyEvent({ isComposing: e.nativeEvent.isComposing, keyCode: e.keyCode })) {
                      return;
                    }
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.stopPropagation();
                      if (e.repeat) return;
                      lastSubmitKeyEventRef.current = e.nativeEvent;
                      handleSubmitAnswer();
                    } else if (e.key === 'Tab') {
                      e.preventDefault();
                      handleTriggerHint();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      if (e.repeat) return;
                      handleSkip();
                    }
                  }}
                  placeholder="输入英文词组..."
                  autoComplete="off"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  className="w-full rounded-xl border-2 border-slate-200 bg-slate-50/60 px-4 py-3.5 text-base font-medium text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white sm:text-lg"
                />
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={hintLevel >= 2}
                    onClick={handleTriggerHint}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm font-medium text-amber-800 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
                  >
                    <Lightbulb className="h-4 w-4" />
                    {hintLevel === 0 ? '首字母提示' : hintLevel === 1 ? '再多提示一点' : '已显示最多提示'}
                  </button>

                  <button
                    type="button"
                    onClick={handleSkip}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-2.5 text-sm font-medium text-rose-700 transition hover:bg-rose-100 sm:flex-none"
                  >
                    <SkipForward className="h-4 w-4" />
                    不会 / 跳过
                  </button>
                </div>

                <button
                  type="button"
                  disabled={!inputValue.trim()}
                  onClick={handleSubmitAnswer}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  检查答案
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>

              <p className="hidden text-center text-xs text-slate-400 sm:block">
                快捷键：<kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-600">Enter</kbd> 检查答案 ·{' '}
                <kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-600">Tab</kbd> 首字母提示 ·{' '}
                <kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-600">Esc</kbd> 不会跳过
              </p>
            </div>
          ) : (
            /* Revealed / Feedback Phase */
            <div className="space-y-4">
              {/* Outcome Banner */}
              {outcome === 'pass' && (
                <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-800">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                  <div className="text-sm font-medium">回答正确！已记入「已过」</div>
                </div>
              )}

              {outcome === 'pass_with_hint' && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                  <div className="text-sm font-medium">
                    拼写正确！但因使用了提示，按严格模式已归入「没过」，下次独立默写正确即可过关。
                  </div>
                </div>
              )}

              {outcome === 'fail' && (
                <div className="flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-rose-900">
                  <XCircle className="h-5 w-5 shrink-0 text-rose-600" />
                  <div className="text-sm font-medium">拼写有误，已归入「没过」</div>
                </div>
              )}

              {outcome === 'skip' && (
                <div className="flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-rose-800">
                  <HelpCircle className="h-5 w-5 shrink-0 text-rose-600" />
                  <div className="text-sm font-medium">已标记为「没过」，看看正确答案吧</div>
                </div>
              )}

              {/* Word-by-Word Comparison Card (shown whenever user submitted an answer) */}
              {comparison && (
                <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                    <span className="text-xs font-semibold text-slate-700">逐词对比</span>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
                      {comparison.wrongCount === 0 &&
                      comparison.missingCount === 0 &&
                      comparison.extraCount === 0 ? (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-700">
                          全部 {comparison.correctCount} 词拼写一致
                        </span>
                      ) : (
                        <>
                          {comparison.correctCount > 0 && (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-700">
                              对 {comparison.correctCount} 词
                            </span>
                          )}
                          {comparison.wrongCount > 0 && (
                            <span className="rounded-full bg-rose-100 px-2 py-0.5 text-rose-700">
                              错 {comparison.wrongCount} 词
                            </span>
                          )}
                          {comparison.missingCount > 0 && (
                            <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-indigo-700">
                              漏 {comparison.missingCount} 词
                            </span>
                          )}
                          {comparison.extraCount > 0 && (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">
                              多写 {comparison.extraCount} 词
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {/* Row 1: User's input */}
                  <div>
                    <div className="mb-1.5 text-xs font-medium text-slate-500">你的输入</div>
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-sm">
                      {comparison.userTokens.map((tok, idx) => {
                        if (tok.status === 'correct') {
                          return (
                            <span
                              key={idx}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-emerald-700"
                            >
                              <span className="text-[11px]">✓</span>
                              {tok.text}
                            </span>
                          );
                        }
                        if (tok.status === 'wrong') {
                          return (
                            <span
                              key={idx}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-100 px-2 py-1 font-semibold text-rose-800"
                            >
                              <span className="text-[11px]">✗</span>
                              <span className="line-through">{tok.text}</span>
                            </span>
                          );
                        }
                        return (
                          <span
                            key={idx}
                            className="inline-flex items-center gap-1 rounded-lg border border-dashed border-rose-300 bg-rose-50 px-2 py-1 text-rose-700"
                          >
                            +{tok.text}
                            <span className="rounded bg-rose-200/70 px-1 text-[10px]">多写</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  {/* Row 2: Expected answer word-by-word */}
                  <div>
                    <div className="mb-1.5 text-xs font-medium text-slate-500">
                      标准答案（重点看标红/漏写词）
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-sm">
                      {comparison.expectedTokens.map((tok, idx) => {
                        if (tok.status === 'correct') {
                          return (
                            <span
                              key={idx}
                              className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-emerald-700"
                            >
                              {tok.text}
                            </span>
                          );
                        }
                        if (tok.status === 'wrong') {
                          return (
                            <span
                              key={idx}
                              className="rounded-lg border-2 border-amber-400 bg-amber-100 px-2 py-1 font-bold text-amber-950"
                              title="该词与你的输入不同，建议重点记忆"
                            >
                              {tok.text}
                            </span>
                          );
                        }
                        return (
                          <span
                            key={idx}
                            className="inline-flex items-center gap-1 rounded-lg border border-dashed border-indigo-300 bg-indigo-50 px-2 py-1 font-semibold text-indigo-800"
                          >
                            {tok.text}
                            <span className="rounded bg-indigo-200/70 px-1 text-[10px]">漏写</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Complete Standard Answer Box — ALWAYS shown regardless of pass/fail/skip */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5">
                <div>
                  <div className="text-xs font-medium text-slate-500">完整标准答案</div>
                  <div className="mt-0.5 text-lg font-bold tracking-wide text-slate-900 sm:text-xl">
                    {currentPhrase.en}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenEditPhrase(currentPhrase.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-slate-100"
                  >
                    <Pencil className="h-3.5 w-3.5 text-slate-500" />
                    修改搭配
                  </button>
                  <button
                    type="button"
                    onClick={() => speakEnglish(currentPhrase.en, accent)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-slate-100"
                  >
                    <Volume2 className="h-4 w-4 text-indigo-600" />
                    朗读发音
                  </button>
                </div>
              </div>

              {/* Optional Copy-Practice Input for Failed/Skipped */}
              {(outcome === 'skip' || outcome === 'fail') && (
                <div className="rounded-xl border border-slate-200/80 bg-white p-3.5">
                  <label className="block text-xs font-medium text-slate-600">
                    可选：照着拼写一遍加深印象（不强制，直接点「下一个」或按 Enter 跳过）
                  </label>
                  <input
                    ref={copyInputRef}
                    type="text"
                    value={copyInput}
                    onChange={(e) => {
                      setCopyInput(e.target.value);
                      if (copyErrorNote) setCopyErrorNote(false);
                    }}
                    onKeyDown={handleCopyKeyDown}
                    placeholder={`照着输入：${currentPhrase.en}`}
                    autoComplete="off"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    className={`mt-2 w-full rounded-xl border px-3.5 py-2.5 text-sm font-medium outline-none transition ${
                      copyMatched
                        ? 'border-emerald-400 bg-emerald-50/50 text-emerald-900'
                        : 'border-slate-200 bg-slate-50/60 text-slate-900 focus:border-indigo-400 focus:bg-white'
                    }`}
                  />
                  {copyMatched && (
                    <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      拼对啦！按 Enter 或点「下一个」继续
                    </p>
                  )}
                  {!copyMatched && copyErrorNote && (
                    <p className="mt-1.5 text-xs text-rose-600">
                      还差一点点，可以对照上方答案修改，或直接点「下一个」跳过。
                    </p>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-1">
                <span className="hidden text-xs text-slate-400 sm:inline">
                  <kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-600">Enter</kbd>{' '}
                  {currentIndex + 1 < queue.length ? '进入下一个' : '完成本轮'}
                </span>
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 sm:w-auto"
                >
                  {currentIndex + 1 < queue.length ? '下一个' : '完成本轮'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Cloud, X } from 'lucide-react';
import { BackupModal } from './components/BackupModal';
import { EditPhraseModal } from './components/EditPhraseModal';
import { PracticeView } from './components/PracticeView';
import { StatsBar, type ActiveTab } from './components/StatsBar';
import { SyncModal } from './components/SyncModal';
import { WordListView } from './components/WordListView';
import { PHRASES } from './data/phrases';
import type {
  AccentMode,
  OrderMode,
  OutcomeType,
  PhraseItem,
  PracticeScope,
  ProgressMap,
  SyncConfig,
  SyncSnapshotV2,
  SyncStatus,
  VocabOverrides,
  WordStatus,
} from './types';
import {
  getStats,
  loadProgress,
  recordOutcome,
  saveProgress,
  setWordStatus,
} from './utils/storage';
import {
  CloudflareWorkerSyncAdapter,
  deriveSyncKey,
  loadLastSyncedAt,
  loadSyncConfig,
  parseBindHash,
  saveLastSyncedAt,
  saveSyncConfig,
} from './utils/sync';
import { areSnapshotsContentEqual, mergeSnapshots } from './utils/syncMerge';
import {
  addPhrasesToOverrides,
  createEmptyVocabOverrides,
  deletePhraseFromOverrides,
  editPhraseInOverrides,
  exportPhrasesJson,
  getActivePhrases,
  getEditedPhraseIds,
  getOriginalPhraseMap,
  hasActiveVocabChanges,
  loadVocabOverrides,
  revertPhraseEditInOverrides,
  saveVocabOverrides,
} from './utils/vocab';
import { getWordProgress } from './utils/storage';

type SyncMode = 'merge' | 'force_pull' | 'force_push';

function pickQueuedSyncMode(current: SyncMode | null, incoming: SyncMode): SyncMode {
  if (current === 'force_push' || incoming === 'force_push') return 'force_push';
  if (current === 'force_pull' || incoming === 'force_pull') return 'force_pull';
  return 'merge';
}

export function App() {
  const [progressMap, setProgressMap] = useState<ProgressMap>(() => loadProgress());
  const [vocabOverrides, setVocabOverrides] = useState<VocabOverrides>(() => loadVocabOverrides());
  const [lastVocabUndo, setLastVocabUndo] = useState<{
    overrides: VocabOverrides;
    phrase: PhraseItem;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('practice');
  const [scope, setScope] = useState<PracticeScope>('unseen_and_failed');
  const [category, setCategory] = useState<string>('all');
  const [order, setOrder] = useState<OrderMode>('sequential');
  const [accent, setAccent] = useState<AccentMode>('en-US');
  const [focusPhraseId, setFocusPhraseId] = useState<number | null>(null);
  const [editingPhraseId, setEditingPhraseId] = useState<number | null>(null);
  const [backupOpen, setBackupOpen] = useState(false);

  const [syncConfig, setSyncConfig] = useState<SyncConfig | null>(() => loadSyncConfig());
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() =>
    loadSyncConfig() ? 'idle' : 'local',
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(() => loadLastSyncedAt());
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [pendingBindConfig, setPendingBindConfig] = useState<SyncConfig | null>(null);
  const [localMutationVersion, setLocalMutationVersion] = useState(0);

  const progressRef = useRef(progressMap);
  const vocabRef = useRef(vocabOverrides);
  const syncConfigRef = useRef(syncConfig);
  const syncStatusRef = useRef(syncStatus);
  const lastSyncedAtRef = useRef(lastSyncedAt);
  const localUpdatedAtRef = useRef(Date.now());
  const syncInFlightRef = useRef(false);
  const queuedSyncRef = useRef<SyncMode | null>(null);
  const lastSyncedMutationRef = useRef(0);
  const mutationVersionRef = useRef(0);

  progressRef.current = progressMap;
  vocabRef.current = vocabOverrides;
  syncConfigRef.current = syncConfig;
  syncStatusRef.current = syncStatus;
  lastSyncedAtRef.current = lastSyncedAt;

  useEffect(() => {
    saveProgress(progressMap);
  }, [progressMap]);

  useEffect(() => {
    saveVocabOverrides(vocabOverrides);
  }, [vocabOverrides]);

  const activePhrases = useMemo(
    () => getActivePhrases(PHRASES, vocabOverrides),
    [vocabOverrides],
  );

  const baseIds = useMemo(() => new Set(PHRASES.map((p) => p.id)), []);

  const customIds = useMemo(
    () => new Set(vocabOverrides.added.map((p) => p.id)),
    [vocabOverrides.added],
  );

  const originalPhraseById = useMemo(
    () => getOriginalPhraseMap(PHRASES, vocabOverrides),
    [vocabOverrides],
  );

  const editedIds = useMemo(
    () => getEditedPhraseIds(PHRASES, vocabOverrides),
    [vocabOverrides],
  );

  const allCategories = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const p of activePhrases) {
      if (!seen.has(p.category)) {
        seen.add(p.category);
        list.push(p.category);
      }
    }
    return list;
  }, [activePhrases]);

  const hasVocabChanges = useMemo(
    () => hasActiveVocabChanges(PHRASES, vocabOverrides),
    [vocabOverrides],
  );

  const stats = useMemo(() => getStats(activePhrases, progressMap), [activePhrases, progressMap]);

  const markLocalMutation = useCallback(() => {
    localUpdatedAtRef.current = Date.now();
    mutationVersionRef.current += 1;
    setLocalMutationVersion(mutationVersionRef.current);
  }, []);

  const applySnapshotState = useCallback((progress: ProgressMap, overrides: VocabOverrides, updatedAt: number) => {
    progressRef.current = progress;
    vocabRef.current = overrides;
    localUpdatedAtRef.current = updatedAt;
    setProgressMap(progress);
    setVocabOverrides(overrides);
    setLastVocabUndo(null);
  }, []);

  const performSync = useCallback(
    async (mode: SyncMode, overrideConfig?: SyncConfig): Promise<void> => {
      const config = overrideConfig ?? syncConfigRef.current;
      if (!config) return;

      if (syncInFlightRef.current) {
        queuedSyncRef.current = pickQueuedSyncMode(queuedSyncRef.current, mode);
        return;
      }

      syncInFlightRef.current = true;
      setSyncStatus('syncing');
      setSyncError(null);

      try {
        const syncKey = await deriveSyncKey(config.accountId, config.passphrase);
        const adapter = new CloudflareWorkerSyncAdapter(config.endpoint);
        const mutationAtStart = mutationVersionRef.current;

        const buildLocalSnapshot = (): SyncSnapshotV2 => ({
          version: 2,
          updatedAt: localUpdatedAtRef.current,
          progress: progressRef.current,
          vocabOverrides: vocabRef.current,
        });

        if (mode === 'force_push') {
          const snapshot = buildLocalSnapshot();
          await adapter.push(syncKey, snapshot);
        } else if (mode === 'force_pull') {
          const remote = await adapter.pull(syncKey);
          if (!remote) {
            throw new Error('云端尚无该标识的历史记录，请先在另一台设备同步一次');
          }
          applySnapshotState(remote.progress, remote.vocabOverrides, remote.updatedAt);
        } else {
          const remote = await adapter.pull(syncKey);
          const latestLocal = buildLocalSnapshot();

          if (!remote) {
            await adapter.push(syncKey, latestLocal);
          } else {
            const merged = mergeSnapshots(PHRASES, latestLocal, remote);
            if (!areSnapshotsContentEqual(merged, latestLocal)) {
              applySnapshotState(merged.progress, merged.vocabOverrides, merged.updatedAt);
            }
            if (!areSnapshotsContentEqual(merged, remote)) {
              await adapter.push(syncKey, merged);
            }
          }
        }

        const now = Date.now();
        lastSyncedMutationRef.current = Math.max(lastSyncedMutationRef.current, mutationAtStart);
        setLastSyncedAt(now);
        saveLastSyncedAt(now);
        setSyncStatus('synced');
        setSyncError(null);
      } catch (err) {
        const message = err instanceof Error ? err.message : '同步失败，请稍后重试';
        setSyncStatus('error');
        setSyncError(message);
        throw err;
      } finally {
        syncInFlightRef.current = false;
        const queued = queuedSyncRef.current;
        if (queued) {
          queuedSyncRef.current = null;
          void performSync(queued).catch(() => {});
        }
      }
    },
    [applySnapshotState],
  );

  // Detect #bind=... pairing URL on initial mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const parsed = parseBindHash(window.location.hash);
    if (parsed) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      setPendingBindConfig(parsed);
    }
  }, []);

  // Initial sync on mount if already configured
  useEffect(() => {
    if (syncConfigRef.current) {
      void performSync('merge').catch(() => {});
    }
  }, [performSync]);

  // Debounced auto-sync after local user mutations
  useEffect(() => {
    if (!syncConfig || localMutationVersion === 0) return;
    const timer = setTimeout(() => {
      void performSync('merge').catch(() => {});
    }, 2500);
    return () => clearTimeout(timer);
  }, [syncConfig, localMutationVersion, performSync]);

  // Auto-pull when returning to the tab / app or regaining network
  useEffect(() => {
    if (!syncConfig) return;

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      const last = lastSyncedAtRef.current ?? 0;
      if (Date.now() - last > 15_000) {
        void performSync('merge').catch(() => {});
      }
    };

    const handleOnline = () => {
      if (
        syncStatusRef.current === 'error' ||
        mutationVersionRef.current > lastSyncedMutationRef.current
      ) {
        void performSync('merge').catch(() => {});
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
    };
  }, [syncConfig, performSync]);

  const handleBindAndSync = async (nextConfig: SyncConfig) => {
    await performSync('merge', nextConfig);
    saveSyncConfig(nextConfig);
    syncConfigRef.current = nextConfig;
    setSyncConfig(nextConfig);
  };

  const handleDisconnectSync = () => {
    saveSyncConfig(null);
    saveLastSyncedAt(null);
    syncConfigRef.current = null;
    setSyncConfig(null);
    setLastSyncedAt(null);
    setSyncError(null);
    setSyncStatus('local');
  };

  const handleRecordOutcome = (id: number, outcome: OutcomeType, usedHint: boolean) => {
    const next = recordOutcome(progressRef.current, id, outcome, usedHint);
    progressRef.current = next;
    setProgressMap(next);
    markLocalMutation();
  };

  const handleSetStatus = (id: number, status: WordStatus) => {
    const next = setWordStatus(progressRef.current, id, status);
    progressRef.current = next;
    setProgressMap(next);
    markLocalMutation();
  };

  const handleSelectStatusCard = (target: 'unseen' | 'passed' | 'failed') => {
    setScope(target);
    setActiveTab('practice');
  };

  const handlePracticePhrase = (id: number) => {
    setScope('all');
    setCategory('all');
    setFocusPhraseId(id);
    setActiveTab('practice');
  };

  const handleAddPhrases = (items: Array<{ zh: string; en: string; category?: string }>) => {
    const result = addPhrasesToOverrides(PHRASES, vocabRef.current, items);
    if (result.addedCount > 0) {
      vocabRef.current = result.nextOverrides;
      setVocabOverrides(result.nextOverrides);
      markLocalMutation();
    }
    return { addedCount: result.addedCount, skippedCount: result.skippedCount };
  };

  const handleDeletePhrase = (phrase: PhraseItem) => {
    setLastVocabUndo({ overrides: vocabRef.current, phrase });
    const next = deletePhraseFromOverrides(vocabRef.current, phrase.id);
    vocabRef.current = next;
    setVocabOverrides(next);
    markLocalMutation();
  };

  const handleUndoDelete = () => {
    if (!lastVocabUndo) return;
    vocabRef.current = lastVocabUndo.overrides;
    setVocabOverrides(lastVocabUndo.overrides);
    setLastVocabUndo(null);
    markLocalMutation();
  };

  const handleSaveEditPhrase = (
    id: number,
    patch: { zh: string; en: string; category: string },
    options: { resetStatusToUnseen: boolean },
  ): { ok: true } | { ok: false; error: string } => {
    const res = editPhraseInOverrides(PHRASES, vocabRef.current, id, patch);
    if (!res.ok) {
      return { ok: false, error: res.error };
    }

    let mutated = false;
    if (res.changed) {
      vocabRef.current = res.nextOverrides;
      setVocabOverrides(res.nextOverrides);
      mutated = true;
    }

    if (options.resetStatusToUnseen && res.englishChanged) {
      const nextProgress = setWordStatus(progressRef.current, id, 'unseen');
      if (nextProgress !== progressRef.current) {
        progressRef.current = nextProgress;
        setProgressMap(nextProgress);
        mutated = true;
      }
    }

    if (mutated) {
      markLocalMutation();
    }
    return { ok: true };
  };

  const handleRevertEditPhrase = (id: number) => {
    const next = revertPhraseEditInOverrides(PHRASES, vocabRef.current, id);
    if (next !== vocabRef.current) {
      vocabRef.current = next;
      setVocabOverrides(next);
      markLocalMutation();
    }
  };

  const handleExportPhrases = () => {
    const json = exportPhrasesJson(activePhrases);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'phrases.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportSnapshot = (data: {
    progress: ProgressMap;
    vocabOverrides?: VocabOverrides;
  }) => {
    progressRef.current = data.progress;
    setProgressMap(data.progress);
    if (data.vocabOverrides) {
      vocabRef.current = data.vocabOverrides;
      setVocabOverrides(data.vocabOverrides);
      setLastVocabUndo(null);
    }
    markLocalMutation();
  };

  const handleResetAll = () => {
    progressRef.current = {};
    localUpdatedAtRef.current = Date.now();
    setProgressMap({});
    if (syncConfigRef.current) {
      void performSync('force_push').catch(() => {});
    }
  };

  const handleResetVocab = () => {
    const empty = createEmptyVocabOverrides();
    vocabRef.current = empty;
    localUpdatedAtRef.current = Date.now();
    setVocabOverrides(empty);
    setLastVocabUndo(null);
    if (syncConfigRef.current) {
      void performSync('force_push').catch(() => {});
    }
  };

  const editingPhrase =
    editingPhraseId !== null ? activePhrases.find((p) => p.id === editingPhraseId) ?? null : null;
  const editingOriginalPhrase =
    editingPhraseId !== null ? originalPhraseById.get(editingPhraseId) ?? null : null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <StatsBar
        stats={stats}
        activeTab={activeTab}
        activeScope={scope}
        accent={accent}
        syncConfig={syncConfig}
        syncStatus={syncStatus}
        onChangeTab={setActiveTab}
        onSelectStatusCard={handleSelectStatusCard}
        onToggleAccent={() => setAccent((prev) => (prev === 'en-US' ? 'en-GB' : 'en-US'))}
        onOpenBackup={() => setBackupOpen(true)}
        onOpenSync={() => setSyncModalOpen(true)}
      />

      {pendingBindConfig && (
        <div className="border-b border-indigo-200 bg-indigo-50">
          <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex items-start gap-2.5 text-xs text-indigo-950 sm:text-sm">
              <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
              <div>
                <span className="font-semibold">检测到同步绑定链接</span>
                <span className="ml-1.5 text-indigo-800">
                  （标识：<code className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-xs">{pendingBindConfig.accountId}</code>）
                  ，确认后将关联并智能合并当前设备学习历史。
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = pendingBindConfig;
                  setPendingBindConfig(null);
                  setSyncModalOpen(true);
                  void handleBindAndSync(target).catch(() => {});
                }}
                className="rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                确认绑定并同步
              </button>
              <button
                type="button"
                onClick={() => setPendingBindConfig(null)}
                className="rounded-lg p-1 text-indigo-500 hover:bg-indigo-100 hover:text-indigo-800"
                title="取消"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-4xl px-4 py-5 sm:px-6 sm:py-6">
        {activeTab === 'practice' ? (
          <PracticeView
            phrases={activePhrases}
            editedIds={editedIds}
            progressMap={progressMap}
            scope={scope}
            category={category}
            order={order}
            accent={accent}
            focusPhraseId={focusPhraseId}
            modalOpen={backupOpen || syncModalOpen || editingPhraseId !== null}
            onClearFocusPhrase={() => setFocusPhraseId(null)}
            onChangeScope={setScope}
            onChangeCategory={setCategory}
            onChangeOrder={setOrder}
            onRecordOutcome={handleRecordOutcome}
            onOpenEditPhrase={(id) => setEditingPhraseId(id)}
          />
        ) : (
          <WordListView
            phrases={activePhrases}
            customIds={customIds}
            editedIds={editedIds}
            progressMap={progressMap}
            accent={accent}
            deletedNotice={lastVocabUndo?.phrase ?? null}
            onSetStatus={handleSetStatus}
            onPracticePhrase={handlePracticePhrase}
            onOpenEditPhrase={(id) => setEditingPhraseId(id)}
            onAddPhrases={handleAddPhrases}
            onDeletePhrase={handleDeletePhrase}
            onUndoDelete={handleUndoDelete}
            onDismissDeleteNotice={() => setLastVocabUndo(null)}
            onExportPhrases={handleExportPhrases}
          />
        )}
      </main>

      {editingPhrase && editingOriginalPhrase && (
        <EditPhraseModal
          phrase={editingPhrase}
          originalPhrase={editingOriginalPhrase}
          isEdited={editedIds.has(editingPhrase.id)}
          isBuiltIn={baseIds.has(editingPhrase.id)}
          progress={getWordProgress(progressMap, editingPhrase.id)}
          categories={allCategories}
          onSave={(patch, options) => handleSaveEditPhrase(editingPhrase.id, patch, options)}
          onRevert={() => handleRevertEditPhrase(editingPhrase.id)}
          onClose={() => setEditingPhraseId(null)}
        />
      )}

      {backupOpen && (
        <BackupModal
          progressMap={progressMap}
          vocabOverrides={vocabOverrides}
          activePhrases={activePhrases}
          hasVocabChanges={hasVocabChanges}
          isCloudSynced={Boolean(syncConfig)}
          onImportSnapshot={handleImportSnapshot}
          onResetAll={handleResetAll}
          onExportPhrases={handleExportPhrases}
          onResetVocab={handleResetVocab}
          onOpenSync={() => setSyncModalOpen(true)}
          onClose={() => setBackupOpen(false)}
        />
      )}

      {syncModalOpen && (
        <SyncModal
          syncConfig={syncConfig}
          syncStatus={syncStatus}
          lastSyncedAt={lastSyncedAt}
          syncError={syncError}
          statsSummary={{
            passed: stats.passed,
            total: stats.total,
            customCount: vocabOverrides.added.length,
            editedCount: editedIds.size,
          }}
          onBindAndSync={handleBindAndSync}
          onSyncNow={() => performSync('merge')}
          onForcePull={() => performSync('force_pull')}
          onForcePush={() => performSync('force_push')}
          onDisconnect={handleDisconnectSync}
          onClose={() => setSyncModalOpen(false)}
        />
      )}
    </div>
  );
}

export default App;

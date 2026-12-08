import { useEffect, useMemo, useState } from 'react';
import { BackupModal } from './components/BackupModal';
import { PracticeView } from './components/PracticeView';
import { StatsBar, type ActiveTab } from './components/StatsBar';
import { WordListView } from './components/WordListView';
import { PHRASES } from './data/phrases';
import type {
  AccentMode,
  OrderMode,
  OutcomeType,
  PhraseItem,
  PracticeScope,
  ProgressMap,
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
  addPhrasesToOverrides,
  createEmptyVocabOverrides,
  deletePhraseFromOverrides,
  exportPhrasesJson,
  getActivePhrases,
  loadVocabOverrides,
  saveVocabOverrides,
} from './utils/vocab';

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
  const [backupOpen, setBackupOpen] = useState(false);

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

  const customIds = useMemo(
    () => new Set(vocabOverrides.added.map((p) => p.id)),
    [vocabOverrides.added],
  );

  const hasVocabChanges =
    vocabOverrides.added.length > 0 || vocabOverrides.deletedIds.length > 0;

  const stats = useMemo(() => getStats(activePhrases, progressMap), [activePhrases, progressMap]);

  const handleRecordOutcome = (id: number, outcome: OutcomeType, usedHint: boolean) => {
    setProgressMap((prev) => recordOutcome(prev, id, outcome, usedHint));
  };

  const handleSetStatus = (id: number, status: WordStatus) => {
    setProgressMap((prev) => setWordStatus(prev, id, status));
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
    const result = addPhrasesToOverrides(PHRASES, vocabOverrides, items);
    if (result.addedCount > 0) {
      setVocabOverrides(result.nextOverrides);
    }
    return { addedCount: result.addedCount, skippedCount: result.skippedCount };
  };

  const handleDeletePhrase = (phrase: PhraseItem) => {
    setLastVocabUndo({ overrides: vocabOverrides, phrase });
    setVocabOverrides((prev) => deletePhraseFromOverrides(prev, phrase.id));
  };

  const handleUndoDelete = () => {
    if (!lastVocabUndo) return;
    setVocabOverrides(lastVocabUndo.overrides);
    setLastVocabUndo(null);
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

  const handleResetVocab = () => {
    setVocabOverrides(createEmptyVocabOverrides());
    setLastVocabUndo(null);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <StatsBar
        stats={stats}
        activeTab={activeTab}
        activeScope={scope}
        accent={accent}
        onChangeTab={setActiveTab}
        onSelectStatusCard={handleSelectStatusCard}
        onToggleAccent={() => setAccent((prev) => (prev === 'en-US' ? 'en-GB' : 'en-US'))}
        onOpenBackup={() => setBackupOpen(true)}
      />

      <main className="mx-auto max-w-4xl px-4 py-5 sm:px-6 sm:py-6">
        {activeTab === 'practice' ? (
          <PracticeView
            phrases={activePhrases}
            progressMap={progressMap}
            scope={scope}
            category={category}
            order={order}
            accent={accent}
            focusPhraseId={focusPhraseId}
            onClearFocusPhrase={() => setFocusPhraseId(null)}
            onChangeScope={setScope}
            onChangeCategory={setCategory}
            onChangeOrder={setOrder}
            onRecordOutcome={handleRecordOutcome}
          />
        ) : (
          <WordListView
            phrases={activePhrases}
            customIds={customIds}
            progressMap={progressMap}
            accent={accent}
            deletedNotice={lastVocabUndo?.phrase ?? null}
            onSetStatus={handleSetStatus}
            onPracticePhrase={handlePracticePhrase}
            onAddPhrases={handleAddPhrases}
            onDeletePhrase={handleDeletePhrase}
            onUndoDelete={handleUndoDelete}
            onDismissDeleteNotice={() => setLastVocabUndo(null)}
            onExportPhrases={handleExportPhrases}
          />
        )}
      </main>

      {backupOpen && (
        <BackupModal
          progressMap={progressMap}
          activePhrases={activePhrases}
          hasVocabChanges={hasVocabChanges}
          onImportProgress={(next) => setProgressMap(next)}
          onResetAll={() => setProgressMap({})}
          onExportPhrases={handleExportPhrases}
          onResetVocab={handleResetVocab}
          onClose={() => setBackupOpen(false)}
        />
      )}
    </div>
  );
}

export default App;

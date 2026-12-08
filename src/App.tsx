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
  PracticeScope,
  ProgressMap,
  WordStatus,
} from './types';
import {
  getStats,
  loadProgress,
  recordOutcome,
  saveProgress,
  setWordStatus,
} from './utils/storage';

export function App() {
  const [progressMap, setProgressMap] = useState<ProgressMap>(() => loadProgress());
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

  const stats = useMemo(() => getStats(PHRASES, progressMap), [progressMap]);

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
            phrases={PHRASES}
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
            phrases={PHRASES}
            progressMap={progressMap}
            accent={accent}
            onSetStatus={handleSetStatus}
            onPracticePhrase={handlePracticePhrase}
          />
        )}
      </main>

      {backupOpen && (
        <BackupModal
          progressMap={progressMap}
          onImportProgress={(next) => setProgressMap(next)}
          onResetAll={() => setProgressMap({})}
          onClose={() => setBackupOpen(false)}
        />
      )}
    </div>
  );
}

export default App;

import { BookOpen, Cloud, CloudOff, Database, ListChecks, RefreshCw, Volume2 } from 'lucide-react';
import type { AccentMode, PracticeScope, SyncConfig, SyncStatus } from '../types';
import type { ProgressStats } from '../utils/storage';

export type ActiveTab = 'practice' | 'list';

interface StatsBarProps {
  stats: ProgressStats;
  activeTab: ActiveTab;
  activeScope: PracticeScope;
  accent: AccentMode;
  syncConfig: SyncConfig | null;
  syncStatus: SyncStatus;
  onChangeTab: (tab: ActiveTab) => void;
  onSelectStatusCard: (scope: 'unseen' | 'passed' | 'failed') => void;
  onToggleAccent: () => void;
  onOpenBackup: () => void;
  onOpenSync: () => void;
}

export function StatsBar({
  stats,
  activeTab,
  activeScope,
  accent,
  syncConfig,
  syncStatus,
  onChangeTab,
  onSelectStatusCard,
  onToggleAccent,
  onOpenBackup,
  onOpenSync,
}: StatsBarProps) {
  return (
    <header className="border-b border-slate-200/80 bg-white/90 backdrop-blur sticky top-0 z-20">
      <div className="mx-auto max-w-4xl px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                六级默写本
              </h1>
              <p className="text-xs text-slate-500">
                已掌握 {stats.passed} / {stats.total}（{stats.masteredPercent}%）
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => onChangeTab('practice')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition sm:text-sm ${
                  activeTab === 'practice'
                    ? 'bg-white text-indigo-600 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                背诵练习
              </button>
              <button
                type="button"
                onClick={() => onChangeTab('list')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition sm:text-sm ${
                  activeTab === 'list'
                    ? 'bg-white text-indigo-600 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ListChecks className="h-3.5 w-3.5" />
                全部词表
              </button>
            </div>

            <button
              type="button"
              onClick={onToggleAccent}
              title="切换朗读口音"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <Volume2 className="h-3.5 w-3.5 text-indigo-500" />
              {accent === 'en-US' ? '美音' : '英音'}
            </button>

            <button
              type="button"
              onClick={onOpenBackup}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <Database className="h-3.5 w-3.5 text-slate-500" />
              备份
            </button>

            <button
              type="button"
              onClick={onOpenSync}
              title={syncConfig ? `已绑定同步标识：${syncConfig.accountId}` : '绑定标识以多设备同步'}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
                !syncConfig
                  ? 'border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100/70'
                  : syncStatus === 'error'
                    ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                    : syncStatus === 'syncing'
                      ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                      : 'border-emerald-200 bg-emerald-50/80 text-emerald-700 hover:bg-emerald-100/70'
              }`}
            >
              {!syncConfig ? (
                <>
                  <Cloud className="h-3.5 w-3.5" />
                  <span>同步/登录</span>
                </>
              ) : syncStatus === 'syncing' ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  <span>同步中</span>
                </>
              ) : syncStatus === 'error' ? (
                <>
                  <CloudOff className="h-3.5 w-3.5" />
                  <span>同步异常</span>
                </>
              ) : (
                <>
                  <Cloud className="h-3.5 w-3.5" />
                  <span className="max-w-[72px] truncate">{syncConfig.accountId}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
          <div className="flex h-full w-full">
            <div
              className="bg-emerald-500 transition-all duration-300"
              style={{ width: `${(stats.passed / Math.max(stats.total, 1)) * 100}%` }}
            />
            <div
              className="bg-rose-400 transition-all duration-300"
              style={{ width: `${(stats.failed / Math.max(stats.total, 1)) * 100}%` }}
            />
          </div>
        </div>

        {/* 3 Clickable Status Summary Cards */}
        <div className="mt-3 grid grid-cols-3 gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => onSelectStatusCard('unseen')}
            className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left transition ${
              activeTab === 'practice' && activeScope === 'unseen'
                ? 'border-slate-400 bg-slate-100 ring-2 ring-slate-300/60'
                : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100/80'
            }`}
          >
            <div>
              <div className="text-[11px] font-medium text-slate-500 sm:text-xs">未背</div>
              <div className="text-lg font-bold text-slate-800 sm:text-xl">{stats.unseen}</div>
            </div>
            <span className="h-2.5 w-2.5 rounded-full bg-slate-400" />
          </button>

          <button
            type="button"
            onClick={() => onSelectStatusCard('passed')}
            className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left transition ${
              activeTab === 'practice' && activeScope === 'passed'
                ? 'border-emerald-400 bg-emerald-50 ring-2 ring-emerald-200'
                : 'border-emerald-200/80 bg-emerald-50/50 hover:bg-emerald-50'
            }`}
          >
            <div>
              <div className="text-[11px] font-medium text-emerald-700 sm:text-xs">已过</div>
              <div className="text-lg font-bold text-emerald-700 sm:text-xl">{stats.passed}</div>
            </div>
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
          </button>

          <button
            type="button"
            onClick={() => onSelectStatusCard('failed')}
            className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left transition ${
              activeTab === 'practice' && activeScope === 'failed'
                ? 'border-rose-400 bg-rose-50 ring-2 ring-rose-200'
                : 'border-rose-200/80 bg-rose-50/50 hover:bg-rose-50'
            }`}
          >
            <div>
              <div className="text-[11px] font-medium text-rose-700 sm:text-xs">没过</div>
              <div className="text-lg font-bold text-rose-700 sm:text-xl">{stats.failed}</div>
            </div>
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
          </button>
        </div>
      </div>
    </header>
  );
}

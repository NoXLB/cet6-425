import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  Check,
  Cloud,
  CloudOff,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import type { SyncConfig, SyncStatus } from '../types';
import {
  buildBindUrl,
  CloudflareWorkerSyncAdapter,
  DEFAULT_SYNC_ENDPOINT,
  generateSyncPassphrase,
  normalizeEndpoint,
} from '../utils/sync';

interface SyncModalProps {
  syncConfig: SyncConfig | null;
  syncStatus: SyncStatus;
  lastSyncedAt: number | null;
  syncError: string | null;
  statsSummary: { passed: number; total: number; customCount: number; editedCount?: number };
  onBindAndSync: (config: SyncConfig) => Promise<void>;
  onSyncNow: () => Promise<void>;
  onForcePull: () => Promise<void>;
  onForcePush: () => Promise<void>;
  onDisconnect: () => void;
  onClose: () => void;
}

function formatSyncTime(ts: number | null): string {
  if (!ts) return '尚未同步';
  try {
    return new Date(ts).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '刚刚';
  }
}

export function SyncModal({
  syncConfig,
  syncStatus,
  lastSyncedAt,
  syncError,
  statsSummary,
  onBindAndSync,
  onSyncNow,
  onForcePull,
  onForcePush,
  onDisconnect,
  onClose,
}: SyncModalProps) {
  const [accountId, setAccountId] = useState(syncConfig?.accountId ?? '');
  const [passphrase, setPassphrase] = useState(syncConfig?.passphrase ?? '');
  const [endpoint, setEndpoint] = useState(syncConfig?.endpoint ?? DEFAULT_SYNC_ENDPOINT);
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [showEndpointEditor, setShowEndpointEditor] = useState(!DEFAULT_SYNC_ENDPOINT);
  const [healthState, setHealthState] = useState<'idle' | 'checking' | 'ok' | 'fail'>('idle');
  const [localNotice, setLocalNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [showQr, setShowQr] = useState(true);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [confirmOverwrite, setConfirmOverwrite] = useState<'pull' | 'push' | null>(null);

  useEffect(() => {
    if (!syncConfig || !showQr) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    const url = buildBindUrl(syncConfig);
    QRCode.toDataURL(url, { width: 200, margin: 2 })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [syncConfig, showQr]);

  const handleTestHealth = async () => {
    const clean = normalizeEndpoint(endpoint);
    if (!clean) {
      setLocalNotice({ type: 'err', text: '请先填写 Cloudflare Worker 服务地址' });
      return;
    }
    setHealthState('checking');
    setLocalNotice(null);
    try {
      const adapter = new CloudflareWorkerSyncAdapter(clean);
      const ok = await adapter.checkHealth();
      setHealthState(ok ? 'ok' : 'fail');
      setLocalNotice(
        ok
          ? { type: 'ok', text: '同步服务连接正常' }
          : { type: 'err', text: '无法连通该地址，请确认 Worker 已部署并检查 URL' },
      );
    } catch (err) {
      setHealthState('fail');
      setLocalNotice({
        type: 'err',
        text: err instanceof Error ? err.message : '连接检测失败',
      });
    }
  };

  const handleBindSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAccount = accountId.trim();
    const cleanPass = passphrase.trim();
    const cleanEndpoint = normalizeEndpoint(endpoint);

    if (cleanAccount.length < 2) {
      setLocalNotice({ type: 'err', text: '同步标识至少需要 2 个字符' });
      return;
    }
    if (cleanPass.length < 4) {
      setLocalNotice({ type: 'err', text: '同步口令至少需要 4 个字符' });
      return;
    }
    if (!cleanEndpoint) {
      setLocalNotice({ type: 'err', text: '请填写 Cloudflare Worker 服务地址' });
      setShowEndpointEditor(true);
      return;
    }

    setSubmitting(true);
    setLocalNotice(null);
    try {
      await onBindAndSync({
        accountId: cleanAccount,
        passphrase: cleanPass,
        endpoint: cleanEndpoint,
      });
      setLocalNotice({ type: 'ok', text: '已绑定并完成首次智能同步' });
    } catch (err) {
      setLocalNotice({
        type: 'err',
        text: err instanceof Error ? err.message : '绑定失败，请稍后重试',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyBindUrl = async () => {
    if (!syncConfig) return;
    try {
      await navigator.clipboard.writeText(buildBindUrl(syncConfig));
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setLocalNotice({ type: 'err', text: '复制失败，请直接使用二维码扫码绑定' });
    }
  };

  const runAction = async (fn: () => Promise<void>, okText: string) => {
    setLocalNotice(null);
    try {
      await fn();
      setLocalNotice({ type: 'ok', text: okText });
      setConfirmOverwrite(null);
    } catch (err) {
      setLocalNotice({
        type: 'err',
        text: err instanceof Error ? err.message : '同步操作失败',
      });
    }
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
          <div className="flex items-center gap-2">
            <Cloud className="h-5 w-5 text-indigo-600" />
            <h3 className="text-base font-bold text-slate-900">多设备云同步</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-sm">
          {(localNotice || syncError) && (
            <div
              className={`flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                localNotice?.type === 'ok'
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-rose-50 text-rose-700'
              }`}
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{localNotice?.text ?? syncError}</span>
            </div>
          )}

          {!syncConfig ? (
            <form onSubmit={handleBindSubmit} className="space-y-3.5">
              <div className="rounded-xl bg-indigo-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-indigo-900">
                绑定一组「同步标识 + 口令」后，电脑和手机输入同一组标识即可自动流转全部背诵进度与自定义词条；留空不绑定则保持纯本地模式。
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  同步标识（用户名）
                </label>
                <input
                  type="text"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  placeholder="例如：xlb（至少 2 个字符）"
                  autoComplete="username"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-400 focus:bg-white"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-slate-700">
                    同步口令
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setPassphrase(generateSyncPassphrase());
                      setShowPassphrase(true);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
                  >
                    <Sparkles className="h-3 w-3" />
                    随机生成安全口令
                  </button>
                </div>
                <div className="relative mt-1">
                  <input
                    type={showPassphrase ? 'text' : 'password'}
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    placeholder="至少 4 个字符，切勿用 123456"
                    autoComplete="current-password"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-10 pl-3 text-sm text-slate-900 outline-none focus:border-indigo-400 focus:bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassphrase((v) => !v)}
                    title={showPassphrase ? '隐藏口令' : '显示口令'}
                    className="absolute inset-y-0 right-2 flex items-center px-1 text-slate-400 hover:text-slate-600"
                  >
                    {showPassphrase ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {DEFAULT_SYNC_ENDPOINT && !showEndpointEditor ? (
                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  <span className="truncate">同步服务：{endpoint}</span>
                  <button
                    type="button"
                    onClick={() => setShowEndpointEditor(true)}
                    className="ml-2 shrink-0 font-medium text-indigo-600 hover:text-indigo-700"
                  >
                    自定义地址
                  </button>
                </div>
              ) : (
                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-medium text-slate-700">
                      Cloudflare Worker 地址
                    </label>
                    {DEFAULT_SYNC_ENDPOINT && (
                      <button
                        type="button"
                        onClick={() => {
                          setEndpoint(DEFAULT_SYNC_ENDPOINT);
                          setShowEndpointEditor(false);
                        }}
                        className="text-xs text-slate-500 hover:text-slate-700"
                      >
                        恢复默认
                      </button>
                    )}
                  </div>
                  <div className="mt-1 flex gap-2">
                    <input
                      type="url"
                      value={endpoint}
                      onChange={(e) => {
                        setEndpoint(e.target.value);
                        setHealthState('idle');
                      }}
                      placeholder="https://cet6-sync-worker.your-name.workers.dev"
                      className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-400 focus:bg-white"
                    />
                    <button
                      type="button"
                      onClick={handleTestHealth}
                      disabled={healthState === 'checking'}
                      className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      {healthState === 'checking' ? '检测中...' : '测试连接'}
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    部署步骤见仓库内 <code className="rounded bg-slate-100 px-1">worker/README.md</code>（免费 Cloudflare KV 即可运行）。
                  </p>
                </div>
              )}

              <div className="pt-1">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
                >
                  <KeyRound className="h-4 w-4" />
                  {submitting ? '正在连接并同步...' : '绑定并同步'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs text-slate-500">当前同步标识</div>
                    <div className="mt-0.5 text-base font-bold text-slate-900">
                      {syncConfig.accountId}
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
                      syncStatus === 'syncing'
                        ? 'bg-indigo-100 text-indigo-700'
                        : syncStatus === 'error'
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {syncStatus === 'syncing' ? (
                      <>
                        <RefreshCw className="h-3 w-3 animate-spin" />
                        同步中
                      </>
                    ) : syncStatus === 'error' ? (
                      <>
                        <CloudOff className="h-3 w-3" />
                        同步异常
                      </>
                    ) : (
                      <>
                        <Check className="h-3 w-3" />
                        已连接
                      </>
                    )}
                  </span>
                </div>

                <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-slate-200/80 pt-2.5 text-xs text-slate-600">
                  <div>
                    当前进度：{statsSummary.passed} / {statsSummary.total} 已掌握
                  </div>
                  <div>
                    自定义词条：{statsSummary.customCount} 条
                    {(statsSummary.editedCount ?? 0) > 0 && ` · 已改搭配：${statsSummary.editedCount} 条`}
                  </div>
                  <div className="col-span-2">最近同步：{formatSyncTime(lastSyncedAt)}</div>
                  <div className="col-span-2 truncate text-slate-400">
                    服务地址：{syncConfig.endpoint}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={syncStatus === 'syncing'}
                  onClick={() => runAction(onSyncNow, '已完成双端智能合并同步')}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                  立即同步（智能合并）
                </button>
                <button
                  type="button"
                  onClick={() => setShowQr((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  {showQr ? '收起二维码' : '手机扫码绑定'}
                </button>
              </div>

              {showQr && (
                <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-center">
                  <p className="text-xs font-medium text-slate-800">手机扫码一键绑定</p>
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt="手机扫码绑定二维码"
                      className="mx-auto mt-2.5 h-44 w-44 rounded-lg border border-slate-100"
                    />
                  ) : (
                    <div className="mx-auto mt-2.5 flex h-44 w-44 items-center justify-center rounded-lg bg-slate-50 text-xs text-slate-400">
                      正在生成二维码...
                    </div>
                  )}
                  <div className="mt-2.5 flex justify-center">
                    <button
                      type="button"
                      onClick={handleCopyBindUrl}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      {copiedLink ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          已复制绑定链接
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          复制绑定链接
                        </>
                      )}
                    </button>
                  </div>
                  <p className="mt-2 text-[11px] text-slate-500">
                    手机微信或相机扫码打开即可关联同一标识（链接内含口令，请勿转发给他人）。
                  </p>
                </div>
              )}

              <div className="border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowAdvanced((v) => !v);
                    setConfirmOverwrite(null);
                  }}
                  className="text-xs font-medium text-slate-500 hover:text-slate-700"
                >
                  {showAdvanced ? '▾ 收起高级覆盖选项' : '▸ 高级覆盖选项（强制单向覆盖）'}
                </button>

                {showAdvanced && (
                  <div className="mt-2.5 space-y-2 rounded-xl border border-amber-200/80 bg-amber-50/50 p-3">
                    <div className="flex items-start gap-1.5 text-[11px] text-amber-800">
                      <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        正常背词请用「智能合并」。仅当你想强行丢弃一端记录时再使用强制覆盖。
                      </span>
                    </div>

                    {confirmOverwrite === null ? (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmOverwrite('pull')}
                          className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-50"
                        >
                          以云端覆盖本地
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmOverwrite('push')}
                          className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-50"
                        >
                          以本地覆盖云端
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-amber-900">
                          {confirmOverwrite === 'pull'
                            ? '确定丢弃当前本地差异，完全使用云端数据？'
                            : '确定用当前本地数据直接覆盖云端数据？'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            confirmOverwrite === 'pull'
                              ? runAction(onForcePull, '已使用云端数据覆盖本地')
                              : runAction(onForcePush, '已使用本地数据覆盖云端')
                          }
                          className="rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-700"
                        >
                          确认覆盖
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmOverwrite(null)}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs text-slate-600 hover:bg-slate-50"
                        >
                          取消
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => {
                    onDisconnect();
                    setLocalNotice({ type: 'ok', text: '已退出云同步，当前学习进度仍保留在本地浏览器' });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-rose-600"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  退出同步（切回本地模式，保留当前进度）
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

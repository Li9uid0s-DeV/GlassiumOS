import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../Icon';
import {
  STORAGE_GUARD_EVENT,
  STORAGE_LIMITS,
  formatStorageBytes,
  getLastStorageGuardEvent,
  getStorageEstimateInfo,
  requestPersistentStorage,
  type StorageEstimateInfo,
  type StorageGuardEventDetail,
} from '../storageGuard';
import {
  applyOsBackup,
  buildOsBackup,
  downloadOsBackupFile,
  validateOsBackupPayload,
  type BackupSectionId,
  type OsBackupPayload,
  type OsBackupSummary,
} from '../osBackupService';
import {
  IDB_MIGRATION_EVENT,
  getIdbMigrationStatus,
  type IdbMigrationStatus,
} from '../idbMigrationService';

interface StoragePersistenceCardProps {
  isJa: boolean;
  isLight: boolean;
  cardSurfaceClass: string;
  onNotify?: (title: string, message: string) => void;
  onClickSound?: () => void;
}

export const StoragePersistenceCard: React.FC<StoragePersistenceCardProps> = ({
  isJa,
  isLight,
  cardSurfaceClass,
  onNotify,
  onClickSound,
}) => {
  const [info, setInfo] = useState<StorageEstimateInfo | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [requesting, setRequesting] = useState<boolean>(false);
  const [persistMessage, setPersistMessage] = useState<{
    tone: 'ok' | 'warn';
    text: string;
  } | null>(null);
  const [lastEvent, setLastEvent] = useState<StorageGuardEventDetail | null>(() =>
    getLastStorageGuardEvent()
  );
  const [idbStatus, setIdbStatus] = useState<IdbMigrationStatus | null>(() =>
    getIdbMigrationStatus()
  );

  // Full OS Backup (Step 8-2)
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [includeSecretsOnExport, setIncludeSecretsOnExport] = useState<boolean>(false);
  const [backupFeedback, setBackupFeedback] = useState<{
    tone: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    filename: string;
    backup: OsBackupPayload;
    summary: OsBackupSummary;
  } | null>(null);
  const [restoreSecretsOnImport, setRestoreSecretsOnImport] = useState<boolean>(false);

  const refreshEstimate = useCallback(async () => {
    setLoading(true);
    try {
      const measured = await getStorageEstimateInfo();
      setInfo(measured);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshEstimate();
    const onGuard = (e: Event) => {
      const detail = (e as CustomEvent<StorageGuardEventDetail>).detail;
      if (detail) {
        setLastEvent(detail);
        void refreshEstimate();
      }
    };
    const onIdbStatus = (e: Event) => {
      const detail = (e as CustomEvent<IdbMigrationStatus>).detail;
      if (detail) {
        setIdbStatus(detail);
        void refreshEstimate();
      }
    };
    window.addEventListener(STORAGE_GUARD_EVENT, onGuard as EventListener);
    window.addEventListener(IDB_MIGRATION_EVENT, onIdbStatus as EventListener);
    return () => {
      window.removeEventListener(STORAGE_GUARD_EVENT, onGuard as EventListener);
      window.removeEventListener(IDB_MIGRATION_EVENT, onIdbStatus as EventListener);
    };
  }, [refreshEstimate]);

  const handleRequestPersist = async () => {
    onClickSound?.();
    setRequesting(true);
    setPersistMessage(null);
    try {
      const res = await requestPersistentStorage();
      if (!res.supported) {
        const msg = isJa
          ? 'このブラウザはストレージ永続化（storage.persist）に対応していません。'
          : 'This browser does not support persistent storage (storage.persist).';
        setPersistMessage({ tone: 'warn', text: msg });
        onNotify?.(isJa ? 'ストレージ永続化' : 'Persistent Storage', msg);
      } else if (res.persisted) {
        const msg = isJa
          ? 'ストレージの永続化が許可されました。ブラウザによる自動削除の対象外になります。'
          : 'Persistent storage granted. Browser eviction protection is enabled.';
        setPersistMessage({ tone: 'ok', text: msg });
        onNotify?.(isJa ? 'ストレージ永続化' : 'Persistent Storage', msg);
      } else {
        const msg = isJa
          ? '永続化リクエストは許可されませんでした。ブラウザの仕様により空き容量不足時に自動削除される場合があります。'
          : 'Persistent storage was not granted. The browser may clear site data under low-disk conditions.';
        setPersistMessage({ tone: 'warn', text: msg });
        onNotify?.(isJa ? 'ストレージ永続化' : 'Persistent Storage', msg);
      }
      await refreshEstimate();
    } finally {
      setRequesting(false);
    }
  };

  const handleExportBackup = () => {
    onClickSound?.();
    setBackupFeedback(null);
    const { backup, summary } = buildOsBackup({ includeSecrets: includeSecretsOnExport });
    if (summary.totalKeys === 0) {
      const msg = isJa
        ? '書き出せる保存データがまだありません。'
        : 'No saved OS data found to export.';
      setBackupFeedback({ tone: 'warn', text: msg });
      return;
    }
    const { filename, sizeLabel } = downloadOsBackupFile(backup);
    const secretLabel = backup.includesSecrets
      ? isJa
        ? '秘密情報を含む'
        : 'includes secrets'
      : isJa
      ? '秘密情報は除外済み'
      : 'secrets excluded';
    const msg = isJa
      ? `「${filename}」を保存しました（${summary.totalKeys}項目 / ${sizeLabel}・${secretLabel}）。`
      : `Saved "${filename}" (${summary.totalKeys} entries / ${sizeLabel} · ${secretLabel}).`;
    setBackupFeedback({ tone: backup.includesSecrets ? 'warn' : 'ok', text: msg });
    onNotify?.(isJa ? 'OS全体バックアップ' : 'OS Backup Exported', msg);
  };

  const handleTriggerImport = () => {
    onClickSound?.();
    setBackupFeedback(null);
    fileInputRef.current?.click();
  };

  const handleImportFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupFeedback(null);
    try {
      const text = await file.text();
      const validation = validateOsBackupPayload(text);
      if (!validation.valid) {
        setBackupFeedback({
          tone: 'err',
          text: isJa ? validation.errorJa : validation.errorEn,
        });
        return;
      }
      setRestoreSecretsOnImport(false);
      setPendingImport({
        filename: file.name,
        backup: validation.backup,
        summary: validation.summary,
      });
    } catch {
      setBackupFeedback({
        tone: 'err',
        text: isJa
          ? 'ファイルの読み込みに失敗しました。'
          : 'Failed to read the selected file.',
      });
    }
  };

  const handleConfirmRestore = () => {
    if (!pendingImport) return;
    onClickSound?.();
    const res = applyOsBackup(pendingImport.backup, {
      restoreSecrets: restoreSecretsOnImport && pendingImport.summary.includesSecrets,
    });
    setPendingImport(null);
    if (res.failedKeys.length > 0) {
      const msg = isJa
        ? `${res.restoredCount}項目を復元しましたが、${res.failedKeys.length}項目の保存に失敗しました（容量不足の可能性）。`
        : `Restored ${res.restoredCount} entries, but ${res.failedKeys.length} failed to save.`;
      setBackupFeedback({ tone: 'warn', text: msg });
      onNotify?.(isJa ? '復元結果（一部失敗）' : 'Restore Partially Failed', msg);
      void refreshEstimate();
      return;
    }
    const msg = isJa
      ? `${res.restoredCount}項目を復元しました。反映のため再読み込みします。`
      : `Restored ${res.restoredCount} entries. Reloading to apply changes.`;
    setBackupFeedback({ tone: 'ok', text: msg });
    onNotify?.(isJa ? 'バックアップ復元完了' : 'Backup Restored', msg);
    setTimeout(() => {
      window.location.reload();
    }, 600);
  };

  const sectionLabel = (id: BackupSectionId) => {
    const map: Record<BackupSectionId, { ja: string; en: string }> = {
      settings: { ja: 'OS設定・メモ', en: 'OS Settings & Notes' },
      dockPins: { ja: 'ドックピン', en: 'Dock Pins' },
      music: { ja: '音楽ライブラリ・履歴', en: 'Music Library & History' },
      aiHistory: { ja: 'AI会話履歴', en: 'AI History' },
      entertainment: { ja: 'エンタメ・ウォッチリスト', en: 'Entertainment Watchlist' },
      games: { ja: 'ゲームお気に入り・履歴', en: 'Games & History' },
      secrets: { ja: '秘密情報（PIN/キー/プロキシ）', en: 'Secrets (PIN/Keys/Proxy)' },
    };
    return isJa ? map[id].ja : map[id].en;
  };

  const pct =
    info?.usageRatio !== null && info?.usageRatio !== undefined
      ? Math.max(info.usageRatio > 0 ? 1 : 0, Math.round(info.usageRatio * 100))
      : null;

  const badgeTone =
    info?.persisted === true
      ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-400'
      : info?.persistedSupported === false
      ? 'bg-slate-500/15 border-slate-400/30 opacity-75'
      : 'bg-amber-500/15 border-amber-400/35 text-amber-400';

  const subtleBoxClass = isLight
    ? 'bg-slate-900/[0.04] border-slate-900/10'
    : 'bg-white/[0.04] border-white/10';

  const barTrackClass = isLight ? 'bg-slate-900/10' : 'bg-white/10';

  return (
    <div className={`${cardSurfaceClass} p-4 space-y-3.5`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Icon name="HardDrive" size={16} className="text-cyan-400 shrink-0" />
            <span className="text-sm font-bold">
              {isJa ? 'ストレージ使用量と永続化' : 'Storage Usage & Persistence'}
            </span>
            {info && (
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${badgeTone}`}
              >
                {info.persisted === true
                  ? isJa
                    ? '永続化済み'
                    : 'Persisted'
                  : info.persistedSupported === false
                  ? isJa
                    ? '非対応'
                    : 'Unsupported'
                  : isJa
                  ? '未許可'
                  : 'Not Persisted'}
              </span>
            )}
          </div>
          <p className="text-[11px] opacity-65 mt-0.5 leading-relaxed">
            {isJa
              ? '保存失敗時は通知と古い履歴の自動整理を実行します。永続化を許可するとブラウザによるデータ自動消去を防げます。'
              : 'Write failures trigger visible alerts and automatic pruning of older history. Persistent storage protects data from browser eviction.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onClickSound?.();
              void refreshEstimate();
            }}
            disabled={loading}
            className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition cursor-pointer ${
              isLight
                ? 'bg-slate-900/5 hover:bg-slate-900/10 border-slate-900/15'
                : 'bg-white/10 hover:bg-white/15 border-white/15'
            } disabled:opacity-50`}
          >
            <Icon name="RefreshCw" size={13} className={loading ? 'animate-spin' : ''} />
            <span>{isJa ? '更新' : 'Refresh'}</span>
          </button>

          {info?.persisted !== true && (
            <button
              type="button"
              onClick={() => void handleRequestPersist()}
              disabled={requesting || info?.persistedSupported === false}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                isLight
                  ? 'bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-600/35 text-cyan-800'
                  : 'bg-cyan-500/20 hover:bg-cyan-500/35 border-cyan-400/40 text-cyan-200'
              }`}
            >
              <Icon name="ShieldCheck" size={14} />
              <span>
                {requesting
                  ? isJa
                    ? '要求中…'
                    : 'Requesting…'
                  : isJa
                  ? '永続化をリクエスト'
                  : 'Request Persistence'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Browser Quota Estimate Bar */}
      <div className={`rounded-xl border p-3 space-y-2 ${subtleBoxClass}`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
          <span className="font-semibold opacity-80">
            {isJa ? 'ブラウザ割り当て使用量' : 'Browser Storage Estimate'}
          </span>
          <span className="font-mono tabular-nums font-bold">
            {info?.supported
              ? `${formatStorageBytes(info.usageBytes)} / ${formatStorageBytes(info.quotaBytes)}${
                  pct !== null ? ` (${pct}%)` : ''
                }`
              : isJa
              ? '非対応（localStorageのみ計測）'
              : 'Unsupported (localStorage only)'}
          </span>
        </div>
        {pct !== null && (
          <div className={`h-2 w-full rounded-full overflow-hidden ${barTrackClass}`}>
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                pct >= 85
                  ? 'bg-rose-500'
                  : pct >= 65
                  ? 'bg-amber-400'
                  : 'bg-cyan-400'
              }`}
              style={{ width: `${Math.min(100, pct)}%` }}
            />
          </div>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px]">
          <div className="flex flex-col">
            <span className="opacity-55">{isJa ? 'localStorage合計' : 'localStorage Total'}</span>
            <span className="font-mono tabular-nums font-semibold">
              {info ? formatStorageBytes(info.breakdown.totalLocalStorage) : '—'}
              {info ? ` (${info.localStorageKeyCount})` : ''}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="opacity-55">
              {isJa
                ? `AI履歴 (上限 ${STORAGE_LIMITS.aiConversationsMaxCount}件 / ${formatStorageBytes(STORAGE_LIMITS.aiStorageMaxBytes)})`
                : `AI (${STORAGE_LIMITS.aiConversationsMaxCount} / ${formatStorageBytes(STORAGE_LIMITS.aiStorageMaxBytes)})`}
            </span>
            <span className="font-mono tabular-nums font-semibold">
              {info ? formatStorageBytes(info.breakdown.aiHistory) : '—'}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="opacity-55">
              {isJa
                ? `音楽履歴 (上限 ${STORAGE_LIMITS.musicHistoryMaxCount}件 / ${formatStorageBytes(STORAGE_LIMITS.musicHistoryMaxBytes)})`
                : `Music (${STORAGE_LIMITS.musicHistoryMaxCount} / ${formatStorageBytes(STORAGE_LIMITS.musicHistoryMaxBytes)})`}
            </span>
            <span className="font-mono tabular-nums font-semibold">
              {info ? formatStorageBytes(info.breakdown.musicHistory) : '—'}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="opacity-55">
              {isJa
                ? `ゲーム履歴 (上限 ${STORAGE_LIMITS.gameHistoryMaxCount}件 / ${formatStorageBytes(STORAGE_LIMITS.gameHistoryMaxBytes)})`
                : `Games (${STORAGE_LIMITS.gameHistoryMaxCount} / ${formatStorageBytes(STORAGE_LIMITS.gameHistoryMaxBytes)})`}
            </span>
            <span className="font-mono tabular-nums font-semibold">
              {info ? formatStorageBytes(info.breakdown.gameHistory) : '—'}
            </span>
          </div>
        </div>
      </div>

      {/* Explicit Persistence Result */}
      {persistMessage && (
        <div
          className={`rounded-xl border px-3 py-2 text-[11px] flex items-start gap-2 ${
            persistMessage.tone === 'ok'
              ? isLight
                ? 'bg-emerald-500/12 border-emerald-600/30 text-emerald-800'
                : 'bg-emerald-500/12 border-emerald-400/30 text-emerald-300'
              : isLight
              ? 'bg-amber-500/12 border-amber-600/30 text-amber-900'
              : 'bg-amber-500/12 border-amber-400/30 text-amber-300'
          }`}
        >
          <Icon
            name={persistMessage.tone === 'ok' ? 'CheckCircle2' : 'AlertTriangle'}
            size={14}
            className="shrink-0 mt-0.5"
          />
          <span className="leading-relaxed">{persistMessage.text}</span>
        </div>
      )}

      {/* Recent Storage Failure / Auto-Prune Alert */}
      {lastEvent && (
        <div
          className={`rounded-xl border px-3 py-2 text-[11px] flex items-start gap-2 ${
            lastEvent.kind === 'failed'
              ? isLight
                ? 'bg-rose-500/12 border-rose-600/30 text-rose-800'
                : 'bg-rose-500/12 border-rose-400/30 text-rose-300'
              : isLight
              ? 'bg-amber-500/12 border-amber-600/30 text-amber-900'
              : 'bg-amber-500/12 border-amber-400/30 text-amber-300'
          }`}
        >
          <Icon name="AlertTriangle" size={14} className="shrink-0 mt-0.5" />
          <div className="leading-relaxed min-w-0">
            <span className="font-bold">
              {lastEvent.kind === 'failed'
                ? isJa
                  ? '直近の保存失敗: '
                  : 'Recent save failure: '
                : isJa
                ? '直近の自動整理: '
                : 'Recent auto-trim: '}
            </span>
            <span>
              {lastEvent.key} ({formatStorageBytes(lastEvent.bytes)}) — {lastEvent.reason}
            </span>
          </div>
        </div>
      )}

      {/* Step 8-3: IndexedDB Migration Status */}
      {idbStatus && (
        <div
          className={`rounded-xl border px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2 ${
            idbStatus.wallpapersFailed > 0 || idbStatus.filesFailed > 0
              ? isLight
                ? 'bg-rose-500/10 border-rose-600/30 text-rose-900'
                : 'bg-rose-500/12 border-rose-400/30 text-rose-200'
              : idbStatus.missingLocalFiles > 0
              ? isLight
                ? 'bg-amber-500/10 border-amber-600/30 text-amber-900'
                : 'bg-amber-500/12 border-amber-400/30 text-amber-200'
              : subtleBoxClass
          }`}
        >
          <div className="flex items-start gap-2 min-w-0">
            <Icon
              name={
                idbStatus.wallpapersFailed > 0 || idbStatus.filesFailed > 0
                  ? 'AlertTriangle'
                  : 'Database'
              }
              size={14}
              className="shrink-0 mt-0.5 opacity-80"
            />
            <div className="leading-relaxed">
              <span className="font-bold">
                {isJa ? 'IndexedDB移行状態: ' : 'IndexedDB Migration: '}
              </span>
              <span>
                {isJa
                  ? `壁紙 ${idbStatus.wallpapersMigrated}件移行${
                      idbStatus.wallpapersFailed > 0 ? `（失敗${idbStatus.wallpapersFailed}）` : ''
                    } · ファイル本文 ${idbStatus.filesMigrated}件移行${
                      idbStatus.filesFailed > 0 ? `（失敗${idbStatus.filesFailed}）` : ''
                    }${
                      idbStatus.missingLocalFiles > 0
                        ? ` · 実体なし ${idbStatus.missingLocalFiles}件`
                        : ''
                    }`
                  : `Wallpapers ${idbStatus.wallpapersMigrated} moved${
                      idbStatus.wallpapersFailed > 0 ? ` (${idbStatus.wallpapersFailed} failed)` : ''
                    } · Files ${idbStatus.filesMigrated} moved${
                      idbStatus.filesFailed > 0 ? ` (${idbStatus.filesFailed} failed)` : ''
                    }${
                      idbStatus.missingLocalFiles > 0
                        ? ` · ${idbStatus.missingLocalFiles} missing locally`
                        : ''
                    }`}
              </span>
              {idbStatus.lastError && (
                <div className="opacity-80 mt-0.5 break-all">{idbStatus.lastError}</div>
              )}
            </div>
          </div>
          <span className="opacity-55 font-mono tabular-nums shrink-0">
            {new Date(idbStatus.lastRunAt).toLocaleTimeString(isJa ? 'ja-JP' : 'en-US', {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
        </div>
      )}

      {/* Step 8-2: Full OS Backup Export / Import */}
      <div className={`border-t pt-3.5 space-y-3 ${isLight ? 'border-slate-900/10' : 'border-white/10'}`}>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => void handleImportFilePicked(e)}
        />

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Icon name="Archive" size={15} className="text-sky-400 shrink-0" />
              <span className="text-xs font-bold">
                {isJa ? 'OS全体バックアップ（JSON エクスポート／インポート）' : 'Full OS Backup (JSON Export / Import)'}
              </span>
            </div>
            <p className="text-[11px] opacity-60 mt-0.5 leading-relaxed">
              {isJa
                ? '設定・ドックピン・音楽（お気に入り／プレイリスト／履歴）・AI履歴・エンタメ・ゲーム情報を端末に保存／復元します。秘密情報は既定で除外されます。'
                : 'Back up and restore settings, dock pins, music library/history, AI history, watchlist, and games. Secrets are excluded by default.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportBackup}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer ${
                isLight
                  ? 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-600/35 text-sky-900'
                  : 'bg-sky-500/20 hover:bg-sky-500/35 border-sky-400/40 text-sky-200'
              }`}
            >
              <Icon name="Download" size={14} />
              <span>{isJa ? 'JSONを書き出す' : 'Export JSON'}</span>
            </button>
            <button
              type="button"
              onClick={handleTriggerImport}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer ${
                isLight
                  ? 'bg-slate-900/5 hover:bg-slate-900/10 border-slate-900/15 text-slate-900'
                  : 'bg-white/10 hover:bg-white/18 border-white/18 text-white'
              }`}
            >
              <Icon name="Upload" size={14} />
              <span>{isJa ? 'JSONを読み込む' : 'Import JSON'}</span>
            </button>
          </div>
        </div>

        <label className="flex items-start gap-2 text-[11px] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeSecretsOnExport}
            onChange={(e) => setIncludeSecretsOnExport(e.target.checked)}
            className="mt-0.5 rounded accent-amber-500"
          />
          <span className="opacity-80 leading-relaxed">
            {isJa
              ? '書き出し時に秘密情報を含める（PINハッシュ・BYOK APIキー・プロキシ／カスタムサーバー設定・暗号化保管庫）'
              : 'Include sensitive secrets on export (PIN hash, BYOK API keys, proxy/backend URL, encrypted vault)'}
          </span>
        </label>

        {includeSecretsOnExport && (
          <div
            className={`rounded-xl border px-3 py-2 text-[11px] flex items-start gap-2 ${
              isLight
                ? 'bg-rose-500/10 border-rose-600/30 text-rose-900'
                : 'bg-rose-500/15 border-rose-400/35 text-rose-200'
            }`}
          >
            <Icon name="AlertTriangle" size={14} className="shrink-0 mt-0.5" />
            <span className="leading-relaxed">
              {isJa
                ? '注意: 書き出されるJSONにAPIキーやPINハッシュ等の機密情報が含まれます。共有・クラウド公開・他人への送信は絶対に行わないでください。'
                : 'Warning: Exported JSON will contain sensitive API keys, PIN hashes, and proxy settings. Never share or upload it publicly.'}
            </span>
          </div>
        )}

        {backupFeedback && (
          <div
            className={`rounded-xl border px-3 py-2 text-[11px] flex items-start gap-2 ${
              backupFeedback.tone === 'ok'
                ? isLight
                  ? 'bg-emerald-500/12 border-emerald-600/30 text-emerald-900'
                  : 'bg-emerald-500/12 border-emerald-400/30 text-emerald-300'
                : backupFeedback.tone === 'warn'
                ? isLight
                  ? 'bg-amber-500/12 border-amber-600/30 text-amber-900'
                  : 'bg-amber-500/12 border-amber-400/30 text-amber-300'
                : isLight
                ? 'bg-rose-500/12 border-rose-600/30 text-rose-900'
                : 'bg-rose-500/12 border-rose-400/30 text-rose-300'
            }`}
          >
            <Icon
              name={backupFeedback.tone === 'ok' ? 'CheckCircle2' : 'AlertTriangle'}
              size={14}
              className="shrink-0 mt-0.5"
            />
            <span className="leading-relaxed">{backupFeedback.text}</span>
          </div>
        )}
      </div>

      {/* Overwrite Confirmation Modal */}
      {pendingImport && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            className={`w-full max-w-md rounded-2xl border p-5 shadow-2xl space-y-4 ${
              isLight
                ? 'bg-white border-slate-200 text-slate-900'
                : 'bg-slate-900/95 border-white/15 text-white'
            }`}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/30 text-sky-400 flex items-center justify-center shrink-0">
                <Icon name="Upload" size={18} />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold">
                  {isJa ? 'バックアップを上書き復元しますか？' : 'Overwrite & Restore Backup?'}
                </h3>
                <p className="text-[11px] opacity-65 mt-0.5 truncate">
                  {pendingImport.filename} ·{' '}
                  {new Date(pendingImport.summary.exportedAt).toLocaleString(
                    isJa ? 'ja-JP' : 'en-US'
                  )}
                </p>
              </div>
            </div>

            <div className={`rounded-xl border p-3 space-y-1.5 text-[11px] ${subtleBoxClass}`}>
              {(Object.keys(pendingImport.summary.sectionCounts) as BackupSectionId[])
                .filter((id) => pendingImport.summary.sectionCounts[id] > 0)
                .map((id) => (
                  <div key={id} className="flex items-center justify-between gap-2">
                    <span className="opacity-80">{sectionLabel(id)}</span>
                    <span className="font-mono tabular-nums font-bold">
                      {pendingImport.summary.sectionCounts[id]} {isJa ? '項目' : 'keys'}
                    </span>
                  </div>
                ))}
              <div
                className={`pt-1.5 mt-1 border-t flex items-center justify-between text-xs font-bold ${
                  isLight ? 'border-slate-900/10' : 'border-white/10'
                }`}
              >
                <span>{isJa ? '合計' : 'Total'}</span>
                <span className="font-mono tabular-nums">
                  {pendingImport.summary.totalKeys} {isJa ? '項目' : 'keys'} (
                  {formatStorageBytes(pendingImport.summary.approxBytes)})
                </span>
              </div>
            </div>

            {pendingImport.summary.includesSecrets && (
              <label
                className={`rounded-xl border p-2.5 flex items-start gap-2 text-[11px] cursor-pointer ${
                  isLight
                    ? 'bg-amber-500/10 border-amber-600/30 text-amber-900'
                    : 'bg-amber-500/12 border-amber-400/30 text-amber-200'
                }`}
              >
                <input
                  type="checkbox"
                  checked={restoreSecretsOnImport}
                  onChange={(e) => setRestoreSecretsOnImport(e.target.checked)}
                  className="mt-0.5 rounded accent-amber-500"
                />
                <span className="leading-relaxed">
                  {isJa
                    ? 'このファイルに含まれる秘密情報（PINハッシュ・APIキー・プロキシ設定）も上書き復元する（既定はオフ）'
                    : 'Also restore sensitive secrets from this file (off by default)'}
                </span>
              </label>
            )}

            <p className="text-[11px] opacity-70 leading-relaxed">
              {isJa
                ? '現在の端末の設定・ライブラリ・履歴は上書きされます。復元後は反映のためOSを自動で再読み込みします。'
                : 'Current local settings, library, and history will be overwritten. GlassiumOS will reload automatically to apply changes.'}
            </p>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className={`min-h-[38px] px-4 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                  isLight
                    ? 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-800'
                    : 'bg-white/10 hover:bg-white/15 border-white/15 text-white'
                }`}
              >
                {isJa ? 'キャンセル' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleConfirmRestore}
                className="min-h-[38px] px-4 py-2 rounded-xl text-xs font-bold bg-sky-500 hover:bg-sky-400 text-white cursor-pointer"
              >
                {isJa ? '上書きして復元' : 'Overwrite & Restore'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

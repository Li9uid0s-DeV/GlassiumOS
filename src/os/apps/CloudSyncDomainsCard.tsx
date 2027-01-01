import React, { useEffect, useState } from 'react';
import { Icon } from '../Icon';
import {
  ALL_SYNC_DOMAIN_IDS,
  CLOUD_SYNC_STATUS_EVENT,
  DOMAIN_LABELS,
  getAllDomainSyncStates,
  loadCloudSyncDomainPrefs,
  saveCloudSyncDomainPrefs,
  syncAllEnabledDomainsNow,
  type CloudSyncDomainPrefs,
  type DomainSyncState,
  type SyncDomainId,
} from '../cloudSyncDomains';
import type { ShellSyncStatus } from '../shellSettingsSync';

interface CloudSyncDomainsCardProps {
  isJa: boolean;
  isLight: boolean;
  isSignedIn: boolean;
  cardSurfaceClass: string;
  dividerClass: string;
  onClickSound?: () => void;
}

const DOMAIN_META: Record<
  SyncDomainId,
  {
    icon: string;
    optIn: boolean;
    descJa: string;
    descEn: string;
  }
> = {
  music_library: {
    icon: 'Music',
    optIn: false,
    descJa: 'お気に入り曲・アルバム・アーティスト・プレイリストを端末間で統合',
    descEn: 'Merges favorite songs, albums, artists, and custom playlists across devices',
  },
  music_history: {
    icon: 'History',
    optIn: false,
    descJa: '直近120件までの再生履歴を上限付きで統合（容量超過防止）',
    descEn: 'Merges recent play history (capped at 120 tracks to protect quota)',
  },
  entertainment_watchlist: {
    icon: 'Bookmark',
    optIn: false,
    descJa: '映画・アニメ・動画のウォッチリストIDを端末間で統合',
    descEn: 'Merges movie, anime, and video watchlist IDs across devices',
  },
  music_taste_events: {
    icon: 'Sparkles',
    optIn: true,
    descJa: 'レコメンド用嗜好イベント（既定OFF・最大300件）',
    descEn: 'Recommendation taste signals (off by default, capped at 300 events)',
  },
  ai_conversations: {
    icon: 'MessageSquare',
    optIn: true,
    descJa: 'AI会話履歴（既定OFF・プライバシー／容量配慮・添付実体除外・最大20件）',
    descEn: 'AI chat threads (off by default, max 20 threads, attachment binaries excluded)',
  },
};

function statusLabel(status: ShellSyncStatus, isJa: boolean): string {
  switch (status) {
    case 'signed-out':
      return isJa ? '未ログイン' : 'Signed out';
    case 'disabled':
      return isJa ? 'オフ' : 'Off';
    case 'syncing':
      return isJa ? '同期中' : 'Syncing';
    case 'synced':
      return isJa ? '同期済み' : 'Synced';
    case 'offline':
      return isJa ? 'オフライン' : 'Offline';
    case 'error':
      return isJa ? 'エラー' : 'Error';
  }
}

function statusPillClass(status: ShellSyncStatus, isLight: boolean): string {
  switch (status) {
    case 'synced':
      return isLight
        ? 'bg-emerald-500/15 border-emerald-600/30 text-emerald-800'
        : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300';
    case 'syncing':
      return isLight
        ? 'bg-sky-500/15 border-sky-600/30 text-sky-800'
        : 'bg-sky-500/15 border-sky-400/35 text-sky-300';
    case 'offline':
      return isLight
        ? 'bg-amber-500/15 border-amber-600/30 text-amber-900'
        : 'bg-amber-500/15 border-amber-400/35 text-amber-300';
    case 'error':
      return isLight
        ? 'bg-rose-500/15 border-rose-600/30 text-rose-900'
        : 'bg-rose-500/15 border-rose-400/35 text-rose-300';
    default:
      return isLight
        ? 'bg-slate-900/5 border-slate-900/15 text-slate-600'
        : 'bg-white/10 border-white/15 text-white/60';
  }
}

export const CloudSyncDomainsCard: React.FC<CloudSyncDomainsCardProps> = ({
  isJa,
  isLight,
  isSignedIn,
  cardSurfaceClass,
  dividerClass,
  onClickSound,
}) => {
  const [prefs, setPrefs] = useState<CloudSyncDomainPrefs>(() => loadCloudSyncDomainPrefs());
  const [states, setStates] = useState<Record<SyncDomainId, DomainSyncState>>(() =>
    getAllDomainSyncStates()
  );
  const [syncingAll, setSyncingAll] = useState(false);

  useEffect(() => {
    const onStatus = (e: Event) => {
      const detail = (e as CustomEvent<Record<SyncDomainId, DomainSyncState>>).detail;
      if (detail) setStates(detail);
    };
    window.addEventListener(CLOUD_SYNC_STATUS_EVENT, onStatus as EventListener);
    return () => {
      window.removeEventListener(CLOUD_SYNC_STATUS_EVENT, onStatus as EventListener);
    };
  }, []);

  const handleToggle = (key: keyof CloudSyncDomainPrefs) => {
    onClickSound?.();
    const next = saveCloudSyncDomainPrefs({ [key]: !prefs[key] });
    setPrefs(next);
  };

  const handleSyncAllNow = async () => {
    if (!isSignedIn || syncingAll) return;
    onClickSound?.();
    setSyncingAll(true);
    try {
      await syncAllEnabledDomainsNow();
    } finally {
      setSyncingAll(false);
    }
  };

  const overallStatus: ShellSyncStatus = (() => {
    if (!isSignedIn) return 'signed-out';
    const enabledStates = ALL_SYNC_DOMAIN_IDS.filter((id) => prefs[id]).map((id) => states[id].status);
    if (enabledStates.length === 0) return 'disabled';
    if (enabledStates.includes('error')) return 'error';
    if (enabledStates.includes('offline')) return 'offline';
    if (enabledStates.includes('syncing') || syncingAll) return 'syncing';
    return 'synced';
  })();

  const subtleBox = isLight
    ? 'bg-slate-200/55 border-slate-300/70'
    : 'bg-black/20 border-white/10';

  return (
    <div className={`${cardSurfaceClass} divide-y ${dividerClass}`}>
      <div className="py-4 px-4 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-400/30 text-cyan-400 flex items-center justify-center shrink-0">
              <Icon name="Cloud" size={19} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[13px] font-bold tracking-tight">
                  {isJa ? 'アプリデータ同期（Allowlist・段階的）' : 'Expanded App Data Sync (Allowlist)'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${statusPillClass(
                    overallStatus,
                    isLight
                  )}`}
                >
                  {statusLabel(overallStatus, isJa)}
                </span>
              </div>
              <p className="text-[11px] opacity-60 mt-0.5 leading-snug">
                {!isSignedIn
                  ? isJa
                    ? '未ログインでもすべての機能が端末ローカルで動作します。ログインすると選択した項目のみ安全に統合同期されます。'
                    : 'All features work fully offline/signed out. Sign in to merge selected non-secret domains across devices.'
                  : isJa
                  ? 'ローカルを正として、ログイン中は選択した項目だけを端末間で非破壊マージします。同期失敗は通知と下に表示されます。'
                  : 'Local-first storage with non-destructive cloud merge while signed in. Sync errors always surface here and via alerts.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={!isSignedIn || syncingAll}
            onClick={() => void handleSyncAllNow()}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold transition shrink-0 ${
              !isSignedIn || syncingAll
                ? 'opacity-40 cursor-not-allowed bg-white/10'
                : 'bg-[var(--os-accent)] text-black hover:opacity-90 cursor-pointer'
            }`}
          >
            {syncingAll
              ? isJa
                ? '同期中…'
                : 'Syncing…'
              : isJa
              ? '今すぐ全同期'
              : 'Sync All Now'}
          </button>
        </div>

        {/* Per-domain Allowlist Controls */}
        <div className={`rounded-xl border divide-y ${subtleBox} ${dividerClass}`}>
          {ALL_SYNC_DOMAIN_IDS.map((domainId) => {
            const meta = DOMAIN_META[domainId];
            const st = states[domainId];
            const enabled = prefs[domainId];
            const label = isJa ? DOMAIN_LABELS[domainId].ja : DOMAIN_LABELS[domainId].en;
            const effectiveStatus: ShellSyncStatus = !isSignedIn
              ? 'signed-out'
              : !enabled
              ? 'disabled'
              : st.status;

            return (
              <div key={domainId} className="p-3 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Icon name={meta.icon} size={15} className="mt-0.5 opacity-75 shrink-0" />
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[12px] font-bold">{label}</span>
                      {meta.optIn && (
                        <span
                          className={`px-1.5 py-[1px] rounded text-[9.5px] font-bold border ${
                            isLight
                              ? 'bg-amber-500/12 border-amber-600/30 text-amber-900'
                              : 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                          }`}
                        >
                          Opt-in
                        </span>
                      )}
                      <span
                        className={`px-1.5 py-[1px] rounded-full text-[9.5px] font-bold border ${statusPillClass(
                          effectiveStatus,
                          isLight
                        )}`}
                      >
                        {statusLabel(effectiveStatus, isJa)}
                      </span>
                    </div>
                    <div className="text-[10.5px] opacity-60 leading-snug">
                      {isJa ? meta.descJa : meta.descEn}
                    </div>
                    {isSignedIn && enabled && (st.lastSyncedAt || st.itemCount > 0 || st.errorMessage) && (
                      <div className="text-[10px] opacity-55 flex flex-wrap items-center gap-x-2 gap-y-0.5 pt-0.5">
                        {st.itemCount > 0 && (
                          <span className="font-mono tabular-nums">
                            {isJa ? `${st.itemCount}件` : `${st.itemCount} items`}
                          </span>
                        )}
                        {st.lastSyncedAt && (
                          <span className="font-mono tabular-nums">
                            {isJa ? '最終: ' : 'Last: '}
                            {new Date(st.lastSyncedAt).toLocaleTimeString(isJa ? 'ja-JP' : 'en-US', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        )}
                        {st.errorMessage && (
                          <span className="text-rose-400 font-semibold break-all">
                            {st.errorCode ? `[${st.errorCode}] ` : ''}
                            {st.errorMessage}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <label className="relative inline-flex items-center shrink-0 cursor-pointer mt-0.5">
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={() => handleToggle(domainId)}
                    className="sr-only peer"
                    aria-label={label}
                  />
                  <div
                    className={`w-10 h-5.5 rounded-full transition-colors peer-checked:bg-[var(--os-accent)] ${
                      isLight ? 'bg-slate-400/60' : 'bg-white/20'
                    }`}
                  />
                  <div className="absolute left-0.5 top-0.5 w-4.5 h-4.5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-[18px]" />
                </label>
              </div>
            );
          })}

          {/* Game History Merge toggle */}
          <div className="p-3 flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <Icon name="Gamepad2" size={15} className="mt-0.5 opacity-75 shrink-0" />
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[12px] font-bold">
                    {isJa ? DOMAIN_LABELS.game_history.ja : DOMAIN_LABELS.game_history.en}
                  </span>
                </div>
                <div className="text-[10.5px] opacity-60 leading-snug">
                  {isJa
                    ? 'プレイ回数・累計時間を上書きせず、端末間で最大値・差分加算で安全にマージします'
                    : 'Merges game play counts and durations across devices instead of overwriting totals'}
                </div>
              </div>
            </div>
            <label className="relative inline-flex items-center shrink-0 cursor-pointer mt-0.5">
              <input
                type="checkbox"
                checked={prefs.game_history_merge}
                onChange={() => handleToggle('game_history_merge')}
                className="sr-only peer"
                aria-label={isJa ? DOMAIN_LABELS.game_history.ja : DOMAIN_LABELS.game_history.en}
              />
              <div
                className={`w-10 h-5.5 rounded-full transition-colors peer-checked:bg-[var(--os-accent)] ${
                  isLight ? 'bg-slate-400/60' : 'bg-white/20'
                }`}
              />
              <div className="absolute left-0.5 top-0.5 w-4.5 h-4.5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-[18px]" />
            </label>
          </div>
        </div>

        <p className="text-[10.5px] opacity-55 leading-relaxed">
          {isJa
            ? '同期除外（端末ローカル専用）: ウィンドウ位置・開閉状態、Lite Mode、PIN／パスワード、APIキー、OAuthトークン、Cookie、プロキシ設定'
            : 'Never synced (local-only): window states/positions, Lite Mode, PIN/passwords, API keys, OAuth tokens, cookies, and custom proxy settings.'}
        </p>
      </div>
    </div>
  );
};

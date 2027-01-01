// -------------------------------------------------------------------------
// GlassiumOS Isolated Flash / Ruffle Player Component (Step 13-2)
// - Lazy loads @ruffle-rs/ruffle@0.8.0 ONLY after explicit Click-to-Play
// - Strictly sandbox="allow-scripts allow-pointer-lock" (NO allow-same-origin)
// - Validated crypto-nonce postMessage bridge for volume, mute, pause, dispose
// - Distinguishes loading-runtime vs loading-swf states (no blank black box)
// - Surfaces unsupported AS3 / site-lock warnings & offers Mirror/HTML5 fallback
// -------------------------------------------------------------------------

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../Icon';
import {
  RUFFLE_CHANNEL,
  RUFFLE_VERSION,
  buildRuffleSandboxSrcDoc,
  generateRuffleNonce,
  isAllowedSwfUrl,
  probeSwfReachability,
} from './rufflePlayerConfig';

import {
  clearFlashSharedObject,
  loadFlashSharedObject,
  saveFlashSharedObject,
} from './flashSaveStore';

export interface RuffleIsolatedPlayerProps {
  gameId: string;
  title: string;
  sourceLabel: string;
  sourceColor?: string;
  swfUrl: string;
  sizeBytes?: number;
  isJa: boolean;
  onExit: () => void;
  onTryFallbackMirror?: () => void;
  fallbackLabel?: string;
  className?: string;
}

type RufflePhase =
  | 'idle'
  | 'probing'
  | 'loading-runtime'
  | 'loading-swf'
  | 'ready'
  | 'error';

export function RuffleIsolatedPlayer({
  gameId,
  title,
  sourceLabel,
  sourceColor = '#f59e0b',
  swfUrl,
  sizeBytes,
  isJa,
  onExit,
  onTryFallbackMirror,
  fallbackLabel,
  className = '',
}: RuffleIsolatedPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const probeAbortRef = useRef<AbortController | null>(null);

  const [phase, setPhase] = useState<RufflePhase>('idle');
  const [srcDoc, setSrcDoc] = useState<string | null>(null);
  const [nonce, setNonce] = useState<string>('');
  const [volume, setVolume] = useState<number>(0.85);
  const [muted, setMuted] = useState<boolean>(false);
  const [paused, setPaused] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [warningMessage, setWarningMessage] = useState<string>('');
  const [detectedSizeBytes, setDetectedSizeBytes] = useState<number | null>(
    typeof sizeBytes === 'number' ? sizeBytes : null
  );
  const [storageIsolated, setStorageIsolated] = useState<boolean | null>(null);
  const [virtualStorageReady, setVirtualStorageReady] = useState<boolean>(false);
  const [soSaveStatus, setSoSaveStatus] = useState<'none' | 'loaded' | 'saved-cloud' | 'saved-local' | 'oversized-cloud' | 'error'>('none');
  const [soBytes, setSoBytes] = useState<number>(0);
  const [showControlsHint, setShowControlsHint] = useState<boolean>(false);
  const pendingSoEntriesRef = useRef<Record<string, string> | null>(null);

  const validUrl = useMemo(() => isAllowedSwfUrl(swfUrl), [swfUrl]);

  const sendCommand = useCallback(
    (payload: Record<string, unknown>) => {
      const win = iframeRef.current?.contentWindow;
      if (!win || !nonce) return;
      try {
        win.postMessage({ channel: RUFFLE_CHANNEL, nonce, ...payload }, '*');
      } catch {
        // Ignore teardown race
      }
    },
    [nonce]
  );

  const disposeSandbox = useCallback(() => {
    probeAbortRef.current?.abort();
    probeAbortRef.current = null;
    sendCommand({ type: 'dispose' });
    setSrcDoc(null);
    setNonce('');
    setPaused(false);
  }, [sendCommand]);

  // Ensure complete teardown on unmount or swfUrl change so audio/timers never leak
  useEffect(() => {
    const frameEl = iframeRef.current;
    return () => {
      probeAbortRef.current?.abort();
      try {
        const win = frameEl?.contentWindow;
        if (win && nonce) {
          win.postMessage({ channel: RUFFLE_CHANNEL, nonce, type: 'dispose' }, '*');
        }
      } catch {
        // Ignore teardown race
      }
    };
  }, [nonce]);

  useEffect(() => {
    setDetectedSizeBytes(typeof sizeBytes === 'number' ? sizeBytes : null);
    setWarningMessage('');
    setErrorMessage('');
    setPhase('idle');
    setSrcDoc(null);
    setNonce('');
    setPaused(false);
    setSoSaveStatus('none');
    setSoBytes(0);
    let cancelled = false;
    void loadFlashSharedObject(gameId).then((res) => {
      if (cancelled) return;
      if (res.source !== 'none' && Object.keys(res.entries).length > 0) {
        setSoSaveStatus('loaded');
        setSoBytes(res.bytes);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [gameId, swfUrl, sizeBytes]);

  // Sync fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement && document.fullscreenElement === containerRef.current));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Strict postMessage listener (validates event.source, channel, and exact crypto nonce)
  useEffect(() => {
    if (!srcDoc || !nonce) return;
    const onMessage = (ev: MessageEvent) => {
      if (ev.source !== iframeRef.current?.contentWindow) return;
      const d = ev.data;
      if (!d || typeof d !== 'object') return;
      if (d.channel !== RUFFLE_CHANNEL || d.nonce !== nonce) return;

      switch (d.type) {
        case 'sandbox-check':
          if (typeof d.storageIsolated === 'boolean') {
            setStorageIsolated(d.storageIsolated);
          }
          if (typeof d.virtualStorageReady === 'boolean') {
            setVirtualStorageReady(d.virtualStorageReady);
          }
          break;
        case 'so-sync': {
          if (d.entries && typeof d.entries === 'object' && !Array.isArray(d.entries)) {
            const entries: Record<string, string> = {};
            for (const [k, v] of Object.entries(d.entries as Record<string, unknown>)) {
              if (typeof k === 'string' && typeof v === 'string') {
                entries[k] = v;
              }
            }
            pendingSoEntriesRef.current = entries;
            void saveFlashSharedObject(gameId, entries).then((res) => {
              if (!res.ok) {
                setSoSaveStatus('error');
                setWarningMessage(
                  res.message ||
                    (isJa
                      ? 'Flashセーブデータの保存に失敗しました。'
                      : 'Failed to persist Flash SharedObject.')
                );
                return;
              }
              setSoBytes(res.bytes);
              if (res.oversizedForCloud) {
                setSoSaveStatus('oversized-cloud');
              } else if (res.storedCloud) {
                setSoSaveStatus('saved-cloud');
              } else {
                setSoSaveStatus('saved-local');
              }
            });
          }
          break;
        }
        case 'loading-runtime':
          setPhase('loading-runtime');
          break;
        case 'loading-swf':
          setPhase('loading-swf');
          break;
        case 'ready':
          setPhase('ready');
          if (typeof d.storageIsolated === 'boolean') {
            setStorageIsolated(d.storageIsolated);
          }
          break;
        case 'warning':
          if (typeof d.message === 'string' && d.message.trim()) {
            setWarningMessage(d.message.trim());
          }
          break;
        case 'error':
          setErrorMessage(
            typeof d.message === 'string' && d.message.trim()
              ? d.message.trim()
              : isJa
              ? 'Ruffle プレイヤー内でエラーが発生しました。'
              : 'An error occurred inside the Ruffle player.'
          );
          setPhase('error');
          break;
        default:
          break;
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [srcDoc, nonce, isJa, gameId]);

  // Push volume/mute updates into sandbox
  useEffect(() => {
    if (!srcDoc || !nonce) return;
    sendCommand({ type: 'set-audio', volume, muted });
  }, [volume, muted, srcDoc, nonce, sendCommand]);

  const handleStart = useCallback(async () => {
    if (!validUrl) {
      setErrorMessage(
        isJa ? '無効な SWF URL（HTTPS 必須）です。' : 'Invalid SWF URL (HTTPS required).'
      );
      setPhase('error');
      return;
    }

    disposeSandbox();
    setWarningMessage('');
    setErrorMessage('');
    setPhase('probing');

    const controller = new AbortController();
    probeAbortRef.current = controller;
    const probe = await probeSwfReachability(swfUrl, controller.signal);
    if (controller.signal.aborted) return;

    if (!probe.ok) {
      setErrorMessage((isJa ? probe.reasonJa : probe.reason) || 'SWF reachability check failed.');
      setPhase('error');
      return;
    }

    if (probe.contentLength !== null) {
      setDetectedSizeBytes(probe.contentLength);
    }

    const savedSo = await loadFlashSharedObject(gameId);
    if (controller.signal.aborted) return;
    if (savedSo.source !== 'none' && Object.keys(savedSo.entries).length > 0) {
      setSoSaveStatus('loaded');
      setSoBytes(savedSo.bytes);
    }

    const freshNonce = generateRuffleNonce();
    const doc = buildRuffleSandboxSrcDoc({
      swfUrl,
      nonce: freshNonce,
      initialVolume: volume,
      initialMuted: muted,
      letterbox: 'on',
      initialSharedObjectEntries: savedSo.entries,
    });
    setNonce(freshNonce);
    setPhase('loading-runtime');
    setSrcDoc(doc);
  }, [validUrl, disposeSandbox, swfUrl, isJa, volume, muted, gameId]);

  const handleClearFlashSave = useCallback(async () => {
    await clearFlashSharedObject(gameId);
    pendingSoEntriesRef.current = null;
    setSoSaveStatus('none');
    setSoBytes(0);
  }, [gameId]);

  const handleTogglePause = () => {
    const next = !paused;
    setPaused(next);
    sendCommand({ type: next ? 'pause' : 'resume' });
  };

  const handleToggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      // Fullscreen may be restricted inside some preview iframes
    }
  };

  const handleExit = () => {
    disposeSandbox();
    onExit();
  };

  const sizeLabel =
    detectedSizeBytes !== null && detectedSizeBytes > 0
      ? detectedSizeBytes >= 1024 * 1024
        ? `${(detectedSizeBytes / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.max(1, Math.round(detectedSizeBytes / 1024))} KB`
      : null;

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full flex flex-col bg-[#070a14] text-white overflow-hidden select-none ${className}`}
    >
      {/* Main Viewport */}
      <div className="relative flex-1 min-h-0 w-full flex items-center justify-center bg-[#070a14]">
        {/* Isolated Opaque Sandbox iframe — strictly NO allow-same-origin */}
        {srcDoc && (
          <iframe
            ref={iframeRef}
            title={`Ruffle: ${title}`}
            srcDoc={srcDoc}
            sandbox="allow-scripts allow-pointer-lock"
            allow="fullscreen; autoplay"
            referrerPolicy="no-referrer"
            className="w-full h-full border-0 bg-[#070a14]"
          />
        )}

        {/* Click-to-Play Pre-Start Screen */}
        {phase === 'idle' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-[#0a1020] via-[#12162a] to-[#070a14]">
            <div className="max-w-md w-full rounded-3xl p-6 bg-white/[0.06] border border-white/15 backdrop-blur-2xl shadow-2xl space-y-4">
              <div className="flex items-center justify-center gap-2 flex-wrap">
                <span
                  className="px-2.5 py-1 rounded-lg text-[10px] font-bold tracking-wide border border-white/15 flex items-center gap-1.5"
                  style={{ background: 'rgba(15,23,42,0.85)' }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ background: sourceColor }}
                  />
                  <span>{sourceLabel}</span>
                </span>
                <span className="px-2.5 py-1 rounded-lg text-[10px] font-bold tracking-wide bg-amber-500/20 text-amber-200 border border-amber-400/40">
                  Flash · Ruffle {RUFFLE_VERSION}
                </span>
                {sizeLabel && (
                  <span className="px-2 py-1 rounded-lg text-[10px] font-mono text-white/75 bg-white/[0.08] border border-white/10">
                    {sizeLabel}
                  </span>
                )}
              </div>

              <div>
                <h3 className="text-xl font-bold tracking-tight text-white">{title}</h3>
                <p className="text-xs text-white/65 mt-1.5 leading-relaxed">
                  {isJa
                    ? '音声ポリシーおよび通信節約のため、クリック時に Ruffle ランタイム（隔離 iframe / allow-same-origin 無効）を遅延読み込みして起動します。'
                    : 'Click Start to lazily load Ruffle inside an isolated sandboxed iframe (no allow-same-origin) and begin playback.'}
                </p>
              </div>

              <div className="px-3.5 py-2.5 rounded-xl bg-sky-500/10 border border-sky-400/25 text-[11px] text-sky-100/90 leading-relaxed text-left space-y-1">
                <div>
                  {isJa
                    ? 'セーブデータ（SharedObject）：隔離実行（allow-same-origin 無し）を維持したまま、親アプリ経由の仮想ストレージで端末 IndexedDB に自動保存します。サインイン時は 195KB 以内のセーブをクラウドにも同期します。'
                    : 'Saves (SharedObject): Sandbox isolation stays strict (no allow-same-origin). Virtual storage persists saves to parent IndexedDB automatically, and syncs payloads ≤195 KB to cloud when signed in.'}
                </div>
                {soBytes > 0 && (
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-sky-300/20 text-[10.5px]">
                    <span className="text-emerald-200 font-semibold">
                      {isJa
                        ? `保存済みセーブあり（${Math.max(1, Math.round(soBytes / 1024))} KB）`
                        : `Saved data found (${Math.max(1, Math.round(soBytes / 1024))} KB)`}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleClearFlashSave()}
                      className="text-rose-300 hover:text-rose-200 underline cursor-pointer"
                    >
                      {isJa ? '削除' : 'Reset'}
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => void handleStart()}
                  className="w-full sm:w-auto px-6 py-2.5 rounded-xl text-xs font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 flex items-center justify-center gap-2 transition cursor-pointer shadow-lg"
                >
                  <Icon name="Play" size={14} />
                  <span>{isJa ? 'Flash を開始' : 'Start Flash'}</span>
                </button>
                {onTryFallbackMirror && (
                  <button
                    type="button"
                    onClick={onTryFallbackMirror}
                    className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold bg-white/[0.1] hover:bg-white/[0.16] text-white border border-white/15 flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <Icon name="RefreshCw" size={13} />
                    <span>{fallbackLabel || (isJa ? 'HTML5 / 別 Mirror を使う' : 'Try HTML5 / Other Mirror')}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Loading Overlay (distinguishes probing / loading-runtime / loading-swf) */}
        {(phase === 'probing' || phase === 'loading-runtime' || phase === 'loading-swf') && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[#070a14]/90 backdrop-blur-md">
            <div className="w-10 h-10 rounded-full border-2 border-amber-400/30 border-t-amber-400 animate-spin mb-4" />
            <div className="text-sm font-bold text-white">
              {phase === 'probing'
                ? isJa ? 'SWF の到達性を確認中...' : 'Checking SWF reachability...'
                : phase === 'loading-runtime'
                ? isJa ? `Ruffle 本体（v${RUFFLE_VERSION}）を読み込み中...` : `Loading Ruffle runtime (v${RUFFLE_VERSION})...`
                : isJa ? `SWF を読み込み中...${sizeLabel ? `（${sizeLabel}）` : ''}` : `Loading SWF...${sizeLabel ? ` (${sizeLabel})` : ''}`}
            </div>
            <div className="text-[11px] text-white/55 mt-1.5">
              {isJa ? '隔離サンドボックス（allow-same-origin なし）で起動しています' : 'Booting inside isolated sandbox (no allow-same-origin)'}
            </div>
          </div>
        )}

        {/* Error Display (Never blank black screen) */}
        {phase === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[#070a14]/95">
            <div className="max-w-md w-full rounded-2xl p-6 bg-rose-500/10 border border-rose-400/30 space-y-3">
              <div className="w-10 h-10 mx-auto rounded-xl bg-rose-500/20 flex items-center justify-center text-rose-300">
                <Icon name="AlertTriangle" size={20} />
              </div>
              <div className="text-sm font-bold text-rose-100">
                {isJa ? 'Flash ゲームを起動できませんでした' : 'Unable to Start Flash Game'}
              </div>
              <p className="text-xs text-rose-100/80 leading-relaxed break-words">
                {errorMessage}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => void handleStart()}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                >
                  {isJa ? '再試行' : 'Retry'}
                </button>
                {onTryFallbackMirror && (
                  <button
                    type="button"
                    onClick={onTryFallbackMirror}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer"
                  >
                    {fallbackLabel || (isJa ? '別 Mirror / HTML5 版を試す' : 'Try Another Mirror / HTML5')}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Non-fatal Ruffle Warning Banner (AS3 unsupported / site-lock notices) */}
        {warningMessage && phase !== 'error' && (
          <div className="absolute top-3 left-3 right-3 max-w-xl mx-auto px-3.5 py-2 rounded-xl bg-amber-950/90 border border-amber-400/40 backdrop-blur-md text-[11px] text-amber-100 flex items-start justify-between gap-2 shadow-lg">
            <div className="flex items-start gap-2 min-w-0">
              <Icon name="AlertTriangle" size={14} className="text-amber-300 shrink-0 mt-0.5" />
              <span className="break-words leading-snug">{warningMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setWarningMessage('')}
              className="text-amber-200/80 hover:text-white shrink-0 cursor-pointer"
              title={isJa ? '閉じる' : 'Dismiss'}
            >
              <Icon name="X" size={13} />
            </button>
          </div>
        )}
      </div>

      {/* Bottom Compact Control Bar */}
      <div className="shrink-0 px-3 sm:px-4 py-2 bg-slate-950/90 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/20 text-amber-200 border border-amber-400/35 shrink-0">
            Ruffle {RUFFLE_VERSION}
          </span>
          {storageIsolated !== null && (
            <span
              className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-emerald-500/15 text-emerald-200 border border-emerald-400/30 hidden sm:inline shrink-0"
              title={
                isJa
                  ? '親オリジンの localStorage は到達不能（隔離済み）。セーブは親アプリ調停の IndexedDB / クラウドに保存されます。'
                  : 'Parent localStorage is unreachable (isolated). Saves persist via parent-mediated IndexedDB/cloud.'
              }
            >
              {!storageIsolated
                ? isJa ? '注意: ストレージ分離確認中' : 'Checking isolation'
                : !virtualStorageReady
                ? isJa ? '隔離済み（メモリ限定）' : 'Isolated (Memory-only)'
                : soSaveStatus === 'saved-cloud'
                ? isJa ? '隔離維持・クラウド保存済み' : 'Isolated · Cloud Saved'
                : soSaveStatus === 'oversized-cloud'
                ? isJa ? '隔離維持・端末のみ保存（195KB超）' : 'Isolated · Local Only (>195KB)'
                : soSaveStatus === 'saved-local'
                ? isJa ? '隔離維持・端末保存済み' : 'Isolated · Saved Locally'
                : soSaveStatus === 'loaded'
                ? isJa ? '隔離維持・セーブ復元済み' : 'Isolated · Save Loaded'
                : soSaveStatus === 'error'
                ? isJa ? '隔離維持・セーブ失敗' : 'Isolated · Save Error'
                : isJa ? '隔離維持・自動永続化対応' : 'Isolated · Persistent Save Ready'}
            </span>
          )}
          <span className="text-[11px] text-white/55 truncate hidden md:inline">
            {isJa ? 'タップ操作はクリックとして動作します' : 'Touch taps act as mouse clicks'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {phase === 'ready' && (
            <button
              type="button"
              onClick={handleTogglePause}
              className="px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-white text-xs flex items-center gap-1 cursor-pointer"
              title={paused ? (isJa ? '再開' : 'Resume') : isJa ? '一時停止' : 'Pause'}
            >
              <Icon name={paused ? 'Play' : 'Pause'} size={13} />
              <span className="hidden sm:inline">
                {paused ? (isJa ? '再開' : 'Resume') : isJa ? '停止' : 'Pause'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="w-8 h-8 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-white flex items-center justify-center cursor-pointer"
            title={muted ? (isJa ? 'ミュート解除' : 'Unmute') : isJa ? 'ミュート' : 'Mute'}
          >
            <Icon name={muted || volume === 0 ? 'VolumeX' : 'Volume2'} size={14} />
          </button>

          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            onChange={(e) => {
              const v = Number(e.target.value);
              setVolume(v);
              if (v > 0 && muted) setMuted(false);
            }}
            aria-label={isJa ? 'Flash 音量' : 'Flash Volume'}
            className="w-16 sm:w-20 accent-amber-400 cursor-pointer"
          />

          <button
            type="button"
            onClick={() => setShowControlsHint((s) => !s)}
            className="w-8 h-8 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-white/80 flex items-center justify-center cursor-pointer"
            title={isJa ? '操作ヒント' : 'Controls Hint'}
          >
            <Icon name="HelpCircle" size={14} />
          </button>

          {onTryFallbackMirror && (
            <button
              type="button"
              onClick={onTryFallbackMirror}
              className="px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-xs text-white/90 flex items-center gap-1 cursor-pointer"
              title={fallbackLabel || (isJa ? '別 Mirror を試す' : 'Try Another Mirror')}
            >
              <Icon name="RefreshCw" size={12} />
              <span className="hidden md:inline">{isJa ? '別Mirror' : 'Mirror'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleToggleFullscreen()}
            className="w-8 h-8 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-white flex items-center justify-center cursor-pointer"
            title={isFullscreen ? (isJa ? '全画面終了' : 'Exit Fullscreen') : isJa ? '全画面' : 'Fullscreen'}
          >
            <Icon name={isFullscreen ? 'Minimize2' : 'Maximize2'} size={14} />
          </button>

          <button
            type="button"
            onClick={handleExit}
            className="px-2.5 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 border border-rose-400/30 text-xs font-semibold flex items-center gap-1 cursor-pointer"
            title={isJa ? 'プレイヤーを閉じる' : 'Close Player'}
          >
            <Icon name="X" size={13} />
            <span className="hidden sm:inline">{isJa ? '終了' : 'Close'}</span>
          </button>
        </div>
      </div>

      {/* Collapsible Touch / Keyboard Hint */}
      {showControlsHint && (
        <div className="absolute bottom-12 right-3 max-w-xs p-3 rounded-xl bg-slate-900/95 border border-white/15 text-[11px] text-white/80 leading-relaxed shadow-2xl">
          {isJa
            ? 'Flash ゲームは主にマウス（タップ）または矢印キー／Space を使用します。音が出ない場合はゲーム画面内をクリックしてください。'
            : 'Flash games typically use mouse/tap or Arrow keys & Space. Click inside the stage if audio stays silent.'}
        </div>
      )}
    </div>
  );
}

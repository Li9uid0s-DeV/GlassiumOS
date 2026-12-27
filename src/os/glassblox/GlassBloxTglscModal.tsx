// -------------------------------------------------------------------------
// GlassBlox TGLSC-Style Isolated Launcher Modal (Step 14-2)
// - Probes official Roblox WebClientApp settings & configured Wisp relay
// - Mounts an opaque sandbox="allow-scripts allow-pointer-lock" frame
//   (STRICTLY NO allow-same-origin, verifying localStorage isolation)
// - Always surfaces honest causes & Official Web Play fallback (never blank)
// -------------------------------------------------------------------------

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../Icon';
import { getDefaultWispUrl } from '../proxyService';
import {
  DEFAULT_ROBLOX_PATCH_RULES,
  TGLSC_CHANNEL,
  type ClientSettingsProbeResult,
  type WispProbeResult,
  buildTglscSandboxLaunchHtml,
  generateTglscNonce,
  openOfficialRobloxFallback,
  probeWebClientSettings,
  probeWispRelayAvailability,
} from './tglscLauncher';

export interface GlassBloxTglscModalProps {
  isOpen: boolean;
  placeId: number;
  gameTitle: string;
  isJa: boolean;
  onClose: () => void;
  onOpenOfficialProxy?: (placeId: number) => void;
  wispUrlOverride?: string;
}

type LaunchStage = 'probing' | 'ready' | 'error';

export function GlassBloxTglscModal({
  isOpen,
  placeId,
  gameTitle,
  isJa,
  onClose,
  onOpenOfficialProxy,
  wispUrlOverride,
}: GlassBloxTglscModalProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [stage, setStage] = useState<LaunchStage>('probing');
  const [settingsResult, setSettingsResult] = useState<ClientSettingsProbeResult | null>(null);
  const [wispResult, setWispResult] = useState<WispProbeResult | null>(null);
  const [sandboxDoc, setSandboxDoc] = useState<string | null>(null);
  const [nonce, setNonce] = useState<string>('');
  const [storageIsolated, setStorageIsolated] = useState<boolean | null>(null);

  const runChecks = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStage('probing');
    setSettingsResult(null);
    setWispResult(null);
    setSandboxDoc(null);
    setStorageIsolated(null);

    const wispUrl = wispUrlOverride || getDefaultWispUrl();
    const [csRes, wispRes] = await Promise.all([
      probeWebClientSettings(DEFAULT_ROBLOX_PATCH_RULES, controller.signal),
      probeWispRelayAvailability(wispUrl),
    ]);

    if (controller.signal.aborted) return;
    setSettingsResult(csRes);
    setWispResult(wispRes);

    if (!csRes.ok) {
      setStage('error');
      return;
    }

    const freshNonce = generateTglscNonce();
    setNonce(freshNonce);
    setSandboxDoc(
      buildTglscSandboxLaunchHtml({
        placeId,
        gameTitle,
        wispUrl,
        totalFlags: csRes.totalFlags,
        appliedPatchCount: csRes.appliedCount,
        nonce: freshNonce,
        isJa,
      })
    );
    setStage('ready');
  }, [gameTitle, isJa, placeId, wispUrlOverride]);

  useEffect(() => {
    if (!isOpen) {
      abortRef.current?.abort();
      setSandboxDoc(null);
      setNonce('');
      return;
    }
    void runChecks();
    return () => {
      abortRef.current?.abort();
    };
  }, [isOpen, runChecks]);

  useEffect(() => {
    if (!sandboxDoc || !nonce) return;
    const onMessage = (ev: MessageEvent) => {
      if (ev.source !== iframeRef.current?.contentWindow) return;
      const d = ev.data;
      if (!d || typeof d !== 'object') return;
      if (d.channel !== TGLSC_CHANNEL || d.nonce !== nonce) return;
      if (d.type === 'sandbox-ready' && typeof d.storageIsolated === 'boolean') {
        setStorageIsolated(d.storageIsolated);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [sandboxDoc, nonce]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={isJa ? 'TGLSC 隔離ランチャー' : 'TGLSC Isolated Launcher'}
    >
      <div className="w-full max-w-2xl rounded-3xl overflow-hidden bg-slate-950/95 border border-white/15 shadow-2xl text-white flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/20 text-amber-200 border border-amber-400/35">
                TGLSC Proxy Mode
              </span>
              {storageIsolated === true && (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/20 text-emerald-200 border border-emerald-400/35">
                  {isJa ? 'localStorage 隔離済み' : 'localStorage Isolated'}
                </span>
              )}
            </div>
            <h3 className="text-sm sm:text-base font-bold truncate mt-1">
              {gameTitle} <span className="text-white/45 font-mono text-xs">#{placeId}</span>
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center cursor-pointer shrink-0"
            title={isJa ? '閉じる' : 'Close'}
          >
            <Icon name="X" size={16} />
          </button>
        </div>

        {/* Diagnostic Status Rows */}
        <div className="px-5 py-3 bg-white/[0.03] border-b border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
          <div className="px-3 py-2 rounded-xl bg-black/30 border border-white/10 flex items-center justify-between gap-2">
            <span className="text-white/70 truncate">WebClientApp CDN</span>
            <span
              className={`font-mono font-bold shrink-0 ${
                !settingsResult
                  ? 'text-amber-300'
                  : settingsResult.ok
                  ? 'text-emerald-300'
                  : 'text-rose-300'
              }`}
            >
              {!settingsResult
                ? isJa ? '確認中…' : 'Probing…'
                : settingsResult.ok
                ? `200 · ${settingsResult.totalFlags} flags`
                : `ERR ${settingsResult.statusCode || ''}`}
            </span>
          </div>
          <div className="px-3 py-2 rounded-xl bg-black/30 border border-white/10 flex items-center justify-between gap-2">
            <span className="text-white/70 truncate">Wisp Relay</span>
            <span
              className={`font-mono font-bold shrink-0 ${
                !wispResult
                  ? 'text-amber-300'
                  : wispResult.ok
                  ? 'text-emerald-300'
                  : 'text-amber-300'
              }`}
            >
              {!wispResult
                ? isJa ? '確認中…' : 'Probing…'
                : wispResult.ok
                ? `OK · ${wispResult.latencyMs}ms`
                : isJa ? '未接続 (要BACK-ALL-2)' : 'Offline (BACK-ALL-2)'}
            </span>
          </div>
        </div>

        {/* Body / Sandbox Frame */}
        <div className="relative flex-1 min-h-[260px] bg-[#070a14] flex items-center justify-center">
          {stage === 'probing' && (
            <div className="p-8 text-center space-y-3">
              <div className="w-9 h-9 mx-auto rounded-full border-2 border-sky-400/30 border-t-sky-400 animate-spin" />
              <div className="text-xs font-medium text-white/80">
                {isJa
                  ? '公式 Roblox 設定 CDN と Wisp リレーを検証しています...'
                  : 'Checking official Roblox settings CDN and Wisp relay...'}
              </div>
            </div>
          )}

          {stage === 'error' && (
            <div className="p-6 max-w-md text-center space-y-3">
              <div className="w-10 h-10 mx-auto rounded-xl bg-rose-500/20 text-rose-300 flex items-center justify-center">
                <Icon name="AlertTriangle" size={20} />
              </div>
              <div className="text-sm font-bold text-rose-100">
                {isJa ? 'クライアント改変モードの事前確認に失敗しました' : 'Proxy Launch Check Failed'}
              </div>
              <p className="text-xs text-rose-100/80 leading-relaxed">
                {(isJa ? settingsResult?.reasonJa : settingsResult?.reason) ||
                  (isJa ? wispResult?.reasonJa : wispResult?.reason) ||
                  (isJa ? '通信に失敗しました。' : 'Network check failed.')}
              </p>
            </div>
          )}

          {stage === 'ready' && sandboxDoc && (
            <iframe
              ref={iframeRef}
              title={`GlassBlox Isolated Sandbox: ${gameTitle}`}
              srcDoc={sandboxDoc}
              sandbox="allow-scripts allow-pointer-lock"
              referrerPolicy="no-referrer"
              className="w-full h-[290px] border-0 bg-[#070a14]"
            />
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-white/10 bg-slate-950 flex flex-wrap items-center justify-between gap-2.5">
          <div className="text-[11px] text-white/55">
            {wispResult && !wispResult.ok
              ? isJa
                ? '中継未接続のため公式 Web Play での起動をおすすめします。'
                : 'Relay unavailable — please launch via Official Web Play fallback.'
              : isJa
              ? '隔離フレーム（allow-same-origin なし）で実行されます。'
              : 'Runs inside an isolated sandbox without allow-same-origin.'}
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
            <button
              type="button"
              onClick={() => void runChecks()}
              className="px-3 py-2 rounded-xl text-xs font-semibold bg-white/[0.1] hover:bg-white/[0.18] text-white cursor-pointer"
            >
              {isJa ? '再確認' : 'Retry'}
            </button>
            {onOpenOfficialProxy && (
              <button
                type="button"
                onClick={() => openOfficialRobloxFallback(placeId)}
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-white/[0.06] hover:bg-white/[0.14] border border-white/15 text-slate-200 flex items-center gap-1 cursor-pointer"
                title={isJa ? 'プロキシを使わず公式ページを新規タブで開く' : 'Open directly in a new tab'}
              >
                <Icon name="ExternalLink" size={12} />
                <span>{isJa ? '直接開く' : 'Direct'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (onOpenOfficialProxy) {
                  onOpenOfficialProxy(placeId);
                  onClose();
                } else {
                  openOfficialRobloxFallback(placeId);
                }
              }}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-sky-400 hover:bg-sky-300 text-slate-950 flex items-center gap-1.5 cursor-pointer"
            >
              <Icon name={onOpenOfficialProxy ? 'Globe' : 'ExternalLink'} size={13} />
              <span>
                {onOpenOfficialProxy
                  ? isJa
                    ? 'Proxy で公式を開く'
                    : 'Open Official via Proxy'
                  : isJa
                  ? '公式 Web Play で開く'
                  : 'Open Official Web Play'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

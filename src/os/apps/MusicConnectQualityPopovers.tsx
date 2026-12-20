import React, { useEffect, useState } from 'react';
import { Icon, type IconName } from '../Icon';
import type { AudioQualityTier, MonochromeTrack } from '../proxyService';
import {
  globalAudio,
  type AudioQualityDiagnostics,
  type SpatialRoomModel,
} from '../globalAudioManager';
import {
  glassiumConnect,
  type ConnectDevice,
  type GlassiumConnectSnapshot,
  type LocalAudioOutputDevice,
} from '../glassiumConnectService';

/* ============================================================================
   1. Amazon Music-Style Audio Quality Badge Chip
   ============================================================================ */
export const QualityBadgeChip: React.FC<{
  tier: AudioQualityTier;
  compact?: boolean;
  onClick?: (e: React.MouseEvent) => void;
  title?: string;
}> = ({ tier, compact = false, onClick, title }) => {
  const styles =
    tier === 'DOLBY ATMOS'
      ? 'bg-sky-500/15 text-sky-300 border-sky-400/35 hover:bg-sky-500/25'
      : tier === 'ULTRA HD'
      ? 'bg-amber-500/15 text-amber-300 border-amber-400/35 hover:bg-amber-500/25'
      : tier === 'HD'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35 hover:bg-emerald-500/25'
      : 'bg-white/10 text-white/70 border-white/15 hover:bg-white/15';

  const label = compact && tier === 'DOLBY ATMOS' ? 'ATMOS' : tier;

  const baseClass = `inline-flex items-center gap-1 rounded border font-mono font-bold tracking-wider uppercase whitespace-nowrap transition ${
    compact ? 'px-1.5 py-[1px] text-[9px]' : 'px-2 py-0.5 text-[10px]'
  } ${styles} ${onClick ? 'cursor-pointer' : ''}`;

  if (onClick) {
    return (
      <button type="button" onClick={onClick} title={title} className={baseClass}>
        {tier === 'DOLBY ATMOS' && <Icon name="Radio" size={10} fluent={false} />}
        <span>{label}</span>
      </button>
    );
  }

  return (
    <span title={title} className={baseClass}>
      {tier === 'DOLBY ATMOS' && <Icon name="Radio" size={10} fluent={false} />}
      <span>{label}</span>
    </span>
  );
};

/* ============================================================================
   2. Amazon Music-Style Audio Quality & Device Capability Diagnostics Popover
   ============================================================================ */
export const AudioQualityDiagnosticsPopover: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  isJa: boolean;
  accentHex: string;
}> = ({ isOpen, onClose, isJa, accentHex }) => {
  const [diag, setDiag] = useState<AudioQualityDiagnostics>(() => globalAudio.getQualityDiagnostics());
  const [isProbing, setIsProbing] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let mounted = true;
    setIsProbing(true);
    globalAudio
      .probeDeviceAudioCapability(true)
      .then(() => {
        if (mounted) {
          setDiag(globalAudio.getQualityDiagnostics());
          setIsProbing(false);
        }
      })
      .catch(() => {
        if (mounted) setIsProbing(false);
      });

    const unsub = globalAudio.subscribe(() => {
      if (mounted) setDiag(globalAudio.getQualityDiagnostics());
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const cap = diag.deviceCapability;
  const rooms: Array<{ id: SpatialRoomModel; labelJa: string; labelEn: string }> = [
    { id: 'studio', labelJa: 'スタジオ', labelEn: 'Studio' },
    { id: 'theater', labelJa: 'シアター', labelEn: 'Theater' },
    { id: 'binaural', labelJa: 'バイノーラル', labelEn: 'Binaural' },
    { id: 'concert-hall', labelJa: 'ホール', labelEn: 'Hall' },
  ];

  return (
    <div className="w-[340px] max-w-[92vw] rounded-2xl border border-white/15 bg-zinc-950/92 backdrop-blur-2xl shadow-2xl p-4 space-y-3.5 text-white select-none">
      <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-2">
          <Icon name="Headphones" size={16} fluent={false} className="text-amber-300" />
          <span className="text-xs font-bold tracking-tight">
            {isJa ? 'オーディオ音質診断' : 'Audio Quality Diagnostics'}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg text-white/55 hover:text-white hover:bg-white/10 transition cursor-pointer"
        >
          <Icon name="X" size={14} fluent={false} />
        </button>
      </div>

      {/* 3-Tier Signal Path Comparison */}
      <div className="space-y-2.5">
        {/* 1. Track Max Quality */}
        <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-white/55">
              {isJa ? '1. 楽曲の最高音質' : '1. Track Max Quality'}
            </span>
            <QualityBadgeChip tier={diag.trackMaxTier} compact />
          </div>
          <div className="text-xs font-mono tabular-nums font-semibold text-white">
            {diag.trackMaxSpec}
          </div>
        </div>

        {/* 2. Device Max Capability */}
        <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-white/55">
              {isJa ? '2. デバイス対応最高音質' : '2. Device Capability'}
            </span>
            <div className="flex items-center gap-1.5">
              {isProbing && <Icon name="Loader2" size={11} fluent={false} className="animate-spin text-white/60" />}
              <QualityBadgeChip tier={cap.maxTier} compact />
            </div>
          </div>
          <div className="text-xs font-mono tabular-nums font-semibold text-white">
            {cap.maxSpecLabel}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[10px] text-white/65">
            <span className="inline-flex items-center gap-1">
              <Icon
                name={cap.outputKind === 'bluetooth' ? 'Bluetooth' : 'Volume2'}
                size={11}
                fluent={false}
              />
              <span className="truncate max-w-[180px]">{cap.outputDeviceLabel}</span>
            </span>
            <span className="font-mono tabular-nums text-white/50">
              E-AC-3: {cap.supportsAtmosEac3 ? 'YES' : 'NO'} · FLAC: {cap.supportsFlac ? 'YES' : 'NO'}
            </span>
          </div>
          <p className="text-[10px] text-white/55 leading-relaxed">
            {isJa ? cap.bandwidthNoteJa : cap.bandwidthNoteEn}
          </p>
        </div>

        {/* 3. Currently Playing Output */}
        <div className="rounded-xl bg-white/[0.06] border border-white/15 p-3 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-white/70">
              {isJa ? '3. 現在再生中の最終出力' : '3. Active Playback Output'}
            </span>
            <QualityBadgeChip tier={diag.currentOutputTier} compact />
          </div>
          <div className="text-xs font-mono tabular-nums font-bold text-white">
            {diag.currentOutputSpec}
          </div>
          {diag.atmosFallbackUsed && (
            <div className="text-[10px] text-sky-300 flex items-center gap-1.5">
              <Icon name="ShieldCheck" size={12} fluent={false} />
              <span>
                {isJa
                  ? 'Atmos非対応ブラウザを検出 → FLACロスレスへ自動フォールバック済'
                  : 'Silent Atmos → Lossless FLAC auto-fallback active'}
              </span>
            </div>
          )}
          <div className="text-[10px] text-white/55 font-mono">
            EQ: {diag.eqActive ? `ON (${diag.eqPresetName})` : 'BYPASS'}
          </div>
        </div>
      </div>

      {/* Spatial Audio HRTF DSP Toggle */}
      <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Icon name="Radio" size={14} fluent={false} style={{ color: accentHex }} />
            <div>
              <div className="text-xs font-bold text-white">
                {isJa ? '空間オーディオ DSP (HRTF 3D)' : 'Spatial Audio DSP (HRTF 3D)'}
              </div>
              <div className="text-[10px] text-white/55">
                {isJa ? 'PannerNode HRTF + 残響音場処理' : 'PannerNode HRTF + Convolution Reverb'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => globalAudio.setDolbyAtmos(!diag.spatialDspActive)}
            style={diag.spatialDspActive ? { backgroundColor: accentHex } : undefined}
            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition cursor-pointer ${
              diag.spatialDspActive
                ? 'text-slate-950'
                : 'bg-white/10 text-white/75 hover:bg-white/20'
            }`}
          >
            {diag.spatialDspActive ? 'ON' : 'OFF'}
          </button>
        </div>

        {diag.spatialDspActive && (
          <div className="grid grid-cols-4 gap-1">
            {rooms.map((rm) => {
              const active = diag.spatialRoomModel === rm.id;
              return (
                <button
                  key={rm.id}
                  type="button"
                  onClick={() => globalAudio.setSpatialDetails({ roomModel: rm.id })}
                  className={`py-1 rounded-md text-[10px] font-semibold transition cursor-pointer ${
                    active
                      ? 'bg-white text-slate-950'
                      : 'bg-white/[0.07] text-white/75 hover:bg-white/15'
                  }`}
                >
                  {isJa ? rm.labelJa : rm.labelEn}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
   3. Glassium Connect (Spotify Connect-Style) & Output Device Popover
   ============================================================================ */
export const GlassiumConnectPopover: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  snapshot: GlassiumConnectSnapshot;
  isJa: boolean;
  accentHex: string;
  onTransferToDevice: (deviceId: string) => void;
  onReclaimLocal: () => void;
  onStatusToast: (msg: string) => void;
}> = ({
  isOpen,
  onClose,
  snapshot,
  isJa,
  accentHex,
  onTransferToDevice,
  onReclaimLocal,
  onStatusToast,
}) => {
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(snapshot.localDeviceName);
  const [localOutputs, setLocalOutputs] = useState<LocalAudioOutputDevice[]>([]);
  const [activeSinkId, setActiveSinkId] = useState<string>(() => globalAudio.getActiveSinkId());

  useEffect(() => {
    setNameDraft(snapshot.localDeviceName);
  }, [snapshot.localDeviceName]);

  useEffect(() => {
    if (!isOpen) return;
    glassiumConnect.enumerateLocalAudioOutputs().then(setLocalOutputs);
    setActiveSinkId(globalAudio.getActiveSinkId());
  }, [isOpen]);

  if (!isOpen) return null;

  const deviceIcon = (type: ConnectDevice['deviceType']): IconName => {
    if (type === 'mobile') return 'Smartphone';
    if (type === 'tv') return 'Tv';
    return 'Monitor';
  };

  const relationBadge = (relation: ConnectDevice['relation']) => {
    if (relation === 'account') {
      return {
        label: isJa ? 'Glassium アカウント' : 'Glassium Account',
        icon: 'User' as IconName,
        cls: 'text-sky-300 bg-sky-500/15 border-sky-400/30',
      };
    }
    if (relation === 'tab') {
      return {
        label: isJa ? '同一ブラウザタブ' : 'Same Browser Tab',
        icon: 'Layers' as IconName,
        cls: 'text-violet-300 bg-violet-500/15 border-violet-400/30',
      };
    }
    return {
      label: isJa ? '同一 Wi-Fi' : 'Same Wi-Fi',
      icon: 'Wifi' as IconName,
      cls: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/30',
    };
  };

  const handleSaveName = () => {
    if (nameDraft.trim()) {
      glassiumConnect.setDeviceName(nameDraft.trim());
    }
    setEditingName(false);
  };

  const handleRemotePrompt = async () => {
    const res = await globalAudio.promptRemotePlayback();
    if (res.ok) {
      onStatusToast(isJa ? '外部Cast機器へ接続を開始しました' : 'Casting to external display/speaker');
    } else if (res.reason === 'unsupported') {
      onStatusToast(
        isJa
          ? 'このブラウザは Remote Playback API (Chromecast等) に未対応です'
          : 'Remote Playback API is not supported in this browser'
      );
    }
  };

  const handleSelectSink = async (deviceId: string, label: string) => {
    const ok = await globalAudio.setSinkId(deviceId);
    if (ok) {
      setActiveSinkId(deviceId);
      onStatusToast(isJa ? `出力先を「${label}」に切替ました` : `Switched output to "${label}"`);
    } else {
      onStatusToast(
        isJa
          ? 'このブラウザでは出力デバイス切替 (setSinkId) が制限されています'
          : 'Audio output switching (setSinkId) is unavailable in this browser'
      );
    }
  };

  const otherDevices = snapshot.devices.filter((d) => !d.isSelf);

  return (
    <div className="w-[340px] max-w-[92vw] rounded-2xl border border-white/15 bg-zinc-950/92 backdrop-blur-2xl shadow-2xl p-4 space-y-3.5 text-white select-none max-h-[75vh] overflow-y-auto">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-2">
          <Icon name="Radio" size={16} fluent={false} style={{ color: accentHex }} />
          <div>
            <div className="text-xs font-bold tracking-tight">Glassium Connect</div>
            <div className="text-[10px] text-white/55">
              {snapshot.accountEmail
                ? `${isJa ? 'アカウント同期中' : 'Account synced'}: ${snapshot.accountEmail}`
                : isJa
                ? '同一Wi-Fi・同一ブラウザ自動検出中'
                : 'Discovering Wi-Fi & browser devices'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg text-white/55 hover:text-white hover:bg-white/10 transition cursor-pointer"
        >
          <Icon name="X" size={14} fluent={false} />
        </button>
      </div>

      {/* Current Device Card (with inline rename) */}
      <div className="rounded-xl bg-white/[0.06] border border-white/15 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
              style={{ backgroundColor: `${accentHex}28`, color: accentHex }}
            >
              <Icon name={deviceIcon(snapshot.localDeviceType)} size={16} fluent={false} />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-semibold text-white/55 uppercase">
                {snapshot.remoteTargetDevice
                  ? isJa
                    ? 'リモコンモード中（この端末）'
                    : 'Remote Control Mode (This Device)'
                  : isJa
                  ? 'このデバイスで再生中'
                  : 'Playing on This Device'}
              </div>
              {editingName ? (
                <div className="flex items-center gap-1 mt-0.5">
                  <input
                    type="text"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveName();
                      if (e.key === 'Escape') setEditingName(false);
                    }}
                    autoFocus
                    className="bg-black/60 border border-white/25 rounded px-1.5 py-0.5 text-xs text-white outline-none w-36"
                  />
                  <button
                    type="button"
                    onClick={handleSaveName}
                    className="p-1 rounded bg-white text-slate-950 cursor-pointer"
                  >
                    <Icon name="Check" size={11} fluent={false} />
                  </button>
                </div>
              ) : (
                <div className="text-xs font-bold text-white truncate">{snapshot.localDeviceName}</div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {!editingName && (
              <button
                type="button"
                onClick={() => setEditingName(true)}
                title={isJa ? 'デバイス名を変更' : 'Rename device'}
                className="p-1.5 rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                <Icon name="PenTool" size={12} fluent={false} />
              </button>
            )}
            {snapshot.remoteTargetDevice && (
              <button
                type="button"
                onClick={onReclaimLocal}
                className="px-2 py-1 rounded-lg bg-white text-slate-950 text-[10px] font-bold cursor-pointer"
              >
                {isJa ? 'この端末に戻す' : 'Play Here'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Connected Peer Devices (Account / Same Wi-Fi / Same Browser Tab) */}
      <div className="space-y-1.5">
        <div className="text-[10px] font-bold uppercase tracking-wider text-white/50 px-1">
          {isJa ? '接続可能な Glassium デバイス' : 'Available Glassium Devices'}
        </div>

        {otherDevices.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/15 bg-white/[0.02] p-3 text-[11px] text-white/55 leading-relaxed">
            {isJa
              ? '他の端末または別タブで Glassium Music を開くと、ここに自動表示されてワンクリックで再生を引き継げます。'
              : 'Open Glassium Music on another device or browser tab to see it here and transfer playback in one click.'}
          </div>
        ) : (
          <div className="space-y-1.5">
            {otherDevices.map((dev) => {
              const badge = relationBadge(dev.relation);
              const isRemoteTarget = snapshot.remoteTargetDeviceId === dev.deviceId;
              return (
                <button
                  key={dev.deviceId}
                  type="button"
                  onClick={() => onTransferToDevice(dev.deviceId)}
                  style={isRemoteTarget ? { borderColor: accentHex } : undefined}
                  className={`w-full text-left rounded-xl border p-2.5 transition flex items-center justify-between gap-2.5 cursor-pointer ${
                    isRemoteTarget
                      ? 'bg-white/[0.12]'
                      : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.09]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center shrink-0 text-white/85">
                      <Icon name={deviceIcon(dev.deviceType)} size={15} fluent={false} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate flex items-center gap-1.5">
                        <span className="truncate">{dev.deviceName}</span>
                        {isRemoteTarget && (
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: accentHex }}
                          />
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-[1px] rounded text-[9px] font-semibold border ${badge.cls}`}
                        >
                          <Icon name={badge.icon} size={9} fluent={false} />
                          <span>{badge.label}</span>
                        </span>
                        {dev.track && (
                          <span className="text-[10px] text-white/55 truncate max-w-[110px]">
                            {dev.isPlaying ? '▶ ' : ''}
                            {dev.track.title}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <Icon name="ChevronRight" size={14} fluent={false} className="text-white/45 shrink-0" />
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Chromecast / Smart TV (Remote Playback API) */}
      <div className="space-y-1.5 pt-1 border-t border-white/10">
        <button
          type="button"
          onClick={handleRemotePrompt}
          className="w-full flex items-center justify-between rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 px-3 py-2.5 text-left transition cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <Icon name="Tv" size={15} fluent={false} className="text-white/80" />
            <div>
              <div className="text-xs font-semibold text-white">
                {isJa ? 'Chromecast / スマートTVへキャスト' : 'Cast to Chromecast / Smart TV'}
              </div>
              <div className="text-[10px] text-white/50">Remote Playback API</div>
            </div>
          </div>
          <Icon name="ExternalLink" size={13} fluent={false} className="text-white/50" />
        </button>
      </div>

      {/* Local Audio Output Switcher (setSinkId) */}
      {localOutputs.length > 0 && (
        <div className="space-y-1.5 pt-1 border-t border-white/10">
          <div className="text-[10px] font-bold uppercase tracking-wider text-white/50 px-1">
            {isJa ? 'ローカル出力デバイス切替' : 'Local Audio Outputs'}
          </div>
          <div className="space-y-1 max-h-32 overflow-y-auto">
            {localOutputs.map((out) => {
              const active = out.deviceId === activeSinkId || (activeSinkId === 'default' && out.isDefault);
              return (
                <button
                  key={out.deviceId}
                  type="button"
                  onClick={() => handleSelectSink(out.deviceId, out.label)}
                  className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition cursor-pointer ${
                    active
                      ? 'bg-white/15 text-white font-semibold'
                      : 'bg-white/[0.03] hover:bg-white/[0.08] text-white/75'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Icon
                      name={out.isBluetooth ? 'Bluetooth' : 'Headphones'}
                      size={13}
                      fluent={false}
                      className="shrink-0 text-white/70"
                    />
                    <span className="truncate">{out.label}</span>
                  </div>
                  {active && <Icon name="Check" size={13} fluent={false} style={{ color: accentHex }} />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   4. Apple Music-Style Unified Queue & History Slide Drawer
   ============================================================================ */
export const QueueHistoryDrawer: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  isJa: boolean;
  accentHex: string;
  currentTrack: MonochromeTrack | null;
  priorityQueue: MonochromeTrack[];
  upNextQueue: MonochromeTrack[];
  history: MonochromeTrack[];
  onPlayTrack: (track: MonochromeTrack) => void;
  onRemovePriority: (index: number) => void;
  onRemoveUpNext: (index: number) => void;
  onMoveUpNext: (fromIndex: number, toIndex: number) => void;
  onMovePriority: (fromIndex: number, toIndex: number) => void;
  onClearQueue: () => void;
  onClearHistory: () => void;
}> = ({
  isOpen,
  onClose,
  isJa,
  accentHex,
  currentTrack,
  priorityQueue,
  upNextQueue,
  history,
  onPlayTrack,
  onRemovePriority,
  onRemoveUpNext,
  onMoveUpNext,
  onMovePriority,
  onClearQueue,
  onClearHistory,
}) => {
  const [tab, setTab] = useState<'queue' | 'history'>('queue');
  const [dragInfo, setDragInfo] = useState<{ list: 'priority' | 'upnext'; index: number } | null>(
    null
  );

  if (!isOpen) return null;

  const totalQueued = priorityQueue.length + upNextQueue.length;

  return (
    <div className="absolute inset-y-0 right-0 z-40 w-[340px] max-w-[92vw] border-l border-white/12 bg-zinc-950/88 backdrop-blur-2xl shadow-2xl flex flex-col text-white select-none">
      {/* Header + Segmented Queue / History Switch */}
      <div className="p-3.5 border-b border-white/10 space-y-2.5 shrink-0">
        <div className="flex items-center justify-between">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white/[0.06] border border-white/10">
            <button
              type="button"
              onClick={() => setTab('queue')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                tab === 'queue' ? 'bg-white text-slate-950' : 'text-white/70 hover:text-white'
              }`}
            >
              <Icon name="ListMusic" size={13} fluent={false} />
              <span>{isJa ? '次に再生' : 'Up Next'}</span>
              {totalQueued > 0 && (
                <span className="text-[10px] font-mono opacity-75">({totalQueued})</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                tab === 'history' ? 'bg-white text-slate-950' : 'text-white/70 hover:text-white'
              }`}
            >
              <Icon name="History" size={13} fluent={false} />
              <span>{isJa ? '履歴' : 'History'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition cursor-pointer"
            title={isJa ? '閉じる' : 'Close'}
          >
            <Icon name="X" size={15} fluent={false} />
          </button>
        </div>

        {/* Now Playing Strip */}
        {currentTrack && (
          <div className="flex items-center gap-2.5 p-2 rounded-xl bg-white/[0.06] border border-white/10">
            <div className="w-10 h-10 rounded-lg overflow-hidden bg-white/10 shrink-0">
              {currentTrack.artworkUrl ? (
                <img
                  src={currentTrack.artworkUrl}
                  alt={currentTrack.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Icon name="Music" size={16} fluent={false} className="text-white/50" />
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: accentHex }}>
                {isJa ? '再生中' : 'Now Playing'}
              </div>
              <div className="text-xs font-bold text-white truncate">{currentTrack.title}</div>
              <div className="text-[11px] text-white/60 truncate">{currentTrack.artist}</div>
            </div>
          </div>
        )}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-4">
        {tab === 'queue' ? (
          <>
            {/* Priority Queue ("Play Next") */}
            {priorityQueue.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-white/55">
                    {isJa ? '次に割り込み再生' : 'Play Next'}
                  </span>
                </div>
                {priorityQueue.map((tr, idx) => (
                  <div
                    key={`prio-${tr.id}-${idx}`}
                    draggable
                    onDragStart={() => setDragInfo({ list: 'priority', index: idx })}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragInfo && dragInfo.list === 'priority' && dragInfo.index !== idx) {
                        onMovePriority(dragInfo.index, idx);
                      }
                      setDragInfo(null);
                    }}
                    className="group flex items-center gap-2.5 p-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 transition"
                  >
                    <button
                      type="button"
                      onClick={() => onPlayTrack(tr)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="w-9 h-9 rounded-lg overflow-hidden bg-white/10 shrink-0">
                        {tr.artworkUrl ? (
                          <img src={tr.artworkUrl} alt={tr.title} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Icon name="Music" size={14} fluent={false} className="text-white/50" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-white truncate">{tr.title}</div>
                        <div className="text-[11px] text-white/55 truncate">{tr.artist}</div>
                      </div>
                    </button>
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onMovePriority(idx, idx - 1)}
                        className="p-1 rounded hover:bg-white/15 disabled:opacity-30 cursor-pointer"
                      >
                        <Icon name="ChevronUp" size={12} fluent={false} />
                      </button>
                      <button
                        type="button"
                        disabled={idx === priorityQueue.length - 1}
                        onClick={() => onMovePriority(idx, idx + 1)}
                        className="p-1 rounded hover:bg-white/15 disabled:opacity-30 cursor-pointer"
                      >
                        <Icon name="ChevronDown" size={12} fluent={false} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemovePriority(idx)}
                        className="p-1 rounded hover:bg-rose-500/25 text-white/60 hover:text-rose-300 cursor-pointer"
                      >
                        <Icon name="X" size={12} fluent={false} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Regular Up Next Queue */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between px-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-white/55">
                  {isJa ? 'キュー一覧' : 'Up Next Queue'}
                </span>
                {totalQueued > 0 && (
                  <button
                    type="button"
                    onClick={onClearQueue}
                    className="text-[11px] font-semibold text-white/55 hover:text-rose-300 transition cursor-pointer"
                  >
                    {isJa ? 'すべてクリア' : 'Clear'}
                  </button>
                )}
              </div>

              {upNextQueue.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/12 p-5 text-center text-xs text-white/45">
                  {isJa
                    ? 'キューは空です。楽曲のメニューから追加できます。'
                    : 'Queue is empty. Add songs from any track menu.'}
                </div>
              ) : (
                upNextQueue.map((tr, idx) => (
                  <div
                    key={`upnext-${tr.id}-${idx}`}
                    draggable
                    onDragStart={() => setDragInfo({ list: 'upnext', index: idx })}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragInfo && dragInfo.list === 'upnext' && dragInfo.index !== idx) {
                        onMoveUpNext(dragInfo.index, idx);
                      }
                      setDragInfo(null);
                    }}
                    className="group flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/[0.08] transition"
                  >
                    <button
                      type="button"
                      onClick={() => onPlayTrack(tr)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="w-9 h-9 rounded-lg overflow-hidden bg-white/10 shrink-0">
                        {tr.artworkUrl ? (
                          <img src={tr.artworkUrl} alt={tr.title} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Icon name="Music" size={14} fluent={false} className="text-white/50" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-white truncate">{tr.title}</div>
                        <div className="text-[11px] text-white/55 truncate">{tr.artist}</div>
                      </div>
                    </button>
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onMoveUpNext(idx, idx - 1)}
                        className="p-1 rounded hover:bg-white/15 disabled:opacity-30 cursor-pointer"
                      >
                        <Icon name="ChevronUp" size={12} fluent={false} />
                      </button>
                      <button
                        type="button"
                        disabled={idx === upNextQueue.length - 1}
                        onClick={() => onMoveUpNext(idx, idx + 1)}
                        className="p-1 rounded hover:bg-white/15 disabled:opacity-30 cursor-pointer"
                      >
                        <Icon name="ChevronDown" size={12} fluent={false} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveUpNext(idx)}
                        className="p-1 rounded hover:bg-rose-500/25 text-white/60 hover:text-rose-300 cursor-pointer"
                      >
                        <Icon name="X" size={12} fluent={false} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        ) : (
          /* Play History Tab */
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-white/55">
                {isJa ? '最近再生した楽曲' : 'Recently Played'}
              </span>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={onClearHistory}
                  className="text-[11px] font-semibold text-white/55 hover:text-rose-300 transition cursor-pointer"
                >
                  {isJa ? '履歴を消去' : 'Clear History'}
                </button>
              )}
            </div>

            {history.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/12 p-5 text-center text-xs text-white/45">
                {isJa ? 'まだ再生履歴はありません' : 'No playback history yet'}
              </div>
            ) : (
              history.map((tr, idx) => (
                <button
                  key={`hist-${tr.id}-${idx}`}
                  type="button"
                  onClick={() => onPlayTrack(tr)}
                  className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/[0.08] text-left transition cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-lg overflow-hidden bg-white/10 shrink-0">
                    {tr.artworkUrl ? (
                      <img src={tr.artworkUrl} alt={tr.title} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Icon name="Music" size={14} fluent={false} className="text-white/50" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-white truncate">{tr.title}</div>
                    <div className="text-[11px] text-white/55 truncate">{tr.artist}</div>
                  </div>
                  <Icon name="Play" size={12} fluent={false} className="text-white/45 shrink-0" />
                </button>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};

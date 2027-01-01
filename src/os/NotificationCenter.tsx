import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useOS } from './OSContext';
import { Icon } from './Icon';

interface NotificationCenterProps {
  isOpen: boolean;
  onClose: () => void;
}

export function NotificationCenter({ isOpen, onClose }: NotificationCenterProps) {
  const {
    notifications,
    clearNotifications,
    dismissNotification,
    openApp,
    language,
    setShellMode,
    setTouchMode,
    setUiStyle,
    triggerDynamicIsland,
    shellLayout,
  } = useOS();
  const isJa = language === 'ja';
  const [dndActive, setDndActive] = useState(false);
  const [nightLight, setNightLight] = useState(false);
  const [spatialAudio, setSpatialAudio] = useState(true);
  const [batterySaver, setBatterySaver] = useState(false);

  const now = new Date();
  const formattedDate = now.toLocaleDateString(isJa ? 'ja-JP' : 'en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const handleNotificationAction = (
    e: React.MouseEvent,
    notifId: string,
    payload: NonNullable<(typeof notifications)[number]['actionPayload']>
  ) => {
    e.stopPropagation();
    if (payload.type === 'set-shell-mode') {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      setShellMode(payload.value as any);
      triggerDynamicIsland(
        isJa ? 'シェルモードを切り替えました' : 'Shell Mode Switched',
        payload.value.toUpperCase(),
        'Sparkles'
      );
    } else if (payload.type === 'set-touch-mode') {
      setTouchMode(payload.value === 'true');
      triggerDynamicIsland(
        isJa ? 'タブレットモードを有効にしました' : 'Tablet Mode Enabled',
        isJa ? 'タッチ操作に最適化されました' : 'Optimized for touch input',
        'Smartphone'
      );
    } else if (payload.type === 'set-ui-style') {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      setUiStyle(payload.value as any);
      triggerDynamicIsland(
        isJa ? 'UIスタイルを切り替えました' : 'UI Style Updated',
        payload.value,
        'Sparkles'
      );
    }
    dismissNotification(notifId);
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop Click Dismiss */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-0 z-[5250] bg-black/12 backdrop-blur-[2px]"
            onClick={onClose}
          />

          <motion.div
            initial={{ opacity: 0, x: 380, scale: 0.97 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 380, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 480, damping: 36, mass: 0.72 }}
            style={{
              top: Math.max(12, shellLayout.snapWorkArea.insets.top + 10),
              bottom: Math.max(12, shellLayout.snapWorkArea.insets.bottom + 10),
              right: Math.max(12, shellLayout.snapWorkArea.insets.right + 10),
              maxWidth: `calc(100vw - ${Math.max(24, shellLayout.snapWorkArea.insets.left + shellLayout.snapWorkArea.insets.right + 24)}px)`,
            }}
            className="liquid-glass-menu fixed z-[5300] flex w-96 flex-col overflow-hidden p-4 text-white transition-[top,bottom,right] duration-200"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Icon name="Bell" size={16} className="text-sky-400" />
                <span className="font-semibold text-sm">
                  {isJa ? '通知センター' : 'Notifications & Center'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {notifications.length > 0 && (
                  <button
                    onClick={clearNotifications}
                    className="rounded-lg px-2 py-1 text-xs text-white/60 hover:bg-white/10 hover:text-white"
                  >
                    {isJa ? 'すべて消去' : 'Clear All'}
                  </button>
                )}
                <button
                  onClick={onClose}
                  className="rounded-lg p-1 text-white/60 hover:bg-white/10 hover:text-white"
                >
                  <Icon name="X" size={16} />
                </button>
              </div>
            </div>

            {/* Notifications Feed */}
            <div className="flex-1 overflow-y-auto py-3 space-y-2.5">
              {notifications.length === 0 ? (
                <div className="flex h-40 flex-col items-center justify-center text-center text-white/40">
                  <Icon name="CheckCircle2" size={32} className="mb-2 text-emerald-400/60" />
                  <span className="text-xs font-medium">
                    {isJa ? '新しい通知はありません' : 'No new notifications'}
                  </span>
                  <span className="text-[11px] text-white/30">
                    {isJa ? 'すべて確認済みです' : 'You are all caught up'}
                  </span>
                </div>
              ) : (
                notifications.map((n) => {
                  const isUpdateNotif =
                    n.icon === 'Download' ||
                    n.title.includes('アップデート') ||
                    n.title.toLowerCase().includes('update');
                  return (
                    <motion.div
                      key={n.id}
                      layout
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      onClick={() => {
                        if (isUpdateNotif) {
                          openApp('settings');
                          window.setTimeout(() => {
                            window.dispatchEvent(new CustomEvent('glassium-open-system-update'));
                          }, 80);
                          onClose();
                        } else if (n.appId) {
                          openApp(n.appId);
                          onClose();
                        }
                      }}
                      className={`group relative rounded-xl bg-white/5 p-3 backdrop-blur-md transition-colors hover:bg-white/10 ${
                        isUpdateNotif || n.appId ? 'cursor-pointer' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-2 text-xs font-medium text-sky-300">
                          <Icon name={n.icon || 'Bell'} size={14} />
                          <span>{n.app || (isJa ? 'システム' : 'System')}</span>
                          {n.time && <span className="text-[10px] text-white/40">• {n.time}</span>}
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            dismissNotification(n.id);
                          }}
                          className="opacity-0 transition-opacity group-hover:opacity-100 rounded p-0.5 text-white/40 hover:bg-white/10 hover:text-white"
                        >
                          <Icon name="X" size={12} />
                        </button>
                      </div>
                      <div className="mt-1 text-xs font-semibold text-white/95">{n.title}</div>
                      <div className="mt-0.5 text-[11px] text-white/70 leading-relaxed">{n.message}</div>
                      {n.actionLabel && n.actionPayload && (
                        <div className="mt-2.5 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => handleNotificationAction(e, n.id, n.actionPayload!)}
                            className="px-3 py-1.5 rounded-lg bg-sky-400 hover:bg-sky-300 text-slate-950 text-[11px] font-bold transition cursor-pointer whitespace-nowrap shadow-md"
                          >
                            {n.actionLabel}
                          </button>
                        </div>
                      )}
                      {isUpdateNotif && (
                        <div className="mt-2 flex items-center gap-1.5 text-[10px] font-bold text-cyan-300">
                          <Icon name="ArrowUpRight" size={12} />
                          <span>
                            {isJa ? 'システムアップデート画面を開く →' : 'Open System Update →'}
                          </span>
                        </div>
                      )}
                    </motion.div>
                  );
                })
              )}
            </div>

            {/* Quick Actions Matrix */}
            <div className="border-t border-white/10 pt-3">
              <div className="text-xs font-medium text-white/60 mb-2">
                {isJa ? 'クイックアクション' : 'Quick Actions'}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setDndActive(!dndActive)}
                  className={`flex items-center gap-2 rounded-xl p-2.5 text-left text-xs font-medium transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.96] ${
                    dndActive
                      ? 'bg-sky-500/30 text-sky-200 ring-1 ring-sky-400/40'
                      : 'bg-white/5 text-white/70 hover:bg-white/10'
                  }`}
                >
                  <Icon name="Moon" size={16} className={dndActive ? 'text-sky-300' : 'text-white/50'} />
                  <div>
                    <div>{isJa ? '集中モード' : 'Focus Assist'}</div>
                    <div className="text-[10px] text-white/40">
                      {dndActive ? (isJa ? 'オン' : 'On') : isJa ? 'オフ' : 'Off'}
                    </div>
                  </div>
                </button>

                <button
                  onClick={() => setNightLight(!nightLight)}
                  className={`flex items-center gap-2 rounded-xl p-2.5 text-left text-xs font-medium transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.96] ${
                    nightLight
                      ? 'bg-amber-500/30 text-amber-200 ring-1 ring-amber-400/40'
                      : 'bg-white/5 text-white/70 hover:bg-white/10'
                  }`}
                >
                  <Icon name="Sun" size={16} className={nightLight ? 'text-amber-300' : 'text-white/50'} />
                  <div>
                    <div>{isJa ? '夜間モード' : 'Night Light'}</div>
                    <div className="text-[10px] text-white/40">
                      {nightLight ? (isJa ? '暖色 4000K' : 'Warm 4000K') : isJa ? 'オフ' : 'Off'}
                    </div>
                  </div>
                </button>

                <button
                  onClick={() => setSpatialAudio(!spatialAudio)}
                  className={`flex items-center gap-2 rounded-xl p-2.5 text-left text-xs font-medium transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.96] ${
                    spatialAudio
                      ? 'bg-purple-500/30 text-purple-200 ring-1 ring-purple-400/40'
                      : 'bg-white/5 text-white/70 hover:bg-white/10'
                  }`}
                >
                  <Icon name="Headphones" size={16} className={spatialAudio ? 'text-purple-300' : 'text-white/50'} />
                  <div>
                    <div>{isJa ? '空間オーディオ' : 'Spatial Audio'}</div>
                    <div className="text-[10px] text-white/40">
                      {spatialAudio ? (isJa ? '立体音響' : 'Spatial') : isJa ? 'ステレオ' : 'Stereo'}
                    </div>
                  </div>
                </button>

                <button
                  onClick={() => setBatterySaver(!batterySaver)}
                  className={`flex items-center gap-2 rounded-xl p-2.5 text-left text-xs font-medium transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.96] ${
                    batterySaver
                      ? 'bg-emerald-500/30 text-emerald-200 ring-1 ring-emerald-400/40'
                      : 'bg-white/5 text-white/70 hover:bg-white/10'
                  }`}
                >
                  <Icon name="BatteryCharging" size={16} className={batterySaver ? 'text-emerald-300' : 'text-white/50'} />
                  <div>
                    <div>{isJa ? '電源モード' : 'Power Mode'}</div>
                    <div className="text-[10px] text-white/40">
                      {batterySaver ? (isJa ? '省電力' : 'Efficiency') : isJa ? 'バランス' : 'Balanced'}
                    </div>
                  </div>
                </button>
              </div>
            </div>

            {/* Date Footer */}
            <div className="mt-3 flex items-center justify-between rounded-xl bg-white/5 px-3 py-2 text-xs text-white/70">
              <span className="font-medium">{formattedDate}</span>
              <span className="text-[11px] text-sky-400 font-mono">
                {isJa ? '100% 充電済み' : '100% Charged'}
              </span>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

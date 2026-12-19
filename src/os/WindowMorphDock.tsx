import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutGroup, motion } from 'framer-motion';
import { Icon } from './Icon';
import { useOS } from './OSContext';
import { AppId } from './types';

export interface WindowDockItem {
  id: string;
  label: string;
  icon: string;
  active?: boolean;
  badge?: string | number;
  danger?: boolean;
  onClick: () => void;
}

export interface WindowDockConfig {
  subtitle?: string;
  items: WindowDockItem[];
  pillQuickActions?: WindowDockItem[];
  controlledMode?: 'pill' | 'left';
  onModeChange?: (mode: 'pill' | 'left') => void;
}

interface WindowMorphContextValue {
  windowId: string;
  appId: string;
  title: string;
  icon: string;
  dockMode: 'pill' | 'left';
  setDockMode: (mode: 'pill' | 'left') => void;
  registerConfig: (config: WindowDockConfig | null) => void;
}

const WindowMorphContext = createContext<WindowMorphContextValue | null>(null);

const MORPH_SPRING = {
  type: 'spring' as const,
  stiffness: 460,
  damping: 32,
  mass: 0.85,
};

export const useWindowMorphDock = (config: WindowDockConfig | null) => {
  const ctx = useContext(WindowMorphContext);
  const configRef = useRef<WindowDockConfig | null>(config);
  configRef.current = config;

  // Build a stable signature so we only notify context when visual metadata changes
  const sig = config
    ? JSON.stringify({
        s: config.subtitle ?? '',
        m: config.controlledMode ?? '',
        i: config.items.map((x) => [x.id, x.label, x.icon, !!x.active, x.badge ?? '', !!x.danger]),
        p: (config.pillQuickActions ?? []).map((x) => [x.id, x.label, x.icon, !!x.active, x.badge ?? '']),
      })
    : '';

  useEffect(() => {
    if (!ctx) return;
    if (!configRef.current) {
      ctx.registerConfig(null);
      return;
    }
    // Wrap callbacks so clicks always invoke the freshest closure from configRef
    const snapshot = configRef.current;
    ctx.registerConfig({
      subtitle: snapshot.subtitle,
      controlledMode: snapshot.controlledMode,
      onModeChange: (m) => configRef.current?.onModeChange?.(m),
      items: snapshot.items.map((item, idx) => ({
        ...item,
        onClick: () => configRef.current?.items[idx]?.onClick(),
      })),
      pillQuickActions: snapshot.pillQuickActions?.map((item, idx) => ({
        ...item,
        onClick: () => configRef.current?.pillQuickActions?.[idx]?.onClick(),
      })),
    });
  }, [ctx, sig]);

  useEffect(() => {
    return () => {
      ctx?.registerConfig(null);
    };
  }, [ctx]);

  return {
    dockMode: ctx?.dockMode ?? 'pill',
    setDockMode: ctx?.setDockMode ?? (() => {}),
  };
};

interface WindowMorphProviderProps {
  windowId: string;
  appId: string;
  title: string;
  icon: string;
  maximized: boolean;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onSnapLeft: () => void;
  children: React.ReactNode;
}

export const WindowMorphProvider: React.FC<WindowMorphProviderProps> = ({
  windowId,
  appId,
  title,
  icon,
  maximized,
  onMinimize,
  onToggleMaximize,
  onSnapLeft,
  children,
}) => {
  const [internalMode, setInternalMode] = useState<'pill' | 'left'>('pill');
  const [customConfig, setCustomConfig] = useState<WindowDockConfig | null>(null);
  const [expandedLabels, setExpandedLabels] = useState(false);

  const effectiveMode = customConfig?.controlledMode ?? internalMode;

  const setDockMode = (next: 'pill' | 'left') => {
    setInternalMode(next);
    customConfig?.onModeChange?.(next);
  };

  const ctxValue = useMemo<WindowMorphContextValue>(
    () => ({
      windowId,
      appId,
      title,
      icon,
      dockMode: effectiveMode,
      setDockMode,
      registerConfig: setCustomConfig,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [windowId, appId, title, icon, effectiveMode]
  );

  return (
    <WindowMorphContext.Provider value={ctxValue}>
      {children}
      <WindowMorphOverlay
        windowId={windowId}
        appId={appId}
        title={title}
        icon={icon}
        mode={effectiveMode}
        onModeChange={setDockMode}
        customConfig={customConfig}
        expandedLabels={expandedLabels}
        onToggleLabels={() => setExpandedLabels((v) => !v)}
        maximized={maximized}
        onMinimize={onMinimize}
        onToggleMaximize={onToggleMaximize}
        onSnapLeft={onSnapLeft}
      />
    </WindowMorphContext.Provider>
  );
};

interface WindowMorphOverlayProps {
  windowId: string;
  appId: string;
  title: string;
  icon: string;
  mode: 'pill' | 'left';
  onModeChange: (mode: 'pill' | 'left') => void;
  customConfig: WindowDockConfig | null;
  expandedLabels: boolean;
  onToggleLabels: () => void;
  maximized: boolean;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onSnapLeft: () => void;
}

const WindowMorphOverlay: React.FC<WindowMorphOverlayProps> = ({
  windowId,
  appId,
  title,
  icon,
  mode,
  onModeChange,
  customConfig,
  expandedLabels,
  onToggleLabels,
  maximized,
  onMinimize,
  onToggleMaximize,
  onSnapLeft,
}) => {
  const { theme, setTheme, language, openApp } = useOS();
  const isLight = theme === 'light';
  const isJa = language === 'ja';
  const toggleTheme = useCallback(() => {
    setTheme(isLight ? 'dark' : 'light');
  }, [isLight, setTheme]);

  const universalItems: WindowDockItem[] = useMemo(() => {
    const items: WindowDockItem[] = [
      {
        id: 'win-snap-left',
        label: isJa ? '左にスナップ' : 'Snap Left',
        icon: 'Layout',
        onClick: onSnapLeft,
      },
      {
        id: 'win-max',
        label: maximized ? (isJa ? '元に戻す' : 'Restore') : isJa ? '最大化' : 'Maximize',
        icon: 'Maximize2',
        onClick: onToggleMaximize,
      },
      {
        id: 'win-min',
        label: isJa ? '最小化' : 'Minimize',
        icon: 'Minus',
        onClick: onMinimize,
      },
      {
        id: 'win-theme',
        label: isLight ? (isJa ? 'ダーク切替' : 'Dark Mode') : isJa ? 'ライト切替' : 'Light Mode',
        icon: isLight ? 'Moon' : 'Sun',
        onClick: toggleTheme,
      },
    ];

    // Quick jump to core apps (skipping current app)
    const quickApps: Array<{ id: AppId; label: string; icon: string }> = [
      { id: 'browser', label: isJa ? 'ブラウザ' : 'Browser', icon: 'Globe' },
      { id: 'explorer', label: isJa ? 'ファイル' : 'Files', icon: 'Folder' },
      { id: 'ai', label: 'AI', icon: 'Sparkles' },
      { id: 'settings', label: isJa ? '設定' : 'Settings', icon: 'Settings' },
    ];
    for (const qa of quickApps) {
      if (qa.id !== appId) {
        items.push({
          id: `jump-${qa.id}`,
          label: qa.label,
          icon: qa.icon,
          onClick: () => openApp(qa.id),
        });
      }
    }
    return items;
  }, [appId, isJa, isLight, maximized, onMinimize, onSnapLeft, onToggleMaximize, openApp, toggleTheme]);

  const dockItems = customConfig?.items?.length ? customConfig.items : universalItems;
  const pillLabel = customConfig?.subtitle || title;
  const pillQuickActions = customConfig?.pillQuickActions ?? [];

  const activeItemBg = isLight
    ? 'bg-slate-900/12 text-slate-950 font-semibold shadow-sm'
    : 'bg-white/18 text-white font-semibold shadow-sm';
  const idleItemBg = isLight
    ? 'text-slate-700 hover:bg-slate-900/8 hover:text-slate-950'
    : 'text-slate-200 hover:bg-white/12 hover:text-white';

  return (
    <LayoutGroup id={`os-win-morph-group-${windowId}`}>
      {mode === 'pill' ? (
        /* Compact Top-Center Frosted Liquid Glass Pill — Anchored at Top-Center of EVERY Window */
        <motion.div
          layoutId={`os-win-morph-surface-${windowId}`}
          transition={MORPH_SPRING}
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          className="os-morph-pill-glass absolute top-1.5 left-1/2 -translate-x-1/2 z-[60] flex h-7 max-w-[min(320px,54%)] items-center gap-1 rounded-full px-2 select-none"
        >
          <button
            type="button"
            onClick={() => onModeChange('left')}
            title={isJa ? '左サイドドックへ展開' : 'Expand to Left Side Dock'}
            className={`flex min-w-0 items-center gap-1.5 rounded-full px-1.5 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
              isLight ? 'text-slate-900 hover:bg-slate-900/8' : 'text-white hover:bg-white/10'
            }`}
          >
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--os-accent)]" />
            <Icon name={icon} size={11} className="shrink-0 opacity-85" />
            <span className="truncate">{pillLabel}</span>
          </button>

          {pillQuickActions.length > 0 && (
            <div className={`flex items-center gap-0.5 border-l pl-1 ${isLight ? 'border-slate-900/12' : 'border-white/14'}`}>
              {pillQuickActions.slice(0, 3).map((act) => (
                <button
                  key={act.id}
                  type="button"
                  onClick={act.onClick}
                  title={act.label}
                  className={`flex h-5 w-5 items-center justify-center rounded-full transition-colors cursor-pointer ${
                    act.active ? activeItemBg : idleItemBg
                  }`}
                >
                  <Icon name={act.icon} size={11} />
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => onModeChange('left')}
            title={isJa ? '左ドックに変形' : 'Morph to Left Dock'}
            aria-label={isJa ? '左ドックに変形' : 'Morph to Left Dock'}
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer ${idleItemBg}`}
          >
            <Icon name="PanelLeft" size={11} />
          </button>
        </motion.div>
      ) : (
        /* Unified Left-Edge Frosted Liquid Glass Side Dock — ALWAYS on the LEFT */
        <motion.aside
          layoutId={`os-win-morph-surface-${windowId}`}
          transition={MORPH_SPRING}
          onPointerDown={(e) => e.stopPropagation()}
          className={`os-glass-sidebar absolute left-2.5 top-[53%] -translate-y-1/2 z-[60] flex max-h-[calc(100%-64px)] flex-col gap-1 overflow-y-auto rounded-[20px] p-1.5 select-none ${
            expandedLabels ? 'w-[162px]' : 'w-[46px] items-center'
          }`}
        >
          {/* Dock Header: Return to Top-Center Pill + Expand Labels */}
          <div className={`flex items-center gap-1 ${expandedLabels ? 'justify-between px-1 pb-1' : 'flex-col pb-1'} border-b ${isLight ? 'border-slate-900/10' : 'border-white/12'}`}>
            <button
              type="button"
              onClick={() => onModeChange('pill')}
              title={isJa ? '上部中央ピルに戻す' : 'Return to Top-Center Pill'}
              className={`flex h-7 items-center justify-center gap-1.5 rounded-xl transition-colors cursor-pointer ${
                expandedLabels ? 'px-2 text-[11px] font-semibold' : 'w-8'
              } ${idleItemBg}`}
            >
              <Icon name="ChevronUp" size={13} />
              {expandedLabels && <span className="truncate">{isJa ? '上ピルへ' : 'Top Pill'}</span>}
            </button>

            <button
              type="button"
              onClick={onToggleLabels}
              title={expandedLabels ? (isJa ? 'アイコンのみ' : 'Compact Icons') : isJa ? 'ラベルを表示' : 'Show Labels'}
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl transition-colors cursor-pointer ${idleItemBg}`}
            >
              <Icon name={expandedLabels ? 'ChevronLeft' : 'ChevronRight'} size={13} />
            </button>
          </div>

          {/* Dock Action Items */}
          <div className={`flex flex-col gap-1 ${expandedLabels ? 'w-full' : 'items-center'}`}>
            {dockItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                title={item.label}
                className={`relative flex items-center rounded-xl transition-colors cursor-pointer ${
                  expandedLabels
                    ? 'h-8 w-full justify-start gap-2.5 px-2.5 text-[11px]'
                    : 'h-8 w-8 justify-center'
                } ${
                  item.danger
                    ? 'text-rose-400 hover:bg-rose-500/15 hover:text-rose-300'
                    : item.active
                      ? activeItemBg
                      : idleItemBg
                }`}
              >
                <Icon name={item.icon} size={14} className="shrink-0" />
                {expandedLabels && <span className="truncate flex-1 text-left">{item.label}</span>}
                {item.badge !== undefined && item.badge !== '' && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold leading-none ${
                      expandedLabels
                        ? isLight
                          ? 'bg-slate-900/12 text-slate-900'
                          : 'bg-white/15 text-white'
                        : 'absolute -top-0.5 -right-0.5 bg-[var(--os-accent)] text-slate-950'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            ))}
          </div>
        </motion.aside>
      )}
    </LayoutGroup>
  );
};

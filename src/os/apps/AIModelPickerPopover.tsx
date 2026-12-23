import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../Icon';
import {
  AI_ROUTE_TABS,
  fetchRouteModels,
  getCachedRouteCatalog,
  loadStaticFallbackCatalog,
  saveStaticFallbackModels,
  type AIModelEntry,
  type AIModelRouteKey,
  type RouteModelFetchResult,
} from '../aiModelCatalog';

interface AIModelPickerPopoverProps {
  isJa: boolean;
  activeRoute: AIModelRouteKey;
  selectedModelId: string;
  selectedModelMeta?: AIModelEntry;
  onSelect: (routeKey: AIModelRouteKey, modelId: string, meta?: AIModelEntry) => void;
  onResetNotice?: (notice: string) => void;
  onOpenSettings: () => void;
}

function formatContextLength(ctx?: number): string | null {
  if (!ctx || !Number.isFinite(ctx) || ctx <= 0) return null;
  if (ctx >= 1000000) return `${(ctx / 1000000).toFixed(ctx % 1000000 === 0 ? 0 : 1)}M ctx`;
  if (ctx >= 1000) return `${Math.round(ctx / 1000)}K ctx`;
  return `${ctx} ctx`;
}

export function AIModelPickerPopover({
  isJa,
  activeRoute,
  selectedModelId,
  selectedModelMeta,
  onSelect,
  onResetNotice,
  onOpenSettings,
}: AIModelPickerPopoverProps) {
  const [open, setOpen] = useState(false);
  const [browseRoute, setBrowseRoute] = useState<AIModelRouteKey>(activeRoute);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [catalog, setCatalog] = useState<RouteModelFetchResult | null>(() =>
    getCachedRouteCatalog(activeRoute) || null
  );
  const [customByokInput, setCustomByokInput] = useState('');
  const [editingFallback, setEditingFallback] = useState(false);
  const [fallbackDraft, setFallbackDraft] = useState('');

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setBrowseRoute(activeRoute);
  }, [activeRoute, open]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  const loadModels = async (routeKey: AIModelRouteKey, forceRefresh = false) => {
    setLoading(true);
    setEditingFallback(false);
    try {
      const res = await fetchRouteModels(routeKey, { forceRefresh });
      setCatalog(res);
      if (res.resetNoticeJa || res.resetNoticeEn) {
        onResetNotice?.(isJa ? res.resetNoticeJa || '' : res.resetNoticeEn || '');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    void loadModels(browseRoute, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, browseRoute]);

  const currentTabMeta = useMemo(
    () => AI_ROUTE_TABS.find((t) => t.key === browseRoute) || AI_ROUTE_TABS[0],
    [browseRoute]
  );

  const activeTabMeta = useMemo(
    () => AI_ROUTE_TABS.find((t) => t.key === activeRoute) || AI_ROUTE_TABS[0],
    [activeRoute]
  );

  const filteredModels = useMemo(() => {
    const list = catalog?.models || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (m) =>
        m.id.toLowerCase().includes(q) ||
        m.label.toLowerCase().includes(q) ||
        (m.noteJa || '').toLowerCase().includes(q) ||
        (m.noteEn || '').toLowerCase().includes(q)
    );
  }, [catalog, search]);

  const triggerPrimaryLabel = useMemo(() => {
    if (activeRoute === 'auto') {
      return isJa ? '自動（フォールバック）' : 'Auto (Fallback)';
    }
    if (selectedModelMeta?.label) return selectedModelMeta.label;
    if (selectedModelId) return selectedModelId;
    return isJa ? activeTabMeta.labelJa : activeTabMeta.labelEn;
  }, [activeRoute, activeTabMeta, isJa, selectedModelId, selectedModelMeta]);

  const handleOpenFallbackEditor = () => {
    const staticCat = loadStaticFallbackCatalog();
    const list = staticCat[browseRoute] || [];
    setFallbackDraft(list.join('\n'));
    setEditingFallback(true);
  };

  const handleSaveFallbackEditor = () => {
    const ids = fallbackDraft
      .split(/\r?\n|,/)
      .map((s) => s.trim())
      .filter(Boolean);
    saveStaticFallbackModels(browseRoute, ids);
    setEditingFallback(false);
    void loadModels(browseRoute, true);
  };

  return (
    <div ref={containerRef} className="relative min-w-0">
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={isJa ? 'モデル・経路を選択' : 'Select AI model and route'}
        className="flex items-center gap-2 max-w-[230px] sm:max-w-[280px] min-h-[36px] px-3 py-1.5 rounded-full border transition cursor-pointer"
        style={{
          background: 'var(--ai-surface-container)',
          borderColor: open ? 'var(--ai-primary)' : 'var(--ai-outline-variant)',
          color: 'var(--ai-on-surface)',
        }}
      >
        <Icon
          name={activeRoute === 'auto' ? 'Sparkles' : 'Cpu'}
          size={14}
          className="shrink-0"
          style={{ color: 'var(--ai-primary)' }}
        />
        <span className="truncate text-xs font-semibold">{triggerPrimaryLabel}</span>
        {activeRoute !== 'auto' && (
          <span
            className="hidden sm:inline-block shrink-0 px-1.5 py-0.5 rounded-md text-[10px] ai-font-mono"
            style={{
              background: 'var(--ai-surface-highest)',
              color: 'var(--ai-on-surface-variant)',
            }}
          >
            {activeTabMeta.shortLabel}
          </span>
        )}
        <Icon
          name="ChevronDown"
          size={13}
          className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
          style={{ color: 'var(--ai-on-surface-variant)' }}
        />
      </button>

      {/* Responsive Popover (clamped to viewport width on small screens) */}
      {open && (
        <div
          role="dialog"
          aria-label={isJa ? 'AIモデル選択' : 'AI Model Picker'}
          className="absolute left-0 top-full mt-2 z-50 w-[min(520px,calc(100vw-24px))] max-h-[min(72vh,520px)] flex flex-col rounded-[20px] ai-glass-float overflow-hidden"
          style={{ color: 'var(--ai-on-surface)' }}
        >
          {/* Provider Tabs */}
          <div
            className="px-3 pt-3 pb-2 border-b flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0"
            style={{ borderColor: 'var(--ai-outline-variant)' }}
          >
            {AI_ROUTE_TABS.map((tab) => {
              const selected = tab.key === browseRoute;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setBrowseRoute(tab.key);
                    setSearch('');
                  }}
                  className="px-2.5 py-1.5 rounded-full text-[11px] font-semibold whitespace-nowrap transition cursor-pointer shrink-0"
                  style={
                    selected
                      ? {
                          background: 'var(--ai-primary)',
                          color: 'var(--ai-on-primary)',
                        }
                      : {
                          background: 'var(--ai-surface-high)',
                          color: 'var(--ai-on-surface-variant)',
                        }
                  }
                >
                  {tab.shortLabel}
                </button>
              );
            })}
          </div>

          {/* Search & Refresh Bar */}
          <div
            className="px-3 py-2 border-b flex items-center gap-2 shrink-0"
            style={{ borderColor: 'var(--ai-outline-variant)' }}
          >
            <div
              className="flex-1 flex items-center gap-2 px-2.5 py-1.5 rounded-xl border"
              style={{
                background: 'var(--ai-surface-low)',
                borderColor: 'var(--ai-outline-variant)',
              }}
            >
              <Icon name="Search" size={13} style={{ color: 'var(--ai-on-surface-variant)' }} />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isJa ? 'モデル名・IDで検索...' : 'Search models by name or ID...'}
                className="flex-1 min-w-0 bg-transparent text-xs outline-none"
                style={{ color: 'var(--ai-on-surface)' }}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <Icon name="X" size={12} />
                </button>
              )}
            </div>

            {currentTabMeta.supportsDynamicList && (
              <button
                type="button"
                onClick={() => void loadModels(browseRoute, true)}
                disabled={loading}
                title={isJa ? '一覧を再取得' : 'Refresh live list'}
                className="p-2 rounded-xl border cursor-pointer disabled:opacity-50"
                style={{
                  background: 'var(--ai-surface-high)',
                  borderColor: 'var(--ai-outline-variant)',
                }}
              >
                <Icon name="RefreshCw" size={13} className={loading ? 'animate-spin' : ''} />
              </button>
            )}
          </div>

          {/* Source & Fallback Notice */}
          {catalog && (
            <div
              className="px-3 py-1.5 text-[10.5px] flex flex-wrap items-center justify-between gap-2 border-b shrink-0"
              style={{
                background: 'var(--ai-surface-low)',
                borderColor: 'var(--ai-outline-variant)',
                color: 'var(--ai-on-surface-variant)',
              }}
            >
              <span>
                {catalog.source === 'live'
                  ? isJa
                    ? `APIから動的取得済み（${catalog.models.length}件）`
                    : `Live catalog fetched (${catalog.models.length})`
                  : catalog.source === 'static-fallback'
                  ? isJa
                    ? `一覧API取得不可のため静的フォールバック表示${catalog.errorMessage ? ` (${catalog.errorMessage})` : ''}`
                    : `Static fallback list${catalog.errorMessage ? ` (${catalog.errorMessage})` : ''}`
                  : isJa
                  ? currentTabMeta.labelJa
                  : currentTabMeta.labelEn}
              </span>
              {currentTabMeta.supportsDynamicList && (
                <button
                  type="button"
                  onClick={handleOpenFallbackEditor}
                  className="underline font-semibold cursor-pointer"
                  style={{ color: 'var(--ai-primary)' }}
                >
                  {isJa ? '静的フォールバック編集' : 'Edit fallback list'}
                </button>
              )}
            </div>
          )}

          {/* Optional Editable Static Fallback Editor */}
          {editingFallback ? (
            <div className="p-3 space-y-2 overflow-y-auto flex-1">
              <div className="text-xs font-semibold">
                {isJa
                  ? `${currentTabMeta.shortLabel} の静的フォールバックモデルID（1行1モデル）`
                  : `Static fallback model IDs for ${currentTabMeta.shortLabel} (one per line)`}
              </div>
              <textarea
                rows={5}
                value={fallbackDraft}
                onChange={(e) => setFallbackDraft(e.target.value)}
                className="w-full rounded-xl p-2.5 text-xs ai-font-mono border outline-none"
                style={{
                  background: 'var(--ai-surface-lowest)',
                  borderColor: 'var(--ai-outline-variant)',
                  color: 'var(--ai-on-surface)',
                }}
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingFallback(false)}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
                  style={{ background: 'var(--ai-surface-high)' }}
                >
                  {isJa ? 'キャンセル' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={handleSaveFallbackEditor}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
                  style={{ background: 'var(--ai-primary)', color: 'var(--ai-on-primary)' }}
                >
                  {isJa ? '保存' : 'Save'}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {/* BYOK Custom Model ID Input (BYOK ONLY) */}
              {currentTabMeta.allowCustomModelId && (
                <div
                  className="p-2.5 mb-2 rounded-xl border space-y-1.5"
                  style={{
                    background: 'var(--ai-surface-low)',
                    borderColor: 'var(--ai-outline-variant)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold">
                      {isJa ? 'BYOK カスタムモデルIDを直接指定' : 'BYOK Custom Model ID'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onOpenSettings();
                      }}
                      className="text-[10.5px] underline cursor-pointer"
                      style={{ color: 'var(--ai-primary)' }}
                    >
                      {isJa ? 'APIキー設定' : 'API Key Settings'}
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={customByokInput}
                      onChange={(e) => setCustomByokInput(e.target.value)}
                      placeholder="e.g. gemini-2.5-pro / openai/gpt-4.1"
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-xs ai-font-mono border outline-none"
                      style={{
                        background: 'var(--ai-surface-lowest)',
                        borderColor: 'var(--ai-outline-variant)',
                        color: 'var(--ai-on-surface)',
                      }}
                    />
                    <button
                      type="button"
                      disabled={!customByokInput.trim()}
                      onClick={() => {
                        const id = customByokInput.trim();
                        if (!id) return;
                        onSelect('byok', id, { id, label: id, routeKey: 'byok' });
                        setCustomByokInput('');
                        setOpen(false);
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-45"
                      style={{ background: 'var(--ai-primary)', color: 'var(--ai-on-primary)' }}
                    >
                      {isJa ? '適用' : 'Use'}
                    </button>
                  </div>
                </div>
              )}

              {loading && (
                <div className="py-8 flex items-center justify-center gap-2 text-xs opacity-75">
                  <Icon name="Loader2" size={14} className="animate-spin" />
                  <span>{isJa ? 'モデル一覧を取得中...' : 'Loading live models...'}</span>
                </div>
              )}

              {!loading && filteredModels.length === 0 && (
                <div className="py-8 px-4 text-center text-xs space-y-2 opacity-75">
                  <div>
                    {isJa
                      ? '該当するモデルを取得できませんでした。'
                      : 'No matching models available.'}
                  </div>
                </div>
              )}

              {!loading &&
                filteredModels.map((m) => {
                  const isSelected =
                    activeRoute === browseRoute &&
                    (browseRoute === 'auto' ||
                      (m.id === '' && !selectedModelId) ||
                      m.id === selectedModelId);
                  const isUnavailable = Boolean(m.unavailableReasonJa || m.unavailableReasonEn);
                  const ctxBadge = formatContextLength(m.contextLength);

                  return (
                    <button
                      key={`${m.routeKey}:${m.id || 'default'}`}
                      type="button"
                      disabled={isUnavailable}
                      onClick={() => {
                        if (isUnavailable) return;
                        onSelect(browseRoute, m.id, m);
                        setOpen(false);
                      }}
                      className="w-full text-left px-3 py-2.5 rounded-xl border transition flex items-start justify-between gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      style={{
                        background: isSelected ? 'var(--ai-surface-highest)' : 'transparent',
                        borderColor: isSelected ? 'var(--ai-primary)' : 'transparent',
                      }}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-semibold truncate">{m.label}</span>
                          {isSelected && (
                            <Icon
                              name="Check"
                              size={13}
                              className="shrink-0"
                              style={{ color: 'var(--ai-primary)' }}
                            />
                          )}
                        </div>
                        {m.id && m.id !== m.label && (
                          <div
                            className="text-[10.5px] ai-font-mono truncate"
                            style={{ color: 'var(--ai-on-surface-variant)' }}
                          >
                            {m.id}
                          </div>
                        )}

                        {/* Real-only capability badges (omitted when unavailable) */}
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          {m.isFree && (
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
                              style={{
                                background: 'rgba(20, 108, 46, 0.22)',
                                color: 'var(--ai-success)',
                              }}
                            >
                              {isJa ? '無料' : 'Free'}
                            </span>
                          )}
                          {ctxBadge && (
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] ai-font-mono"
                              style={{
                                background: 'var(--ai-surface-high)',
                                color: 'var(--ai-on-surface-variant)',
                              }}
                            >
                              {ctxBadge}
                            </span>
                          )}
                          {m.supportsVision && (
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
                              style={{
                                background: 'rgba(62, 144, 255, 0.18)',
                                color: 'var(--ai-primary)',
                              }}
                            >
                              Vision
                            </span>
                          )}
                          {m.supportsReasoning && (
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] font-semibold"
                              style={{
                                background: 'rgba(255, 182, 145, 0.18)',
                                color: 'var(--ai-tertiary)',
                              }}
                            >
                              Reasoning
                            </span>
                          )}
                          {m.supportsTools && (
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] ai-font-mono"
                              style={{
                                background: 'var(--ai-surface-high)',
                                color: 'var(--ai-on-surface-variant)',
                              }}
                            >
                              Tools
                            </span>
                          )}
                          {typeof m.vramMB === 'number' && (
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] ai-font-mono"
                              style={{
                                background: 'var(--ai-surface-high)',
                                color: 'var(--ai-tertiary)',
                              }}
                            >
                              ~{(m.vramMB / 1024).toFixed(1)} GB VRAM
                            </span>
                          )}
                        </div>

                        {(m.unavailableReasonJa || m.noteJa) && (
                          <div
                            className="text-[10.5px] leading-snug"
                            style={{
                              color: isUnavailable
                                ? 'var(--ai-error)'
                                : 'var(--ai-on-surface-variant)',
                            }}
                          >
                            {isUnavailable
                              ? isJa
                                ? m.unavailableReasonJa
                                : m.unavailableReasonEn
                              : isJa
                              ? m.noteJa
                              : m.noteEn}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

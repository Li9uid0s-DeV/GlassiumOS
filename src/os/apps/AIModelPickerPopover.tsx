import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../Icon';
import { isStrictOpenRouterFreeModel } from '../aiClient';
import {
  AI_ROUTE_TABS,
  fetchRouteModels,
  formatModalityLabel,
  formatUsdPerMillion,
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
  hasOpenRouterByokKey?: boolean;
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

function formatPricingBadge(m: AIModelEntry, isJa: boolean): { text: string; isPaid: boolean } | null {
  if (m.isFree || (m.pricing?.promptPerMillion === 0 && m.pricing?.completionPerMillion === 0)) {
    return {
      text: isJa ? '無料 ($0 / 1M tok)' : 'Free ($0 / 1M tok)',
      isPaid: false,
    };
  }
  if (m.pricing?.isDynamic) {
    return {
      text: isJa ? '動的課金 (モデル別)' : 'Dynamic pricing',
      isPaid: true,
    };
  }
  if (m.pricing && (m.pricing.promptPerMillion !== undefined || m.pricing.completionPerMillion !== undefined)) {
    const p = formatUsdPerMillion(m.pricing.promptPerMillion);
    const c = formatUsdPerMillion(m.pricing.completionPerMillion);
    return {
      text: isJa ? `入力 ${p} · 出力 ${c} / 1M tok` : `In ${p} · Out ${c} / 1M tok`,
      isPaid: true,
    };
  }
  if (m.isPaid) {
    return {
      text: isJa ? '有料 (単価未提供)' : 'Paid (pricing N/A)',
      isPaid: true,
    };
  }
  return null;
}

const INITIAL_RENDER_CAP = 120;

export function AIModelPickerPopover({
  isJa,
  activeRoute,
  selectedModelId,
  selectedModelMeta,
  hasOpenRouterByokKey = false,
  onSelect,
  onResetNotice,
  onOpenSettings,
}: AIModelPickerPopoverProps) {
  const [open, setOpen] = useState(false);
  const [browseRoute, setBrowseRoute] = useState<AIModelRouteKey>(activeRoute);
  const [search, setSearch] = useState('');
  const [freeOnly, setFreeOnly] = useState(true);
  const [selectedProvider, setSelectedProvider] = useState<string>('all');
  const [showAllUnfiltered, setShowAllUnfiltered] = useState(false);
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
    // If user already has a paid OpenRouter model selected, automatically show all models so it is visible
    if (
      activeRoute === 'openrouter-free' &&
      selectedModelId &&
      !isStrictOpenRouterFreeModel(selectedModelId)
    ) {
      setFreeOnly(false);
    }
  }, [activeRoute, open, selectedModelId]);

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
    setSelectedProvider('all');
    setShowAllUnfiltered(false);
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

  const richFiltersEnabled = Boolean(currentTabMeta.supportsRichCatalogFilters);

  const freeCount = useMemo(() => {
    const list = catalog?.models || [];
    return list.filter((m) => m.isStrictFreeSuffix || isStrictOpenRouterFreeModel(m.id)).length;
  }, [catalog]);

  // Step 1: Apply Free (:free) toggle first when rich catalog filters are active
  const tierFilteredModels = useMemo(() => {
    const list = catalog?.models || [];
    if (!richFiltersEnabled) return list;
    if (!freeOnly) return list;
    return list.filter((m) => m.isStrictFreeSuffix || isStrictOpenRouterFreeModel(m.id));
  }, [catalog, richFiltersEnabled, freeOnly]);

  // Step 2: Build provider facet list from current free/all slice
  const providerFacets = useMemo(() => {
    if (!richFiltersEnabled) return [];
    const counts = new Map<string, { id: string; label: string; count: number }>();
    for (const m of tierFilteredModels) {
      const pid = m.providerId || 'other';
      const plabel = m.providerLabel || pid;
      const prev = counts.get(pid);
      if (prev) prev.count += 1;
      else counts.set(pid, { id: pid, label: plabel, count: 1 });
    }
    return Array.from(counts.values()).sort((a, b) => {
      if (a.id === 'openrouter') return -1;
      if (b.id === 'openrouter') return 1;
      if (b.count !== a.count) return b.count - a.count;
      return a.label.localeCompare(b.label);
    });
  }, [richFiltersEnabled, tierFilteredModels]);

  // Reset provider selection if it disappears after toggling freeOnly
  useEffect(() => {
    if (
      selectedProvider !== 'all' &&
      !providerFacets.some((f) => f.id === selectedProvider)
    ) {
      setSelectedProvider('all');
    }
  }, [providerFacets, selectedProvider]);

  // Step 3: Apply provider filter & keyword search
  const filteredModels = useMemo(() => {
    let list = tierFilteredModels;
    if (richFiltersEnabled && selectedProvider !== 'all') {
      list = list.filter((m) => (m.providerId || 'other') === selectedProvider);
    }
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (m) =>
        m.id.toLowerCase().includes(q) ||
        m.label.toLowerCase().includes(q) ||
        (m.providerLabel || '').toLowerCase().includes(q) ||
        (m.modality || '').toLowerCase().includes(q) ||
        (m.noteJa || '').toLowerCase().includes(q) ||
        (m.noteEn || '').toLowerCase().includes(q)
    );
  }, [tierFilteredModels, richFiltersEnabled, selectedProvider, search]);

  const visibleModels = useMemo(() => {
    if (showAllUnfiltered || search.trim() || selectedProvider !== 'all') {
      return filteredModels;
    }
    return filteredModels.slice(0, INITIAL_RENDER_CAP);
  }, [filteredModels, search, selectedProvider, showAllUnfiltered]);

  // Group visible OpenRouter models by provider when viewing all providers
  const groupedVisibleModels = useMemo(() => {
    if (!richFiltersEnabled || selectedProvider !== 'all' || visibleModels.length === 0) {
      return null;
    }
    const groups = new Map<string, { providerId: string; providerLabel: string; items: AIModelEntry[] }>();
    for (const m of visibleModels) {
      const pid = m.providerId || 'other';
      const plabel = m.providerLabel || pid;
      const existing = groups.get(pid);
      if (existing) existing.items.push(m);
      else groups.set(pid, { providerId: pid, providerLabel: plabel, items: [m] });
    }
    return Array.from(groups.values());
  }, [richFiltersEnabled, selectedProvider, visibleModels]);

  const triggerPrimaryLabel = useMemo(() => {
    if (activeRoute === 'auto') {
      return isJa ? '自動（フォールバック）' : 'Auto (Fallback)';
    }
    if (selectedModelMeta?.label) return selectedModelMeta.label;
    if (selectedModelId) return selectedModelId;
    return isJa ? activeTabMeta.labelJa : activeTabMeta.labelEn;
  }, [activeRoute, activeTabMeta, isJa, selectedModelId, selectedModelMeta]);

  const isSelectedPaidOpenRouter =
    activeRoute === 'openrouter-free' &&
    Boolean(selectedModelId) &&
    !isStrictOpenRouterFreeModel(selectedModelId);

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

  const renderModelRow = (m: AIModelEntry) => {
    const isSelected =
      activeRoute === browseRoute &&
      (browseRoute === 'auto' ||
        (m.id === '' && !selectedModelId) ||
        m.id === selectedModelId);

    const isOpenRouterPaidBlocked =
      browseRoute === 'openrouter-free' &&
      !isStrictOpenRouterFreeModel(m.id) &&
      !hasOpenRouterByokKey;

    const unavailableReason = isOpenRouterPaidBlocked
      ? isJa
        ? 'バックエンド共有キーでは :free のみ許可（有料モデルは設定で OpenRouter BYOK キー登録が必要）'
        : 'Shared backend key allows :free only (set your own OpenRouter BYOK key in Settings for paid models)'
      : isJa
      ? m.unavailableReasonJa
      : m.unavailableReasonEn;

    const isUnavailable = Boolean(unavailableReason);
    const ctxBadge = formatContextLength(m.contextLength);
    const priceBadge = formatPricingBadge(m, isJa);
    const modalityBadge = formatModalityLabel(m);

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
        className="w-full min-h-[44px] text-left px-3 py-2.5 rounded-xl border transition flex items-start justify-between gap-2 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed"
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

          {/* Metadata Badges: Pricing (with explicit unit), Context, Modality, Capabilities */}
          <div className="flex flex-wrap items-center gap-1 pt-0.5">
            {priceBadge && (
              <span
                className="px-1.5 py-0.5 rounded text-[10px] font-semibold ai-font-mono"
                style={
                  priceBadge.isPaid
                    ? {
                        background: 'rgba(217, 119, 6, 0.18)',
                        color: 'var(--ai-tertiary)',
                      }
                    : {
                        background: 'rgba(20, 108, 46, 0.22)',
                        color: 'var(--ai-success)',
                      }
                }
              >
                {priceBadge.text}
              </span>
            )}
            {!priceBadge && m.isFree && (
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
            {modalityBadge && (
              <span
                className="px-1.5 py-0.5 rounded text-[10px] ai-font-mono"
                style={{
                  background: 'var(--ai-surface-high)',
                  color: 'var(--ai-on-surface-variant)',
                }}
              >
                {modalityBadge}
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

          {(unavailableReason || m.noteJa || m.noteEn) && (
            <div
              className="text-[10.5px] leading-snug"
              style={{
                color: isUnavailable
                  ? 'var(--ai-error)'
                  : 'var(--ai-on-surface-variant)',
              }}
            >
              {unavailableReason || (isJa ? m.noteJa : m.noteEn)}
            </div>
          )}
        </div>
      </button>
    );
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
        className="flex items-center gap-2 max-w-[230px] sm:max-w-[300px] min-h-[38px] px-3 py-1.5 rounded-full border transition cursor-pointer"
        style={{
          background: 'var(--ai-surface-container)',
          borderColor: open
            ? 'var(--ai-primary)'
            : isSelectedPaidOpenRouter
            ? 'rgba(245, 158, 11, 0.55)'
            : 'var(--ai-outline-variant)',
          color: 'var(--ai-on-surface)',
        }}
      >
        <Icon
          name={activeRoute === 'auto' ? 'Sparkles' : 'Cpu'}
          size={14}
          className="shrink-0"
          style={{ color: isSelectedPaidOpenRouter ? 'var(--ai-tertiary)' : 'var(--ai-primary)' }}
        />
        <span className="truncate text-xs font-semibold">{triggerPrimaryLabel}</span>
        {activeRoute !== 'auto' && (
          <span
            className="hidden sm:inline-block shrink-0 px-1.5 py-0.5 rounded-md text-[10px] ai-font-mono"
            style={{
              background: isSelectedPaidOpenRouter
                ? 'rgba(217, 119, 6, 0.2)'
                : 'var(--ai-surface-highest)',
              color: isSelectedPaidOpenRouter
                ? 'var(--ai-tertiary)'
                : 'var(--ai-on-surface-variant)',
            }}
          >
            {isSelectedPaidOpenRouter
              ? isJa
                ? '有料BYOK'
                : 'Paid BYOK'
              : activeTabMeta.shortLabel}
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
          className="absolute left-0 top-full mt-2 z-50 w-[min(560px,calc(100vw-24px))] max-h-[min(78vh,580px)] flex flex-col rounded-[20px] ai-glass-float overflow-hidden"
          style={{ color: 'var(--ai-on-surface)' }}
        >
          {/* Provider Route Tabs */}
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
                    setSelectedProvider('all');
                  }}
                  className="min-h-[32px] px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap transition cursor-pointer shrink-0"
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

          {/* Search, Free-Only Toggle (default ON for OpenRouter), & Refresh Bar */}
          <div
            className="px-3 py-2 border-b flex flex-wrap items-center gap-2 shrink-0"
            style={{ borderColor: 'var(--ai-outline-variant)' }}
          >
            <div
              className="flex-1 min-w-[160px] flex items-center gap-2 px-2.5 py-1.5 rounded-xl border"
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
                placeholder={
                  richFiltersEnabled
                    ? isJa
                      ? 'モデル名・ID・プロバイダ・モダリティで検索...'
                      : 'Search model, ID, provider, modality...'
                    : isJa
                    ? 'モデル名・IDで検索...'
                    : 'Search models by name or ID...'
                }
                className="flex-1 min-w-0 bg-transparent text-xs outline-none"
                style={{ color: 'var(--ai-on-surface)' }}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label={isJa ? '検索をクリア' : 'Clear search'}
                  className="opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <Icon name="X" size={12} />
                </button>
              )}
            </div>

            {richFiltersEnabled && (
              <button
                type="button"
                role="switch"
                aria-checked={freeOnly}
                onClick={() => {
                  setFreeOnly((v) => !v);
                  setShowAllUnfiltered(false);
                }}
                className="min-h-[34px] px-2.5 py-1 rounded-xl border text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition"
                style={
                  freeOnly
                    ? {
                        background: 'rgba(20, 108, 46, 0.2)',
                        borderColor: 'rgba(20, 108, 46, 0.45)',
                        color: 'var(--ai-success)',
                      }
                    : {
                        background: 'rgba(217, 119, 6, 0.16)',
                        borderColor: 'rgba(217, 119, 6, 0.4)',
                        color: 'var(--ai-tertiary)',
                      }
                }
              >
                <span>
                  {freeOnly
                    ? isJa
                      ? `無料 (:free) のみ (${freeCount})`
                      : `Free (:free) only (${freeCount})`
                    : isJa
                    ? `全モデル (${catalog?.models.length ?? 0})`
                    : `All models (${catalog?.models.length ?? 0})`}
                </span>
              </button>
            )}

            {currentTabMeta.supportsDynamicList && (
              <button
                type="button"
                onClick={() => void loadModels(browseRoute, true)}
                disabled={loading}
                title={isJa ? '一覧を再取得' : 'Refresh live list'}
                aria-label={isJa ? '一覧を再取得' : 'Refresh live list'}
                className="min-w-[34px] min-h-[34px] p-2 rounded-xl border flex items-center justify-center cursor-pointer disabled:opacity-50"
                style={{
                  background: 'var(--ai-surface-high)',
                  borderColor: 'var(--ai-outline-variant)',
                }}
              >
                <Icon name="RefreshCw" size={13} className={loading ? 'animate-spin' : ''} />
              </button>
            )}
          </div>

          {/* Provider Filter Strip (OpenRouter / Rich Catalog) */}
          {richFiltersEnabled && !editingFallback && providerFacets.length > 1 && (
            <div
              className="px-3 py-1.5 border-b flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0"
              style={{
                background: 'var(--ai-surface-low)',
                borderColor: 'var(--ai-outline-variant)',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setSelectedProvider('all');
                  setShowAllUnfiltered(false);
                }}
                className="px-2 py-1 rounded-lg text-[10.5px] font-semibold whitespace-nowrap cursor-pointer shrink-0 transition"
                style={
                  selectedProvider === 'all'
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
                {isJa
                  ? `すべて (${tierFilteredModels.length})`
                  : `All (${tierFilteredModels.length})`}
              </button>
              {providerFacets.map((prov) => {
                const active = selectedProvider === prov.id;
                return (
                  <button
                    key={prov.id}
                    type="button"
                    onClick={() => setSelectedProvider(prov.id)}
                    className="px-2 py-1 rounded-lg text-[10.5px] font-semibold whitespace-nowrap cursor-pointer shrink-0 transition"
                    style={
                      active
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
                    {prov.label} ({prov.count})
                  </button>
                );
              })}
            </div>
          )}

          {/* Billing / Shared-Key Policy Notice for OpenRouter */}
          {browseRoute === 'openrouter-free' && !editingFallback && !freeOnly && (
            <div
              className="px-3 py-2 text-[10.5px] leading-snug border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
              style={{
                background: 'rgba(217, 119, 6, 0.12)',
                borderColor: 'rgba(217, 119, 6, 0.3)',
                color: 'var(--ai-tertiary)',
              }}
            >
              <div className="flex items-start gap-1.5 min-w-0 flex-1">
                <Icon name="AlertTriangle" size={13} className="shrink-0 mt-0.5" />
                <span>
                  {hasOpenRouterByokKey
                    ? isJa
                      ? 'BYOK 課金警告: :free 以外のモデルを選択すると、ご自身の OpenRouter 残高から表示単価（USD / 1Mトークン）に応じて課金されます。'
                      : 'BYOK Billing Warning: Selecting non-:free models bills your personal OpenRouter credits at the displayed USD / 1M token rates.'
                    : isJa
                    ? 'バックエンド共有キー経路では課金事故防止のため :free モデルのみ許可されています。有料モデルを使うには設定で個人の OpenRouter APIキー（BYOK）を登録してください。'
                    : 'Shared backend key allows :free models only to prevent accidental charges. Configure your personal OpenRouter BYOK key in Settings to use paid models.'}
                </span>
              </div>
              {!hasOpenRouterByokKey && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenSettings();
                  }}
                  className="px-2.5 py-1 rounded-lg text-[10.5px] font-bold shrink-0 cursor-pointer border"
                  style={{
                    borderColor: 'currentColor',
                    background: 'transparent',
                  }}
                >
                  {isJa ? 'BYOK設定' : 'Set BYOK Key'}
                </button>
              )}
            </div>
          )}

          {/* Source & Fallback Status Bar */}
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
                    ? `APIから動的取得済み（表示 ${filteredModels.length} / 全${catalog.models.length}件）`
                    : `Live catalog (${filteredModels.length} shown / ${catalog.models.length} total)`
                  : catalog.source === 'static-fallback'
                  ? isJa
                    ? `一覧API取得不可のため静的フォールバック表示${catalog.errorMessage ? ` (${catalog.errorMessage})` : ''}`
                    : `Static fallback list${catalog.errorMessage ? ` (${catalog.errorMessage})` : ''}`
                  : isJa
                  ? currentTabMeta.labelJa
                  : currentTabMeta.labelEn}
              </span>
              <div className="flex items-center gap-2.5">
                {activeRoute !== 'auto' && browseRoute !== 'auto' && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelect('auto', '');
                      setOpen(false);
                    }}
                    className="underline font-semibold cursor-pointer"
                    style={{ color: 'var(--ai-on-surface-variant)' }}
                  >
                    {isJa ? 'おまかせ(自動)へ戻す' : 'Switch to Auto'}
                  </button>
                )}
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
                      ? '該当するモデルが見つかりませんでした。'
                      : 'No matching models available.'}
                  </div>
                  {richFiltersEnabled && freeOnly && (
                    <button
                      type="button"
                      onClick={() => setFreeOnly(false)}
                      className="underline font-semibold cursor-pointer"
                      style={{ color: 'var(--ai-primary)' }}
                    >
                      {isJa ? '無料フィルタを解除して全モデルから探す' : 'Show all paid + free models'}
                    </button>
                  )}
                </div>
              )}

              {!loading &&
                groupedVisibleModels &&
                groupedVisibleModels.map((grp) => (
                  <div key={grp.providerId} className="space-y-0.5 pb-1.5">
                    <div
                      className="sticky top-0 z-10 px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider flex items-center justify-between backdrop-blur-md"
                      style={{
                        background: 'var(--ai-surface-container)',
                        color: 'var(--ai-on-surface-variant)',
                      }}
                    >
                      <span>{grp.providerLabel}</span>
                      <span className="ai-font-mono">{grp.items.length}</span>
                    </div>
                    {grp.items.map(renderModelRow)}
                  </div>
                ))}

              {!loading && !groupedVisibleModels && visibleModels.map(renderModelRow)}

              {!loading && filteredModels.length > visibleModels.length && (
                <div className="pt-1 pb-2 text-center">
                  <button
                    type="button"
                    onClick={() => setShowAllUnfiltered(true)}
                    className="px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer"
                    style={{
                      background: 'var(--ai-surface-high)',
                      borderColor: 'var(--ai-outline-variant)',
                    }}
                  >
                    {isJa
                      ? `残り ${filteredModels.length - visibleModels.length} 件をすべて表示`
                      : `Show all remaining ${filteredModels.length - visibleModels.length} models`}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

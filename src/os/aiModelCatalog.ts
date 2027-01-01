import {
  checkChromeNanoAvailability,
  checkWebGPUAvailability,
  hasAnyBYOKKey,
  isStrictOpenRouterFreeModel,
  loadAIProviderConfig,
  type AIModelSelectionId,
  type AIProviderConfig,
  type AITierId,
} from './aiClient';

export type AIModelRouteKey =
  | 'auto'
  | 'openrouter-free'
  | 'llm7'
  | 'pollinations'
  | 'kilo-ovh'
  | 'puter'
  | 'byok'
  | 'gemini-nano'
  | 'webllm'
  | 'backend'
  | 'g4f';

export interface AIModelPricing {
  /** USD per 1M input (prompt) tokens */
  promptPerMillion?: number;
  /** USD per 1M output (completion) tokens */
  completionPerMillion?: number;
  /** True when router uses dynamic per-target pricing (e.g., negative sentinel like -1) */
  isDynamic?: boolean;
}

export interface AIModelEntry {
  id: string;
  label: string;
  routeKey: AIModelRouteKey;
  /** Upstream provider slug (e.g., 'anthropic', 'openai', 'google', 'openrouter') */
  providerId?: string;
  /** Human-readable provider display name */
  providerLabel?: string;
  /** True only when confirmed free (:free, openrouter/free, $0/$0, or free route) */
  isFree?: boolean;
  /** True only when model ID is openrouter/free or ends with :free (required for shared backend key) */
  isStrictFreeSuffix?: boolean;
  /** True when confirmed paid or dynamically billed */
  isPaid?: boolean;
  /** Pricing in USD per 1M tokens (parsed strictly from API pricing.prompt / pricing.completion) */
  pricing?: AIModelPricing;
  /** Context length in tokens — omitted when API does not provide it */
  contextLength?: number;
  /** Raw architecture modality string (e.g., "text+image->text") */
  modality?: string;
  /** Explicit input modalities (e.g., ["text", "image", "file"]) */
  inputModalities?: string[];
  /** Explicit output modalities (e.g., ["text"]) */
  outputModalities?: string[];
  /** True/false only when confirmed by API or verified model metadata */
  supportsVision?: boolean;
  supportsReasoning?: boolean;
  supportsTools?: boolean;
  /** Estimated VRAM / download footprint in MB (WebLLM) */
  vramMB?: number;
  noteJa?: string;
  noteEn?: string;
  /** True when backend does not accept client-chosen model IDs */
  isBackendDefaultOnly?: boolean;
  /** True when environment does not support running this model */
  unavailableReasonJa?: string;
  unavailableReasonEn?: string;
}

export interface RouteModelFetchResult {
  routeKey: AIModelRouteKey;
  models: AIModelEntry[];
  source: 'live' | 'static-fallback' | 'fixed' | 'error';
  errorMessage?: string;
  fetchedAt: number;
  resetNoticeJa?: string;
  resetNoticeEn?: string;
}

export interface AIRouteTabMeta {
  key: AIModelRouteKey;
  selectionId: AIModelSelectionId;
  labelJa: string;
  labelEn: string;
  shortLabel: string;
  supportsDynamicList: boolean;
  allowCustomModelId?: boolean;
  /** True when this provider supports free/paid toggle, provider grouping & pricing display */
  supportsRichCatalogFilters?: boolean;
}

/**
 * Extensible OpenAI-compatible catalog provider adapter interface.
 * Optional third-party routers (such as OrcaRouter) can be added to the exact same
 * model picker UI by registering an adapter here, without hardcoding or requiring them.
 */
export interface OptionalCatalogProviderAdapter {
  id: string;
  labelJa: string;
  labelEn: string;
  shortLabel: string;
  modelsEndpoint: string;
  chatEndpoint: string;
  requiresByokKey: boolean;
  fetchModels: () => Promise<AIModelEntry[]>;
}

const optionalCatalogProviders: OptionalCatalogProviderAdapter[] = [];

export function registerOptionalCatalogProvider(adapter: OptionalCatalogProviderAdapter): void {
  if (!optionalCatalogProviders.some((p) => p.id === adapter.id)) {
    optionalCatalogProviders.push(adapter);
  }
}

export function getRegisteredOptionalCatalogProviders(): readonly OptionalCatalogProviderAdapter[] {
  return optionalCatalogProviders;
}

export const AI_ROUTE_TABS: AIRouteTabMeta[] = [
  { key: 'auto', selectionId: 'auto', labelJa: '自動（フォールバック）', labelEn: 'Auto (Fallback)', shortLabel: 'Auto', supportsDynamicList: false },
  {
    key: 'openrouter-free',
    selectionId: 'openrouter-free',
    labelJa: 'OpenRouter（全モデル）',
    labelEn: 'OpenRouter (All Models)',
    shortLabel: 'OpenRouter',
    supportsDynamicList: true,
    supportsRichCatalogFilters: true,
  },
  { key: 'llm7', selectionId: 'llm7', labelJa: 'LLM7（無料）', labelEn: 'LLM7 (Free)', shortLabel: 'LLM7', supportsDynamicList: true },
  { key: 'pollinations', selectionId: 'pollinations', labelJa: 'Pollinations', labelEn: 'Pollinations', shortLabel: 'Pollinations', supportsDynamicList: true },
  { key: 'kilo-ovh', selectionId: 'kilo-ovh', labelJa: 'Kilo / OVH', labelEn: 'Kilo / OVH', shortLabel: 'Kilo/OVH', supportsDynamicList: true },
  { key: 'puter', selectionId: 'puter', labelJa: 'Puter.js', labelEn: 'Puter.js', shortLabel: 'Puter', supportsDynamicList: true },
  { key: 'byok', selectionId: 'byok', labelJa: 'BYOK（個人キー）', labelEn: 'BYOK (Personal Key)', shortLabel: 'BYOK', supportsDynamicList: true, allowCustomModelId: true },
  { key: 'gemini-nano', selectionId: 'gemini-nano', labelJa: 'Gemini Nano', labelEn: 'Gemini Nano', shortLabel: 'Nano', supportsDynamicList: false },
  { key: 'webllm', selectionId: 'webllm', labelJa: 'WebLLM（WebGPU）', labelEn: 'WebLLM (WebGPU)', shortLabel: 'WebLLM', supportsDynamicList: true },
  { key: 'backend', selectionId: 'backend', labelJa: 'OS バックエンド', labelEn: 'OS Backend', shortLabel: 'Backend', supportsDynamicList: false },
  { key: 'g4f', selectionId: 'g4f', labelJa: 'g4f（バックエンド）', labelEn: 'g4f (Backend)', shortLabel: 'g4f', supportsDynamicList: false },
];

const ROUTE_MODELS_STORAGE_KEY = 'glasis_ai_route_models_v1';
const STATIC_FALLBACK_STORAGE_KEY = 'glasis_ai_static_fallback_catalog_v1';

/**
 * Editable static fallback models (verified real live model IDs ONLY).
 * Used only when a route's live model-list API cannot be reached (e.g., offline/CORS).
 */
export const DEFAULT_STATIC_FALLBACK_MODELS: Partial<Record<AIModelRouteKey, string[]>> = {
  'openrouter-free': [
    'openrouter/free',
    'google/gemma-4-31b-it:free',
    'google/gemma-4-26b-a4b-it:free',
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    'z-ai/glm-5.3:free',
    'prime-intellect/intellect-4:free',
  ],
  llm7: ['default'],
  pollinations: ['openai'],
  'kilo-ovh': ['kilo/auto-free', 'Qwen2.5-Coder-32B-Instruct'],
  puter: [],
  byok: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash', 'llama-3.3-70b-versatile'],
  webllm: [
    'Llama-3.2-1B-Instruct-q4f16_1-MLC',
    'Llama-3.2-3B-Instruct-q4f16_1-MLC',
    'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
    'Qwen2.5-3B-Instruct-q4f16_1-MLC',
  ],
};

const KNOWN_WEBLLM_VRAM_MB: Record<string, number> = {
  'Llama-3.2-1B-Instruct-q4f16_1-MLC': 880,
  'Llama-3.2-3B-Instruct-q4f16_1-MLC': 2260,
  'Qwen2.5-1.5B-Instruct-q4f16_1-MLC': 1630,
  'Qwen2.5-3B-Instruct-q4f16_1-MLC': 2505,
  'Phi-3.5-mini-instruct-q4f16_1-MLC': 2520,
  'gemma-2-2b-it-q4f16_1-MLC': 1895,
};

export function loadStaticFallbackCatalog(): Partial<Record<AIModelRouteKey, string[]>> {
  try {
    const raw = localStorage.getItem(STATIC_FALLBACK_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STATIC_FALLBACK_MODELS };
    const parsed = JSON.parse(raw) as Partial<Record<AIModelRouteKey, string[]>>;
    return { ...DEFAULT_STATIC_FALLBACK_MODELS, ...parsed };
  } catch {
    return { ...DEFAULT_STATIC_FALLBACK_MODELS };
  }
}

export function saveStaticFallbackModels(routeKey: AIModelRouteKey, modelIds: string[]): void {
  try {
    const current = loadStaticFallbackCatalog();
    const cleaned = Array.from(new Set(modelIds.map((m) => m.trim()).filter(Boolean)));
    current[routeKey] = cleaned;
    localStorage.setItem(STATIC_FALLBACK_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // ignore storage errors
  }
}

export function loadSelectedRouteModels(): Partial<Record<AIModelRouteKey, string>> {
  try {
    const raw = localStorage.getItem(ROUTE_MODELS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<Record<AIModelRouteKey, string>>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveSelectedRouteModel(routeKey: AIModelRouteKey, modelId: string): void {
  try {
    const current = loadSelectedRouteModels();
    if (!modelId.trim()) {
      delete current[routeKey];
    } else {
      current[routeKey] = modelId.trim();
    }
    localStorage.setItem(ROUTE_MODELS_STORAGE_KEY, JSON.stringify(current));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('glassium-ai-route-models-changed', { detail: current }));
    }
  } catch {
    // ignore
  }
}

export function getRouteKeyForTier(tierId: AITierId): AIModelRouteKey {
  switch (tierId) {
    case 'byok':
      return 'byok';
    case 'backend-gemini':
      return 'backend';
    case 'g4f':
      return 'g4f';
    case 'llm7':
      return 'llm7';
    case 'pollinations':
      return 'pollinations';
    case 'kilo-ovh':
      return 'kilo-ovh';
    case 'openrouter-backend':
      return 'openrouter-free';
    case 'puter':
      return 'puter';
    case 'gemini-nano':
      return 'gemini-nano';
    case 'webllm':
      return 'webllm';
  }
}

export function getSavedModelForTier(tierId: AITierId): string | undefined {
  const routeKey = getRouteKeyForTier(tierId);
  const saved = loadSelectedRouteModels()[routeKey];
  return saved?.trim() || undefined;
}

export function getDefaultModelForRoute(routeKey: AIModelRouteKey, cfg: AIProviderConfig): string {
  switch (routeKey) {
    case 'openrouter-free':
      return cfg.openrouterBackendModel || 'openrouter/free';
    case 'llm7':
      return cfg.llm7Model || 'default';
    case 'pollinations':
      return cfg.pollinationsModel || 'openai';
    case 'kilo-ovh':
      return cfg.kiloModel || 'kilo/auto-free';
    case 'byok':
      if (cfg.geminiKey.trim()) return cfg.geminiModel || 'gemini-2.5-flash';
      if (cfg.openrouterKey.trim()) return cfg.openrouterModel || 'openrouter/free';
      if (cfg.groqKey.trim()) return cfg.groqModel || 'llama-3.3-70b-versatile';
      return cfg.geminiModel || 'gemini-2.5-flash';
    case 'gemini-nano':
      return 'gemini-nano-on-device';
    case 'webllm':
      return cfg.webllmModel || 'Llama-3.2-1B-Instruct-q4f16_1-MLC';
    case 'puter':
      return '';
    case 'backend':
    case 'g4f':
    case 'auto':
    default:
      return '';
  }
}

const KNOWN_REASONING_PATTERN =
  /(deepseek-r1|qwq|qwen3|gemini-2\.5|o1\b|o3\b|o4-mini|thinking|reasoner|r1-0528)/i;
const KNOWN_VISION_PATTERN =
  /(gemini-2\.|gemini-1\.5|gpt-4o|gpt-4\.1|claude-3|claude-4|llama-3\.2-11b-vision|llama-3\.2-90b-vision|qwen2\.5-vl|gemma-3-27b|gemma-3-12b|vision|vl\b)/i;

function parseProviderFromModelId(id: string, name?: string): { providerId: string; providerLabel: string } {
  const slashIdx = id.indexOf('/');
  const rawSlug = slashIdx > 0 ? id.slice(0, slashIdx).replace(/^~/, '').toLowerCase() : 'other';
  const nameColonIdx = typeof name === 'string' ? name.indexOf(':') : -1;
  if (nameColonIdx > 0 && nameColonIdx <= 32) {
    const extracted = name!.slice(0, nameColonIdx).trim();
    if (extracted) return { providerId: rawSlug, providerLabel: extracted };
  }
  const niceMap: Record<string, string> = {
    openrouter: 'OpenRouter',
    openai: 'OpenAI',
    anthropic: 'Anthropic',
    google: 'Google',
    'meta-llama': 'Meta',
    deepseek: 'DeepSeek',
    qwen: 'Qwen',
    mistralai: 'Mistral',
    nvidia: 'NVIDIA',
    'x-ai': 'xAI',
    cohere: 'Cohere',
    perplexity: 'Perplexity',
    microsoft: 'Microsoft',
    amazon: 'Amazon',
    'z-ai': 'Z.AI',
  };
  const fallbackLabel =
    niceMap[rawSlug] ||
    rawSlug
      .split(/[-_]+/)
      .filter(Boolean)
      .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
      .join(' ');
  return { providerId: rawSlug, providerLabel: fallbackLabel || 'Other' };
}

function parseOpenRouterPricing(
  rawPricing?: { prompt?: string | number; completion?: string | number },
  strictFree?: boolean
): { pricing?: AIModelPricing; isFree: boolean; isPaid: boolean } {
  if (strictFree) {
    return {
      pricing: { promptPerMillion: 0, completionPerMillion: 0 },
      isFree: true,
      isPaid: false,
    };
  }
  const pRaw = rawPricing?.prompt !== undefined ? Number(rawPricing.prompt) : NaN;
  const cRaw = rawPricing?.completion !== undefined ? Number(rawPricing.completion) : NaN;

  if ((Number.isFinite(pRaw) && pRaw < 0) || (Number.isFinite(cRaw) && cRaw < 0)) {
    return {
      pricing: { isDynamic: true },
      isFree: false,
      isPaid: true,
    };
  }

  const promptPerMillion = Number.isFinite(pRaw) && pRaw >= 0 ? pRaw * 1_000_000 : undefined;
  const completionPerMillion = Number.isFinite(cRaw) && cRaw >= 0 ? cRaw * 1_000_000 : undefined;

  if (promptPerMillion === 0 && completionPerMillion === 0) {
    return {
      pricing: { promptPerMillion: 0, completionPerMillion: 0 },
      isFree: true,
      isPaid: false,
    };
  }
  if (promptPerMillion !== undefined || completionPerMillion !== undefined) {
    return {
      pricing: { promptPerMillion, completionPerMillion },
      isFree: false,
      isPaid: true,
    };
  }
  return { pricing: undefined, isFree: false, isPaid: true };
}

export function formatUsdPerMillion(usd?: number): string {
  if (usd === undefined || !Number.isFinite(usd)) return '—';
  if (usd === 0) return '$0';
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  if (usd < 1) return `$${usd.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')}`;
  return `$${usd.toFixed(2).replace(/\.00$/, '')}`;
}

export function formatModalityLabel(entry: Pick<AIModelEntry, 'modality' | 'inputModalities' | 'outputModalities'>): string | null {
  if (entry.inputModalities?.length || entry.outputModalities?.length) {
    const ins = entry.inputModalities?.length ? entry.inputModalities.join('+') : 'text';
    const outs = entry.outputModalities?.length ? entry.outputModalities.join('+') : 'text';
    return `${ins} → ${outs}`;
  }
  if (entry.modality && entry.modality.trim()) {
    return entry.modality.replace('->', ' → ');
  }
  return null;
}

function inferStaticEntry(routeKey: AIModelRouteKey, id: string): AIModelEntry {
  const strictFree = isStrictOpenRouterFreeModel(id);
  const isFree =
    routeKey === 'llm7' ||
    routeKey === 'pollinations' ||
    routeKey === 'kilo-ovh' ||
    routeKey === 'webllm' ||
    routeKey === 'gemini-nano' ||
    (routeKey === 'openrouter-free' ? strictFree : id.endsWith(':free'));
  const provider =
    routeKey === 'openrouter-free' ? parseProviderFromModelId(id) : undefined;

  return {
    id,
    label: id === 'openrouter/free' ? 'Free Models Router (openrouter/free)' : id,
    routeKey,
    providerId: provider?.providerId,
    providerLabel: provider?.providerLabel,
    isFree: isFree || undefined,
    isStrictFreeSuffix: routeKey === 'openrouter-free' ? strictFree : undefined,
    isPaid: routeKey === 'openrouter-free' ? !isFree : undefined,
    pricing:
      routeKey === 'openrouter-free' && isFree
        ? { promptPerMillion: 0, completionPerMillion: 0 }
        : undefined,
    vramMB: routeKey === 'webllm' ? KNOWN_WEBLLM_VRAM_MB[id] : undefined,
    supportsReasoning: KNOWN_REASONING_PATTERN.test(id) ? true : undefined,
    supportsVision: KNOWN_VISION_PATTERN.test(id) ? true : undefined,
  };
}

// Session cache for dynamic route catalogs
const routeCatalogCache = new Map<AIModelRouteKey, RouteModelFetchResult>();

export function getCachedRouteCatalog(routeKey: AIModelRouteKey): RouteModelFetchResult | undefined {
  return routeCatalogCache.get(routeKey);
}

async function fetchJsonWithTimeout(url: string, headers?: Record<string, string>, timeoutMs = 6500): Promise<unknown> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Dynamically fetches available concrete models for a route.
 * Never fabricates nonexistent models; falls back cleanly to editable static fallback list on network error.
 * Automatically resets saved model ID if it disappeared from the live list and returns an honest notice.
 */
export async function fetchRouteModels(
  routeKey: AIModelRouteKey,
  options?: { forceRefresh?: boolean }
): Promise<RouteModelFetchResult> {
  const cached = routeCatalogCache.get(routeKey);
  if (cached && !options?.forceRefresh && Date.now() - cached.fetchedAt < 5 * 60 * 1000) {
    return cached;
  }

  const cfg = loadAIProviderConfig();
  const fallbackCatalog = loadStaticFallbackCatalog();
  const savedModels = loadSelectedRouteModels();
  const savedModelId = savedModels[routeKey];

  const finalize = (result: RouteModelFetchResult): RouteModelFetchResult => {
    // Check if previously saved model vanished from a live fetched list
    if (
      result.source === 'live' &&
      savedModelId &&
      routeKey !== 'byok' &&
      result.models.length > 0 &&
      !result.models.some((m) => m.id === savedModelId)
    ) {
      const fallbackDefault = result.models[0]?.id || getDefaultModelForRoute(routeKey, cfg);
      saveSelectedRouteModel(routeKey, fallbackDefault);
      result.resetNoticeJa = `選択していたモデル「${savedModelId}」が一覧から終了したため、既定モデル（${fallbackDefault}）へ戻しました。`;
      result.resetNoticeEn = `Selected model "${savedModelId}" is no longer listed; reset to default (${fallbackDefault}).`;
    }
    routeCatalogCache.set(routeKey, result);
    return result;
  };

  if (routeKey === 'auto') {
    return finalize({
      routeKey,
      source: 'fixed',
      fetchedAt: Date.now(),
      models: [
        {
          id: 'auto',
          label: '自動（利用可能な経路へ順次フォールバック）',
          routeKey: 'auto',
          isFree: true,
          noteJa: '各経路で選択済みのモデル（未選択時は既定モデル）を優先順に使用します',
          noteEn: 'Uses each tier’s selected model (or tier default) in fallback order',
        },
      ],
    });
  }

  if (routeKey === 'backend') {
    return finalize({
      routeKey,
      source: 'fixed',
      fetchedAt: Date.now(),
      models: [
        {
          id: '',
          label: '既定モデル（バックエンド委任）',
          routeKey: 'backend',
          isBackendDefaultOnly: true,
          supportsReasoning: true,
          noteJa: 'OS バックエンド（/api/ai/chat）の設定モデルを使用します',
          noteEn: 'Uses the model configured on OS backend (/api/ai/chat)',
        },
      ],
    });
  }

  if (routeKey === 'g4f') {
    return finalize({
      routeKey,
      source: 'fixed',
      fetchedAt: Date.now(),
      models: [
        {
          id: '',
          label: '既定モデル（バックエンド委任）',
          routeKey: 'g4f',
          isFree: true,
          isBackendDefaultOnly: true,
          supportsReasoning: false,
          noteJa: 'バックエンドの g4f リレーが既定モデルで応答します（機密情報入力不可）',
          noteEn: 'Handled by backend g4f relay using its default model (no confidential data)',
        },
      ],
    });
  }

  if (routeKey === 'gemini-nano') {
    const check = await checkChromeNanoAvailability();
    return finalize({
      routeKey,
      source: 'fixed',
      fetchedAt: Date.now(),
      models: [
        {
          id: 'gemini-nano-on-device',
          label: 'Gemini Nano（端末内蔵）',
          routeKey: 'gemini-nano',
          isFree: true,
          supportsReasoning: false,
          supportsVision: false,
          unavailableReasonJa: check.available ? undefined : `この環境では利用不可 (${check.status})`,
          unavailableReasonEn: check.available ? undefined : `Unavailable on this browser (${check.status})`,
        },
      ],
    });
  }

  if (routeKey === 'openrouter-free') {
    try {
      const data = (await fetchJsonWithTimeout('https://openrouter.ai/api/v1/models', undefined, 9000)) as {
        data?: Array<{
          id?: string;
          name?: string;
          context_length?: number;
          pricing?: { prompt?: string | number; completion?: string | number };
          architecture?: {
            modality?: string;
            input_modalities?: string[];
            output_modalities?: string[];
          };
          supported_parameters?: string[];
          reasoning?: { mandatory?: boolean; supported_efforts?: string[] } | null;
        }>;
      };
      const items = Array.isArray(data?.data) ? data.data : [];
      const seenIds = new Set<string>();
      const allModels: AIModelEntry[] = [];

      for (const m of items) {
        const rawId = typeof m?.id === 'string' ? m.id.trim() : '';
        if (!rawId || seenIds.has(rawId)) continue;
        seenIds.add(rawId);

        const strictFree = isStrictOpenRouterFreeModel(rawId);
        const { pricing, isFree, isPaid } = parseOpenRouterPricing(m.pricing, strictFree);
        const inputMods = Array.isArray(m.architecture?.input_modalities)
          ? m.architecture!.input_modalities.filter((x): x is string => typeof x === 'string')
          : undefined;
        const outputMods = Array.isArray(m.architecture?.output_modalities)
          ? m.architecture!.output_modalities.filter((x): x is string => typeof x === 'string')
          : undefined;
        const modality = typeof m.architecture?.modality === 'string' ? m.architecture.modality : undefined;
        const modStr = (modality || '').toLowerCase();
        const params = Array.isArray(m.supported_parameters) ? m.supported_parameters : [];
        const hasVision =
          Boolean(inputMods?.includes('image')) ||
          modStr.split('->')[0]?.includes('image') ||
          false;
        const hasReasoning =
          params.includes('reasoning') ||
          params.includes('reasoning_effort') ||
          params.includes('include_reasoning') ||
          Boolean(m.reasoning);
        const hasTools = params.includes('tools');
        const { providerId, providerLabel } = parseProviderFromModelId(rawId, m.name);

        allModels.push({
          id: rawId,
          label: m.name ? m.name : rawId,
          routeKey: 'openrouter-free',
          providerId,
          providerLabel,
          isFree,
          isStrictFreeSuffix: strictFree,
          isPaid,
          pricing,
          contextLength:
            typeof m.context_length === 'number' && m.context_length > 0 ? m.context_length : undefined,
          modality,
          inputModalities: inputMods,
          outputModalities: outputMods,
          supportsVision: hasVision,
          supportsReasoning: hasReasoning,
          supportsTools: hasTools,
          noteJa:
            rawId === 'openrouter/free'
              ? '利用可能な OpenRouter :free モデルを自動ルーティング'
              : undefined,
          noteEn:
            rawId === 'openrouter/free'
              ? 'Automatically routes to an available OpenRouter :free model'
              : undefined,
        });
      }

      // Pin openrouter/free at the very top if present (or add if live list omitted it), then keep :free models before paid
      if (!seenIds.has('openrouter/free')) {
        allModels.unshift({
          id: 'openrouter/free',
          label: 'Free Models Router (openrouter/free)',
          routeKey: 'openrouter-free',
          providerId: 'openrouter',
          providerLabel: 'OpenRouter',
          isFree: true,
          isStrictFreeSuffix: true,
          isPaid: false,
          pricing: { promptPerMillion: 0, completionPerMillion: 0 },
          supportsReasoning: true,
          noteJa: '利用可能な OpenRouter :free モデルを自動ルーティング',
          noteEn: 'Automatically routes to an available OpenRouter :free model',
        });
      } else {
        allModels.sort((a, b) => {
          if (a.id === 'openrouter/free') return -1;
          if (b.id === 'openrouter/free') return 1;
          if (Boolean(a.isStrictFreeSuffix) !== Boolean(b.isStrictFreeSuffix)) {
            return a.isStrictFreeSuffix ? -1 : 1;
          }
          return a.label.localeCompare(b.label);
        });
      }

      if (allModels.length > 0) {
        return finalize({ routeKey, models: allModels, source: 'live', fetchedAt: Date.now() });
      }
      throw new Error('Empty OpenRouter model list');
    } catch (err) {
      const fallbackIds = fallbackCatalog['openrouter-free'] || [];
      return finalize({
        routeKey,
        models: fallbackIds.map((id) => inferStaticEntry(routeKey, id)),
        source: 'static-fallback',
        errorMessage: err instanceof Error ? err.message : '取得失敗',
        fetchedAt: Date.now(),
      });
    }
  }

  if (routeKey === 'llm7') {
    try {
      const data = (await fetchJsonWithTimeout('https://api.llm7.io/v1/models', {
        Authorization: 'Bearer unused',
      })) as
        | { data?: Array<{ id?: string; modalities?: { input?: string[] }; reasoning?: boolean }> }
        | Array<{ id?: string; modalities?: { input?: string[] }; reasoning?: boolean }>;
      const list = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
      const models: AIModelEntry[] = [];
      for (const item of list) {
        const id = typeof item === 'string' ? item : item?.id;
        if (!id) continue;
        const inputs = typeof item === 'object' ? item?.modalities?.input || [] : [];
        models.push({
          id,
          label: id,
          routeKey: 'llm7',
          isFree: true,
          supportsVision: inputs.includes('image') ? true : undefined,
          supportsReasoning:
            typeof item === 'object' && typeof item?.reasoning === 'boolean'
              ? item.reasoning
              : undefined,
        });
      }
      if (models.length > 0) {
        return finalize({ routeKey, models, source: 'live', fetchedAt: Date.now() });
      }
      throw new Error('Empty LLM7 model list');
    } catch (err) {
      const fallbackIds = fallbackCatalog.llm7 || [];
      return finalize({
        routeKey,
        models: fallbackIds.map((id) => inferStaticEntry(routeKey, id)),
        source: 'static-fallback',
        errorMessage: err instanceof Error ? err.message : '取得失敗',
        fetchedAt: Date.now(),
      });
    }
  }

  if (routeKey === 'pollinations') {
    try {
      const data = (await fetchJsonWithTimeout('https://text.pollinations.ai/models')) as Array<{
        name?: string;
        description?: string;
        vision?: boolean;
        reasoning?: boolean;
        tools?: boolean;
        maxInputChars?: number;
      }>;
      const list = Array.isArray(data) ? data : [];
      const models: AIModelEntry[] = list
        .filter((m) => m && typeof m.name === 'string' && m.name.trim())
        .map((m) => ({
          id: m.name!.trim(),
          label: m.description ? `${m.name} — ${m.description}` : m.name!.trim(),
          routeKey: 'pollinations' as const,
          isFree: true,
          supportsVision: m.vision === true ? true : undefined,
          supportsReasoning: m.reasoning === true ? true : undefined,
          supportsTools: m.tools === true ? true : undefined,
        }));
      if (models.length > 0) {
        return finalize({ routeKey, models, source: 'live', fetchedAt: Date.now() });
      }
      throw new Error('Empty Pollinations model list');
    } catch (err) {
      const fallbackIds = fallbackCatalog.pollinations || [];
      return finalize({
        routeKey,
        models: fallbackIds.map((id) => inferStaticEntry(routeKey, id)),
        source: 'static-fallback',
        errorMessage: err instanceof Error ? err.message : '取得失敗',
        fetchedAt: Date.now(),
      });
    }
  }

  if (routeKey === 'kilo-ovh') {
    try {
      const data = (await fetchJsonWithTimeout('https://api.kilo.ai/api/gateway/models')) as {
        data?: Array<{ id?: string; name?: string; context_length?: number }>;
      };
      const items = Array.isArray(data?.data) ? data.data : [];
      const freeOnly = items
        .filter((m) => m?.id && (m.id.includes('free') || m.id.includes('auto')))
        .slice(0, 40)
        .map((m) => ({
          id: m.id!,
          label: m.name || m.id!,
          routeKey: 'kilo-ovh' as const,
          isFree: true,
          contextLength: typeof m.context_length === 'number' ? m.context_length : undefined,
        }));
      if (freeOnly.length > 0) {
        return finalize({ routeKey, models: freeOnly, source: 'live', fetchedAt: Date.now() });
      }
      throw new Error('No free Kilo models returned');
    } catch (err) {
      const fallbackIds = fallbackCatalog['kilo-ovh'] || [];
      return finalize({
        routeKey,
        models: fallbackIds.map((id) => inferStaticEntry(routeKey, id)),
        source: 'static-fallback',
        errorMessage: err instanceof Error ? err.message : '取得失敗',
        fetchedAt: Date.now(),
      });
    }
  }

  if (routeKey === 'puter') {
    try {
      const win = window as unknown as {
        puter?: { ai?: { listModels?: () => Promise<unknown> } };
      };
      if (typeof win.puter?.ai?.listModels === 'function') {
        const raw = await win.puter.ai.listModels();
        const arr = Array.isArray(raw) ? raw : [];
        const models: AIModelEntry[] = arr
          .map((item): AIModelEntry | null => {
            if (typeof item === 'string' && item.trim()) {
              return { id: item.trim(), label: item.trim(), routeKey: 'puter', isFree: true };
            }
            if (item && typeof item === 'object') {
              const obj = item as { id?: string; name?: string; max_tokens?: number; context_window?: number };
              if (!obj.id) return null;
              return {
                id: obj.id,
                label: obj.name || obj.id,
                routeKey: 'puter',
                isFree: true,
                contextLength: obj.context_window || obj.max_tokens || undefined,
              };
            }
            return null;
          })
          .filter((x): x is AIModelEntry => Boolean(x));
        if (models.length > 0) {
          return finalize({ routeKey, models, source: 'live', fetchedAt: Date.now() });
        }
      }
      // Puter SDK not loaded or listModels unavailable -> honest default option (no fabricated legacy models!)
      return finalize({
        routeKey,
        models: [
          {
            id: '',
            label: 'Puter.js 既定モデル（SDK委任）',
            routeKey: 'puter',
            isFree: true,
            noteJa: 'Puter.js ログイン後に動的一覧が利用可能な場合は自動表示します',
            noteEn: 'Uses Puter.js default model (dynamic list populates when Puter SDK exposes listModels)',
          },
          ...(fallbackCatalog.puter || []).map((id) => inferStaticEntry(routeKey, id)),
        ],
        source: 'static-fallback',
        fetchedAt: Date.now(),
      });
    } catch (err) {
      return finalize({
        routeKey,
        models: [
          {
            id: '',
            label: 'Puter.js 既定モデル（SDK委任）',
            routeKey: 'puter',
            isFree: true,
          },
        ],
        source: 'static-fallback',
        errorMessage: err instanceof Error ? err.message : '取得失敗',
        fetchedAt: Date.now(),
      });
    }
  }

  if (routeKey === 'webllm') {
    const gpu = await checkWebGPUAvailability();
    const unavailableJa = gpu.available ? undefined : gpu.reason;
    const unavailableEn = gpu.available ? undefined : 'WebGPU unavailable on this browser/device';
    const fallbackIds = fallbackCatalog.webllm || [];
    const models: AIModelEntry[] = fallbackIds.map((id) => ({
      id,
      label: id,
      routeKey: 'webllm',
      isFree: true,
      vramMB: KNOWN_WEBLLM_VRAM_MB[id],
      supportsReasoning: false,
      supportsVision: false,
      unavailableReasonJa: unavailableJa,
      unavailableReasonEn: unavailableEn,
      noteJa: KNOWN_WEBLLM_VRAM_MB[id]
        ? `初回ダウンロード・VRAM目安: 約 ${(KNOWN_WEBLLM_VRAM_MB[id] / 1024).toFixed(1)} GB`
        : '初回実行時にモデルをダウンロードしてキャッシュします',
      noteEn: KNOWN_WEBLLM_VRAM_MB[id]
        ? `Estimated VRAM / download: ~${(KNOWN_WEBLLM_VRAM_MB[id] / 1024).toFixed(1)} GB`
        : 'Downloads and caches model weights on first run',
    }));
    return finalize({
      routeKey,
      models,
      source: 'fixed',
      fetchedAt: Date.now(),
    });
  }

  if (routeKey === 'byok') {
    const entries: AIModelEntry[] = [];
    const hasKey = hasAnyBYOKKey(cfg);
    // Verified Gemini representative models + BYOK custom ID input supported in picker
    const geminiModels: AIModelEntry[] = [
      {
        id: 'gemini-2.5-flash',
        label: 'Gemini 2.5 Flash',
        routeKey: 'byok',
        contextLength: 1048576,
        supportsVision: true,
        supportsReasoning: true,
        supportsTools: true,
      },
      {
        id: 'gemini-2.5-pro',
        label: 'Gemini 2.5 Pro',
        routeKey: 'byok',
        contextLength: 1048576,
        supportsVision: true,
        supportsReasoning: true,
        supportsTools: true,
      },
      {
        id: 'gemini-2.0-flash',
        label: 'Gemini 2.0 Flash',
        routeKey: 'byok',
        contextLength: 1048576,
        supportsVision: true,
        supportsReasoning: false,
        supportsTools: true,
      },
    ];
    entries.push(...geminiModels);

    // Also include Groq / OpenRouter verified entries or live fetch if key exists
    if (cfg.groqKey.trim()) {
      entries.push({
        id: cfg.groqModel || 'llama-3.3-70b-versatile',
        label: `${cfg.groqModel || 'llama-3.3-70b-versatile'} (Groq)`,
        routeKey: 'byok',
        supportsTools: true,
      });
    }
    if (cfg.openrouterKey.trim() && cfg.openrouterModel.trim()) {
      entries.push({
        id: cfg.openrouterModel.trim(),
        label: `${cfg.openrouterModel.trim()} (OpenRouter BYOK)`,
        routeKey: 'byok',
        supportsReasoning: KNOWN_REASONING_PATTERN.test(cfg.openrouterModel) ? true : undefined,
      });
    }
    for (const customId of fallbackCatalog.byok || []) {
      if (!entries.some((e) => e.id === customId)) {
        entries.push(inferStaticEntry('byok', customId));
      }
    }
    if (!hasKey) {
      entries.forEach((e) => {
        e.unavailableReasonJa = '設定で BYOK APIキー（Gemini / OpenRouter / Groq）を入力してください';
        e.unavailableReasonEn = 'Configure a BYOK API key (Gemini / OpenRouter / Groq) in Settings';
      });
    }
    return finalize({
      routeKey,
      models: entries,
      source: 'fixed',
      fetchedAt: Date.now(),
    });
  }

  return finalize({ routeKey, models: [], source: 'error', fetchedAt: Date.now() });
}

/**
 * Per-model Think Level capability check (never fakes support on unknown models).
 */
export function evaluateModelThinkCapability(
  routeKey: AIModelRouteKey,
  modelId: string | undefined,
  modelEntry: AIModelEntry | undefined,
  cfg: AIProviderConfig
): { supported: boolean; reasonJa: string; reasonEn: string } {
  if (routeKey === 'auto') {
    return {
      supported: true,
      reasonJa: '自動フォールバック時、思考対応モデルへ到達した場合のみ Think Level を送信します',
      reasonEn: 'Sends Think Level only when Auto fallback hits a reasoning-capable model',
    };
  }
  if (routeKey === 'gemini-nano') {
    return {
      supported: false,
      reasonJa: 'Gemini Nano（端末内蔵）は Think Level に非対応です',
      reasonEn: 'Gemini Nano does not support Think Level',
    };
  }
  if (routeKey === 'webllm') {
    return {
      supported: false,
      reasonJa: 'WebLLM（WebGPU）は Think Level に非対応です',
      reasonEn: 'WebLLM does not support Think Level',
    };
  }
  if (routeKey === 'puter' || routeKey === 'g4f') {
    return {
      supported: false,
      reasonJa: `${routeKey === 'puter' ? 'Puter.js' : 'g4f'} 経路は Think Level 制御に非対応です`,
      reasonEn: `${routeKey === 'puter' ? 'Puter.js' : 'g4f'} does not support Think Level control`,
    };
  }
  if (routeKey === 'byok' && !hasAnyBYOKKey(cfg)) {
    return {
      supported: false,
      reasonJa: 'BYOK APIキーが未設定のため Think Level を利用できません',
      reasonEn: 'Set a BYOK API key to use Think Level',
    };
  }
  if (routeKey === 'backend') {
    return {
      supported: true,
      reasonJa: 'OS バックエンド Gemini へ Think Level を渡します',
      reasonEn: 'Forwards Think Level to OS Backend Gemini',
    };
  }

  // Model-level check: trust explicit metadata first
  if (modelEntry?.supportsReasoning === true) {
    return {
      supported: true,
      reasonJa: `${modelEntry.label} は思考（Reasoning）パラメータに対応しています`,
      reasonEn: `${modelEntry.label} supports reasoning / thinking control`,
    };
  }
  if (modelEntry?.supportsReasoning === false) {
    return {
      supported: false,
      reasonJa: `${modelEntry.label} は思考レベル（Think Level）に非対応です`,
      reasonEn: `${modelEntry.label} does not support Think Level`,
    };
  }
  if (modelId && KNOWN_REASONING_PATTERN.test(modelId)) {
    return {
      supported: true,
      reasonJa: `${modelId} へ思考レベル（reasoning_effort / thinkingBudget）を送信します`,
      reasonEn: `Sends reasoning parameters to ${modelId}`,
    };
  }

  // No evidence that this model supports reasoning -> treat honestly as unsupported
  return {
    supported: false,
    reasonJa: `選択中のモデル（${modelId || routeKey}）は思考レベル対応情報が確認できないため無効です`,
    reasonEn: `Selected model (${modelId || routeKey}) has no confirmed Think Level support`,
  };
}

/**
 * Per-model Vision capability check so image attachments never pretend to work on text-only models.
 */
export function evaluateModelVisionCapability(
  routeKey: AIModelRouteKey,
  modelId: string | undefined,
  modelEntry: AIModelEntry | undefined,
  cfg: AIProviderConfig
): { supported: boolean; reasonJa: string; reasonEn: string } {
  if (routeKey === 'byok') {
    if (!hasAnyBYOKKey(cfg)) {
      return {
        supported: false,
        reasonJa: 'BYOK APIキーが未設定のため画像を送信できません',
        reasonEn: 'Set a BYOK API key to send images',
      };
    }
    if (modelEntry?.supportsVision === true || (modelId && KNOWN_VISION_PATTERN.test(modelId))) {
      return { supported: true, reasonJa: '画像送信（Vision）対応モデルです', reasonEn: 'Vision-capable model' };
    }
    if (cfg.geminiKey.trim() && (!modelId || modelId.startsWith('gemini-'))) {
      return { supported: true, reasonJa: 'Gemini BYOK は画像送信（Vision）に対応しています', reasonEn: 'Gemini BYOK supports Vision' };
    }
  }

  if (routeKey === 'auto') {
    if (cfg.geminiKey.trim()) {
      return {
        supported: true,
        reasonJa: 'BYOK Gemini 経由で画像を送信できます（テキスト専用経路へフォールバック時は画像を送れません）',
        reasonEn: 'Images can be sent via BYOK Gemini (text-only fallback routes cannot read images)',
      };
    }
    return {
      supported: false,
      reasonJa: '現在の自動経路（無料テキスト優先）では画像送信が保証されません。Vision対応モデル（OpenRouter :free の Vision モデルや BYOK Gemini 等）を選択してください。',
      reasonEn: 'Current Auto route prioritizes text-only free tiers. Choose a Vision-capable model (e.g. OpenRouter Vision or BYOK Gemini) to send images.',
    };
  }

  if (modelEntry?.supportsVision === true) {
    return {
      supported: true,
      reasonJa: `${modelEntry.label} は画像入力（Vision）に対応しています`,
      reasonEn: `${modelEntry.label} supports Vision image inputs`,
    };
  }

  if (modelId && KNOWN_VISION_PATTERN.test(modelId) && (routeKey === 'openrouter-free' || routeKey === 'pollinations' || routeKey === 'llm7')) {
    return {
      supported: true,
      reasonJa: `${modelId} へ画像を送信します`,
      reasonEn: `Sends attached images to ${modelId}`,
    };
  }

  return {
    supported: false,
    reasonJa: `現在のモデル（${modelEntry?.label || modelId || routeKey}）では画像を送信できません`,
    reasonEn: `The current model (${modelEntry?.label || modelId || routeKey}) does not support image input`,
  };
}

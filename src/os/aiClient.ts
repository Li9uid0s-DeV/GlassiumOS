import { backendFetch } from './backendConfig';

export interface AIAction {
  type: string;
  target?: string;
  value?: string;
  label?: string;
}

export interface AIChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export type AIThinkLevel = 'off' | 'low' | 'medium' | 'high';

export type AITierId =
  | 'byok'
  | 'backend-gemini'
  | 'g4f'
  | 'llm7'
  | 'pollinations'
  | 'kilo-ovh'
  | 'openrouter-backend'
  | 'puter'
  | 'gemini-nano'
  | 'webllm';

export type AIModelSelectionId =
  | 'auto'
  | 'glassium-fast'
  | 'glassium-pro'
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

export interface AIChatAttachment {
  id: string;
  kind: 'image' | 'text';
  name: string;
  mimeType: string;
  size: number;
  dataUrl?: string;
  textContent?: string;
}

export interface AIStatusEvent {
  tierId: AITierId | 'local';
  label: string;
  detail: string;
  progress?: number;
  requiresPuterLogin?: boolean;
}

export interface AIChatRequestParams {
  message: string;
  history?: Array<{ role: string; content?: string; text?: string }>;
  systemContext?: Record<string, unknown>;
  apiKey?: string;
  selection?: AIModelSelectionId;
  /** Concrete model ID chosen by the user for the selected route */
  modelId?: string;
  /** Optional real image/file attachments */
  attachments?: AIChatAttachment[];
  thinkLevel?: AIThinkLevel;
  onChunk?: (delta: string, accumulated: string) => void;
  onThinkingChunk?: (delta: string, accumulated: string) => void;
  onStatus?: (event: AIStatusEvent) => void;
  signal?: AbortSignal;
}

export interface AIChatResponse {
  reply: string;
  thinking?: string;
  thinkingMs?: number;
  action?: AIAction;
  osAction?: AIAction;
  model?: string;
  routeId?: AITierId | 'local';
  routeLabel?: string;
  isLocalFallback?: boolean;
  attemptedRoutes?: Array<{ route: string; reason: string }>;
  requiresPuterLogin?: boolean;
  fallbackNotice?: string;
}

export interface AITierMeta {
  id: AITierId;
  nameJa: string;
  nameEn: string;
  shortLabel: string;
  supportsThinking: boolean;
  supportsStreaming: boolean;
  directFromBrowser: boolean;
  noteJa: string;
  noteEn: string;
  privacyNoteJa?: string;
  privacyNoteEn?: string;
}

export const AI_TIER_METADATA: Record<AITierId, AITierMeta> = {
  byok: {
    id: 'byok',
    nameJa: 'マイAPIキー (BYOK)',
    nameEn: 'Personal API Key (BYOK)',
    shortLabel: 'BYOK',
    supportsThinking: true,
    supportsStreaming: true,
    directFromBrowser: true,
    noteJa: 'Gemini / Groq / OpenRouter の個人キーでブラウザから直接呼び出します（枠は個人専用）',
    noteEn: 'Calls Gemini, Groq, or OpenRouter directly from the browser using your own key and quota',
    privacyNoteJa: '※ BYOKキー（旧保存キー含む）は現在ブラウザの localStorage に平文保存されます。共有端末では利用しないでください。',
    privacyNoteEn: 'Note: BYOK keys (including migrated legacy keys) are stored in plaintext in browser localStorage. Do not use on shared devices.',
  },
  'backend-gemini': {
    id: 'backend-gemini',
    nameJa: 'OS バックエンド (Gemini)',
    nameEn: 'OS Backend (Gemini)',
    shortLabel: 'バックエンド',
    supportsThinking: true,
    supportsStreaming: false,
    directFromBrowser: false,
    noteJa: 'backendConfig 経由で /api/ai/chat を呼び出します（未設定時は自動で次段へスキップ）',
    noteEn: 'Calls /api/ai/chat via backendConfig (automatically skipped if GEMINI_API_KEY is unconfigured)',
  },
  g4f: {
    id: 'g4f',
    nameJa: 'g4f 経路 (バックエンド)',
    nameEn: 'g4f Route (Backend)',
    shortLabel: 'g4f',
    supportsThinking: false,
    supportsStreaming: false,
    directFromBrowser: false,
    noteJa: 'バックエンドに g4f API が稼働している場合のみ利用（未設定・到達不可なら即スキップ）',
    noteEn: 'Backend-only g4f relay when configured (skipped immediately if unavailable)',
    privacyNoteJa: '注意: g4f はブラウザから直接使えず、プロバイダは頻繁に停止します。規約グレーのため機密情報は絶対に送信しないでください。',
    privacyNoteEn: 'Warning: g4f requires backend relay, breaks frequently, sits in a ToS gray area, and must never be used for confidential data.',
  },
  llm7: {
    id: 'llm7',
    nameJa: 'LLM7 (無料匿名)',
    nameEn: 'LLM7 (Free Anonymous)',
    shortLabel: 'LLM7',
    supportsThinking: false,
    supportsStreaming: true,
    directFromBrowser: true,
    noteJa: 'OpenAI互換APIをフロントから直接呼び出し（IP単位 約30RPM・約50万トークン/日、429で即次段へ）',
    noteEn: 'Direct browser OpenAI-compatible endpoint (~30 RPM, ~500k tokens/day per IP; falls through on 429)',
    privacyNoteJa: '第三者サーバー（api.llm7.io）を経由します。機密情報の入力は避けてください。',
    privacyNoteEn: 'Routes through third-party servers (api.llm7.io). Avoid sensitive data.',
  },
  pollinations: {
    id: 'pollinations',
    nameJa: 'Pollinations Classic (レガシー無料)',
    nameEn: 'Pollinations Classic (Legacy Free)',
    shortLabel: 'Pollinations',
    supportsThinking: false,
    supportsStreaming: false,
    directFromBrowser: true,
    noteJa: 'POST形式でフロントから直接呼び出し（1回/45秒・100件/日/IP・単一モデル・将来廃止予定のレガシー）',
    noteEn: 'Direct browser POST endpoint (1 req/45s, 100/day/IP, single model; legacy endpoint slated for deprecation)',
    privacyNoteJa: '第三者サーバー（text.pollinations.ai）を経由します。',
    privacyNoteEn: 'Routes through third-party servers (text.pollinations.ai).',
  },
  'kilo-ovh': {
    id: 'kilo-ovh',
    nameJa: 'Kilo Gateway / OVH AI (匿名枠)',
    nameEn: 'Kilo Gateway / OVH AI (Anonymous)',
    shortLabel: 'Kilo/OVH',
    supportsThinking: false,
    supportsStreaming: true,
    directFromBrowser: true,
    noteJa: 'IP単位の匿名無料枠（Kilo 約200回/時、OVH 約2回/分）。CORS不可時はバックエンド経由（全ユーザー共有枠）へフォールバック',
    noteEn: 'Anonymous per-IP free tiers (Kilo ~200/hr, OVH ~2/min); falls back to shared-quota backend relay only if CORS blocks direct call',
    privacyNoteJa: '注意: Kilo の無料ルートは送信プロンプトがログされる可能性があります。機密情報は送らないでください。',
    privacyNoteEn: 'Warning: Kilo free routes may log prompts. Do not send confidential information.',
  },
  'openrouter-backend': {
    id: 'openrouter-backend',
    nameJa: 'OpenRouter 無料モデル (バックエンド共有)',
    nameEn: 'OpenRouter Free Models (Backend Shared)',
    shortLabel: 'OpenRouter',
    supportsThinking: true,
    supportsStreaming: false,
    directFromBrowser: false,
    noteJa: 'バックエンド環境変数 OPENROUTER_API_KEY 経由で :free モデルを呼び出します（全ユーザーで枠共有: 約20回/分・1,000回/日）',
    noteEn: 'Uses backend OPENROUTER_API_KEY for :free models (shared across all users: ~20 RPM, 1,000/day; skipped if unconfigured)',
    privacyNoteJa: '注意: OpenRouter の :free モデルはプロバイダ側で入力内容が学習・ログに利用される場合があります。また全ユーザーで無料枠を共有します。',
    privacyNoteEn: 'Warning: OpenRouter :free models may use prompts for provider training/logging, and free quota is shared across all users.',
  },
  puter: {
    id: 'puter',
    nameJa: 'Puter.js (ログイン無料AI)',
    nameEn: 'Puter.js (Free Account AI)',
    shortLabel: 'Puter.js',
    supportsThinking: false,
    supportsStreaming: true,
    directFromBrowser: true,
    noteJa: '開発者キー不要ですが利用者の Puter ログインが必要です（この経路を選択時または他段全滅時のみ案内）',
    noteEn: 'No developer key needed; prompts user Puter sign-in only when selected or all earlier tiers fail',
  },
  'gemini-nano': {
    id: 'gemini-nano',
    nameJa: 'Chrome Prompt API (Gemini Nano)',
    nameEn: 'Chrome Prompt API (Gemini Nano)',
    shortLabel: 'Gemini Nano',
    supportsThinking: false,
    supportsStreaming: true,
    directFromBrowser: true,
    noteJa: 'デスクトップ Chrome 148+ 端末内AI（22GB空き・VRAM>4GB または RAM16GB+4コア）。スマホ等は自動スキップ',
    noteEn: 'On-device Desktop Chrome 148+ Prompt API (automatically skipped on mobile / unsupported browsers)',
  },
  webllm: {
    id: 'webllm',
    nameJa: 'WebLLM (ブラウザ内 WebGPU)',
    nameEn: 'WebLLM (In-Browser WebGPU)',
    shortLabel: 'WebLLM',
    supportsThinking: false,
    supportsStreaming: true,
    directFromBrowser: true,
    noteJa: 'WebGPU による最終ローカルフォールバック（初回はモデル数GBをダウンロードしキャッシュ）',
    noteEn: 'Final in-browser WebGPU fallback (downloads multi-GB model on first run and caches locally)',
  },
};

export const DEFAULT_TIER_ORDER: AITierId[] = [
  'byok',
  'backend-gemini',
  'g4f',
  'llm7',
  'pollinations',
  'kilo-ovh',
  'openrouter-backend',
  'puter',
  'gemini-nano',
  'webllm',
];

export const OPENROUTER_FREE_MODEL_PRESETS = [
  'openrouter/free',
  'google/gemma-4-31b-it:free',
  'google/gemma-4-26b-a4b-it:free',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  'z-ai/glm-5.3:free',
  'prime-intellect/intellect-4:free',
];

/**
 * Strict :free check for shared backend OpenRouter key protection.
 * Only allows `openrouter/free` router or model IDs ending with `:free`.
 */
export function isStrictOpenRouterFreeModel(modelId?: string | null): boolean {
  const id = (modelId || '').trim().toLowerCase();
  if (!id) return true; // empty falls back to openrouter/free
  return id === 'openrouter/free' || id.endsWith(':free');
}

/* ============================================================================
   Safe Math & Local OS Fallback Utilities
   ============================================================================ */
function parseSafeMathExpression(expr: string): number | null {
  const s = expr.replace(/\s+/g, '');
  if (!s || !/^[0-9+\-*/().%^]+$/.test(s)) return null;
  let pos = 0;

  function parseAddSub(): number {
    let left = parseMulDiv();
    while (pos < s.length && (s[pos] === '+' || s[pos] === '-')) {
      const op = s[pos++];
      const right = parseMulDiv();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseMulDiv(): number {
    let left = parsePower();
    while (pos < s.length && (s[pos] === '*' || s[pos] === '/' || s[pos] === '%')) {
      if (s[pos] === '*' && s[pos + 1] === '*') break;
      const op = s[pos++];
      const right = parsePower();
      if (op === '*') left *= right;
      else if (op === '/') left = right === 0 ? NaN : left / right;
      else left = right === 0 ? NaN : left % right;
    }
    return left;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (pos < s.length && ((s[pos] === '*' && s[pos + 1] === '*') || s[pos] === '^')) {
      if (s[pos] === '*') pos += 2;
      else pos += 1;
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (s[pos] === '+') {
      pos++;
      return parseUnary();
    }
    if (s[pos] === '-') {
      pos++;
      return -parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    if (s[pos] === '(') {
      pos++;
      const val = parseAddSub();
      if (s[pos] !== ')') return NaN;
      pos++;
      return val;
    }
    const start = pos;
    let dotCount = 0;
    while (pos < s.length && ((s[pos] >= '0' && s[pos] <= '9') || s[pos] === '.')) {
      if (s[pos] === '.') dotCount++;
      pos++;
    }
    if (start === pos || dotCount > 1) return NaN;
    return parseFloat(s.slice(start, pos));
  }

  try {
    const result = parseAddSub();
    if (pos !== s.length || typeof result !== 'number' || !Number.isFinite(result)) return null;
    return result;
  } catch {
    return null;
  }
}

function evaluateSafeMath(input: string): string | null {
  const normalized = input
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/＋/g, '+')
    .replace(/－/g, '-')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/\^/g, '**')
    .replace(/(計算|は|いくら|教えて|して|=|\?|？|what is|calculate|solve)/gi, '')
    .trim();

  if (!/^[0-9+\-*/().%\s]+$/.test(normalized) || !/[+\-*/%]/.test(normalized) || !/\d/.test(normalized)) {
    return null;
  }

  const result = parseSafeMathExpression(normalized);
  if (result !== null) {
    const formatted = Number.isInteger(result) ? String(result) : Number(result.toFixed(6)).toString();
    return `計算結果:\n\n\`${normalized} = ${formatted}\``;
  }
  return null;
}

async function queryBrowserWikipedia(rawQuery: string): Promise<string | null> {
  const cleaned = rawQuery
    .replace(/(とは|って何|について教えて|について|を教えて|の意味|って誰|ってどこ|what is|who is|tell me about)/gi, '')
    .replace(/[?？!！。、]/g, '')
    .trim();
  if (!cleaned || cleaned.length < 2 || cleaned.length > 50) return null;

  const isJapanese = /[\u3040-\u30ff\u4e00-\u9faf]/.test(cleaned);
  const lang = isJapanese ? 'ja' : 'en';

  try {
    const searchUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(cleaned)}&utf8=&format=json&srlimit=1&origin=*`;
    const searchRes = await fetch(searchUrl, { signal: AbortSignal.timeout(3000) });
    if (!searchRes.ok) return null;
    const searchData = (await searchRes.json()) as {
      query?: { search?: Array<{ title: string }> };
    };
    const topHit = searchData.query?.search?.[0];
    if (!topHit?.title) return null;

    const summaryUrl = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topHit.title)}`;
    const sumRes = await fetch(summaryUrl, { signal: AbortSignal.timeout(3000) });
    if (!sumRes.ok) return null;
    const sumData = (await sumRes.json()) as {
      title?: string;
      extract?: string;
      content_urls?: { desktop?: { page?: string } };
    };
    if (!sumData.extract) return null;

    const sourceLink = sumData.content_urls?.desktop?.page || `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(topHit.title)}`;
    return `**${sumData.title || topHit.title}**\n\n${sumData.extract}\n\n参考リンク: ${sourceLink}`;
  } catch {
    return null;
  }
}

function makeAction(type: string, target: string, label: string): AIAction {
  return { type, target, value: target, label };
}

function withNormalizedAction(res: AIChatResponse): AIChatResponse {
  if (res.action) {
    const targetVal = String(res.action.target ?? res.action.value ?? '');
    const normalized: AIAction = {
      type: res.action.type,
      target: targetVal,
      value: targetVal,
      label: res.action.label || targetVal,
    };
    return {
      ...res,
      action: normalized,
      osAction: normalized,
    };
  }
  return res;
}

function detectDirectOSCommand(userPrompt: string): AIChatResponse | null {
  const msg = userPrompt.trim();
  const lower = msg.toLowerCase();

  if (lower.includes('ダークモード') || lower.includes('dark mode')) {
    return withNormalizedAction({
      reply: 'システムテーマを **ダークモード** に設定しました。',
      action: makeAction('set_theme', 'dark', 'ダークモードを適用'),
      routeId: 'local',
      routeLabel: 'ローカル',
      isLocalFallback: true,
    });
  }
  if (lower.includes('ライトモード') || lower.includes('light mode')) {
    return withNormalizedAction({
      reply: 'システムテーマを **ライトモード** に設定しました。',
      action: makeAction('set_theme', 'light', 'ライトモードを適用'),
      routeId: 'local',
      routeLabel: 'ローカル',
      isLocalFallback: true,
    });
  }
  if (lower.includes('ロック') || lower.includes('lock screen')) {
    return withNormalizedAction({
      reply: 'システムを **ロック画面** に切り替えました。',
      action: makeAction('lock_screen', 'lock', '画面をロック'),
      routeId: 'local',
      routeLabel: 'ローカル',
      isLocalFallback: true,
    });
  }
  const volMatch = lower.match(/(?:音量|ボリューム|volume).*?(\d{1,3})/);
  if (volMatch) {
    const v = Math.max(0, Math.min(100, Number(volMatch[1])));
    return withNormalizedAction({
      reply: `システム音量を **${v}%** に変更しました。`,
      action: makeAction('set_volume', String(v), `音量を ${v}% に設定`),
      routeId: 'local',
      routeLabel: 'ローカル',
      isLocalFallback: true,
    });
  }
  return null;
}

async function generateSmartLocalFallback(
  userPrompt: string,
  attemptedRoutes: Array<{ route: string; reason: string }> = []
): Promise<AIChatResponse | null> {
  const msg = userPrompt.trim();
  const lower = msg.toLowerCase();

  const directCmd = detectDirectOSCommand(msg);
  if (directCmd) {
    return { ...directCmd, attemptedRoutes };
  }

  // Editor writing prompts
  if (msg.includes('文法や誤字脱字') || msg.includes('自然な文章に修正した本文のみ')) {
    const parts = msg.split(/\n\n+/);
    const rawBody = parts.slice(1).join('\n\n').trim() || msg;
    const fixed = rawBody
      .replace(/  +/g, ' ')
      .replace(/。。+/g, '。')
      .replace(/、、+/g, '、')
      .replace(/\bi\b/g, 'I')
      .trim();
    return { reply: fixed || rawBody, routeId: 'local', routeLabel: 'ローカル', isLocalFallback: true, attemptedRoutes };
  }

  if (msg.includes('箇条書きで簡潔に要約') || msg.includes('3〜5個の箇条書きで簡潔に要約')) {
    const parts = msg.split(/\n\n+/);
    const rawBody = parts.slice(1).join('\n\n').trim() || msg;
    const lines = rawBody
      .split(/[。\n.!?]+/)
      .map((s) => s.replace(/^[#\-*>\s]+/, '').trim())
      .filter((s) => s.length > 4)
      .slice(0, 4);
    return {
      reply: lines.length > 0 ? lines.map((l) => `• ${l}`).join('\n') : '• 主要なポイントを整理しました',
      routeId: 'local',
      routeLabel: 'ローカル',
      isLocalFallback: true,
      attemptedRoutes,
    };
  }

  if (msg.includes('JSON array') || msg.includes('Break down the project task')) {
    const match = msg.match(/"([^"]+)"/);
    const taskTitle = match ? match[1] : 'Project Deliverable';
    return {
      reply: JSON.stringify([
        `Define scope & requirements for ${taskTitle}`,
        `Create initial implementation draft for ${taskTitle}`,
        `Review, test, and verify ${taskTitle}`,
      ]),
      routeId: 'local',
      routeLabel: 'ローカル',
      isLocalFallback: true,
      attemptedRoutes,
    };
  }

  // Shell & app commands
  const appKeywords: Array<{ keys: string[]; id: string; name: string }> = [
    { keys: ['映画', 'アニメ', '動画', 'エンタメ', 'entertainment', 'youtube'], id: 'entertainment', name: 'エンターテインメント' },
    { keys: ['設定', 'settings'], id: 'settings', name: '設定' },
    { keys: ['ブラウザ', 'browser'], id: 'browser', name: 'ブラウザ' },
    { keys: ['ターミナル', 'terminal'], id: 'terminal', name: 'ターミナル' },
    { keys: ['メモ', 'エディタ', 'notepad'], id: 'notepad', name: 'エディタ' },
    { keys: ['電卓', 'calculator'], id: 'calculator', name: '電卓' },
    { keys: ['ファイル', 'explorer'], id: 'explorer', name: 'ファイル' },
    { keys: ['音楽', 'ミュージック', 'music', 'synth'], id: 'synth', name: 'ミュージック' },
    { keys: ['天気', 'weather'], id: 'weather', name: '天気' },
    { keys: ['時計', 'clock'], id: 'clock', name: '時計' },
    { keys: ['カレンダー', 'calendar'], id: 'calendar', name: 'カレンダー' },
    { keys: ['ゲーム', 'game'], id: 'game', name: 'ゲーム' },
    { keys: ['studio', 'スタジオ'], id: 'studio', name: 'Glassium スタジオ' },
  ];

  for (const app of appKeywords) {
    if (
      app.keys.some((k) => lower.includes(k)) &&
      (lower.includes('開') || lower.includes('起動') || lower.includes('open') || lower.includes('launch'))
    ) {
      return withNormalizedAction({
        reply: `**${app.name}** を起動しました。`,
        action: makeAction('open_app', app.id, `${app.name} を開く`),
        routeId: 'local',
        routeLabel: 'ローカル',
        isLocalFallback: true,
        attemptedRoutes,
      });
    }
  }

  const mathAns = evaluateSafeMath(msg);
  if (mathAns) {
    return { reply: mathAns, routeId: 'local', routeLabel: 'ローカル', isLocalFallback: true, attemptedRoutes };
  }

  if (lower.includes('何時') || lower.includes('何日') || lower.includes('今日の日付') || lower.includes('what time')) {
    const formatted = new Date().toLocaleString('ja-JP', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      weekday: 'long',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return { reply: `現在の日時は **${formatted}** です。`, routeId: 'local', routeLabel: 'ローカル', isLocalFallback: true, attemptedRoutes };
  }

  const wiki = await queryBrowserWikipedia(msg);
  if (wiki) {
    return { reply: wiki, routeId: 'local', routeLabel: 'ローカル', isLocalFallback: true, attemptedRoutes };
  }

  // No local utility matched and all AI routes failed -> signal honest failure to caller
  return null;
}

/* ============================================================================
   Provider Configuration, Legacy Key Migration & Usage Tracker
   ============================================================================ */
export type AIProviderMode = 'auto' | 'openrouter' | 'groq' | 'gemini' | 'puter' | 'backend';

export interface AIProviderConfig {
  provider: AIProviderMode;
  openrouterKey: string;
  openrouterModel: string;
  openrouterBackendModel: string;
  groqKey: string;
  groqModel: string;
  geminiKey: string;
  geminiModel: string;
  llm7Model: string;
  pollinationsModel: string;
  kiloModel: string;
  ovhModel: string;
  webllmModel: string;
  enablePuterFallback: boolean;
  tierOrder: AITierId[];
  enabledTiers: Record<AITierId, boolean>;
  privacyNoticeDismissed: boolean;
}

const AI_PROVIDER_STORAGE_KEY_V1 = 'glassium_os6_ai_provider_cfg_v1';
const AI_PROVIDER_STORAGE_KEY = 'glassium_os6_ai_provider_cfg_v2';
const AI_USAGE_STORAGE_KEY = 'glassium_ai_usage_v1';

export const DEFAULT_ENABLED_TIERS: Record<AITierId, boolean> = {
  byok: true,
  'backend-gemini': true,
  g4f: true,
  llm7: true,
  pollinations: true,
  'kilo-ovh': true,
  'openrouter-backend': true,
  puter: true,
  'gemini-nano': true,
  webllm: true,
};

export const DEFAULT_AI_PROVIDER_CONFIG: AIProviderConfig = {
  provider: 'auto',
  openrouterKey: '',
  openrouterModel: 'openrouter/free',
  openrouterBackendModel: 'openrouter/free',
  groqKey: '',
  groqModel: 'llama-3.3-70b-versatile',
  geminiKey: '',
  geminiModel: 'gemini-2.5-flash',
  llm7Model: 'default',
  pollinationsModel: 'openai',
  kiloModel: 'kilo/auto-free',
  ovhModel: 'Qwen2.5-Coder-32B-Instruct',
  webllmModel: 'Llama-3.2-1B-Instruct-q4f16_1-MLC',
  enablePuterFallback: true,
  tierOrder: [...DEFAULT_TIER_ORDER],
  enabledTiers: { ...DEFAULT_ENABLED_TIERS },
  privacyNoticeDismissed: false,
};

function sanitizeTierOrder(rawOrder: unknown): AITierId[] {
  const validSet = new Set<AITierId>(DEFAULT_TIER_ORDER);
  const result: AITierId[] = [];
  if (Array.isArray(rawOrder)) {
    for (const item of rawOrder) {
      if (typeof item === 'string' && validSet.has(item as AITierId) && !result.includes(item as AITierId)) {
        result.push(item as AITierId);
      }
    }
  }
  for (const fallback of DEFAULT_TIER_ORDER) {
    if (!result.includes(fallback)) result.push(fallback);
  }
  return result;
}

const LEGACY_AI_STORAGE_KEYS = ['gemini_api_key', 'glassium_ai_key'] as const;

export function purgeLegacyAiKeysFromStorage(): void {
  try {
    for (const key of LEGACY_AI_STORAGE_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
}

export function loadAIProviderConfig(): AIProviderConfig {
  try {
    const rawV2 = localStorage.getItem(AI_PROVIDER_STORAGE_KEY);
    const rawV1 = !rawV2 ? localStorage.getItem(AI_PROVIDER_STORAGE_KEY_V1) : null;
    const parsed = rawV2
      ? (JSON.parse(rawV2) as Partial<AIProviderConfig>)
      : rawV1
      ? (JSON.parse(rawV1) as Partial<AIProviderConfig>)
      : {};

    // Legacy key migration: migrate gemini_api_key / glassium_ai_key into unified BYOK config, then purge legacy keys
    let migratedGeminiKey = typeof parsed.geminiKey === 'string' ? parsed.geminiKey : '';
    let migratedOpenRouterKey = typeof parsed.openrouterKey === 'string' ? parsed.openrouterKey : '';
    let didMigrate = false;

    const legacyGemini = localStorage.getItem('gemini_api_key')?.trim() || '';
    const legacyGlassium = localStorage.getItem('glassium_ai_key')?.trim() || '';
    const hasAnyLegacyKey = Boolean(legacyGemini || legacyGlassium);
    const legacyCandidate = legacyGemini || legacyGlassium;
    if (legacyCandidate && !rawV2) {
      // Only migrate into unified config if unified v2 config has not yet been written (prevents resurrecting cleared BYOK)
      if (legacyCandidate.startsWith('sk-or-') && !migratedOpenRouterKey) {
        migratedOpenRouterKey = legacyCandidate;
        didMigrate = true;
      } else if (!migratedGeminiKey) {
        migratedGeminiKey = legacyCandidate;
        didMigrate = true;
      }
    } else if (legacyCandidate && rawV2 && !migratedGeminiKey && !migratedOpenRouterKey) {
      // If v2 existed before legacy keys were cleaned up, check whether user explicitly saved v2 vs first migration
      // Do NOT resurrect after explicit BYOK clear; simply purge the stale legacy keys below.
    }

    const enabledTiers: Record<AITierId, boolean> = {
      ...DEFAULT_ENABLED_TIERS,
      ...(parsed.enabledTiers || {}),
    };
    if (parsed.enablePuterFallback === false && parsed.enabledTiers?.puter === undefined) {
      enabledTiers.puter = false;
    }

    const merged: AIProviderConfig = {
      ...DEFAULT_AI_PROVIDER_CONFIG,
      ...parsed,
      geminiKey: migratedGeminiKey,
      openrouterKey: migratedOpenRouterKey,
      tierOrder: sanitizeTierOrder(parsed.tierOrder),
      enabledTiers,
    };

    if (didMigrate || rawV1) {
      try {
        localStorage.setItem(AI_PROVIDER_STORAGE_KEY, JSON.stringify(merged));
      } catch {
        // ignore storage quota errors
      }
    }
    if (hasAnyLegacyKey) {
      purgeLegacyAiKeysFromStorage();
    }
    return merged;
  } catch {
    return {
      ...DEFAULT_AI_PROVIDER_CONFIG,
      tierOrder: [...DEFAULT_TIER_ORDER],
      enabledTiers: { ...DEFAULT_ENABLED_TIERS },
    };
  }
}

export function saveAIProviderConfig(cfg: AIProviderConfig): void {
  try {
    const normalized: AIProviderConfig = {
      ...DEFAULT_AI_PROVIDER_CONFIG,
      ...cfg,
      tierOrder: sanitizeTierOrder(cfg.tierOrder),
      enabledTiers: {
        ...DEFAULT_ENABLED_TIERS,
        ...(cfg.enabledTiers || {}),
      },
      enablePuterFallback: cfg.enabledTiers?.puter ?? cfg.enablePuterFallback,
    };
    localStorage.setItem(AI_PROVIDER_STORAGE_KEY, JSON.stringify(normalized));
    purgeLegacyAiKeysFromStorage();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('glassium-ai-config-changed', { detail: normalized }));
    }
  } catch {
    // ignore storage errors
  }
}

export interface AIUsageStats {
  dateKey: string;
  requestsToday: number;
  charsToday: number;
  imagesToday: number;
  lastRouteLabel: string;
  lastModel: string;
  lastUpdatedAt: number;
  byRoute: Record<string, number>;
}

function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getAIUsageStats(): AIUsageStats {
  const today = getTodayDateKey();
  const empty: AIUsageStats = {
    dateKey: today,
    requestsToday: 0,
    charsToday: 0,
    imagesToday: 0,
    lastRouteLabel: '',
    lastModel: '',
    lastUpdatedAt: 0,
    byRoute: {},
  };
  try {
    const raw = localStorage.getItem(AI_USAGE_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<AIUsageStats>;
    if (parsed.dateKey !== today) return empty;
    return {
      ...empty,
      ...parsed,
      byRoute: parsed.byRoute && typeof parsed.byRoute === 'object' ? parsed.byRoute : {},
    };
  } catch {
    return empty;
  }
}

export function recordAIUsage(params: {
  routeLabel: string;
  model: string;
  charsDelta: number;
  imagesDelta?: number;
}): AIUsageStats {
  const current = getAIUsageStats();
  const next: AIUsageStats = {
    ...current,
    requestsToday: current.requestsToday + 1,
    charsToday: current.charsToday + Math.max(0, params.charsDelta),
    imagesToday: current.imagesToday + Math.max(0, params.imagesDelta || 0),
    lastRouteLabel: params.routeLabel,
    lastModel: params.model,
    lastUpdatedAt: Date.now(),
    byRoute: {
      ...current.byRoute,
      [params.routeLabel]: (current.byRoute[params.routeLabel] || 0) + 1,
    },
  };
  try {
    localStorage.setItem(AI_USAGE_STORAGE_KEY, JSON.stringify(next));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('glassium-ai-usage-changed', { detail: next }));
    }
  } catch {
    // ignore
  }
  return next;
}

export function getUsageResetTimeLabel(isJa: boolean): string {
  const nextMidnight = new Date();
  nextMidnight.setHours(24, 0, 0, 0);
  const diffMin = Math.max(1, Math.round((nextMidnight.getTime() - Date.now()) / 60000));
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  return isJa ? `00:00（あと約${h}時間${m}分）` : `00:00 (in ~${h}h ${m}m)`;
}

/* ============================================================================
   Capability Checks (Think Level, Session Health, Mobile / Chrome Nano / WebGPU)
   ============================================================================ */
export function hasAnyBYOKKey(cfg: AIProviderConfig): boolean {
  return Boolean(cfg.openrouterKey.trim() || cfg.geminiKey.trim() || cfg.groqKey.trim());
}

export function doesSelectionSupportThinking(
  selection: AIModelSelectionId,
  cfg: AIProviderConfig
): { supported: boolean; reasonJa: string; reasonEn: string } {
  if (selection === 'glassium-fast') {
    return {
      supported: false,
      reasonJa: 'Glassium Fast（LLM7 / Pollinations）は Think Level に非対応です',
      reasonEn: 'Glassium Fast (LLM7 / Pollinations) does not support Think Level',
    };
  }
  if (selection === 'puter') {
    return {
      supported: false,
      reasonJa: 'Puter.js 経路は Think Level（思考制御）に非対応です',
      reasonEn: 'Puter.js does not support Think Level control',
    };
  }
  if (selection === 'gemini-nano') {
    return {
      supported: false,
      reasonJa: 'Chrome Gemini Nano（端末内AI）は Think Level に非対応です',
      reasonEn: 'Chrome Gemini Nano does not support Think Level',
    };
  }
  if (selection === 'webllm') {
    return {
      supported: false,
      reasonJa: 'WebLLM（ブラウザ内WebGPU）は Think Level に非対応です',
      reasonEn: 'WebLLM does not support Think Level',
    };
  }
  if (selection === 'byok' && !hasAnyBYOKKey(cfg)) {
    return {
      supported: false,
      reasonJa: 'BYOK APIキーが未設定のため Think Level を利用できません',
      reasonEn: 'Set a BYOK API key to use Think Level',
    };
  }
  return {
    supported: true,
    reasonJa: '対応経路（BYOK / OpenRouter / バックエンド）へ思考レベルを送信します',
    reasonEn: 'Sends reasoning effort / thinking budget to supported routes',
  };
}

// Session-scoped health cache (avoids retrying dead endpoints or burning quota on checks)
type HealthState = 'unknown' | 'ok' | 'dead';
const sessionTierHealth = new Map<AITierId, { state: HealthState; reason: string; checkedAt: number }>();

export function resetAISessionHealth(): void {
  sessionTierHealth.clear();
}

export function getAISessionHealthSnapshot(): Record<AITierId, { state: HealthState; reason: string }> {
  const snap = {} as Record<AITierId, { state: HealthState; reason: string }>;
  for (const id of DEFAULT_TIER_ORDER) {
    const entry = sessionTierHealth.get(id);
    snap[id] = entry ? { state: entry.state, reason: entry.reason } : { state: 'unknown', reason: '' };
  }
  return snap;
}

function isTierMarkedDead(id: AITierId): string | null {
  const entry = sessionTierHealth.get(id);
  if (!entry || entry.state !== 'dead') return null;
  // Expire dead marker after 5 minutes for transient server states, keep for unsupported browser APIs
  if (id !== 'gemini-nano' && Date.now() - entry.checkedAt > 5 * 60 * 1000) {
    sessionTierHealth.delete(id);
    return null;
  }
  return entry.reason || 'Session unavailable';
}

function markTierHealth(id: AITierId, state: HealthState, reason = ''): void {
  sessionTierHealth.set(id, { state, reason, checkedAt: Date.now() });
}

/* ============================================================================
   Shared Streaming, Timeout & Think-Tag Extraction Helpers
   ============================================================================ */
const REMOTE_TTFB_TIMEOUT_MS = 8000;

function createTimeoutController(timeoutMs: number, externalSignal?: AbortSignal): {
  controller: AbortController;
  clear: () => void;
} {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(new Error('Request timed out')), timeoutMs);
  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  return {
    controller,
    clear: () => {
      window.clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

function extractThinkTags(rawText: string): { reply: string; thinking: string } {
  const thinkMatches: string[] = [];
  const cleaned = rawText
    .replace(/<think>([\s\S]*?)<\/think>/gi, (_m, inner: string) => {
      if (inner.trim()) thinkMatches.push(inner.trim());
      return '';
    })
    .trim();
  return {
    reply: cleaned || rawText.trim(),
    thinking: thinkMatches.join('\n\n').trim(),
  };
}

function mapThinkLevelToEffort(level: AIThinkLevel | undefined): 'low' | 'medium' | 'high' | undefined {
  if (!level || level === 'off') return undefined;
  return level;
}

function mapThinkLevelToGeminiBudget(level: AIThinkLevel | undefined): number | undefined {
  if (!level || level === 'off') return undefined;
  if (level === 'low') return 1024;
  if (level === 'medium') return 4096;
  return 8192;
}

function buildSystemPrompt(systemContext?: Record<string, unknown>): string {
  const lang = systemContext?.language === 'en' ? 'English' : 'Japanese (or match user language)';
  return `You are the integrated AI assistant of GlassiumOS 6. Respond clearly, accurately, and helpfully in ${lang}. Preserve conversation context across turns. When providing HTML or SVG demos, wrap them in fenced \`\`\`html or \`\`\`svg code blocks.`;
}

const BACKEND_BOILERPLATE_MODEL_NAMES = new Set([
  'glassium-backend-engine',
  'glassium-5-u5-local-engine',
  'glassium-5-hybrid-engine',
  'glassium-5-fallback-engine',
  'glassium-local-fallback',
  'backend-fallback',
  'fallback-engine',
]);

function isBoilerplateBackendModel(model?: string): boolean {
  if (!model || typeof model !== 'string') return false;
  const normalized = model.trim().toLowerCase();
  if (!normalized) return false;
  if (BACKEND_BOILERPLATE_MODEL_NAMES.has(normalized)) return true;
  return /^glassium(?:-\d+(?:-u\d+)?)?-(?:backend|local|hybrid|fallback)-engine$/.test(normalized);
}

/**
 * Tightly anchored matcher for legacy backend boilerplate echo replies
 * (e.g. "GlassiumOS 5 Backend Server より応答: 「...」を受け付けました。").
 * Full-string anchored so genuine AI answers discussing those terms are never falsely rejected.
 */
function looksLikeBackendBoilerplateReply(reply: string): boolean {
  const trimmed = reply.trim();
  if (!trimmed || trimmed.length > 320) return false;
  return (
    /^GlassiumOS(?:\s+\d+(?:\s*(?:u\d+|U\d+|FIX\s*\d+))?)?(?:\s+Backend)?\s+Server\s*より応答\s*[:：]\s*「[\s\S]*?」\s*を受け付けました。?$/.test(
      trimmed
    ) ||
    /^[^\n]{1,64}Backend\s*Server\s*より応答\s*[:：]\s*「[\s\S]{0,200}」\s*を受け付けました。?$/.test(trimmed)
  );
}

function looksLikeBackendUnconfiguredReply(reply: string): boolean {
  const lower = reply.toLowerCase();
  return (
    lower.includes('gemini_api_key') ||
    lower.includes('api key is not configured') ||
    lower.includes('apiキーが未設定') ||
    lower.includes('apiキーが設定されていません') ||
    lower.includes('backend ai is not configured')
  );
}

interface AdapterContext {
  messages: AIChatMessage[];
  systemPrompt: string;
  systemContext?: Record<string, unknown>;
  cfg: AIProviderConfig;
  selection?: AIModelSelectionId;
  thinkLevel: AIThinkLevel;
  explicitApiKey?: string;
  /** Concrete pinned model ID in manual mode */
  explicitModelId?: string;
  /** Per-route persisted models used during auto fallback */
  savedRouteModels?: Record<string, string>;
  /** Real user attachments (images/text files) */
  attachments?: AIChatAttachment[];
  onChunk?: (delta: string, accumulated: string) => void;
  onThinkingChunk?: (delta: string, accumulated: string) => void;
  onStatus?: (event: AIStatusEvent) => void;
  signal?: AbortSignal;
}

function resolveTierModel(
  ctx: AdapterContext,
  routeKey: string,
  fallbackDefault: string
): string {
  const pinned = ctx.explicitModelId?.trim();
  if (pinned) return pinned;
  const saved = ctx.savedRouteModels?.[routeKey]?.trim();
  if (saved) return saved;
  return fallbackDefault;
}

function buildOpenAIMessagesPayload(ctx: AdapterContext): Array<{ role: string; content: unknown }> {
  const recent = ctx.messages.slice(-16);
  const imageAttachments = (ctx.attachments || []).filter(
    (a) => a.kind === 'image' && typeof a.dataUrl === 'string' && a.dataUrl.startsWith('data:image/')
  );
  const mapped: Array<{ role: string; content: unknown }> = [
    { role: 'system', content: ctx.systemPrompt },
  ];
  recent.forEach((m, idx) => {
    const isLastUser = idx === recent.length - 1 && m.role === 'user';
    if (isLastUser && imageAttachments.length > 0) {
      mapped.push({
        role: m.role,
        content: [
          { type: 'text', text: m.content },
          ...imageAttachments.map((img) => ({
            type: 'image_url',
            image_url: { url: img.dataUrl! },
          })),
        ],
      });
    } else {
      mapped.push({ role: m.role, content: m.content });
    }
  });
  return mapped;
}

interface AdapterResult {
  ok: boolean;
  response?: AIChatResponse;
  errorReason?: string;
  markDead?: boolean;
  requiresPuterLogin?: boolean;
}

/**
 * Parses an OpenAI-compatible SSE stream (with non-streaming JSON fallback).
 * Supports both standard `content` deltas and `reasoning` / `reasoning_content` deltas.
 */
async function readOpenAICompatibleResponse(
  res: Response,
  fallbackModel: string,
  routeId: AITierId,
  routeLabel: string,
  ctx: AdapterContext,
  startedAt: number
): Promise<AdapterResult> {
  const cType = (res.headers.get('content-type') || '').toLowerCase();

  if (cType.includes('text/event-stream') && res.body) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let contentAcc = '';
    let thinkingAcc = '';
    let detectedModel = fallbackModel;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const chunk = JSON.parse(payload) as {
              model?: string;
              choices?: Array<{
                delta?: {
                  content?: string;
                  reasoning?: string;
                  reasoning_content?: string;
                };
                message?: {
                  content?: string;
                  reasoning?: string;
                  reasoning_content?: string;
                };
              }>;
            };
            if (chunk.model) detectedModel = chunk.model;
            const choice = chunk.choices?.[0];
            const rDelta =
              choice?.delta?.reasoning ||
              choice?.delta?.reasoning_content ||
              choice?.message?.reasoning ||
              choice?.message?.reasoning_content ||
              '';
            if (rDelta) {
              thinkingAcc += rDelta;
              ctx.onThinkingChunk?.(rDelta, thinkingAcc);
            }
            const cDelta = choice?.delta?.content || choice?.message?.content || '';
            if (cDelta) {
              contentAcc += cDelta;
              ctx.onChunk?.(cDelta, contentAcc);
            }
          } catch {
            // ignore partial SSE JSON frame
          }
        }
      }
    } catch (err) {
      if (!contentAcc.trim()) {
        return {
          ok: false,
          errorReason: err instanceof Error ? err.message : 'Stream interrupted',
        };
      }
    }

    const extracted = extractThinkTags(contentAcc);
    const combinedThinking = [thinkingAcc.trim(), extracted.thinking].filter(Boolean).join('\n\n');
    if (!extracted.reply) {
      return { ok: false, errorReason: 'Empty streamed response' };
    }
    return {
      ok: true,
      response: {
        reply: extracted.reply,
        thinking: combinedThinking || undefined,
        thinkingMs: combinedThinking ? Math.max(100, Date.now() - startedAt) : undefined,
        model: detectedModel,
        routeId,
        routeLabel,
      },
    };
  }

  // Non-streaming JSON or plain text fallback
  const text = await res.text();
  if (!text.trim()) {
    return { ok: false, errorReason: 'Empty response body' };
  }
  if (cType.includes('application/json') || text.trim().startsWith('{')) {
    try {
      const data = JSON.parse(text) as {
        error?: { message?: string } | string;
        model?: string;
        choices?: Array<{
          message?: {
            content?: string;
            reasoning?: string;
            reasoning_content?: string;
          };
        }>;
      };
      if (data.error) {
        const msg = typeof data.error === 'string' ? data.error : data.error.message || 'API error';
        return { ok: false, errorReason: msg };
      }
      const msgObj = data.choices?.[0]?.message;
      const rawContent = msgObj?.content?.trim() || '';
      const rawReason = (msgObj?.reasoning || msgObj?.reasoning_content || '').trim();
      const extracted = extractThinkTags(rawContent);
      const combinedThinking = [rawReason, extracted.thinking].filter(Boolean).join('\n\n');
      if (!extracted.reply) {
        return { ok: false, errorReason: 'Empty choices content' };
      }
      ctx.onChunk?.(extracted.reply, extracted.reply);
      return {
        ok: true,
        response: {
          reply: extracted.reply,
          thinking: combinedThinking || undefined,
          thinkingMs: combinedThinking ? Math.max(100, Date.now() - startedAt) : undefined,
          model: data.model || fallbackModel,
          routeId,
          routeLabel,
        },
      };
    } catch {
      return { ok: false, errorReason: 'Invalid JSON response' };
    }
  }

  // Plain text reply (e.g. Pollinations text fallback)
  const extracted = extractThinkTags(text);
  if (!extracted.reply || extracted.reply.startsWith('<!DOCTYPE') || extracted.reply.startsWith('<html')) {
    return { ok: false, errorReason: 'Non-text HTML response' };
  }
  ctx.onChunk?.(extracted.reply, extracted.reply);
  return {
    ok: true,
    response: {
      reply: extracted.reply,
      thinking: extracted.thinking || undefined,
      model: fallbackModel,
      routeId,
      routeLabel,
    },
  };
}

async function callOpenAICompatibleAdapter(params: {
  endpoint: string;
  apiKey?: string;
  model: string;
  routeId: AITierId;
  routeLabel: string;
  ctx: AdapterContext;
  extraHeaders?: Record<string, string>;
  stream?: boolean;
  sendReasoningEffort?: boolean;
  timeoutMs?: number;
}): Promise<AdapterResult> {
  const startedAt = Date.now();
  const { controller, clear } = createTimeoutController(
    params.timeoutMs ?? REMOTE_TTFB_TIMEOUT_MS,
    params.ctx.signal
  );

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(params.extraHeaders || {}),
    };
    if (params.apiKey) {
      headers.Authorization = `Bearer ${params.apiKey.trim()}`;
    }

    const body: Record<string, unknown> = {
      model: params.model,
      messages: buildOpenAIMessagesPayload(params.ctx),
      stream: Boolean(params.stream),
    };

    const effort = params.sendReasoningEffort ? mapThinkLevelToEffort(params.ctx.thinkLevel) : undefined;
    if (effort) {
      body.reasoning_effort = effort;
      if (params.endpoint.includes('openrouter.ai')) {
        body.reasoning = { effort };
      }
    }

    const res = await fetch(params.endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clear();

    if (!res.ok) {
      let upstreamDetail = '';
      try {
        const errBody = await res.text();
        if (errBody.trim().startsWith('{')) {
          const parsed = JSON.parse(errBody) as {
            error?: { message?: string; code?: number | string } | string;
            message?: string;
          };
          upstreamDetail =
            typeof parsed.error === 'string'
              ? parsed.error
              : parsed.error?.message || parsed.message || '';
        } else if (errBody.trim() && !errBody.trim().startsWith('<')) {
          upstreamDetail = errBody.trim().slice(0, 180);
        }
      } catch {
        // ignore body read error
      }
      const lowerDetail = upstreamDetail.toLowerCase();
      if (res.status === 429 || res.status === 402) {
        return {
          ok: false,
          errorReason: upstreamDetail
            ? `HTTP ${res.status} (枠上限/残高不足: ${upstreamDetail})`
            : `HTTP ${res.status} (枠上限/レート制限)`,
        };
      }
      if (
        res.status === 404 ||
        lowerDetail.includes('no endpoints found') ||
        lowerDetail.includes('not a valid model') ||
        lowerDetail.includes('model not found') ||
        lowerDetail.includes('deprecated')
      ) {
        return {
          ok: false,
          errorReason: `選択モデル「${params.model}」は廃止または利用不可です (HTTP ${res.status}${
            upstreamDetail ? `: ${upstreamDetail}` : ''
          })`,
        };
      }
      return {
        ok: false,
        errorReason: upstreamDetail ? `HTTP ${res.status}: ${upstreamDetail}` : `HTTP ${res.status}`,
      };
    }

    return await readOpenAICompatibleResponse(
      res,
      params.model,
      params.routeId,
      params.routeLabel,
      params.ctx,
      startedAt
    );
  } catch (err) {
    clear();
    const msg = err instanceof Error ? err.message : 'Network error';
    return { ok: false, errorReason: msg };
  }
}

/* ============================================================================
   Tier 0a: BYOK (OpenRouter / Gemini / Groq direct from browser)
   ============================================================================ */
async function callGeminiDirectAdapter(
  apiKey: string,
  model: string,
  ctx: AdapterContext
): Promise<AdapterResult> {
  const startedAt = Date.now();
  const { controller, clear } = createTimeoutController(REMOTE_TTFB_TIMEOUT_MS, ctx.signal);
  try {
    const cleanModel = model || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      cleanModel
    )}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

    const recentMsgs = ctx.messages.slice(-16);
    const imageAttachments = (ctx.attachments || []).filter(
      (a) => a.kind === 'image' && typeof a.dataUrl === 'string' && a.dataUrl.startsWith('data:image/')
    );
    const contents = recentMsgs.map((m, idx) => {
      const isLastUser = idx === recentMsgs.length - 1 && m.role === 'user';
      const parts: Array<Record<string, unknown>> = [{ text: m.content }];
      if (isLastUser && imageAttachments.length > 0) {
        for (const img of imageAttachments) {
          const commaIdx = img.dataUrl!.indexOf(',');
          if (commaIdx > 0) {
            const b64 = img.dataUrl!.slice(commaIdx + 1);
            parts.push({
              inlineData: {
                mimeType: img.mimeType || 'image/png',
                data: b64,
              },
            });
          }
        }
      }
      return {
        role: m.role === 'assistant' ? 'model' : 'user',
        parts,
      };
    });

    const budget = mapThinkLevelToGeminiBudget(ctx.thinkLevel);
    const generationConfig: Record<string, unknown> = {};
    if (budget !== undefined) {
      generationConfig.thinkingConfig = {
        thinkingBudget: budget,
        includeThoughts: true,
      };
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: ctx.systemPrompt }] },
        contents,
        ...(Object.keys(generationConfig).length > 0 ? { generationConfig } : {}),
      }),
      signal: controller.signal,
    });
    clear();

    if (res.status === 429 || res.status === 402) {
      return { ok: false, errorReason: `Gemini HTTP ${res.status} (枠上限)` };
    }
    if (!res.ok) {
      return { ok: false, errorReason: `Gemini HTTP ${res.status}` };
    }

    const data = (await res.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string; thought?: boolean }>;
        };
      }>;
    };
    const parts = data.candidates?.[0]?.content?.parts || [];
    const thoughtParts = parts.filter((p) => p.thought && p.text).map((p) => p.text || '');
    const replyParts = parts.filter((p) => !p.thought && p.text).map((p) => p.text || '');
    const reply = replyParts.join('').trim();
    const thinking = thoughtParts.join('\n').trim();
    if (!reply) return { ok: false, errorReason: 'Empty Gemini response' };

    ctx.onChunk?.(reply, reply);
    return {
      ok: true,
      response: {
        reply,
        thinking: thinking || undefined,
        thinkingMs: thinking ? Math.max(100, Date.now() - startedAt) : undefined,
        model: cleanModel,
        routeId: 'byok',
        routeLabel: 'BYOK (Gemini)',
      },
    };
  } catch (err) {
    clear();
    return { ok: false, errorReason: err instanceof Error ? err.message : 'Gemini request failed' };
  }
}

async function runTierByok(ctx: AdapterContext): Promise<AdapterResult> {
  const { cfg } = ctx;
  const effectiveOpenRouterKey = cfg.openrouterKey.trim();
  const effectiveGeminiKey = (ctx.explicitApiKey && !ctx.explicitApiKey.startsWith('sk-or-')
    ? ctx.explicitApiKey
    : cfg.geminiKey
  ).trim();
  const effectiveGroqKey = cfg.groqKey.trim();

  if (!effectiveOpenRouterKey && !effectiveGeminiKey && !effectiveGroqKey) {
    return { ok: false, errorReason: 'BYOK APIキー未設定' };
  }

  const isExplicitOpenRouterRoute = ctx.selection === 'openrouter-free';
  const pinnedByokModel = resolveTierModel(ctx, 'byok', '');
  const pinnedOpenRouterModel =
    ctx.explicitModelId?.trim() ||
    ctx.savedRouteModels?.['openrouter-free']?.trim() ||
    cfg.openrouterModel ||
    'openrouter/free';

  // When the user explicitly chose a model under the OpenRouter route with BYOK key,
  // call OpenRouter exclusively with that exact model ID (never silently switch to Gemini/Groq).
  if (isExplicitOpenRouterRoute) {
    if (!effectiveOpenRouterKey) {
      return { ok: false, errorReason: 'OpenRouter BYOK APIキーが未設定です' };
    }
    return callOpenAICompatibleAdapter({
      endpoint: 'https://openrouter.ai/api/v1/chat/completions',
      apiKey: effectiveOpenRouterKey,
      model: pinnedOpenRouterModel,
      routeId: 'byok',
      routeLabel: 'OpenRouter (BYOK)',
      ctx,
      extraHeaders: {
        'HTTP-Referer': typeof window !== 'undefined' ? window.location.origin : 'https://glassiumos.dpdns.org',
        'X-Title': 'GlassiumOS 6',
      },
      stream: true,
      sendReasoningEffort: ctx.thinkLevel !== 'off',
    });
  }

  // Respect explicit provider preference if set, otherwise infer from chosen model or try OpenRouter -> Gemini -> Groq
  const attempts: Array<() => Promise<AdapterResult>> = [];
  const pushOpenRouter = () => {
    if (!effectiveOpenRouterKey) return;
    const orModel =
      pinnedByokModel && pinnedByokModel.includes('/') ? pinnedByokModel : pinnedOpenRouterModel;
    attempts.push(() =>
      callOpenAICompatibleAdapter({
        endpoint: 'https://openrouter.ai/api/v1/chat/completions',
        apiKey: effectiveOpenRouterKey,
        model: orModel,
        routeId: 'byok',
        routeLabel: 'OpenRouter (BYOK)',
        ctx,
        extraHeaders: {
          'HTTP-Referer': typeof window !== 'undefined' ? window.location.origin : 'https://glassiumos.dpdns.org',
          'X-Title': 'GlassiumOS 6',
        },
        stream: true,
        sendReasoningEffort: ctx.thinkLevel !== 'off',
      })
    );
  };
  const pushGemini = () => {
    if (!effectiveGeminiKey) return;
    const gemModel =
      pinnedByokModel && !pinnedByokModel.includes('/') && pinnedByokModel.startsWith('gemini')
        ? pinnedByokModel
        : cfg.geminiModel;
    attempts.push(() => callGeminiDirectAdapter(effectiveGeminiKey, gemModel, ctx));
  };
  const pushGroq = () => {
    if (!effectiveGroqKey) return;
    const groqModel =
      pinnedByokModel && !pinnedByokModel.startsWith('gemini') && !pinnedByokModel.endsWith(':free')
        ? pinnedByokModel
        : cfg.groqModel || 'llama-3.3-70b-versatile';
    attempts.push(() =>
      callOpenAICompatibleAdapter({
        endpoint: 'https://api.groq.com/openai/v1/chat/completions',
        apiKey: effectiveGroqKey,
        model: groqModel,
        routeId: 'byok',
        routeLabel: 'BYOK (Groq)',
        ctx,
        stream: true,
        sendReasoningEffort: ctx.thinkLevel !== 'off',
      })
    );
  };

  if (cfg.provider === 'gemini') {
    pushGemini();
    pushOpenRouter();
    pushGroq();
  } else if (cfg.provider === 'groq') {
    pushGroq();
    pushOpenRouter();
    pushGemini();
  } else {
    pushOpenRouter();
    pushGemini();
    pushGroq();
  }

  let lastErr = 'BYOK request failed';
  for (const fn of attempts) {
    const res = await fn();
    if (res.ok) return res;
    if (res.errorReason) lastErr = res.errorReason;
  }
  return { ok: false, errorReason: lastErr };
}

/* ============================================================================
   Tier 0b: Backend Gemini (/api/ai/chat via backendConfig, 8s timeout)
   ============================================================================ */
async function runTierBackendGemini(ctx: AdapterContext): Promise<AdapterResult> {
  const startedAt = Date.now();
  const { controller, clear } = createTimeoutController(REMOTE_TTFB_TIMEOUT_MS, ctx.signal);
  try {
    const res = await backendFetch('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: ctx.messages.slice(-16),
        systemContext: {
          ...(ctx.systemContext || {}),
          thinkLevel: ctx.thinkLevel,
        },
      }),
      signal: controller.signal,
    });
    clear();

    if (!res.ok) {
      return {
        ok: false,
        errorReason: `HTTP ${res.status}`,
        markDead: res.status === 404 || res.status === 501 || res.status === 503,
      };
    }

    const cType = (res.headers.get('content-type') || '').toLowerCase();
    if (!cType.includes('application/json')) {
      return { ok: false, errorReason: 'Non-JSON backend response' };
    }

    let data: {
      ok?: boolean;
      configured?: boolean;
      isFallback?: boolean;
      error?: string;
      reply?: string;
      thinking?: string;
      model?: string;
      action?: AIAction;
    };
    try {
      data = await res.json();
    } catch {
      return { ok: false, errorReason: 'Invalid JSON backend response' };
    }

    if (!data || typeof data !== 'object') {
      return { ok: false, errorReason: 'Malformed backend response' };
    }
    if (data.configured === false) {
      return { ok: false, errorReason: 'Backend GEMINI_API_KEY 未設定', markDead: true };
    }
    if (data.ok === false || data.error) {
      return { ok: false, errorReason: String(data.error || 'Backend error') };
    }
    if (data.isFallback === true) {
      return { ok: false, errorReason: 'バックエンド定型フォールバック応答を拒否', markDead: true };
    }
    if (isBoilerplateBackendModel(data.model)) {
      return { ok: false, errorReason: `バックエンド定型エンジン (${data.model}) を拒否`, markDead: true };
    }
    const rawReply = typeof data.reply === 'string' ? data.reply.trim() : '';
    if (!rawReply) {
      return { ok: false, errorReason: 'Empty backend reply' };
    }
    if (looksLikeBackendUnconfiguredReply(rawReply)) {
      return { ok: false, errorReason: 'Backend GEMINI_API_KEY 未設定', markDead: true };
    }
    if (looksLikeBackendBoilerplateReply(rawReply)) {
      return { ok: false, errorReason: 'バックエンド定型文応答を検出したためフォールバック', markDead: true };
    }

    const extracted = extractThinkTags(rawReply);
    const thinking = [data.thinking?.trim(), extracted.thinking].filter(Boolean).join('\n\n');
    const cleanModel = typeof data.model === 'string' && data.model.trim() ? data.model.trim() : undefined;
    ctx.onChunk?.(extracted.reply, extracted.reply);
    return {
      ok: true,
      response: withNormalizedAction({
        reply: extracted.reply,
        thinking: thinking || undefined,
        thinkingMs: thinking ? Math.max(100, Date.now() - startedAt) : undefined,
        action: data.action,
        model: cleanModel,
        routeId: 'backend-gemini',
        routeLabel: 'バックエンド',
      }),
    };
  } catch (err) {
    clear();
    return { ok: false, errorReason: err instanceof Error ? err.message : 'Backend timeout/network' };
  }
}

/* ============================================================================
   Tier 1: g4f (Backend-only relay; gray-area / unstable / no confidential data)
   NOTE: g4f cannot run directly in browser. Providers break frequently and sit
   in a ToS gray area. Never send confidential/sensitive user data here.
   ============================================================================ */
async function runTierG4f(ctx: AdapterContext): Promise<AdapterResult> {
  const { controller, clear } = createTimeoutController(REMOTE_TTFB_TIMEOUT_MS, ctx.signal);
  try {
    const res = await backendFetch('/api/ai/g4f', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [
          { role: 'system', content: ctx.systemPrompt },
          ...ctx.messages.slice(-12),
        ],
      }),
      signal: controller.signal,
    });
    clear();

    if (res.status === 404 || res.status === 501 || res.status === 503) {
      return { ok: false, errorReason: `g4f 未構成 (HTTP ${res.status})`, markDead: res.status === 404 || res.status === 501 };
    }
    if (!res.ok) {
      return { ok: false, errorReason: `g4f HTTP ${res.status}` };
    }
    const cType = (res.headers.get('content-type') || '').toLowerCase();
    if (!cType.includes('application/json')) {
      return { ok: false, errorReason: 'Non-JSON g4f response' };
    }
    let data: {
      ok?: boolean;
      configured?: boolean;
      isFallback?: boolean;
      error?: string;
      reply?: string;
      model?: string;
      choices?: Array<{ message?: { content?: string } }>;
    };
    try {
      data = await res.json();
    } catch {
      return { ok: false, errorReason: 'Invalid JSON g4f response' };
    }
    if (!data || typeof data !== 'object') {
      return { ok: false, errorReason: 'Malformed g4f response' };
    }
    if (data.configured === false) {
      return { ok: false, errorReason: 'g4f 未設定', markDead: true };
    }
    if (data.ok === false || data.error || data.isFallback === true || isBoilerplateBackendModel(data.model)) {
      return { ok: false, errorReason: data.error || 'g4f fallback/error rejected' };
    }
    const reply = (data.reply || data.choices?.[0]?.message?.content || '').trim();
    if (!reply || looksLikeBackendBoilerplateReply(reply) || looksLikeBackendUnconfiguredReply(reply)) {
      return { ok: false, errorReason: 'Empty or boilerplate g4f reply' };
    }
    const cleanModel = typeof data.model === 'string' && data.model.trim() ? data.model.trim() : undefined;
    ctx.onChunk?.(reply, reply);
    return {
      ok: true,
      response: {
        reply,
        model: cleanModel,
        routeId: 'g4f',
        routeLabel: 'g4f',
      },
    };
  } catch (err) {
    clear();
    return { ok: false, errorReason: err instanceof Error ? err.message : 'g4f unreachable' };
  }
}

/* ============================================================================
   Tier 2: LLM7 (Direct browser OpenAI-compatible, Bearer unused, per-IP quota)
   ============================================================================ */
async function runTierLLM7(ctx: AdapterContext): Promise<AdapterResult> {
  const model = resolveTierModel(ctx, 'llm7', ctx.cfg.llm7Model || 'default');
  return callOpenAICompatibleAdapter({
    endpoint: 'https://api.llm7.io/v1/chat/completions',
    // Public anonymous token documented by LLM7 (not a secret)
    apiKey: 'unused',
    model,
    routeId: 'llm7',
    routeLabel: 'LLM7',
    ctx,
    stream: true,
    sendReasoningEffort: ctx.thinkLevel !== 'off',
  });
}

/* ============================================================================
   Tier 3: Pollinations Classic (Direct browser POST preferred over GET)
   NOTE: Legacy free endpoint (1 req/45s, 100/day/IP, single model, slated for
   deprecation). Never health-checked proactively to avoid burning quota.
   Uses POST /openai instead of GET path so prompts do not leak into URL logs.
   ============================================================================ */
async function runTierPollinations(ctx: AdapterContext): Promise<AdapterResult> {
  const model = resolveTierModel(ctx, 'pollinations', ctx.cfg.pollinationsModel || 'openai');
  return callOpenAICompatibleAdapter({
    endpoint: 'https://text.pollinations.ai/openai',
    model,
    routeId: 'pollinations',
    routeLabel: 'Pollinations',
    ctx,
    stream: false,
    sendReasoningEffort: ctx.thinkLevel !== 'off',
  });
}

/* ============================================================================
   Tier 4: Kilo Gateway / OVH AI Endpoints (Direct per-IP; optional backend relay)
   NOTE: Kilo free routes may log user prompts. Prefer direct browser call so
   each user gets their own per-IP quota; only use backend proxy if CORS fails
   (backend proxy shares quota across all users).
   ============================================================================ */
async function runTierKiloOvh(ctx: AdapterContext): Promise<AdapterResult> {
  const chosenKiloOrOvh = resolveTierModel(ctx, 'kilo-ovh', ctx.cfg.kiloModel || 'kilo/auto-free');
  const isOvhModel = !chosenKiloOrOvh.includes('/') && !chosenKiloOrOvh.includes(':');
  // 4a. Try Kilo Gateway direct
  const kiloRes = await callOpenAICompatibleAdapter({
    endpoint: 'https://api.kilo.ai/api/gateway/chat/completions',
    model: isOvhModel ? ctx.cfg.kiloModel || 'kilo/auto-free' : chosenKiloOrOvh,
    routeId: 'kilo-ovh',
    routeLabel: 'Kilo Gateway',
    ctx,
    stream: true,
    sendReasoningEffort: false,
    timeoutMs: 6500,
  });
  if (kiloRes.ok) return kiloRes;

  // 4b. Try OVH AI Endpoints direct (anonymous free tier)
  const ovhRes = await callOpenAICompatibleAdapter({
    endpoint: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions',
    model: isOvhModel ? chosenKiloOrOvh : ctx.cfg.ovhModel || 'Qwen2.5-Coder-32B-Instruct',
    routeId: 'kilo-ovh',
    routeLabel: 'OVH AI',
    ctx,
    stream: true,
    sendReasoningEffort: false,
    timeoutMs: 6500,
  });
  if (ovhRes.ok) return ovhRes;

  // 4c. Backend CORS relay fallback if backend supports /api/ai/kilo-ovh (shared quota across all users)
  const { controller, clear } = createTimeoutController(5500, ctx.signal);
  try {
    const relayRes = await backendFetch('/api/ai/kilo-ovh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [
          { role: 'system', content: ctx.systemPrompt },
          ...ctx.messages.slice(-12),
        ],
      }),
      signal: controller.signal,
    });
    clear();
    if (relayRes.ok) {
      const data = (await relayRes.json().catch(() => ({}))) as {
        configured?: boolean;
        reply?: string;
        model?: string;
        provider?: string;
      };
      if (data.configured !== false && data.reply?.trim()) {
        ctx.onChunk?.(data.reply.trim(), data.reply.trim());
        return {
          ok: true,
          response: {
            reply: data.reply.trim(),
            model: data.model || 'kilo-ovh-relay',
            routeId: 'kilo-ovh',
            routeLabel: data.provider || 'Kilo/OVH (共有枠)',
          },
        };
      }
    }
  } catch {
    clear();
  }

  return {
    ok: false,
    errorReason: `Kilo(${kiloRes.errorReason || 'err'}) / OVH(${ovhRes.errorReason || 'err'})`,
  };
}

/* ============================================================================
   Tier 5: OpenRouter via Backend (POST /api/ai/openrouter, configurable :free)
   NOTE: Developer OPENROUTER_API_KEY lives strictly on the backend env var.
   NEVER embed a developer OpenRouter key in frontend code or build output.
   Free quota (~20 RPM, 1,000/day) is shared across all users; :free providers
   may log or train on prompts. Skips tier immediately if configured:false.
   ============================================================================ */
async function runTierOpenRouterBackend(ctx: AdapterContext): Promise<AdapterResult> {
  const startedAt = Date.now();
  const model = resolveTierModel(
    ctx,
    'openrouter-free',
    ctx.cfg.openrouterBackendModel.trim() || 'openrouter/free'
  );

  // Strict frontend billing-accident guard: shared backend key ONLY permits :free / openrouter/free
  if (!isStrictOpenRouterFreeModel(model)) {
    return {
      ok: false,
      errorReason: `バックエンド共有キー経路では課金事故防止のため :free モデル（または openrouter/free）のみ許可されています。有料モデル「${model}」を使うには設定で個人の OpenRouter APIキー（BYOK）を登録してください。`,
    };
  }

  const { controller, clear } = createTimeoutController(REMOTE_TTFB_TIMEOUT_MS, ctx.signal);
  try {
    const effort = mapThinkLevelToEffort(ctx.thinkLevel);
    const res = await backendFetch('/api/ai/openrouter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: buildOpenAIMessagesPayload(ctx),
        ...(effort ? { reasoning_effort: effort } : {}),
      }),
      signal: controller.signal,
    });
    clear();

    if (res.status === 404 || res.status === 501) {
      let detail = '';
      try {
        const body = (await res.json()) as { error?: string; message?: string };
        detail = body.error || body.message || '';
      } catch {
        // ignore
      }
      if (detail && /model|endpoint|deprecated/i.test(detail)) {
        return {
          ok: false,
          errorReason: `選択モデル「${model}」は廃止または利用不可です (${detail})`,
        };
      }
      return { ok: false, errorReason: `OpenRouter バックエンド未実装 (HTTP ${res.status})`, markDead: true };
    }
    if (res.status === 429 || res.status === 402) {
      return { ok: false, errorReason: `OpenRouter 共有枠上限 (HTTP ${res.status})` };
    }
    if (!res.ok) {
      let detail = '';
      try {
        const body = (await res.json()) as { error?: string; message?: string };
        detail = body.error || body.message || '';
      } catch {
        // ignore
      }
      if (detail && /no endpoints|not a valid model|model not found|deprecated/i.test(detail)) {
        return {
          ok: false,
          errorReason: `選択モデル「${model}」は廃止または利用不可です (HTTP ${res.status}: ${detail})`,
        };
      }
      return {
        ok: false,
        errorReason: detail ? `OpenRouter HTTP ${res.status}: ${detail}` : `OpenRouter HTTP ${res.status}`,
      };
    }

    const cType = (res.headers.get('content-type') || '').toLowerCase();
    if (!cType.includes('application/json')) {
      return { ok: false, errorReason: 'Non-JSON OpenRouter backend response' };
    }
    let data: {
      ok?: boolean;
      configured?: boolean;
      isFallback?: boolean;
      error?: string;
      reply?: string;
      thinking?: string;
      model?: string;
      choices?: Array<{ message?: { content?: string; reasoning?: string; reasoning_content?: string } }>;
    };
    try {
      data = await res.json();
    } catch {
      return { ok: false, errorReason: 'Invalid JSON OpenRouter backend response' };
    }
    if (!data || typeof data !== 'object') {
      return { ok: false, errorReason: 'Malformed OpenRouter backend response' };
    }
    if (data.configured === false) {
      return { ok: false, errorReason: 'バックエンド OPENROUTER_API_KEY 未設定', markDead: true };
    }
    if (data.ok === false || data.error || data.isFallback === true || isBoilerplateBackendModel(data.model)) {
      return { ok: false, errorReason: data.error || 'OpenRouter backend fallback/error rejected' };
    }
    const rawReply = (data.reply || data.choices?.[0]?.message?.content || '').trim();
    if (!rawReply || looksLikeBackendBoilerplateReply(rawReply) || looksLikeBackendUnconfiguredReply(rawReply)) {
      return { ok: false, errorReason: 'Empty or boilerplate OpenRouter reply' };
    }
    const extracted = extractThinkTags(rawReply);
    const rawThinking =
      data.thinking ||
      data.choices?.[0]?.message?.reasoning ||
      data.choices?.[0]?.message?.reasoning_content ||
      '';
    const combinedThinking = [rawThinking.trim(), extracted.thinking].filter(Boolean).join('\n\n');
    const actualModel =
      typeof data.model === 'string' && data.model.trim() ? data.model.trim() : model;
    ctx.onChunk?.(extracted.reply, extracted.reply);
    return {
      ok: true,
      response: {
        reply: extracted.reply,
        thinking: combinedThinking || undefined,
        thinkingMs: combinedThinking ? Math.max(100, Date.now() - startedAt) : undefined,
        model: actualModel,
        routeId: 'openrouter-backend',
        routeLabel: 'OpenRouter',
      },
    };
  } catch (err) {
    clear();
    return { ok: false, errorReason: err instanceof Error ? err.message : 'OpenRouter backend error' };
  }
}

/* ============================================================================
   Tier 6: Puter.js (SDK load resets on timeout; puter.ai.chat has timeout;
   never prompts login at startup — only when selected or reached on fallback)
   ============================================================================ */
interface PuterGlobal {
  auth?: {
    isSignedIn?: () => boolean;
    signIn?: () => Promise<unknown>;
  };
  ai?: {
    chat: (
      prompt: string | Array<{ role: string; content: string }>,
      options?: Record<string, unknown>
    ) => Promise<unknown>;
  };
}

let puterLoadPromise: Promise<PuterGlobal | null> | null = null;

function loadPuterSdk(): Promise<PuterGlobal | null> {
  const win = window as unknown as { puter?: PuterGlobal };
  if (win.puter?.ai?.chat) return Promise.resolve(win.puter);
  if (puterLoadPromise) return puterLoadPromise;

  puterLoadPromise = new Promise<PuterGlobal | null>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-puter-sdk="true"]');
    if (existing) {
      const checkTimer = window.setTimeout(() => {
        const loaded = (window as unknown as { puter?: PuterGlobal }).puter ?? null;
        if (!loaded?.ai?.chat) {
          puterLoadPromise = null;
          existing.remove();
        }
        resolve(loaded?.ai?.chat ? loaded : null);
      }, 2500);
      existing.addEventListener(
        'load',
        () => {
          window.clearTimeout(checkTimer);
          const loaded = (window as unknown as { puter?: PuterGlobal }).puter ?? null;
          if (!loaded?.ai?.chat) puterLoadPromise = null;
          resolve(loaded?.ai?.chat ? loaded : null);
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://js.puter.com/v2/';
    script.async = true;
    script.dataset.puterSdk = 'true';

    const timeoutId = window.setTimeout(() => {
      // Critical fix: reset puterLoadPromise on timeout so retries are not permanently stuck
      puterLoadPromise = null;
      script.remove();
      resolve(null);
    }, 6500);

    script.onload = () => {
      window.clearTimeout(timeoutId);
      const loaded = (window as unknown as { puter?: PuterGlobal }).puter ?? null;
      if (!loaded?.ai?.chat) {
        puterLoadPromise = null;
      }
      resolve(loaded?.ai?.chat ? loaded : null);
    };
    script.onerror = () => {
      window.clearTimeout(timeoutId);
      puterLoadPromise = null;
      script.remove();
      resolve(null);
    };
    document.head.appendChild(script);
  });

  return puterLoadPromise;
}

export async function triggerPuterSignIn(): Promise<boolean> {
  const puter = await loadPuterSdk();
  if (!puter?.auth?.signIn) return false;
  try {
    await puter.auth.signIn();
    return Boolean(puter.auth.isSignedIn?.());
  } catch {
    return false;
  }
}

async function runTierPuter(ctx: AdapterContext): Promise<AdapterResult> {
  try {
    ctx.onStatus?.({
      tierId: 'puter',
      label: 'Puter.js',
      detail: 'Puter.js SDK を準備中...',
    });
    const puter = await loadPuterSdk();
    if (!puter?.ai?.chat) {
      return { ok: false, errorReason: 'Puter SDK 読み込みタイムアウト' };
    }

    // Check if user is signed in without forcing a popup automatically if not signed in
    const isSignedIn = puter.auth?.isSignedIn ? puter.auth.isSignedIn() : true;
    if (!isSignedIn) {
      ctx.onStatus?.({
        tierId: 'puter',
        label: 'Puter.js',
        detail: 'Puter.js の利用には Puter アカウントへのログインが必要です',
        requiresPuterLogin: true,
      });
      return {
        ok: false,
        errorReason: 'Puter.js 未ログイン（ログイン案内表示）',
        requiresPuterLogin: true,
      };
    }

    const formattedMessages = [
      { role: 'system', content: ctx.systemPrompt },
      ...ctx.messages.slice(-10),
    ];

    const chosenPuterModel = resolveTierModel(ctx, 'puter', '');
    const puterOpts: Record<string, unknown> = { stream: true };
    if (chosenPuterModel) {
      puterOpts.model = chosenPuterModel;
    }

    const chatPromise = puter.ai.chat(formattedMessages, puterOpts);
    const timeoutPromise = new Promise<never>((_, reject) => {
      window.setTimeout(() => reject(new Error('Puter.js 応答タイムアウト')), 12000);
    });

    const result = await Promise.race([chatPromise, timeoutPromise]);

    // Handle streaming AsyncIterable returned by puter.ai.chat(..., { stream: true })
    if (result && typeof result === 'object' && Symbol.asyncIterator in result) {
      let acc = '';
      let returnedModel: string | undefined;
      for await (const part of result as AsyncIterable<{ text?: string; model?: string } | string>) {
        if (typeof part === 'object' && part?.model && typeof part.model === 'string') {
          returnedModel = part.model.trim() || returnedModel;
        }
        const delta = typeof part === 'string' ? part : part?.text || '';
        if (delta) {
          acc += delta;
          ctx.onChunk?.(delta, acc);
        }
      }
      if (!acc.trim()) return { ok: false, errorReason: 'Empty Puter stream' };
      return {
        ok: true,
        response: {
          reply: acc.trim(),
          model: returnedModel,
          routeId: 'puter',
          routeLabel: 'Puter.js',
        },
      };
    }

    let reply = '';
    let returnedModel: string | undefined;
    if (typeof result === 'string') {
      reply = result.trim();
    } else if (result && typeof result === 'object') {
      const obj = result as {
        model?: string;
        message?: { content?: string | Array<{ text?: string }> };
        text?: string;
      };
      if (typeof obj.model === 'string' && obj.model.trim()) {
        returnedModel = obj.model.trim();
      }
      if (typeof obj.text === 'string') reply = obj.text.trim();
      else if (typeof obj.message?.content === 'string') reply = obj.message.content.trim();
      else if (Array.isArray(obj.message?.content)) {
        reply = obj.message.content.map((c) => c.text || '').join('').trim();
      }
    }
    if (!reply) return { ok: false, errorReason: 'Empty Puter response' };
    ctx.onChunk?.(reply, reply);
    return {
      ok: true,
      response: {
        reply,
        model: returnedModel,
        routeId: 'puter',
        routeLabel: 'Puter.js',
      },
    };
  } catch (err) {
    return { ok: false, errorReason: err instanceof Error ? err.message : 'Puter error' };
  }
}

/* ============================================================================
   Tier 7: Chrome Prompt API (Gemini Nano)
   Desktop Chrome 148+ with LanguageModel.availability(); skipped on Android/iOS.
   ============================================================================ */
interface ChromeLanguageModelSession {
  prompt: (text: string, options?: { signal?: AbortSignal }) => Promise<string>;
  promptStreaming?: (text: string, options?: { signal?: AbortSignal }) => AsyncIterable<string>;
  destroy?: () => void;
}

interface ChromeLanguageModelGlobal {
  availability?: () => Promise<string>;
  create?: (options?: { systemPrompt?: string; signal?: AbortSignal }) => Promise<ChromeLanguageModelSession>;
}

function getChromeLanguageModelApi(): ChromeLanguageModelGlobal | null {
  const g = globalThis as unknown as {
    LanguageModel?: ChromeLanguageModelGlobal;
    ai?: { languageModel?: ChromeLanguageModelGlobal };
  };
  return g.LanguageModel || g.ai?.languageModel || null;
}

export async function checkChromeNanoAvailability(): Promise<{ available: boolean; status: string }> {
  if (typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
    return { available: false, status: 'mobile-unsupported' };
  }
  const api = getChromeLanguageModelApi();
  if (!api || typeof api.availability !== 'function' || typeof api.create !== 'function') {
    return { available: false, status: 'api-missing' };
  }
  try {
    const status = await api.availability();
    return {
      available: status === 'available' || status === 'readily' || status === 'downloadable' || status === 'after-download',
      status: String(status),
    };
  } catch {
    return { available: false, status: 'check-failed' };
  }
}

async function runTierGeminiNano(ctx: AdapterContext): Promise<AdapterResult> {
  const check = await checkChromeNanoAvailability();
  if (!check.available) {
    return {
      ok: false,
      errorReason: `Gemini Nano 非対応 (${check.status})`,
      markDead: true,
    };
  }

  const api = getChromeLanguageModelApi();
  if (!api?.create) {
    return { ok: false, errorReason: 'LanguageModel API missing', markDead: true };
  }

  const { controller, clear } = createTimeoutController(REMOTE_TTFB_TIMEOUT_MS, ctx.signal);
  let session: ChromeLanguageModelSession | null = null;
  try {
    session = await api.create({
      systemPrompt: ctx.systemPrompt,
      signal: controller.signal,
    });
    const transcript = ctx.messages
      .slice(-10)
      .map((m) => `${m.role === 'assistant' ? 'Assistant' : 'User'}: ${m.content}`)
      .join('\n');

    if (typeof session.promptStreaming === 'function') {
      const stream = session.promptStreaming(transcript, { signal: controller.signal });
      let acc = '';
      let cleared = false;
      for await (const chunk of stream) {
        if (!cleared) {
          clear();
          cleared = true;
        }
        const delta = chunk.startsWith(acc) ? chunk.slice(acc.length) : chunk;
        acc = chunk.startsWith(acc) ? chunk : acc + chunk;
        if (delta) ctx.onChunk?.(delta, acc);
      }
      clear();
      session.destroy?.();
      if (!acc.trim()) return { ok: false, errorReason: 'Empty Gemini Nano output' };
      return {
        ok: true,
        response: {
          reply: acc.trim(),
          model: 'gemini-nano-on-device',
          routeId: 'gemini-nano',
          routeLabel: 'Gemini Nano',
        },
      };
    }

    const reply = (await session.prompt(transcript, { signal: controller.signal }))?.trim() || '';
    clear();
    session.destroy?.();
    if (!reply) return { ok: false, errorReason: 'Empty Gemini Nano output' };
    ctx.onChunk?.(reply, reply);
    return {
      ok: true,
      response: {
        reply,
        model: 'gemini-nano-on-device',
        routeId: 'gemini-nano',
        routeLabel: 'Gemini Nano',
      },
    };
  } catch (err) {
    clear();
    session?.destroy?.();
    return { ok: false, errorReason: err instanceof Error ? err.message : 'Gemini Nano failed' };
  }
}

/* ============================================================================
   Tier 8: WebLLM (Final In-Browser WebGPU Fallback)
   Checks navigator.gpu before loading. Shows download progress on first run,
   caches engine in memory + browser cache for instant reuse, and never hangs
   when WebGPU or memory is unsupported.
   ============================================================================ */
interface WebLLMEngineLike {
  chat: {
    completions: {
      create: (req: {
        messages: Array<{ role: string; content: string }>;
        stream?: boolean;
      }) => Promise<
        | AsyncIterable<{ choices?: Array<{ delta?: { content?: string } }> }>
        | { choices?: Array<{ message?: { content?: string } }> }
      >;
    };
  };
}

let cachedWebLLMEngine: WebLLMEngineLike | null = null;
let cachedWebLLMModelId = '';

export async function checkWebGPUAvailability(): Promise<{ available: boolean; reason: string }> {
  if (typeof navigator === 'undefined') return { available: false, reason: 'No browser environment' };
  const navWithGpu = navigator as Navigator & {
    gpu?: { requestAdapter?: () => Promise<unknown | null> };
    deviceMemory?: number;
  };
  if (!navWithGpu.gpu || typeof navWithGpu.gpu.requestAdapter !== 'function') {
    return { available: false, reason: 'このブラウザ/端末は WebGPU 非対応です' };
  }
  if (typeof navWithGpu.deviceMemory === 'number' && navWithGpu.deviceMemory < 4) {
    return { available: false, reason: `メモリ不足のため WebLLM を実行できません (${navWithGpu.deviceMemory}GB)` };
  }
  try {
    const adapter = await navWithGpu.gpu.requestAdapter();
    if (!adapter) {
      return { available: false, reason: 'WebGPU アダプタを取得できませんでした' };
    }
    return { available: true, reason: 'WebGPU Ready' };
  } catch {
    return { available: false, reason: 'WebGPU 初期化に失敗しました' };
  }
}

async function runTierWebLLM(ctx: AdapterContext): Promise<AdapterResult> {
  const gpuCheck = await checkWebGPUAvailability();
  if (!gpuCheck.available) {
    return { ok: false, errorReason: gpuCheck.reason, markDead: true };
  }

  const targetModel = resolveTierModel(
    ctx,
    'webllm',
    ctx.cfg.webllmModel || 'Llama-3.2-1B-Instruct-q4f16_1-MLC'
  );
  try {
    if (!cachedWebLLMEngine || cachedWebLLMModelId !== targetModel) {
      ctx.onStatus?.({
        tierId: 'webllm',
        label: 'WebLLM',
        detail: `WebLLM ランタイムを読み込み中... (${targetModel})`,
        progress: 5,
      });

      // Dynamic ESM CDN import so Vite bundle stays small and browser loads WebLLM only when needed
      const webllmUrl = 'https://esm.run/@mlc-ai/web-llm@0.2.79';
      const mod = (await import(/* @vite-ignore */ webllmUrl)) as {
        CreateMLCEngine?: (
          modelId: string,
          opts?: {
            initProgressCallback?: (report: { progress?: number; text?: string }) => void;
          }
        ) => Promise<WebLLMEngineLike>;
      };

      if (typeof mod?.CreateMLCEngine !== 'function') {
        return { ok: false, errorReason: 'WebLLM モジュールの読み込みに失敗しました' };
      }

      cachedWebLLMEngine = await mod.CreateMLCEngine(targetModel, {
        initProgressCallback: (report) => {
          const pct = Math.round((report.progress || 0) * 100);
          ctx.onStatus?.({
            tierId: 'webllm',
            label: 'WebLLM',
            detail: report.text || `モデルをダウンロード中... ${pct}%`,
            progress: pct,
          });
        },
      });
      cachedWebLLMModelId = targetModel;
    }

    ctx.onStatus?.({
      tierId: 'webllm',
      label: 'WebLLM',
      detail: 'WebGPU で推論中...',
      progress: 100,
    });

    const streamOrRes = await cachedWebLLMEngine.chat.completions.create({
      messages: [
        { role: 'system', content: ctx.systemPrompt },
        ...ctx.messages.slice(-10),
      ],
      stream: true,
    });

    if (streamOrRes && typeof streamOrRes === 'object' && Symbol.asyncIterator in streamOrRes) {
      let acc = '';
      for await (const chunk of streamOrRes as AsyncIterable<{ choices?: Array<{ delta?: { content?: string } }> }>) {
        const delta = chunk.choices?.[0]?.delta?.content || '';
        if (delta) {
          acc += delta;
          ctx.onChunk?.(delta, acc);
        }
      }
      if (!acc.trim()) return { ok: false, errorReason: 'Empty WebLLM output' };
      return {
        ok: true,
        response: {
          reply: acc.trim(),
          model: targetModel,
          routeId: 'webllm',
          routeLabel: 'WebLLM',
        },
      };
    }

    const single = (streamOrRes as { choices?: Array<{ message?: { content?: string } }> })?.choices?.[0]?.message?.content?.trim() || '';
    if (!single) return { ok: false, errorReason: 'Empty WebLLM output' };
    ctx.onChunk?.(single, single);
    return {
      ok: true,
      response: {
        reply: single,
        model: targetModel,
        routeId: 'webllm',
        routeLabel: 'WebLLM',
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'WebLLM execution failed';
    return { ok: false, errorReason: `WebLLM 失敗: ${msg}` };
  }
}

/* ============================================================================
   Adapter Dispatcher & Unified 9-Tier Request Orchestrator
   ============================================================================ */
async function executeTier(tierId: AITierId, ctx: AdapterContext): Promise<AdapterResult> {
  switch (tierId) {
    case 'byok':
      return runTierByok(ctx);
    case 'backend-gemini':
      return runTierBackendGemini(ctx);
    case 'g4f':
      return runTierG4f(ctx);
    case 'llm7':
      return runTierLLM7(ctx);
    case 'pollinations':
      return runTierPollinations(ctx);
    case 'kilo-ovh':
      return runTierKiloOvh(ctx);
    case 'openrouter-backend':
      return runTierOpenRouterBackend(ctx);
    case 'puter':
      return runTierPuter(ctx);
    case 'gemini-nano':
      return runTierGeminiNano(ctx);
    case 'webllm':
      return runTierWebLLM(ctx);
  }
}

function resolveTierQueueForSelection(
  selection: AIModelSelectionId,
  cfg: AIProviderConfig
): { queue: AITierId[]; strictManual: boolean } {
  switch (selection) {
    case 'glassium-fast':
      return { queue: ['llm7', 'pollinations'], strictManual: true };
    case 'glassium-pro':
      return {
        queue: hasAnyBYOKKey(cfg)
          ? ['byok', 'openrouter-backend', 'backend-gemini']
          : ['openrouter-backend', 'backend-gemini'],
        strictManual: true,
      };
    case 'openrouter-free':
      return {
        queue: cfg.openrouterKey.trim() ? ['byok'] : ['openrouter-backend'],
        strictManual: true,
      };
    case 'llm7':
      return { queue: ['llm7'], strictManual: true };
    case 'pollinations':
      return { queue: ['pollinations'], strictManual: true };
    case 'kilo-ovh':
      return { queue: ['kilo-ovh'], strictManual: true };
    case 'g4f':
      return { queue: ['g4f'], strictManual: true };
    case 'puter':
      return { queue: ['puter'], strictManual: true };
    case 'byok':
      return { queue: ['byok'], strictManual: true };
    case 'gemini-nano':
      return { queue: ['gemini-nano'], strictManual: true };
    case 'webllm':
      return { queue: ['webllm'], strictManual: true };
    case 'backend':
      return { queue: ['backend-gemini'], strictManual: true };
    case 'auto':
    default: {
      const enabled = cfg.tierOrder.filter((id) => cfg.enabledTiers[id] !== false);
      return { queue: enabled, strictManual: false };
    }
  }
}

function readSavedRouteModelsMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem('glasis_ai_route_models_v1');
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/**
 * Unified 9-Tier Hybrid AI Client for GlassiumOS 6.
 * Supports configurable fallback order, per-tier toggle, strict manual selection,
 * per-route concrete model ID forwarding, multimodal attachments, streaming,
 * Think Level (only on capable tiers), conversation history, and usage tracking.
 */
export async function requestAIChat(
  input: AIChatMessage[] | AIChatRequestParams | string,
  systemContextArg?: Record<string, unknown>
): Promise<AIChatResponse> {
  let messages: AIChatMessage[] = [];
  let systemContext: Record<string, unknown> | undefined = systemContextArg;
  let explicitApiKey: string | undefined;
  let selection: AIModelSelectionId = 'auto';
  let explicitModelId: string | undefined;
  let attachments: AIChatAttachment[] | undefined;
  let thinkLevel: AIThinkLevel = 'off';
  let onChunk: AIChatRequestParams['onChunk'];
  let onThinkingChunk: AIChatRequestParams['onThinkingChunk'];
  let onStatus: AIChatRequestParams['onStatus'];
  let signal: AbortSignal | undefined;

  if (typeof input === 'string') {
    messages = [{ role: 'user', content: input }];
  } else if (Array.isArray(input)) {
    messages = input;
  } else if (input && typeof input === 'object' && 'message' in input) {
    const hist: AIChatMessage[] = Array.isArray(input.history)
      ? input.history
          .map((h) => ({
            role: (h.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
            content: String(h.content ?? h.text ?? '').trim(),
          }))
          .filter((h) => h.content.length > 0)
      : [];
    const textAttachments = (input.attachments || []).filter(
      (a) => a.kind === 'text' && a.textContent
    );
    let finalUserText = String(input.message || '').trim();
    if (textAttachments.length > 0) {
      const blocks = textAttachments.map(
        (f) => `\n\n--- Attached file: ${f.name} ---\n${f.textContent}`
      );
      finalUserText = `${finalUserText}${blocks.join('')}`.trim();
    }
    messages = [...hist, { role: 'user', content: finalUserText }];
    systemContext = input.systemContext ?? systemContext;
    explicitApiKey = input.apiKey;
    selection = input.selection || 'auto';
    explicitModelId = input.modelId?.trim() || undefined;
    attachments = input.attachments;
    thinkLevel = input.thinkLevel || 'off';
    onChunk = input.onChunk;
    onThinkingChunk = input.onThinkingChunk;
    onStatus = input.onStatus;
    signal = input.signal;
  }

  const lastUserMsg = messages[messages.length - 1]?.content || '';
  const imageCount = (attachments || []).filter((a) => a.kind === 'image').length;
  const cfg = loadAIProviderConfig();

  // Map legacy Settings `provider` choice when caller didn't pass explicit selection
  if (selection === 'auto' && cfg.provider !== 'auto') {
    if (cfg.provider === 'puter') selection = 'puter';
    else if (cfg.provider === 'backend') selection = 'backend';
    else if (cfg.provider === 'gemini' || cfg.provider === 'groq' || cfg.provider === 'openrouter') {
      if (hasAnyBYOKKey(cfg)) selection = 'byok';
    }
  }

  const { queue, strictManual } = resolveTierQueueForSelection(selection, cfg);

  const ctx: AdapterContext = {
    messages,
    systemPrompt: buildSystemPrompt(systemContext),
    systemContext,
    cfg,
    selection,
    thinkLevel,
    explicitApiKey,
    explicitModelId: strictManual ? explicitModelId : undefined,
    savedRouteModels: readSavedRouteModelsMap(),
    attachments,
    onChunk,
    onThinkingChunk,
    onStatus,
    signal,
  };

  const attemptedRoutes: Array<{ route: string; reason: string }> = [];
  let sawPuterLoginRequired = false;

  for (const tierId of queue) {
    if (signal?.aborted) {
      throw new Error('Request cancelled');
    }

    const meta = AI_TIER_METADATA[tierId];

    // Skip session-dead tiers automatically in auto mode (but always attempt in strict manual mode so user sees exact error)
    if (!strictManual) {
      const deadReason = isTierMarkedDead(tierId);
      if (deadReason) {
        attemptedRoutes.push({ route: meta.shortLabel, reason: `スキップ (${deadReason})` });
        continue;
      }
      if (tierId === 'byok' && !hasAnyBYOKKey(cfg) && !explicitApiKey) {
        continue;
      }
    }

    onStatus?.({
      tierId,
      label: meta.shortLabel,
      detail: `${meta.shortLabel} へ接続中...`,
    });

    const result = await executeTier(tierId, ctx);

    if (result.ok && result.response) {
      markTierHealth(tierId, 'ok');
      const finalRes: AIChatResponse = {
        ...result.response,
        attemptedRoutes,
      };
      recordAIUsage({
        routeLabel: finalRes.routeLabel || meta.shortLabel,
        model: finalRes.model || '',
        charsDelta: lastUserMsg.length + (finalRes.reply?.length || 0),
        imagesDelta: imageCount,
      });
      return withNormalizedAction(finalRes);
    }

    if (result.markDead) {
      markTierHealth(tierId, 'dead', result.errorReason || 'Unavailable');
    }
    if (result.requiresPuterLogin) {
      sawPuterLoginRequired = true;
    }

    attemptedRoutes.push({
      route: meta.shortLabel,
      reason: result.errorReason || 'Failed',
    });
  }

  // Strict manual selection: DO NOT silently fall back to another route — report clear error!
  if (strictManual) {
    const summary = attemptedRoutes.map((r) => `${r.route}: ${r.reason}`).join(' / ');
    const err = new Error(summary || '選択した経路からの応答取得に失敗しました。') as Error & {
      requiresPuterLogin?: boolean;
      attemptedRoutes?: Array<{ route: string; reason: string }>;
    };
    err.requiresPuterLogin = sawPuterLoginRequired;
    err.attemptedRoutes = attemptedRoutes;
    throw err;
  }

  // Auto mode: only return genuine local OS helpers (commands/math/clock/editor/wikipedia).
  // Never disguise total route failure as an AI answer!
  const localRes = await generateSmartLocalFallback(lastUserMsg, attemptedRoutes);
  if (localRes) {
    localRes.requiresPuterLogin = sawPuterLoginRequired;
    recordAIUsage({
      routeLabel: localRes.routeLabel || 'ローカル',
      model: localRes.model || '',
      charsDelta: lastUserMsg.length + (localRes.reply?.length || 0),
    });
    return localRes;
  }

  const failedSummary =
    attemptedRoutes.length > 0
      ? attemptedRoutes
          .slice(0, 6)
          .map((r) => `${r.route}: ${r.reason}`)
          .join(' / ')
      : '利用可能なAI経路に接続できませんでした（オフライン、未設定、またはレート制限の可能性があります）。';

  const err = new Error(failedSummary) as Error & {
    allRoutesFailed?: boolean;
    requiresPuterLogin?: boolean;
    attemptedRoutes?: Array<{ route: string; reason: string }>;
  };
  err.allRoutesFailed = true;
  err.requiresPuterLogin = sawPuterLoginRequired;
  err.attemptedRoutes = attemptedRoutes;
  throw err;
}

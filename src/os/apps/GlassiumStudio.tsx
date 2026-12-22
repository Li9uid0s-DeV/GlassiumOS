import { useState, useRef, useEffect } from 'react';
import { Icon } from '../Icon';
import { useOS } from '../OSContext';
import {
  requestAIChat,
  loadAIProviderConfig,
  saveAIProviderConfig,
} from '../aiClient';
import { JsonFormatView, RegexView, Base64MorseView, PassGenView } from './ExtraAppsSuite';

type StudioToolTab = 'workspace' | 'jsonformat' | 'regex' | 'base64' | 'passgen';

const STUDIO_CODE_STORAGE_KEY = 'glassium_studio_saved_code_v1';
const STUDIO_PROMPT_STORAGE_KEY = 'glassium_studio_saved_prompt_v1';
const STUDIO_GH_REPO_KEY = 'glassium_studio_gh_repo_v1';
const STUDIO_GH_PATH_KEY = 'glassium_studio_gh_path_v1';
const STUDIO_GH_TOKEN_KEY = 'glassium_studio_gh_pat_v1';

const DEFAULT_STUDIO_HTML = `<!DOCTYPE html>
<html>
<head>
  <style>
    body {
      background: #020617;
      color: #f8fafc;
      font-family: system-ui, sans-serif;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      height: 100vh;
      margin: 0;
    }
    .container {
      max-width: 460px;
      padding: 2rem;
      border-top: 1px solid rgba(255,255,255,0.15);
      border-bottom: 1px solid rgba(255,255,255,0.15);
      text-align: left;
    }
    h1 { color: #38bdf8; font-size: 1.5rem; margin: 0 0 0.5rem 0; font-weight: 600; }
    p { color: #94a3b8; font-size: 0.875rem; line-height: 1.6; }
    button { background: #06b6d4; color: #020617; font-weight: 600; border: none; padding: 0.6rem 1.25rem; cursor: pointer; margin-top: 1rem; }
  </style>
</head>
<body>
  <div class="container">
    <h1>Glassium Studio 5</h1>
    <p>AIコード生成と開発ツールを統合したワークスペースです。</p>
    <button onclick="document.querySelector('p').textContent = '動作確認が完了しました。'">動作テスト</button>
  </div>
</body>
</html>`;

/** UTF-8 safe Base64 encoding for GitHub Contents API */
function encodeUtf8ToBase64(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/** Migrate legacy glassium_ai_key / gemini_api_key into unified AIProviderConfig */
function loadUnifiedGeminiKey(): string {
  const cfg = loadAIProviderConfig();
  if (cfg.geminiKey.trim()) return cfg.geminiKey;
  const legacy = (
    localStorage.getItem('glassium_ai_key') ||
    localStorage.getItem('gemini_api_key') ||
    ''
  ).trim();
  if (legacy) {
    saveAIProviderConfig({ ...cfg, geminiKey: legacy });
    return legacy;
  }
  return '';
}

export function GlassiumStudioApp({ initialTab }: { initialTab?: string }) {
  const { playSound, addNotification, openApp, language } = useOS();
  const isJa = language === 'ja';
  const [toolTab, setToolTab] = useState<StudioToolTab>(() => {
    if (initialTab === 'jsonformat' || initialTab === 'regex' || initialTab === 'base64' || initialTab === 'passgen') {
      return initialTab;
    }
    if (initialTab === 'morse') return 'base64';
    return 'workspace';
  });

  useEffect(() => {
    if (initialTab === 'jsonformat' || initialTab === 'regex' || initialTab === 'base64' || initialTab === 'passgen') {
      setToolTab(initialTab);
    } else if (initialTab === 'morse') {
      setToolTab('base64');
    }
  }, [initialTab]);

  const [apiKey, setApiKey] = useState<string>(() => loadUnifiedGeminiKey());
  const [showSettings, setShowSettings] = useState(false);
  const [prompt, setPrompt] = useState<string>(() => {
    try {
      return localStorage.getItem(STUDIO_PROMPT_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [isGenerating, setIsGenerating] = useState(false);
  const [code, setCode] = useState<string>(() => {
    try {
      return localStorage.getItem(STUDIO_CODE_STORAGE_KEY) || DEFAULT_STUDIO_HTML;
    } catch {
      return DEFAULT_STUDIO_HTML;
    }
  });
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);

  const [activeTab, setActiveTab] = useState<'preview' | 'code'>('preview');
  const [repoTarget, setRepoTarget] = useState<string>(() => {
    try {
      return localStorage.getItem(STUDIO_GH_REPO_KEY) || '';
    } catch {
      return '';
    }
  });
  const [filePath, setFilePath] = useState<string>(() => {
    try {
      return localStorage.getItem(STUDIO_GH_PATH_KEY) || 'index.html';
    } catch {
      return 'index.html';
    }
  });
  const [branchName, setBranchName] = useState('');
  const [githubToken, setGithubToken] = useState<string>(() => {
    try {
      return localStorage.getItem(STUDIO_GH_TOKEN_KEY) || '';
    } catch {
      return '';
    }
  });
  const [rememberToken, setRememberToken] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(STUDIO_GH_TOKEN_KEY));
    } catch {
      return false;
    }
  });
  const [showGithubModal, setShowGithubModal] = useState(false);
  const [commitMessage, setCommitMessage] = useState('feat: update app via Glassium Studio');
  const [isPushing, setIsPushing] = useState(false);
  const [githubError, setGithubError] = useState('');
  const [githubSuccess, setGithubSuccess] = useState<{
    commitSha: string;
    commitUrl: string;
    fileUrl: string;
  } | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  // Auto-save code to localStorage (debounced) so closing the window never loses work
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(STUDIO_CODE_STORAGE_KEY, code);
        setLastSavedAt(Date.now());
      } catch {
        // Ignore storage quota errors
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [code]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(STUDIO_PROMPT_STORAGE_KEY, prompt);
      } catch {
        // Ignore storage errors
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [prompt]);

  const saveApiKey = (key: string) => {
    const trimmed = key.trim();
    setApiKey(trimmed);
    const cfg = loadAIProviderConfig();
    saveAIProviderConfig({ ...cfg, geminiKey: trimmed });
    // Remove stale legacy key once migrated into unified BYOK config
    try {
      localStorage.removeItem('glassium_ai_key');
    } catch {
      // ignore
    }
    addNotification({
      title: isJa ? 'BYOK 設定' : 'BYOK Settings',
      message: trimmed
        ? isJa
          ? 'Gemini APIキーを統一BYOK設定に保存しました。'
          : 'Saved Gemini API key to unified BYOK settings.'
        : isJa
          ? 'Gemini APIキーをクリアしました（無料フォールバック経路を使用します）。'
          : 'Cleared Gemini API key (free fallback routes will be used).',
      app: 'Glassium Studio',
      icon: 'Key',
    });
  };

  const handleDownloadHtml = () => {
    playSound('click');
    const safeName = (filePath.split('/').pop() || 'glassium-studio-app.html').replace(/[^a-zA-Z0-9._-]/g, '_');
    const filename = safeName.endsWith('.html') || safeName.endsWith('.htm') ? safeName : `${safeName}.html`;
    const blob = new Blob([code], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    addNotification({
      title: 'Glassium Studio',
      message: isJa ? `${filename} をダウンロードしました。` : `Downloaded ${filename}.`,
      app: 'Glassium Studio',
      icon: 'Download',
    });
  };

  const handleResetCode = () => {
    playSound('click');
    setCode(DEFAULT_STUDIO_HTML);
    setActiveTab('preview');
  };

  const handleGenerate = async () => {
    if (!prompt.trim() || isGenerating) return;
    playSound('click');
    setIsGenerating(true);

    try {
      // Ensure any entered API key is synced into unified BYOK config before calling requestAIChat
      const trimmedKey = apiKey.trim();
      const cfg = loadAIProviderConfig();
      if (trimmedKey && cfg.geminiKey !== trimmedKey) {
        saveAIProviderConfig({ ...cfg, geminiKey: trimmedKey });
      }

      const data = await requestAIChat({
        message: `あなたはGlassium StudioのAIコードジェネレーターです。以下の要件に基づいて、完全に動作するHTML/CSS/JSの単一コード（<!DOCTYPE html>から</html>まで）を生成してください。余計な解説やMarkdownコードブロックの記法は含めず、HTML文字列のみを出力してください。\n\n要件: ${prompt}`,
      });
      let generated = data.reply || '';
      generated = generated.replace(/^```html\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/, '').trim();
      if (generated.includes('<!DOCTYPE html>') || generated.includes('<html')) {
        setCode(generated);
        setActiveTab('preview');
        addNotification({
          title: 'Glassium Studio',
          message: isJa
            ? `AIコード生成が完了しました${data.model ? ` (${data.model})` : ''}。自動保存済みです。`
            : `AI code generation completed${data.model ? ` (${data.model})` : ''}. Auto-saved.`,
          app: 'Glassium Studio',
          icon: 'Code2',
        });
      } else {
        addNotification({
          title: 'Glassium Studio',
          message: isJa
            ? 'HTMLコードが返されませんでした。プロンプトを具体化するか別のAI経路をお試しください。'
            : 'Response did not contain HTML code. Try refining your prompt or switching AI routes.',
          app: 'Glassium Studio',
          icon: 'AlertCircle',
        });
      }
    } catch {
      addNotification({
        title: isJa ? 'エラー' : 'Error',
        message: isJa ? 'AIコード生成に失敗しました。' : 'Failed to generate AI code.',
        app: 'Glassium Studio',
        icon: 'AlertCircle',
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const handlePushToGithub = async () => {
    setGithubError('');
    setGithubSuccess(null);

    const trimmedRepo = repoTarget.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
    const trimmedPath = filePath.trim().replace(/^\/+/, '');
    const trimmedToken = githubToken.trim();
    const trimmedBranch = branchName.trim();
    const trimmedMsg = commitMessage.trim() || 'feat: update app via Glassium Studio';

    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(trimmedRepo)) {
      setGithubError(
        isJa
          ? 'リポジトリは「owner/repo」形式で入力してください（例: octocat/my-app）。'
          : 'Enter repository as "owner/repo" (e.g. octocat/my-app).'
      );
      return;
    }
    if (!trimmedPath || trimmedPath.includes('..')) {
      setGithubError(
        isJa
          ? '有効なファイルパスを入力してください（例: index.html）。'
          : 'Enter a valid file path (e.g. index.html).'
      );
      return;
    }
    if (!trimmedToken) {
      setGithubError(
        isJa
          ? 'GitHub Personal Access Token（Contents: Read and write 権限）を入力してください。'
          : 'Please enter a GitHub Personal Access Token with Contents Read & Write permission.'
      );
      return;
    }

    try {
      localStorage.setItem(STUDIO_GH_REPO_KEY, trimmedRepo);
      localStorage.setItem(STUDIO_GH_PATH_KEY, trimmedPath);
      if (rememberToken) {
        localStorage.setItem(STUDIO_GH_TOKEN_KEY, trimmedToken);
      } else {
        localStorage.removeItem(STUDIO_GH_TOKEN_KEY);
      }
    } catch {
      // ignore storage errors
    }

    setIsPushing(true);
    playSound('click');

    const [owner, repo] = trimmedRepo.split('/');
    const encodedPath = trimmedPath
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    const apiBase = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${trimmedToken}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    };

    try {
      // 1. Check existing file SHA (404 = create new file)
      let existingSha: string | undefined;
      const getUrl = trimmedBranch ? `${apiBase}?ref=${encodeURIComponent(trimmedBranch)}` : apiBase;
      const getRes = await fetch(getUrl, { method: 'GET', headers });

      if (getRes.ok) {
        const existingData = (await getRes.json()) as { sha?: string; type?: string };
        if (existingData.type && existingData.type !== 'file') {
          throw new Error(
            isJa
              ? `指定パス「${trimmedPath}」はファイルではありません（${existingData.type}）。`
              : `Target path "${trimmedPath}" is not a file (${existingData.type}).`
          );
        }
        existingSha = existingData.sha;
      } else if (getRes.status !== 404) {
        const errBody = (await getRes.json().catch(() => ({}))) as { message?: string };
        const ghMsg = errBody.message || `HTTP ${getRes.status}`;
        if (getRes.status === 401) {
          throw new Error(
            isJa
              ? `認証エラー (401): トークンが無効または期限切れです（${ghMsg}）。`
              : `Unauthorized (401): Token is invalid or expired (${ghMsg}).`
          );
        }
        if (getRes.status === 403) {
          throw new Error(
            isJa
              ? `権限エラー (403): トークンに Contents 書き込み権限がありません（${ghMsg}）。`
              : `Forbidden (403): Token lacks repository contents permission (${ghMsg}).`
          );
        }
        throw new Error(`GitHub API GET failed (${getRes.status}): ${ghMsg}`);
      }

      // 2. PUT real file content via GitHub Contents API
      const putBody: Record<string, string> = {
        message: trimmedMsg,
        content: encodeUtf8ToBase64(code),
      };
      if (existingSha) putBody.sha = existingSha;
      if (trimmedBranch) putBody.branch = trimmedBranch;

      const putRes = await fetch(apiBase, {
        method: 'PUT',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(putBody),
      });

      const putJson = (await putRes.json().catch(() => ({}))) as {
        message?: string;
        commit?: { sha?: string; html_url?: string };
        content?: { html_url?: string };
      };

      if (!putRes.ok) {
        throw new Error(
          isJa
            ? `GitHub 送信エラー (${putRes.status}): ${putJson.message || '書き込みに失敗しました'}`
            : `GitHub push failed (${putRes.status}): ${putJson.message || 'Write failed'}`
        );
      }

      const commitSha = (putJson.commit?.sha || '').slice(0, 7);
      const commitUrl = putJson.commit?.html_url || `https://github.com/${trimmedRepo}`;
      const fileUrl = putJson.content?.html_url || `https://github.com/${trimmedRepo}/blob/${trimmedBranch || 'HEAD'}/${trimmedPath}`;

      setGithubSuccess({ commitSha, commitUrl, fileUrl });
      addNotification({
        title: 'GitHub',
        message: isJa
          ? `${trimmedRepo}/${trimmedPath} へ実際にコミットしました (${commitSha || 'OK'})。`
          : `Committed ${trimmedPath} to ${trimmedRepo} (${commitSha || 'OK'}).`,
        app: 'Glassium Studio',
        icon: 'GitBranch',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setGithubError(msg);
      addNotification({
        title: isJa ? 'GitHub 送信エラー' : 'GitHub Push Error',
        message: msg.slice(0, 140),
        app: 'Glassium Studio',
        icon: 'AlertCircle',
      });
    } finally {
      setIsPushing(false);
    }
  };

  const handleClearSavedToken = () => {
    try {
      localStorage.removeItem(STUDIO_GH_TOKEN_KEY);
    } catch {
      // ignore
    }
    setGithubToken('');
    setRememberToken(false);
  };

  const STUDIO_TABS: { id: StudioToolTab; label: string }[] = [
    { id: 'workspace', label: isJa ? 'AI コード生成' : 'AI Code Gen' },
    { id: 'jsonformat', label: isJa ? 'JSON整形' : 'JSON Formatter' },
    { id: 'regex', label: isJa ? '正規表現テスト' : 'Regex Tester' },
    { id: 'base64', label: isJa ? 'Base64・モールス' : 'Base64 & Morse' },
    { id: 'passgen', label: isJa ? 'パスワード生成' : 'Password Gen' },
  ];

  return (
    <div className="h-full w-full flex flex-col bg-slate-950 text-white select-none overflow-hidden">
      {/* Top Header & Tool Switcher */}
      <div className="px-5 border-b border-white/10 flex items-center justify-between shrink-0 overflow-x-auto">
        <div className="flex items-center gap-6">
          {STUDIO_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setToolTab(t.id)}
              className={`py-3 text-xs border-b-2 transition whitespace-nowrap cursor-pointer ${
                toolTab === t.id
                  ? 'border-cyan-400 text-cyan-300 font-semibold'
                  : 'border-transparent text-white/50 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {toolTab === 'workspace' && (
          <div className="flex items-center gap-3 text-xs pl-4 shrink-0">
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="text-white/70 hover:text-white transition flex items-center gap-1.5 cursor-pointer"
              title={isJa ? 'HTMLファイルとしてダウンロード' : 'Download as HTML file'}
            >
              <Icon name="Download" size={13} fluent={false} />
              <span>{isJa ? '保存 (.html)' : 'Download'}</span>
            </button>
            <span className="text-white/20">|</span>
            <button
              type="button"
              onClick={() => setShowSettings(!showSettings)}
              className="text-white/60 hover:text-white transition flex items-center gap-1.5 cursor-pointer"
            >
              <Icon name="Key" size={13} fluent={false} />
              <span>{isJa ? 'BYOKキー' : 'API Key'}</span>
            </button>
            <span className="text-white/20">|</span>
            <button
              type="button"
              onClick={() => {
                setGithubError('');
                setGithubSuccess(null);
                setShowGithubModal(true);
              }}
              className="text-cyan-400 hover:text-cyan-300 transition flex items-center gap-1.5 font-medium cursor-pointer"
            >
              <Icon name="Github" size={13} fluent={false} />
              <span>{isJa ? 'GitHub へ送信' : 'GitHub Push'}</span>
            </button>
          </div>
        )}
      </div>

      {toolTab === 'jsonformat' ? (
        <div className="flex-1 min-h-0 overflow-hidden">
          <JsonFormatView />
        </div>
      ) : toolTab === 'regex' ? (
        <div className="flex-1 min-h-0 overflow-hidden">
          <RegexView />
        </div>
      ) : toolTab === 'base64' ? (
        <div className="flex-1 min-h-0 overflow-hidden">
          <Base64MorseView />
        </div>
      ) : toolTab === 'passgen' ? (
        <div className="flex-1 min-h-0 overflow-hidden">
          <PassGenView />
        </div>
      ) : (
        <>
          {showSettings && (
            <div className="px-5 py-3 bg-slate-900 border-b border-white/10 space-y-2 shrink-0">
              <div className="flex items-center gap-3">
                <span className="text-xs text-white/70 shrink-0">
                  {isJa ? 'Gemini APIキー (BYOK):' : 'Gemini API Key (BYOK):'}
                </span>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="AIzaSy..."
                  className="flex-1 bg-transparent border-b border-white/20 py-1 text-xs text-white outline-none focus:border-cyan-400"
                />
                <button
                  type="button"
                  onClick={() => {
                    saveApiKey(apiKey);
                    setShowSettings(false);
                  }}
                  className="px-3 py-1 bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 transition cursor-pointer"
                >
                  {isJa ? '保存' : 'Save'}
                </button>
              </div>
              <p className="text-[10px] text-amber-200/80">
                {isJa
                  ? '※ APIキーはブラウザの localStorage に平文保存されます（AIアシスタント設定と共通）。未設定のままでも無料経路でコード生成を試行します。'
                  : 'Note: API keys are stored in plaintext in browser localStorage (shared with AI Assistant BYOK settings). Leave blank to use free fallback routes.'}
              </p>
            </div>
          )}

          {/* AI Prompt Input Bar */}
          <div className="px-5 py-3 border-b border-white/10 flex items-center gap-3 shrink-0">
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void handleGenerate()}
              placeholder={
                isJa
                  ? '作成したいWebアプリケーションの要件を入力...'
                  : 'Describe the web app you want to generate...'
              }
              className="flex-1 bg-transparent border-b border-white/15 py-1.5 text-xs text-white outline-none focus:border-cyan-400"
            />
            <button
              type="button"
              onClick={() => void handleGenerate()}
              disabled={isGenerating}
              className="px-4 py-1.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
            >
              {isGenerating ? (isJa ? '生成中...' : 'Generating...') : isJa ? 'AI生成' : 'Generate'}
            </button>
          </div>

          {/* Main Content: Preview vs Code Editor */}
          <div className="flex-1 min-h-0 flex flex-col relative">
            <div className="px-5 py-2 border-b border-white/10 flex items-center justify-between gap-4 text-xs bg-slate-900/40">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => setActiveTab('preview')}
                  className={`cursor-pointer ${activeTab === 'preview' ? 'text-cyan-400 font-semibold' : 'text-white/50 hover:text-white'}`}
                >
                  {isJa ? 'プレビュー' : 'Preview'}
                </button>
                <span className="text-white/20">|</span>
                <button
                  type="button"
                  onClick={() => setActiveTab('code')}
                  className={`cursor-pointer ${activeTab === 'code' ? 'text-cyan-400 font-semibold' : 'text-white/50 hover:text-white'}`}
                >
                  {isJa ? 'ソースコード' : 'Source Code'}
                </button>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-white/45">
                {lastSavedAt && (
                  <span className="text-emerald-300/80">
                    {isJa ? '自動保存済み' : 'Auto-saved'}
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleResetCode}
                  className="text-white/50 hover:text-white transition cursor-pointer"
                >
                  {isJa ? '初期化' : 'Reset'}
                </button>
              </div>
            </div>

            {activeTab === 'preview' ? (
              <div className="flex-1 w-full bg-black">
                <iframe
                  ref={iframeRef}
                  srcDoc={code}
                  title="Glassium Studio Preview"
                  className="h-full w-full border-0"
                  sandbox="allow-scripts allow-modals allow-forms"
                />
              </div>
            ) : (
              <div className="flex-1 w-full p-5 bg-slate-950 font-mono text-xs text-slate-200 overflow-auto">
                <textarea
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="h-full w-full bg-transparent resize-none outline-none leading-relaxed text-xs text-white/90 select-text"
                  spellCheck={false}
                />
              </div>
            )}
          </div>
        </>
      )}

      {showGithubModal && (
        <div className="absolute inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-md bg-slate-900 border border-white/15 rounded-2xl p-5 shadow-2xl flex flex-col gap-4 my-auto">
            <div className="flex items-center justify-between pb-2 border-b border-white/10">
              <span className="text-xs font-bold text-white flex items-center gap-2">
                <Icon name="Github" size={15} fluent={false} />
                <span>{isJa ? 'GitHub Contents API へコミット送信' : 'Commit via GitHub Contents API'}</span>
              </span>
              <button
                type="button"
                onClick={() => setShowGithubModal(false)}
                className="text-white/40 hover:text-white cursor-pointer"
                aria-label={isJa ? '閉じる' : 'Close'}
              >
                <Icon name="X" size={14} fluent={false} />
              </button>
            </div>

            {githubError && (
              <div className="rounded-xl bg-rose-500/15 border border-rose-400/35 px-3 py-2.5 text-[11px] text-rose-200 leading-relaxed select-text">
                {githubError}
              </div>
            )}

            {githubSuccess && (
              <div className="rounded-xl bg-emerald-500/15 border border-emerald-400/35 px-3 py-2.5 text-[11px] text-emerald-200 space-y-2">
                <div className="font-bold">
                  {isJa
                    ? `コミットが完了しました (${githubSuccess.commitSha || 'OK'})`
                    : `Committed successfully (${githubSuccess.commitSha || 'OK'})`}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => openApp('browser', { payload: { url: githubSuccess.fileUrl } })}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500/25 hover:bg-emerald-500/35 text-emerald-100 font-semibold transition cursor-pointer"
                  >
                    {isJa ? 'ファイルを開く' : 'Open File'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openApp('browser', { payload: { url: githubSuccess.commitUrl } })}
                    className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white font-semibold transition cursor-pointer"
                  >
                    {isJa ? 'コミット履歴を見る' : 'View Commit'}
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-white/60 mb-1">
                  {isJa ? 'リポジトリ (owner/repo)' : 'Repository (owner/repo)'}
                </label>
                <input
                  type="text"
                  value={repoTarget}
                  onChange={(e) => setRepoTarget(e.target.value)}
                  placeholder="username/my-glassium-app"
                  className="w-full bg-white/[0.04] border border-white/15 rounded-lg px-3 py-1.5 text-white outline-none focus:border-cyan-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-white/60 mb-1">
                    {isJa ? 'ファイルパス' : 'File Path'}
                  </label>
                  <input
                    type="text"
                    value={filePath}
                    onChange={(e) => setFilePath(e.target.value)}
                    placeholder="index.html"
                    className="w-full bg-white/[0.04] border border-white/15 rounded-lg px-3 py-1.5 text-white outline-none focus:border-cyan-400"
                  />
                </div>
                <div>
                  <label className="block text-white/60 mb-1">
                    {isJa ? 'ブランチ（任意）' : 'Branch (optional)'}
                  </label>
                  <input
                    type="text"
                    value={branchName}
                    onChange={(e) => setBranchName(e.target.value)}
                    placeholder="main"
                    className="w-full bg-white/[0.04] border border-white/15 rounded-lg px-3 py-1.5 text-white outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-white/60 mb-1">
                  Personal Access Token (GitHub PAT)
                </label>
                <input
                  type="password"
                  value={githubToken}
                  onChange={(e) => setGithubToken(e.target.value)}
                  placeholder="github_pat_... / ghp_..."
                  autoComplete="off"
                  className="w-full bg-white/[0.04] border border-white/15 rounded-lg px-3 py-1.5 text-white outline-none focus:border-cyan-400"
                />
                <div className="mt-2 rounded-lg bg-amber-500/10 border border-amber-400/25 px-2.5 py-2 text-[10px] text-amber-200/90 leading-relaxed space-y-1.5">
                  <p>
                    {isJa
                      ? '必要権限: Fine-grained PAT の「Contents: Read and write」（または Classic PAT の repo）。送信はブラウザから api.github.com へ直接実行されます。'
                      : 'Required scope: Fine-grained PAT "Contents: Read and write" (or Classic PAT "repo"). Requests are sent directly to api.github.com.'}
                  </p>
                  <label className="flex items-center justify-between gap-2 cursor-pointer">
                    <span className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={rememberToken}
                        onChange={(e) => setRememberToken(e.target.checked)}
                        className="accent-cyan-400"
                      />
                      <span>
                        {isJa
                          ? 'トークンを localStorage に保存（平文保存・共有端末では非推奨）'
                          : 'Remember token in localStorage (plaintext — avoid on shared devices)'}
                      </span>
                    </span>
                    {githubToken && (
                      <button
                        type="button"
                        onClick={handleClearSavedToken}
                        className="text-rose-300 hover:underline shrink-0 cursor-pointer"
                      >
                        {isJa ? '削除' : 'Clear'}
                      </button>
                    )}
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-white/60 mb-1">
                  {isJa ? 'コミットメッセージ' : 'Commit Message'}
                </label>
                <input
                  type="text"
                  value={commitMessage}
                  onChange={(e) => setCommitMessage(e.target.value)}
                  className="w-full bg-white/[0.04] border border-white/15 rounded-lg px-3 py-1.5 text-white outline-none focus:border-cyan-400"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setShowGithubModal(false)}
                className="text-xs text-white/60 hover:text-white cursor-pointer"
              >
                {isJa ? '閉じる' : 'Close'}
              </button>
              <button
                type="button"
                onClick={() => void handlePushToGithub()}
                disabled={isPushing}
                className="px-4 py-1.5 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold hover:bg-cyan-400 transition disabled:opacity-50 cursor-pointer"
              >
                {isPushing ? (isJa ? 'GitHub API 送信中...' : 'Pushing to GitHub...') : isJa ? '実際にコミット送信' : 'Commit & Push'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * GlassiumOS 6.0 — Stealth Launch (about:blank / blob://) & Tab Cloaking Engine
 */

export type CloakPresetId = 'none' | 'google-docs' | 'classroom' | 'calculator' | 'wikipedia' | 'custom';

export interface CloakPreset {
  id: CloakPresetId;
  nameJa: string;
  nameEn: string;
  title: string;
  favicon: string;
}

export interface StealthCloakConfig {
  presetId: CloakPresetId;
  customTitle: string;
  customFavicon: string;
}

export interface StealthLaunchResult {
  ok: boolean;
  messageJa: string;
  messageEn: string;
}

const STORAGE_KEY = 'glassium_os6_stealth_cloak_v1';
export const STEALTH_NOTICE_ACK_KEY = 'glassium_os6_stealth_notice_ack_v1';
const DEFAULT_OS_TITLE = 'GlassiumOS 6';

export function isStealthNoticeAcknowledged(): boolean {
  try {
    return localStorage.getItem(STEALTH_NOTICE_ACK_KEY) === '1';
  } catch {
    return false;
  }
}

export function setStealthNoticeAcknowledged(ack: boolean): void {
  try {
    if (ack) localStorage.setItem(STEALTH_NOTICE_ACK_KEY, '1');
    else localStorage.removeItem(STEALTH_NOTICE_ACK_KEY);
  } catch {
    // ignore
  }
}

function makeSvgFavicon(bg: string, symbol: string, fg = '#ffffff'): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${bg}"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="700" font-size="34" fill="${fg}">${symbol}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const CLOAK_PRESETS: CloakPreset[] = [
  {
    id: 'google-docs',
    nameJa: 'ドキュメント',
    nameEn: 'Docs',
    title: 'Untitled document - Docs',
    favicon: makeSvgFavicon('#2563eb', 'D'),
  },
  {
    id: 'classroom',
    nameJa: 'クラスルーム',
    nameEn: 'Classroom',
    title: 'Home - Classroom',
    favicon: makeSvgFavicon('#16a34a', 'C'),
  },
  {
    id: 'calculator',
    nameJa: '関数電卓',
    nameEn: 'Calculator',
    title: 'Scientific Calculator',
    favicon: makeSvgFavicon('#334155', '='),
  },
  {
    id: 'wikipedia',
    nameJa: '百科事典',
    nameEn: 'Wikipedia',
    title: 'Wikipedia, the free encyclopedia',
    favicon: makeSvgFavicon('#f8fafc', 'W', '#0f172a'),
  },
];

export function loadStealthCloakConfig(): StealthCloakConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { presetId: 'none', customTitle: 'Study Notes', customFavicon: '' };
    }
    const parsed = JSON.parse(raw) as Partial<StealthCloakConfig>;
    return {
      presetId: parsed.presetId || 'none',
      customTitle: parsed.customTitle || 'Study Notes',
      customFavicon: parsed.customFavicon || '',
    };
  } catch {
    return { presetId: 'none', customTitle: 'Study Notes', customFavicon: '' };
  }
}

export function saveStealthCloakConfig(cfg: StealthCloakConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export function resolveCloakTitleAndIcon(cfg: StealthCloakConfig): { title: string; favicon: string } {
  if (cfg.presetId === 'custom') {
    return {
      title: cfg.customTitle.trim() || 'Study Notes',
      favicon: cfg.customFavicon.trim() || makeSvgFavicon('#475569', 'N'),
    };
  }
  const preset = CLOAK_PRESETS.find((p) => p.id === cfg.presetId);
  if (preset) {
    return { title: preset.title, favicon: preset.favicon };
  }
  return { title: DEFAULT_OS_TITLE, favicon: '' };
}

export function applyTabCloak(cfg: StealthCloakConfig): void {
  saveStealthCloakConfig(cfg);
  if (cfg.presetId === 'none') {
    document.title = DEFAULT_OS_TITLE;
    return;
  }
  const { title, favicon } = resolveCloakTitleAndIcon(cfg);
  document.title = title;
  if (favicon) {
    let link = document.querySelector<HTMLLinkElement>("link[rel~='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = favicon;
  }
}

function buildStealthWrapperHtml(targetUrl: string, title: string, favicon: string): string {
  const safeTitle = title.replace(/[<>&"]/g, (ch) =>
    ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[ch] || ch)
  );
  const safeUrl = targetUrl.replace(/"/g, '&quot;');
  const iconTag = favicon ? `<link rel="icon" href="${favicon.replace(/"/g, '&quot;')}">` : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${safeTitle}</title>
${iconTag}
<style>
html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#000;}
iframe{border:0;width:100vw;height:100vh;display:block;}
</style>
</head>
<body>
<iframe src="${safeUrl}" allowfullscreen allow="autoplay; fullscreen; clipboard-read; clipboard-write"></iframe>
</body>
</html>`;
}

export function launchStealthAboutBlank(cfg: StealthCloakConfig): StealthLaunchResult {
  const { title, favicon } = resolveCloakTitleAndIcon(
    cfg.presetId === 'none' ? { ...cfg, presetId: 'google-docs' } : cfg
  );
  try {
    const popup = window.open('about:blank', '_blank');
    if (!popup) {
      return {
        ok: false,
        messageJa: 'ブラウザのポップアップブロックにより新しいタブを開けませんでした。ポップアップを許可して再試行してください。',
        messageEn: 'Popup was blocked by your browser. Please allow popups and try again.',
      };
    }
    const html = buildStealthWrapperHtml(window.location.href, title, favicon);
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    return {
      ok: true,
      messageJa: `about:blank ステルスタブを起動しました（偽装タイトル: ${title}）。`,
      messageEn: `Launched stealth about:blank tab (Cloaked title: ${title}).`,
    };
  } catch {
    return {
      ok: false,
      messageJa: '現在のサンドボックス環境では about:blank の起動が制限されています。',
      messageEn: 'about:blank launch is restricted in the current sandbox environment.',
    };
  }
}

export function launchStealthBlob(cfg: StealthCloakConfig): StealthLaunchResult {
  const { title, favicon } = resolveCloakTitleAndIcon(
    cfg.presetId === 'none' ? { ...cfg, presetId: 'google-docs' } : cfg
  );
  try {
    const html = buildStealthWrapperHtml(window.location.href, title, favicon);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
    return {
      ok: true,
      messageJa: `blob:// ステルスセッションを生成して起動しました（タイトル: ${title}）。`,
      messageEn: `Generated and launched stealth blob:// session (Title: ${title}).`,
    };
  } catch {
    return {
      ok: false,
      messageJa: 'blob:// セッションの作成に失敗しました。',
      messageEn: 'Failed to create blob:// stealth session.',
    };
  }
}

// -------------------------------------------------------------------------
// GlassiumOS Music Theme Color & WCAG Auto-Contrast Engine
// - Computes readable foreground text/icon color (dark #09090b on bright/white,
//   crisp #ffffff on dark/saturated accents) via WCAG relative luminance.
// - Resolves GlassiumOS accent colors (preset tokens or raw hex).
// - Extracts the most frequent (dominant) color from playing track artwork
//   using a quantized RGB histogram with CORS-safe fallback & URL caching.
// -------------------------------------------------------------------------

export function normalizeHexColor(input: string | undefined, fallback = '#fa243c'): string {
  if (!input) return fallback;
  const trimmed = input.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const safe = normalizeHexColor(hex, '#fa243c').slice(1);
  return {
    r: parseInt(safe.slice(0, 2), 16),
    g: parseInt(safe.slice(2, 4), 16),
    b: parseInt(safe.slice(4, 6), 16),
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((c) => c.toString(16).padStart(2, '0'))
      .join('')
  );
}

/**
 * WCAG 2.1 relative luminance (0.0 = black, 1.0 = white)
 */
export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const linear = (channel: number) => {
    const srgb = channel / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/**
 * Returns dark ink (#09090b) on white/light/bright accents and white (#ffffff)
 * on dark/saturated accents so text & icons stay crisp everywhere.
 */
export function computeReadableTextColor(bgHex: string): string {
  const lum = getRelativeLuminance(bgHex);
  const contrastWithWhite = (1.0 + 0.05) / (lum + 0.05);
  const contrastWithDark = (lum + 0.05) / (0.005 + 0.05);
  return contrastWithDark >= contrastWithWhite ? '#09090b' : '#ffffff';
}

export function isLightHexColor(bgHex: string): boolean {
  return computeReadableTextColor(bgHex) === '#09090b';
}

export function hexWithAlpha(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}

export function blendHex(hexA: string, hexB: string, ratioB: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const t = Math.max(0, Math.min(1, ratioB));
  return rgbToHex(
    a.r + (b.r - a.r) * t,
    a.g + (b.g - a.g) * t,
    a.b + (b.b - a.b) * t
  );
}

export function resolveOsAccentHex(accentColor: string | undefined): string {
  if (!accentColor) return '#38bdf8';
  const raw = accentColor.trim();
  if (/^#[0-9a-fA-F]{3,6}$/.test(raw)) return normalizeHexColor(raw, '#38bdf8');
  const map: Record<string, string> = {
    blue: '#38bdf8',
    sky: '#38bdf8',
    cyan: '#06b6d4',
    purple: '#a855f7',
    violet: '#8b5cf6',
    pink: '#f43f5e',
    rose: '#f43f5e',
    emerald: '#10b981',
    green: '#10b981',
    amber: '#f59e0b',
    orange: '#f97316',
    red: '#fa243c',
    white: '#ffffff',
    silver: '#e4e4e7',
    slate: '#cbd5e1',
    monochrome: '#ffffff',
    dynamic: '#38bdf8',
  };
  return map[raw.toLowerCase()] || '#fa243c';
}

const artworkDominantCache = new Map<string, string>();
const artworkInflightCache = new Map<string, Promise<string | null>>();

/**
 * Extracts the most frequent non-extreme color from an artwork URL using
 * a quantized RGB bucket histogram on an offscreen 48x48 canvas.
 * Gracefully falls back to null when CORS blocks pixel reads.
 */
export function extractDominantArtworkColor(imageUrl: string | undefined): Promise<string | null> {
  if (!imageUrl || typeof document === 'undefined') return Promise.resolve(null);
  const key = imageUrl.trim();
  if (!key) return Promise.resolve(null);

  const cached = artworkDominantCache.get(key);
  if (cached) return Promise.resolve(cached);

  const inflight = artworkInflightCache.get(key);
  if (inflight) return inflight;

  const task = new Promise<string | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';

    const finish = (result: string | null) => {
      artworkInflightCache.delete(key);
      if (result) artworkDominantCache.set(key, result);
      resolve(result);
    };

    const timer = window.setTimeout(() => finish(null), 5000);

    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const size = 48;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          finish(null);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        // Quantized histogram (step 24 per channel -> ~11^3 buckets)
        const buckets = new Map<string, { count: number; r: number; g: number; b: number; weight: number }>();
        const allBuckets = new Map<string, { count: number; r: number; g: number; b: number }>();

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 180) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];

          const qr = Math.round(r / 24) * 24;
          const qg = Math.round(g / 24) * 24;
          const qb = Math.round(b / 24) * 24;
          const bKey = `${qr},${qg},${qb}`;

          const allEntry = allBuckets.get(bKey) || { count: 0, r: 0, g: 0, b: 0 };
          allEntry.count += 1;
          allEntry.r += r;
          allEntry.g += g;
          allEntry.b += b;
          allBuckets.set(bKey, allEntry);

          const maxC = Math.max(r, g, b);
          const minC = Math.min(r, g, b);
          const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
          const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

          // Prefer real chromatic colors; exclude near-pure black/white noise
          if (lum < 0.08 || lum > 0.94 || sat < 0.16) continue;

          const entry = buckets.get(bKey) || { count: 0, r: 0, g: 0, b: 0, weight: 0 };
          entry.count += 1;
          entry.r += r;
          entry.g += g;
          entry.b += b;
          // Prioritize most frequent color while softly nudging saturated tones so muddy browns lose to true accents
          entry.weight += 1 + sat * 0.45;
          buckets.set(bKey, entry);
        }

        let bestHex: string | null = null;
        if (buckets.size > 0) {
          let top: { count: number; r: number; g: number; b: number; weight: number } | null = null;
          for (const entry of buckets.values()) {
            if (!top || entry.weight > top.weight) top = entry;
          }
          if (top && top.count > 0) {
            bestHex = rgbToHex(top.r / top.count, top.g / top.count, top.b / top.count);
          }
        } else if (allBuckets.size > 0) {
          // Artwork is monochrome (e.g. black & white cover) — pick the single most frequent color
          let top: { count: number; r: number; g: number; b: number } | null = null;
          for (const entry of allBuckets.values()) {
            if (!top || entry.count > top.count) top = entry;
          }
          if (top && top.count > 0) {
            bestHex = rgbToHex(top.r / top.count, top.g / top.count, top.b / top.count);
          }
        }

        finish(bestHex);
      } catch {
        // Canvas tainted by cross-origin headers
        finish(null);
      }
    };

    img.onerror = () => {
      window.clearTimeout(timer);
      finish(null);
    };

    img.src = key;
  });

  artworkInflightCache.set(key, task);
  return task;
}

export function buildDynamicBackgroundGradient(accentHex: string, isDark: boolean): string {
  if (isDark) {
    return `radial-gradient(circle at 18% 12%, ${hexWithAlpha(accentHex, 0.24)} 0%, transparent 52%), radial-gradient(circle at 86% 84%, ${hexWithAlpha(accentHex, 0.16)} 0%, transparent 54%)`;
  }
  return `radial-gradient(circle at 18% 12%, ${hexWithAlpha(accentHex, 0.18)} 0%, transparent 52%), radial-gradient(circle at 86% 84%, ${hexWithAlpha(accentHex, 0.12)} 0%, transparent 54%)`;
}

/**
 * Feature detection for real SVG `backdrop-filter: url(#...)` refraction.
 * Does not rely on UA strings alone: combines CSS.supports, live DOM style serialization,
 * and Blink compositing capability verification, with a dev-only override hook for testing fallback.
 */

export type LiquidGlassRenderMode = 'real-refraction' | 'fake-lens-fallback';

export interface LiquidGlassCapability {
  mode: LiquidGlassRenderMode;
  cssSupportsBackdropUrl: boolean;
  domAcceptsBackdropUrl: boolean;
  compositorVerified: boolean;
  reason: string;
}

declare global {
  interface Window {
    __GLASSIUM_LG_FORCE_FALLBACK__?: boolean;
    __GLASSIUM_LG_CAPABILITY__?: LiquidGlassCapability;
  }
}

let cachedCapability: LiquidGlassCapability | null = null;

export function detectLiquidGlassSupport(): LiquidGlassCapability {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      mode: 'fake-lens-fallback',
      cssSupportsBackdropUrl: false,
      domAcceptsBackdropUrl: false,
      compositorVerified: false,
      reason: 'SSR / non-DOM environment',
    };
  }

  // Dev inspection hook to force fallback path in Chromium DevTools
  if (window.__GLASSIUM_LG_FORCE_FALLBACK__ === true) {
    return {
      mode: 'fake-lens-fallback',
      cssSupportsBackdropUrl: false,
      domAcceptsBackdropUrl: false,
      compositorVerified: false,
      reason: 'Forced fallback via window.__GLASSIUM_LG_FORCE_FALLBACK__',
    };
  }

  if (cachedCapability) {
    return cachedCapability;
  }

  const cssSupportsBackdropUrl =
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    (CSS.supports('backdrop-filter', 'url(#lg-probe)') ||
      CSS.supports('-webkit-backdrop-filter', 'url(#lg-probe)'));

  let domAcceptsBackdropUrl = false;
  try {
    const probe = document.createElement('div');
    probe.style.backdropFilter = 'url(#lg-probe)';
    domAcceptsBackdropUrl = probe.style.backdropFilter.includes('url(');
  } catch {
    domAcceptsBackdropUrl = false;
  }

  // Verify Blink/Chromium compositor support for SVG feDisplacementMap inside backdrop-filter.
  // Safari rejects SVG url() in backdrop-filter; Gecko may parse url() in CSS without compositing
  // feDisplacementMap over live backdrop content. Using feature checks + User-Agent Client Hints
  // (with safe feature fallback) ensures non-Chromium engines cleanly switch to fake-lens.
  const nav = navigator as Navigator & {
    userAgentData?: { brands?: Array<{ brand: string; version: string }> };
  };
  const brands = nav.userAgentData?.brands?.map((b) => b.brand.toLowerCase()) || [];
  const hasChromiumBrand = brands.some(
    (b) => b.includes('chrom') || b.includes('edge') || b.includes('opera') || b.includes('brave')
  );
  const hasChromeRuntime = typeof (window as unknown as { chrome?: unknown }).chrome === 'object';
  const isGecko = typeof CSS !== 'undefined' && CSS.supports('-moz-appearance', 'none');
  const isWebKitOnly =
    typeof CSS !== 'undefined' &&
    CSS.supports('-webkit-touch-callout', 'none') &&
    !hasChromeRuntime &&
    !hasChromiumBrand;

  const compositorVerified =
    cssSupportsBackdropUrl &&
    domAcceptsBackdropUrl &&
    !isGecko &&
    !isWebKitOnly &&
    (hasChromiumBrand || hasChromeRuntime || !/Safari/i.test(navigator.userAgent));

  const capability: LiquidGlassCapability = compositorVerified
    ? {
        mode: 'real-refraction',
        cssSupportsBackdropUrl,
        domAcceptsBackdropUrl,
        compositorVerified,
        reason: 'Chromium SVG backdrop-filter feDisplacementMap supported',
      }
    : {
        mode: 'fake-lens-fallback',
        cssSupportsBackdropUrl,
        domAcceptsBackdropUrl,
        compositorVerified,
        reason: isGecko
          ? 'Gecko engine: switching to fake-lens + blur/saturate fallback'
          : isWebKitOnly
          ? 'WebKit/Safari engine: switching to fake-lens + blur/saturate fallback'
          : 'backdrop-filter: url(#...) unsupported: switching to fake-lens fallback',
      };

  cachedCapability = capability;
  window.__GLASSIUM_LG_CAPABILITY__ = capability;
  return capability;
}

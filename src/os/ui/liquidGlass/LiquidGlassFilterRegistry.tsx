import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import {
  LG_CHROMATIC_ABERRATION,
  LG_DISPLACEMENT_MAX_SCALE,
  LG_FALLBACK_DISPLACEMENT_SCALE,
} from './constants';
import {
  DisplacementMapSpec,
  getOrCreateSdfDisplacementMap,
} from './displacementMap';
import { detectLiquidGlassSupport, LiquidGlassCapability } from './featureDetection';

interface RegisteredFilter {
  spec: DisplacementMapSpec;
  realFilterId: string;
  fallbackFilterId: string;
}

interface LiquidGlassRegistryContextValue {
  capability: LiquidGlassCapability;
  ensureFilter: (width: number, height: number, radius: number) => RegisteredFilter;
  setFilterScale: (key: string, lift: number) => void;
}

const LiquidGlassRegistryContext = createContext<LiquidGlassRegistryContextValue | null>(null);

const NS = 'glassium-ai-lg';

/**
 * Shared SVG <defs> host for all Liquid Glass controls inside the AI Assistant App.
 * Mounted once at AI App root so filters and SDF displacement maps are shared across
 * controls with identical pill dimensions and never duplicated per control.
 */
export function LiquidGlassFilterProvider({ children }: { children: React.ReactNode }) {
  const capability = useMemo(() => detectLiquidGlassSupport(), []);
  const [filters, setFilters] = useState<RegisteredFilter[]>([]);
  const filterMapRef = useRef<Map<string, RegisteredFilter>>(new Map());

  // Refs to <feDisplacementMap> elements keyed by `${spec.key}:r|g|b|fb` for zero-rerender scale updates
  const dispRefs = useRef<Map<string, SVGFEDisplacementMapElement>>(new Map());

  const ensureFilter = useCallback((width: number, height: number, radius: number): RegisteredFilter => {
    const spec = getOrCreateSdfDisplacementMap(width, height, radius);
    const existing = filterMapRef.current.get(spec.key);
    if (existing) return existing;

    const entry: RegisteredFilter = {
      spec,
      realFilterId: `${NS}-refract-${spec.key}`,
      fallbackFilterId: `${NS}-fallback-${spec.key}`,
    };
    filterMapRef.current.set(spec.key, entry);
    setFilters((prev) => (prev.some((f) => f.spec.key === spec.key) ? prev : [...prev, entry]));
    return entry;
  }, []);

  const setFilterScale = useCallback((key: string, lift: number) => {
    const clamped = Math.max(0, Math.min(1, lift));
    const baseScale = clamped * LG_DISPLACEMENT_MAX_SCALE;
    const fbScale = clamped * LG_FALLBACK_DISPLACEMENT_SCALE;

    const rEl = dispRefs.current.get(`${key}:r`);
    const gEl = dispRefs.current.get(`${key}:g`);
    const bEl = dispRefs.current.get(`${key}:b`);
    const fbEl = dispRefs.current.get(`${key}:fb`);

    if (LG_CHROMATIC_ABERRATION.enabled) {
      if (rEl) rEl.setAttribute('scale', (baseScale * LG_CHROMATIC_ABERRATION.rMultiplier).toFixed(2));
      if (gEl) gEl.setAttribute('scale', (baseScale * LG_CHROMATIC_ABERRATION.gMultiplier).toFixed(2));
      if (bEl) bEl.setAttribute('scale', (baseScale * LG_CHROMATIC_ABERRATION.bMultiplier).toFixed(2));
    } else if (gEl) {
      gEl.setAttribute('scale', baseScale.toFixed(2));
    }

    if (fbEl) {
      fbEl.setAttribute('scale', fbScale.toFixed(2));
    }
  }, []);

  const registerDispRef = useCallback(
    (refKey: string) => (el: SVGFEDisplacementMapElement | null) => {
      if (el) {
        dispRefs.current.set(refKey, el);
      } else {
        dispRefs.current.delete(refKey);
      }
    },
    []
  );

  const ctxValue = useMemo(
    () => ({ capability, ensureFilter, setFilterScale }),
    [capability, ensureFilter, setFilterScale]
  );

  return (
    <LiquidGlassRegistryContext.Provider value={ctxValue}>
      {/* Single shared offscreen SVG <defs> registry (0x0, aria-hidden) */}
      <svg
        aria-hidden="true"
        focusable="false"
        width="0"
        height="0"
        style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden', pointerEvents: 'none' }}
      >
        <defs>
          {filters.map(({ spec, realFilterId, fallbackFilterId }) => (
            <React.Fragment key={spec.key}>
              {/* Real Chromium Backdrop Refraction Filter (SDF Normal + optional 3-pass RGB dispersion) */}
              <filter
                id={realFilterId}
                x="-8%"
                y="-8%"
                width="116%"
                height="116%"
                colorInterpolationFilters="sRGB"
              >
                <feImage
                  href={spec.dataUrl}
                  x="0"
                  y="0"
                  width="100%"
                  height="100%"
                  preserveAspectRatio="none"
                  result="sdfMap"
                />
                {LG_CHROMATIC_ABERRATION.enabled ? (
                  <>
                    {/* Red channel displaced slightly further at rim */}
                    <feDisplacementMap
                      ref={registerDispRef(`${spec.key}:r`)}
                      in="SourceGraphic"
                      in2="sdfMap"
                      scale="0"
                      xChannelSelector="R"
                      yChannelSelector="G"
                      result="dispR"
                    />
                    <feColorMatrix
                      in="dispR"
                      type="matrix"
                      values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
                      result="chanR"
                    />
                    {/* Green channel baseline */}
                    <feDisplacementMap
                      ref={registerDispRef(`${spec.key}:g`)}
                      in="SourceGraphic"
                      in2="sdfMap"
                      scale="0"
                      xChannelSelector="R"
                      yChannelSelector="G"
                      result="dispG"
                    />
                    <feColorMatrix
                      in="dispG"
                      type="matrix"
                      values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
                      result="chanG"
                    />
                    {/* Blue channel displaced slightly less at rim */}
                    <feDisplacementMap
                      ref={registerDispRef(`${spec.key}:b`)}
                      in="SourceGraphic"
                      in2="sdfMap"
                      scale="0"
                      xChannelSelector="R"
                      yChannelSelector="G"
                      result="dispB"
                    />
                    <feColorMatrix
                      in="dispB"
                      type="matrix"
                      values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
                      result="chanB"
                    />
                    <feComposite in="chanR" in2="chanG" operator="arithmetic" k2="1" k3="1" result="chanRG" />
                    <feComposite in="chanRG" in2="chanB" operator="arithmetic" k2="1" k3="1" result="recombined" />
                  </>
                ) : (
                  <feDisplacementMap
                    ref={registerDispRef(`${spec.key}:g`)}
                    in="SourceGraphic"
                    in2="sdfMap"
                    scale="0"
                    xChannelSelector="R"
                    yChannelSelector="G"
                  />
                )}
              </filter>

              {/* Safari / Firefox Fake-Lens Fallback Filter applied to inner cloned track content */}
              <filter
                id={fallbackFilterId}
                x="-6%"
                y="-6%"
                width="112%"
                height="112%"
                colorInterpolationFilters="sRGB"
              >
                <feImage
                  href={spec.dataUrl}
                  x="0"
                  y="0"
                  width="100%"
                  height="100%"
                  preserveAspectRatio="none"
                  result="fbSdf"
                />
                <feDisplacementMap
                  ref={registerDispRef(`${spec.key}:fb`)}
                  in="SourceGraphic"
                  in2="fbSdf"
                  scale="0"
                  xChannelSelector="R"
                  yChannelSelector="G"
                />
              </filter>
            </React.Fragment>
          ))}
        </defs>
      </svg>
      {children}
    </LiquidGlassRegistryContext.Provider>
  );
}

export function useLiquidGlassRegistry(): LiquidGlassRegistryContextValue {
  const ctx = useContext(LiquidGlassRegistryContext);
  if (!ctx) {
    return {
      capability: detectLiquidGlassSupport(),
      ensureFilter: (w, h, r) => {
        const spec = getOrCreateSdfDisplacementMap(w, h, r);
        return {
          spec,
          realFilterId: `${NS}-refract-${spec.key}`,
          fallbackFilterId: `${NS}-fallback-${spec.key}`,
        };
      },
      setFilterScale: () => {},
    };
  }
  return ctx;
}

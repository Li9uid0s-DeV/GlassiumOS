import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon, IconName } from '../../Icon';
import {
  LG_IDLE_EPSILON,
  LG_LENS_SCALE_MAX,
  LG_RUBBER_BAND_FACTOR,
  LG_RUBBER_BAND_MAX_PX,
  LG_SPRING_LIFT,
  LG_SPRING_POSITION,
  LG_VELOCITY_STRETCH_MAX,
} from './constants';
import { useLiquidGlassRegistry } from './LiquidGlassFilterRegistry';

export interface LiquidGlassSegmentOption<T extends string = string> {
  value: T;
  label: string;
  icon?: IconName;
  disabled?: boolean;
  title?: string;
}

export interface LiquidGlassSegmentedControlProps<T extends string = string> {
  options: Array<LiquidGlassSegmentOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  /** 'tablist' for tab views (e.g. Preview/Code), 'radiogroup' for mode/level selectors */
  roleType?: 'tablist' | 'radiogroup';
  disabled?: boolean;
  disabledReason?: string;
  size?: 'sm' | 'md';
  className?: string;
}

interface ItemMetric {
  left: number;
  width: number;
}

function rubberBand(offset: number, min: number, max: number): number {
  if (offset < min) {
    const over = min - offset;
    const damped = Math.min(LG_RUBBER_BAND_MAX_PX, over * LG_RUBBER_BAND_FACTOR);
    return min - damped;
  }
  if (offset > max) {
    const over = offset - max;
    const damped = Math.min(LG_RUBBER_BAND_MAX_PX, over * LG_RUBBER_BAND_FACTOR);
    return max + damped;
  }
  return offset;
}

/**
 * iOS 26 Liquid Glass Segmented Control (AI App scoped).
 * - At rest (lift = 0): quiet white/surface pill, SVG filter & backdrop-filter disabled (zero idle GPU cost).
 * - While pressed/dragged (lift -> 1): pill lifts into a refractive glass lens (1.32x via transform only),
 *   bending underlying labels & background via real Chromium SDF backdrop-filter: url(#...) or
 *   synchronized fake-lens fallback on Safari/Firefox, with 1:1 drag, rubber-band, velocity stretch, and spring settle.
 */
export function LiquidGlassSegmentedControl<T extends string = string>({
  options,
  value,
  onChange,
  ariaLabel,
  roleType = 'radiogroup',
  disabled = false,
  disabledReason,
  size = 'sm',
  className = '',
}: LiquidGlassSegmentedControlProps<T>) {
  const { capability, ensureFilter, setFilterScale } = useLiquidGlassRegistry();
  const trackRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const lensRef = useRef<HTMLDivElement>(null);
  const fallbackContentRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const isLite = document.documentElement.getAttribute('data-lite-mode') === 'true';
    const mqReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return isLite || mqReduced;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    const syncMotion = () => {
      const isLite = document.documentElement.getAttribute('data-lite-mode') === 'true';
      setReducedMotion(isLite || Boolean(mq?.matches));
    };
    mq?.addEventListener?.('change', syncMotion);
    const mo = new MutationObserver(syncMotion);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-lite-mode'] });
    return () => {
      mq?.removeEventListener?.('change', syncMotion);
      mo.disconnect();
    };
  }, []);

  const [metrics, setMetrics] = useState<ItemMetric[]>([]);
  const [trackHeight, setTrackHeight] = useState<number>(30);
  const [isDragging, setIsDragging] = useState(false);
  const [isLiftedVisual, setIsLiftedVisual] = useState(false);

  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );

  // Physics state kept in refs to avoid React re-renders during 60fps spring/drag motion
  const phys = useRef({
    x: 3,
    vx: 0,
    targetX: 3,
    width: 60,
    lift: 0,
    vLift: 0,
    targetLift: 0,
    dragging: false,
    pointerId: -1,
    dragStartPointerX: 0,
    dragStartPillX: 0,
    lastPointerX: 0,
    lastPointerTime: 0,
    dragVelocity: 0,
    movedDuringDrag: false,
    rafId: 0,
    lastFrameTime: 0,
    filterKey: '',
    realFilterId: '',
    fallbackFilterId: '',
    glowX: 50,
    glowY: 50,
    tapPulseTimer: 0,
  });

  const metricsRef = useRef<ItemMetric[]>(metrics);
  metricsRef.current = metrics;

  const measureItems = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const trackRect = track.getBoundingClientRect();
    if (trackRect.width <= 0) return;

    const nextMetrics: ItemMetric[] = options.map((_, i) => {
      const btn = itemRefs.current[i];
      if (!btn) return { left: 3, width: 48 };
      const r = btn.getBoundingClientRect();
      return {
        left: r.left - trackRect.left,
        width: r.width,
      };
    });

    setMetrics(nextMetrics);
    setTrackHeight(Math.max(24, Math.round(trackRect.height - 6)));

    const activeM = nextMetrics[activeIndex] || nextMetrics[0];
    if (activeM) {
      const p = phys.current;
      p.targetX = activeM.left;
      p.width = activeM.width;
      if (!p.dragging && p.rafId === 0) {
        p.x = activeM.left;
      }
      const pillH = Math.max(22, trackRect.height - 6);
      const reg = ensureFilter(activeM.width, pillH, pillH / 2);
      p.filterKey = reg.spec.key;
      p.realFilterId = reg.realFilterId;
      p.fallbackFilterId = reg.fallbackFilterId;

      if (pillRef.current) {
        pillRef.current.style.width = `${activeM.width}px`;
        pillRef.current.style.setProperty('--lg-tx', `${p.x.toFixed(2)}px`);
      }
      if (fallbackContentRef.current) {
        fallbackContentRef.current.style.transform = `translate3d(${-p.x.toFixed(2)}px, 0, 0)`;
      }
    }
  }, [activeIndex, ensureFilter, options]);

  useLayoutEffect(() => {
    measureItems();
  }, [measureItems]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measureItems());
    ro.observe(track);
    return () => ro.disconnect();
  }, [measureItems]);

  const applyVisuals = useCallback(
    (x: number, lift: number, velocityPxPerSec: number) => {
      const pill = pillRef.current;
      const lens = lensRef.current;
      if (!pill) return;

      const effectiveLift = reducedMotion ? 0 : Math.max(0, Math.min(1, lift));
      const stretchNorm = reducedMotion
        ? 0
        : Math.max(-1, Math.min(1, velocityPxPerSec / 950)) * effectiveLift;
      const sx = 1 + Math.abs(stretchNorm) * LG_VELOCITY_STRETCH_MAX;
      const sy = 1 - Math.abs(stretchNorm) * (LG_VELOCITY_STRETCH_MAX * 0.72);

      pill.style.setProperty('--lg-tx', `${x.toFixed(2)}px`);
      pill.style.setProperty('--lg-lift', effectiveLift.toFixed(4));
      pill.style.setProperty('--lg-scale-delta', String(LG_LENS_SCALE_MAX - 1));
      pill.style.setProperty('--lg-sx', sx.toFixed(4));
      pill.style.setProperty('--lg-sy', sy.toFixed(4));
      pill.style.setProperty('--lg-glow-x', `${phys.current.glowX.toFixed(1)}%`);
      pill.style.setProperty('--lg-glow-y', `${phys.current.glowY.toFixed(1)}%`);

      if (fallbackContentRef.current) {
        fallbackContentRef.current.style.transform = `translate3d(${(-x).toFixed(2)}px, 0, 0)`;
      }

      const activeGlass = effectiveLift > LG_IDLE_EPSILON;
      if (phys.current.filterKey) {
        setFilterScale(phys.current.filterKey, activeGlass ? effectiveLift : 0);
      }

      if (lens) {
        if (!activeGlass) {
          // Completely deactivate backdrop/SVG filters at rest (lift = 0)
          lens.style.backdropFilter = 'none';
          lens.style.setProperty('-webkit-backdrop-filter', 'none');
          if (fallbackContentRef.current) {
            fallbackContentRef.current.style.filter = 'none';
          }
        } else if (capability.mode === 'real-refraction' && phys.current.realFilterId) {
          const filterStr = `url(#${phys.current.realFilterId}) blur(${(effectiveLift * 0.65).toFixed(
            2
          )}px) saturate(${(1 + effectiveLift * 0.28).toFixed(2)}) brightness(${(
            1 +
            effectiveLift * 0.05
          ).toFixed(2)})`;
          lens.style.backdropFilter = filterStr;
          lens.style.setProperty('-webkit-backdrop-filter', filterStr);
        } else {
          // Safari / Firefox fake-lens fallback: blur/saturate backdrop + SDF distorted cloned labels
          const fbBackdrop = `blur(${(effectiveLift * 7).toFixed(1)}px) saturate(${(
            1 +
            effectiveLift * 0.45
          ).toFixed(2)}) brightness(${(1 + effectiveLift * 0.06).toFixed(2)})`;
          lens.style.backdropFilter = fbBackdrop;
          lens.style.setProperty('-webkit-backdrop-filter', fbBackdrop);
          if (fallbackContentRef.current && phys.current.fallbackFilterId) {
            fallbackContentRef.current.style.filter = `url(#${phys.current.fallbackFilterId})`;
          }
        }
      }
    },
    [capability.mode, reducedMotion, setFilterScale]
  );

  const startLoop = useCallback(() => {
    const p = phys.current;
    if (p.rafId !== 0) return;
    p.lastFrameTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.004, (now - p.lastFrameTime) / 1000));
      p.lastFrameTime = now;

      if (reducedMotion) {
        p.x = p.targetX;
        p.vx = 0;
        p.lift = 0;
        p.vLift = 0;
        applyVisuals(p.x, 0, 0);
        p.rafId = 0;
        setIsLiftedVisual(false);
        return;
      }

      // Spring integration for lift (always spring-driven, even while dragging)
      const fLift = -LG_SPRING_LIFT.stiffness * (p.lift - p.targetLift) - LG_SPRING_LIFT.damping * p.vLift;
      p.vLift += (fLift / LG_SPRING_LIFT.mass) * dt;
      p.lift += p.vLift * dt;
      if (p.lift < 0) {
        p.lift = 0;
        if (p.vLift < 0) p.vLift = 0;
      } else if (p.lift > 1.08) {
        p.lift = 1.08;
      }

      // Position: 1:1 tracking while dragging; spring settle when released
      let velForStretch = p.dragVelocity;
      if (!p.dragging) {
        const fPos = -LG_SPRING_POSITION.stiffness * (p.x - p.targetX) - LG_SPRING_POSITION.damping * p.vx;
        p.vx += (fPos / LG_SPRING_POSITION.mass) * dt;
        p.x += p.vx * dt;
        velForStretch = p.vx;
        // Decay residual drag velocity smoothly
        p.dragVelocity *= 0.8;
      } else {
        p.dragVelocity *= 0.84;
      }

      applyVisuals(p.x, p.lift, velForStretch);

      const liftSettled =
        Math.abs(p.lift - p.targetLift) < 0.002 && Math.abs(p.vLift) < 0.005;
      const posSettled =
        p.dragging || (Math.abs(p.x - p.targetX) < 0.15 && Math.abs(p.vx) < 0.8);

      if (!p.dragging && liftSettled && posSettled) {
        p.x = p.targetX;
        p.vx = 0;
        p.lift = p.targetLift;
        p.vLift = 0;
        p.dragVelocity = 0;
        applyVisuals(p.x, p.lift, 0);
        p.rafId = 0;
        if (p.lift <= LG_IDLE_EPSILON) {
          setIsLiftedVisual(false);
        }
        return;
      }

      p.rafId = window.requestAnimationFrame(step);
    };

    p.rafId = window.requestAnimationFrame(step);
  }, [applyVisuals, reducedMotion]);

  // Animate pill to new active value when selection changes (tap or keyboard or external update)
  useEffect(() => {
    const activeM = metricsRef.current[activeIndex];
    if (!activeM) return;
    const p = phys.current;
    const changed = Math.abs(p.targetX - activeM.left) > 0.5;
    p.targetX = activeM.left;
    p.width = activeM.width;
    if (pillRef.current) {
      pillRef.current.style.width = `${activeM.width}px`;
    }
    const reg = ensureFilter(activeM.width, trackHeight, trackHeight / 2);
    p.filterKey = reg.spec.key;
    p.realFilterId = reg.realFilterId;
    p.fallbackFilterId = reg.fallbackFilterId;

    if (changed && !p.dragging) {
      if (reducedMotion) {
        p.x = activeM.left;
        applyVisuals(p.x, 0, 0);
      } else {
        // Gentle momentary glass shimmer during tap transition, then settle back to quiet pill
        window.clearTimeout(p.tapPulseTimer);
        p.targetLift = 0.52;
        setIsLiftedVisual(true);
        startLoop();
        p.tapPulseTimer = window.setTimeout(() => {
          if (!phys.current.dragging) {
            phys.current.targetLift = 0;
            startLoop();
          }
        }, 125);
      }
    }
  }, [activeIndex, applyVisuals, ensureFilter, reducedMotion, startLoop, trackHeight]);

  useEffect(() => {
    const p = phys.current;
    return () => {
      if (p.rafId) window.cancelAnimationFrame(p.rafId);
      window.clearTimeout(p.tapPulseTimer);
    };
  }, []);

  const findNearestEnabledIndex = useCallback(
    (centerX: number): number => {
      let bestIdx = activeIndex;
      let bestDist = Infinity;
      metricsRef.current.forEach((m, idx) => {
        if (options[idx]?.disabled) return;
        const itemCenter = m.left + m.width / 2;
        const dist = Math.abs(centerX - itemCenter);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = idx;
        }
      });
      return bestIdx;
    },
    [activeIndex, options]
  );

  const updateGlowFromPointer = useCallback((clientX: number, clientY: number) => {
    const pill = pillRef.current;
    if (!pill) return;
    const r = pill.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    phys.current.glowX = Math.max(0, Math.min(100, ((clientX - r.left) / r.width) * 100));
    phys.current.glowY = Math.max(0, Math.min(100, ((clientY - r.top) / r.height) * 100));
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (disabled || e.button !== 0) return;
      const track = trackRef.current;
      if (!track || metricsRef.current.length === 0) return;

      const trackRect = track.getBoundingClientRect();
      const relX = e.clientX - trackRect.left;
      const p = phys.current;

      // Determine whether pointer pressed on the active pill or another option
      const tappedIdx = findNearestEnabledIndex(relX);
      if (options[tappedIdx]?.disabled) return;

      window.clearTimeout(p.tapPulseTimer);
      p.dragging = true;
      p.pointerId = e.pointerId;
      p.dragStartPointerX = e.clientX;
      p.dragStartPillX = p.x;
      p.lastPointerX = e.clientX;
      p.lastPointerTime = performance.now();
      p.dragVelocity = 0;
      p.movedDuringDrag = false;
      p.targetLift = reducedMotion ? 0 : 1;

      try {
        track.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic events
      }

      updateGlowFromPointer(e.clientX, e.clientY);
      setIsDragging(true);
      if (!reducedMotion) setIsLiftedVisual(true);
      startLoop();
    },
    [disabled, findNearestEnabledIndex, options, reducedMotion, startLoop, updateGlowFromPointer]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const p = phys.current;
      if (!p.dragging || p.pointerId !== e.pointerId) return;
      const ms = metricsRef.current;
      if (ms.length === 0) return;

      const dx = e.clientX - p.dragStartPointerX;
      if (Math.abs(dx) > 4) {
        p.movedDuringDrag = true;
      }

      const now = performance.now();
      const dt = Math.max(0.004, (now - p.lastPointerTime) / 1000);
      p.dragVelocity = (e.clientX - p.lastPointerX) / dt;
      p.lastPointerX = e.clientX;
      p.lastPointerTime = now;

      const minX = ms[0].left;
      const last = ms[ms.length - 1];
      const maxX = Math.max(minX, last.left + last.width - p.width);

      if (p.movedDuringDrag) {
        // 1:1 follow with rubber-band resistance beyond ends
        p.x = rubberBand(p.dragStartPillX + dx, minX, maxX);
      }

      updateGlowFromPointer(e.clientX, e.clientY);
      startLoop();
    },
    [startLoop, updateGlowFromPointer]
  );

  const finishDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
      const p = phys.current;
      if (!p.dragging || p.pointerId !== e.pointerId) return;

      const track = trackRef.current;
      if (track) {
        try {
          if (track.hasPointerCapture(e.pointerId)) {
            track.releasePointerCapture(e.pointerId);
          }
        } catch {
          // ignore
        }
      }

      p.dragging = false;
      p.pointerId = -1;
      setIsDragging(false);

      if (!cancelled && track) {
        const trackRect = track.getBoundingClientRect();
        const targetCenter = p.movedDuringDrag ? p.x + p.width / 2 : e.clientX - trackRect.left;
        const chosenIdx = findNearestEnabledIndex(targetCenter);
        const chosenOpt = options[chosenIdx];
        const chosenM = metricsRef.current[chosenIdx];
        if (chosenM) {
          p.targetX = chosenM.left;
          p.width = chosenM.width;
          if (pillRef.current) {
            pillRef.current.style.width = `${chosenM.width}px`;
          }
        }
        if (chosenOpt && !chosenOpt.disabled && chosenOpt.value !== value) {
          onChange(chosenOpt.value);
        }
      }

      p.vx = Math.max(-600, Math.min(600, p.dragVelocity * 0.25));
      p.targetLift = 0;
      startLoop();
    },
    [findNearestEnabledIndex, onChange, options, startLoop, value]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
      if (disabled) return;
      const enabledIndices = options
        .map((o, i) => (!o.disabled ? i : -1))
        .filter((i) => i >= 0);
      if (enabledIndices.length === 0) return;

      const curPos = enabledIndices.indexOf(idx);
      let nextIdx: number | null = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        nextIdx = enabledIndices[(curPos + 1) % enabledIndices.length];
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        nextIdx = enabledIndices[(curPos - 1 + enabledIndices.length) % enabledIndices.length];
      } else if (e.key === 'Home') {
        nextIdx = enabledIndices[0];
      } else if (e.key === 'End') {
        nextIdx = enabledIndices[enabledIndices.length - 1];
      }

      if (nextIdx !== null) {
        e.preventDefault();
        const opt = options[nextIdx];
        if (opt && !opt.disabled) {
          onChange(opt.value);
          itemRefs.current[nextIdx]?.focus();
        }
      }
    },
    [disabled, onChange, options]
  );

  const itemPaddingClass = size === 'sm' ? 'px-2.5 py-1 text-[11px]' : 'px-3.5 py-1.5 text-xs';
  const itemRole = roleType === 'tablist' ? 'tab' : 'radio';

  return (
    <div
      ref={trackRef}
      role={roleType}
      aria-label={ariaLabel}
      aria-disabled={disabled || undefined}
      title={disabled ? disabledReason : undefined}
      data-dragging={isDragging ? 'true' : 'false'}
      data-lifted={isLiftedVisual ? 'true' : 'false'}
      data-disabled={disabled ? 'true' : 'false'}
      data-lg-mode={capability.mode}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishDrag(e, false)}
      onPointerCancel={(e) => finishDrag(e, true)}
      className={`lg-seg-track max-w-full overflow-x-auto no-scrollbar ${className}`}
    >
      {/* Moving Pill (quiet white pill at rest -> refractive Liquid Glass lens while pressed/dragged) */}
      <div ref={pillRef} aria-hidden="true" className="lg-seg-pill">
        <div className="lg-seg-pill-rest" />
        <div ref={lensRef} className="lg-seg-pill-lens">
          {/* Safari / Firefox synchronized fake-lens inner label copy (only rendered in fallback mode) */}
          {capability.mode === 'fake-lens-fallback' && (
            <div
              ref={fallbackContentRef}
              className="pointer-events-none flex items-center h-full whitespace-nowrap"
              style={{ willChange: 'transform' }}
            >
              {options.map((opt) => (
                <span
                  key={`fb-${opt.value}`}
                  className={`inline-flex items-center justify-center gap-[5px] font-semibold shrink-0 ${itemPaddingClass}`}
                  style={{ color: 'var(--ai-on-surface)' }}
                >
                  {opt.icon && <Icon name={opt.icon} size={size === 'sm' ? 12 : 13} />}
                  <span>{opt.label}</span>
                </span>
              ))}
            </div>
          )}
          <div className="lg-seg-pill-glow" />
          <div className="lg-seg-pill-specular" />
        </div>
      </div>

      {/* Real Interactive Segment Buttons */}
      {options.map((opt, idx) => {
        const isActive = opt.value === value;
        const isItemDisabled = disabled || Boolean(opt.disabled);
        return (
          <button
            key={opt.value}
            ref={(el) => {
              itemRefs.current[idx] = el;
            }}
            type="button"
            role={itemRole}
            aria-selected={roleType === 'tablist' ? isActive : undefined}
            aria-checked={roleType === 'radiogroup' ? isActive : undefined}
            aria-disabled={isItemDisabled || undefined}
            disabled={isItemDisabled}
            tabIndex={isItemDisabled ? -1 : isActive ? 0 : -1}
            data-active={isActive ? 'true' : 'false'}
            title={opt.title || (disabled ? disabledReason : undefined)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            onClick={(e) => {
              // Keyboard activation (Enter/Space) triggers click with detail === 0
              if (e.detail === 0 && !isItemDisabled && opt.value !== value) {
                onChange(opt.value);
              }
            }}
            className={`lg-seg-item shrink-0 ${itemPaddingClass}`}
          >
            {opt.icon && <Icon name={opt.icon} size={size === 'sm' ? 12 : 13} />}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

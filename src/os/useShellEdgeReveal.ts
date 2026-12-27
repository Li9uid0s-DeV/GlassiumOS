import { useState, useEffect, useRef, useCallback } from 'react';
import type React from 'react';
import type { DockEdge } from './shellLayout';

export interface UseShellEdgeRevealOptions {
  edge: DockEdge;
  /** When true, the bar hides unless revealed by edge dwell, tap/swipe, flyout lock, or keyboard focus */
  shouldAutoHide: boolean;
  /** Keep visible unconditionally while Start Menu, Tray, Calendar, Search, or drag is active */
  lockVisible: boolean;
  /** Current measured/default bar thickness in px, used to compute the hysteresis release band */
  barThickness?: number;
  /** Dwell delay in ms at the thin viewport edge before revealing (prevents accidental scrollbar wakes) */
  revealDelayMs?: number;
  /** Grace delay in ms after leaving the release band before hiding (prevents flicker) */
  hideDelayMs?: number;
  /** Disable listeners when this bar is not active for the current shellMode */
  enabled?: boolean;
}

export interface ShellEdgeRevealResult {
  /** Final visibility of the bar (true = shown, false = retracted off-screen) */
  isVisible: boolean;
  /** Whether the user is actively revealing/hovering/focusing the bar */
  isRevealed: boolean;
  revealNow: () => void;
  hideNow: () => void;
  /** Spread onto the bar container to handle hover & keyboard focus locking */
  barProps: {
    onPointerEnter: () => void;
    onPointerLeave: () => void;
    onFocusCapture: () => void;
    onBlurCapture: (e: React.FocusEvent<HTMLElement>) => void;
  };
  /** Spread onto a thin centered edge-sensor handle (rendered only when hidden) for tap/swipe reveal */
  sensorProps: {
    onPointerEnter: () => void;
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
    onTouchStart: (e: React.TouchEvent<HTMLElement>) => void;
    onTouchMove: (e: React.TouchEvent<HTMLElement>) => void;
  };
}

/**
 * Shared edge-reveal controller with hysteresis, dwell delay, touch tap/swipe,
 * flyout-open lock, and keyboard focus accessibility.
 *
 * Uses a thin 5px viewport edge trigger + 120ms dwell so maximized window scrollbars
 * and edge buttons are never blocked or falsely woken, plus a 240ms hide grace period
 * to prevent flickering.
 */
export function useShellEdgeReveal(options: UseShellEdgeRevealOptions): ShellEdgeRevealResult {
  const {
    edge,
    shouldAutoHide,
    lockVisible,
    barThickness = 56,
    revealDelayMs = 120,
    hideDelayMs = 240,
    enabled = true,
  } = options;

  const [edgeRevealed, setEdgeRevealed] = useState(false);
  const [barHovered, setBarHovered] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);

  const revealTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const clearTimers = useCallback(() => {
    if (revealTimerRef.current !== null) {
      window.clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
    }
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const revealNow = useCallback(() => {
    clearTimers();
    setEdgeRevealed(true);
  }, [clearTimers]);

  const hideNow = useCallback(() => {
    clearTimers();
    setEdgeRevealed(false);
    setBarHovered(false);
  }, [clearTimers]);

  // Reset transient edge reveal when auto-hide turns off or bar disables
  useEffect(() => {
    if (!enabled || !shouldAutoHide) {
      clearTimers();
      setEdgeRevealed(false);
    }
  }, [enabled, shouldAutoHide, clearTimers]);

  // Cleanup timers on unmount
  useEffect(() => () => clearTimers(), [clearTimers]);

  // Global viewport edge pointer dwell + hysteresis release listener
  useEffect(() => {
    if (!enabled || !shouldAutoHide) return;

    const triggerPx = 5;
    const releasePx = Math.max(76, Math.round(barThickness + 30));

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      let inTrigger = false;
      let outsideRelease = false;

      if (edge === 'bottom') {
        inTrigger = e.clientY >= vh - triggerPx;
        outsideRelease = e.clientY < vh - releasePx;
      } else if (edge === 'top') {
        inTrigger = e.clientY <= triggerPx;
        outsideRelease = e.clientY > releasePx;
      } else if (edge === 'left') {
        inTrigger = e.clientX <= triggerPx;
        outsideRelease = e.clientX > releasePx;
      } else {
        inTrigger = e.clientX >= vw - triggerPx;
        outsideRelease = e.clientX < vw - releasePx;
      }

      if (inTrigger) {
        if (hideTimerRef.current !== null) {
          window.clearTimeout(hideTimerRef.current);
          hideTimerRef.current = null;
        }
        if (revealTimerRef.current === null) {
          revealTimerRef.current = window.setTimeout(() => {
            revealTimerRef.current = null;
            setEdgeRevealed(true);
          }, revealDelayMs);
        }
      } else {
        if (revealTimerRef.current !== null) {
          window.clearTimeout(revealTimerRef.current);
          revealTimerRef.current = null;
        }
        if (outsideRelease && hideTimerRef.current === null) {
          hideTimerRef.current = window.setTimeout(() => {
            hideTimerRef.current = null;
            setEdgeRevealed(false);
          }, hideDelayMs);
        }
      }
    };

    // Keyboard shortcut (Alt+Shift+B) to peek/hide shell bar cleanly without mouse
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.shiftKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setEdgeRevealed((prev) => !prev);
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [enabled, shouldAutoHide, edge, barThickness, revealDelayMs, hideDelayMs]);

  const onBarPointerEnter = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    setBarHovered(true);
  }, []);

  const onBarPointerLeave = useCallback(() => {
    setBarHovered(false);
    if (!shouldAutoHide) return;
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
    }
    hideTimerRef.current = window.setTimeout(() => {
      hideTimerRef.current = null;
      setEdgeRevealed(false);
    }, hideDelayMs);
  }, [shouldAutoHide, hideDelayMs]);

  const onFocusCapture = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    setFocusWithin(true);
  }, []);

  const onBlurCapture = useCallback((e: React.FocusEvent<HTMLElement>) => {
    const nextTarget = e.relatedTarget as Node | null;
    if (nextTarget && e.currentTarget.contains(nextTarget)) return;
    setFocusWithin(false);
  }, []);

  const onSensorPointerEnter = useCallback(() => {
    if (!shouldAutoHide) return;
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (revealTimerRef.current === null) {
      revealTimerRef.current = window.setTimeout(() => {
        revealTimerRef.current = null;
        setEdgeRevealed(true);
      }, revealDelayMs);
    }
  }, [shouldAutoHide, revealDelayMs]);

  const onSensorPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType === 'touch' || e.button === 0) {
        revealNow();
      }
    },
    [revealNow]
  );

  const onSensorTouchStart = useCallback((e: React.TouchEvent<HTMLElement>) => {
    const t = e.touches[0];
    if (!t) return;
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  }, []);

  const onSensorTouchMove = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      const start = touchStartRef.current;
      const t = e.touches[0];
      if (!start || !t) return;
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      const swipeThreshold = 14;
      const swipedInward =
        (edge === 'bottom' && dy <= -swipeThreshold) ||
        (edge === 'top' && dy >= swipeThreshold) ||
        (edge === 'left' && dx >= swipeThreshold) ||
        (edge === 'right' && dx <= -swipeThreshold);
      if (swipedInward) {
        touchStartRef.current = null;
        revealNow();
      }
    },
    [edge, revealNow]
  );

  const isRevealed = lockVisible || barHovered || edgeRevealed || focusWithin;
  const isVisible = !shouldAutoHide || isRevealed;

  return {
    isVisible,
    isRevealed,
    revealNow,
    hideNow,
    barProps: {
      onPointerEnter: onBarPointerEnter,
      onPointerLeave: onBarPointerLeave,
      onFocusCapture,
      onBlurCapture,
    },
    sensorProps: {
      onPointerEnter: onSensorPointerEnter,
      onPointerDown: onSensorPointerDown,
      onTouchStart: onSensorTouchStart,
      onTouchMove: onSensorTouchMove,
    },
  };
}

/**
 * Helper returning CSS positioning classes for the thin, non-intrusive centered edge sensor.
 * Covers the center 44% of the edge (6px thick) so corner buttons and full-height scrollbars
 * remain unobstructed.
 */
export function getEdgeSensorPositionClass(edge: DockEdge): string {
  switch (edge) {
    case 'top':
      return 'fixed top-0 left-1/2 -translate-x-1/2 w-[44vw] max-w-[420px] min-w-[140px] h-1.5 z-[601] cursor-pointer';
    case 'left':
      return 'fixed left-0 top-1/2 -translate-y-1/2 h-[44vh] max-h-[380px] min-h-[120px] w-1.5 z-[601] cursor-pointer';
    case 'right':
      return 'fixed right-0 top-1/2 -translate-y-1/2 h-[44vh] max-h-[380px] min-h-[120px] w-1.5 z-[601] cursor-pointer';
    case 'bottom':
    default:
      return 'fixed bottom-0 left-1/2 -translate-x-1/2 w-[44vw] max-w-[420px] min-w-[140px] h-1.5 z-[601] cursor-pointer';
  }
}

// -------------------------------------------------------------------------
// GlassiumOS Unified Shell Layout Engine — Single Source of Truth (Step 11-1)
// Centralizes shellMode normalization, dock edge, thickness, floating mode,
// auto-hide state, top system bar presence, legacy localStorage migration,
// and single-function work-area (reserved insets) calculation.
// -------------------------------------------------------------------------

import type { ShellMode, UIStyle } from './types';

export type DockEdge = 'bottom' | 'top' | 'left' | 'right';
export type DockHideMode = 'always' | 'auto-hide' | 'smart-hide';

export interface ShellBarInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ShellWorkArea {
  x: number;
  y: number;
  width: number;
  height: number;
  insets: ShellBarInsets;
}

export interface ModeLayoutOverride {
  dockEdge?: DockEdge;
  hideMode?: DockHideMode;
  floating?: boolean;
}

export interface ShellLayoutPersisted {
  dockEdge: DockEdge;
  hideMode: DockHideMode;
  floating: boolean;
  /** Per-shellMode user overrides (preserves mode defaults like ubuntu=left, mac=bottom while remembering edits per mode) */
  byMode?: Partial<Record<ShellMode, ModeLayoutOverride>>;
  migratedFromLegacy: boolean;
}

export interface ShellLayoutState {
  shellMode: ShellMode;
  uiStyle: UIStyle;
  isMobileClient: boolean;
  viewportWidth: number;
  viewportHeight: number;
  /** True when at least one non-minimized, non-closed window on the active desktop is maximized */
  hasMaximizedWindow: boolean;
  /** User's preferred 4-edge dock placement (honored by 4-edge shells) */
  userDockEdge: DockEdge;
  /** Effective active dock/taskbar edge for the current shellMode */
  dockEdge: DockEdge;
  /** Live measured (ResizeObserver) or shell-mode default thickness of the primary bar in px */
  barThickness: number;
  /** Whether barThickness came from live DOM measurement vs default */
  isMeasuredBarThickness: boolean;
  /** Whether the dock floats off the viewport edge */
  floating: boolean;
  /** Outer margin in px applied around floating bars */
  floatingGap: number;
  /** Hide policy: always visible (auto-retracts on maximize) | always auto-hide | hide when overlapped/maximized */
  hideMode: DockHideMode;
  /** Live visibility state of the primary dock/taskbar (true = currently hidden off-screen) */
  isBarHidden: boolean;
  /** Whether current shellMode displays a top system menu bar (macOS / Ubuntu) */
  hasTopSystemBar: boolean;
  /** Height of the top system bar in px (0 when absent) */
  topSystemBarHeight: number;
  /** Live visibility state of the top system bar (true = currently hidden) */
  isTopBarHidden: boolean;
  /** Reserved work-area insets (top/right/bottom/left) in px */
  insets: ShellBarInsets;
  /** Full usable work-area rectangle inside viewport (reflects live bar visibility) */
  workArea: ShellWorkArea;
  /**
   * Stable work-area rectangle for window snapping (left/right/quad/thirds).
   * Collapses the primary bar inset only when hideMode === 'auto-hide';
   * preserves bar reservation for 'always' and 'smart-hide' so snapped windows
   * never overlap the bar or jitter on transient hover reveal.
   */
  snapWorkArea: ShellWorkArea;
  /** True fullscreen viewport bounds for maximized windows (zero fixed inset reservation) */
  maximizedBounds: { left: number; top: number; width: number; height: number };
}

export const SHELL_LAYOUT_STORAGE_KEY = 'glassium_shell_layout_v1';
export const SHELL_LAYOUT_EVENT = 'glassium-shell-layout-changed';

// Legacy storage keys (read ONCE during initial migration; never treated as primary after migration)
const LEGACY_NEXTGEN_BAR_KEY = 'glassium_os6_nextgen_taskbar_layout_v1';
const LEGACY_BETA_CONFIG_KEY = 'glassium_v6_future_beta_config_v1';

export const VALID_SHELL_MODES: ReadonlySet<ShellMode> = new Set<ShellMode>([
  'windows',
  'windows11',
  'windows10',
  'windows8',
  'dex',
  'chromeos',
  'mac',
  'ubuntu',
  'android',
  'ios',
  'metro',
]);

/**
 * Safely normalizes any persisted or external shellMode string to one of the 11 valid ShellMode values.
 * Dead/legacy values (e.g. 'xp', 'vista', 'zorin') map cleanly to valid modes without inventing new modes.
 */
export function sanitizeShellMode(raw: unknown, fallback: ShellMode = 'windows'): ShellMode {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().toLowerCase();
  if (VALID_SHELL_MODES.has(trimmed as ShellMode)) {
    return trimmed as ShellMode;
  }
  if (trimmed === 'xp' || trimmed === 'vista') return 'windows10';
  if (trimmed === 'zorin') return 'windows11';
  return fallback;
}

export function isValidDockEdge(v: unknown): v is DockEdge {
  return v === 'bottom' || v === 'top' || v === 'left' || v === 'right';
}

export function isValidDockHideMode(v: unknown): v is DockHideMode {
  return v === 'always' || v === 'auto-hide' || v === 'smart-hide';
}

export const DEFAULT_SHELL_LAYOUT_PERSISTED: ShellLayoutPersisted = {
  dockEdge: 'bottom',
  hideMode: 'always',
  floating: true,
  migratedFromLegacy: true,
};

function mapLegacyBetaAutoHide(raw: unknown): DockHideMode | null {
  if (raw === 'mouse-bottom') return 'auto-hide';
  if (raw === 'smart-overlap') return 'smart-hide';
  if (raw === 'always') return 'always';
  return null;
}

/**
 * Loads the canonical shell layout config from `glassium_shell_layout_v1`.
 * If not yet present, migrates ONCE from legacy NextGenTaskbar, Glassium6BetaConfig,
 * and OSContext `autoHideTaskbar` keys, then persists to the single canonical key.
 */
export function loadAndMigrateShellLayout(
  legacyOsAutoHideTaskbar?: boolean
): ShellLayoutPersisted {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_SHELL_LAYOUT_PERSISTED };
  }

  // 1. Canonical key is the single source of truth once created
  try {
    const rawCanonical = window.localStorage.getItem(SHELL_LAYOUT_STORAGE_KEY);
    if (rawCanonical) {
      const parsed = JSON.parse(rawCanonical) as Partial<ShellLayoutPersisted>;
      const sanitizedByMode: Partial<Record<ShellMode, ModeLayoutOverride>> = {};
      if (parsed.byMode && typeof parsed.byMode === 'object') {
        for (const [k, v] of Object.entries(parsed.byMode)) {
          if (!VALID_SHELL_MODES.has(k as ShellMode) || !v || typeof v !== 'object') continue;
          const entry = v as Partial<ModeLayoutOverride>;
          const clean: ModeLayoutOverride = {};
          if (isValidDockEdge(entry.dockEdge)) clean.dockEdge = entry.dockEdge;
          if (isValidDockHideMode(entry.hideMode)) clean.hideMode = entry.hideMode;
          if (typeof entry.floating === 'boolean') clean.floating = entry.floating;
          if (Object.keys(clean).length > 0) {
            sanitizedByMode[k as ShellMode] = clean;
          }
        }
      }
      return {
        dockEdge: isValidDockEdge(parsed.dockEdge) ? parsed.dockEdge : 'bottom',
        hideMode: isValidDockHideMode(parsed.hideMode) ? parsed.hideMode : 'always',
        floating: typeof parsed.floating === 'boolean' ? parsed.floating : true,
        byMode: Object.keys(sanitizedByMode).length > 0 ? sanitizedByMode : undefined,
        migratedFromLegacy: true,
      };
    }
  } catch {
    // Fall through to migration
  }

  // 2. One-time migration from legacy fragmented keys
  let dockEdge: DockEdge = DEFAULT_SHELL_LAYOUT_PERSISTED.dockEdge;
  let hideMode: DockHideMode = DEFAULT_SHELL_LAYOUT_PERSISTED.hideMode;
  let floating: boolean = DEFAULT_SHELL_LAYOUT_PERSISTED.floating;

  // Priority A: legacy OSContext autoHideTaskbar (lowest priority, overridden by richer keys)
  if (legacyOsAutoHideTaskbar === true) {
    hideMode = 'auto-hide';
  }

  // Priority B: legacy Glassium6BetaConfig
  try {
    const rawBeta = window.localStorage.getItem(LEGACY_BETA_CONFIG_KEY);
    if (rawBeta) {
      const parsedBeta = JSON.parse(rawBeta) as {
        barPosition?: unknown;
        sidePosition?: unknown;
        taskbarVariant?: unknown;
        autoHideMode?: unknown;
      };
      if (isValidDockEdge(parsedBeta.barPosition)) {
        dockEdge = parsedBeta.barPosition;
      } else if (
        (parsedBeta.taskbarVariant === 'side-dock' || parsedBeta.taskbarVariant === 'sidebar') &&
        isValidDockEdge(parsedBeta.sidePosition)
      ) {
        dockEdge = parsedBeta.sidePosition;
      }
      const mappedBetaHide = mapLegacyBetaAutoHide(parsedBeta.autoHideMode);
      if (mappedBetaHide && mappedBetaHide !== 'always') {
        hideMode = mappedBetaHide;
      }
    }
  } catch {
    // ignore malformed legacy beta config
  }

  // Priority C: legacy NextGenTaskbar layout config (highest priority — most recently user-edited)
  try {
    const rawNextGen = window.localStorage.getItem(LEGACY_NEXTGEN_BAR_KEY);
    if (rawNextGen) {
      const parsedNg = JSON.parse(rawNextGen) as {
        position?: unknown;
        hideMode?: unknown;
        floating?: unknown;
      };
      if (isValidDockEdge(parsedNg.position)) {
        dockEdge = parsedNg.position;
      }
      if (isValidDockHideMode(parsedNg.hideMode)) {
        if (parsedNg.hideMode !== 'always' || legacyOsAutoHideTaskbar !== true) {
          hideMode = parsedNg.hideMode;
        }
      }
      if (typeof parsedNg.floating === 'boolean') {
        floating = parsedNg.floating;
      }
    }
  } catch {
    // ignore malformed legacy nextgen config
  }

  const migrated: ShellLayoutPersisted = {
    dockEdge,
    hideMode,
    floating,
    migratedFromLegacy: true,
  };
  saveShellLayoutPersisted(migrated);
  return migrated;
}

export function saveShellLayoutPersisted(next: ShellLayoutPersisted): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SHELL_LAYOUT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  window.dispatchEvent(new CustomEvent(SHELL_LAYOUT_EVENT, { detail: next }));
}

export function resolveHasTopSystemBar(shellMode: ShellMode, isMobileClient: boolean): boolean {
  if (isMobileClient) return false;
  return shellMode === 'mac' || shellMode === 'ubuntu';
}

export function resolveDefaultTopSystemBarHeight(
  shellMode: ShellMode,
  isMobileClient: boolean
): number {
  return resolveHasTopSystemBar(shellMode, isMobileClient) ? 28 : 0;
}

/**
 * Mode-native defaults for each ShellMode when the user has not explicitly customized that mode.
 */
export function getShellModeDefaultLayout(shellMode: ShellMode): {
  dockEdge: DockEdge;
  floating: boolean;
} {
  if (shellMode === 'ubuntu') return { dockEdge: 'left', floating: false };
  if (shellMode === 'mac') return { dockEdge: 'bottom', floating: true };
  if (shellMode === 'windows' || shellMode === 'chromeos' || shellMode === 'android' || shellMode === 'ios') {
    return { dockEdge: 'bottom', floating: true };
  }
  return { dockEdge: 'bottom', floating: false };
}

/**
 * Resolves the active persisted dockEdge / hideMode / floating for a specific shellMode,
 * honoring per-mode user overrides while keeping native defaults for untouched modes.
 */
export function resolveModePersistedLayout(
  persisted: ShellLayoutPersisted,
  shellMode: ShellMode,
  isMobileClient: boolean
): { dockEdge: DockEdge; hideMode: DockHideMode; floating: boolean } {
  const override = persisted.byMode?.[shellMode];
  const modeDefault = getShellModeDefaultLayout(shellMode);
  const hideMode = override?.hideMode ?? persisted.hideMode;

  if (isMobileClient || shellMode === 'android' || shellMode === 'ios') {
    return { dockEdge: 'bottom', hideMode, floating: true };
  }

  // For 'windows', honor top-level migrated dockEdge/floating if no explicit byMode.windows entry yet
  if (shellMode === 'windows') {
    return {
      dockEdge: override?.dockEdge ?? persisted.dockEdge,
      hideMode,
      floating: override?.floating ?? persisted.floating,
    };
  }

  return {
    dockEdge: override?.dockEdge ?? modeDefault.dockEdge,
    hideMode,
    floating: override?.floating ?? modeDefault.floating,
  };
}

/**
 * Updates persisted shell layout state for the active shellMode without clobbering other modes.
 */
export function updateShellLayoutForMode(
  prev: ShellLayoutPersisted,
  shellMode: ShellMode,
  patch: Partial<ModeLayoutOverride>
): ShellLayoutPersisted {
  const prevOverride = prev.byMode?.[shellMode] ?? {};
  const nextOverride: ModeLayoutOverride = {
    ...prevOverride,
    ...(patch.dockEdge !== undefined ? { dockEdge: patch.dockEdge } : {}),
    ...(patch.hideMode !== undefined ? { hideMode: patch.hideMode } : {}),
    ...(patch.floating !== undefined ? { floating: patch.floating } : {}),
  };
  const nextByMode: Partial<Record<ShellMode, ModeLayoutOverride>> = {
    ...(prev.byMode ?? {}),
    [shellMode]: nextOverride,
  };
  return {
    ...prev,
    dockEdge: shellMode === 'windows' && patch.dockEdge !== undefined ? patch.dockEdge : prev.dockEdge,
    hideMode: patch.hideMode !== undefined ? patch.hideMode : prev.hideMode,
    floating: shellMode === 'windows' && patch.floating !== undefined ? patch.floating : prev.floating,
    byMode: nextByMode,
    migratedFromLegacy: true,
  };
}

/**
 * Resolves the effective dock/taskbar edge for a given shellMode.
 */
export function resolveEffectiveDockEdge(
  shellMode: ShellMode,
  userDockEdge: DockEdge,
  isMobileClient: boolean
): DockEdge {
  if (isMobileClient || shellMode === 'android' || shellMode === 'ios') return 'bottom';
  return userDockEdge;
}

export function resolveDefaultBarMetrics(
  shellMode: ShellMode,
  uiStyle: UIStyle,
  floating: boolean,
  isMobileClient: boolean
): { barThickness: number; floatingGap: number; isFloating: boolean } {
  if (isMobileClient || shellMode === 'android' || shellMode === 'ios') {
    return { barThickness: 64, floatingGap: 8, isFloating: true };
  }
  if (shellMode === 'ubuntu') {
    return { barThickness: 64, floatingGap: 0, isFloating: false };
  }
  if (shellMode === 'mac') {
    return { barThickness: 64, floatingGap: 10, isFloating: true };
  }
  if (shellMode === 'windows' && uiStyle !== 'glassium') {
    // NextGenTaskbar / Glasispect 2 Glass & Material
    return floating
      ? { barThickness: 60, floatingGap: 11, isFloating: true }
      : { barThickness: 52, floatingGap: 0, isFloating: false };
  }
  if (shellMode === 'chromeos') {
    return { barThickness: 52, floatingGap: 8, isFloating: true };
  }
  // Classic edge-flush bars (Gen1, Win11, Win10, Win8/Metro, DeX)
  return { barThickness: 48, floatingGap: 0, isFloating: false };
}

export interface ComputeWorkAreaParams {
  viewportWidth: number;
  viewportHeight: number;
  shellMode: ShellMode;
  uiStyle: UIStyle;
  isMobileClient: boolean;
  dockEdge: DockEdge;
  barThickness: number;
  floating: boolean;
  floatingGap: number;
  isBarHidden: boolean;
  hasTopSystemBar: boolean;
  topSystemBarHeight: number;
  isTopBarHidden: boolean;
  /**
   * When true, hidden bars collapse their reserved inset to 0 so snapped/clamped geometry expands.
   * Default: true.
   */
  collapseHiddenBars?: boolean;
}

/**
 * Single work-area calculator for the entire OS.
 * Derives reserved insets (top/right/bottom/left) and usable { x, y, width, height }
 * solely from viewport size, active edge, measured/default thickness, floating gap,
 * visibility state, and top system bar presence.
 */
export function computeShellWorkArea(params: ComputeWorkAreaParams): ShellWorkArea {
  const vw = Math.max(320, Math.round(params.viewportWidth || 1280));
  const vh = Math.max(220, Math.round(params.viewportHeight || 800));
  const collapseHidden = params.collapseHiddenBars ?? true;

  let top = 0;
  let right = 0;
  let bottom = 0;
  let left = 0;

  // 1. Top system menu bar (macOS / Ubuntu)
  if (params.hasTopSystemBar && !(collapseHidden && params.isTopBarHidden)) {
    top = Math.max(top, Math.max(0, Math.round(params.topSystemBarHeight)));
  }

  // 2. Primary dock / taskbar reservation
  const barVisibleForWorkArea = !(collapseHidden && params.isBarHidden);
  if (barVisibleForWorkArea) {
    const outerSpan = Math.max(
      0,
      Math.round(params.barThickness + (params.floating ? params.floatingGap * 2 : 0))
    );
    switch (params.dockEdge) {
      case 'top':
        top = Math.max(top, outerSpan + (params.hasTopSystemBar ? top : 0));
        break;
      case 'bottom':
        bottom = Math.max(bottom, outerSpan);
        break;
      case 'left':
        left = Math.max(left, outerSpan);
        break;
      case 'right':
        right = Math.max(right, outerSpan);
        break;
    }
  }

  // Guard against over-reserving on ultra-compact viewports
  const maxHorizontalInset = Math.floor(vw * 0.35);
  const maxVerticalInset = Math.floor(vh * 0.35);
  left = Math.min(left, maxHorizontalInset);
  right = Math.min(right, maxHorizontalInset);
  top = Math.min(top, maxVerticalInset);
  bottom = Math.min(bottom, maxVerticalInset);

  const width = Math.max(240, vw - left - right);
  const height = Math.max(180, vh - top - bottom);

  return {
    x: left,
    y: top,
    width,
    height,
    insets: { top, right, bottom, left },
  };
}

/**
 * Computes true fullscreen bounds for maximized windows across all shellModes & mobile clients.
 * Eliminates legacy fixed inset reservations (82px / 114px / 68px) so maximized windows
 * fill the entire 100dvw x 100dvh viewport with zero dead bands.
 */
export function computeMaximizedBounds(
  viewportWidth: number,
  viewportHeight: number
): { left: number; top: number; width: number; height: number } {
  const vw = Math.max(320, Math.round(viewportWidth || 1280));
  const vh = Math.max(220, Math.round(viewportHeight || 800));
  return { left: 0, top: 0, width: vw, height: vh };
}

/**
 * Shared bounding-box overlap test between a visible window rect and a shell bar edge band.
 */
export function doesWindowOverlapShellEdge(
  win: { x: number; y: number; width: number; height: number; maximized?: boolean; minimized?: boolean; closed?: boolean },
  edge: DockEdge,
  barSpanPx: number,
  viewportWidth: number,
  viewportHeight: number
): boolean {
  if (win.minimized || win.closed) return false;
  if (win.maximized) return true;
  const span = Math.max(36, Math.round(barSpanPx));
  switch (edge) {
    case 'top':
      return win.y < span;
    case 'bottom':
      return win.y + win.height > viewportHeight - span;
    case 'left':
      return win.x < span;
    case 'right':
      return win.x + win.width > viewportWidth - span;
  }
}

export function buildShellLayoutState(input: {
  shellMode: ShellMode;
  uiStyle: UIStyle;
  isMobileClient: boolean;
  persisted: ShellLayoutPersisted;
  measuredBarThickness: number | null;
  measuredTopBarHeight: number | null;
  isBarHidden: boolean;
  isTopBarHidden: boolean;
  hasMaximizedWindow?: boolean;
  viewportWidth: number;
  viewportHeight: number;
}): ShellLayoutState {
  const vw = Math.max(320, Math.round(input.viewportWidth || 1280));
  const vh = Math.max(220, Math.round(input.viewportHeight || 800));
  const hasMaximizedWindow = Boolean(input.hasMaximizedWindow);

  const resolvedModePrefs = resolveModePersistedLayout(
    input.persisted,
    input.shellMode,
    input.isMobileClient
  );
  const dockEdge = resolveEffectiveDockEdge(
    input.shellMode,
    resolvedModePrefs.dockEdge,
    input.isMobileClient
  );
  const defaults = resolveDefaultBarMetrics(
    input.shellMode,
    input.uiStyle,
    resolvedModePrefs.floating,
    input.isMobileClient
  );
  const isMeasuredBarThickness =
    typeof input.measuredBarThickness === 'number' &&
    Number.isFinite(input.measuredBarThickness) &&
    input.measuredBarThickness >= 24 &&
    input.measuredBarThickness <= 140;
  const barThickness = isMeasuredBarThickness
    ? Math.round(input.measuredBarThickness!)
    : defaults.barThickness;

  const hasTopSystemBar = resolveHasTopSystemBar(input.shellMode, input.isMobileClient);
  const topSystemBarHeight = hasTopSystemBar
    ? typeof input.measuredTopBarHeight === 'number' &&
      input.measuredTopBarHeight >= 18 &&
      input.measuredTopBarHeight <= 64
      ? Math.round(input.measuredTopBarHeight)
      : resolveDefaultTopSystemBarHeight(input.shellMode, input.isMobileClient)
    : 0;

  const workArea = computeShellWorkArea({
    viewportWidth: vw,
    viewportHeight: vh,
    shellMode: input.shellMode,
    uiStyle: input.uiStyle,
    isMobileClient: input.isMobileClient,
    dockEdge,
    barThickness,
    floating: defaults.isFloating,
    floatingGap: defaults.floatingGap,
    isBarHidden: input.isBarHidden,
    hasTopSystemBar,
    topSystemBarHeight,
    isTopBarHidden: input.isTopBarHidden,
    collapseHiddenBars: true,
  });

  // Stable work area for snapping: expands when hideMode === 'auto-hide',
  // reserves bar space for 'always' / 'smart-hide' so snapped windows stay flush beside the bar
  // and never resize jitterily on transient hover reveal/hide.
  const snapWorkArea = computeShellWorkArea({
    viewportWidth: vw,
    viewportHeight: vh,
    shellMode: input.shellMode,
    uiStyle: input.uiStyle,
    isMobileClient: input.isMobileClient,
    dockEdge,
    barThickness,
    floating: defaults.isFloating,
    floatingGap: defaults.floatingGap,
    isBarHidden: resolvedModePrefs.hideMode === 'auto-hide',
    hasTopSystemBar,
    topSystemBarHeight,
    isTopBarHidden: false,
    collapseHiddenBars: true,
  });

  const maximizedBounds = computeMaximizedBounds(vw, vh);

  return {
    shellMode: input.shellMode,
    uiStyle: input.uiStyle,
    isMobileClient: input.isMobileClient,
    viewportWidth: vw,
    viewportHeight: vh,
    hasMaximizedWindow,
    userDockEdge: resolvedModePrefs.dockEdge,
    dockEdge,
    barThickness,
    isMeasuredBarThickness,
    floating: defaults.isFloating,
    floatingGap: defaults.floatingGap,
    hideMode: resolvedModePrefs.hideMode,
    isBarHidden: input.isBarHidden,
    hasTopSystemBar,
    topSystemBarHeight,
    isTopBarHidden: input.isTopBarHidden,
    insets: workArea.insets,
    workArea,
    snapWorkArea,
    maximizedBounds,
  };
}

/**
 * Syncs the unified shell layout state to CSS custom properties and data attributes on `<html>`,
 * allowing both React components and CSS rules to read the single source of truth.
 */
export function syncShellLayoutCssVars(layout: ShellLayoutState): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-dock-edge', layout.dockEdge);
  root.setAttribute('data-dock-hide-mode', layout.hideMode);
  root.setAttribute('data-dock-hidden', layout.isBarHidden ? 'true' : 'false');
  root.setAttribute('data-has-maximized', layout.hasMaximizedWindow ? 'true' : 'false');
  root.style.setProperty('--shell-inset-top', `${layout.insets.top}px`);
  root.style.setProperty('--shell-inset-right', `${layout.insets.right}px`);
  root.style.setProperty('--shell-inset-bottom', `${layout.insets.bottom}px`);
  root.style.setProperty('--shell-inset-left', `${layout.insets.left}px`);
  root.style.setProperty('--shell-bar-thickness', `${layout.barThickness}px`);
  root.style.setProperty('--shell-top-bar-height', `${layout.topSystemBarHeight}px`);
}

/**
 * Reads the current reserved insets from root CSS vars for pure non-React helpers (e.g. clampWindowRect).
 */
export function readCurrentShellInsetsFromDom(): ShellBarInsets {
  if (typeof document === 'undefined') {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }
  const style = document.documentElement.style;
  const parsePx = (name: string): number => {
    const val = parseFloat(style.getPropertyValue(name));
    return Number.isFinite(val) && val >= 0 ? Math.round(val) : 0;
  };
  return {
    top: parsePx('--shell-inset-top'),
    right: parsePx('--shell-inset-right'),
    bottom: parsePx('--shell-inset-bottom'),
    left: parsePx('--shell-inset-left'),
  };
}

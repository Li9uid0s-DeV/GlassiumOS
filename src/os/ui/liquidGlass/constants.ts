/**
 * Tunable physical and optical constants for GlassiumOS Liquid Glass Controls
 * (iOS 26 press-to-glass segmented controls — scoped strictly to AI Assistant App).
 */

export interface SpringConfig {
  stiffness: number;
  damping: number;
  mass: number;
}

/**
 * Lift spring (0 = quiet resting pill -> 1 = lifted refractive glass lens).
 * Tuned for crisp iOS-like activation on press and soft damped settle on release.
 */
export const LG_SPRING_LIFT: SpringConfig = {
  stiffness: 520,
  damping: 32,
  mass: 1,
};

/**
 * Horizontal pill position spring when snapping to a selected segment.
 * Slight under-damping (~0.72 damping ratio) gives a natural tactile bounce on release.
 */
export const LG_SPRING_POSITION: SpringConfig = {
  stiffness: 460,
  damping: 31,
  mass: 1,
};

/**
 * Maximum lens expansion while pressed/dragged (1.32x, within 1.3–1.4x target).
 * Applied solely via CSS transform so surrounding layout never shifts.
 */
export const LG_LENS_SCALE_MAX = 1.32;

/** Maximum SDF refraction displacement scale (px) at lift = 1. */
export const LG_DISPLACEMENT_MAX_SCALE = 24;

/** Fallback fake-lens displacement scale (px) at lift = 1 for Safari/Firefox. */
export const LG_FALLBACK_DISPLACEMENT_SCALE = 11;

/** Rim width ratio relative to half-height of the capsule SDF (0..0.95). */
export const LG_RIM_RATIO = 0.56;

/** Curvature exponent for convex glass rim refraction profile. */
export const LG_GLASS_THICKNESS = 1.35;

/**
 * Subtle 3-pass RGB chromatic aberration ratios along the lens rim.
 * Kept gentle so text underneath stays sharply readable.
 */
export const LG_CHROMATIC_ABERRATION = {
  enabled: true,
  rMultiplier: 1.12,
  gMultiplier: 1.0,
  bMultiplier: 0.88,
} as const;

/** Maximum velocity-driven stretch along travel axis (inverse squash on Y). */
export const LG_VELOCITY_STRETCH_MAX = 0.085;

/** Rubber-band overshoot resistance past first/last segment bounds. */
export const LG_RUBBER_BAND_FACTOR = 0.28;
export const LG_RUBBER_BAND_MAX_PX = 18;

/** Threshold below which lift is snapped to 0 and all SVG/backdrop filters are disabled. */
export const LG_IDLE_EPSILON = 0.004;

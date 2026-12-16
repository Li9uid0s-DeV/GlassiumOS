import * as THREE from 'three';

/**
 * Style surface profile rendered outside the burning hole (departing Old UI design)
 * so outside = old design and inside = live newly selected React UI design.
 */
export interface StyleSurfaceProfile {
  styleIndex: number;
  baseColor: [number, number, number];
  primaryColor: [number, number, number];
  secondaryColor: [number, number, number];
}

export const STYLE_SURFACE_PROFILES: Record<string, StyleSurfaceProfile> = {
  obsidian: {
    styleIndex: 0,
    baseColor: [0.012, 0.014, 0.022],
    primaryColor: [0.07, 0.09, 0.14],
    secondaryColor: [0.22, 0.17, 0.08],
  },
  'glasispect2-glass': {
    styleIndex: 1,
    baseColor: [0.025, 0.065, 0.135],
    primaryColor: [0.16, 0.56, 0.88],
    secondaryColor: [0.76, 0.34, 0.62],
  },
  'glasispect2-material': {
    styleIndex: 2,
    baseColor: [0.135, 0.018, 0.042],
    primaryColor: [0.46, 0.065, 0.155],
    secondaryColor: [0.92, 0.28, 0.45],
  },
  glassium: {
    styleIndex: 3,
    baseColor: [0.018, 0.075, 0.115],
    primaryColor: [0.04, 0.52, 0.66],
    secondaryColor: [0.2, 0.24, 0.56],
  },
  windows11: {
    styleIndex: 4,
    baseColor: [0.045, 0.075, 0.155],
    primaryColor: [0.18, 0.46, 0.92],
    secondaryColor: [0.42, 0.68, 0.98],
  },
  windows10: {
    styleIndex: 5,
    baseColor: [0.015, 0.032, 0.078],
    primaryColor: [0.04, 0.38, 0.68],
    secondaryColor: [0.08, 0.18, 0.36],
  },
  windows8: {
    styleIndex: 6,
    baseColor: [0.02, 0.13, 0.14],
    primaryColor: [0.06, 0.46, 0.44],
    secondaryColor: [0.04, 0.32, 0.54],
  },
  macos: {
    styleIndex: 7,
    baseColor: [0.065, 0.042, 0.115],
    primaryColor: [0.68, 0.22, 0.42],
    secondaryColor: [0.85, 0.46, 0.24],
  },
  mac: {
    styleIndex: 7,
    baseColor: [0.065, 0.042, 0.115],
    primaryColor: [0.68, 0.22, 0.42],
    secondaryColor: [0.85, 0.46, 0.24],
  },
  ubuntu: {
    styleIndex: 8,
    baseColor: [0.125, 0.012, 0.088],
    primaryColor: [0.38, 0.13, 0.31],
    secondaryColor: [0.88, 0.38, 0.11],
  },
  chromeos: {
    styleIndex: 9,
    baseColor: [0.042, 0.085, 0.095],
    primaryColor: [0.12, 0.52, 0.46],
    secondaryColor: [0.34, 0.58, 0.86],
  },
  material3: {
    styleIndex: 9,
    baseColor: [0.042, 0.085, 0.095],
    primaryColor: [0.12, 0.52, 0.46],
    secondaryColor: [0.34, 0.58, 0.86],
  },
  'one-ui': {
    styleIndex: 4,
    baseColor: [0.032, 0.048, 0.105],
    primaryColor: [0.22, 0.44, 0.88],
    secondaryColor: [0.46, 0.34, 0.84],
  },
  dex: {
    styleIndex: 4,
    baseColor: [0.032, 0.048, 0.105],
    primaryColor: [0.22, 0.44, 0.88],
    secondaryColor: [0.46, 0.34, 0.84],
  },
};

export function resolveStyleSurfaceProfile(
  styleId?: string,
  customRgb?: [number, number, number],
  customSecondaryRgb?: [number, number, number]
): StyleSurfaceProfile {
  if (!styleId) return STYLE_SURFACE_PROFILES.obsidian;
  const key = styleId.toLowerCase();
  const base = STYLE_SURFACE_PROFILES[key] ?? STYLE_SURFACE_PROFILES.obsidian;
  if (key === 'glasispect2-material' && customRgb) {
    const r1 = customRgb[0] / 255;
    const g1 = customRgb[1] / 255;
    const b1 = customRgb[2] / 255;
    const r2 = (customSecondaryRgb ? customSecondaryRgb[0] : Math.min(255, customRgb[0] + 50)) / 255;
    const g2 = (customSecondaryRgb ? customSecondaryRgb[1] : Math.min(255, customRgb[1] + 50)) / 255;
    const b2 = (customSecondaryRgb ? customSecondaryRgb[2] : Math.min(255, customRgb[2] + 50)) / 255;
    return {
      styleIndex: 2,
      baseColor: [r1 * 0.22, g1 * 0.22, b1 * 0.22],
      primaryColor: [r1 * 0.62, g1 * 0.62, b1 * 0.62],
      secondaryColor: [r2 * 0.92, g2 * 0.92, b2 * 0.92],
    };
  }
  return base;
}

/**
 * Shared GLSL 2D Simplex Noise + Multi-Octave Domain-Warped fBm Paper-Burn Field.
 * Used identically in both Pass 1 (Cutout/Scorch) and Pass 2 (HDR Emissive Burn Rim)
 * so the charred paper edge and incandescent golden fire remain 100% pixel-locked.
 */
const GLSL_BURN_NOISE_LIBRARY = /* glsl */ `
vec3 mod289v3(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 mod289v2(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 permute3(vec3 x) { return mod289v3(((x * 34.0) + 1.0) * x); }

float snoise(vec2 v) {
  const vec4 C = vec4(
    0.211324865405187,
    0.366025403784439,
    -0.577350269189626,
    0.024390243902439
  );
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod289v2(i);
  vec3 p = permute3(permute3(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

const mat2 FBM_ROT = mat2(0.80, 0.60, -0.60, 0.80);

float fbm5(vec2 p) {
  float value = 0.0;
  float amp = 0.50;
  float freq = 1.0;
  for (int i = 0; i < 5; i++) {
    value += amp * (snoise(p * freq) * 0.5 + 0.5);
    p = FBM_ROT * p;
    freq *= 2.04;
    amp *= 0.50;
  }
  return value;
}

float fbm3(vec2 p) {
  float value = 0.0;
  float amp = 0.54;
  float freq = 1.0;
  for (int i = 0; i < 3; i++) {
    value += amp * (snoise(p * freq) * 0.5 + 0.5);
    p = FBM_ROT * p;
    freq *= 2.06;
    amp *= 0.48;
  }
  return value;
}

/**
 * Evaluates the exact organic paper-burn signed distance field.
 * Returns:
 *  < 0.0 : Inside the burned hole (New UI revealed)
 *  = 0.0 : Active incandescent paper-burning contour
 *  > 0.0 : Outside unburned paper (Old UI + heat scorch zone near 0)
 */
float evalBurnField(
  vec2 uv,
  vec2 origin,
  vec2 resolution,
  float radius,
  float seed,
  float timeSec,
  out float fiberDetail
) {
  vec2 aspect = vec2(resolution.x / max(1.0, resolution.y), 1.0);
  vec2 rel = (uv - origin) * aspect;
  float radialDist = length(rel);

  vec2 seedOffset = vec2(seed * 1.371, seed * 2.193);
  vec2 coord = rel * 2.35 + seedOffset;

  // Two-stage domain warping produces organic, irregular paper-burn tongues and bays
  vec2 warp = vec2(
    fbm3(coord * 0.88 + vec2(0.0, timeSec * 0.045)),
    fbm3(coord * 0.88 + vec2(5.2, 1.3 - timeSec * 0.038))
  );

  float macroBurn = fbm5(coord * 1.15 + warp * 1.38 + vec2(timeSec * 0.055, -timeSec * 0.042));
  fiberDetail = snoise(rel * 15.5 + warp * 3.4 + seedOffset * 1.7);

  // Subtle angular organic asymmetry so the hole is never a simple circle
  float angle = atan(rel.y, rel.x);
  float asym =
    sin(angle * 3.0 + seed * 4.1) * 0.032 +
    cos(angle * 5.0 - seed * 2.7) * 0.021 +
    sin(angle * 7.0 + seed * 6.3) * 0.012;

  float noiseDisplacement = (macroBurn - 0.5) * 0.34 + fiberDetail * 0.024 + asym;
  // Soften displacement right at the tiny ignition pinprick so the hole always starts cleanly on click point
  float radialWeight = smoothstep(0.0, 0.14, radialDist + max(0.0, radius) * 0.65);

  return radialDist + noiseDisplacement * (0.28 + 0.72 * radialWeight) - radius;
}
`;

export const FULLSCREEN_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * Pass 1: Departing Old OS UI Surface + Heat-Scorched Paper Border + Pixel-Exact Transparent Cutout Hole.
 * Outside the burning edge: crisp procedural representation of the departing OS style + dark charred ember border.
 * Inside the burned hole: alpha = 0.0 so the live interactive NEW React UI is revealed seamlessly.
 */
export const BURN_CUTOUT_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform vec2 uResolution;
uniform vec2 uOrigin;
uniform float uRadius;
uniform float uProgress;
uniform float uSeed;
uniform float uTime;
uniform float uActive;
uniform float uOldStyleIndex;
uniform vec3 uOldBaseColor;
uniform vec3 uOldPrimaryColor;
uniform vec3 uOldSecondaryColor;

varying vec2 vUv;

${GLSL_BURN_NOISE_LIBRARY}

vec3 renderDepartingStyleSurface(vec2 uv) {
  vec2 aspect = vec2(uResolution.x / max(1.0, uResolution.y), 1.0);
  vec2 centered = (uv - 0.5) * aspect;
  float vignette = smoothstep(1.35, 0.18, length(centered));

  vec3 col = mix(uOldBaseColor, uOldPrimaryColor, smoothstep(0.0, 1.0, uv.y * 0.7 + (1.0 - uv.x) * 0.3) * 0.62);

  // Style 1: Glasispect UI 2: Glass — refractive diagonal prism caustic bands
  if (abs(uOldStyleIndex - 1.0) < 0.5) {
    float prismWave = sin((uv.x * 5.2 + uv.y * 3.4) + uTime * 0.25) * 0.5 + 0.5;
    float sheen = smoothstep(0.35, 0.92, prismWave);
    col += uOldPrimaryColor * sheen * 0.28;
    col += uOldSecondaryColor * (1.0 - sheen) * 0.24 * smoothstep(0.15, 0.95, uv.x);
    float glassLine = smoothstep(0.985, 1.0, sin((uv.x - uv.y) * 26.0) * 0.5 + 0.5);
    col += vec3(0.75, 0.92, 1.0) * glassLine * 0.12;
  }
  // Style 2: Glasispect UI 2: Material — pebble leather micro-grain & brushed bronze sheen
  else if (abs(uOldStyleIndex - 2.0) < 0.5) {
    float grain = snoise(uv * uResolution * 0.14);
    float pebble = smoothstep(-0.2, 0.65, grain);
    float brushed = snoise(vec2(uv.x * 4.0, uv.y * 160.0)) * 0.035;
    col = mix(uOldBaseColor, uOldPrimaryColor, 0.45 + pebble * 0.22) + vec3(brushed);
    float warmSpot = exp(-length((uv - vec2(0.24, 0.78)) * aspect) * 2.1);
    col += uOldSecondaryColor * warmSpot * 0.32;
  }
  // Style 4: Windows 11 — centered Fluent Bloom luminous silk petals
  else if (abs(uOldStyleIndex - 4.0) < 0.5) {
    float r = length((uv - vec2(0.5, 0.48)) * aspect);
    float petal = sin(atan(uv.y - 0.48, uv.x - 0.5) * 4.0 + r * 5.5) * 0.5 + 0.5;
    float bloom = exp(-r * 2.45) * (0.65 + 0.45 * petal);
    col = mix(uOldBaseColor, uOldPrimaryColor, bloom * 0.85) + uOldSecondaryColor * (bloom * bloom) * 0.45;
  }
  // Style 6: Windows 8.1 — subtle Metro architectural tile grid
  else if (abs(uOldStyleIndex - 6.0) < 0.5) {
    vec2 cell = fract(uv * vec2(18.0, 10.0));
    float lineX = smoothstep(0.032, 0.0, min(cell.x, 1.0 - cell.x));
    float lineY = smoothstep(0.032, 0.0, min(cell.y, 1.0 - cell.y));
    float line = max(lineX, lineY);
    col = mix(uOldBaseColor, uOldPrimaryColor, uv.x * 0.55 + uv.y * 0.35);
    col += vec3(0.22, 0.75, 0.72) * line * 0.08;
  }
  // Style 7: macOS — Aqua twilight atmospheric orbs
  else if (abs(uOldStyleIndex - 7.0) < 0.5) {
    float orbA = exp(-length((uv - vec2(0.26, 0.76)) * aspect) * 1.9);
    float orbB = exp(-length((uv - vec2(0.76, 0.28)) * aspect) * 1.85);
    col = uOldBaseColor + uOldPrimaryColor * orbA * 0.52 + uOldSecondaryColor * orbB * 0.45;
  }
  // Style 8: Ubuntu — Yaru aubergine & warm orange aura
  else if (abs(uOldStyleIndex - 8.0) < 0.5) {
    float aura = exp(-length((uv - vec2(0.78, 0.72)) * aspect) * 1.75);
    col = mix(uOldBaseColor, uOldPrimaryColor, uv.y * 0.68) + uOldSecondaryColor * aura * 0.48;
  }
  // Style 0 / 3 / 5 / 9: Obsidian / Classic Glasispect / Windows 10 / ChromeOS
  else {
    float diag = exp(-abs((uv.x - 0.5) * 1.4 - (uv.y - 0.5) * 0.9) * 3.8);
    col += uOldSecondaryColor * diag * 0.22;
    float ambient = exp(-length((uv - vec2(0.32, 0.72)) * aspect) * 1.8);
    col += uOldPrimaryColor * ambient * 0.25;
  }

  // Subtle fine paper/glass surface grain so the departing sheet feels tactile as it burns
  float microTex = snoise(uv * 240.0) * 0.012;
  col = col * (0.74 + 0.26 * vignette) + vec3(microTex);
  return max(col, vec3(0.0));
}

void main() {
  if (uActive < 0.001) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float fiber = 0.0;
  float burnSDF = evalBurnField(vUv, uOrigin, uResolution, uRadius, uSeed, uTime, fiber);

  // Pixel-exact anti-aliased hole mask:
  // Inside hole (burnSDF < 0) -> 0.0 (transparent, live new UI visible)
  // Outside hole (burnSDF > 0) -> 1.0 (departing old UI surface)
  float pixelWidth = max(0.0024, 2.4 / max(1.0, uResolution.y));
  float paperAlpha = smoothstep(-pixelWidth, pixelWidth, burnSDF);

  // Gracefully release remaining veil only at the final 6% after all corners have burned out
  float endRelease = 1.0 - smoothstep(0.94, 1.0, uProgress);
  paperAlpha *= endRelease * uActive;

  if (paperAlpha <= 0.001) {
    gl_FragColor = vec4(0.0);
    return;
  }

  vec3 surface = renderDepartingStyleSurface(vUv);

  // Physical paper heat-scorch darkening right ahead of the combustion boundary
  float scorchZone = 1.0 - smoothstep(0.0, 0.095 + fiber * 0.018, burnSDF);
  float charEdge = 1.0 - smoothstep(0.0, 0.032, burnSDF);
  vec3 scorchedPaper = vec3(0.045, 0.018, 0.006);
  vec3 charredAsh = vec3(0.012, 0.005, 0.002);

  surface = mix(surface, scorchedPaper, scorchZone * 0.78);
  surface = mix(surface, charredAsh, charEdge * 0.92);

  // Faint ember warmth bleeding slightly into the scorched paper fibers
  float heatBleed = exp(-max(0.0, burnSDF) * 58.0) * (0.65 + 0.35 * fiber);
  surface += vec3(0.45, 0.14, 0.015) * heatBleed;

  gl_FragColor = vec4(surface, paperAlpha);
}
`;

/**
 * Pass 2A: HDR Optical Burn Edge Emissive Shader (Rendered into UnrealBloomPass).
 * Physically-inspired blackbody / platinum-gold luminance ramp:
 *   Core: Incandescent Platinum White (HDR > 2.6)
 *   Mid:  Champagne Gold (HDR ~ 1.8)
 *   Edge: Deep Amber & Smoldering Ember Pores (HDR ~ 1.0)
 */
export const BURN_EMISSIVE_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform vec2 uResolution;
uniform vec2 uOrigin;
uniform float uRadius;
uniform float uProgress;
uniform float uSeed;
uniform float uTime;
uniform float uActive;
uniform float uIntensity;
uniform vec3 uNewAccentColor;
uniform vec2 uPointerUv;
uniform float uCursorHaloStrength;
uniform vec4 uRippleData[8];

varying vec2 vUv;

${GLSL_BURN_NOISE_LIBRARY}

void main() {
  vec3 hdrGlow = vec3(0.0);

  // 1. Active Paper-Burn HDR Incandescent Contour
  if (uActive > 0.001) {
    float fiber = 0.0;
    float burnSDF = evalBurnField(vUv, uOrigin, uResolution, uRadius, uSeed, uTime, fiber);

    // Envelope: ignites immediately on click, remains richly glowing across the slow 4s sweep, fades out smoothly at corners
    float envelope = smoothstep(0.0, 0.035, uProgress) * (1.0 - smoothstep(0.86, 1.0, uProgress));
    float burnGain = envelope * uActive * uIntensity;

    if (burnGain > 0.001 && burnSDF > -0.14 && burnSDF < 0.18) {
      vec2 aspect = vec2(uResolution.x / max(1.0, uResolution.y), 1.0);
      vec2 rel = (vUv - uOrigin) * aspect;

      // Living flame flicker & paper fiber crackle along the burning perimeter
      float flickerA = snoise(rel * 19.0 + vec2(uTime * 2.1, -uTime * 1.7) + uSeed * 2.3);
      float flickerB = snoise(rel * 38.0 + vec2(-uTime * 3.4, uTime * 2.6) + uSeed * 4.1);
      float lifeFlicker = 0.80 + 0.24 * flickerA + 0.14 * flickerB;

      // Distance from the incandescent combustion ridge (biased slightly onto the burning rim)
      float dCore = abs(burnSDF - 0.003);
      float dGold = abs(burnSDF - 0.008);
      float dAmber = abs(burnSDF - 0.017);

      // Sharp incandescent platinum-white core (HDR luminance > 2.6 drives rich UnrealBloom halo)
      float coreT = dCore / 0.0052;
      float coreBand = exp(-(coreT * coreT));
      // Smooth champagne-gold luminous mid-band
      float goldT = dGold / 0.0165;
      float goldBand = exp(-(goldT * goldT));
      // Broad deep-amber thermal glow spilling onto scorched paper & hole edge
      float amberT = dAmber / 0.044;
      float amberBand = exp(-(amberT * amberT));

      // Smoldering ember pores glowing inside the freshly scorched paper zone (0.008 .. 0.075)
      float scorchMask = smoothstep(0.004, 0.016, burnSDF) * (1.0 - smoothstep(0.025, 0.078, burnSDF));
      float poreNoise = snoise(rel * 46.0 + vec2(uSeed * 5.7, uTime * 0.55));
      float emberPores = smoothstep(0.56, 0.92, poreNoise) * scorchMask;

      // Subtle chromatic champagne/new-accent whisper right inside the opened lip
      float innerRimMask = smoothstep(-0.045, -0.002, burnSDF) * (1.0 - smoothstep(-0.002, 0.008, burnSDF));

      vec3 platinumCore = vec3(2.95, 2.78, 2.38);
      vec3 champagneGold = vec3(1.98, 1.44, 0.54);
      vec3 deepAmber = vec3(1.22, 0.40, 0.045);

      vec3 fireColor =
        platinumCore * coreBand * (0.95 + 0.35 * lifeFlicker) +
        champagneGold * goldBand * (0.82 + 0.24 * lifeFlicker) +
        deepAmber * amberBand * (0.72 + 0.20 * lifeFlicker) +
        vec3(2.2, 0.85, 0.14) * emberPores * 1.15 +
        mix(champagneGold, uNewAccentColor * 1.25, 0.28) * innerRimMask * 0.26;

      hdrGlow += fireColor * burnGain;
    }
  }

  // 2. Glasispect UI 2: Glass — Real-Time Fluid Cursor Ripples & Chromatic Caustics
  if (uCursorHaloStrength > 0.005) {
    vec2 aspect = vec2(uResolution.x / max(1.0, uResolution.y), 1.0);
    float dPtr = length((vUv - uPointerUv) * aspect);
    float caustic = exp(-dPtr * dPtr * 42.0) * 0.13 * uCursorHaloStrength;
    hdrGlow += mix(vec3(0.72, 0.92, 1.05), uNewAccentColor, 0.42) * caustic;

    for (int i = 0; i < 8; i++) {
      vec4 rip = uRippleData[i];
      float age = rip.z;
      float strength = rip.w;
      if (strength > 0.004 && age >= 0.0 && age < 1.35) {
        vec2 rRel = (vUv - rip.xy) * aspect;
        float dist = length(rRel);
        // Smooth fluid wave front expanding outward with gentle organic surface wobble
        float waveRadius = age * (0.28 + strength * 0.14);
        float lifeRaw = clamp(1.0 - age / 1.35, 0.0, 1.0);
        float lifeFade = (lifeRaw * lifeRaw) * strength * uCursorHaloStrength;
        float wobble = snoise(rRel * 16.0 + vec2(uTime * 1.4, float(i) * 3.1)) * 0.0055;
        float ringDelta = dist - waveRadius + wobble;

        // Chromatic RGB dispersion split along the curved glass ripple crest (Cyan / White / Rose)
        // Use safe multiplication (never pow(negative, 2.0) which is NaN in GLSL ES!)
        float rT = (ringDelta - 0.0055) / 0.0105;
        float gT = ringDelta / 0.0085;
        float bT = (ringDelta + 0.0055) / 0.0105;
        float bandR = exp(-(rT * rT));
        float bandG = exp(-(gT * gT));
        float bandB = exp(-(bT * bT));

        // Secondary trailing fluid harmonic ring
        float trailDelta = dist - max(0.0, waveRadius - 0.036) + wobble * 0.7;
        float trailT = trailDelta / 0.012;
        float trailRing = exp(-(trailT * trailT)) * 0.34;

        vec3 prismWave = vec3(
          bandR * 0.92 + bandG * 0.45 + trailRing * 0.55,
          bandG * 0.98 + bandB * 0.35 + trailRing * 0.72,
          bandB * 1.18 + bandG * 0.55 + trailRing * 0.95
        );
        hdrGlow += prismWave * lifeFade * 0.42;
      }
    }
  }

  gl_FragColor = vec4(hdrGlow, 1.0);
}
`;

/**
 * Pass 2B: Ultra-Fine PS5 Home Screen Golden Micro-Particles & Inward-Flowing Burn Rim Sparks.
 * Rendered via THREE.Points with AdditiveBlending into the HDR Bloom pass.
 */
export const MICRO_PARTICLE_VERTEX_SHADER = /* glsl */ `
precision highp float;

attribute float aSize;
attribute float aAlpha;
attribute float aTemp;
attribute float aDepth;
attribute float aTwinkle;

uniform float uPixelRatio;
uniform float uTime;

varying float vAlpha;
varying float vTemp;
varying float vDepth;
varying float vTwinkle;

void main() {
  vAlpha = aAlpha;
  vTemp = aTemp;
  vDepth = aDepth;
  vTwinkle = 0.68 + 0.32 * sin(uTime * 3.4 + aTwinkle);

  gl_Position = vec4(position.xy, 0.0, 1.0);
  // Keep particle diameters exquisitely fine and crisp on every DPI
  float sizePulse = 0.88 + 0.18 * vTwinkle;
  gl_PointSize = clamp(aSize * sizePulse * uPixelRatio, 1.25, 22.0);
}
`;

export const MICRO_PARTICLE_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying float vAlpha;
varying float vTemp;
varying float vDepth;
varying float vTwinkle;

void main() {
  if (vAlpha <= 0.002) discard;

  vec2 c = gl_PointCoord - vec2(0.5);
  float r = length(c) * 2.0; // 0 at center, 1 at disc edge
  if (r > 1.0) discard;

  // Optical Point Spread Function:
  // vDepth near 0.0 -> ultra-sharp pinpoint PS5 micro-ember / gold dust
  // vDepth near 1.0 -> delicate out-of-focus foreground optical bokeh disc
  float sharpCore = exp(-r * r * 14.5);
  float sharpHalo = exp(-r * r * 3.8) * 0.52;
  float sharpPsf = sharpCore + sharpHalo;

  float bokehDisc = smoothstep(1.0, 0.62, r) * (0.42 + 0.24 * smoothstep(0.45, 0.84, r));
  float bokehCenter = exp(-r * r * 4.5) * 0.28;
  float bokehPsf = bokehDisc + bokehCenter;

  float psf = mix(sharpPsf, bokehPsf, smoothstep(0.55, 1.0, vDepth));

  // Color temperature ramp:
  // 1.0 = incandescent platinum white-gold -> 0.55 = champagne gold -> 0.0 = warm deep amber
  vec3 deepAmber = vec3(1.15, 0.44, 0.07);
  vec3 champagne = vec3(1.85, 1.38, 0.56);
  vec3 platinum = vec3(2.80, 2.62, 2.18);

  vec3 color = mix(
    mix(deepAmber, champagne, smoothstep(0.0, 0.58, vTemp)),
    platinum,
    smoothstep(0.55, 1.0, vTemp)
  );

  // Subtle boost for crisp focal cores so UnrealBloomPass catches them cleanly
  float hdrGain = mix(1.45, 0.62, smoothstep(0.55, 1.0, vDepth));
  vec3 finalRgb = color * psf * vAlpha * vTwinkle * hdrGain;

  gl_FragColor = vec4(finalRgb, 1.0);
}
`;

/**
 * Pass 3: Alpha-Preserving HDR Composite Pass (ACES Filmic Tone Mapping).
 * Combines:
 *   - tCutout: Pass 1 (Old UI outside burn hole, alpha = 0 inside hole)
 *   - tDiffuse: Pass 2 (HDR Bloomed glowing edge + ultra-fine golden micro-particles)
 * Produces valid premultiplied RGBA (rgb <= a) with ZERO black halos so the live React UI
 * shines through the burned hole at 100% clarity while golden bloom & particles float over it.
 */
export const ALPHA_BLOOM_COMPOSITE_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tCutout: { value: null as THREE.Texture | null },
    uExposure: { value: 1.08 },
  },
  vertexShader: FULLSCREEN_VERTEX_SHADER,
  fragmentShader: /* glsl */ `
precision highp float;

uniform sampler2D tDiffuse;
uniform sampler2D tCutout;
uniform float uExposure;

varying vec2 vUv;

vec3 acesFilmic(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  vec4 cutout = texture2D(tCutout, vUv);
  vec3 rawHdr = texture2D(tDiffuse, vUv).rgb * uExposure;
  // Guard against any negative / non-finite texel values from FBO filtering
  vec3 hdrLight = clamp(max(rawHdr, vec3(0.0)), vec3(0.0), vec3(64.0));

  // Filmic tone mapping preserves silky platinum-white -> champagne-gold -> deep-amber gradations
  vec3 bloomSdr = acesFilmic(hdrLight);

  // Safe sRGB conversion without ever evaluating pow(0.0, y) (undefined / NaN in GLSL ES!)
  vec3 safeGamma = pow(max(bloomSdr, vec3(1e-5)), vec3(1.0 / 2.2));
  bloomSdr = mix(vec3(0.0), safeGamma, step(vec3(1e-5), bloomSdr));

  float bloomPeak = max(bloomSdr.r, max(bloomSdr.g, bloomSdr.b));

  // Premultiplied alpha compositing over live React DOM:
  // Inside hole (cutout.a == 0): outputs (bloomSdr, bloomPeak) -> valid premul RGB <= A, zero dark halo!
  // Outside hole (cutout.a == 1): outputs old UI + scorch + additive burning edge glow.
  float cutA = clamp(cutout.a, 0.0, 1.0);
  vec3 premulRgb = max(cutout.rgb, vec3(0.0)) * cutA + bloomSdr;
  float outAlpha = clamp(cutA + bloomPeak, 0.0, 1.0);

  // Clamp rgb strictly <= outAlpha so CoreAnimation / Skia premultiplied compositors never artifact
  premulRgb = clamp(min(premulRgb, vec3(outAlpha)), vec3(0.0), vec3(1.0));

  gl_FragColor = vec4(premulRgb, outAlpha);
}
`,
};

/**
 * Software-WebGL Single-Pass Analytic Bloom Fallback Shader.
 * Automatically activated when WEBGL_debug_renderer_info reports SwiftShader/llvmpipe
 * so there is zero multi-pass bloom overhead while preserving the exact paper-burn look.
 */
export const SOFTWARE_SINGLEPASS_BURN_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform vec2 uResolution;
uniform vec2 uOrigin;
uniform float uRadius;
uniform float uProgress;
uniform float uSeed;
uniform float uTime;
uniform float uActive;
uniform float uIntensity;
uniform vec3 uOldBaseColor;
uniform vec3 uOldPrimaryColor;
uniform vec3 uOldSecondaryColor;

varying vec2 vUv;

${GLSL_BURN_NOISE_LIBRARY}

void main() {
  if (uActive < 0.001) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float fiber = 0.0;
  float burnSDF = evalBurnField(vUv, uOrigin, uResolution, uRadius, uSeed, uTime, fiber);

  float paperAlpha = smoothstep(-0.004, 0.004, burnSDF) * (1.0 - smoothstep(0.94, 1.0, uProgress)) * uActive;
  vec3 surface = mix(uOldBaseColor, uOldPrimaryColor, vUv.y * 0.55 + (1.0 - vUv.x) * 0.35);
  float scorch = 1.0 - smoothstep(0.0, 0.085, burnSDF);
  surface = mix(surface, vec3(0.025, 0.01, 0.004), scorch * 0.82);

  float envelope = smoothstep(0.0, 0.035, uProgress) * (1.0 - smoothstep(0.86, 1.0, uProgress)) * uActive * uIntensity;
  float coreT = abs(burnSDF - 0.003) / 0.006;
  float goldT = abs(burnSDF - 0.008) / 0.022;
  float amberT = abs(burnSDF - 0.014) / 0.068;
  float coreBand = exp(-(coreT * coreT));
  float goldBand = exp(-(goldT * goldT));
  float amberHalo = exp(-(amberT * amberT));

  vec3 glow =
    vec3(1.0, 0.98, 0.90) * coreBand * 1.15 +
    vec3(0.98, 0.78, 0.36) * goldBand * 0.85 +
    vec3(0.78, 0.32, 0.05) * amberHalo * 0.55;
  glow = clamp(glow * envelope, 0.0, 1.0);

  float glowPeak = max(glow.r, max(glow.g, glow.b));
  float outAlpha = clamp(paperAlpha + glowPeak, 0.0, 1.0);
  vec3 premulRgb = min(surface * paperAlpha + glow, vec3(outAlpha));

  gl_FragColor = vec4(premulRgb, outAlpha);
}
`;

// ============================================================================
// CPU-Matched Simplex + fBm Paper-Burn Contour Sampler (for Exact Edge Spawning)
// Ensures every ultra-fine golden micro-particle spawns dead-on the burning rim
// and flows INWARD into the newly burned hole!
// ============================================================================

const F2 = 0.5 * (Math.sqrt(3.0) - 1.0);
const G2 = (3.0 - Math.sqrt(3.0)) / 6.0;

function fract(x: number): number {
  return x - Math.floor(x);
}

function mod289(x: number): number {
  return x - Math.floor(x * (1.0 / 289.0)) * 289.0;
}

function permute1(x: number): number {
  return mod289((x * 34.0 + 1.0) * x);
}

/**
 * Exact JS port of the GLSL 2D Simplex noise above so CPU particle spawning
 * aligns with the GPU paper-burn contour for any random seed.
 */
export function snoise2D(vx: number, vy: number): number {
  const s = (vx + vy) * F2;
  const ix = Math.floor(vx + s);
  const iy = Math.floor(vy + s);
  const t = (ix + iy) * G2;
  const x0 = vx - ix + t;
  const y0 = vy - iy + t;

  const i1x = x0 > y0 ? 1.0 : 0.0;
  const i1y = x0 > y0 ? 0.0 : 1.0;

  const x1 = x0 - i1x + G2;
  const y1 = y0 - i1y + G2;
  const x2 = x0 - 1.0 + 2.0 * G2;
  const y2 = y0 - 1.0 + 2.0 * G2;

  const miX = mod289(ix);
  const miY = mod289(iy);

  const p0 = permute1(permute1(miY) + miX);
  const p1 = permute1(permute1(miY + i1y) + miX + i1x);
  const p2 = permute1(permute1(miY + 1.0) + miX + 1.0);

  let m0 = Math.max(0.5 - (x0 * x0 + y0 * y0), 0.0);
  let m1 = Math.max(0.5 - (x1 * x1 + y1 * y1), 0.0);
  let m2 = Math.max(0.5 - (x2 * x2 + y2 * y2), 0.0);
  m0 = m0 * m0 * m0 * m0;
  m1 = m1 * m1 * m1 * m1;
  m2 = m2 * m2 * m2 * m2;

  const gx0 = 2.0 * fract(p0 * (1.0 / 41.0)) - 1.0;
  const gx1 = 2.0 * fract(p1 * (1.0 / 41.0)) - 1.0;
  const gx2 = 2.0 * fract(p2 * (1.0 / 41.0)) - 1.0;

  const h0 = Math.abs(gx0) - 0.5;
  const h1 = Math.abs(gx1) - 0.5;
  const h2 = Math.abs(gx2) - 0.5;

  const a0 = gx0 - Math.floor(gx0 + 0.5);
  const a1 = gx1 - Math.floor(gx1 + 0.5);
  const a2 = gx2 - Math.floor(gx2 + 0.5);

  m0 *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h0 * h0);
  m1 *= 1.79284291400159 - 0.85373472095314 * (a1 * a1 + h1 * h1);
  m2 *= 1.79284291400159 - 0.85373472095314 * (a2 * a2 + h2 * h2);

  return 130.0 * (m0 * (a0 * x0 + h0 * y0) + m1 * (a1 * x1 + h1 * y1) + m2 * (a2 * x2 + h2 * y2));
}

function fbmCPU(px: number, py: number, octaves: number): number {
  let value = 0.0;
  let amp = octaves === 3 ? 0.54 : 0.5;
  let freq = 1.0;
  const freqStep = octaves === 3 ? 2.06 : 2.04;
  const ampStep = octaves === 3 ? 0.48 : 0.5;
  let x = px;
  let y = py;
  for (let i = 0; i < octaves; i++) {
    value += amp * (snoise2D(x * freq, y * freq) * 0.5 + 0.5);
    const nx = 0.8 * x - 0.6 * y;
    const ny = 0.6 * x + 0.8 * y;
    x = nx;
    y = ny;
    freq *= freqStep;
    amp *= ampStep;
  }
  return value;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Evaluates the exact same signed-distance burn field as GLSL evalBurnField()
 * in aspect-corrected relative coordinates (relX, relY).
 */
export function evalBurnFieldRelCPU(
  relX: number,
  relY: number,
  radius: number,
  seed: number,
  timeSec: number
): number {
  const radialDist = Math.hypot(relX, relY);
  const seedOx = seed * 1.371;
  const seedOy = seed * 2.193;
  const coordX = relX * 2.35 + seedOx;
  const coordY = relY * 2.35 + seedOy;

  const wx = fbmCPU(coordX * 0.88, coordY * 0.88 + timeSec * 0.045, 3);
  const wy = fbmCPU(coordX * 0.88 + 5.2, coordY * 0.88 + 1.3 - timeSec * 0.038, 3);

  const macroBurn = fbmCPU(
    coordX * 1.15 + wx * 1.38 + timeSec * 0.055,
    coordY * 1.15 + wy * 1.38 - timeSec * 0.042,
    4
  );
  const fiber = snoise2D(relX * 15.5 + wx * 3.4 + seedOx * 1.7, relY * 15.5 + wy * 3.4 + seedOy * 1.7);

  const angle = Math.atan2(relY, relX);
  const asym =
    Math.sin(angle * 3.0 + seed * 4.1) * 0.032 +
    Math.cos(angle * 5.0 - seed * 2.7) * 0.021 +
    Math.sin(angle * 7.0 + seed * 6.3) * 0.012;

  const noiseDisp = (macroBurn - 0.5) * 0.34 + fiber * 0.024 + asym;
  const radialWeight = smoothstep(0.0, 0.14, radialDist + Math.max(0.0, radius) * 0.65);

  return radialDist + noiseDisp * (0.28 + 0.72 * radialWeight) - radius;
}

/**
 * Finds the exact radius along direction (cosA, sinA) where the paper is actively burning (burnSDF == 0)
 * using 6 iterations of bisection so spawned golden micro-particles sit dead-on the jagged fire rim.
 */
export function sampleExactBurnEdgePoint(
  cosA: number,
  sinA: number,
  radius: number,
  seed: number,
  timeSec: number
): number {
  let lo = Math.max(0.002, radius - 0.28);
  let hi = Math.max(0.04, radius + 0.30);

  for (let i = 0; i < 6; i++) {
    const mid = (lo + hi) * 0.5;
    const val = evalBurnFieldRelCPU(cosA * mid, sinA * mid, radius, seed, timeSec);
    if (val < 0.0) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) * 0.5;
}

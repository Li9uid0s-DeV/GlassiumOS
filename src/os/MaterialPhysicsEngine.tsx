import React, { useEffect, useRef } from 'react';
import {
  GLASISPECT_MATERIALS,
  GlasispectMaterialId,
  type GlasispectMaterialPreset as GlasispectMaterialSpec,
  loadGlassium6BetaConfig,
  materialAcousticSynth,
} from './glasispectMaterialEngine';

export const MATERIAL_SHADER_INDEX: Record<GlasispectMaterialId, number> = {
  ruby: 0,
  sapphire: 1,
  emerald: 2,
  amethyst: 3,
  diamond: 4,
  'amber-gem': 5,
  iron: 6,
  leather: 7,
  stone: 8,
  water: 9,
  ice: 10,
  leaf: 11,
  wood: 12,
};

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// Real-Time 13-Material Optical & Physical GLSL Fragment Shader
// Supports 6 Faceted Voronoi Gemstones (IOR + RGB Prism Dispersion + Cross Sparkles)
// and 7 Physical Natural Materials (Steel, Leather, Stone, Water, Ice, Leaf, Wood)
// with Octagonal Chamfered Bevel Cut & Translucent Wallpaper Pass-Through.
const FRAG_SRC = `
precision mediump float;

varying vec2 v_uv;

uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_mouse;        // 0..1 local surface coords (bottom-up GL)
uniform float u_intensity;   // 0..1 from Settings diffuseLightIntensity slider
uniform float u_matType;     // 0..12
uniform vec3 u_c1;           // primary RGB 0..1
uniform vec3 u_c2;           // secondary RGB 0..1
uniform float u_ior;         // refractive index n (1.33..2.42)
uniform float u_roughness;   // 0..1
uniform float u_focused;     // 0 or 1
uniform float u_isLight;     // 0 or 1
uniform float u_bevel;       // bevel width in pixels

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot * p * 2.02 + vec2(13.7, 29.1);
    a *= 0.5;
  }
  return v;
}

// Voronoi returning vec4(minDist, edgeDist, cellIdX, cellIdY)
vec4 voronoiFacet(vec2 x, float jitter) {
  vec2 n = floor(x);
  vec2 f = fract(x);
  vec2 mg, mr;
  vec2 bestId = vec2(0.0);
  float md = 8.0;

  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash22(n + g) * jitter;
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md) {
        md = d;
        mr = r;
        mg = g;
        bestId = n + g;
      }
    }
  }

  float edgeDist = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = mg + vec2(float(i), float(j));
      vec2 o = hash22(n + g) * jitter;
      vec2 r = g + o - f;
      if (dot(mr - r, mr - r) > 0.0001) {
        edgeDist = min(edgeDist, dot(0.5 * (mr + r), normalize(r - mr)));
      }
    }
  }

  return vec4(sqrt(md), edgeDist, bestId.x, bestId.y);
}

// Sharp 4-point + subtle diagonal star sparkle
float crossSparkle(vec2 p, vec2 center, float size, float rotAngle) {
  vec2 d = p - center;
  float c = cos(rotAngle);
  float s = sin(rotAngle);
  d = mat2(c, -s, s, c) * d;
  float core = exp(-length(d) * (36.0 / max(0.02, size)));
  float spikeH = exp(-abs(d.y) * (160.0 / max(0.02, size))) * exp(-abs(d.x) * (12.0 / max(0.02, size)));
  float spikeV = exp(-abs(d.x) * (160.0 / max(0.02, size))) * exp(-abs(d.y) * (12.0 / max(0.02, size)));
  vec2 d2 = mat2(0.7071, -0.7071, 0.7071, 0.7071) * d;
  float diag = (exp(-abs(d2.y) * (190.0 / max(0.02, size))) * exp(-abs(d2.x) * (22.0 / max(0.02, size))) +
                exp(-abs(d2.x) * (190.0 / max(0.02, size))) * exp(-abs(d2.y) * (22.0 / max(0.02, size)))) * 0.45;
  return clamp(core * 1.1 + (spikeH + spikeV) * 0.95 + diag, 0.0, 1.5);
}

// Octagonal chamfered bevel signed distance & rim normal
void computeOctagonalBevel(vec2 px, vec2 res, float chamfer, float bevelW, out float bevelMask, out vec3 bevelNormal, out float cornerFactor) {
  vec2 halfSize = res * 0.5;
  vec2 p = abs(px - halfSize);
  // Distances to horizontal/vertical sides and 45-deg chamfer diagonal
  float dSide = max(p.x - halfSize.x, p.y - halfSize.y);
  float dDiag = (p.x + p.y - (halfSize.x + halfSize.y - chamfer)) * 0.70710678;
  float sd = max(dSide, dDiag);

  bevelMask = smoothstep(-bevelW, 0.0, sd) * (1.0 - smoothstep(0.0, 1.5, sd));
  cornerFactor = smoothstep(-chamfer * 0.9, 0.0, dDiag) * smoothstep(-bevelW * 1.8, 0.0, sd);

  vec2 signP = sign(px - halfSize);
  vec2 grad = vec2(0.0);
  if (dDiag >= dSide - 1.5) {
    grad = normalize(signP);
  } else if (p.x - halfSize.x > p.y - halfSize.y) {
    grad = vec2(signP.x, 0.0);
  } else {
    grad = vec2(0.0, signP.y);
  }
  bevelNormal = normalize(vec3(grad * 0.78, 0.62));
}

void main() {
  vec2 px = v_uv * u_res;
  float aspect = u_res.x / max(1.0, u_res.y);
  vec2 uvA = vec2(v_uv.x * aspect, v_uv.y);
  vec2 mouseA = vec2(u_mouse.x * aspect, u_mouse.y);

  float intensity = clamp(u_intensity, 0.0, 1.0);
  float lightBoost = 0.25 + intensity * 1.15;

  // Light vector from surface point to cursor light source in 3D
  vec3 lightDir = normalize(vec3(mouseA - uvA, 0.34));
  vec3 viewDir = vec3(0.0, 0.0, 1.0);
  vec3 halfVec = normalize(lightDir + viewDir);
  float mouseDist = length(mouseA - uvA);
  float mouseFalloff = exp(-mouseDist * 2.15) * intensity;

  // Octagonal chamfered bevel cut (scales nicely for windows & compact taskbars)
  float minDim = min(u_res.x, u_res.y);
  float chamfer = clamp(minDim * 0.055, 7.0, 18.0);
  float bevelW = clamp(u_bevel, 3.0, 14.0);
  float bevelMask;
  vec3 bevelNormal;
  float cornerFactor;
  computeOctagonalBevel(px, u_res, chamfer, bevelW, bevelMask, bevelNormal, cornerFactor);

  // Subtle ambient rim highlight on the octagonal bevel
  float bevelSpec = pow(max(dot(bevelNormal, halfVec), 0.0), 18.0) * (0.45 + intensity * 0.95);
  float bevelDiff = dot(bevelNormal, normalize(vec3(-0.4, 0.85, 0.5))) * 0.5 + 0.5;

  vec3 col = mix(u_c1, u_c2, 0.35);
  float alpha = 0.28;

  // =========================================================================
  // A. 6 GEMSTONE MATERIALS (u_matType 0..5): Voronoi Facets + Prism + Sparkle
  // =========================================================================
  if (u_matType < 5.5) {
    float scale = (u_matType > 3.5 && u_matType < 4.5) ? 6.2 : 4.8; // Diamond gets finer facets
    vec4 v1 = voronoiFacet(uvA * scale + vec2(0.15, 0.2), 0.88);
    vec4 v2 = voronoiFacet(uvA * (scale * 1.85) + vec2(3.4, 1.7), 0.78);

    // Quantized polyhedral face normal per Voronoi facet
    vec2 randN1 = hash22(v1.zw) * 2.0 - 1.0;
    vec2 randN2 = hash22(v2.zw) * 2.0 - 1.0;
    vec3 facetN = normalize(vec3(randN1 * 0.72 + randN2 * 0.24, 0.85));

    // Internal Total Reflection (TIR) multi-bounce light scatter driven by IOR n
    float iorNorm = clamp((u_ior - 1.45) / 1.0, 0.08, 1.0);
    float ndotl = max(dot(facetN, lightDir), 0.0);
    float ndoth = max(dot(facetN, halfVec), 0.0);
    float facetSpec = pow(ndoth, mix(24.0, 68.0, iorNorm)) * (0.85 + iorNorm * 0.75);
    float tirBounce = pow(max(dot(reflect(-lightDir, facetN), viewDir), 0.0), 5.0) * (0.45 + iorNorm * 0.65);

    // RGB Chromatic Dispersion (Rainbow Prism Fire scaled by IOR)
    float dispStrength = (0.28 + iorNorm * 1.15) * (0.35 + intensity * 0.85);
    vec3 refrR = normalize(facetN + vec3(0.065 * dispStrength, 0.02, 0.0));
    vec3 refrG = facetN;
    vec3 refrB = normalize(facetN - vec3(0.065 * dispStrength, 0.03, 0.0));
    float pR = pow(max(dot(refrR, halfVec), 0.0), 14.0);
    float pG = pow(max(dot(refrG, halfVec), 0.0), 15.0);
    float pB = pow(max(dot(refrB, halfVec), 0.0), 14.0);
    vec3 prismColor = vec3(pR * 1.15, pG * 1.0, pB * 1.25) * (0.38 + iorNorm * 0.9);

    // Crisp illuminated facet edge seams
    float edgeHighlight = smoothstep(0.065, 0.0, v1.y) * (0.42 + mouseFalloff * 0.95);
    float microEdge = smoothstep(0.045, 0.0, v2.y) * 0.22;

    // Sharp 4-point cross sparkles at cursor light, corner bevel vertices, and bright facet vertices
    float sparkleMouse = crossSparkle(uvA, mouseA, 0.22 + iorNorm * 0.14, u_time * 0.45) * intensity * (0.6 + iorNorm * 0.65);

    // Corner sparkles on the 4 octagonal bevel corners
    float sparkleCorners = 0.0;
    vec2 cTL = vec2(chamfer / max(1.0, u_res.y), 1.0 - chamfer / max(1.0, u_res.y));
    vec2 cTR = vec2(aspect - chamfer / max(1.0, u_res.y), 1.0 - chamfer / max(1.0, u_res.y));
    vec2 cBL = vec2(chamfer / max(1.0, u_res.y), chamfer / max(1.0, u_res.y));
    vec2 cBR = vec2(aspect - chamfer / max(1.0, u_res.y), chamfer / max(1.0, u_res.y));
    float twinkle1 = 0.55 + 0.45 * sin(u_time * 2.1 + 0.4);
    float twinkle2 = 0.55 + 0.45 * sin(u_time * 1.8 + 2.3);
    sparkleCorners += crossSparkle(uvA, cTL, 0.16, u_time * 0.3) * twinkle1;
    sparkleCorners += crossSparkle(uvA, cTR, 0.16, -u_time * 0.25) * twinkle2;
    sparkleCorners += crossSparkle(uvA, cBL, 0.14, u_time * 0.2) * twinkle2 * 0.7;
    sparkleCorners += crossSparkle(uvA, cBR, 0.14, -u_time * 0.2) * twinkle1 * 0.7;
    sparkleCorners *= (0.35 + intensity * 0.85) * (0.65 + iorNorm * 0.5);

    // Vertex glints on high-specular Voronoi intersections
    float facetGlint = smoothstep(0.032, 0.0, v1.y) * pow(ndoth, 8.0) * (0.6 + intensity * 1.1);

    // Base crystal body color (rich jewel transmission)
    vec3 bodyCol = mix(u_c1 * 0.72, u_c2 * 1.08, ndotl * 0.65 + tirBounce * 0.45);
    // Diamond special clarity: crystalline ice-white body + intense rainbow fire
    if (u_matType > 3.5 && u_matType < 4.5) {
      bodyCol = mix(vec3(0.76, 0.88, 0.98), vec3(1.0), ndotl * 0.6 + 0.25);
      prismColor *= 1.48;
    }

    col = bodyCol
      + prismColor * lightBoost
      + mix(u_c2, vec3(1.0), 0.72) * (facetSpec * lightBoost + edgeHighlight * 0.7 + microEdge * 0.4)
      + vec3(1.0, 0.99, 0.98) * (sparkleMouse + sparkleCorners + facetGlint);

    alpha = clamp(
      (u_isLight > 0.5 ? 0.24 : 0.30)
      + edgeHighlight * 0.24
      + facetSpec * 0.28 * intensity
      + (sparkleMouse + sparkleCorners) * 0.45
      + bevelMask * 0.48,
      0.18,
      0.92
    );
  }
  // =========================================================================
  // B. 6: IRON / FORGED STEEL (Anisotropic brushed metal hairlines)
  // =========================================================================
  else if (u_matType < 6.5) {
    float brush = noise(vec2(uvA.x * 16.0, uvA.y * 280.0)) * 0.65 + noise(vec2(uvA.x * 4.0, uvA.y * 620.0)) * 0.35;
    vec3 anisoN = normalize(vec3((brush - 0.5) * 0.12, (brush - 0.5) * 0.55, 0.88));
    // Stretched anisotropic specular band perpendicular to brush lines
    vec2 diffM = uvA - mouseA;
    float anisoBand = exp(-abs(diffM.x * 2.4 + diffM.y * 0.55) * 4.2) * exp(-abs(diffM.y) * 1.4) * intensity;
    float sheen = pow(max(dot(anisoN, halfVec), 0.0), 16.0) * lightBoost;
    col = mix(u_c1 * 0.75, u_c2 * 1.25, brush * 0.45 + sheen * 0.5) + vec3(0.86, 0.93, 1.0) * (anisoBand * 0.75 + sheen * 0.38);
    alpha = clamp(0.36 + anisoBand * 0.28 + bevelMask * 0.45, 0.26, 0.9);
  }
  // =========================================================================
  // C. 7: LEATHER / SADDLE LEATHER (Micro-pebble grain & stitched shadow)
  // =========================================================================
  else if (u_matType < 7.5) {
    vec4 grain = voronoiFacet(uvA * 38.0, 0.9);
    float pebble = smoothstep(0.0, 0.45, grain.x);
    float crease = smoothstep(0.14, 0.0, grain.y);
    vec3 lNormal = normalize(vec3((pebble - 0.5) * 0.7, (crease - 0.3) * 0.7, 0.85));
    float softDiff = max(dot(lNormal, lightDir), 0.0);
    float softSpec = pow(max(dot(lNormal, halfVec), 0.0), 7.0) * 0.42 * lightBoost;
    // Subtle saddle stitching inset near edges
    float dEdge = min(min(px.x, u_res.x - px.x), min(px.y, u_res.y - px.y));
    float stitchLine = smoothstep(1.8, 0.4, abs(dEdge - (bevelW + 6.0))) * step(0.45, fract((px.x + px.y) * 0.085));
    col = mix(u_c1 * 0.65, u_c2 * 1.05, softDiff * 0.55 + (1.0 - crease) * 0.35)
      + vec3(1.0, 0.86, 0.72) * (softSpec + mouseFalloff * 0.25)
      + vec3(0.95, 0.82, 0.62) * stitchLine * 0.38;
    alpha = clamp(0.42 + crease * 0.1 + bevelMask * 0.44, 0.32, 0.9);
  }
  // =========================================================================
  // D. 8: STONE / BASALT CARVING (Mineral speckles & chiseled depth)
  // =========================================================================
  else if (u_matType < 8.5) {
    float baseRock = fbm(uvA * 9.5);
    float micro = noise(uvA * 72.0);
    float micaGlint = step(0.92, hash12(floor(uvA * 96.0))) * pow(max(dot(normalize(vec3(micro - 0.5, baseRock - 0.5, 0.9)), halfVec), 0.0), 12.0) * lightBoost;
    vec3 sN = normalize(vec3((fbm(uvA * 9.5 + vec2(0.02, 0.0)) - baseRock) * 4.0, (fbm(uvA * 9.5 + vec2(0.0, 0.02)) - baseRock) * 4.0, 0.85));
    float rockLight = max(dot(sN, lightDir), 0.0) * 0.6 + 0.4;
    col = mix(u_c1 * 0.68, u_c2 * 1.08, baseRock * 0.6 + micro * 0.25) * rockLight + vec3(0.92, 0.96, 1.0) * (micaGlint * 1.1 + mouseFalloff * 0.2);
    alpha = clamp(0.40 + baseRock * 0.1 + bevelMask * 0.48, 0.32, 0.92);
  }
  // =========================================================================
  // E. 9: WATER / AQUA RIPPLE (Caustic light webs & dynamic mouse ripples)
  // =========================================================================
  else if (u_matType < 9.5) {
    vec2 wUv1 = uvA * 5.2 + vec2(u_time * 0.18, -u_time * 0.14);
    vec2 wUv2 = uvA * 6.4 - vec2(u_time * 0.15, u_time * 0.21);
    vec4 c1 = voronoiFacet(wUv1, 0.95);
    vec4 c2 = voronoiFacet(wUv2, 0.95);
    float caustic = pow(smoothstep(0.28, 0.0, min(c1.y, c2.y)), 1.65);

    // Concentric ripple wave radiating from cursor
    float rippleWave = sin(mouseDist * 42.0 - u_time * 5.8) * exp(-mouseDist * 4.5) * intensity;
    float rippleRing = smoothstep(0.35, 0.95, rippleWave) * 0.85;
    vec3 wN = normalize(vec3(
      (mouseA.x - uvA.x) * rippleWave * 2.0 + (c1.y - c2.y) * 0.35,
      (mouseA.y - uvA.y) * rippleWave * 2.0 + (c2.x - c1.x) * 0.35,
      0.9
    ));
    float spec = pow(max(dot(wN, halfVec), 0.0), 32.0) * lightBoost;

    col = mix(u_c1 * 0.72, u_c2 * 1.15, caustic * 0.55 + 0.3)
      + vec3(0.75, 0.97, 1.0) * (caustic * 0.65 * lightBoost + rippleRing * 0.55 + spec * 0.85);
    alpha = clamp(0.24 + caustic * 0.22 + rippleRing * 0.2 + bevelMask * 0.46, 0.18, 0.88);
  }
  // =========================================================================
  // F. 10: ICE / GLACIAL ICE (Crystalline fracture cracks & frost scatter)
  // =========================================================================
  else if (u_matType < 10.5) {
    vec4 cr1 = voronoiFacet(uvA * 5.5, 0.92);
    vec4 cr2 = voronoiFacet(uvA * 12.5 + vec2(2.3, 4.1), 0.85);
    float crackMain = smoothstep(0.038, 0.0, cr1.y);
    float crackSub = smoothstep(0.025, 0.0, cr2.y) * 0.55;
    float frost = fbm(uvA * 16.0);
    float frostGlint = step(0.88, noise(uvA * 110.0)) * (0.35 + mouseFalloff * 1.1) * intensity;
    col = mix(u_c1 * 0.82, vec3(0.92, 0.98, 1.0), frost * 0.48 + 0.25)
      + vec3(1.0) * ((crackMain * 0.9 + crackSub * 0.5) * (0.55 + intensity * 0.65) + frostGlint * 0.8);
    alpha = clamp(0.26 + crackMain * 0.32 + frost * 0.12 + bevelMask * 0.48, 0.20, 0.9);
  }
  // =========================================================================
  // G. 11: LEAF / BOTANICAL LEAF (Branching veins & sunlit dappled translucency)
  // =========================================================================
  else if (u_matType < 11.5) {
    // Diagonal midrib + feathered lateral veins
    vec2 lp = uvA - vec2(aspect * 0.5, 0.5);
    float midrib = exp(-abs(lp.y - lp.x * 0.28) * 32.0);
    float lateralCoord = (lp.x * 14.0 + abs(lp.y - lp.x * 0.28) * 18.0) + fbm(uvA * 6.0) * 1.4;
    float lateralVeins = smoothstep(0.18, 0.0, abs(fract(lateralCoord) - 0.5)) * 0.55;
    vec4 cellVein = voronoiFacet(uvA * 18.0, 0.85);
    float microVein = smoothstep(0.05, 0.0, cellVein.y) * 0.28;
    float veins = clamp(midrib * 0.85 + lateralVeins + microVein, 0.0, 1.0);

    // Dappled forest sunlight (komorebi) shifting gently
    float komorebi = smoothstep(0.45, 0.82, fbm(uvA * 3.2 + vec2(u_time * 0.06, -u_time * 0.04)));
    float backlit = (mouseFalloff * 0.7 + komorebi * 0.45) * (0.5 + intensity * 0.6);

    col = mix(u_c1 * 0.72, u_c2 * 1.2, backlit + veins * 0.35)
      + vec3(0.84, 0.98, 0.62) * (veins * 0.35 + backlit * 0.38);
    alpha = clamp(0.29 + veins * 0.16 + bevelMask * 0.44, 0.22, 0.88);
  }
  // =========================================================================
  // H. 12: WOOD / NATURAL TIMBER (Annual wood grain rings & satin reflection)
  // =========================================================================
  else {
    vec2 wp = vec2(uvA.x * 3.2, uvA.y * 16.0);
    float warp = fbm(wp * 0.65) * 3.2;
    float rings = sin((uvA.y * 26.0 + warp) * 3.14159) * 0.5 + 0.5;
    float fineFiber = noise(vec2(uvA.x * 12.0, uvA.y * 180.0));
    float grain = rings * 0.72 + fineFiber * 0.28;
    vec3 woodN = normalize(vec3((fineFiber - 0.5) * 0.15, (rings - 0.5) * 0.35, 0.92));
    float satin = pow(max(dot(woodN, halfVec), 0.0), 14.0) * 0.62 * lightBoost;
    col = mix(u_c1 * 0.62, u_c2 * 1.12, grain) + vec3(1.0, 0.88, 0.70) * (satin + mouseFalloff * 0.22);
    alpha = clamp(0.38 + (1.0 - rings) * 0.08 + bevelMask * 0.45, 0.30, 0.9);
  }

  // Apply Octagonal Bevel Cut Lighting & Sharp Rim Highlight on ALL 13 Materials
  vec3 bevelCol = mix(u_c1 * 0.45, mix(u_c2, vec3(1.0), 0.78), bevelDiff)
    + vec3(1.0) * (bevelSpec * 0.9 + cornerFactor * 0.35 * (0.4 + intensity * 0.7));
  col = mix(col, bevelCol, bevelMask * 0.82);

  // Subtle focus contrast boost
  float focusDim = mix(0.84, 1.0, u_focused);
  col *= focusDim;

  gl_FragColor = vec4(col * alpha, alpha);
}
`;

interface SurfaceRecord {
  id: number;
  canvas: HTMLCanvasElement;
  ctx2d: CanvasRenderingContext2D;
  materialId: GlasispectMaterialId;
  focused: boolean;
  isLight: boolean;
  bevelPx: number;
  lastMouseX: number;
  lastMouseY: number;
  lastDrawnAt: number;
}

class SharedMaterialWebGLRenderer {
  private offscreen: HTMLCanvasElement | null = null;
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private contextLost = false;
  private webglFailed = false;
  private surfaces = new Map<number, SurfaceRecord>();
  private nextId = 1;
  private rafId = 0;
  private globalMouseX = typeof window !== 'undefined' ? window.innerWidth * 0.5 : 640;
  private globalMouseY = typeof window !== 'undefined' ? window.innerHeight * 0.5 : 360;
  private lastMouseMoveAt = 0;
  private intensity = 0.78;
  private listenersAttached = false;

  private attachGlobalListeners() {
    if (this.listenersAttached || typeof window === 'undefined') return;
    this.listenersAttached = true;

    const syncCfg = () => {
      const cfg = loadGlassium6BetaConfig();
      this.intensity = Math.max(0, Math.min(1, cfg.diffuseLightIntensity / 100));
    };
    syncCfg();

    const onPointerMove = (e: PointerEvent) => {
      this.globalMouseX = e.clientX;
      this.globalMouseY = e.clientY;
      this.lastMouseMoveAt = performance.now();
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('glassium6-beta-config-changed', syncCfg);
  }

  private ensureWebGL(): boolean {
    if (this.webglFailed) return false;
    if (this.gl && this.program && !this.contextLost) return true;
    if (typeof document === 'undefined') return false;

    try {
      if (!this.offscreen) {
        this.offscreen = document.createElement('canvas');
        this.offscreen.width = 512;
        this.offscreen.height = 384;
        this.offscreen.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          this.contextLost = true;
        });
        this.offscreen.addEventListener('webglcontextrestored', () => {
          this.contextLost = false;
          this.gl = null;
          this.program = null;
          this.ensureWebGL();
        });
      }

      const gl = this.offscreen.getContext('webgl', {
        alpha: true,
        premultipliedAlpha: true,
        antialias: false,
        powerPreference: 'low-power',
        preserveDrawingBuffer: true,
      });
      if (!gl) {
        this.webglFailed = true;
        return false;
      }

      const vs = gl.createShader(gl.VERTEX_SHADER);
      const fs = gl.createShader(gl.FRAGMENT_SHADER);
      if (!vs || !fs) {
        this.webglFailed = true;
        return false;
      }

      gl.shaderSource(vs, VERT_SRC);
      gl.compileShader(vs);
      if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        this.webglFailed = true;
        return false;
      }

      gl.shaderSource(fs, FRAG_SRC);
      gl.compileShader(fs);
      if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        this.webglFailed = true;
        return false;
      }

      const program = gl.createProgram();
      if (!program) {
        this.webglFailed = true;
        return false;
      }
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteProgram(program);
        this.webglFailed = true;
        return false;
      }

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW
      );
      const posLoc = gl.getAttribLocation(program, 'a_pos');
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

      this.uniforms = {
        u_res: gl.getUniformLocation(program, 'u_res'),
        u_time: gl.getUniformLocation(program, 'u_time'),
        u_mouse: gl.getUniformLocation(program, 'u_mouse'),
        u_intensity: gl.getUniformLocation(program, 'u_intensity'),
        u_matType: gl.getUniformLocation(program, 'u_matType'),
        u_c1: gl.getUniformLocation(program, 'u_c1'),
        u_c2: gl.getUniformLocation(program, 'u_c2'),
        u_ior: gl.getUniformLocation(program, 'u_ior'),
        u_roughness: gl.getUniformLocation(program, 'u_roughness'),
        u_focused: gl.getUniformLocation(program, 'u_focused'),
        u_isLight: gl.getUniformLocation(program, 'u_isLight'),
        u_bevel: gl.getUniformLocation(program, 'u_bevel'),
      };

      this.gl = gl;
      this.program = program;
      return true;
    } catch {
      this.webglFailed = true;
      return false;
    }
  }

  public register(
    canvas: HTMLCanvasElement,
    materialId: GlasispectMaterialId,
    focused: boolean,
    isLight: boolean,
    bevelPx: number
  ): number | null {
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) return null;
    this.attachGlobalListeners();
    const id = this.nextId++;
    this.surfaces.set(id, {
      id,
      canvas,
      ctx2d,
      materialId,
      focused,
      isLight,
      bevelPx,
      lastMouseX: 0.5,
      lastMouseY: 0.5,
      lastDrawnAt: 0,
    });
    this.startLoop();
    return id;
  }

  public update(
    id: number,
    patch: Partial<Pick<SurfaceRecord, 'materialId' | 'focused' | 'isLight' | 'bevelPx'>>
  ) {
    const rec = this.surfaces.get(id);
    if (!rec) return;
    Object.assign(rec, patch);
    rec.lastDrawnAt = 0; // force immediate redraw on prop change
  }

  public unregister(id: number) {
    this.surfaces.delete(id);
    if (this.surfaces.size === 0 && this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  private startLoop() {
    if (this.rafId) return;
    const tick = (now: number) => {
      if (this.surfaces.size === 0) {
        this.rafId = 0;
        return;
      }
      this.rafId = requestAnimationFrame(tick);
      if (document.hidden) return;

      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const mouseActive = now - this.lastMouseMoveAt < 1200;
      const webglReady = this.ensureWebGL();

      for (const rec of this.surfaces.values()) {
        const rect = rec.canvas.getBoundingClientRect();
        if (rect.width < 8 || rect.height < 8) continue;

        // Power saving: unfocused or idle surfaces throttle smoothly to 6-10fps; active focused render smoothly
        const isAnimatedMat = rec.materialId === 'water' || rec.materialId === 'diamond' || rec.materialId === 'ruby' || rec.materialId === 'sapphire' || rec.materialId === 'emerald' || rec.materialId === 'amethyst' || rec.materialId === 'amber-gem';
        const minInterval = reducedMotion
          ? 240
          : rec.focused
          ? mouseActive
            ? 18
            : isAnimatedMat
            ? 34
            : 120
          : mouseActive
          ? 90
          : 220;

        if (now - rec.lastDrawnAt < minInterval) continue;
        rec.lastDrawnAt = now;

        // Compute crisp scaled backing resolution (capped for ultra-smooth blitting across many windows)
        const scale = rec.focused ? 0.65 : 0.45;
        const targetW = Math.max(64, Math.min(640, Math.round(rect.width * scale)));
        const targetH = Math.max(36, Math.min(480, Math.round(rect.height * scale)));
        if (rec.canvas.width !== targetW || rec.canvas.height !== targetH) {
          rec.canvas.width = targetW;
          rec.canvas.height = targetH;
        }

        const localMx = (this.globalMouseX - rect.left) / Math.max(1, rect.width);
        const localMy = 1.0 - (this.globalMouseY - rect.top) / Math.max(1, rect.height);
        rec.lastMouseX = localMx;
        rec.lastMouseY = localMy;

        const spec: GlasispectMaterialSpec =
          GLASISPECT_MATERIALS[rec.materialId] || GLASISPECT_MATERIALS.ruby;

        if (webglReady && this.gl && this.program && this.offscreen && !this.contextLost) {
          if (this.offscreen.width !== targetW || this.offscreen.height !== targetH) {
            this.offscreen.width = targetW;
            this.offscreen.height = targetH;
          }
          const gl = this.gl;
          gl.viewport(0, 0, targetW, targetH);
          gl.useProgram(this.program);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);

          gl.uniform2f(this.uniforms.u_res, targetW, targetH);
          gl.uniform1f(this.uniforms.u_time, reducedMotion ? 0.0 : now * 0.001);
          gl.uniform2f(this.uniforms.u_mouse, localMx, localMy);
          gl.uniform1f(this.uniforms.u_intensity, this.intensity);
          gl.uniform1f(this.uniforms.u_matType, MATERIAL_SHADER_INDEX[rec.materialId] ?? 0);
          gl.uniform3f(
            this.uniforms.u_c1,
            spec.rgb[0] / 255,
            spec.rgb[1] / 255,
            spec.rgb[2] / 255
          );
          gl.uniform3f(
            this.uniforms.u_c2,
            spec.secondaryRgb[0] / 255,
            spec.secondaryRgb[1] / 255,
            spec.secondaryRgb[2] / 255
          );
          gl.uniform1f(this.uniforms.u_ior, spec.refractionIndex ?? 1.48);
          gl.uniform1f(this.uniforms.u_roughness, spec.roughness);
          gl.uniform1f(this.uniforms.u_focused, rec.focused ? 1.0 : 0.0);
          gl.uniform1f(this.uniforms.u_isLight, rec.isLight ? 1.0 : 0.0);
          gl.uniform1f(this.uniforms.u_bevel, Math.max(3, rec.bevelPx * scale));

          gl.drawArrays(gl.TRIANGLES, 0, 6);

          rec.ctx2d.clearRect(0, 0, targetW, targetH);
          rec.ctx2d.drawImage(this.offscreen, 0, 0, targetW, targetH);
        } else {
          // Graceful lightweight 2D Canvas fallback
          this.drawFallback2D(rec, spec, targetW, targetH, localMx, 1 - localMy);
        }
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private drawFallback2D(
    rec: SurfaceRecord,
    spec: GlasispectMaterialSpec,
    w: number,
    h: number,
    mx: number,
    my: number
  ) {
    const ctx = rec.ctx2d;
    ctx.clearRect(0, 0, w, h);
    const [r1, g1, b1] = spec.rgb;
    const [r2, g2, b2] = spec.secondaryRgb;
    const grad = ctx.createRadialGradient(mx * w, my * h, 4, mx * w, my * h, Math.max(w, h) * 0.75);
    grad.addColorStop(0, `rgba(${r2},${g2},${b2},${(0.28 + this.intensity * 0.32).toFixed(2)})`);
    grad.addColorStop(0.5, `rgba(${r1},${g1},${b1},0.26)`);
    grad.addColorStop(1, `rgba(${r1},${g1},${b1},0.16)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
}

const sharedRenderer = new SharedMaterialWebGLRenderer();

interface MaterialPhysicsSurfaceProps {
  materialId?: GlasispectMaterialId;
  focused?: boolean;
  isLight?: boolean;
  bevelPx?: number;
  className?: string;
}

/**
 * Attaches a real-time GLSL 13-material WebGL surface layer (via shared single WebGL context)
 * to any window frame or taskbar surface.
 */
export const MaterialPhysicsSurface: React.FC<MaterialPhysicsSurfaceProps> = ({
  materialId,
  focused = true,
  isLight = false,
  bevelPx = 8,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const regIdRef = useRef<number | null>(null);
  const [activeMat, setActiveMat] = React.useState<GlasispectMaterialId>(
    () => materialId || loadGlassium6BetaConfig().activeMaterial
  );

  useEffect(() => {
    if (materialId) {
      setActiveMat(materialId);
      return;
    }
    const onCfg = () => setActiveMat(loadGlassium6BetaConfig().activeMaterial);
    window.addEventListener('glassium6-beta-config-changed', onCfg);
    return () => window.removeEventListener('glassium6-beta-config-changed', onCfg);
  }, [materialId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const id = sharedRenderer.register(canvas, activeMat, focused, isLight, bevelPx);
    regIdRef.current = id;
    return () => {
      if (regIdRef.current !== null) {
        sharedRenderer.unregister(regIdRef.current);
        regIdRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (regIdRef.current !== null) {
      sharedRenderer.update(regIdRef.current, {
        materialId: activeMat,
        focused,
        isLight,
        bevelPx,
      });
    }
  }, [activeMat, focused, isLight, bevelPx]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 h-full w-full select-none ${className}`}
    />
  );
};

/**
 * Helper to trigger Web Audio API material click/drag sound when Material 2 sound is ON.
 */
export function playMaterialPhysicsSound(
  type: 'click' | 'drag',
  volume01: number,
  soundEnabled: boolean,
  dragSpeedPx = 12
) {
  if (!soundEnabled) return;
  const cfg = loadGlassium6BetaConfig();
  if (!cfg.materialSoundEnabled) return;
  if (type === 'click') {
    materialAcousticSynth.playClick(cfg.activeMaterial, volume01);
  } else {
    materialAcousticSynth.playDrag(cfg.activeMaterial, dragSpeedPx, volume01);
  }
}

import React, { useEffect, useRef } from 'react';

export type CloudEdge = 'bottom' | 'top' | 'left' | 'right';

interface CloudFogTaskbarCanvasProps {
  edge: CloudEdge;
  colorHex: string;
  opacity: number; // 0..1
  condenseTarget: number; // 0 (dissipated) .. 1 (condensed)
  gatherSpeedSec: number; // 0.15..1.5
  cursorX: number; // viewport clientX
  cursorY: number; // viewport clientY
  barRect: { x: number; y: number; w: number; h: number } | null;
  onCondenseProgress?: (progress: number) => void;
}

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// Volumetric FBM Noise + Metaball Fusion Cloud/Fog Condensation Shader
const FRAG_SRC = `
precision mediump float;

varying vec2 v_uv;
uniform vec2 u_res;
uniform float u_time;
uniform float u_condense;     // 0.0 = mist/dissipating, 1.0 = solid cloud taskbar
uniform float u_dissipate;    // 0..1 bursts outward as cloud breaks apart
uniform vec2 u_cursor;        // normalized 0..1 (y flipped to GL bottom-up)
uniform vec4 u_bar;           // xy = center (0..1), zw = half-size (0..1)
uniform vec3 u_color;         // cloud tint RGB (0..1)
uniform float u_opacity;      // user opacity 0..1
uniform float u_edge;         // 0=bottom, 1=top, 2=left, 3=right

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 5; i++) {
    v += amp * noise(p);
    p = rot * p * 2.03 + vec2(17.1, 31.7);
    amp *= 0.5;
  }
  return v;
}

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

void main() {
  float aspect = u_res.x / max(1.0, u_res.y);
  vec2 p = vec2(v_uv.x * aspect, v_uv.y);
  vec2 barCenter = vec2(u_bar.x * aspect, u_bar.y);
  vec2 barHalf = vec2(u_bar.z * aspect, u_bar.w);
  vec2 cursorP = vec2(u_cursor.x * aspect, u_cursor.y);

  // Domain-warped FBM for organic swirling cumulus & mist eddies
  vec2 flowDir = (u_edge < 1.5) ? vec2(0.18, 0.05) : vec2(0.05, 0.18);
  vec2 q = vec2(
    fbm(p * 3.8 + u_time * flowDir),
    fbm(p * 3.8 - u_time * flowDir * 0.8 + vec2(5.2, 1.3))
  );
  // Subtle vortex pull toward cursor when condensing
  vec2 toCursor = p - cursorP;
  float cDist = length(toCursor);
  float vortexPull = exp(-cDist * 3.6) * (0.28 + 0.45 * u_condense);
  vec2 swirl = vec2(-toCursor.y, toCursor.x) * vortexPull * 0.42;

  float n1 = fbm(p * 4.6 + q * 1.45 + swirl + u_time * 0.12);
  float n2 = fbm(p * 9.5 - q * 0.9 - u_time * 0.18);
  float detail = n1 * 0.68 + n2 * 0.32;

  // Main bar capsule SDF (expands & softens as it dissipates)
  float cornerR = min(barHalf.x, barHalf.y) * 0.92;
  vec2 rel = p - barCenter;
  float spreadScale = mix(1.38, 1.0, smoothstep(0.0, 0.85, u_condense));
  float dBar = sdRoundBox(rel / spreadScale, barHalf, cornerR) * spreadScale;

  // 8 Volumetric Cloud Metaballs sucked inward toward the bar & cursor
  float dMeta = 9.0;
  float spread = mix(0.24, 0.012, pow(u_condense, 0.72)) + u_dissipate * 0.14;
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    float frac = (fi / 7.0) * 2.0 - 1.0; // -1 .. +1 along bar axis
    float phase = fi * 1.91 + u_time * (0.55 + mod(fi, 3.0) * 0.18);

    vec2 anchorOffset;
    if (u_edge < 1.5) {
      anchorOffset = vec2(frac * barHalf.x * 0.96, sin(phase) * barHalf.y * 0.35);
    } else {
      anchorOffset = vec2(sin(phase) * barHalf.x * 0.35, frac * barHalf.y * 0.96);
    }

    vec2 drift = vec2(
      cos(phase * 1.3 + fi) * spread * (u_edge < 1.5 ? 1.35 : 0.75),
      sin(phase * 1.1 + fi * 0.7) * spread * (u_edge < 1.5 ? 0.75 : 1.35)
    );

    // Pull metaballs subtly toward cursor
    vec2 ballPos = barCenter + anchorOffset + drift;
    ballPos = mix(ballPos, cursorP, exp(-length(ballPos - cursorP) * 2.4) * 0.16 * (1.0 - u_condense * 0.5));

    float puffR = min(barHalf.x, barHalf.y) * (0.85 + 0.38 * sin(fi * 2.3 + u_time * 0.9)) * mix(0.68, 1.12, u_condense);
    float dBall = length(p - ballPos) - puffR;
    dMeta = smin(dMeta, dBall, 0.055 + (1.0 - u_condense) * 0.045);
  }

  // Smooth metaball fusion with the main taskbar volume
  float field = smin(dBar, dMeta, 0.06);

  // Edge-outward smoke erosion during dissipation
  float edgeErode = (detail - 0.5) * mix(0.115, 0.042, u_condense) + u_dissipate * (detail - 0.35) * 0.085;
  float cloudDist = field + edgeErode;

  // Soft volumetric density
  float coreDensity = smoothstep(0.055, -0.025, cloudDist);
  float haloDensity = smoothstep(0.15, -0.01, cloudDist) * 0.55 * detail;

  // Subtle ambient edge mist drifting even when bar is hidden
  float edgeProx;
  if (u_edge < 0.5) edgeProx = 1.0 - smoothstep(0.0, 0.16, v_uv.y);
  else if (u_edge < 1.5) edgeProx = 1.0 - smoothstep(0.0, 0.16, 1.0 - v_uv.y);
  else if (u_edge < 2.5) edgeProx = 1.0 - smoothstep(0.0, 0.12, v_uv.x);
  else edgeProx = 1.0 - smoothstep(0.0, 0.12, 1.0 - v_uv.x);

  float cursorGlow = exp(-cDist * 5.2) * edgeProx * 0.55;
  float ambientMist = edgeProx * smoothstep(0.36, 0.85, detail) * (0.14 + cursorGlow * 0.45);

  // Combine densities
  float mainAlpha = (coreDensity * 0.92 + haloDensity * 0.65) * smoothstep(0.02, 0.32, u_condense);
  float density = clamp(max(mainAlpha, ambientMist), 0.0, 1.0);

  // Volumetric cumulus 3D shading (top-lit silver lining + soft tinted underside)
  float eps = 0.012;
  float nUp = fbm((p + vec2(0.0, eps)) * 4.6 + q * 1.45 + u_time * 0.12);
  float nRight = fbm((p + vec2(eps, 0.0)) * 4.6 + q * 1.45 + u_time * 0.12);
  float bump = clamp((n1 - nUp) * 2.8 + (n1 - nRight) * 1.1 + 0.55, 0.0, 1.0);

  // Silver-lining rim where cloud meets light
  float rim = smoothstep(0.04, 0.0, abs(cloudDist)) * smoothstep(0.2, 0.9, u_condense);
  float topLight = clamp(0.5 + (rel.y / max(0.001, barHalf.y)) * 0.5, 0.0, 1.0);

  vec3 deepShadow = mix(vec3(0.07, 0.11, 0.19), u_color * 0.42, 0.55);
  vec3 midCloud = mix(u_color, vec3(0.92, 0.96, 1.0), 0.48);
  vec3 brightHighlight = mix(vec3(1.0), u_color + vec3(0.35), 0.25);

  vec3 col = mix(deepShadow, midCloud, clamp(bump * 0.72 + topLight * 0.38, 0.0, 1.0));
  col = mix(col, brightHighlight, clamp(rim * 0.55 + pow(bump, 2.2) * 0.35 + cursorGlow * 0.35, 0.0, 1.0));

  float finalAlpha = density * clamp(u_opacity, 0.15, 1.0);
  if (finalAlpha < 0.004) discard;
  gl_FragColor = vec4(col * finalAlpha, finalAlpha);
}
`;

function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) / 255;
    const g = parseInt(clean[1] + clean[1], 16) / 255;
    const b = parseInt(clean[2] + clean[2], 16) / 255;
    return [r || 0.22, g || 0.74, b || 0.97];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return [r, g, b];
    }
  }
  return [0.22, 0.74, 0.97];
}

function edgeToFloat(edge: CloudEdge): number {
  if (edge === 'top') return 1.0;
  if (edge === 'left') return 2.0;
  if (edge === 'right') return 3.0;
  return 0.0;
}

export const CloudFogTaskbarCanvas: React.FC<CloudFogTaskbarCanvasProps> = ({
  edge,
  colorHex,
  opacity,
  condenseTarget,
  gatherSpeedSec,
  cursorX,
  cursorY,
  barRect,
  onCondenseProgress,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({
    edge,
    colorHex,
    opacity,
    condenseTarget,
    gatherSpeedSec,
    cursorX,
    cursorY,
    barRect,
    onCondenseProgress,
  });
  propsRef.current = {
    edge,
    colorHex,
    opacity,
    condenseTarget,
    gatherSpeedSec,
    cursorX,
    cursorY,
    barRect,
    onCondenseProgress,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let rafId = 0;
    let disposed = false;
    let contextLost = false;
    let gl: WebGLRenderingContext | null = null;
    let program: WebGLProgram | null = null;
    let uniforms: Record<string, WebGLUniformLocation | null> = {};
    let ctx2d: CanvasRenderingContext2D | null = null;

    const initWebGL = () => {
      try {
        gl = canvas.getContext('webgl', {
          alpha: true,
          premultipliedAlpha: true,
          antialias: false,
          powerPreference: 'low-power',
          preserveDrawingBuffer: false,
        });
        if (!gl) return false;

        const vs = gl.createShader(gl.VERTEX_SHADER);
        const fs = gl.createShader(gl.FRAGMENT_SHADER);
        if (!vs || !fs) return false;

        gl.shaderSource(vs, VERT_SRC);
        gl.compileShader(vs);
        if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
          gl.deleteShader(vs);
          gl.deleteShader(fs);
          return false;
        }

        gl.shaderSource(fs, FRAG_SRC);
        gl.compileShader(fs);
        if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
          gl.deleteShader(vs);
          gl.deleteShader(fs);
          return false;
        }

        program = gl.createProgram();
        if (!program) return false;
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
          gl.deleteProgram(program);
          program = null;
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

        uniforms = {
          u_res: gl.getUniformLocation(program, 'u_res'),
          u_time: gl.getUniformLocation(program, 'u_time'),
          u_condense: gl.getUniformLocation(program, 'u_condense'),
          u_dissipate: gl.getUniformLocation(program, 'u_dissipate'),
          u_cursor: gl.getUniformLocation(program, 'u_cursor'),
          u_bar: gl.getUniformLocation(program, 'u_bar'),
          u_color: gl.getUniformLocation(program, 'u_color'),
          u_opacity: gl.getUniformLocation(program, 'u_opacity'),
          u_edge: gl.getUniformLocation(program, 'u_edge'),
        };

        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        return true;
      } catch {
        return false;
      }
    };

    const webglOk = initWebGL();
    if (!webglOk) {
      ctx2d = canvas.getContext('2d');
    }

    const resize = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, webglOk ? 1.25 : 1);
      const targetW = Math.max(1, Math.floor(vw * dpr));
      const targetH = Math.max(1, Math.floor(vh * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      if (gl && !contextLost) {
        gl.viewport(0, 0, targetW, targetH);
      }
    };
    resize();
    window.addEventListener('resize', resize);

    const onLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onRestored = () => {
      contextLost = false;
      initWebGL();
      resize();
    };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);

    let condense = propsRef.current.condenseTarget;
    let dissipate = 0;
    let lastTime = performance.now();
    let lastReported = -1;
    let frameSkip = 0;

    const render = (now: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(render);

      if (document.hidden) return;
      const p = propsRef.current;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      // Smooth spring-like condensation / smoke dissipation
      const speed = 1 / Math.max(0.14, p.gatherSpeedSec);
      const prevCondense = condense;
      const diff = p.condenseTarget - condense;
      const rate = diff > 0 ? speed * 5.2 : speed * 3.4;
      condense += diff * Math.min(1, dt * rate);
      if (Math.abs(diff) < 0.002) condense = p.condenseTarget;

      // Track outward smoke dissipation burst when retreating from condensed state
      if (condense < prevCondense - 0.001) {
        dissipate = Math.min(1, dissipate + dt * 3.2);
      } else {
        dissipate = Math.max(0, dissipate - dt * 2.2);
      }

      if (p.onCondenseProgress && Math.abs(condense - lastReported) > 0.015) {
        lastReported = condense;
        p.onCondenseProgress(condense);
      }

      // Power-save throttle when idle & fully dissipated
      if (condense < 0.01 && p.condenseTarget < 0.01) {
        frameSkip = (frameSkip + 1) % 3;
        if (frameSkip !== 0) return;
      }

      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);

      // Compute normalized bar capsule center & half-size in GL bottom-up UV coordinates
      let barCx = 0.5;
      let barCy = 0.055;
      let barHw = 0.28;
      let barHh = 0.036;

      if (p.barRect && p.barRect.w > 10 && p.barRect.h > 10) {
        barCx = (p.barRect.x + p.barRect.w * 0.5) / vw;
        barCy = 1.0 - (p.barRect.y + p.barRect.h * 0.5) / vh;
        barHw = (p.barRect.w * 0.52) / vw;
        barHh = (p.barRect.h * 0.58) / vh;
      } else if (p.edge === 'top') {
        barCx = 0.5;
        barCy = 0.945;
      } else if (p.edge === 'left') {
        barCx = 0.04;
        barCy = 0.5;
        barHw = 0.028;
        barHh = 0.28;
      } else if (p.edge === 'right') {
        barCx = 0.96;
        barCy = 0.5;
        barHw = 0.028;
        barHh = 0.28;
      }

      if (gl && program && !contextLost) {
        gl.useProgram(program);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);

        const [r, g, b] = hexToRgb01(p.colorHex);
        gl.uniform2f(uniforms.u_res, canvas.width, canvas.height);
        gl.uniform1f(uniforms.u_time, now * 0.001);
        gl.uniform1f(uniforms.u_condense, condense);
        gl.uniform1f(uniforms.u_dissipate, dissipate);
        gl.uniform2f(uniforms.u_cursor, p.cursorX / vw, 1.0 - p.cursorY / vh);
        gl.uniform4f(uniforms.u_bar, barCx, barCy, barHw, barHh);
        gl.uniform3f(uniforms.u_color, r, g, b);
        gl.uniform1f(uniforms.u_opacity, p.opacity);
        gl.uniform1f(uniforms.u_edge, edgeToFloat(p.edge));

        gl.drawArrays(gl.TRIANGLES, 0, 6);
      } else if (ctx2d) {
        // Lightweight 2D volumetric cloud particle fallback
        const cw = canvas.width;
        const ch = canvas.height;
        ctx2d.clearRect(0, 0, cw, ch);
        const [r, g, b] = hexToRgb01(p.colorHex);
        const cr = Math.round(r * 255);
        const cg = Math.round(g * 255);
        const cb = Math.round(b * 255);
        const cx = barCx * cw;
        const cy = (1 - barCy) * ch;
        const spread = (1 - condense) * 90;
        const t = now * 0.001;

        for (let i = 0; i < 9; i++) {
          const frac = (i / 8) * 2 - 1;
          const ox = (p.edge === 'left' || p.edge === 'right' ? Math.sin(t + i) * 14 : frac * barHw * cw) + Math.cos(t * 1.1 + i * 2) * spread;
          const oy = (p.edge === 'left' || p.edge === 'right' ? frac * barHh * ch : Math.sin(t + i) * 12) + Math.sin(t * 0.9 + i) * spread * 0.6;
          const rad = 52 + (i % 3) * 18;
          const grad = ctx2d.createRadialGradient(cx + ox, cy + oy, 4, cx + ox, cy + oy, rad);
          const a = Math.min(0.65, (0.08 + condense * 0.55) * p.opacity);
          grad.addColorStop(0, `rgba(255,255,255,${(a * 0.9).toFixed(3)})`);
          grad.addColorStop(0.45, `rgba(${cr},${cg},${cb},${(a * 0.65).toFixed(3)})`);
          grad.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
          ctx2d.fillStyle = grad;
          ctx2d.beginPath();
          ctx2d.arc(cx + ox, cy + oy, rad, 0, Math.PI * 2);
          ctx2d.fill();
        }
      }
    };

    rafId = requestAnimationFrame(render);
    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[598] h-screen w-screen select-none"
    />
  );
};

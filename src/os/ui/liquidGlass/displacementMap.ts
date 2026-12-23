import { LG_GLASS_THICKNESS, LG_RIM_RATIO } from './constants';

export interface DisplacementMapSpec {
  key: string;
  width: number;
  height: number;
  radius: number;
  dataUrl: string;
}

const mapCache = new Map<string, DisplacementMapSpec>();
const MAX_CACHE_ENTRIES = 32;

/**
 * Quantize element dimensions to 4px buckets so same-size controls reuse the
 * exact same displacement map and SVG <filter> node without thrashing.
 */
export function buildDisplacementKey(width: number, height: number, radius: number): {
  key: string;
  qWidth: number;
  qHeight: number;
  qRadius: number;
} {
  const qWidth = Math.max(24, Math.min(360, Math.round(width / 4) * 4));
  const qHeight = Math.max(20, Math.min(120, Math.round(height / 4) * 4));
  const qRadius = Math.max(4, Math.min(Math.floor(Math.min(qWidth, qHeight) / 2), Math.round(radius / 2) * 2));
  return {
    key: `${qWidth}x${qHeight}r${qRadius}`,
    qWidth,
    qHeight,
    qRadius,
  };
}

/**
 * Signed Distance Field (SDF) for a rounded rectangle / capsule centered at origin.
 * Negative inside the shape, 0 on boundary, positive outside.
 */
function sdRoundedBox(px: number, py: number, bx: number, by: number, r: number): number {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  const outX = Math.max(qx, 0);
  const outY = Math.max(qy, 0);
  return Math.hypot(outX, outY) + Math.min(Math.max(qx, qy), 0) - r;
}

/**
 * Generates an RG displacement map PNG data URL from the capsule's SDF normal field.
 * - Center stays near neutral (128, 128) -> clear optical window over underlying labels.
 * - Rim band bends strongly along the outward surface normal -> natural convex refraction
 *   along both flat capsule sides and rounded ends.
 * Generated strictly on resize / bucket change (never per frame).
 */
export function getOrCreateSdfDisplacementMap(
  width: number,
  height: number,
  radius: number
): DisplacementMapSpec {
  const { key, qWidth, qHeight, qRadius } = buildDisplacementKey(width, height, radius);
  const existing = mapCache.get(key);
  if (existing) return existing;

  if (typeof document === 'undefined') {
    return { key, width: qWidth, height: qHeight, radius: qRadius, dataUrl: '' };
  }

  const canvas = document.createElement('canvas');
  canvas.width = qWidth;
  canvas.height = qHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { key, width: qWidth, height: qHeight, radius: qRadius, dataUrl: '' };
  }

  const img = ctx.createImageData(qWidth, qHeight);
  const data = img.data;
  const halfW = qWidth / 2;
  const halfH = qHeight / 2;
  const rimWidth = Math.max(4, Math.min(halfW, halfH) * LG_RIM_RATIO);
  const eps = 0.75;

  for (let y = 0; y < qHeight; y++) {
    const py = y + 0.5 - halfH;
    for (let x = 0; x < qWidth; x++) {
      const px = x + 0.5 - halfW;
      const d = sdRoundedBox(px, py, halfW, halfH, qRadius);

      let dx = 0;
      let dy = 0;

      if (d < 0) {
        const distFromEdge = -d;
        if (distFromEdge < rimWidth) {
          // Finite-difference surface normal of the rounded-rect SDF
          const gx =
            sdRoundedBox(px + eps, py, halfW, halfH, qRadius) -
            sdRoundedBox(px - eps, py, halfW, halfH, qRadius);
          const gy =
            sdRoundedBox(px, py + eps, halfW, halfH, qRadius) -
            sdRoundedBox(px, py - eps, halfW, halfH, qRadius);
          const len = Math.hypot(gx, gy) || 1;
          const nx = gx / len;
          const ny = gy / len;

          // Convex lens profile: strongest bend near the rim, smoothly tapering to 0 at center
          const t = 1 - distFromEdge / rimWidth;
          const magnitude = Math.pow(t, LG_GLASS_THICKNESS);
          // Slight inward magnifying pull at rim (negative normal pulls periphery inward like a convex droplet)
          dx = -nx * magnitude;
          dy = -ny * magnitude;
        }
      }

      const idx = (y * qWidth + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(128 + dx * 127)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + dy * 127)));
      data[idx + 2] = 128;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const dataUrl = canvas.toDataURL('image/png');

  if (mapCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = mapCache.keys().next().value;
    if (oldestKey) mapCache.delete(oldestKey);
  }

  const spec: DisplacementMapSpec = {
    key,
    width: qWidth,
    height: qHeight,
    radius: qRadius,
    dataUrl,
  };
  mapCache.set(key, spec);
  return spec;
}

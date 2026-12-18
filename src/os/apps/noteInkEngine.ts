// =========================================================================
// GlassiumOS Note: Vector Handwriting, Smart Shape Recognition,
// Web Crypto AES-GCM Note Lock, and PDF.js Canvas Renderer
// =========================================================================

export type PenTool = 'ballpoint' | 'fountain' | 'highlighter' | 'eraser-stroke' | 'eraser-partial' | 'lasso';

export interface InkPoint {
  x: number;
  y: number;
  p: number; // pointer pressure (0.1..1.0)
  t: number; // timestamp ms
}

export type SmartShapeKind = 'line' | 'arrow' | 'ellipse' | 'triangle' | 'rectangle' | 'star';

export interface SmartShapeGeometry {
  kind: SmartShapeKind;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  cx?: number;
  cy?: number;
  rx?: number;
  ry?: number;
  vertices?: Array<{ x: number; y: number }>;
}

export interface InkStroke {
  id: string;
  tool: 'ballpoint' | 'fountain' | 'highlighter';
  color: string;
  width: number;
  points: InkPoint[];
  shape?: SmartShapeGeometry;
  rawPointsBackup?: InkPoint[]; // Kept so 1-step Undo reverts Smart Shape back to original freehand stroke
}

// =========================================================================
// 1. Smart Shape Geometric Recognizer
// Recognizes: Line, Arrow, Circle/Ellipse, Triangle, Rectangle, Star
// =========================================================================
function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function pointToSegmentDist(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function rdpSimplify(pts: InkPoint[], epsilon: number): InkPoint[] {
  if (pts.length <= 2) return pts;
  let maxD = 0;
  let idx = 0;
  const first = pts[0];
  const last = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) {
    const d = pointToSegmentDist(pts[i], first, last);
    if (d > maxD) {
      maxD = d;
      idx = i;
    }
  }
  if (maxD > epsilon) {
    const left = rdpSimplify(pts.slice(0, idx + 1), epsilon);
    const right = rdpSimplify(pts.slice(idx), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

export function recognizeSmartShape(pts: InkPoint[]): SmartShapeGeometry | null {
  if (pts.length < 6) return null;

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  let totalLen = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    if (i > 0) totalLen += dist(pts[i - 1], p);
  }
  const bw = maxX - minX;
  const bh = maxY - minY;
  const diag = Math.hypot(bw, bh);
  if (diag < 28 || totalLen < 32) return null;

  const start = pts[0];
  const end = pts[pts.length - 1];
  const startEndDist = dist(start, end);
  const isClosed = startEndDist < Math.max(32, diag * 0.3);

  // A. Straight Line detection (open & very low deviation from chord)
  if (!isClosed) {
    let maxLineDev = 0;
    for (const p of pts) {
      const d = pointToSegmentDist(p, start, end);
      if (d > maxLineDev) maxLineDev = d;
    }
    if (maxLineDev < Math.max(9, startEndDist * 0.085) && startEndDist / totalLen > 0.88) {
      return { kind: 'line', x1: start.x, y1: start.y, x2: end.x, y2: end.y };
    }

    // B. Arrow detection: mostly straight shaft followed by sharp head/hook near end
    const splitIdx = Math.floor(pts.length * 0.68);
    const shaftEnd = pts[splitIdx];
    let shaftMaxDev = 0;
    for (let i = 0; i <= splitIdx; i++) {
      const d = pointToSegmentDist(pts[i], start, shaftEnd);
      if (d > shaftMaxDev) shaftMaxDev = d;
    }
    const shaftLen = dist(start, shaftEnd);
    const tailLen = dist(shaftEnd, end);
    if (
      shaftLen > 36 &&
      shaftMaxDev < Math.max(10, shaftLen * 0.1) &&
      tailLen > 10 &&
      tailLen < shaftLen * 0.55
    ) {
      // Find the furthest point along the shaft direction as the true arrowhead tip
      const ux = (shaftEnd.x - start.x) / shaftLen;
      const uy = (shaftEnd.y - start.y) / shaftLen;
      let maxProj = -Infinity;
      let tip = shaftEnd;
      for (let i = Math.floor(pts.length * 0.5); i < pts.length; i++) {
        const proj = (pts[i].x - start.x) * ux + (pts[i].y - start.y) * uy;
        if (proj > maxProj) {
          maxProj = proj;
          tip = pts[i];
        }
      }
      return { kind: 'arrow', x1: start.x, y1: start.y, x2: tip.x, y2: tip.y };
    }
    return null;
  }

  // Closed shape analysis
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = Math.max(8, bw / 2);
  const ry = Math.max(8, bh / 2);

  // C. Star detection: count radial local maxima around centroid (5 peaks)
  const radii = pts.map((p) => dist(p, { x: cx, y: cy }));
  const avgR = radii.reduce((a, b) => a + b, 0) / radii.length;
  let peaks = 0;
  const step = Math.max(2, Math.floor(pts.length / 36));
  let inPeak = false;
  for (let i = 0; i < radii.length; i += step) {
    if (radii[i] > avgR * 1.18) {
      if (!inPeak) {
        peaks++;
        inPeak = true;
      }
    } else if (radii[i] < avgR * 0.92) {
      inPeak = false;
    }
  }
  if (peaks >= 4 && peaks <= 6 && totalLen > Math.PI * (rx + ry) * 1.15) {
    const outerR = Math.min(rx, ry);
    const innerR = outerR * 0.44;
    const vertices: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? outerR : innerR;
      vertices.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
    return { kind: 'star', x1: minX, y1: minY, x2: maxX, y2: maxY, cx, cy, rx, ry, vertices };
  }

  // D. Circle / Ellipse detection: normalized radial variance to ellipse equation
  let ellErrSum = 0;
  for (const p of pts) {
    const nx = (p.x - cx) / rx;
    const ny = (p.y - cy) / ry;
    ellErrSum += Math.abs(Math.hypot(nx, ny) - 1);
  }
  const meanEllErr = ellErrSum / pts.length;

  // Polygon corner count via RDP simplification
  const simplified = rdpSimplify(pts, Math.max(10, diag * 0.085));
  const cornerCount = simplified.length - (dist(simplified[0], simplified[simplified.length - 1]) < diag * 0.25 ? 1 : 0);

  if (meanEllErr < 0.145 && cornerCount > 4) {
    const isCircle = Math.abs(rx - ry) / Math.max(rx, ry) < 0.18;
    const finalRx = isCircle ? (rx + ry) / 2 : rx;
    const finalRy = isCircle ? (rx + ry) / 2 : ry;
    return { kind: 'ellipse', x1: cx - finalRx, y1: cy - finalRy, x2: cx + finalRx, y2: cy + finalRy, cx, cy, rx: finalRx, ry: finalRy };
  }

  // E. Triangle detection (3 corners)
  if (cornerCount === 3) {
    const verts = simplified.slice(0, 3).map((p) => ({ x: p.x, y: p.y }));
    return { kind: 'triangle', x1: minX, y1: minY, x2: maxX, y2: maxY, vertices: verts };
  }

  // F. Rectangle / Square detection (4 corners)
  if (cornerCount === 4) {
    return {
      kind: 'rectangle',
      x1: minX,
      y1: minY,
      x2: maxX,
      y2: maxY,
      vertices: [
        { x: minX, y: minY },
        { x: maxX, y: minY },
        { x: maxX, y: maxY },
        { x: minX, y: maxY },
      ],
    };
  }

  // Fallback ellipse if reasonably round
  if (meanEllErr < 0.19) {
    return { kind: 'ellipse', x1: minX, y1: minY, x2: maxX, y2: maxY, cx, cy, rx, ry };
  }

  return null;
}

// =========================================================================
// 2. Canvas Vector Renderer (Ballpoint, Pressure Fountain Pen, Multiply Highlighter, Smart Shapes)
// =========================================================================
export function renderInkStrokesToCanvas(
  ctx: CanvasRenderingContext2D,
  strokes: InkStroke[],
  selectedIds: Set<string>,
  lassoPolygon?: Array<{ x: number; y: number }>
): void {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);

  for (const s of strokes) {
    ctx.save();
    const isSelected = selectedIds.has(s.id);
    if (s.tool === 'highlighter') {
      ctx.globalAlpha = 0.34;
      ctx.globalCompositeOperation = 'multiply';
    } else {
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (isSelected) {
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 10;
    }

    if (s.shape) {
      const sh = s.shape;
      ctx.lineWidth = s.tool === 'highlighter' ? s.width * 3.2 : s.width;
      ctx.beginPath();
      if (sh.kind === 'line') {
        ctx.moveTo(sh.x1, sh.y1);
        ctx.lineTo(sh.x2, sh.y2);
        ctx.stroke();
      } else if (sh.kind === 'arrow') {
        ctx.moveTo(sh.x1, sh.y1);
        ctx.lineTo(sh.x2, sh.y2);
        ctx.stroke();
        const angle = Math.atan2(sh.y2 - sh.y1, sh.x2 - sh.x1);
        const headLen = Math.max(12, s.width * 3.8);
        ctx.beginPath();
        ctx.moveTo(sh.x2, sh.y2);
        ctx.lineTo(sh.x2 - headLen * Math.cos(angle - Math.PI / 6), sh.y2 - headLen * Math.sin(angle - Math.PI / 6));
        ctx.moveTo(sh.x2, sh.y2);
        ctx.lineTo(sh.x2 - headLen * Math.cos(angle + Math.PI / 6), sh.y2 - headLen * Math.sin(angle + Math.PI / 6));
        ctx.stroke();
      } else if (sh.kind === 'ellipse' && sh.cx !== undefined && sh.cy !== undefined && sh.rx && sh.ry) {
        ctx.ellipse(sh.cx, sh.cy, sh.rx, sh.ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (sh.kind === 'rectangle') {
        ctx.strokeRect(sh.x1, sh.y1, sh.x2 - sh.x1, sh.y2 - sh.y1);
      } else if ((sh.kind === 'triangle' || sh.kind === 'star') && sh.vertices && sh.vertices.length >= 3) {
        ctx.moveTo(sh.vertices[0].x, sh.vertices[0].y);
        for (let i = 1; i < sh.vertices.length; i++) {
          ctx.lineTo(sh.vertices[i].x, sh.vertices[i].y);
        }
        ctx.closePath();
        ctx.stroke();
      }
      ctx.restore();
      continue;
    }

    if (s.points.length === 1) {
      const p = s.points[0];
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1, s.width / 2), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      continue;
    }

    if (s.tool === 'fountain') {
      // Variable line width based on Pointer pressure & velocity
      for (let i = 1; i < s.points.length; i++) {
        const a = s.points[i - 1];
        const b = s.points[i];
        const dt = Math.max(1, b.t - a.t);
        const speed = dist(a, b) / dt;
        const speedFactor = Math.max(0.55, Math.min(1.25, 1.15 - speed * 0.35));
        const pressureFactor = Math.max(0.4, Math.min(1.7, (b.p || 0.5) * 1.45));
        ctx.lineWidth = Math.max(1, s.width * speedFactor * pressureFactor);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    } else {
      ctx.lineWidth = s.tool === 'highlighter' ? s.width * 3.8 : s.width;
      ctx.beginPath();
      ctx.moveTo(s.points[0].x, s.points[0].y);
      for (let i = 1; i < s.points.length - 1; i++) {
        const midX = (s.points[i].x + s.points[i + 1].x) / 2;
        const midY = (s.points[i].y + s.points[i + 1].y) / 2;
        ctx.quadraticCurveTo(s.points[i].x, s.points[i].y, midX, midY);
      }
      const last = s.points[s.points.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Draw active lasso selection outline
  if (lassoPolygon && lassoPolygon.length > 1) {
    ctx.save();
    ctx.strokeStyle = '#38bdf8';
    ctx.fillStyle = 'rgba(56,189,248,0.12)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(lassoPolygon[0].x, lassoPolygon[0].y);
    for (let i = 1; i < lassoPolygon.length; i++) ctx.lineTo(lassoPolygon[i].x, lassoPolygon[i].y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

export function pointInPolygon(pt: { x: number; y: number }, poly: Array<{ x: number; y: number }>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect = yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function strokeIntersectsPoint(s: InkStroke, x: number, y: number, radius = 14): boolean {
  if (s.shape) {
    const sh = s.shape;
    if (sh.kind === 'line' || sh.kind === 'arrow') {
      return pointToSegmentDist({ x, y }, { x: sh.x1, y: sh.y1 }, { x: sh.x2, y: sh.y2 }) <= radius;
    }
    return x >= sh.x1 - radius && x <= sh.x2 + radius && y >= sh.y1 - radius && y <= sh.y2 + radius;
  }
  return s.points.some((p) => Math.hypot(p.x - x, p.y - y) <= radius);
}

export function transformStroke(s: InkStroke, dx: number, dy: number, scale = 1): InkStroke {
  const pts = s.points;
  const cx = pts.reduce((a, p) => a + p.x, 0) / Math.max(1, pts.length);
  const cy = pts.reduce((a, p) => a + p.y, 0) / Math.max(1, pts.length);
  const mapPt = (x: number, y: number) => ({
    x: cx + (x - cx) * scale + dx,
    y: cy + (y - cy) * scale + dy,
  });

  const nextPoints = pts.map((p) => {
    const m = mapPt(p.x, p.y);
    return { ...p, x: m.x, y: m.y };
  });

  let nextShape = s.shape;
  if (s.shape) {
    const p1 = mapPt(s.shape.x1, s.shape.y1);
    const p2 = mapPt(s.shape.x2, s.shape.y2);
    const c = s.shape.cx !== undefined && s.shape.cy !== undefined ? mapPt(s.shape.cx, s.shape.cy) : undefined;
    nextShape = {
      ...s.shape,
      x1: p1.x,
      y1: p1.y,
      x2: p2.x,
      y2: p2.y,
      cx: c?.x,
      cy: c?.y,
      rx: s.shape.rx ? s.shape.rx * scale : undefined,
      ry: s.shape.ry ? s.shape.ry * scale : undefined,
      vertices: s.shape.vertices?.map((v) => mapPt(v.x, v.y)),
    };
  }
  return { ...s, points: nextPoints, shape: nextShape };
}

// =========================================================================
// 3. Web Crypto API Password / PIN Encryption (PBKDF2 + AES-GCM)
// =========================================================================
async function deriveAesKey(password: string, saltBytes: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMat = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: saltBytes as BufferSource, iterations: 100000, hash: 'SHA-256' },
    keyMat,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function encryptNoteSecret(
  plainJson: string,
  password: string
): Promise<{ encryptedPayload: string; lockSalt: string }> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(password, salt);
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plainJson)
  );
  const combined = new Uint8Array(iv.length + cipher.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(cipher), iv.length);
  return {
    encryptedPayload: bytesToBase64(combined),
    lockSalt: bytesToBase64(salt),
  };
}

export async function decryptNoteSecret(
  encryptedPayload: string,
  lockSalt: string,
  password: string
): Promise<string> {
  const salt = base64ToBytes(lockSalt);
  const combined = base64ToBytes(encryptedPayload);
  const iv = combined.slice(0, 12);
  const data = combined.slice(12);
  const key = await deriveAesKey(password, salt);
  const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
  return new TextDecoder().decode(plainBuf);
}

// =========================================================================
// 4. PDF.js Page-to-Image Renderer (for direct ink annotation on PDFs)
// =========================================================================
export async function renderPdfBlobToPageImages(blob: Blob, maxPages = 6): Promise<string[]> {
  try {
    const pdfjs = await import('pdfjs-dist');
    const workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
    pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
    const buf = await blob.arrayBuffer();
    const doc = await pdfjs.getDocument({ data: buf }).promise;
    const count = Math.min(doc.numPages, maxPages);
    const urls: string[] = [];
    for (let p = 1; p <= count; p++) {
      const page = await doc.getPage(p);
      const viewport = page.getViewport({ scale: 1.35 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
        urls.push(canvas.toDataURL('image/png'));
      }
    }
    return urls;
  } catch (err) {
    console.warn('PDF.js render fallback:', err);
    return [];
  }
}

import { AppId } from './types';

export interface VirtualFile {
  id: string;
  name: string;
  kind: 'file';
  type: 'text' | 'image' | 'audio' | 'pdf' | 'video' | 'html' | 'zip';
  content: string; // text content, image URL, audio metadata, HTML source, or PDF summary
  createdAt: number;
  tags?: string[];
  description?: string;
  sizeBytes?: number;
  localAssetId?: string;
  contentInIdb?: boolean;
  storageUrl?: string;
  syncStatus?: 'local' | 'syncing' | 'synced';
}

export interface VirtualFolder {
  id: string;
  name: string;
  kind: 'folder';
  children: VirtualNode[];
  tags?: string[];
}

export type VirtualNode = VirtualFile | VirtualFolder;

const img = (
  id: string,
  name: string,
  url: string,
  tags: string[] = [],
  description = '',
  daysAgo = 0,
  sizeBytes = 1_840_000
): VirtualFile => ({
  id,
  name,
  kind: 'file',
  type: 'image',
  content: url,
  createdAt: Date.now() - daysAgo * 86400000,
  tags,
  description,
  sizeBytes,
  syncStatus: 'synced',
});

const txt = (
  id: string,
  name: string,
  content: string,
  tags: string[] = [],
  description = '',
  daysAgo = 0
): VirtualFile => ({
  id,
  name,
  kind: 'file',
  type: 'text',
  content,
  createdAt: Date.now() - daysAgo * 86400000,
  tags,
  description,
  sizeBytes: Math.max(512, content.length * 2),
  syncStatus: 'synced',
});

const pdf = (
  id: string,
  name: string,
  content: string,
  tags: string[] = [],
  description = ''
): VirtualFile => ({
  id,
  name,
  kind: 'file',
  type: 'pdf',
  content,
  createdAt: Date.now() - 2 * 86400000,
  tags,
  description,
  sizeBytes: 2_420_000,
  syncStatus: 'synced',
});

const aud = (
  id: string,
  name: string,
  content: string,
  tags: string[] = [],
  description = ''
): VirtualFile => ({
  id,
  name,
  kind: 'file',
  type: 'audio',
  content,
  createdAt: Date.now() - 3 * 86400000,
  tags,
  description,
  sizeBytes: 4_850_000,
  syncStatus: 'synced',
});

const htmlGameSample = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Glass Pulse Breaker</title>
<style>
  html,body{margin:0;height:100%;background:#070b14;overflow:hidden;font-family:system-ui,sans-serif;color:#fff}
  canvas{display:block;width:100%;height:100%}
  .hud{position:fixed;top:14px;left:18px;font-size:13px;font-weight:700;letter-spacing:.08em;opacity:.85}
</style>
</head>
<body>
<div class="hud" id="hud">SCORE 0 · MOVE MOUSE TO BOUNCE</div>
<canvas id="c"></canvas>
<script>
  const c = document.getElementById('c'), ctx = c.getContext('2d'), hud = document.getElementById('hud');
  let w = c.width = innerWidth, h = c.height = innerHeight;
  addEventListener('resize', () => { w = c.width = innerWidth; h = c.height = innerHeight; });
  let px = w / 2, bx = w / 2, by = h * 0.6, vx = 4.2, vy = -4.6, score = 0;
  const bricks = [];
  for (let r = 0; r < 5; r++) for (let col = 0; col < 10; col++) bricks.push({ r, col, alive: true });
  addEventListener('pointermove', (e) => { px = e.clientX; });
  function loop() {
    ctx.fillStyle = 'rgba(7,11,20,0.28)'; ctx.fillRect(0, 0, w, h);
    const bw = (w - 80) / 10, bh = 22;
    bricks.forEach(b => {
      if (!b.alive) return;
      const x = 40 + b.col * bw + 4, y = 64 + b.r * (bh + 8);
      ctx.fillStyle = 'hsla(' + (190 + b.r * 26) + ',90%,60%,0.82)';
      ctx.fillRect(x, y, bw - 8, bh);
      if (bx > x && bx < x + bw - 8 && by > y && by < y + bh) {
        b.alive = false; vy *= -1; score += 100;
        hud.textContent = 'SCORE ' + score + ' · GLASS PULSE BREAKER';
      }
    });
    bx += vx; by += vy;
    if (bx < 10 || bx > w - 10) vx *= -1;
    if (by < 10) vy *= -1;
    if (by > h - 38 && Math.abs(bx - px) < 68 && vy > 0) {
      vy = -Math.abs(vy); vx = ((bx - px) / 68) * 6.5;
    }
    if (by > h + 20) { bx = w / 2; by = h * 0.6; vy = -4.6; }
    ctx.fillStyle = '#38bdf8'; ctx.fillRect(px - 60, h - 32, 120, 10);
    ctx.beginPath(); ctx.arc(bx, by, 8, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    requestAnimationFrame(loop);
  }
  loop();
</script>
</body>
</html>`;

const initial: VirtualFolder = {
  id: 'root',
  name: 'This PC',
  kind: 'folder',
  children: [
    {
      id: 'documents',
      name: 'Documents',
      kind: 'folder',
      children: [
        txt(
          'doc-welcome',
          'Welcome.txt',
          'Welcome to GlassiumOS 6 FIX 1 (Glasispect UI)!\n\nThis web operating system includes Glasispect UI 2 Glass & Material, Generative UI, Game Hub with 10-Band EQ & 3D Audio, GlassiumOS Note with Smart Shape Ink, and GlassiumOS Files with Sidebar Dock.',
          ['OS6開発', '重要'],
          'GlassiumOS 6 FIX 1 ウェルカムガイド'
        ),
        txt(
          'doc-notes',
          'SystemNotes.txt',
          'GlassiumOS 6 FIX 1 Highlights:\n- GlassiumOS Game Hub: Liquid Glass UI, 3-Col Marquee, 10-Band Bezier EQ, HRTF 3D Audio & 8-Widget Overlay\n- GlassiumOS Note: Dashboard, Smart Shape Ink, PDF/Image Annotation, Voice Memo & Sticky Sync\n- GlassiumOS Files: Collapsible Vertical Dock, 4 View Modes, Batch Rename & Direct OS Integration\n- Glasispect UI 2: Glass & Material + Generative UI + Physilyrics™ + Tidal Proxy Hi-Fi',
          ['OS6開発'],
          'GlassiumOS 6 FIX 1 リリースノート'
        ),
        pdf(
          'doc-spec-pdf',
          'Glasispect_Architecture.pdf',
          'GLASISPECT UI SPECIFICATION v6.1\n\n1. Liquid Glass Surface: Multi-layer backdrop blur + saturate + inset specular highlights.\n2. Smart Shape Ink: Automatic vector geometry beautification with 1-step Undo.\n3. Collapsible Sidebar Dock: Tabbed folder workspace with drag-and-drop routing.',
          ['OS6開発', 'デザイン'],
          'GlasispectUI 空間レイヤーとLiquid Glass仕様書PDF'
        ),
        txt(
          'doc-shader-code',
          'liquid_glass.glsl',
          '// GlassiumOS 6 Liquid Glass Fragment Shader\nprecision highp float;\nuniform vec2 u_resolution;\nuniform float u_time;\nuniform vec3 u_accent;\nvoid main() {\n  vec2 uv = gl_FragCoord.xy / u_resolution;\n  float glow = smoothstep(0.8, 0.0, length(uv - vec2(0.5)));\n  gl_FragColor = vec4(mix(vec3(0.05, 0.08, 0.14), u_accent, glow * 0.35), 0.72);\n}',
          ['OS6開発', 'デザイン'],
          'Liquid Glass 用のGLSLシェーダーサンプルコード',
          1
        ),
      ],
    },
    {
      id: 'pictures',
      name: 'Pictures',
      kind: 'folder',
      children: [
        img(
          'pic-spect-crimson',
          'Crimson_Spect_Art.png',
          'https://images.pexels.com/photos/2832382/pexels-photo-2832382.jpeg?auto=compress&cs=tinysrgb&w=1200',
          ['OS6開発', 'デザイン'],
          '先週作った、赤っぽい背景のお絵描きファイル — Spect Studio制作 (Crimson Rose Nebula アートワーク)',
          7,
          2_310_000
        ),
        img(
          'pic-1',
          'Aurora.jpg',
          'https://images.pexels.com/photos/1933239/pexels-photo-1933239.jpeg?auto=compress&cs=tinysrgb&w=1200',
          ['デザイン'],
          'Amethyst & Cyan Silk オーロラコンセプト写真',
          4,
          1_920_000
        ),
        img(
          'pic-2',
          'CosmicNebula.jpg',
          'https://images.pexels.com/photos/2150/sky-space-dark-galaxy.jpg?auto=compress&cs=tinysrgb&w=1200',
          ['デザイン'],
          '深宇宙ネビュラ高解像度アート',
          5,
          3_150_000
        ),
        img(
          'pic-3',
          'Oasis.jpg',
          'https://images.pexels.com/photos/1032650/pexels-photo-1032650.jpeg?auto=compress&cs=tinysrgb&w=1200',
          ['デザイン'],
          'エメラルドオアシス風景画',
          10,
          1_680_000
        ),
      ],
    },
    {
      id: 'downloads',
      name: 'Downloads',
      kind: 'folder',
      children: [
        {
          id: 'dl-html-game-1',
          name: 'Glass_Pulse_Breaker.html',
          kind: 'file',
          type: 'html',
          content: htmlGameSample,
          createdAt: Date.now() - 3600000,
          tags: ['OS6開発', 'ゲーム'],
          description: 'Game Hub に直接登録して即プレイできるHTML5ブロック崩しサンプル',
          sizeBytes: htmlGameSample.length,
          syncStatus: 'synced',
        },
        txt(
          'dl-readme',
          'README.txt',
          'Downloads folder. Files you save from Note or download from Browser/App Store appear here.\nTry right-clicking Glass_Pulse_Breaker.html to register it directly in GlassiumOS Game Hub!',
          ['重要'],
          'ダウンロードフォルダの説明テキスト'
        ),
        img(
          'dl-img-1',
          'UI_Concept_01.jpg',
          'https://images.pexels.com/photos/3109807/pexels-photo-3109807.jpeg?auto=compress&cs=tinysrgb&w=1200',
          ['OS6開発'],
          'ダウンロードしたGlasispectUIコンセプト画像1',
          2,
          1_420_000
        ),
        img(
          'dl-img-2',
          'Glasispect_Banner_02.jpg',
          'https://images.pexels.com/photos/2693212/pexels-photo-2693212.png?auto=compress&cs=tinysrgb&w=1200',
          ['デザイン'],
          'ダウンロードしたプロモーションバナー画像2',
          1,
          1_590_000
        ),
        img(
          'dl-img-3',
          'Aurora_Sample_03.jpg',
          'https://images.pexels.com/photos/1624496/pexels-photo-1624496.jpeg?auto=compress&cs=tinysrgb&w=1200',
          ['OS6開発', 'デザイン'],
          'ダウンロードしたLive2Dシルク壁紙サンプル画像3',
          1,
          2_040_000
        ),
        aud(
          'dl-audio-1',
          'Synth_Preview.mp3',
          'Track: Glasispect Ambient Synth Wave\nArtist: Spect Audio Engine\nTempo: 124 BPM · Key: C Minor · Duration: 02:48',
          ['デザイン'],
          'GlasispectUI 起動サウンド＆アンビエントシンセ音源'
        ),
      ],
    },
    {
      id: 'trash',
      name: 'Recycle Bin',
      kind: 'folder',
      children: [
        txt('trash-old-cache', 'deprecated_cache.log', 'Old v4.7 cache file staged for automatic purge.'),
      ],
    },
  ],
};

export function getInitialFileSystem(): VirtualFolder {
  return JSON.parse(JSON.stringify(initial)) as VirtualFolder;
}

// path helpers
export function findNode(root: VirtualFolder, path: string[]): VirtualNode | null {
  let current: VirtualNode = root;
  for (const seg of path) {
    if (current.kind !== 'folder') return null;
    const found: VirtualNode | undefined = current.children.find((c) => c.name === seg);
    if (!found) return null;
    current = found;
  }
  return current;
}

export function getFolder(root: VirtualFolder, path: string[]): VirtualFolder | null {
  const node = findNode(root, path);
  return node && node.kind === 'folder' ? node : null;
}

export function findParent(root: VirtualFolder, path: string[]): VirtualFolder | null {
  if (path.length === 0) return null;
  return getFolder(root, path.slice(0, -1));
}

export type { AppId };

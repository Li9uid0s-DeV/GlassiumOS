import slopeCover from '../../assets/images/game_slope_3d_1797591745048.jpg';
import glasiaCover from '../../assets/images/game_glasia_dungeons_1797591748051.jpg';
import { CustomRegisteredGame, loadCustomRegisteredGames } from '../cloudSyncService';

export type GameCategory =
  | 'FPS'
  | 'RPG'
  | 'Action'
  | 'Racing'
  | 'Puzzle'
  | 'Horror'
  | 'Rhythm';

export type GameEngineType = 'HTML5' | 'Unity';
export type GameSourceType = 'Original' | '3kh0' | 'Fancade' | 'Files';

export interface GameHubItem {
  id: string;
  title: string;
  titleJa?: string;
  shortDescription: string;
  shortDescriptionJa: string;
  fullDescription: string;
  fullDescriptionJa: string;
  controls: string;
  controlsJa: string;
  coverImage: string;
  screenshots: string[];
  icon: string;
  category: GameCategory;
  engineType: GameEngineType;
  source: GameSourceType;
  url: string;
  mirrorUrls?: string[];
  htmlContent?: string;
  nativeMode?: 'velocity' | 'maze' | '2048' | 'puzzles';
  isRecommended: boolean;
  tags: string[];
  accentHex: string;
}

type ArtworkMotif = 'grid' | 'rings' | 'hex' | 'wave' | 'blocks';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function makeSvgArtwork(
  title: string,
  subtitle: string,
  c1: string,
  c2: string,
  c3: string,
  motif: ArtworkMotif,
  badge?: string
): string {
  const deco =
    motif === 'grid'
      ? `<path d="M0 240 L640 240 M0 280 L640 280 M0 320 L640 320 M160 180 L40 400 M320 180 L320 400 M480 180 L600 400" stroke="${c3}" stroke-opacity="0.35" stroke-width="1.5"/>`
      : motif === 'rings'
        ? `<circle cx="480" cy="175" r="126" fill="none" stroke="${c3}" stroke-opacity="0.4" stroke-width="2"/><circle cx="480" cy="175" r="82" fill="none" stroke="${c3}" stroke-opacity="0.65" stroke-width="3"/><circle cx="480" cy="175" r="36" fill="${c3}" fill-opacity="0.24"/>`
        : motif === 'hex'
          ? `<polygon points="485,84 560,128 560,218 485,262 410,218 410,128" fill="none" stroke="${c3}" stroke-opacity="0.55" stroke-width="3"/><polygon points="485,116 533,144 533,204 485,232 437,204 437,144" fill="${c3}" fill-opacity="0.16" stroke="${c3}" stroke-opacity="0.72" stroke-width="2"/>`
          : motif === 'blocks'
            ? `<rect x="372" y="92" width="56" height="56" rx="12" fill="${c3}" fill-opacity="0.22" stroke="${c3}" stroke-opacity="0.6"/><rect x="440" y="92" width="56" height="56" rx="12" fill="${c3}" fill-opacity="0.42" stroke="${c3}" stroke-opacity="0.8"/><rect x="508" y="92" width="56" height="56" rx="12" fill="${c3}" fill-opacity="0.15" stroke="${c3}" stroke-opacity="0.5"/><rect x="440" y="160" width="56" height="56" rx="12" fill="${c3}" fill-opacity="0.3" stroke="${c3}" stroke-opacity="0.7"/><rect x="508" y="160" width="56" height="56" rx="12" fill="${c3}" fill-opacity="0.55" stroke="${c3}"/>`
            : `<path d="M0 250 Q160 165 320 245 T640 225" fill="none" stroke="${c3}" stroke-opacity="0.65" stroke-width="3"/><path d="M0 288 Q160 200 320 280 T640 260" fill="none" stroke="${c3}" stroke-opacity="0.35" stroke-width="2"/>`;

  const safeTitle = escapeXml(title);
  const safeSub = escapeXml(subtitle);
  const badgeSvg = badge
    ? `<rect x="42" y="38" width="${Math.max(76, badge.length * 10 + 26)}" height="28" rx="14" fill="rgba(255,255,255,0.12)" stroke="rgba(255,255,255,0.22)"/><text x="56" y="57" fill="#ffffff" font-family="system-ui, -apple-system, sans-serif" font-size="12" font-weight="700" letter-spacing="0.8">${escapeXml(badge)}</text>`
    : '';

  const fontSize = title.length > 20 ? 28 : title.length > 14 ? 32 : 36;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="55%" stop-color="${c2}"/>
        <stop offset="100%" stop-color="#050812"/>
      </linearGradient>
      <radialGradient id="glow" cx="75%" cy="38%" r="50%">
        <stop offset="0%" stop-color="${c3}" stop-opacity="0.45"/>
        <stop offset="100%" stop-color="${c3}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="640" height="400" fill="url(#bg)"/>
    <rect width="640" height="400" fill="url(#glow)"/>
    ${deco}
    ${badgeSvg}
    <text x="42" y="290" fill="#ffffff" font-family="system-ui, -apple-system, sans-serif" font-size="${fontSize}" font-weight="800" letter-spacing="-0.5">${safeTitle}</text>
    <text x="44" y="324" fill="rgba(255,255,255,0.7)" font-family="system-ui, -apple-system, sans-serif" font-size="16" font-weight="500">${safeSub}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const CATEGORY_THEME: Record<
  GameCategory,
  { c1: string; c2: string; c3: string; motif: ArtworkMotif; icon: string }
> = {
  FPS: { c1: '#071426', c2: '#0f2847', c3: '#38bdf8', motif: 'rings', icon: 'gps_fixed' },
  Action: { c1: '#0a1428', c2: '#1a1f44', c3: '#818cf8', motif: 'wave', icon: 'bolt' },
  Racing: { c1: '#1a0e1d', c2: '#331524', c3: '#fb923c', motif: 'grid', icon: 'directions_car' },
  Puzzle: { c1: '#081b26', c2: '#103242', c3: '#2dd4bf', motif: 'blocks', icon: 'extension' },
  Horror: { c1: '#120710', c2: '#260c19', c3: '#f43f5e', motif: 'rings', icon: 'visibility' },
  Rhythm: { c1: '#160d29', c2: '#2b1548', c3: '#e879f9', motif: 'wave', icon: 'music_note' },
  RPG: { c1: '#1a1208', c2: '#32200d', c3: '#fbbf24', motif: 'hex', icon: 'explore' },
};

/**
 * Verified multi-mirror CDN generator for 3kh0-Assets repositories.
 * All 3 mirrors return HTTP 200 text/html without X-Frame-Options or frame-ancestors CSP.
 */
export function build3kh0Mirrors(slug: string): string[] {
  return [
    `https://rawcdn.githack.com/Nailington/3kh0-assets/fixy/${slug}/index.html`,
    `https://rawcdn.githack.com/TheNinjaVerse/3kh0-assets/main/${slug}/index.html`,
    `https://rawcdn.githack.com/tharun9772/3kh0-assets/main/${slug}/index.html`,
  ];
}

interface External3kh0Seed {
  slug: string;
  title: string;
  titleJa?: string;
  category: GameCategory;
  engine?: GameEngineType;
  desc: string;
  descJa: string;
  controls?: string;
  controlsJa?: string;
  recommended?: boolean;
  tags?: string[];
  accent?: string;
  icon?: string;
  extraMirrors?: string[];
}

function create3kh0Game(seed: External3kh0Seed): GameHubItem {
  const theme = CATEGORY_THEME[seed.category];
  const accent = seed.accent || theme.c3;
  const mirrors = [...(seed.extraMirrors || []), ...build3kh0Mirrors(seed.slug)];
  const badge = `3KH0 · ${seed.category.toUpperCase()}`;
  const cover = makeSvgArtwork(
    seed.title,
    `${seed.category} · ${seed.engine || 'HTML5'} · Multi-Mirror`,
    theme.c1,
    theme.c2,
    accent,
    theme.motif,
    badge
  );
  const shot2 = makeSvgArtwork(
    `${seed.title.toUpperCase()} · STAGE`,
    seed.desc.slice(0, 44),
    theme.c2,
    theme.c1,
    accent,
    theme.motif === 'grid' ? 'wave' : 'grid',
    '3KH0-ASSETS'
  );
  const defaultControls =
    seed.category === 'FPS'
      ? 'WASD Move · Mouse Aim & Shoot · Space Jump · Shift+Tab Overlay'
      : seed.category === 'Racing'
        ? 'WASD / Arrow Keys Drive & Drift · Space Brake/Boost'
        : seed.category === 'Puzzle'
          ? 'Mouse Click / Drag or Arrow Keys · R Restart'
          : seed.category === 'Rhythm'
            ? 'Arrow Keys / WASD / Space on Beat'
            : 'WASD / Arrow Keys · Mouse / Space Action';
  const defaultControlsJa =
    seed.category === 'FPS'
      ? 'WASD 移動 · マウス照準＆射撃 · Space ジャンプ · Shift+Tab オーバーレイ'
      : seed.category === 'Racing'
        ? 'WASD / 矢印キー 運転＆ドリフト · Space ブレーキ/ブースト'
        : seed.category === 'Puzzle'
          ? 'マウス操作 または 矢印キー · R リスタート'
          : seed.category === 'Rhythm'
            ? '矢印キー / WASD / Space でリズム入力'
            : 'WASD / 矢印キー 移動 · マウス / Space アクション';

  return {
    id: `3kh0-${seed.slug.toLowerCase()}`,
    title: seed.title,
    titleJa: seed.titleJa || seed.title,
    shortDescription: seed.desc,
    shortDescriptionJa: seed.descJa,
    fullDescription: `${seed.desc} Hosted via verified 3kh0-Assets multi-mirror CDN with automatic GlassiumOS proxy failover.`,
    fullDescriptionJa: `${seed.descJa} 複数の検証済み 3kh0-Assets ミラーCDNおよび GlassiumOS 自動プロキシフォールバックに対応しています。`,
    controls: seed.controls || defaultControls,
    controlsJa: seed.controlsJa || defaultControlsJa,
    coverImage: cover,
    screenshots: [cover, shot2],
    icon: seed.icon || theme.icon,
    category: seed.category,
    engineType: seed.engine || 'HTML5',
    source: '3kh0',
    url: mirrors[0],
    mirrorUrls: mirrors,
    isRecommended: Boolean(seed.recommended),
    tags: Array.from(new Set(['3kh0', seed.category, seed.engine || 'HTML5', ...(seed.tags || [])])),
    accentHex: accent,
  };
}

interface FancadeSeed {
  id: string;
  fancadeHash: string;
  title: string;
  titleJa: string;
  category: GameCategory;
  desc: string;
  descJa: string;
  controls: string;
  controlsJa: string;
  accent: string;
  icon: string;
  recommended?: boolean;
  tags?: string[];
  extraMirrors?: string[];
}

function createFancadeGame(seed: FancadeSeed): GameHubItem {
  const directUrl = `https://play.fancade.com/${seed.fancadeHash}`;
  const mirrors = [directUrl, ...(seed.extraMirrors || [])];
  const cover = makeSvgArtwork(
    seed.title,
    `Fancade Official Web · ${seed.category}`,
    '#0d152b',
    '#1b234a',
    seed.accent,
    'blocks',
    'FANCADE'
  );
  const shot2 = makeSvgArtwork(
    `${seed.title.toUpperCase()} · VOXEL`,
    'Play directly on play.fancade.com',
    '#141c38',
    '#0b1024',
    seed.accent,
    'grid',
    'FANCADE WEB'
  );

  return {
    id: `fancade-${seed.id}`,
    title: seed.title,
    titleJa: seed.titleJa,
    shortDescription: seed.desc,
    shortDescriptionJa: seed.descJa,
    fullDescription: `${seed.desc} Runs directly from Fancade's official HTML5/WebGL runtime with GlassiumOS proxy failover support.`,
    fullDescriptionJa: `${seed.descJa} Fancade 公式 Web ランタイム（play.fancade.com）で直接プレイでき、環境に応じてミラー・プロキシ自動切替にも対応します。`,
    controls: seed.controls,
    controlsJa: seed.controlsJa,
    coverImage: cover,
    screenshots: [cover, shot2],
    icon: seed.icon,
    category: seed.category,
    engineType: 'HTML5',
    source: 'Fancade',
    url: mirrors[0],
    mirrorUrls: mirrors,
    isRecommended: Boolean(seed.recommended),
    tags: Array.from(new Set(['Fancade', 'Martin Magni', seed.category, ...(seed.tags || [])])),
    accentHex: seed.accent,
  };
}

// ============================================================================
// 1. ORIGINAL BUILT-IN GLASSIUMOS GAMES (ONLY ORIGINAL TITLES PRESERVED)
// ============================================================================
const ORIGINAL_GLASSIUM_GAMES: GameHubItem[] = [
  {
    id: 'slope-3d',
    title: 'Slope 3D',
    titleJa: 'Slope 3D（高速ダウンヒル）',
    shortDescription: 'Original Three.js downhill ball runner built natively for GlassiumOS with neon tracks and WASM-GC physics.',
    shortDescriptionJa: 'GlassiumOS 向けに最初から内蔵された Three.js 製・超高速ネオンダウンヒル 3D ボールラン。',
    fullDescription: 'Built natively inside GlassiumOS. Pilot a chrome orb down an infinitely generated glowing cyber slope, dodging red obstacles and chaining jumps at 300+ km/h with butter-smooth 60fps Three.js rendering.',
    fullDescriptionJa: 'GlassiumOS 標準搭載のオリジナル 3D ランナー。無限生成される発光サイバーコースを猛スピードで滑走し、障害物をかわしながらハイスコアを更新します。',
    controls: 'A / D or ← / → to steer · Touch/Drag left & right on screen · Shift+Tab for Overlay',
    controlsJa: 'A / D または ← / → キーで左右操作 · 画面ドラッグ操作対応 · Shift+Tab でオーバーレイ',
    coverImage: slopeCover,
    screenshots: [
      slopeCover,
      makeSvgArtwork('SLOPE 3D · TURBO', '320 km/h Downhill Grid Telemetry', '#041226', '#06263d', '#22d3ee', 'grid', 'ORIGINAL'),
    ],
    icon: 'speed',
    category: 'Racing',
    engineType: 'HTML5',
    source: 'Original',
    url: 'native://velocity',
    nativeMode: 'velocity',
    isRecommended: true,
    tags: ['Original', '3D', 'Native', 'Endless', 'Runner'],
    accentHex: '#38bdf8',
  },
  {
    id: 'glasia-dungeons',
    title: 'Glasia Dungeons',
    titleJa: 'Glasia Dungeons（50階層3Dローグライク）',
    shortDescription: 'Original 50-floor procedural 3D dungeon crawler featuring 120 elemental weapons, custom shaders, and boss arenas.',
    shortDescriptionJa: '全50階層・120種の属性武器・独自シェーダーを備えた GlassiumOS オリジナル 3D ローグライク RPG。',
    fullDescription: 'Explore 5 distinct elemental biomes across 50 procedurally generated 3D floors. Discover swords, spears, plasma guns, and axes from Common to OG rarity, survive wall traps and void darkness, and conquer LUNATIC.',
    fullDescriptionJa: '5つの属性エリアにまたがる全50階層の自動生成ダンジョンを踏破するオリジナル 3D ローグライク。120種の武器・スキル・ボスチェスト・図鑑を搭載しています。',
    controls: 'WASD Move · Mouse Look & Left-Click Attack · E Skill · Q/Tab Inventory · 1-4 Quick Slots',
    controlsJa: 'WASD 移動 · マウス視点＆左クリック攻撃 · E 属性スキル · 1〜4 装備切替 · Shift+Tab オーバーレイ',
    coverImage: glasiaCover,
    screenshots: [
      glasiaCover,
      makeSvgArtwork('GLASIA DUNGEONS · VOID', 'Floor 30F+ Torch & Portal Biome', '#110a24', '#1e1142', '#a855f7', 'rings', 'ORIGINAL'),
    ],
    icon: 'explore',
    category: 'RPG',
    engineType: 'HTML5',
    source: 'Original',
    url: 'native://maze',
    nativeMode: 'maze',
    isRecommended: true,
    tags: ['Original', 'RPG', 'Roguelike', '3D', 'Native'],
    accentHex: '#f59e0b',
  },
  {
    id: 'glassium-2048',
    title: '2048 Glass Edition',
    titleJa: '2048 Glass Edition（数字パズル）',
    shortDescription: 'Original built-in 2048 tile-merging logic puzzle styled with Liquid Glass tiles.',
    shortDescriptionJa: 'もともと内蔵されている Liquid Glass 仕様の定番 2048 ロジックパズル。',
    fullDescription: 'Slide numbered glass tiles across a 4x4 grid to merge matching powers of two and reach the 2048 monolith with cloud score sync.',
    fullDescriptionJa: '4×4 の盤面で同じ数字のガラスタイルを結合して 2048 を目指す内蔵ロジックパズル。',
    controls: 'Arrow Keys or WASD to Slide Tiles',
    controlsJa: '矢印キー または WASD でタイルをスライド',
    coverImage: makeSvgArtwork('2048 GLASS', 'Original Built-in Number Puzzle', '#0c1528', '#162544', '#38bdf8', 'blocks', 'ORIGINAL'),
    screenshots: [
      makeSvgArtwork('2048 GLASS', '4×4 Luminous Tile Grid', '#0c1528', '#162544', '#38bdf8', 'blocks', 'ORIGINAL'),
    ],
    icon: 'grid_view',
    category: 'Puzzle',
    engineType: 'HTML5',
    source: 'Original',
    url: 'native://2048',
    nativeMode: '2048',
    isRecommended: false,
    tags: ['Original', 'Puzzle', 'Logic', 'Native'],
    accentHex: '#38bdf8',
  },
  {
    id: 'glassium-puzzles',
    title: 'Glassium Puzzle Suite',
    titleJa: 'Glassium パズルコレクション',
    shortDescription: 'Original built-in suite of Minesweeper, Sudoku, Memory Match, Tic-Tac-Toe, and Speed Typing.',
    shortDescriptionJa: 'マインスイーパー・数独・神経衰弱・三目並べ・タイピングを収録した内蔵パズル集。',
    fullDescription: 'Switch seamlessly between five classic built-in logic and reflex puzzles tailored for quick breaks on GlassiumOS.',
    fullDescriptionJa: 'マインスイーパー、数独、メモリーマッチ、三目並べ、スピードタイピングの5種を遊べるオリジナル内蔵コレクション。',
    controls: 'Mouse Click & Keyboard Input per Puzzle',
    controlsJa: 'マウスクリック ＆ キーボード入力（各パズル対応）',
    coverImage: makeSvgArtwork('PUZZLE SUITE', 'Minesweeper · Sudoku · Memory · Typing', '#0e1326', '#1e1b4b', '#818cf8', 'hex', 'ORIGINAL'),
    screenshots: [
      makeSvgArtwork('PUZZLE SUITE', '5 Classic Mind Games Built In', '#0e1326', '#1e1b4b', '#818cf8', 'hex', 'ORIGINAL'),
    ],
    icon: 'extension',
    category: 'Puzzle',
    engineType: 'HTML5',
    source: 'Original',
    url: 'native://puzzles',
    nativeMode: 'puzzles',
    isRecommended: false,
    tags: ['Original', 'Puzzle', 'Sudoku', 'Minesweeper', 'Native'],
    accentHex: '#818cf8',
  },
];

// ============================================================================
// 2. VERIFIED FANCADE OFFICIAL WEB GAMES (play.fancade.com + 3kh0 mirrors)
// ============================================================================
const FANCADE_GAMES: GameHubItem[] = [
  createFancadeGame({
    id: 'drive-mad',
    fancadeHash: '5F084A0BCE06B710',
    title: 'Drive Mad',
    titleJa: 'Drive Mad（Fancade 物理ドライブ）',
    category: 'Racing',
    desc: 'Martin Magni’s hit voxel physics driving game—balance outrageous trucks across crumbling bridges and stunts.',
    descJa: 'Fancade の超人気物理ドライブゲーム。個性豊かなオフロード車で崩れる橋や難関ギミックを突破。',
    controls: 'W / D / ↑ / → Accelerate · S / A / ↓ / ← Reverse & Tilt · R Restart',
    controlsJa: 'W / D / ↑ / → アクセル · S / A / ↓ / ← バック・車体制御 · R リトライ',
    accent: '#fb923c',
    icon: 'local_shipping',
    recommended: true,
    tags: ['Physics', 'Stunt', 'Driving', '3kh0 Mirror'],
    extraMirrors: build3kh0Mirrors('drive-mad'),
  }),
  createFancadeGame({
    id: 'recoil',
    fancadeHash: '5E9F40DA7F9C9FA8',
    title: 'Recoil',
    titleJa: 'Recoil（Fancade 反動シューター）',
    category: 'Action',
    desc: 'Blast through virus enemies using pure weapon recoil physics—you cannot walk, only propel yourself by shooting!',
    descJa: '銃の反動（リコイル）だけで移動して敵を撃破する Fancade 名作アクションパズルシューター。',
    controls: 'Mouse Aim & Left Click to Shoot & Propel',
    controlsJa: 'マウス照準 ＆ 左クリックで射撃＆反動ジャンプ',
    accent: '#f43f5e',
    icon: 'gps_fixed',
    recommended: true,
    tags: ['Physics', 'Shooter', 'Arcade'],
  }),
  createFancadeGame({
    id: 'monster-tracks',
    fancadeHash: '60851784770864E1',
    title: 'Monster Tracks',
    titleJa: 'Monster Tracks（Fancade モンスタートラック）',
    category: 'Racing',
    desc: 'Conquer steep hills, spinning bridges, and narrow gaps in a physics-driven monster truck adventure.',
    descJa: '急勾配や回転ギミックをモンスタートラックの繊細なバランス制御で駆け抜ける Fancade ヒット作。',
    controls: 'W / D / ↑ / → Forward · S / A / ↓ / ← Brake & Balance',
    controlsJa: 'W / D / ↑ / → 前進 · S / A / ↓ / ← 後退＆姿勢制御',
    accent: '#f59e0b',
    icon: 'directions_car',
    recommended: true,
    tags: ['Truck', 'Physics', 'Stunt'],
  }),
  createFancadeGame({
    id: 'gobble',
    fancadeHash: '5F39593BFC59C233',
    title: 'Gobble',
    titleJa: 'Gobble（Fancade ホールパズル）',
    category: 'Puzzle',
    desc: 'Swallow everything on the map as a hungry mouth in the ground—just avoid eating the people!',
    descJa: '地面の穴を動かしてオブジェクトを次々飲み込む Fancade の爽快パズルアクション。',
    controls: 'WASD / Arrow Keys or Mouse Drag to Move Hole',
    controlsJa: 'WASD / 矢印キー または マウスドラッグで移動',
    accent: '#34d399',
    icon: 'extension',
    recommended: true,
    tags: ['Arcade', 'Hole', 'Physics'],
  }),
];

// ============================================================================
// 3. VERIFIED 3KH0-ASSETS REAL WEB GAMES (87 VERIFIED LIVE SLUGS)
// ============================================================================
const THREEKH0_SEEDS: External3kh0Seed[] = [
  // --- FPS / SHOOTER (14) ---
  {
    slug: '1v1lol',
    title: '1v1.LOL',
    titleJa: '1v1.LOL（建築バトルロイヤルFPS）',
    category: 'FPS',
    engine: 'Unity',
    desc: 'Fast-paced competitive 3D building & shooting battle royale arena with instant build duels.',
    descJa: '高速クラフト建築と銃撃戦を融合させた大人気 3D 対戦バトルロイヤル＆1v1シューター。',
    controls: 'WASD Move · Mouse Shoot · Z/X/C/V Build · 1-5 Weapons · Space Jump',
    controlsJa: 'WASD 移動 · マウス射撃 · Z/X/C/V 建築 · 1〜5 武器切替 · Space ジャンプ',
    recommended: true,
    tags: ['Battle Royale', 'Building', '3D', 'Multiplayer'],
  },
  {
    slug: 'superhot',
    title: 'SUPERHOT',
    titleJa: 'SUPERHOT（時間連動タクティカルFPS）',
    category: 'FPS',
    engine: 'Unity',
    desc: 'Iconic stylized FPS where time only moves when you move—dodge bullets in slow motion.',
    descJa: '「自分が動くときだけ時間が進む」革新的システムで弾丸をかわす名作スタイリッシュFPS。',
    controls: 'WASD Move · Mouse Aim/Shoot · Right Click Throw · Space Jump',
    controlsJa: 'WASD 移動 · マウス照準＆射撃 · 右クリック武器投げ · Space ジャンプ',
    recommended: true,
    tags: ['Time', 'Tactical', '3D', 'Classic'],
    accent: '#f43f5e',
  },
  {
    slug: 'krunker',
    title: 'Krunker.io',
    titleJa: 'Krunker.io（高速ボクセルFPS）',
    category: 'FPS',
    desc: 'Ultra-fast browser FPS featuring slide-hopping, sniper duels, and crisp low-poly arenas.',
    descJa: 'スライドホップによる超高速ムーブメントとスナイパー戦が熱い定番ブラウザFPS。',
    recommended: true,
    tags: ['Voxel', 'Arena', 'Shooter', 'IO'],
  },
  {
    slug: 'shellshockers',
    title: 'Shell Shockers',
    titleJa: 'Shell Shockers（エッグ対戦FPS）',
    category: 'FPS',
    desc: 'Egg-themed 3D multiplayer first-person shooter packed with comical weapons and arenas.',
    descJa: '武装したタマゴたちが戦うユニークで本格的な 3D マルチプレイFPS。',
    tags: ['3D', 'Arena', 'Egg', 'Shooter'],
    accent: '#fbbf24',
  },
  {
    slug: 'wolf3d',
    title: 'Wolfenstein 3D',
    titleJa: 'Wolfenstein 3D（元祖3D FPS）',
    category: 'FPS',
    desc: 'The legendary 1992 classic that pioneered first-person shooters, playable directly in HTML5.',
    descJa: 'FPSというジャンルを切り拓いた伝説的クラシック名作をブラウザ上で忠実再現。',
    controls: 'Arrow Keys / WASD Move · Ctrl/Space Fire · Shift Sprint · E Open Door',
    controlsJa: '矢印/WASD 移動 · Ctrl/Space 射撃 · Shift ダッシュ · E 扉開閉',
    tags: ['Retro', 'Classic', 'DOS', 'Shooter'],
  },
  {
    slug: 'station-141',
    title: 'Station 141',
    titleJa: 'Station 141（SFアリーナFPS）',
    category: 'FPS',
    engine: 'Unity',
    desc: 'High-speed sci-fi movement FPS set inside an orbital space station overrun by rogue drones.',
    descJa: '暴走ドローンに占拠された宇宙ステーションを駆け巡るハイスピードSFアリーナFPS。',
    recommended: true,
    tags: ['Sci-Fi', '3D', 'Unity'],
  },
  {
    slug: 'rooftop-snipers',
    title: 'Rooftop Snipers',
    titleJa: 'Rooftop Snipers（屋上物理スナイパー）',
    category: 'FPS',
    engine: 'Unity',
    desc: 'Chaotic two-button physics sniper duel on rooftops—knock your rival off the ledge!',
    descJa: 'ジャンプと射撃の2ボタンだけで屋上から相手を吹き飛ばす爆笑物理スナイパー対戦。',
    controls: 'P1: W Jump / E Shoot · P2: I Jump / O Shoot',
    controlsJa: '1P: W ジャンプ / E 射撃 · 2P: I ジャンプ / O 射撃',
    recommended: true,
    tags: ['2-Player', 'Physics', 'Party'],
  },
  {
    slug: 'getaway-shootout',
    title: 'Getaway Shootout',
    titleJa: 'Getaway Shootout（ドタバタ脱出ガンバトル）',
    category: 'FPS',
    engine: 'Unity',
    desc: 'Race three rivals to the getaway chopper using wacky tilt-jumping physics and wild weapons.',
    descJa: '傾きジャンプと多彩な武器でライバルを蹴落とし脱出ヘリを目指すカオス対戦アクション。',
    controls: 'W/E Tilt Jump · R Power-up / Shoot',
    controlsJa: 'W / E 左右ジャンプ · R 射撃＆アイテム使用',
    tags: ['2-Player', 'Physics', 'Chaos'],
  },
  {
    slug: 'pixel-gun-survival',
    title: 'Pixel Gun Survival',
    titleJa: 'Pixel Gun Survival（ボクセルゾンビFPS）',
    category: 'FPS',
    engine: 'Unity',
    desc: 'Survive endless waves of blocky undead using shotguns, rifles, and voxel maps.',
    descJa: '多彩な銃火器を駆使して押し寄せるボクセルゾンビの波を生き延びる 3D FPS。',
    tags: ['Zombies', 'Voxel', 'Survival'],
  },
  {
    slug: 'awesometanks2',
    title: 'Awesome Tanks 2',
    titleJa: 'Awesome Tanks 2（戦車バトルシューター）',
    category: 'FPS',
    desc: 'Top-down armored tank shooter with destructible arenas, boss tanks, and weapon upgrades.',
    descJa: '破壊可能な迷路ステージで敵戦車を撃破し、稼いだ資金で装甲と火力を強化する名作戦車シューター。',
    tags: ['Tanks', 'Top-Down', 'Upgrades'],
    accent: '#34d399',
  },
  {
    slug: 'tacticalassasin2',
    title: 'Tactical Assassin 2',
    titleJa: 'Tactical Assassin 2（狙撃ミッション）',
    category: 'FPS',
    desc: 'Precision stickman sniper campaign with briefings, windage, and stealth eliminations.',
    descJa: 'ブリーフィングの指示通りに標的だけを正確に仕留めるステルス狙撃ミッションゲーム。',
    controls: 'Mouse Aim · Left Click Shoot · R Reload',
    controlsJa: 'マウス照準 · 左クリック狙撃 · R リロード',
    tags: ['Sniper', 'Stealth', 'Stickman'],
  },
  {
    slug: 'n-gon',
    title: 'n-gon',
    titleJa: 'n-gon（物理ローグライトシューター）',
    category: 'FPS',
    desc: 'Brilliant 2D physics roguelite shooter with hundreds of wild tech synergies and Matter.js combat.',
    descJa: 'Matter.js 物理演算と数百種のテクノロジー強化シナジーが中毒性抜群の 2D ローグライトシューター。',
    recommended: true,
    tags: ['Roguelite', 'Physics', 'Indie'],
    accent: '#22d3ee',
  },
  {
    slug: '1v1space',
    title: '1v1.Space',
    titleJa: '1v1.Space（宇宙空間シューター）',
    category: 'FPS',
    desc: 'Zero-gravity space dogfight and arena shooter built for crisp twitch reflexes.',
    descJa: '無重力スペース空間で瞬発力を競うハイスピード・スペースシューター。',
    tags: ['Space', 'Arena', 'Shooter'],
  },
  {
    slug: '10-minutes-till-dawn',
    title: '10 Minutes Till Dawn',
    titleJa: '10 Minutes Till Dawn（弾幕サバイバル）',
    category: 'FPS',
    engine: 'Unity',
    desc: 'Survive relentless Lovecraftian monster hordes for 10 intense minutes by stacking crazy gun upgrades.',
    descJa: '夜明けまでの10分間、迫り来る怪物大群をビルド強化と弾幕で殲滅する名作サバイバルシューター。',
    recommended: true,
    tags: ['Roguelite', 'Horde', 'Survival'],
    accent: '#f43f5e',
  },

  // --- ACTION / PLATFORMER (27) ---
  {
    slug: 'subway-surfers',
    title: 'Subway Surfers',
    titleJa: 'Subway Surfers（無限ランナー）',
    category: 'Action',
    engine: 'Unity',
    desc: 'Dash through railway tracks, leap over speeding trains, and hoverboard across vibrant city streets.',
    descJa: '列車の間を縫うように疾走し、ホバーボードやジェットパックで駆け抜ける世界的人気ランナー。',
    controls: '← / → Switch Lanes · ↑ Jump · ↓ Roll · Space Hoverboard',
    controlsJa: '← / → レーン移動 · ↑ ジャンプ · ↓ ローリング · Space ホバーボード',
    recommended: true,
    tags: ['Endless Runner', '3D', 'Classic'],
    accent: '#38bdf8',
  },
  {
    slug: 'temple-run-2',
    title: 'Temple Run 2',
    titleJa: 'Temple Run 2（古代遺跡ラン）',
    category: 'Action',
    desc: 'Escape the cursed temple along perilous cliffs, zip lines, mines, and lush forests.',
    descJa: '断崖絶壁やジップライン、トロッコを駆け抜けながら呪われた神殿から脱出する 3D ランアクション。',
    recommended: true,
    tags: ['Endless Runner', '3D', 'Adventure'],
    accent: '#f59e0b',
  },
  {
    slug: 'tunnel-rush',
    title: 'Tunnel Rush',
    titleJa: 'Tunnel Rush（超高速3Dトンネル回避）',
    category: 'Action',
    engine: 'Unity',
    desc: 'Blazing-fast neon kaleidoscope tunnel dodger that tests razor-sharp reflexes.',
    descJa: '極彩色のネオントンネル内を超高速で回転回避する究極のリフレックスアクション。',
    controls: '← / → or A / D Rotate Tunnel',
    controlsJa: '← / → または A / D で回転回避',
    recommended: true,
    tags: ['Neon', 'Speed', '3D', 'Reflex'],
    accent: '#e879f9',
  },
  {
    slug: 'cluster-rush',
    title: 'Cluster Rush',
    titleJa: 'Cluster Rush（トラック飛び移りパルクール）',
    category: 'Action',
    engine: 'Unity',
    desc: 'First-person parkour madness—leap across speeding convoy trucks without ever touching the floor!',
    descJa: '猛スピードで疾走するトラックの荷台から荷台へ飛び移り続ける一人称 3D パルクール。',
    recommended: true,
    tags: ['Parkour', '3D', 'First-Person'],
    accent: '#fb923c',
  },
  {
    slug: 'stickman-hook',
    title: 'Stickman Hook',
    titleJa: 'Stickman Hook（ワイヤーアクション）',
    category: 'Action',
    desc: 'Swing like an acrobat across hundreds of physics levels using momentum and grappling hooks.',
    descJa: 'グラップリングフックと振り子の勢いを操り、軽快にゴールへ飛び込む爽快ワイヤーアクション。',
    controls: 'Hold Mouse / Space to Grapple · Release to Fly',
    controlsJa: 'マウス長押し / Space でフック接続 · 離してジャンプ',
    recommended: true,
    tags: ['Physics', 'Grapple', 'Stickman'],
    accent: '#34d399',
  },
  {
    slug: 'ovo',
    title: 'OvO',
    titleJa: 'OvO（スピードラン・パルクール）',
    category: 'Action',
    desc: 'Crisp precision platformer engineered for speedrunners with wall-jumps, dives, and ground pounds.',
    descJa: '壁キック・スライディング・ダイブを繋いで最速クリアを目指す本格スピードランアクション。',
    controls: 'Arrow Keys Move · ↑ Jump · ↓ Slide / Smash',
    controlsJa: '矢印キー 移動 · ↑ ジャンプ · ↓ スライド / ヒップドロップ',
    recommended: true,
    tags: ['Platformer', 'Speedrun', 'Parkour'],
  },
  {
    slug: 'vex6',
    title: 'Vex 6',
    titleJa: 'Vex 6（高難度トラップアクション）',
    category: 'Action',
    desc: 'Navigate deadly spikes, buzzsaws, and moving platforms in the acclaimed stickman platformer series.',
    descJa: '回転ノコギリや無数のトラップを華麗なパルクールで突破する人気棒人間アクション第6弾。',
    tags: ['Platformer', 'Stickman', 'Hardcore'],
  },
  {
    slug: 'vex7',
    title: 'Vex 7',
    titleJa: 'Vex 7（最新パルクール＆コンバット）',
    category: 'Action',
    desc: 'Enhanced Vex action featuring grappling hooks, gliders, security bots, and Tower of Terror mode.',
    descJa: 'グライダーやフック、タワーモードを追加しさらに進化した棒人間アクション第7弾。',
    recommended: true,
    tags: ['Platformer', 'Stickman', 'Parkour'],
  },
  {
    slug: 'sm64',
    title: 'Super Mario 64',
    titleJa: 'Super Mario 64（WebGL 3Dアクション）',
    category: 'Action',
    desc: 'The iconic 3D sandbox platformer running natively at full speed in WebAssembly / WebGL.',
    descJa: '3D 箱庭アクションの金字塔を WebAssembly / WebGL でブラウザ直接動作。',
    controls: 'Arrow Keys Move · X Jump · C Attack · Space Crouch · Enter Start',
    controlsJa: '矢印キー 移動 · X ジャンプ · C 攻撃 · Space しゃがみ · Enter スタート',
    recommended: true,
    tags: ['3D', 'Platformer', 'Classic', 'WASM'],
    accent: '#ef4444',
  },
  {
    slug: 'jetpack-joyride',
    title: 'Jetpack Joyride',
    titleJa: 'Jetpack Joyride（ジェットパック疾走）',
    category: 'Action',
    desc: 'Strap on a bullet-powered jetpack, hijack crazy vehicles, and dodge lasers across the secret lab.',
    descJa: 'マシンガン・ジェットパックで秘密研究所を駆け抜け、レーザーやミサイルをかわす大ヒット作。',
    controls: 'Hold Space or Left Click to Fly',
    controlsJa: 'Space または 左クリック長押しで上昇',
    recommended: true,
    tags: ['Arcade', 'Endless', 'Classic'],
  },
  {
    slug: 'slope',
    title: 'Slope (3kh0 Classic)',
    titleJa: 'Slope（オリジナル WebGL 版）',
    category: 'Action',
    engine: 'Unity',
    desc: 'The viral Unity WebGL green neon downhill ball runner from 3kh0-Assets.',
    descJa: '世界中で大流行した緑ネオンコースを高速転がり落ちる本家 Unity WebGL 版 Slope。',
    controls: 'A / D or ← / → to Steer',
    controlsJa: 'A / D または ← / → で左右操作',
    tags: ['Unity', '3D', 'Runner', 'Neon'],
    accent: '#22c55e',
  },
  {
    slug: 'death-run-3d',
    title: 'Death Run 3D',
    titleJa: 'Death Run 3D（超高速3D障害物回避）',
    category: 'Action',
    engine: 'Unity',
    desc: 'Extreme first-person neon tube obstacle course designed exclusively for elite reflexes.',
    descJa: '次々迫る立体ブロックをコンマ数秒で見極め回避する超高速一人称アクション。',
    tags: ['Speed', '3D', 'Hardcore'],
  },
  {
    slug: 'doodle-jump',
    title: 'Doodle Jump',
    titleJa: 'Doodle Jump（無限ジャンプ）',
    category: 'Action',
    desc: 'Bounce endlessly up graph-paper skies using springs, jetpacks, and trampolines.',
    descJa: 'スプリングやジェットパックで空高く跳び続ける不朽のカジュアルアクション名作。',
    tags: ['Arcade', 'Casual', 'Classic'],
    accent: '#84cc16',
  },
  {
    slug: 'crossyroad',
    title: 'Crossy Road',
    titleJa: 'Crossy Road（無限横断アクション）',
    category: 'Action',
    desc: 'Hop across busy highways, speeding trains, and rushing rivers in charming voxel style.',
    descJa: '車道・線路・川をテンポよく飛び越えてハイスコアを狙うボクセル横断アクション。',
    recommended: true,
    tags: ['Voxel', 'Arcade', 'Endless'],
  },
  {
    slug: 'just-fall',
    title: 'JustFall.LOL',
    titleJa: 'JustFall.LOL（ペンギン落下サバイバル）',
    category: 'Action',
    engine: 'Unity',
    desc: 'Hexagon survival party knockout—stay on crumbling tiles longer than every other penguin!',
    descJa: '崩れ落ちる六角形パネルの上を飛び回り、最後まで生き残るペンギン・バトルロイヤル。',
    tags: ['Party', 'Battle Royale', '3D'],
  },
  {
    slug: 'paperio2',
    title: 'Paper.io 2',
    titleJa: 'Paper.io 2（陣取りサバイバル）',
    category: 'Action',
    desc: 'Draw smooth loops to claim territory while cutting off rival trails before they sever yours.',
    descJa: '滑らかな軌跡で領土を拡大し、ライバルのラインを断ち切る中毒性抜群の陣取りIOゲーム。',
    recommended: true,
    tags: ['IO', 'Territory', 'Arcade'],
  },
  {
    slug: 'fruitninja',
    title: 'Fruit Ninja',
    titleJa: 'Fruit Ninja（フルーツ斬りアクション）',
    category: 'Action',
    desc: 'Swipe to slice flying fruit into juicy combos while avoiding explosive bombs.',
    descJa: '飛び交うフルーツを華麗に斬り裂きコンボを繋ぐ爽快スライスアクション。',
    controls: 'Click & Drag Mouse to Slice',
    controlsJa: 'マウスドラッグでフルーツを斬る',
    tags: ['Arcade', 'Classic', 'Mouse'],
  },
  {
    slug: 'tanuki-sunset',
    title: 'Tanuki Sunset',
    titleJa: 'Tanuki Sunset（タヌキ・ロングボード）',
    category: 'Action',
    engine: 'Unity',
    desc: 'Synthwave downhill longboarding as a cool raccoon drifting around sunset mountain hairpins.',
    descJa: '夕焼けの峠道をロングボードで華麗にドリフト滑走するシンセウェーブ3Dアクション。',
    recommended: true,
    tags: ['Synthwave', 'Skate', '3D'],
    accent: '#f472b6',
  },
  {
    slug: 'fireboywatergirlforesttemple',
    title: 'Fireboy & Watergirl',
    titleJa: 'Fireboy & Watergirl（森の神殿協力）',
    category: 'Action',
    desc: 'Beloved cooperative puzzle-platformer guiding Fireboy and Watergirl through the Forest Temple.',
    descJa: '炎と水の2キャラクターを操りスイッチと仕掛けを解く伝説の協力パズルアクション。',
    controls: 'Arrows (Fireboy) · WASD (Watergirl)',
    controlsJa: '矢印キー（ファイアボーイ）· WASD（ウォーターガール）',
    tags: ['Co-op', '2-Player', 'Platformer'],
  },
  {
    slug: 'fancypantsadventures',
    title: 'Fancy Pants Adventures',
    titleJa: 'Fancy Pants Adventures（手描きパルクール）',
    category: 'Action',
    desc: 'Silky-smooth hand-drawn momentum platforming with iconic orange pants and fluid animations.',
    descJa: '滑らかな手描きアニメーションとスピード感あふれる動きで愛される名作横スクロールアクション。',
    tags: ['Platformer', 'Classic', 'Flash'],
    accent: '#fb923c',
  },
  {
    slug: 'retro-bowl',
    title: 'Retro Bowl',
    titleJa: 'Retro Bowl（レトロアメフト）',
    category: 'Action',
    desc: 'Critically acclaimed retro pixel American football management & quarterback action.',
    descJa: 'クォーターバックのパス操作とチーム経営が驚くほど奥深い人気レトロスポーツ名作。',
    recommended: true,
    tags: ['Sports', 'Pixel', 'Strategy'],
  },
  {
    slug: 'smashkarts',
    title: 'Smash Karts',
    titleJa: 'Smash Karts（3Dカートバトル）',
    category: 'Action',
    engine: 'Unity',
    desc: 'Explosive 3D kart combat arena loaded with rockets, mines, machine guns, and power-ups.',
    descJa: 'ロケットや地雷を撃ち合いながらアリーナを爆走する 3D カート対戦バトルアクション。',
    recommended: true,
    tags: ['Kart', 'Arena', '3D', 'Combat'],
  },
  {
    slug: 'basket-random',
    title: 'Basket Random',
    titleJa: 'Basket Random（ランダム物理バスケ）',
    category: 'Action',
    desc: 'Hilarious one-button physics basketball where courts, balls, and physics change every round!',
    descJa: '1ボタン操作で毎回コートや重力・選手が変化する爆笑物理バスケットボール対戦。',
    tags: ['Sports', '2-Player', 'Physics'],
  },
  {
    slug: 'basketball-stars',
    title: 'Basketball Stars',
    titleJa: 'Basketball Stars（ストリートバスケ対戦）',
    category: 'Action',
    desc: 'Fast 1v1 and 2v2 arcade basketball featuring mega dunks, steals, and special moves.',
    descJa: 'スーパーダンクやブロックが爽快な 1v1 / 2v2 アーケードバスケットボール。',
    tags: ['Sports', '2-Player', 'Arcade'],
  },
  {
    slug: 'flappy-bird',
    title: 'Flappy Bird',
    titleJa: 'Flappy Bird（定番ワンタップ）',
    category: 'Action',
    desc: 'Tap through narrow green pipes in the legendary hyper-addictive arcade challenge.',
    descJa: '絶妙なタップ操作で土管の隙間をくぐり抜け続ける伝説的アーケードチャレンジ。',
    controls: 'Space / Click to Flap',
    controlsJa: 'Space または クリックで羽ばたく',
    tags: ['Arcade', 'Retro', 'One-Button'],
  },
  {
    slug: 'chrome-dino',
    title: 'Chrome Dino',
    titleJa: 'Chrome Dino（恐竜ランナー）',
    category: 'Action',
    desc: 'Classic endless desert T-Rex runner jumping cacti and ducking pterodactyls.',
    descJa: 'サボテンとプテラノドンをかわして走り続けるおなじみの恐竜エンドレスランナー。',
    controls: 'Space / ↑ Jump · ↓ Duck',
    controlsJa: 'Space / ↑ ジャンプ · ↓ しゃがむ',
    tags: ['Endless', 'Retro', 'Classic'],
  },
  {
    slug: 'edge-surf',
    title: 'Edge Surf',
    titleJa: 'Edge Surf（波乗りアクション）',
    category: 'Action',
    desc: 'Carve waves, dodge islands and krakens, and chain boost rings in this crisp top-down surfer.',
    descJa: 'クラーケンや障害物をかわしながら波間を滑走する爽快サーフィンアクション。',
    tags: ['Arcade', 'Surf', 'Endless'],
  },

  // --- RACING (11) ---
  {
    slug: 'drift-hunters',
    title: 'Drift Hunters',
    titleJa: 'Drift Hunters（本格3Dドリフト）',
    category: 'Racing',
    engine: 'Unity',
    desc: 'Full 3D WebGL drift simulator with tunable JDM cars, turbo upgrades, and mountain circuits.',
    descJa: 'JDM名車のセッティング・チューニングから本格ドリフト走行まで楽しめる 3D レーシング。',
    controls: 'WASD / Arrows Drive · Space Handbrake · C Camera · Left Shift/Ctrl Gear',
    controlsJa: 'WASD / 矢印 運転 · Space サイドブレーキ · C 視点切替',
    recommended: true,
    tags: ['Drift', '3D', 'Tuning', 'Unity'],
    accent: '#fb923c',
  },
  {
    slug: 'drift-boss',
    title: 'Drift Boss',
    titleJa: 'Drift Boss（ワンボタンドリフト）',
    category: 'Racing',
    desc: 'Deceptively tricky one-button isometric drifter—time every corner perfectly to stay on the sky track.',
    descJa: 'クリック長押しだけで宙に浮く直角コーナーを次々ドリフトする中毒系ドライビング。',
    controls: 'Hold Mouse / Space to Drift Right · Release for Left',
    controlsJa: 'マウス / Space 長押しで右ドリフト · 離して左直進',
    recommended: true,
    tags: ['Drift', 'One-Button', 'Arcade'],
  },
  {
    slug: 'motox3m',
    title: 'Moto X3M',
    titleJa: 'Moto X3M（バイクスタント）',
    category: 'Racing',
    desc: 'Explosive dirt-bike obstacle course packed with loops, flips, and razor-tight time trials.',
    descJa: '大回転ループや爆破トラップをバックフリップで駆け抜ける超定番バイクスタントゲーム。',
    controls: '↑ Accelerate · ↓ Brake · ← / → Lean & Flip',
    controlsJa: '↑ アクセル · ↓ ブレーキ · ← / → 車体傾き・宙返り',
    recommended: true,
    tags: ['Bike', 'Stunt', 'Time Trial'],
  },
  {
    slug: 'motox3m-winter',
    title: 'Moto X3M Winter',
    titleJa: 'Moto X3M Winter（雪山バイクスタント）',
    category: 'Racing',
    desc: 'Icy slopes, candy-cane ramps, and festive explosive tracks in the winter edition of Moto X3M.',
    descJa: '氷雪ゲレンデと巨大ジャンプ台を駆け抜ける Moto X3M ウィンタースペシャル。',
    tags: ['Bike', 'Winter', 'Stunt'],
    accent: '#38bdf8',
  },
  {
    slug: 'motox3m-pool',
    title: 'Moto X3M Pool Party',
    titleJa: 'Moto X3M Pool Party（プールパーティ編）',
    category: 'Racing',
    desc: 'Waterslides, floating tubes, and tropical stunts in the sun-soaked summer Moto X3M expansion.',
    descJa: 'ウォータースライダーや海上コースを爆走する夏仕様の Moto X3M プールパーティ編。',
    tags: ['Bike', 'Summer', 'Stunt'],
    accent: '#22d3ee',
  },
  {
    slug: 'madalin-stunt-cars-2',
    title: 'Madalin Stunt Cars 2',
    titleJa: 'Madalin Stunt Cars 2（スーパーカー3D）',
    category: 'Racing',
    engine: 'Unity',
    desc: 'Drive supercars across giant open stunt parks filled with mega loops, ramps, and nitro boosts.',
    descJa: '多数のスーパーカーで巨大ループやジャンプ台を自由に爆走できる 3D スタントドライブ。',
    controls: 'WASD / Arrows Drive · Shift Nitro · Space Handbrake · C Camera · R Reset',
    controlsJa: 'WASD / 矢印 運転 · Shift ニトロ · Space サイドブレーキ · C 視点',
    recommended: true,
    tags: ['Supercars', 'Open World', '3D', 'Unity'],
  },
  {
    slug: 'HexGL',
    title: 'HexGL',
    titleJa: 'HexGL（未来型反重力レース）',
    category: 'Racing',
    desc: 'Sleek futuristic anti-gravity WebGL racer inspired by Wipeout and F-Zero.',
    descJa: 'Wipeout や F-Zero に着想を得た超音速フューチャリスティック反重力 WebGL レース。',
    recommended: true,
    tags: ['Sci-Fi', 'WebGL', 'Anti-Gravity'],
    accent: '#38bdf8',
  },
  {
    slug: 'scrapmetal',
    title: 'Scrap Metal',
    titleJa: 'Scrap Metal（3Dクラッシュシミュレーター）',
    category: 'Racing',
    engine: 'Unity',
    desc: 'Sandbox 3D car driving and real-time metal deformation crash playground.',
    descJa: 'リアルタイム車体破壊物理で思い切りクラッシュ＆スタントを楽しめる 3D サンドボックスドライブ。',
    tags: ['Sandbox', 'Physics', '3D'],
  },
  {
    slug: 'x-trial-racing',
    title: 'X-Trial Racing',
    titleJa: 'X-Trial Racing（トライアルバイク）',
    category: 'Racing',
    desc: 'Technical off-road trial bike stages demanding crisp throttle and suspension control.',
    descJa: '険しい岩場や段差を繊細なアクセルワークで攻略するオフロード・トライアルレース。',
    tags: ['Bike', 'Trial', 'Physics'],
  },
  {
    slug: 'cars-simulator',
    title: 'Cars Simulator',
    titleJa: 'Cars Simulator（3Dドライビングシム）',
    category: 'Racing',
    engine: 'Unity',
    desc: 'Free-roam 3D vehicle sandbox featuring rally cars, police cruisers, and drift tracks.',
    descJa: 'ラリーカーやパトカーを切り替えながら広大なテストコースを駆け回る 3D ドライブシム。',
    tags: ['Simulator', '3D', 'Sandbox'],
  },
  {
    slug: 'adventure-drivers',
    title: 'Adventure Drivers',
    titleJa: 'Adventure Drivers（秘境レースバトル）',
    category: 'Racing',
    desc: 'Colorful side-scrolling stunt racing across tropical islands with upgrades and treasure chests.',
    descJa: '南国アイランドを宙返り＆ニトロで駆け抜け、パーツ強化と宝箱回収を楽しむ横スクロールレース。',
    tags: ['Stunt', 'Arcade', 'Upgrades'],
  },

  // --- PUZZLE / STRATEGY (16) ---
  {
    slug: 'worlds-hardest-game',
    title: "World's Hardest Game",
    titleJa: '世界一難しいゲーム（World’s Hardest Game）',
    category: 'Puzzle',
    desc: 'The infamous razor-precision arcade puzzle demanding pixel-perfect dodging through blue orbs.',
    descJa: 'ミリ単位の操作精度で青い玉をすり抜けコインを集める伝説の超高難度アクションパズル。',
    recommended: true,
    tags: ['Hardcore', 'Classic', 'Precision'],
    accent: '#ef4444',
  },
  {
    slug: 'bloxors',
    title: 'Bloxorz',
    titleJa: 'Bloxorz（立体ブロック転がしパズル）',
    category: 'Puzzle',
    desc: 'Roll a rectangular block across floating tiles and drop it cleanly into the square hole.',
    descJa: '直方体ブロックを転がし、スイッチを切り替えながら穴へ垂直に落とす名作空間パズル。',
    recommended: true,
    tags: ['Logic', 'Isometric', 'Classic'],
  },
  {
    slug: 'hextris',
    title: 'Hextris',
    titleJa: 'Hextris（六角形落ち物パズル）',
    category: 'Puzzle',
    desc: 'Fast-paced hexagonal rotation puzzle inspired by Tetris—match 3+ colors before blocks overflow.',
    descJa: '中央の六角形を回転させて周囲から迫るカラーブロックを3つ以上揃えて消す高速パズル。',
    controls: '← / → Rotate Hexagon · ↓ Speed Up',
    controlsJa: '← / → 六角形を回転 · ↓ 落下加速',
    recommended: true,
    tags: ['Arcade', 'Tetris-like', 'Fast'],
  },
  {
    slug: 'ctr',
    title: 'Cut the Rope',
    titleJa: 'Cut the Rope（ロープ切断物理パズル）',
    category: 'Puzzle',
    desc: 'Slice ropes, pop bubbles, and feed candy to Om Nom across charming physics puzzle stages.',
    descJa: 'ロープをタイミングよく切り、星を集めながらオムノムにキャンディを届ける世界的大ヒット物理パズル。',
    controls: 'Click & Drag Mouse to Cut Ropes',
    controlsJa: 'マウスドラッグでロープを切断',
    recommended: true,
    tags: ['Physics', 'Classic', 'Casual'],
    accent: '#4ade80',
  },
  {
    slug: 'cell-machine',
    title: 'Cell Machine',
    titleJa: 'Cell Machine（自律セル機械パズル）',
    category: 'Puzzle',
    engine: 'Unity',
    desc: 'Arrange pushers, rotators, and generators to build self-running contraptions that destroy enemies.',
    descJa: '押す・回転・複製セルを組み合わせて自動機械を作り敵を撃破する傑作ロジックパズル。',
    recommended: true,
    tags: ['Logic', 'Automation', 'Indie'],
  },
  {
    slug: 'core-ball',
    title: 'Core Ball',
    titleJa: 'Core Ball（回転コア針刺しパズル）',
    category: 'Puzzle',
    desc: 'Launch pins cleanly into a spinning core without colliding with existing pins across 60+ levels.',
    descJa: '回転する中央コアの隙間にボールをタイミングよく打ち込み続けるシンプル＆激ムズ定番作。',
    controls: 'Space or Left Click to Launch Pin',
    controlsJa: 'Space または クリックで発射',
    tags: ['Timing', 'Minimalist', 'Arcade'],
  },
  {
    slug: 'idle-breakout',
    title: 'Idle Breakout',
    titleJa: 'Idle Breakout（放置系ブロック崩し）',
    category: 'Puzzle',
    desc: 'Build an unstoppable swarm of plasma, sniper, and scatter balls to demolish millions of bricks.',
    descJa: 'プラズマ球やスナイパー球を大量購入＆アップグレードして無数のブロックを粉砕する放置系名作。',
    recommended: true,
    tags: ['Idle', 'Breakout', 'Upgrades'],
  },
  {
    slug: 'cookie-clicker',
    title: 'Cookie Clicker',
    titleJa: 'Cookie Clicker（元祖クリッカー）',
    category: 'Puzzle',
    desc: 'Bake astronomical quantities of cookies with grandmas, factories, antimatter condensers, and portals.',
    descJa: 'グランマから反物質炉まで駆使して天文学的なクッキーを焼き続ける元祖クリッカーゲーム。',
    recommended: true,
    tags: ['Idle', 'Clicker', 'Classic'],
    accent: '#fbbf24',
  },
  {
    slug: 'bloonstd',
    title: 'Bloons TD',
    titleJa: 'Bloons TD（初代タワーディフェンス）',
    category: 'Puzzle',
    desc: 'Place dart monkeys, tack shooters, and cannons to pop waves of incoming bloons.',
    descJa: 'ダーツモンキーや大砲を配置して押し寄せる風船の波を迎撃する元祖タワーディフェンス。',
    tags: ['Tower Defense', 'Strategy', 'Classic'],
  },
  {
    slug: 'bloonstd2',
    title: 'Bloons TD 2',
    titleJa: 'Bloons TD 2（戦略タワーディフェンス）',
    category: 'Puzzle',
    desc: 'Expanded maps, boomerang throwers, road spikes, and tougher bloon waves.',
    descJa: '新マップ・ブーメラン・スパイクを追加し戦略性を高めた人気タワーディフェンス第2弾。',
    tags: ['Tower Defense', 'Strategy'],
  },
  {
    slug: 'portalflash',
    title: 'Portal: The Flash Version',
    titleJa: 'Portal Flash（2Dポータルパズル）',
    category: 'Puzzle',
    desc: 'Think with portals in 2D! Fire linked blue & orange portals to solve Aperture test chambers.',
    descJa: '青とオレンジのポータル銃で空間と運動量を繋ぎテストチェンバーを攻略する名作2Dポータル。',
    controls: 'WASD Move · Mouse Aim · Left Click Portal · Q/E Blue/Orange · F Pick Up',
    controlsJa: 'WASD 移動 · 左クリック ポータル · Q/E 青/橙切替 · F 物体把持',
    recommended: true,
    tags: ['Physics', 'Portal', 'Classic'],
    accent: '#38bdf8',
  },
  {
    slug: 'there-is-no-game',
    title: 'There Is No Game',
    titleJa: 'There Is No Game（メタ発想パズル）',
    category: 'Puzzle',
    desc: 'Award-winning fourth-wall-breaking comedy puzzle where the narrator insists there is no game.',
    descJa: '「ゲームなんて存在しない」と言い張るナレーターと掛け合いながら仕掛けを暴く傑作メタパズル。',
    tags: ['Comedy', 'Point & Click', 'Award'],
  },
  {
    slug: 'wordle',
    title: 'Wordle Unlimited',
    titleJa: 'Wordle（英単語推理パズル）',
    category: 'Puzzle',
    desc: 'Crack hidden 5-letter English words in six tries with instant color-coded letter clues.',
    descJa: '6回以内の入力で5文字の英単語を色のヒントから推理する世界的ワードパズル。',
    tags: ['Word', 'Daily', 'Brain'],
  },
  {
    slug: 'sandboxels',
    title: 'Sandboxels',
    titleJa: 'Sandboxels（落下砂＆化学反応サンドボックス）',
    category: 'Puzzle',
    desc: 'Massive falling-sand physics & chemistry simulator with 500+ interactive elements, fire, circuits, and life.',
    descJa: '500種以上の元素・化学反応・電気回路・生態系を自由に実験できる究極のドット物理サンドボックス。',
    recommended: true,
    tags: ['Sandbox', 'Physics', 'Simulation'],
    accent: '#f59e0b',
  },
  {
    slug: 'factoryballs',
    title: 'Factory Balls Forever',
    titleJa: 'Factory Balls（塗装順序ロジック）',
    category: 'Puzzle',
    desc: 'Use paint buckets, masks, and tools in the exact right order to craft the target patterned ball.',
    descJa: '塗料・マスク・工具を使う順番を論理的に組み立てて見本通りのボールを作る良質パズル。',
    tags: ['Logic', 'Casual', 'Design'],
  },
  {
    slug: 'circlo',
    title: 'circlO',
    titleJa: 'circlO（成長する円形物理パズル）',
    category: 'Puzzle',
    desc: 'Minimalist momentum physics puzzle where every collected ring expands the circular world.',
    descJa: 'リングを集めるたびに円形ステージが拡張し新たな物理ギミックが現れる洗練されたパズルアクション。',
    tags: ['Physics', 'Minimalist', 'Momentum'],
  },

  // --- HORROR (7) ---
  {
    slug: 'backrooms',
    title: 'Backrooms',
    titleJa: 'Backrooms（無限黄色迷宮ホラー）',
    category: 'Horror',
    engine: 'Unity',
    desc: 'Trapped inside endless damp yellow office corridors—locate keys and escape the unseen entity.',
    descJa: '蛍光灯が唸る無限の黄色い迷宮「ザ・バックルームズ」を探索し脱出を目指す 3D ホラー。',
    recommended: true,
    tags: ['3D', 'Creepypasta', 'Survival'],
    accent: '#eab308',
  },
  {
    slug: 'baldis-basics',
    title: "Baldi's Basics",
    titleJa: "Baldi's Basics（学校脱出ホラー）",
    category: 'Horror',
    engine: 'Unity',
    desc: 'Collect 7 notebooks across a surreal 90s-style schoolhouse while outsmarting Baldi and quirky hallways.',
    descJa: '90年代風の不気味な学校で7冊のノートを集めながらバルディ先生から逃げ切る大人気ホラー。',
    recommended: true,
    tags: ['3D', 'Chase', 'Indie'],
    accent: '#22c55e',
  },
  {
    slug: 'burger-and-frights',
    title: 'Burger & Frights',
    titleJa: 'Burger & Frights（深夜サイクリングホラー）',
    category: 'Horror',
    desc: 'Atmospheric 3D night-time bicycle ride home down a haunted forest highway after a late-night burger.',
    descJa: '深夜のハンバーガー帰りに不気味な森の一本道を自転車で帰る高評価ショート 3D ホラー。',
    recommended: true,
    tags: ['3D', 'Atmospheric', 'Story'],
  },
  {
    slug: 'fnaw',
    title: "Five Nights at Winston's",
    titleJa: "Five Nights at Winston's（監視カメラホラー）",
    category: 'Horror',
    desc: 'FNAF-inspired night shift security survival—monitor cameras, manage power, and seal doors in time.',
    descJa: '監視カメラと電力残量を見張りながら夜明けまで生き延びる FNAF 系サバイバルホラー。',
    tags: ['FNAF', 'Cameras', 'Survival'],
  },
  {
    slug: 'hungry-lamu',
    title: 'Hungry Lamu',
    titleJa: 'Hungry Lamu（絵本風サイコホラー）',
    category: 'Horror',
    desc: 'Starts like a cheerful children’s fruit-picking storybook before taking a famously dark twist.',
    descJa: '可愛らしい絵本の果物集めから衝撃のホラー展開へ変貌する話題のインディー作品。',
    tags: ['Story', 'Twist', 'Indie'],
  },
  {
    slug: 'evil-glitch',
    title: 'Evil Glitch',
    titleJa: 'Evil Glitch（グリッチ防衛ホラー）',
    category: 'Horror',
    desc: 'Tense vector arcade horror where corrupting dimensional glitches tear across your screen.',
    descJa: '画面を浸食する不気味なグリッチ空間からコアを守り抜く異色のサイバーホラーシューター。',
    tags: ['Glitch', 'Arcade', 'Dark'],
  },
  {
    slug: 'the-hotel',
    title: 'The Hotel',
    titleJa: 'The Hotel（廃ホテル探索ホラー）',
    category: 'Horror',
    desc: 'Unravel eerie mysteries across locked corridors and flickering rooms of an abandoned hotel.',
    descJa: '不気味に静まり返った廃ホテルの客室と廊下を探索するミステリーホラー。',
    tags: ['Exploration', 'Mystery', 'Dark'],
  },

  // --- RHYTHM (3) ---
  {
    slug: 'fridaynightfunkin',
    title: "Friday Night Funkin'",
    titleJa: "Friday Night Funkin'（ラップ音ゲー）",
    category: 'Rhythm',
    desc: 'Iconic indie rhythm battle! Match funky arrow patterns to out-sing every weekly rival.',
    descJa: 'ポップなキャラクターと熱いラップバトルを繰り広げる世界的大ヒットインディー音ゲー。',
    controls: 'Arrow Keys or WASD / DFJK · Enter Confirm',
    controlsJa: '矢印キー / WASD / DFJK でノーツ入力 · Enter 決定',
    recommended: true,
    tags: ['Music', '4-Key', 'Indie', 'Classic'],
    accent: '#e879f9',
  },
  {
    slug: 'a-dance-of-fire-and-ice',
    title: 'A Dance of Fire and Ice',
    titleJa: 'A Dance of Fire and Ice（ワンボタン音ゲー）',
    category: 'Rhythm',
    engine: 'Unity',
    desc: 'Strict one-button rhythm mastery—guide two orbiting planets along winding geometric beat paths.',
    descJa: '公転する2つの惑星を音楽のビートに合わせて1ボタンで進める超硬派リズムゲーム名作。',
    controls: 'Any Key / Space / Click on Exact Beat',
    controlsJa: '任意のキー / Space / クリックをリズムに合わせて入力',
    recommended: true,
    tags: ['One-Button', 'Precision', 'Music'],
    accent: '#38bdf8',
  },
  {
    slug: 'geodash',
    title: 'Geometry Dash',
    titleJa: 'Geometry Dash（リズムジャンプアクション）',
    category: 'Rhythm',
    desc: 'Jump, fly, and flip through synchronized geometric spike gauntlets set to electronic beats.',
    descJa: 'エレクトロビートに完全同期した幾何学ステージを1ボタンで飛び越える超人気リズムアクション。',
    controls: 'Space / ↑ / Left Click to Jump & Fly',
    controlsJa: 'Space / ↑ / 左クリックでジャンプ＆飛行',
    recommended: true,
    tags: ['Platformer', 'Music', 'Hardcore'],
    accent: '#22d3ee',
  },

  // --- RPG / ADVENTURE (9) ---
  {
    slug: 'adarkroom',
    title: 'A Dark Room',
    titleJa: 'A Dark Room（名作テキストサバイバルRPG）',
    category: 'RPG',
    desc: 'Minimalist masterpiece starting with a single fire in a dark room that expands into a vast wasteland RPG.',
    descJa: '暗い部屋で火を灯すところから始まり、村の発展・荒野探索へと広がる伝説的インディーRPG。',
    recommended: true,
    tags: ['Text RPG', 'Survival', 'Classic'],
  },
  {
    slug: 'minecraft-classic',
    title: 'Minecraft Classic',
    titleJa: 'Minecraft Classic（3Dブロック建築）',
    category: 'RPG',
    desc: 'The beloved 2009 browser voxel sandbox—build freely with 32 classic blocks in WebGL.',
    descJa: '32種類のクラシックブロックで自由に世界を創造できる名作 3D ボクセルサンドボックス。',
    controls: 'WASD Move · Space Jump · Left/Right Click Break/Place · B Blocks',
    controlsJa: 'WASD 移動 · Space ジャンプ · 左右クリック 破壊/設置 · B ブロック一覧',
    recommended: true,
    tags: ['Sandbox', 'Voxel', '3D', 'Building'],
    accent: '#4ade80',
  },
  {
    slug: 'minecraft-18',
    title: 'Eaglercraft 1.8',
    titleJa: 'Eaglercraft 1.8（ブラウザ版サバイバルクラフト）',
    category: 'RPG',
    desc: 'Full browser-ported voxel survival & creative sandbox edition with crafting, mobs, and worlds.',
    descJa: 'クラフト・サバイバル・クリエイティブまでブラウザ内で本格動作するボクセルRPGサンドボックス。',
    recommended: true,
    tags: ['Sandbox', 'Survival', 'Voxel', '3D'],
    accent: '#22c55e',
  },
  {
    slug: 'ducklife4',
    title: 'Duck Life 4',
    titleJa: 'Duck Life 4（アヒル育成RPG）',
    category: 'RPG',
    desc: 'Train your team of ducks across running, swimming, flying, and climbing to win the World Championship.',
    descJa: '走り・泳ぎ・飛行・クライミングを特訓して世界大会制覇を目指す愛され育成アドベンチャー。',
    tags: ['Training', 'Adventure', 'Classic'],
    accent: '#fbbf24',
  },
  {
    slug: 'grindcraft',
    title: 'Grindcraft',
    titleJa: 'Grindcraft（クラフト収集クリッカーRPG）',
    category: 'RPG',
    desc: 'Mine resources, craft tools, recruit villagers, and unlock dimensions in this addictive crafting RPG.',
    descJa: '資源採掘・ツール制作・村人雇用でどんどん世界を広げるクラフト系RPG。',
    tags: ['Crafting', 'Idle', 'Voxel'],
  },
  {
    slug: 'escapingtheprison',
    title: 'Escaping the Prison',
    titleJa: 'Escaping the Prison（ヘンリー脱獄アドベンチャー）',
    category: 'RPG',
    desc: 'Henry Stickmin’s iconic interactive comedy adventure with branching gadgets and hilarious endings.',
    descJa: '無数の道具選択と抱腹絶倒の分岐エンディングが楽しいヘンリー・スティックミン名作脱獄劇。',
    tags: ['Henry Stickmin', 'Choice', 'Comedy'],
  },
  {
    slug: 'stealingthediamond',
    title: 'Stealing the Diamond',
    titleJa: 'Stealing the Diamond（ダイヤ強奪アドベンチャー）',
    category: 'RPG',
    desc: 'Plot an outrageous museum heist as Henry Stickmin with stealth routes, chaos routes, and secret fails.',
    descJa: '博物館の巨大ダイヤをステルスや強行突破で奪い取るヘンリー・スティックミン人気作。',
    tags: ['Henry Stickmin', 'Heist', 'Comedy'],
  },
  {
    slug: 'bitlife',
    title: 'BitLife',
    titleJa: 'BitLife（人生シミュレーションRPG）',
    category: 'RPG',
    desc: 'Live an entire virtual life from birth to old age—every career, relationship, and wild choice is yours.',
    descJa: '誕生からキャリア・結婚・破天荒な選択まで一人の人生を丸ごと体験する人気ライフシムRPG。',
    recommended: true,
    tags: ['Life Sim', 'Choice', 'Text'],
  },
  {
    slug: 'stickwar',
    title: 'Stick War',
    titleJa: 'Stick War（棒人間リアルタイム戦略RPG）',
    category: 'RPG',
    desc: 'Command miners, swordwrath, archers, and giants to conquer the lands of Inamorta.',
    descJa: '採掘兵・剣士・弓兵・巨人を指揮して敵陣の像を破壊する名作リアルタイム戦略＆アクション。',
    recommended: true,
    tags: ['Strategy', 'Stickman', 'RTS'],
  },
];

export const CORE_GAME_CATALOG: GameHubItem[] = [
  ...ORIGINAL_GLASSIUM_GAMES,
  ...FANCADE_GAMES,
  ...THREEKH0_SEEDS.map(create3kh0Game),
];

export function getMergedGameCatalog(): GameHubItem[] {
  const customGames: CustomRegisteredGame[] = loadCustomRegisteredGames();
  const mappedCustom: GameHubItem[] = customGames.map((cg) => ({
    id: cg.id,
    title: cg.title,
    titleJa: cg.title,
    shortDescription: cg.shortDescription,
    shortDescriptionJa: cg.shortDescription,
    fullDescription: cg.fullDescription,
    fullDescriptionJa: cg.fullDescription,
    controls: cg.controls,
    controlsJa: cg.controls,
    coverImage: makeSvgArtwork(
      cg.title.slice(0, 18).toUpperCase(),
      `Registered from Files · ${cg.engineType}`,
      '#0b1324',
      '#1b2845',
      '#38bdf8',
      'hex',
      'FILES'
    ),
    screenshots: [
      makeSvgArtwork(
        cg.title.slice(0, 18).toUpperCase(),
        `Local ${cg.engineType} Game Build`,
        '#0b1324',
        '#1b2845',
        '#38bdf8',
        'hex',
        'LOCAL'
      ),
    ],
    icon: 'stadia_controller',
    category: cg.category,
    engineType: cg.engineType,
    source: 'Files',
    url: cg.url || `local://${cg.id}`,
    htmlContent: cg.htmlContent,
    isRecommended: true,
    tags: ['Files Import', cg.engineType],
    accentHex: '#38bdf8',
  }));
  return [...mappedCustom, ...CORE_GAME_CATALOG];
}

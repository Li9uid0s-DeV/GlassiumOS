// -------------------------------------------------------------------------
// GlassiumOS Verified Direct SWF Catalog (Step 13-3)
// Contains ONLY runtime HTTPS references to live-verified .swf files on
// cdn.jsdelivr.net (HTTP 200, application/x-shockwave-flash, ACAO: * for
// Origin: null). Zero SWF binaries are bundled inside this repository.
// Registered under the `3kh0` source so disabling 3kh0 or blocking an
// individual `3kh0:swf:<slug>` mirror cleanly removes it from GameHub.
// -------------------------------------------------------------------------

import { getVerifiedBuiltinArtwork } from './builtinArtworkMap';
import type { GameCategory } from '../apps/gameHubCatalog';
import type { NormalizedGameEntry } from './types';

interface VerifiedSwfSeed {
  slug: string;
  file: string;
  title: string;
  titleJa: string;
  category: GameCategory;
  sizeBytes: number;
  desc: string;
  descJa: string;
  recommended?: boolean;
}

const VERIFIED_SWF_BASE = 'https://cdn.jsdelivr.net/gh/Nailington/3kh0-assets@fixy/';

const VERIFIED_SWF_SEEDS: VerifiedSwfSeed[] = [
  {
    slug: 'bloonstd',
    file: 'bloons_tower_defense_1.swf',
    title: 'Bloons TD',
    titleJa: 'Bloons TD（風船タワーディフェンス）',
    category: 'Puzzle',
    sizeBytes: 530813,
    desc: 'Classic Flash tower defense—place dart monkeys and tacks to pop waves of balloons.',
    descJa: 'ダーツモンキーや画鋲を配置して押し寄せる風船を割る元祖名作タワーディフェンス。',
    recommended: true,
  },
  {
    slug: 'bloonstd2',
    file: 'btd2.swf',
    title: 'Bloons TD 2',
    titleJa: 'Bloons TD 2（風船タワーディフェンス2）',
    category: 'Puzzle',
    sizeBytes: 787394,
    desc: 'Sequel Flash tower defense adding boomerangs, ice towers, glue, and tougher tracks.',
    descJa: 'ブーメランや氷タワー、新コースが追加された人気 Flash タワーディフェンス第2弾。',
    recommended: true,
  },
  {
    slug: 'portalflash',
    file: 'portal.swf',
    title: 'Portal: The Flash Version',
    titleJa: 'Portal Flash（2Dポータルパズル）',
    category: 'Puzzle',
    sizeBytes: 7104190,
    desc: '2D Flash demake of Portal featuring momentum puzzles, weighted cubes, and turrets.',
    descJa: '慣性ジャンプとワープポータルで難関テスト室を突破する名作 2D パズル。',
    recommended: true,
  },
  {
    slug: 'learntofly',
    file: 'learntofly.swf',
    title: 'Learn to Fly',
    titleJa: 'Learn to Fly（ペンギン飛行）',
    category: 'Action',
    sizeBytes: 892238,
    desc: 'Launch a determined penguin off an icy ramp, upgrade wings and rockets, and conquer the sky.',
    descJa: '氷のジャンプ台からペンギンを飛ばし、翼とロケットを強化して大空を目指す名作 Flash。',
  },
  {
    slug: 'learntofly2',
    file: 'learn-to-fly-2.swf',
    title: 'Learn to Fly 2',
    titleJa: 'Learn to Fly 2（ペンギン飛行2）',
    category: 'Action',
    sizeBytes: 5376498,
    desc: 'Bigger ramps, sled upgrades, boosters, and destructible icebergs in this beloved sequel.',
    descJa: 'ソリ・ブースター・氷山破壊要素を大幅強化した人気シリーズ第2弾。',
    recommended: true,
  },
  {
    slug: 'impossiblequiz',
    file: 'impossible_quiz1.swf',
    title: 'The Impossible Quiz',
    titleJa: 'The Impossible Quiz（難問トリビアクイズ）',
    category: 'Puzzle',
    sizeBytes: 4861363,
    desc: 'Outrageous trick-question Flash quiz with absurd wordplay and fast reflexes.',
    descJa: 'ひっかけ問題とユニークなギミックで世界中に愛される名作 Flash クイズゲーム。',
  },
  {
    slug: 'breakingthebank',
    file: 'btbhenrystickmin.swf',
    title: 'Breaking the Bank',
    titleJa: 'Breaking the Bank（銀行強盗アドベンチャー）',
    category: 'RPG',
    sizeBytes: 3177805,
    desc: 'Henry Stickmin’s very first hilarious gadget-driven heist adventure.',
    descJa: 'ヘンリー・スティックミン第1作。多彩な道具で銀行金庫の突破を狙うコメディADV。',
  },
  {
    slug: 'escapingtheprison',
    file: 'prison.swf',
    title: 'Escaping the Prison',
    titleJa: 'Escaping the Prison（ヘンリー脱獄）',
    category: 'RPG',
    sizeBytes: 9799626,
    desc: 'Branching comedy escape adventure packed with classic fails and secret endings.',
    descJa: '無数の道具選択と抱腹絶倒の分岐エンディングが楽しめる名作脱獄アドベンチャー。',
    recommended: true,
  },
  {
    slug: 'stealingthediamond',
    file: 'stdhenrystickmin.swf',
    title: 'Stealing the Diamond',
    titleJa: 'Stealing the Diamond（ダイヤ強奪）',
    category: 'RPG',
    sizeBytes: 14589227,
    desc: 'Heist a giant Tunisian diamond from the museum across stealth and chaos routes.',
    descJa: '博物館の巨大ダイヤをステルスや強行突破で奪い取るヘンリー・スティックミン人気作。',
  },
  {
    slug: 'riddleschool',
    file: 'riddleschool.swf',
    title: 'Riddle School',
    titleJa: 'Riddle School（学校脱出パズル）',
    category: 'Puzzle',
    sizeBytes: 627624,
    desc: 'Point-and-click Flash escape puzzle—outsmart the teachers and sneak out of class.',
    descJa: 'アイテムと会話で先生を出し抜き学校からの脱出を目指す定番ポイント＆クリック。',
  },
  {
    slug: 'riddleschool2',
    file: 'riddleschool2.swf',
    title: 'Riddle School 2',
    titleJa: 'Riddle School 2（学校脱出パズル2）',
    category: 'Puzzle',
    sizeBytes: 1495672,
    desc: 'Phil returns for a tougher middle-school escape with new rooms and quirky puzzles.',
    descJa: '舞台を中学校へ移した人気脱出シリーズ第2弾。',
  },
  {
    slug: 'riddleschool3',
    file: 'riddleschool3.swf',
    title: 'Riddle School 3',
    titleJa: 'Riddle School 3（学校脱出パズル3）',
    category: 'Puzzle',
    sizeBytes: 7701743,
    desc: 'High-school chapter of the Riddle School series with deeper inventory puzzles.',
    descJa: 'より歯ごたえのある謎解きが楽しめる高校編。',
  },
  {
    slug: 'ducklife2',
    file: 'dl2.swf',
    title: 'Duck Life 2',
    titleJa: 'Duck Life 2（アヒル育成レース2）',
    category: 'RPG',
    sizeBytes: 1845129,
    desc: 'Train running, swimming, flying, and climbing skills to compete around the world.',
    descJa: '走り・泳ぎ・飛行・クライミングを鍛えて世界大会を目指す名作育成ゲーム。',
  },
  {
    slug: 'ducklife3',
    file: 'ducklife3evolution.swf',
    title: 'Duck Life 3: Evolution',
    titleJa: 'Duck Life 3: Evolution（アヒル進化育成）',
    category: 'RPG',
    sizeBytes: 6037543,
    desc: 'Pick a genetically evolved duck breed and train across four leagues to victory.',
    descJa: '4つの進化タイプからアヒルを選んで育成し頂点を目指すシリーズ第3弾。',
  },
];

export function buildVerifiedDirectSwfEntries(): NormalizedGameEntry[] {
  return VERIFIED_SWF_SEEDS.map((s) => {
    const swfUrl = `${VERIFIED_SWF_BASE}${s.slug}/${s.file}`;
    const thumb = getVerifiedBuiltinArtwork(`3kh0-${s.slug}`);
    return {
      uid: `3kh0:swf:${s.slug}`,
      sourceId: '3kh0',
      sourceGameId: `swf:${s.slug}`,
      title: s.title,
      titleJa: s.titleJa,
      slug: s.slug,
      category: s.category,
      rawCategory: 'Flash (Ruffle SWF)',
      thumbnailUrl: thumb,
      embedUrl: swfUrl,
      swfUrl,
      mirrorUrls: [swfUrl],
      playMode: 'ruffle-swf',
      status: s.recommended ? 'popular' : null,
      engineType: 'Flash',
      sizeBytes: s.sizeBytes,
      shortDescription: s.desc,
      shortDescriptionJa: s.descJa,
      fullDescription: `${s.desc} Direct verified SWF loaded lazily inside an isolated Ruffle 0.8.0 sandbox (no allow-same-origin). Saves are session-only.`,
      fullDescriptionJa: `${s.descJa} 検証済み SWF を隔離 Ruffle 0.8.0 サンドボックス（allow-same-origin 無効）で遅延起動します。セーブはセッション限りです。`,
      controls: 'Mouse / Tap Click · Arrow Keys / Space',
      controlsJa: 'マウス / タップ操作 · 矢印キー / Space',
      tags: ['3kh0', 'Flash', 'Ruffle', 'SWF', s.category],
      accentHex: '#f59e0b',
      isRecommended: Boolean(s.recommended),
    };
  });
}

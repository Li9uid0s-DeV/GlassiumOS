import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { backendFetch, resolveBackendUrl } from '../backendConfig';
import { useOS } from '../OSContext';
import { useWindowMorphDock } from '../WindowMorphDock';
import { Icon } from '../Icon';

export type EntertainmentTab = 'movies' | 'anime' | 'youtube';
export type StreamingProvider = 'toustream' | 'mapple-fun' | 'vidlink' | 'streamex' | 'flixhd' | 'mapletv' | 'youtube';

interface MediaItem {
  id: string;
  title: string;
  originalTitle?: string;
  type: 'movie' | 'series' | 'anime';
  year: number;
  rating: number;
  genre: string[];
  posterUrl: string;
  backdropUrl?: string;
  description: string;
  episodesCount?: number;
  tmdbId?: number;
  imdbId?: string;
  youtubeId?: string;
  embedUrl?: string;
  featured?: boolean;
}

interface YouTubeVideoItem {
  id: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  views: string;
  viewsEn: string;
  category: 'music' | 'anime' | 'gaming' | 'lofi' | 'tech' | 'search';
  directVideoUrl?: string;
  source?: string;
}

const PROVIDER_METADATA: Record<
  StreamingProvider,
  { name: string; nameEn: string; badge: string; badgeEn: string; color: string; desc: string; descEn: string }
> = {
  toustream: {
    name: 'toustream.xyz プロキシ',
    nameEn: 'toustream.xyz Proxy',
    badge: '最推奨プロキシ',
    badgeEn: 'Recommended Proxy',
    color: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
    desc: '12種マルチミラー内蔵ソースをサーバープロキシ経由でストリーム再生',
    descEn: 'Streams 12-mirror source through server proxy',
  },
  'mapple-fun': {
    name: 'mapple.fun メインプロキシ',
    nameEn: 'mapple.fun Main Proxy',
    badge: '推奨プロキシ',
    badgeEn: 'Main Proxy',
    color: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
    desc: 'mapple.fun ソースをサーバープロキシ経由でストリーム再生',
    descEn: 'Streams mapple.fun source through server proxy',
  },
  vidlink: {
    name: 'VidCore 1080p ミラー1',
    nameEn: 'VidCore 1080p Mirror 1',
    badge: '高速ミラー 1',
    badgeEn: 'Fast Mirror 1',
    color: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
    desc: 'プロキシ経由・高速1080pダイレクトシネマサーバー',
    descEn: 'High-speed 1080p direct cinema server via proxy',
  },
  streamex: {
    name: 'AutoEmbed ミラー2',
    nameEn: 'AutoEmbed Mirror 2',
    badge: 'ミラー 2',
    badgeEn: 'Mirror 2',
    color: 'bg-sky-500/20 text-sky-400 border-sky-500/30',
    desc: 'サーバー側無害化プロキシ経由プレイヤー',
    descEn: 'Player routed via sanitized server proxy',
  },
  flixhd: {
    name: '2Embed シネマ ミラー3',
    nameEn: '2Embed Cinema Mirror 3',
    badge: 'ミラー 3',
    badgeEn: 'Mirror 3',
    color: 'bg-purple-500/20 text-purple-400 border-purple-500/30',
    desc: 'ブロック回避済み 2Embed プロキシサーバー',
    descEn: 'Unblocked 2Embed proxy server',
  },
  mapletv: {
    name: 'VidFast ミラー4',
    nameEn: 'VidFast Mirror 4',
    badge: 'ミラー 4',
    badgeEn: 'Mirror 4',
    color: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
    desc: '分散エッジ中継プロキシシネマ＆アニメサーバー',
    descEn: 'Distributed edge relay cinema & anime server',
  },
  youtube: {
    name: 'YouTube / ダイレクトHD',
    nameEn: 'YouTube / Direct HD',
    badge: '公式PV・ダイレクト',
    badgeEn: 'Official Trailer / Direct',
    color: 'bg-rose-500/20 text-rose-400 border-rose-500/30',
    desc: 'TMDB公式本予告＆ダイレクトストリーム',
    descEn: 'Official TMDB trailers & direct proxy stream',
  },
};

function MediaPoster({
  src,
  alt,
  title,
  year,
  isJa = true,
  className = 'w-full h-full object-cover',
}: {
  src: string;
  alt: string;
  title: string;
  year?: number;
  isJa?: boolean;
  className?: string;
}) {
  const [hasError, setHasError] = useState(false);

  // Reset error state whenever src changes so recycled cards or updated URLs render cleanly
  useEffect(() => {
    setHasError(false);
  }, [src]);

  if (hasError || !src) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-slate-900 via-zinc-900 to-indigo-950 flex flex-col items-center justify-center p-3 text-center border border-white/10 select-none relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(244,63,94,0.18),transparent)]" />
        <div className="w-10 h-10 rounded-xl bg-white/10 backdrop-blur-md flex items-center justify-center mb-2 text-rose-400 shadow-md border border-rose-500/20">
          <Icon name="Film" size={20} fluent={false} />
        </div>
        <span className="text-xs font-bold text-white line-clamp-3 leading-snug relative z-10">
          {title}
        </span>
        {year ? (
          <span className="text-[10px] text-white/55 mt-1 relative z-10">
            {isJa ? `${year}年` : year}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      onError={() => setHasError(true)}
      className={className}
      loading="lazy"
      decoding="async"
    />
  );
}

const CURATED_MEDIA_CATALOG: MediaItem[] = [
  // Anime
  {
    id: 'frieren-beyond-journeys-end',
    title: '葬送のフリーレン',
    originalTitle: "Frieren: Beyond Journey's End",
    type: 'anime',
    year: 2023,
    rating: 9.3,
    genre: ['ファンタジー', '冒険', 'ドラマ'],
    posterUrl: 'https://image.tmdb.org/t/p/w500/dqZENchTd7lp5zht7BdlqM7RBhD.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w780/dqZENchTd7lp5zht7BdlqM7RBhD.jpg',
    description: '魔王を倒した勇者一行のその後を描く後日譚ファンタジー。千年以上生きるエルフの魔法使いフリーレンが、人の心を知るための旅に出る。',
    episodesCount: 28,
    tmdbId: 209867,
    imdbId: 'tt22248376',
    youtubeId: 'qgQunxD0qMo',
    featured: true,
  },
  {
    id: 'demon-slayer-kimetsu',
    title: '鬼滅の刃 柱稽古編',
    originalTitle: 'Demon Slayer: Kimetsu no Yaiba',
    type: 'anime',
    year: 2024,
    rating: 8.9,
    genre: ['ダークファンタジー', 'アクション', '時代劇'],
    posterUrl: 'https://image.tmdb.org/t/p/w500/xUfRZu2mi8jH6SzQEJGP6tjBuYj.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/nTvM4mhqNlHIvUkI1gVnW6XP7GG.jpg',
    description: '鬼殺隊最高位の剣士「柱」たちによる合同強化訓練が始まる。宿敵・鬼舞辻無惨との最終決戦に向け、炭治郎たちの過酷な修業の幕が上がる。',
    episodesCount: 55,
    tmdbId: 85937,
    imdbId: 'tt9335498',
    youtubeId: 'W3_n7wE4vY4',
    featured: true,
  },
  {
    id: 'jujutsu-kaisen-s2',
    title: '呪術廻戦 懐玉・玉折／渋谷事変',
    originalTitle: 'Jujutsu Kaisen',
    type: 'anime',
    year: 2023,
    rating: 8.8,
    genre: ['オカルト', 'アクション', 'ダークファンタジー'],
    posterUrl: 'https://image.tmdb.org/t/p/w500/fHpKWq9ayzSk8nSwqRuaAUemRKh.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/gmECX1DvFgdUPjtio2zaL8BPYPu.jpg',
    description: '五条悟と夏油傑の高専時代、そしてハロウィンの渋谷を舞台に繰り広げられる未曾有の呪霊テロ。特級呪術師たちの激突を描く。',
    episodesCount: 47,
    tmdbId: 95479,
    imdbId: 'tt12343534',
    youtubeId: 'O6qVieflwqs',
  },
  {
    id: 'kusuriya-no-hitorigoto',
    title: '薬屋のひとりごと',
    originalTitle: 'The Apothecary Diaries',
    type: 'anime',
    year: 2023,
    rating: 9.0,
    genre: ['ミステリー', '時代劇', 'ドラマ'],
    posterUrl: 'https://image.tmdb.org/t/p/w500/sJZcy8QsOPuRPiCfoCWVB3r9Ohg.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/gffVOVZ2Y9cmVIZ26Gt9ByMGCYH.jpg',
    description: '大陸の中央に位置する大国・後宮に勤める元薬師の少女・猫猫（マオマオ）が、王宮内で巻き起こる難事件を薬学の知識で解決する。',
    episodesCount: 24,
    tmdbId: 220542,
    imdbId: 'tt26743760',
    youtubeId: 'XYNGkSvFT8c',
  },
  {
    id: 'solo-leveling',
    title: '俺だけレベルアップな件',
    originalTitle: 'Solo Leveling',
    type: 'anime',
    year: 2024,
    rating: 8.6,
    genre: ['ファンタジー', 'アクション', '冒険'],
    posterUrl: 'https://image.tmdb.org/t/p/w500/geCRueV3ElhRTr0xtJuEWJt6dJ1.jpg',
    description: '人類最弱兵器と呼ばれたE級ハンター水篠旬が、死の淵で手に入れた「自分だけが見えるクエスト画面」を通じて最強のS級へと成長していく。',
    episodesCount: 12,
    tmdbId: 127532,
    imdbId: 'tt21209876',
    youtubeId: 'cR5gZk8G7nE',
  },
  {
    id: 'oshi-no-ko',
    title: '【推しの子】',
    originalTitle: 'Oshi no Ko',
    type: 'anime',
    year: 2024,
    rating: 8.7,
    genre: ['サスペンス', 'ドラマ', 'ファンタジー'],
    posterUrl: 'https://cdn.myanimelist.net/images/anime/1812/134736l.jpg',
    description: '伝説のアイドル・アイの死の真相を追うアクアとルビー。芸能界の光と闇、そして2.5次元舞台編での役者たちの熱き演技バトル。',
    episodesCount: 24,
    tmdbId: 203737,
    imdbId: 'tt21030032',
    youtubeId: '1n_k_0t_WpM',
  },
  {
    id: 'dungeon-meshi',
    title: 'ダンジョン飯',
    originalTitle: 'Delicious in Dungeon',
    type: 'anime',
    year: 2024,
    rating: 8.6,
    genre: ['ファンタジー', 'コメディ', '冒険'],
    posterUrl: 'https://cdn.myanimelist.net/images/anime/1711/142478l.jpg',
    description: 'レッドドラゴンに食べられた妹を救うため、魔物を狩って自給自足で料理しながら深層を目指す異色グルメファンタジー。',
    episodesCount: 24,
    tmdbId: 207784,
    imdbId: 'tt21621494',
    youtubeId: 'c1uY1b-7Vjg',
  },
  {
    id: 'attack-on-titan',
    title: '進撃の巨人 The Final Season',
    originalTitle: 'Attack on Titan',
    type: 'anime',
    year: 2023,
    rating: 9.2,
    genre: ['アクション', 'ダークファンタジー', 'ドラマ'],
    posterUrl: 'https://image.tmdb.org/t/p/w500/hTP1DtLGFamjfu8WqjnuQdP1n4i.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/rqbCbjB19amtOtFQbb3K2lgm2zv.jpg',
    description: '巨人がすべてを支配する世界。壁の外の真実を知ったエレン・イェーガーと調査兵団が迎える人類の最終局面。',
    episodesCount: 89,
    tmdbId: 1429,
    imdbId: 'tt2560140',
    youtubeId: 'E7WytLM2KvY',
  },
  {
    id: 'spy-x-family',
    title: 'SPY×FAMILY',
    originalTitle: 'SPY x FAMILY',
    type: 'anime',
    year: 2023,
    rating: 8.6,
    genre: ['アクション', 'コメディ', 'ファミリー'],
    posterUrl: 'https://image.tmdb.org/t/p/w500/3r4LYFuXrg3G8fepysr4xSLWnQL.jpg',
    description: '敏腕スパイ〈黄昏〉、殺し屋ヨル、超能力者アーニャが互いの正体を隠して仮初の家族を築き、世界の平和に挑む。',
    episodesCount: 37,
    tmdbId: 120089,
    imdbId: 'tt13706018',
    youtubeId: 'ofXigq9aIpo',
  },
  {
    id: 'cyberpunk-edgerunners',
    title: 'サイバーパンク エッジランナーズ',
    originalTitle: 'Cyberpunk: Edgerunners',
    type: 'anime',
    year: 2022,
    rating: 8.7,
    genre: ['SF', 'アクション', 'ダークファンタジー'],
    posterUrl: 'https://image.tmdb.org/t/p/w500/7jSWOc6jWSw5hZ78HB8Hw3pJxuk.jpg',
    description: 'テクノロジーと身体改造に狂乱したメガシティ・ナイトシティ。すべてを失ったストリートキッドのデイビッドが傭兵「エッジランナー」として頂点を目指す。',
    episodesCount: 10,
    tmdbId: 105248,
    imdbId: 'tt12590266',
    youtubeId: 'JtqIas3bYhg',
  },

  // Movies
  {
    id: 'dune-part-two',
    title: 'デューン 砂の惑星 PART2',
    originalTitle: 'Dune: Part Two',
    type: 'movie',
    year: 2024,
    rating: 8.8,
    genre: ['SF', 'アドベンチャー', 'アクション'],
    posterUrl: 'https://image.tmdb.org/t/p/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/xOMo8BRK7PfcJv9JCnx7s5hj0PX.jpg',
    description: '宇宙の命運を握る砂の惑星アラキス。ポール・アトレイデスがチャニやフレメンたちと手を組み、一族を滅ぼした宿敵ハルコンネン家への復讐に立ち向かう。',
    tmdbId: 693134,
    imdbId: 'tt15239678',
    youtubeId: 'Way9Dexny3w',
    featured: true,
  },
  {
    id: 'oppenheimer',
    title: 'オッペンハイマー',
    originalTitle: 'Oppenheimer',
    type: 'movie',
    year: 2023,
    rating: 8.9,
    genre: ['ドラマ', '歴史', 'サスペンス'],
    posterUrl: 'https://image.tmdb.org/t/p/w500/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/fm6KqXpk3M2HVveHwCrBSSBaO0V.jpg',
    description: 'クリストファー・ノーラン監督作品。マンハッタン計画を指揮し原子爆弾を生み出した天才物理学者J・ロバート・オッペンハイマーの光と影。',
    tmdbId: 872585,
    imdbId: 'tt15398776',
    youtubeId: 'uYPbbksJxIg',
  },
  {
    id: 'interstellar',
    title: 'インターステラー',
    originalTitle: 'Interstellar',
    type: 'movie',
    year: 2014,
    rating: 9.2,
    genre: ['SF', 'ドラマ', 'アドベンチャー'],
    posterUrl: 'https://image.tmdb.org/t/p/w500/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/xJHokMbljvjADYdit5fK5VQsXEG.jpg',
    description: '地球の寿命が尽きかけ、人類滅亡の危機に瀕した近未来。愛する家族を残し、人類の居住可能な新たな惑星を探すためワームホールを越える探査チームの旅。',
    tmdbId: 157336,
    imdbId: 'tt0816692',
    youtubeId: 'zSWdZVtXT7E',
  },
  {
    id: 'your-name-kimi-no-na-wa',
    title: '君の名は。',
    originalTitle: 'Your Name.',
    type: 'movie',
    year: 2016,
    rating: 8.9,
    genre: ['ファンタジー', 'ドラマ', 'アニメーション'],
    posterUrl: 'https://image.tmdb.org/t/p/w500/q719jXXEzOoYaps6babgKnONONX.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/dIWwZW7dJJtqC6CgWzYkNVKIUm8.jpg',
    description: '1000年ぶりとなる彗星の接近を1カ月後に控えた日本。東京に暮らす少年・瀧と飛騨の山奥に暮らす少女・三葉の心が入れ替わる奇跡の物語。',
    tmdbId: 372058,
    imdbId: 'tt5311514',
    youtubeId: 'k4xGqY5IDBE',
  },
  {
    id: 'suzume-no-tojimari',
    title: 'すずめの戸締まり',
    originalTitle: 'Suzume',
    type: 'movie',
    year: 2022,
    rating: 8.5,
    genre: ['ファンタジー', '冒険', 'アニメーション'],
    posterUrl: 'https://image.tmdb.org/t/p/w500/vIeu8WysZrTSFb2uhPViKjX9EcC.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/6YwkGolwdOMNpbTOmLjoehlVWs5.jpg',
    description: '九州の静かな町で暮らす17歳の少女・鈴芽（すずめ）は、「扉を探してるんだ」という旅の青年・草太に出会う。日本各地の災いの扉を閉める旅。',
    tmdbId: 916224,
    imdbId: 'tt16428256',
    youtubeId: 'SwNo_M7gB7c',
  },
  {
    id: 'spirited-away',
    title: '千と千尋の神隠し',
    originalTitle: 'Spirited Away',
    type: 'movie',
    year: 2001,
    rating: 9.0,
    genre: ['ファンタジー', '冒険', 'アニメーション'],
    posterUrl: 'https://image.tmdb.org/t/p/w500/39wmItIWsg5sZMyRUHLkWBcuVCM.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/Ab8mkHmkYADjU7wQiOkia9BzGvS.jpg',
    description: '神々の世界に迷い込んだ10歳の少女・千尋が、湯屋「油屋」で働きながら豚に変えられた両親を救うために奮闘するスタジオジブリ不朽の名作。',
    tmdbId: 129,
    imdbId: 'tt0245429',
    youtubeId: 'ByXuk9QqQkk',
  },
  {
    id: 'godzilla-minus-one',
    title: 'ゴジラ-1.0 (Godzilla Minus One)',
    originalTitle: 'ゴジラ-1.0',
    type: 'movie',
    year: 2023,
    rating: 8.7,
    genre: ['SF', 'アクション', 'ドラマ'],
    posterUrl: 'https://image.tmdb.org/t/p/w500/hkxxMIGaiCTmrEArK7J56JTKUlB.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/bWIIWhnaoWx3FTVXv6GkYDv3djL.jpg',
    description: '戦後、焦土と化し無（ゼロ）になった日本へ、追い打ちをかけるように突如現れたゴジラ。その圧倒的な脅威に立ち向かう人々の物語。',
    tmdbId: 940721,
    imdbId: 'tt23289160',
    youtubeId: 'VvSrHIX5a-0',
  },
  {
    id: 'spider-man-across-spider-verse',
    title: 'スパイダーマン：アクロス・ザ・スパイダーバース',
    originalTitle: 'Spider-Man: Across the Spider-Verse',
    type: 'movie',
    year: 2023,
    rating: 8.8,
    genre: ['アニメーション', 'アクション', 'SF'],
    posterUrl: 'https://image.tmdb.org/t/p/w500/8Vt6mWEReuy4Of61Lnj5Xj704m8.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/4HodYYKEIsGOdinkGi2Ucz6X9i0.jpg',
    description: 'マルチバースを自在に渡り歩くスパイダー・ソサエティに出会ったマイルス・モラレス。自らの愛する人を救うか、マルチバースの秩序を守るかの選択を迫られる。',
    tmdbId: 569094,
    imdbId: 'tt9362722',
    youtubeId: 'cqGjhVJWtEg',
  },
  {
    id: 'inception',
    title: 'インセプション',
    originalTitle: 'Inception',
    type: 'movie',
    year: 2010,
    rating: 8.8,
    genre: ['SF', 'アクション', 'サスペンス'],
    posterUrl: 'https://image.tmdb.org/t/p/w500/oYuLEt3zVCKq57qu2F8dT7NIa6f.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg',
    description: '他人の夢の潜在意識に入り込みアイデアを盗み出すプロフェッショナル・コブが、逆に相手の心にアイデアを植え付ける究極の作戦「インセプション」に挑む。',
    tmdbId: 27205,
    imdbId: 'tt1375666',
    youtubeId: 'YoHD9XEInc0',
  },

  // TV Series
  {
    id: 'shogun-2024',
    title: 'SHOGUN 将軍',
    originalTitle: 'Shōgun',
    type: 'series',
    year: 2024,
    rating: 8.8,
    genre: ['時代劇', 'ドラマ', 'アクション'],
    posterUrl: 'https://image.tmdb.org/t/p/w500/7O4iVfOMQmdCSxhOg1WnzG1AgYT.jpg',
    description: '天下分け目の関ヶ原前夜。戦国最強の武将・吉井虎長と、難破して日本に漂着した英国人航海士ジョン・ブラックソーンの運命が交錯する超大作戦国ドラマ。',
    episodesCount: 10,
    tmdbId: 126308,
    imdbId: 'tt2788316',
    youtubeId: 'yBLHX-pE_V4',
    featured: true,
  },
  {
    id: 'fallout-series',
    title: 'フォールアウト',
    originalTitle: 'Fallout',
    type: 'series',
    year: 2024,
    rating: 8.5,
    genre: ['SF', 'アクション', 'ドラマ'],
    posterUrl: 'https://image.tmdb.org/t/p/w500/AnsSKR9LuK0T9bAOcPVA3PUvyWj.jpg',
    description: '核戦争から200年後の荒廃したロサンゼルス。地下シェルター「Vault 33」から初めて過酷なウェイストランドへ飛び出したルーシーの波乱に満ちたサバイバル。',
    episodesCount: 8,
    tmdbId: 106379,
    imdbId: 'tt12637874',
    youtubeId: 'V-mugKDQDlg',
  },
  {
    id: 'stranger-things',
    title: 'ストレンジャー・シングス 未知の世界',
    originalTitle: 'Stranger Things',
    type: 'series',
    year: 2022,
    rating: 8.7,
    genre: ['SF', 'ミステリー', 'ドラマ'],
    posterUrl: 'https://image.tmdb.org/t/p/w500/49WJfeN0moxb9IPfGn8AIqMGskD.jpg',
    description: '1980年代のインディアナ州ホーキンス。少年の失踪事件をきっかけに、町に潜む秘密研究所、超能力を持つ謎の少女、そして「裏側の世界」の脅威が姿を現す。',
    episodesCount: 34,
    tmdbId: 66732,
    imdbId: 'tt4574334',
    youtubeId: 'b9EkMc79ZSU',
  },
];

const CURATED_YOUTUBE_VIDEOS: YouTubeVideoItem[] = [
  {
    id: 'W3_n7wE4vY4',
    title: 'テレビアニメ「鬼滅の刃」柱稽古編 公式本予告 PV',
    channelTitle: 'アニプレックス チャンネル',
    thumbnailUrl: 'https://img.youtube.com/vi/W3_n7wE4vY4/hqdefault.jpg',
    views: '450万回視聴',
    viewsEn: '4.5M views',
    category: 'anime',
  },
  {
    id: 'qgQunxD0qMo',
    title: 'TVアニメ『葬送のフリーレン』本PV／主題歌：YOASOBI「勇者」',
    channelTitle: 'TOHO animation チャンネル',
    thumbnailUrl: 'https://img.youtube.com/vi/qgQunxD0qMo/hqdefault.jpg',
    views: '890万回視聴',
    viewsEn: '8.9M views',
    category: 'anime',
  },
  {
    id: 'mNEUkkoUoIA',
    title: 'YOASOBI「夜に駆ける」Official Music Video',
    channelTitle: 'Ayase / YOASOBI',
    thumbnailUrl: 'https://img.youtube.com/vi/mNEUkkoUoIA/hqdefault.jpg',
    views: '2.8億回視聴',
    viewsEn: '280M views',
    category: 'music',
  },
  {
    id: 'jfKfPfyJRdk',
    title: 'lofi hip hop radio - beats to relax/study to',
    channelTitle: 'Lofi Girl',
    thumbnailUrl: 'https://img.youtube.com/vi/jfKfPfyJRdk/hqdefault.jpg',
    views: 'LIVE · 4.8万人視聴中',
    viewsEn: 'LIVE · 48K watching',
    category: 'lofi',
  },
  {
    id: 'Way9Dexny3w',
    title: '映画『デューン 砂の惑星PART2』本予告 3分特別映像',
    channelTitle: 'ワーナー ブラザース 公式',
    thumbnailUrl: 'https://img.youtube.com/vi/Way9Dexny3w/hqdefault.jpg',
    views: '320万回視聴',
    viewsEn: '3.2M views',
    category: 'tech',
  },
  {
    id: 'c1uY1b-7Vjg',
    title: 'TVアニメ『ダンジョン飯』第1シーズン OPノンクレジット「Sleep Walking Orchestra」BUMP OF CHICKEN',
    channelTitle: 'KADOKAWAanime',
    thumbnailUrl: 'https://img.youtube.com/vi/c1uY1b-7Vjg/hqdefault.jpg',
    views: '610万回視聴',
    viewsEn: '6.1M views',
    category: 'anime',
  },
  {
    id: '8yvGCAvOAfM',
    title: 'Unreal Engine 5.4 - Next-Gen Photorealism Realtime Tech Showcase',
    channelTitle: 'Unreal Engine',
    thumbnailUrl: 'https://img.youtube.com/vi/8yvGCAvOAfM/hqdefault.jpg',
    views: '230万回視聴',
    viewsEn: '2.3M views',
    category: 'gaming',
  },
  {
    id: 'yBLHX-pE_V4',
    title: '『SHOGUN 将軍』公式本予告編 (真田広之 主演・プロデュース)',
    channelTitle: 'ディズニープラス公式',
    thumbnailUrl: 'https://img.youtube.com/vi/yBLHX-pE_V4/hqdefault.jpg',
    views: '1,200万回視聴',
    viewsEn: '12M views',
    category: 'tech',
  },
];

// Lightweight module-level caches for instant tab switching & search
interface SearchCacheEntry {
  items: MediaItem[];
  cachedAt: number;
}
const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;
const SEARCH_EMPTY_CACHE_TTL_MS = 30 * 1000;
let cachedPopularMappleMovies: MediaItem[] = [];
const cachedSearchQueries = new Map<string, SearchCacheEntry>();
const cachedTvEpisodeCounts = new Map<number, number>();

function normalizeMediaImageUrl(url?: string, kind: 'poster' | 'backdrop' = 'poster'): string {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  // Guard against previously misattributed Breaking Bad backdrop cached in old localStorage
  if (trimmed.includes('9faGSFi5jam6pDWGNd0p8JcJgXQ.jpg')) return '';
  let resolved = trimmed;
  if (resolved.startsWith('//')) {
    resolved = `https:${resolved}`;
  } else if (resolved.startsWith('/')) {
    // TMDB relative image path (e.g. "/dqZENchTd7lp5zht7BdlqM7RBhD.jpg")
    const size = kind === 'backdrop' ? 'w780' : 'w342';
    resolved = `https://image.tmdb.org/t/p/${size}${resolved}`;
  } else if (/^http:\/\//i.test(resolved)) {
    resolved = resolved.replace(/^http:\/\//i, 'https://');
  }
  return resolved.replace('/t/p/w500/', '/t/p/w342/').replace('/t/p/w1280/', '/t/p/w780/');
}

function normalizeMediaItem(item: MediaItem): MediaItem {
  const curatedMatch = CURATED_MEDIA_CATALOG.find(
    (c) => c.id === item.id || (item.tmdbId && c.tmdbId === item.tmdbId)
  );
  const rawPoster = item.posterUrl || curatedMatch?.posterUrl || '';
  const rawBackdrop = item.backdropUrl || curatedMatch?.backdropUrl || '';
  const safeBackdrop =
    rawBackdrop && !rawBackdrop.includes('9faGSFi5jam6pDWGNd0p8JcJgXQ.jpg')
      ? rawBackdrop
      : curatedMatch?.backdropUrl || rawPoster;
  return {
    ...item,
    posterUrl: normalizeMediaImageUrl(rawPoster, 'poster'),
    backdropUrl: normalizeMediaImageUrl(safeBackdrop, 'backdrop'),
  };
}

function hasPlayableSource(media: MediaItem | null): boolean {
  if (!media) return false;
  if (media.tmdbId && Number(media.tmdbId) > 0) return true;
  if (media.imdbId && media.imdbId.trim().length > 0) return true;
  if (media.youtubeId && media.youtubeId.trim().length > 0) return true;
  if (
    media.embedUrl &&
    (/\.(m4v|mp4|webm)(\?|$)/i.test(media.embedUrl) ||
      /youtube(?:-nocookie)?\.com\/embed\//i.test(media.embedUrl))
  ) {
    return true;
  }
  return false;
}

function formatViewCount(views: number | undefined, isJa: boolean): string {
  if (!views || !Number.isFinite(views) || views <= 0) return '';
  if (isJa) {
    if (views >= 100000000) return `${(views / 100000000).toFixed(1)}億回視聴`;
    if (views >= 10000) return `${Math.round(views / 10000)}万回視聴`;
    return `${views.toLocaleString()}回視聴`;
  }
  if (views >= 1000000) return `${(views / 1000000).toFixed(1)}M views`;
  if (views >= 1000) return `${Math.round(views / 1000)}K views`;
  return `${views.toLocaleString()} views`;
}

const ENT_STATE_KEY = 'glassium_entertainment_saved_state_v4';

export function EntertainmentApp({ initialTab, payload }: { initialTab?: string; payload?: { videoId?: string; mode?: string } }) {
  const { language, theme } = useOS();
  const isJa = language === 'ja';
  const isLight = theme === 'light';

  const savedState = useMemo(() => {
    try {
      const raw = localStorage.getItem(ENT_STATE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, []);

  const [activeTab, setActiveTab] = useState<EntertainmentTab>(() => {
    if (initialTab === 'youtube' || initialTab === 'shorts' || payload?.mode === 'youtube' || payload?.mode === 'shorts') {
      return 'youtube';
    }
    if (initialTab === 'anime' || payload?.mode === 'anime') return 'anime';
    const saved = savedState?.activeTab;
    if (saved === 'movies' || saved === 'anime' || saved === 'youtube') return saved;
    return 'movies';
  });

  const [provider, setProvider] = useState<StreamingProvider>(() => {
    const saved = savedState?.provider as StreamingProvider | undefined;
    if (saved && saved in PROVIDER_METADATA) return saved;
    return 'toustream';
  });
  const [searchQuery, setSearchQuery] = useState<string>(savedState?.searchQuery || '');
  const [selectedGenre, setSelectedGenre] = useState<string>('All');
  const [selectedMedia, setSelectedMedia] = useState<MediaItem | null>(() => {
    const candidate = savedState?.selectedMedia || cachedPopularMappleMovies[0] || CURATED_MEDIA_CATALOG[0];
    return candidate ? normalizeMediaItem(candidate) : null;
  });
  const [currentEpisode, setCurrentEpisode] = useState<number>(savedState?.currentEpisode || 1);
  // Always restore in standby state (never auto-start playback on reopen/reload)
  const [isPlayingCinema, setIsPlayingCinema] = useState<boolean>(false);
  const [theaterMode, setTheaterMode] = useState(false);
  const [visibleCardCount, setVisibleCardCount] = useState<number>(24);

  // Hero image fallback states
  const [heroUsePosterFallback, setHeroUsePosterFallback] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  // Cinema playback verification / error overlay state (prevents silent black screen on 404)
  const [playbackStatus, setPlaybackStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [playbackErrorMsg, setPlaybackErrorMsg] = useState<string | null>(null);
  const [playbackNotice, setPlaybackNotice] = useState<string | null>(null);
  const [playbackRetryNonce, setPlaybackRetryNonce] = useState(0);

  // Persist current Entertainment browsing progress (excluding isPlayingCinema and stale selectedGenre)
  useEffect(() => {
    try {
      localStorage.setItem(
        ENT_STATE_KEY,
        JSON.stringify({
          activeTab,
          provider,
          searchQuery,
          selectedMedia,
          currentEpisode,
        })
      );
    } catch {
      // ignore
    }
  }, [activeTab, provider, searchQuery, selectedMedia, currentEpisode]);

  // Reset hero image error state whenever selectedMedia changes
  useEffect(() => {
    setHeroUsePosterFallback(false);
    setHeroImgFailed(false);
  }, [selectedMedia?.id, selectedMedia?.backdropUrl, selectedMedia?.posterUrl]);

  // YouTube Search & URL Playback State (Shorts tab removed; unified on search + URL paste)
  const [customYoutubeUrl, setCustomYoutubeUrl] = useState('');
  const [youtubeUrlError, setYoutubeUrlError] = useState<string | null>(null);
  const [activeYoutubeId, setActiveYoutubeId] = useState<string>(payload?.videoId || 'W3_n7wE4vY4');
  const [activeYoutubeDirectUrl, setActiveYoutubeDirectUrl] = useState<string | null>(null);
  const [ytSearchQuery, setYtSearchQuery] = useState('');
  const [ytSearchResults, setYtSearchResults] = useState<YouTubeVideoItem[]>([]);
  const [isSearchingYoutube, setIsSearchingYoutube] = useState(false);
  const [ytSearchError, setYtSearchError] = useState<string | null>(null);
  const [ytSearchExecuted, setYtSearchExecuted] = useState(false);
  const ytSearchAbortRef = useRef<AbortController | null>(null);

  // Watchlist (persisted in localStorage)
  const [watchlist, setWatchlist] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('glassium_entertainment_watchlist');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
      return ['frieren-beyond-journeys-end', 'dune-part-two'];
    } catch {
      return ['frieren-beyond-journeys-end', 'dune-part-two'];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('glassium_entertainment_watchlist', JSON.stringify(watchlist));
    } catch {
      // ignore
    }
  }, [watchlist]);

  const toggleWatchlist = useCallback((id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setWatchlist((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }, []);

  const isWatchlisted = useCallback((id: string) => watchlist.includes(id), [watchlist]);

  const [onlineSearchResults, setOnlineSearchResults] = useState<MediaItem[]>([]);
  const [mappleMovies, setMappleMovies] = useState<MediaItem[]>(cachedPopularMappleMovies);
  const [isSearchingOnline, setIsSearchingOnline] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchRetryNonce, setSearchRetryNonce] = useState(0);

  // Fetch movies from mapple.fun API (with in-memory cache)
  const fetchMappleMovies = useCallback(async (q?: string) => {
    if (!q && cachedPopularMappleMovies.length > 0) {
      setMappleMovies(cachedPopularMappleMovies);
      return;
    }
    setIsSearchingOnline(true);
    try {
      const res = await backendFetch(`/api/entertainment/mapple/movies?q=${encodeURIComponent(q || '')}`);
      if (res.ok) {
        const data = (await res.json()) as { results?: MediaItem[] };
        if (Array.isArray(data.results) && data.results.length > 0) {
          const normalized = data.results.map(normalizeMediaItem);
          if (!q) {
            cachedPopularMappleMovies = normalized;
          }
          setMappleMovies(normalized);
        }
      }
    } catch {
      // keep curated catalog on initial load error
    } finally {
      setIsSearchingOnline(false);
    }
  }, []);

  // Initial fetch for Mapple movies on mount or when tab becomes 'movies'
  useEffect(() => {
    if (activeTab === 'movies' && mappleMovies.length === 0) {
      void fetchMappleMovies();
    }
  }, [activeTab, mappleMovies.length, fetchMappleMovies]);

  // Coordinate audio focus with Music app so Entertainment and Music never conflict
  useEffect(() => {
    const onMediaFocus = (evt: Event) => {
      const detail = (evt as CustomEvent<{ source?: string }>).detail;
      if (detail?.source === 'music') {
        setIsPlayingCinema(false);
      }
    };
    window.addEventListener('glassium-media-focus', onMediaFocus);
    return () => window.removeEventListener('glassium-media-focus', onMediaFocus);
  }, []);

  useEffect(() => {
    if (isPlayingCinema || activeTab === 'youtube') {
      window.dispatchEvent(
        new CustomEvent('glassium-media-focus', { detail: { source: 'entertainment' } })
      );
    }
  }, [isPlayingCinema, activeTab]);

  // Debounced live Multi-Source search fetch with AbortController race protection
  // Never auto-overwrites hero selection on search; clears stale results on empty/error!
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setOnlineSearchResults([]);
      setSearchError(null);
      setIsSearchingOnline(false);
      return;
    }

    const cacheKey = q.toLowerCase();
    const cached = cachedSearchQueries.get(cacheKey);
    const cacheTtl = cached && cached.items.length === 0 ? SEARCH_EMPTY_CACHE_TTL_MS : SEARCH_CACHE_TTL_MS;
    const isCacheFresh = Boolean(cached && Date.now() - cached.cachedAt < cacheTtl);
    if (cached && isCacheFresh && searchRetryNonce === 0) {
      setOnlineSearchResults(cached.items);
      setSearchError(null);
      setIsSearchingOnline(false);
      return;
    }
    if (cached && (!isCacheFresh || searchRetryNonce > 0)) {
      cachedSearchQueries.delete(cacheKey);
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsSearchingOnline(true);
      setSearchError(null);
      try {
        const res = await backendFetch(`/api/entertainment/search?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (!res.ok) {
          setOnlineSearchResults([]);
          setSearchError(
            isJa
              ? `検索サーバーからエラー応答がありました (HTTP ${res.status})`
              : `Search server returned an error (HTTP ${res.status})`
          );
          return;
        }
        const data = (await res.json()) as { results?: MediaItem[] };
        if (controller.signal.aborted) return;
        const normalized = Array.isArray(data.results) ? data.results.map(normalizeMediaItem) : [];
        cachedSearchQueries.set(cacheKey, { items: normalized, cachedAt: Date.now() });
        setOnlineSearchResults(normalized);
        setSearchError(null);
      } catch (err: unknown) {
        if ((err as Error)?.name === 'AbortError' || controller.signal.aborted) return;
        setOnlineSearchResults([]);
        setSearchError(
          isJa
            ? '検索サーバーに接続できませんでした（通信エラー）。ローカルカタログのみ表示しています。'
            : 'Could not connect to search server (network error). Showing local catalog matches only.'
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsSearchingOnline(false);
        }
      }
    }, 280);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, searchRetryNonce, isJa]);

  // Fetch TV episodes count when selected media changes (cached)
  useEffect(() => {
    const tmdbId = selectedMedia?.tmdbId;
    if (selectedMedia && selectedMedia.type !== 'movie' && tmdbId) {
      if (cachedTvEpisodeCounts.has(tmdbId)) {
        const epCount = cachedTvEpisodeCounts.get(tmdbId)!;
        setSelectedMedia((prev) =>
          prev && prev.episodesCount !== epCount ? { ...prev, episodesCount: epCount } : prev
        );
        return;
      }
      const controller = new AbortController();
      backendFetch(`/api/entertainment/tv?id=${tmdbId}`, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.episodesCount && Number(data.episodesCount) > 0) {
            cachedTvEpisodeCounts.set(tmdbId, Number(data.episodesCount));
            setSelectedMedia((prev) =>
              prev && prev.tmdbId === tmdbId ? { ...prev, episodesCount: Number(data.episodesCount) } : prev
            );
          }
        })
        .catch(() => {});
      return () => controller.abort();
    }
  }, [selectedMedia?.id, selectedMedia?.tmdbId, selectedMedia?.type]); // eslint-disable-line react-hooks/exhaustive-deps

  // Filter media based on tab, genre, and search
  // IMPORTANT: Genre filter is disabled while searchQuery is active so search results are never wiped out!
  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const basePool = [...CURATED_MEDIA_CATALOG.map(normalizeMediaItem), ...mappleMovies.map(normalizeMediaItem)];
    const localMatching = basePool.filter((m) => {
      if (!q) return true;
      return (
        (m.title || '').toLowerCase().includes(q) ||
        (m.originalTitle || '').toLowerCase().includes(q) ||
        (m.description || '').toLowerCase().includes(q) ||
        (m.genre || []).some((g) => g.toLowerCase().includes(q))
      );
    });

    let list = q ? [...onlineSearchResults, ...localMatching] : basePool;
    const seen = new Set<string>();
    list = list.filter((m) => {
      const key = m.tmdbId ? `tmdb-${m.type}-${m.tmdbId}` : m.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    if (!q) {
      if (activeTab === 'movies') {
        list = list.filter((m) => m.type === 'movie' || m.type === 'series');
      } else if (activeTab === 'anime') {
        list = list.filter((m) => m.type === 'anime');
      }
      if (selectedGenre !== 'All') {
        list = list.filter((m) => (m.genre || []).some((g) => g.includes(selectedGenre)));
      }
    }

    return list;
  }, [onlineSearchResults, mappleMovies, activeTab, selectedGenre, searchQuery]);

  const displayedCatalog = useMemo(
    () => filteredCatalog.slice(0, visibleCardCount),
    [filteredCatalog, visibleCardCount]
  );

  const selectedMediaPlayable = useMemo(() => hasPlayableSource(selectedMedia), [selectedMedia]);

  // Compute embed URL cleanly (direct YouTube embed when provider === 'youtube' & youtubeId exists;
  // otherwise backend /api/entertainment/player or video-proxy). Never emits empty ID params for unplayable items!
  const currentEmbedInfo = useMemo<{
    url: string;
    kind: 'none' | 'direct-youtube' | 'video' | 'backend-player';
  }>(() => {
    if (!selectedMedia || !selectedMediaPlayable) {
      return { url: '', kind: 'none' };
    }

    // Direct YouTube trailer embed works even without backend /api/entertainment/player
    if (provider === 'youtube' && selectedMedia.youtubeId) {
      return {
        url: `https://www.youtube-nocookie.com/embed/${selectedMedia.youtubeId}?autoplay=1&rel=0&modestbranding=1`,
        kind: 'direct-youtube',
      };
    }

    if (
      selectedMedia.embedUrl &&
      /youtube(?:-nocookie)?\.com\/embed\//i.test(selectedMedia.embedUrl) &&
      !selectedMedia.tmdbId &&
      !selectedMedia.imdbId
    ) {
      return { url: selectedMedia.embedUrl, kind: 'direct-youtube' };
    }

    if (
      selectedMedia.embedUrl &&
      /\.(m4v|mp4|webm)(\?|$)/i.test(selectedMedia.embedUrl) &&
      !selectedMedia.tmdbId &&
      !selectedMedia.imdbId
    ) {
      const videoProxyUrl = selectedMedia.embedUrl.includes('/api/entertainment/video-proxy')
        ? resolveBackendUrl(selectedMedia.embedUrl)
        : resolveBackendUrl(`/api/entertainment/video-proxy?url=${encodeURIComponent(selectedMedia.embedUrl)}`);
      return { url: videoProxyUrl, kind: 'video' };
    }

    const params = new URLSearchParams();
    if (selectedMedia.tmdbId) params.set('tmdbId', String(selectedMedia.tmdbId));
    if (selectedMedia.imdbId) params.set('imdbId', selectedMedia.imdbId);
    params.set('type', selectedMedia.type);
    params.set('ep', String(currentEpisode || 1));
    params.set('title', selectedMedia.title);
    params.set('originalTitle', selectedMedia.originalTitle || selectedMedia.title);
    params.set('provider', provider);
    if (selectedMedia.youtubeId) params.set('ytId', selectedMedia.youtubeId);

    return {
      url: resolveBackendUrl(`/api/entertainment/player?${params.toString()}`),
      kind: 'backend-player',
    };
  }, [selectedMedia, selectedMediaPlayable, provider, currentEpisode]);

  // Non-blocking preflight check: catches confirmed 404/5xx without blocking CORS-restricted playable
  // streams or double-downloading full stream bodies on GET fallback.
  useEffect(() => {
    if (!isPlayingCinema) {
      setPlaybackStatus('idle');
      setPlaybackErrorMsg(null);
      setPlaybackNotice(null);
      return;
    }

    if (!selectedMedia || !selectedMediaPlayable || currentEmbedInfo.kind === 'none') {
      setPlaybackStatus('error');
      setPlaybackNotice(null);
      setPlaybackErrorMsg(
        isJa
          ? 'この作品には再生用ID（TMDB / IMDb / YouTube）が登録されていないため再生できません。'
          : 'Cannot play: no TMDB, IMDb, or YouTube playback ID is available for this title.'
      );
      return;
    }

    if (currentEmbedInfo.kind === 'direct-youtube') {
      setPlaybackStatus('ready');
      setPlaybackErrorMsg(null);
      setPlaybackNotice(null);
      return;
    }

    const effectController = new AbortController();
    const bodyAbortController = new AbortController();
    const onEffectAbort = () => bodyAbortController.abort();
    effectController.signal.addEventListener('abort', onEffectAbort);

    setPlaybackStatus('loading');
    setPlaybackErrorMsg(null);
    setPlaybackNotice(null);

    (async () => {
      try {
        const timeoutSignal = AbortSignal.timeout(4500);
        const headSignal =
          typeof AbortSignal.any === 'function'
            ? AbortSignal.any([effectController.signal, timeoutSignal])
            : effectController.signal;

        let res = await fetch(currentEmbedInfo.url, {
          method: 'HEAD',
          signal: headSignal,
        });
        if (effectController.signal.aborted) return;

        if (res.status === 405) {
          // For direct video streams, avoid double-downloading via GET; let <video> handle playback & onError
          if (currentEmbedInfo.kind === 'video') {
            setPlaybackStatus('ready');
            setPlaybackErrorMsg(null);
            return;
          }
          const getTimeout = AbortSignal.timeout(4500);
          const getSignal =
            typeof AbortSignal.any === 'function'
              ? AbortSignal.any([bodyAbortController.signal, getTimeout])
              : bodyAbortController.signal;
          res = await fetch(currentEmbedInfo.url, {
            method: 'GET',
            headers: { Range: 'bytes=0-0' },
            signal: getSignal,
          });
          // Capture status then immediately abort/cancel response body so the stream is never downloaded twice
          const getOk = res.ok || res.status === 206;
          const getStatus = res.status;
          try {
            await res.body?.cancel();
          } catch {
            // ignore cancel error
          }
          bodyAbortController.abort();
          if (effectController.signal.aborted) return;
          if (!getOk && (getStatus === 404 || getStatus >= 500)) {
            setPlaybackStatus('error');
            setPlaybackErrorMsg(
              getStatus === 404
                ? isJa
                  ? '再生できませんでした（バックエンドのプレイヤーAPIが未対応 / 404）。YouTube公式予告編または別のサーバーをお試しください。'
                  : 'Playback failed (backend player endpoint returned 404 / not available). Try the YouTube trailer or switch server.'
                : isJa
                ? `再生ストリームの取得に失敗しました (HTTP ${getStatus})。サーバー切替または再試行してください。`
                : `Failed to load playback stream (HTTP ${getStatus}). Try switching servers or retrying.`
            );
            return;
          }
          setPlaybackStatus('ready');
          setPlaybackErrorMsg(null);
          return;
        }

        if (!res.ok && (res.status === 404 || res.status >= 500)) {
          setPlaybackStatus('error');
          setPlaybackErrorMsg(
            res.status === 404
              ? isJa
                ? '再生できませんでした（バックエンドのプレイヤーAPIが未対応 / 404）。YouTube公式予告編または別のサーバーをお試しください。'
                : 'Playback failed (backend player endpoint returned 404 / not available). Try the YouTube trailer or switch server.'
              : isJa
              ? `再生ストリームの取得に失敗しました (HTTP ${res.status})。サーバー切替または再試行してください。`
              : `Failed to load playback stream (HTTP ${res.status}). Try switching servers or retrying.`
          );
          return;
        }

        setPlaybackStatus('ready');
        setPlaybackErrorMsg(null);
      } catch {
        if (effectController.signal.aborted) return;
        // Preflight fetch can fail due to CORS even when iframe/<video> playback works.
        // Proceed directly to player mount instead of blocking playable titles.
        setPlaybackStatus('ready');
        setPlaybackErrorMsg(null);
        setPlaybackNotice(
          isJa
            ? '事前確認がCORS等で制限されたため、プレイヤーを直接試行しています。映らない場合は上部からサーバー切替またはYouTube予告編をお試しください。'
            : 'Preflight skipped due to CORS/network policy — attempting direct playback. Switch servers above or try the YouTube trailer if it does not load.'
        );
      }
    })();

    return () => {
      effectController.signal.removeEventListener('abort', onEffectAbort);
      effectController.abort();
      bodyAbortController.abort();
    };
  }, [isPlayingCinema, selectedMedia, selectedMediaPlayable, currentEmbedInfo, playbackRetryNonce, isJa]);

  const parseYoutubeInput = (raw: string): string | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
    const vMatch = trimmed.match(/(?:v=|\/embed\/|\/shorts\/|youtu\.be\/|\/v\/)([a-zA-Z0-9_-]{11})/i);
    return vMatch ? vMatch[1] : null;
  };

  const handlePlayCustomYoutube = () => {
    const trimmed = customYoutubeUrl.trim();
    if (!trimmed) {
      setYoutubeUrlError(
        isJa
          ? 'YouTube の動画 URL または 11 文字の動画 ID を入力してください。'
          : 'Please enter a YouTube URL or 11-character video ID.'
      );
      return;
    }
    const parsed = parseYoutubeInput(trimmed);
    if (parsed) {
      setActiveYoutubeId(parsed);
      setActiveYoutubeDirectUrl(null);
      setYoutubeUrlError(null);
      setCustomYoutubeUrl('');
    } else {
      setYoutubeUrlError(
        isJa
          ? 'URL または動画 ID を認識できませんでした（例: https://youtu.be/W3_n7wE4vY4 または 11文字のID）。'
          : 'Could not parse YouTube URL or Video ID (e.g. https://youtu.be/W3_n7wE4vY4 or 11-char ID).'
      );
    }
  };

  const handleYoutubeSearch = useCallback(async () => {
    const q = ytSearchQuery.trim();
    if (!q) {
      setYtSearchResults([]);
      setYtSearchError(null);
      setYtSearchExecuted(false);
      return;
    }

    if (ytSearchAbortRef.current) {
      ytSearchAbortRef.current.abort();
    }
    const controller = new AbortController();
    ytSearchAbortRef.current = controller;

    setIsSearchingYoutube(true);
    setYtSearchError(null);
    setYtSearchExecuted(true);

    try {
      const res = await backendFetch(`/api/youtube/search?q=${encodeURIComponent(q)}`, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (!res.ok) {
        setYtSearchResults([]);
        setYtSearchError(
          isJa
            ? `YouTube検索APIに接続できませんでした (HTTP ${res.status})。下のおすすめ（固定リスト）またはURL貼り付けをご利用ください。`
            : `YouTube search API unavailable (HTTP ${res.status}). Showing curated fixed list below; URL paste still works.`
        );
        return;
      }
      const data = (await res.json()) as {
        items?: Array<{
          videoId?: string;
          id?: string;
          title?: string;
          author?: string;
          channelTitle?: string;
          thumbnail?: string;
          thumbnailUrl?: string;
          views?: number;
          directVideoUrl?: string;
          previewUrl?: string;
          source?: string;
        }>;
      };
      if (controller.signal.aborted) return;
      const items: YouTubeVideoItem[] = (data.items || [])
        .filter((it) => Boolean(it.videoId || it.id || it.directVideoUrl || it.previewUrl))
        .map((it, idx) => {
          const vid = String(it.videoId || it.id || `yt-res-${idx}`);
          return {
            id: vid,
            title: String(it.title || 'YouTube Video'),
            channelTitle: String(it.author || it.channelTitle || 'YouTube'),
            thumbnailUrl: normalizeMediaImageUrl(
              it.thumbnail || it.thumbnailUrl || (vid.length === 11 ? `https://i.ytimg.com/vi/${vid}/hqdefault.jpg` : ''),
              'backdrop'
            ),
            views: formatViewCount(it.views, true),
            viewsEn: formatViewCount(it.views, false),
            category: 'search',
            directVideoUrl: it.directVideoUrl || it.previewUrl || undefined,
            source: it.source,
          };
        });

      setYtSearchResults(items);
      if (items.length === 0) {
        setYtSearchError(
          isJa
            ? `「${q}」に一致する動画は見つかりませんでした。おすすめ（固定リスト）を表示しています。`
            : `No videos found for "${q}". Showing curated fixed list below.`
        );
      }
    } catch (err: unknown) {
      if ((err as Error)?.name === 'AbortError' || controller.signal.aborted) return;
      setYtSearchResults([]);
      setYtSearchError(
        isJa
          ? 'YouTube検索サーバーへ接続できませんでした（通信エラー）。おすすめ（固定リスト）またはURL貼り付けをご利用ください。'
          : 'Could not reach YouTube search server. Showing curated fixed list below; URL paste still works.'
      );
    } finally {
      if (!controller.signal.aborted) {
        setIsSearchingYoutube(false);
      }
    }
  }, [ytSearchQuery, isJa]);

  useEffect(() => {
    return () => {
      ytSearchAbortRef.current?.abort();
    };
  }, []);

  const entTabs: Array<{ id: EntertainmentTab; icon: string; label: string }> = [
    { id: 'movies', icon: 'Film', label: isJa ? '映画・ドラマ' : 'Movies & TV' },
    { id: 'anime', icon: 'Sparkles', label: isJa ? 'アニメ' : 'Anime' },
    { id: 'youtube', icon: 'Play', label: 'YouTube' },
  ];

  const activeEntMeta = entTabs.find((t) => t.id === activeTab) || entTabs[0];
  const { dockMode, setDockMode } = useWindowMorphDock({
    subtitle: activeEntMeta.label,
    pillQuickActions: [
      {
        id: 'ent-q-movies',
        label: isJa ? '映画・ドラマ' : 'Movies',
        icon: 'Film',
        active: activeTab === 'movies',
        onClick: () => {
          setActiveTab('movies');
          setIsPlayingCinema(false);
        },
      },
      {
        id: 'ent-q-youtube',
        label: 'YouTube',
        icon: 'Play',
        active: activeTab === 'youtube',
        onClick: () => setActiveTab('youtube'),
      },
    ],
    items: entTabs.map((tab) => ({
      id: `ent-tab-${tab.id}`,
      label: tab.label,
      icon: tab.icon,
      active: activeTab === tab.id,
      onClick: () => {
        setActiveTab(tab.id);
        if (tab.id === 'movies' || tab.id === 'anime') setIsPlayingCinema(false);
      },
    })),
  });

  // Auto-morph to Left Frosted Side Dock during cinema playback
  useEffect(() => {
    if (isPlayingCinema) {
      setDockMode('left');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlayingCinema]);

  const handleSelectAndPlayCard = (item: MediaItem) => {
    const normalized = normalizeMediaItem(item);
    setSelectedMedia(normalized);
    setCurrentEpisode(1);
    if (hasPlayableSource(normalized)) {
      setIsPlayingCinema(true);
    } else {
      setIsPlayingCinema(false);
    }
  };

  return (
    <div
      className={`h-full w-full flex flex-col select-none overflow-hidden font-sans relative ${
        isLight ? 'bg-slate-100 text-slate-900' : 'bg-[#0b0f19] text-white'
      }`}
    >
      {/* Clean Top Header */}
      <header className="mx-3 mt-2.5 mb-1.5 os-floating-glass-bar rounded-[16px] px-4 py-2 flex items-center justify-between gap-3 shrink-0 z-20">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-rose-600 via-purple-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-rose-900/30 shrink-0 text-white">
            <Icon name="Film" size={16} fluent={false} />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-bold tracking-tight truncate">
              Glassium Entertainment
            </h1>
            <p className="text-[10px] opacity-55 -mt-0.5 truncate">
              {isJa ? '映画・ドラマ · アニメ · YouTube' : 'Movies & TV · Anime · YouTube'}
            </p>
          </div>
        </div>

        {/* Right: Provider Switcher + Left Dock Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <label className="text-[11px] opacity-60 hidden sm:inline">
            {isJa ? 'サーバー:' : 'Server:'}
          </label>
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value as StreamingProvider)}
            className="os-glass-input text-xs font-semibold rounded-xl px-2.5 py-1.5 outline-none cursor-pointer"
          >
            {(Object.keys(PROVIDER_METADATA) as StreamingProvider[]).map((provKey) => (
              <option
                key={provKey}
                value={provKey}
                className={isLight ? 'bg-white text-slate-900' : 'bg-zinc-900 text-white'}
              >
                {isJa ? PROVIDER_METADATA[provKey].name : PROVIDER_METADATA[provKey].nameEn}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setDockMode(dockMode === 'pill' ? 'left' : 'pill')}
            className="w-8 h-8 rounded-xl os-glass-btn flex items-center justify-center cursor-pointer overflow-hidden"
            title={
              dockMode === 'left'
                ? isJa
                  ? '上部ピルへ戻す'
                  : 'Return to Top Pill'
                : isJa
                ? '左サイドドックへ展開'
                : 'Open Left Side Dock'
            }
          >
            <Icon name={dockMode === 'left' ? 'Maximize2' : 'LayoutGrid'} size={15} fluent={false} />
          </button>
        </div>
      </header>

      {/* ===================================================================
          MAIN CONTENT AREA
         =================================================================== */}
      <div className={`flex-1 flex flex-col min-h-0 relative overflow-hidden ${dockMode === 'left' ? 'pl-16' : ''}`}>
        {/* TAB 1 & 2: MOVIES & ANIME */}
        {(activeTab === 'movies' || activeTab === 'anime') && (
          <div className={`flex-1 flex flex-col min-h-0 overflow-y-auto ${dockMode === 'pill' ? 'pb-24' : 'pb-8'}`}>
            {/* HERO BANNER / ACTIVE CINEMA PLAYER */}
            {selectedMedia && (
              <div
                className={`relative transition-all duration-300 ${
                  theaterMode
                    ? 'h-[480px] sm:h-[580px] bg-black'
                    : isPlayingCinema
                    ? 'h-[360px] sm:h-[440px] bg-black'
                    : 'min-h-[260px] sm:min-h-[310px]'
                } overflow-hidden shrink-0 border-b border-white/10`}
              >
                {isPlayingCinema ? (
                  <div className="relative w-full h-full bg-black">
                    {playbackStatus === 'loading' ? (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-3 px-6 text-center bg-zinc-950 text-white">
                        <Icon name="Loader2" size={28} fluent={false} className="animate-spin text-rose-400" />
                        <p className="text-sm font-semibold">
                          {isJa ? '再生ストリームを確認中...' : 'Checking playback stream...'}
                        </p>
                        <p className="text-xs text-white/55">
                          {selectedMedia.title} · {isJa ? PROVIDER_METADATA[provider].name : PROVIDER_METADATA[provider].nameEn}
                        </p>
                      </div>
                    ) : playbackStatus === 'error' ? (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-3.5 px-6 pt-12 pb-6 text-center bg-gradient-to-br from-zinc-950 via-slate-950 to-rose-950/40 text-white">
                        <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-300">
                          <Icon name="AlertCircle" size={24} fluent={false} />
                        </div>
                        <div className="space-y-1 max-w-md">
                          <h3 className="text-sm sm:text-base font-bold text-white">
                            {isJa ? '再生できませんでした' : 'Playback Unavailable'}
                          </h3>
                          <p className="text-xs text-white/75 leading-relaxed">
                            {playbackErrorMsg ||
                              (isJa
                                ? 'ストリーミングサーバーから映像を取得できませんでした。'
                                : 'Unable to load stream from playback server.')}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => setPlaybackRetryNonce((n) => n + 1)}
                            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                          >
                            <Icon name="RefreshCw" size={14} fluent={false} />
                            <span>{isJa ? '再試行' : 'Retry'}</span>
                          </button>
                          {selectedMedia.youtubeId && provider !== 'youtube' && (
                            <button
                              type="button"
                              onClick={() => setProvider('youtube')}
                              className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                            >
                              <Icon name="Play" size={14} fluent={false} />
                              <span>{isJa ? 'YouTube公式予告編で再生' : 'Watch YouTube Trailer'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setIsPlayingCinema(false);
                              setTheaterMode(false);
                            }}
                            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white/85 text-xs font-semibold transition cursor-pointer"
                          >
                            {isJa ? '閉じる' : 'Close'}
                          </button>
                        </div>
                      </div>
                    ) : currentEmbedInfo.kind === 'video' ? (
                      <video
                        key={`${currentEmbedInfo.url}-${playbackRetryNonce}`}
                        src={currentEmbedInfo.url}
                        controls
                        autoPlay
                        onError={() => {
                          setPlaybackStatus('error');
                          setPlaybackErrorMsg(
                            isJa
                              ? '動画ファイルの再生に失敗しました（非対応形式またはサーバー応答エラー）。'
                              : 'Video playback failed (unsupported format or stream error).'
                          );
                        }}
                        className="w-full h-full object-contain bg-black"
                      />
                    ) : (
                      <iframe
                        key={`${selectedMedia.id}-${provider}-${currentEpisode}-${playbackRetryNonce}`}
                        src={currentEmbedInfo.url}
                        title={selectedMedia.title}
                        className="w-full h-full border-0"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                        allowFullScreen
                      />
                    )}
                    {playbackStatus === 'ready' && playbackNotice && (
                      <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex justify-center">
                        <div className="pointer-events-auto flex items-center gap-2 rounded-xl bg-black/80 backdrop-blur-md border border-amber-400/35 px-3 py-1.5 text-[11px] text-amber-100 max-w-xl shadow-lg">
                          <Icon name="Info" size={13} fluent={false} className="text-amber-300 shrink-0" />
                          <span className="truncate">{playbackNotice}</span>
                          <button
                            type="button"
                            onClick={() => setPlaybackNotice(null)}
                            className="p-0.5 rounded text-white/65 hover:text-white cursor-pointer shrink-0"
                            aria-label={isJa ? '閉じる' : 'Dismiss'}
                          >
                            <Icon name="X" size={12} fluent={false} />
                          </button>
                        </div>
                      </div>
                    )}
                    {/* Floating Controls & 1-Click Server Switcher over video */}
                    <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 z-10 pointer-events-none">
                      <div className="flex items-center gap-1 bg-black/80 backdrop-blur-md p-1 rounded-full border border-white/20 pointer-events-auto overflow-x-auto max-w-full">
                        {(Object.keys(PROVIDER_METADATA) as StreamingProvider[]).map((provKey) => (
                          <button
                            key={provKey}
                            type="button"
                            onClick={() => setProvider(provKey)}
                            className={`px-2.5 py-1 rounded-full text-[10px] font-bold transition whitespace-nowrap cursor-pointer ${
                              provider === provKey
                                ? 'bg-rose-600 text-white shadow'
                                : 'text-white/70 hover:text-white hover:bg-white/15'
                            }`}
                          >
                            {isJa ? PROVIDER_METADATA[provKey].name : PROVIDER_METADATA[provKey].nameEn}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-1.5 pointer-events-auto ml-auto">
                        <button
                          type="button"
                          onClick={() => setTheaterMode(!theaterMode)}
                          className="w-8 h-8 rounded-full bg-black/80 backdrop-blur-md hover:bg-white/20 flex items-center justify-center text-white border border-white/20 transition cursor-pointer"
                          title={theaterMode ? (isJa ? '通常サイズ' : 'Standard Size') : (isJa ? 'シアターモード' : 'Theater Mode')}
                        >
                          <Icon name={theaterMode ? 'Minimize2' : 'Maximize2'} size={14} fluent={false} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsPlayingCinema(false);
                            setTheaterMode(false);
                          }}
                          className="w-8 h-8 rounded-full bg-black/80 backdrop-blur-md hover:bg-rose-500/80 flex items-center justify-center text-white border border-white/20 transition cursor-pointer"
                          title={isJa ? '閉じる' : 'Close'}
                        >
                          <Icon name="X" size={14} fluent={false} />
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    {(() => {
                      const primaryHeroSrc = normalizeMediaImageUrl(selectedMedia.backdropUrl, 'backdrop');
                      const fallbackHeroSrc = normalizeMediaImageUrl(selectedMedia.posterUrl, 'poster');
                      const resolvedHeroSrc = heroUsePosterFallback ? fallbackHeroSrc : primaryHeroSrc || fallbackHeroSrc;

                      if (heroImgFailed || !resolvedHeroSrc) {
                        return (
                          <div
                            aria-hidden="true"
                            className="absolute inset-0 bg-gradient-to-br from-slate-900 via-indigo-950/70 to-rose-950/60"
                          />
                        );
                      }
                      return (
                        <img
                          src={resolvedHeroSrc}
                          alt={selectedMedia.title}
                          decoding="async"
                          onError={() => {
                            if (!heroUsePosterFallback && fallbackHeroSrc && fallbackHeroSrc !== resolvedHeroSrc) {
                              setHeroUsePosterFallback(true);
                            } else {
                              setHeroImgFailed(true);
                            }
                          }}
                          className="absolute inset-0 w-full h-full object-cover object-top opacity-40"
                        />
                      );
                    })()}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0b0f19] via-[#0b0f19]/75 to-transparent" />
                    <div className="absolute inset-0 bg-gradient-to-r from-[#0b0f19] via-transparent to-transparent" />

                    <div className="relative z-10 h-full max-w-5xl mx-auto px-6 py-6 flex flex-col justify-end">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold mb-2">
                        <span
                          className={`px-2 py-0.5 rounded-full border ${PROVIDER_METADATA[provider].color}`}
                        >
                          {isJa ? PROVIDER_METADATA[provider].name : PROVIDER_METADATA[provider].nameEn}
                        </span>
                        <span className="text-white/75">· {isJa ? `${selectedMedia.year}年` : selectedMedia.year}</span>
                        <span className="flex items-center gap-0.5 text-amber-400 font-bold">
                          ★ {selectedMedia.rating}
                        </span>
                        {selectedMedia.episodesCount && (
                          <span className="text-white/65">
                            · {isJa ? `全${selectedMedia.episodesCount}話` : `${selectedMedia.episodesCount} eps`}
                          </span>
                        )}
                      </div>

                      <h2 className="text-2xl sm:text-3xl font-extrabold text-white mb-2 leading-tight">
                        {!isJa && selectedMedia.originalTitle ? selectedMedia.originalTitle : selectedMedia.title}
                      </h2>
                      {selectedMedia.originalTitle && isJa && selectedMedia.originalTitle !== selectedMedia.title && (
                        <p className="text-xs text-white/55 -mt-1 mb-2 font-mono">
                          {selectedMedia.originalTitle}
                        </p>
                      )}

                      <p className="text-xs sm:text-sm text-white/80 max-w-2xl line-clamp-2 sm:line-clamp-3 mb-3 leading-relaxed">
                        {selectedMedia.description}
                      </p>

                      {/* Full Episode Selector (supports ALL episodes, not capped at 12!) */}
                      {Boolean(selectedMedia.episodesCount && selectedMedia.episodesCount > 1) && (
                        <div className="flex flex-wrap items-center gap-2 py-1 mb-3 max-w-2xl">
                          <span className="text-[11px] text-white/70 font-semibold shrink-0">
                            {isJa ? 'エピソード:' : 'Episode:'}
                          </span>
                          <select
                            value={currentEpisode}
                            onChange={(e) => {
                              const ep = Number(e.target.value) || 1;
                              setCurrentEpisode(ep);
                            }}
                            aria-label={isJa ? 'エピソード選択' : 'Select episode'}
                            className="bg-black/60 border border-white/20 rounded-lg px-2.5 py-1 text-xs font-bold text-white outline-none cursor-pointer"
                          >
                            {Array.from({ length: selectedMedia.episodesCount || 1 }, (_, i) => i + 1).map((ep) => (
                              <option key={ep} value={ep} className="bg-zinc-900 text-white">
                                {isJa ? `第${ep}話` : `Episode ${ep}`}
                              </option>
                            ))}
                          </select>
                          <div className="flex items-center gap-1 overflow-x-auto max-w-full">
                            {(() => {
                              const total = selectedMedia.episodesCount || 1;
                              const start = Math.max(1, Math.min(currentEpisode - 2, total - 5));
                              const end = Math.min(total, start + 5);
                              const nums: number[] = [];
                              for (let n = start; n <= end; n += 1) nums.push(n);
                              return nums.map((ep) => (
                                <button
                                  key={ep}
                                  type="button"
                                  disabled={!selectedMediaPlayable}
                                  onClick={() => {
                                    setCurrentEpisode(ep);
                                    if (selectedMediaPlayable) setIsPlayingCinema(true);
                                  }}
                                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold shrink-0 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                    currentEpisode === ep
                                      ? 'bg-rose-500 text-white shadow-sm'
                                      : 'bg-white/10 text-white/75 hover:bg-white/20 hover:text-white'
                                  }`}
                                >
                                  {isJa ? `第${ep}話` : `Ep ${ep}`}
                                </button>
                              ));
                            })()}
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          disabled={!selectedMediaPlayable}
                          onClick={() => {
                            if (selectedMediaPlayable) setIsPlayingCinema(true);
                          }}
                          className={`px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-2 transition ${
                            selectedMediaPlayable
                              ? 'bg-gradient-to-r from-rose-600 to-purple-600 hover:from-rose-500 hover:to-purple-500 text-white shadow-lg shadow-rose-900/40 active:scale-95 cursor-pointer'
                              : 'bg-white/10 text-white/45 border border-white/10 cursor-not-allowed'
                          }`}
                        >
                          <Icon name="Play" size={16} fluent={false} />
                          <span>
                            {selectedMediaPlayable
                              ? isJa
                                ? `今すぐ再生 (${PROVIDER_METADATA[provider].name})`
                                : `Play Now (${PROVIDER_METADATA[provider].nameEn})`
                              : isJa
                              ? '再生ID未登録のため再生不可'
                              : 'No Playback ID Available'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => toggleWatchlist(selectedMedia.id, e)}
                          className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                            isWatchlisted(selectedMedia.id)
                              ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                              : 'bg-white/10 hover:bg-white/15 text-white/85 border-white/15'
                          }`}
                        >
                          <Icon name={isWatchlisted(selectedMedia.id) ? 'Check' : 'Bookmark'} size={15} fluent={false} />
                          <span>{isWatchlisted(selectedMedia.id) ? (isJa ? '保存済み' : 'Saved') : (isJa ? 'マイリスト' : 'Watchlist')}</span>
                        </button>
                        {!selectedMediaPlayable && (
                          <span className="text-[11px] text-amber-300/90">
                            {isJa
                              ? '※ TMDB / IMDb / YouTube ID が見つからないため再生できません'
                              : '* Missing TMDB / IMDb / YouTube ID'}
                          </span>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* FILTER & SEARCH BAR */}
            <div className="px-6 py-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 border-b border-white/5">
              {/* Search */}
              <div className="relative flex-1 max-w-md">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-white/45 pointer-events-none flex items-center">
                  <Icon name="Search" size={15} fluent={false} />
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchRetryNonce(0);
                  }}
                  placeholder={isJa ? '映画・ドラマ・アニメ名で検索...' : 'Search movies, TV shows & anime...'}
                  className="w-full bg-white/5 border border-white/10 rounded-xl pl-9 pr-8 py-2 text-xs text-white placeholder-white/45 focus:outline-none focus:border-rose-500/60 focus:bg-white/10 transition"
                />
                {isSearchingOnline && (
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-rose-400 flex items-center">
                    <Icon name="Loader2" size={14} fluent={false} className="animate-spin" />
                  </span>
                )}
                {!isSearchingOnline && searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/50 hover:text-white transition cursor-pointer"
                    title={isJa ? '検索をクリア' : 'Clear search'}
                  >
                    <Icon name="X" size={14} fluent={false} />
                  </button>
                )}
              </div>

              {/* Genre Pills (explicitly disabled while searching so search results are never hidden) */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
                {searchQuery.trim() && (
                  <span className="text-[10px] text-amber-300/90 bg-amber-500/15 border border-amber-400/30 rounded-lg px-2 py-1 whitespace-nowrap shrink-0">
                    {isJa ? '検索中はジャンル絞り込み解除' : 'Genre filter paused during search'}
                  </span>
                )}
                {[
                  { key: 'All', ja: 'すべて', en: 'All' },
                  { key: 'ファンタジー', ja: 'ファンタジー', en: 'Fantasy' },
                  { key: 'アクション', ja: 'アクション', en: 'Action' },
                  { key: 'SF', ja: 'SF', en: 'Sci-Fi' },
                  { key: 'ダークファンタジー', ja: 'ダークファンタジー', en: 'Dark Fantasy' },
                  { key: 'ドラマ', ja: 'ドラマ', en: 'Drama' },
                ].map((genre) => {
                  const isSearchActive = Boolean(searchQuery.trim());
                  return (
                    <button
                      key={genre.key}
                      type="button"
                      disabled={isSearchActive}
                      onClick={() => setSelectedGenre(genre.key)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition ${
                        isSearchActive
                          ? 'bg-white/5 text-white/30 cursor-not-allowed'
                          : selectedGenre === genre.key
                          ? 'bg-white text-black shadow cursor-pointer'
                          : 'bg-white/5 text-white/65 hover:text-white hover:bg-white/10 cursor-pointer'
                      }`}
                    >
                      {isJa ? genre.ja : genre.en}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* SEARCH ERROR BANNER */}
            {searchError && searchQuery.trim() && (
              <div className="mx-6 mt-4 px-4 py-2.5 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-200 text-xs flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Icon name="AlertCircle" size={15} fluent={false} className="shrink-0" />
                  <span>{searchError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSearchRetryNonce((n) => n + 1)}
                  className="px-2.5 py-1 rounded-lg bg-amber-500/25 hover:bg-amber-500/35 text-amber-100 font-bold text-[11px] cursor-pointer"
                >
                  {isJa ? '再検索' : 'Retry'}
                </button>
              </div>
            )}

            {/* CATALOG CARDS GRID */}
            <div className="p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <span className="w-1.5 h-4 rounded-full bg-rose-500" />
                  {searchQuery.trim()
                    ? isJa
                      ? `「${searchQuery.trim()}」の検索結果`
                      : `Search results for "${searchQuery.trim()}"`
                    : activeTab === 'anime'
                    ? isJa
                      ? '人気アニメ一覧'
                      : 'Popular Anime'
                    : isJa
                    ? '話題の映画・ドラマ'
                    : 'Trending Movies & Series'}
                  <span className="text-xs font-normal text-white/50">
                    ({isJa ? `${filteredCatalog.length}作品` : `${filteredCatalog.length} titles`})
                  </span>
                </h3>
              </div>

              {filteredCatalog.length === 0 && !isSearchingOnline ? (
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-6 py-12 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-white/10 mx-auto flex items-center justify-center text-white/60">
                    <Icon name="Search" size={22} fluent={false} />
                  </div>
                  <p className="text-sm font-bold text-white">
                    {searchQuery.trim()
                      ? isJa
                        ? `「${searchQuery.trim()}」に一致する作品が見つかりませんでした`
                        : `No titles found matching "${searchQuery.trim()}"`
                      : isJa
                      ? '該当する作品がありません'
                      : 'No matching titles'}
                  </p>
                  <p className="text-xs text-white/55">
                    {isJa
                      ? '別のキーワード（英語タイトル・別表記など）でお試しください。'
                      : 'Try another keyword or clear your filter.'}
                  </p>
                  {searchQuery.trim() ? (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          cachedSearchQueries.delete(searchQuery.trim().toLowerCase());
                          setSearchRetryNonce((n) => n + 1);
                        }}
                        className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white transition cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <Icon name="RefreshCw" size={13} fluent={false} />
                        <span>{isJa ? '再検索' : 'Retry Search'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition cursor-pointer"
                      >
                        {isJa ? '検索をクリア' : 'Clear search'}
                      </button>
                    </div>
                  ) : selectedGenre !== 'All' ? (
                    <button
                      type="button"
                      onClick={() => setSelectedGenre('All')}
                      className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition cursor-pointer"
                    >
                      {isJa ? 'ジャンルをすべてに戻す' : 'Reset genre filter'}
                    </button>
                  ) : null}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 items-start">
                  {displayedCatalog.map((item) => {
                    const displayTitle = !isJa && item.originalTitle ? item.originalTitle : item.title;
                    return (
                      <div
                        key={item.id}
                        onClick={() => handleSelectAndPlayCard(item)}
                        className={`group relative rounded-xl overflow-hidden bg-zinc-900 border transition-colors duration-150 cursor-pointer flex flex-col ${
                          selectedMedia?.id === item.id
                            ? 'border-rose-500 ring-1 ring-rose-500/60'
                            : 'border-white/10 hover:border-white/30'
                        }`}
                      >
                        <div className="aspect-[2/3] w-full shrink-0 relative overflow-hidden bg-zinc-800">
                          <MediaPoster
                            src={normalizeMediaImageUrl(item.posterUrl, 'poster')}
                            alt={displayTitle}
                            title={displayTitle}
                            year={item.year}
                            isJa={isJa}
                          />
                          <div className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity duration-150 flex items-center justify-center">
                            <div className="w-11 h-11 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-md">
                              <Icon name="Play" size={20} fluent={false} />
                            </div>
                          </div>
                          <div className="absolute top-2 right-2 bg-black/85 px-1.5 py-0.5 rounded text-[10px] font-bold text-amber-400 flex items-center gap-0.5">
                            ★ {item.rating}
                          </div>
                          <button
                            type="button"
                            onClick={(e) => toggleWatchlist(item.id, e)}
                            className="absolute top-2 left-2 w-7 h-7 rounded-full bg-black/85 flex items-center justify-center text-white/85 hover:text-amber-400 transition-colors cursor-pointer"
                            title={isWatchlisted(item.id) ? (isJa ? 'マイリストから削除' : 'Remove from watchlist') : (isJa ? 'マイリストに追加' : 'Add to watchlist')}
                          >
                            <Icon name={isWatchlisted(item.id) ? 'Check' : 'Bookmark'} size={13} fluent={false} />
                          </button>
                        </div>

                        <div className="p-2.5 min-h-[56px] flex flex-col justify-between bg-zinc-900">
                          <h4 className="text-xs font-bold text-white line-clamp-2 leading-snug group-hover:text-rose-400 transition-colors">
                            {displayTitle}
                          </h4>
                          <p className="text-[10px] text-white/55 truncate mt-1">
                            {item.year} · {(item.genre || []).slice(0, 2).join(' / ')}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {filteredCatalog.length > visibleCardCount && (
                <div className="mt-6 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setVisibleCardCount((c) => c + 18)}
                    className="px-5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white transition cursor-pointer"
                  >
                    {isJa ? `さらに表示 (${filteredCatalog.length - visibleCardCount}作品)` : `Load more (${filteredCatalog.length - visibleCardCount})`}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: YOUTUBE SEARCH & URL PLAYER (Shorts tab removed and unified here) */}
        {activeTab === 'youtube' && (
          <div className={`flex-1 flex flex-col min-h-0 overflow-y-auto p-4 sm:p-6 max-w-6xl mx-auto w-full ${dockMode === 'pill' ? 'pb-24' : 'pb-8'}`}>
            {/* Row 1: Real YouTube Search Bar (/api/youtube/search) */}
            <div className="mb-3 flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-white/45 pointer-events-none flex items-center">
                  <Icon name="Search" size={15} fluent={false} />
                </span>
                <input
                  type="text"
                  value={ytSearchQuery}
                  onChange={(e) => setYtSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void handleYoutubeSearch()}
                  placeholder={isJa ? 'YouTube動画をキーワード検索...' : 'Search YouTube videos by keyword...'}
                  className="w-full bg-white/5 border border-white/10 rounded-xl pl-9 pr-8 py-2.5 text-xs text-white placeholder-white/45 focus:outline-none focus:border-red-500/60 focus:bg-white/10 transition"
                />
                {ytSearchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setYtSearchQuery('');
                      setYtSearchResults([]);
                      setYtSearchError(null);
                      setYtSearchExecuted(false);
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/50 hover:text-white cursor-pointer"
                  >
                    <Icon name="X" size={14} fluent={false} />
                  </button>
                )}
              </div>
              <button
                type="button"
                disabled={isSearchingYoutube}
                onClick={() => void handleYoutubeSearch()}
                className="px-5 py-2.5 bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition active:scale-95 shadow cursor-pointer shrink-0"
              >
                <Icon name={isSearchingYoutube ? 'Loader2' : 'Search'} size={15} fluent={false} className={isSearchingYoutube ? 'animate-spin' : ''} />
                <span>{isJa ? '動画を検索' : 'Search'}</span>
              </button>
            </div>

            {/* Row 2: Direct URL / Video ID Paste Playback Bar (with explicit parse error display) */}
            <div className="mb-5 space-y-1.5">
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-white/45 pointer-events-none flex items-center">
                    <Icon name="Globe" size={15} fluent={false} />
                  </span>
                  <input
                    type="text"
                    value={customYoutubeUrl}
                    onChange={(e) => {
                      setCustomYoutubeUrl(e.target.value);
                      if (youtubeUrlError) setYoutubeUrlError(null);
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && handlePlayCustomYoutube()}
                    placeholder={isJa ? 'YouTube動画URLまたは11文字の動画IDを貼り付けて再生...' : 'Paste YouTube URL or 11-character Video ID to play...'}
                    className="w-full bg-white/5 border border-white/10 rounded-xl pl-9 pr-4 py-2 text-xs text-white placeholder-white/45 focus:outline-none focus:border-red-500/60 focus:bg-white/10 transition"
                  />
                </div>
                <button
                  type="button"
                  onClick={handlePlayCustomYoutube}
                  className="px-4 py-2 bg-white/10 hover:bg-white/20 border border-white/15 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0"
                >
                  <Icon name="Play" size={14} fluent={false} />
                  <span>{isJa ? 'URLで再生' : 'Play URL'}</span>
                </button>
              </div>
              {youtubeUrlError && (
                <p className="text-[11px] text-rose-300 flex items-center gap-1.5 px-1">
                  <Icon name="AlertCircle" size={13} fluent={false} className="shrink-0" />
                  <span>{youtubeUrlError}</span>
                </p>
              )}
            </div>

            {/* Active Video Player Screen */}
            <div className="aspect-video w-full rounded-2xl overflow-hidden bg-black border border-white/15 shadow-2xl mb-6 relative shrink-0">
              {activeYoutubeDirectUrl ? (
                <video
                  key={activeYoutubeDirectUrl}
                  src={activeYoutubeDirectUrl}
                  controls
                  autoPlay
                  className="w-full h-full object-contain bg-black"
                />
              ) : (
                <iframe
                  key={activeYoutubeId}
                  src={`https://www.youtube-nocookie.com/embed/${activeYoutubeId}?autoplay=1&rel=0&modestbranding=1`}
                  title="YouTube Video Player"
                  className="w-full h-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              )}
            </div>

            {/* Search Notice / Fallback Explanation */}
            {ytSearchError && (
              <div className="mb-4 px-4 py-2.5 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-200 text-xs flex items-center gap-2">
                <Icon name="Info" size={15} fluent={false} className="shrink-0" />
                <span>{ytSearchError}</span>
              </div>
            )}

            {/* Video List Header (explicitly marks fixed list vs live search results) */}
            {(() => {
              const showingLiveSearch = ytSearchExecuted && ytSearchResults.length > 0;
              const videosToRender = showingLiveSearch ? ytSearchResults : CURATED_YOUTUBE_VIDEOS;
              return (
                <>
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <span className="w-1.5 h-4 rounded-full bg-red-500" />
                      {showingLiveSearch
                        ? isJa
                          ? `YouTube検索結果「${ytSearchQuery.trim()}」(${videosToRender.length}件)`
                          : `YouTube Search Results for "${ytSearchQuery.trim()}" (${videosToRender.length})`
                        : isJa
                        ? 'おすすめ（固定リスト）'
                        : 'Recommended (Curated Fixed List)'}
                    </h3>
                    {!showingLiveSearch && (
                      <span className="text-[10px] font-semibold px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 text-white/70">
                        {isJa ? '固定キュレーションリスト · 上の検索欄から検索可能' : 'Curated Fixed List · Use search above'}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 items-start">
                    {videosToRender.map((vid) => (
                      <div
                        key={vid.id}
                        onClick={() => {
                          if (vid.directVideoUrl) {
                            setActiveYoutubeDirectUrl(vid.directVideoUrl);
                          } else {
                            setActiveYoutubeDirectUrl(null);
                            setActiveYoutubeId(vid.id);
                          }
                        }}
                        className={`group rounded-xl overflow-hidden bg-zinc-900 border transition cursor-pointer flex flex-col ${
                          !activeYoutubeDirectUrl && activeYoutubeId === vid.id
                            ? 'border-red-500 shadow-md shadow-red-950/40 ring-1 ring-red-500'
                            : 'border-white/10 hover:border-white/30'
                        }`}
                      >
                        <div className="aspect-video w-full shrink-0 relative overflow-hidden bg-zinc-800">
                          <MediaPoster
                            src={vid.thumbnailUrl}
                            alt={vid.title}
                            title={vid.title}
                            isJa={isJa}
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                          />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                            <div className="w-10 h-10 rounded-full bg-red-600 text-white flex items-center justify-center shadow">
                              <Icon name="Play" size={18} fluent={false} />
                            </div>
                          </div>
                        </div>
                        <div className="p-3">
                          <h4 className="text-xs font-bold text-white line-clamp-2 group-hover:text-red-400 transition">
                            {vid.title}
                          </h4>
                          <p className="text-[11px] text-white/55 mt-1 truncate">{vid.channelTitle}</p>
                          {(isJa ? vid.views : vid.viewsEn) && (
                            <p className="text-[10px] text-white/40 mt-0.5">{isJa ? vid.views : vid.viewsEn}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
}

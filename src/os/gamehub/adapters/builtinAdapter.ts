// -------------------------------------------------------------------------
// GlassiumOS GameHub Builtin Source Adapter (Step 12-2)
// Normalizes the existing local catalog (`src/os/apps/gameHubCatalog.ts`)
// into the unified multi-source entry contract without mutating source data.
// -------------------------------------------------------------------------

import { getMergedGameCatalog, type GameHubItem } from '../../apps/gameHubCatalog';
import type { GameSourceAdapter, NormalizedGameEntry } from '../types';

function mapBuiltinItem(item: GameHubItem): NormalizedGameEntry {
  const playMode: NormalizedGameEntry['playMode'] = item.nativeMode
    ? 'native'
    : item.htmlContent
    ? 'local-html'
    : 'iframe-url';

  return {
    uid: `builtin:${item.id}`,
    legacyId: item.id,
    sourceId: 'builtin',
    sourceGameId: item.id,
    builtinOrigin: item.source,
    title: item.title,
    titleJa: item.titleJa,
    slug: item.id.replace(/^(3kh0|fancade)-/, ''),
    category: item.category,
    rawCategory: item.category,
    thumbnailUrl: item.coverImage,
    embedUrl: item.url,
    mirrorUrls: item.mirrorUrls && item.mirrorUrls.length > 0 ? item.mirrorUrls : [item.url],
    playMode,
    status: item.isRecommended ? 'popular' : null,
    engineType: item.engineType,
    shortDescription: item.shortDescription,
    shortDescriptionJa: item.shortDescriptionJa,
    fullDescription: item.fullDescription,
    fullDescriptionJa: item.fullDescriptionJa,
    controls: item.controls,
    controlsJa: item.controlsJa,
    tags: item.tags,
    accentHex: item.accentHex,
    icon: item.icon,
    isRecommended: item.isRecommended,
    nativeMode: item.nativeMode,
    htmlContent: item.htmlContent,
    screenshots: item.screenshots,
  };
}

export const builtinGameAdapter: GameSourceAdapter = {
  meta: {
    id: 'builtin',
    label: 'Builtin Catalog',
    labelJa: '既存カタログ',
    shortBadge: 'Builtin',
    description: 'Built-in GlassiumOS originals, Fancade titles, curated classics, and local Files imports.',
    descriptionJa: 'GlassiumOS 標準収録（オリジナル3D・Fancade・厳選クラシック・Files登録）カタログ。',
    isExternal: false,
    defaultEnabled: true,
    badgeColor: '#38bdf8',
  },
  cacheTtlMs: 0,
  async fetchCatalog() {
    const raw = getMergedGameCatalog();
    const items: NormalizedGameEntry[] = [];
    let droppedCount = 0;

    for (const item of raw) {
      if (!item?.id || !item?.title || (!item.url && !item.nativeMode && !item.htmlContent)) {
        droppedCount += 1;
        continue;
      }
      items.push(mapBuiltinItem(item));
    }

    return {
      items,
      droppedCount,
      fetchedAt: Date.now(),
    };
  },
};

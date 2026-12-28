import { type SiteLanguage } from '@/lib/i18n/site';
import React, { Suspense } from 'react';
import { getHomeNews } from './homeNews';
import { GlobalNewsPanel } from './GlobalNewsPanel';
import { HERO_CATEGORIES, selectHeroStoryGroups, toCard } from './firstFoldNews';

/** Keep the full-height frame and search stable while saved headlines load. */
export function FeedsFallback({ language = 'en' }: { language?: SiteLanguage } = {}) {
  return <GlobalNewsPanel language={language} loading slides={HERO_CATEGORIES.map(category => ({
    ...category, item: null, sourcesFailed: false,
  }))} />;
}

export async function FeedsBody({ language = 'en' }: { language?: SiteLanguage } = {}) {
  // These are saved database reads. Browsing categories never calls a news provider.
  const pool = await getHomeNews();
  const groups = selectHeroStoryGroups(pool.items);
  const slides = HERO_CATEGORIES.map((category, index) => {
    const stories = groups[index].map(item => ({ item: toCard(item) }));
    return { ...category, stories, item: stories[0]?.item ?? null, sourcesFailed: pool.sourcesFailed };
  });
  return <GlobalNewsPanel language={language} slides={slides} diagnostics={pool.diagnostics} />;
}

export const FirstFoldFeeds = ({ language = 'en' }: { language?: SiteLanguage } = {}) => (
  <Suspense fallback={<FeedsFallback language={language} />}><FeedsBody language={language} /></Suspense>
);

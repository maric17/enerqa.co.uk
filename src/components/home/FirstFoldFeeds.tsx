import { type SiteLanguage } from '@/lib/i18n/site';
import React, { Suspense } from 'react';
import { getHomeNews } from './homeNews';
import { GlobalUpdates } from './GlobalUpdates';
import { HERO_CATEGORIES, selectHeroStoryGroups, shortTeaser, toCard } from './firstFoldNews';

/** Keep the block and search stable while saved headlines load. */
export function FeedsFallback({ language = 'en' }: { language?: SiteLanguage } = {}) {
  return <GlobalUpdates language={language} loading slides={HERO_CATEGORIES.map(category => ({
    ...category, item: null, sourcesFailed: false,
  }))} />;
}

export async function FeedsBody({ language = 'en' }: { language?: SiteLanguage } = {}) {
  // These are saved database reads. Browsing categories never calls a news provider.
  const pool = await getHomeNews();
  const groups = selectHeroStoryGroups(pool.items);
  const slides = HERO_CATEGORIES.map((category, index) => {
    // Two lines on a desktop; cutting here ends the teaser on a whole word.
    const stories = groups[index].map(item => ({ item: { ...toCard(item), teaser: shortTeaser(item.summary, 140) } }));
    return { ...category, stories, item: stories[0]?.item ?? null, sourcesFailed: pool.sourcesFailed };
  });
  return <GlobalUpdates language={language} slides={slides} diagnostics={pool.diagnostics} />;
}

export const FirstFoldFeeds = ({ language = 'en' }: { language?: SiteLanguage } = {}) => (
  <Suspense fallback={<FeedsFallback language={language} />}><FeedsBody language={language} /></Suspense>
);

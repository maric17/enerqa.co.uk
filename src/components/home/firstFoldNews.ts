import { isStockMarketNews } from '@/lib/api/news/markets';
import type { NewsBasketKey, NewsItem } from '@/lib/api/news/types';
import { applyGate, byNewest, getBasket, matchesBasket, NEWS_BASKETS, newsImageUrl, publisherName } from '@/lib/api/news/types';
import { priorityFirst } from '@/lib/api/news/priority';

/**
 * Pure helpers behind H03 Global Updates and H04 Major Markets (p. 13).
 *
 * Kept free of React and of any provider call so the filtering and labelling
 * rules can be unit-tested, and so the client panel only ever receives plain,
 * already-formatted data (dates are formatted here, on the server, which also
 * rules out a hydration mismatch between Node's and the browser's locale data).
 */

/** What one news card needs. Everything is serialisable for the client panel. */
export type NewsCardData = {
  id: string;
  title: string;
  /** Optional so cached stories without images keep working. */
  imageUrl?: string | null;
  /** Publisher's own licensed teaser, shortened. null when none is licensed (GDELT). */
  teaser: string | null;
  url: string;
  /** p. 13: the card names the publisher, not its web address. */
  publisher: string;
  publishedAt: string | null;
  /** p. 13 asks for publication date AND time; the year is included too. */
  dateLabel: string | null;
};

export type NewsFilter = { key: NewsBasketKey; label: string };

/** The five approved filter labels (p. 13), in their approved order. */
export const NEWS_FILTERS: NewsFilter[] = NEWS_BASKETS.map(({ key, label }) => ({ key, label }));

/**
 * Height the H03 / H04 card areas reserve while loading, when empty and when
 * loaded, so the fold does not move as the feeds stream in (p. 15, 226). Lives
 * here, not in the client panel, because the server skeleton needs it too.
 * Both are literal strings on purpose: Tailwind only generates classes it can
 * find written out in the source.
 */
export const NEWS_AREA_HEIGHT = 'min-h-[96px]';
export const NEWS_SKELETON_HEIGHT = 'h-[126px]';

/** Enough slides for the requested five-story minimum when the feed can supply them. */
export const STORIES_PER_VIEW = 8;

/** "25 Sept 2026, 09:05 UTC". UTC so every visitor sees the same label. */
export function formatDateTimeUtc(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return (
    date.toLocaleString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'UTC',
    }) + ' UTC'
  );
}

/**
 * "Short teaser only" (p. 13, 226). The CSS clamp limits what is shown; this
 * also stops a long licensed description being shipped in full. Cuts on a word
 * boundary and never rewrites the publisher's words. Some publishers (ESG News) send
 * a bullet list as one run of text, so its title goes and "2050:Sanoma" gets its space back.
 */
export function shortTeaser(summary: string | null, max = 180): string | null {
  const text = summary?.replace(/\s+/g, ' ').trim()
    .replace(/^Highlights (?=[A-Z0-9][^.:]{0,60}:)/, '').replace(/:(?=[A-Z])/g, ': ');
  if (!text) return null;
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:.-]+$/, '')}…`;
}

export function toCard(item: NewsItem): NewsCardData {
  return {
    id: item.id,
    title: item.title,
    imageUrl: newsImageUrl(item.imageUrl),
    teaser: shortTeaser(item.summary),
    url: item.url,
    publisher: publisherName(item),
    publishedAt: item.publishedAt,
    dateLabel: formatDateTimeUtc(item.publishedAt),
  };
}

/**
 * One view per filter, all cut from the same cached "All" pool.
 *
 * Deriving the four topic views here, instead of calling fetchNews once per
 * topic, costs zero extra provider requests: each topic would otherwise add its
 * own GDELT query, and GDELT sheds bursts of parallel requests (p. 211). The
 * same relevance rule and publisher cap as everywhere else are reapplied, so a
 * "Climate" view here matches what the Climate basket means site-wide.
 *
 * `pool` must be newest-first, as fetchNews returns it.
 */
export function buildNewsViews(
  pool: NewsItem[],
  perView = STORIES_PER_VIEW,
): Record<NewsBasketKey, NewsItem[]> {
  const views = {} as Record<NewsBasketKey, NewsItem[]>;
  for (const { key } of NEWS_FILTERS) {
    const basket = getBasket(key);
    const matching = key === 'all' ? pool : pool.filter((item) => matchesBasket(item, basket));
    const eligible = applyGate(matching);
    // Reserve a place for each domain before filling with the newest stories.
    // All entries still pass the shared rights, access and publisher gates.
    if (key === 'all' && perView >= 4) {
      const representatives = NEWS_FILTERS.filter(filter => filter.key !== 'all')
        .map(filter => eligible.find(item => matchesBasket(item, getBasket(filter.key))))
        .filter((item): item is NewsItem => Boolean(item));
      views[key] = [...new Map([...representatives, ...eligible].map(item => [item.id, item])).values()]
        .slice(0, perView).sort(byNewest);
    } else {
      views[key] = eligible.slice(0, perView);
    }
  }
  return views;
}

/**
 * The same story can legitimately match All and Business and Finance. Showing it
 * in both panels on one screen looks like a bug, so Major Markets skips anything
 * the hero's Global Updates already show.
 */
export function withoutShown(items: NewsItem[], shown: NewsItem[], limit: number): NewsItem[] {
  const shownIds = new Set(shown.map((item) => item.id));
  return items.filter((item) => !shownIds.has(item.id)).slice(0, limit);
}

/** Market stories can arrive in any topic feed; select them from the shared pool. */
export function buildMarketView(pool: NewsItem[], shown: NewsItem[], limit = 2): NewsItem[] {
  const matching = pool.filter(isStockMarketNews);
  // Remove shown stories before the publisher cap so they do not use up its slots.
  // News and official commentary can be merged in either order; publication
  // date decides which stories get the publisher slots and the visible cards.
  const headlines = new Set<string>();
  return applyGate(withoutShown(matching, shown, matching.length).sort(byNewest)).filter(item => {
    // Wire stories can appear on multiple sites with the same headline.
    const headline = item.title.toLowerCase().replace(/\s+/g, ' ').trim();
    if (headlines.has(headline)) return false;
    headlines.add(headline);
    return true;
  }).slice(0, limit);
}

export type HeroCategoryKey = Exclude<NewsBasketKey, 'all'>;
export type HeroStory = { item: NewsCardData };
export type HeroSlide = {
  /** Domain keys on the homepage, or an industry slug for a sector hero. */
  key: string;
  label: string;
  /** Homepage tabs only: the domain page that shares this tab's news. */
  domain?: string;
  item: NewsCardData | null;
  sourcesFailed: boolean;
  /** Extra stories use the same verified saved pool as the lead story. */
  stories?: HeroStory[];
};

/** The hero contains only the four domains; markets has its own section. */
export const HERO_CATEGORIES: { key: HeroCategoryKey; label: string; domain: string }[] = [
  { key: 'climate', label: 'Climate Action & Carbon Management', domain: 'climate-action-carbon-management' },
  { key: 'energy', label: 'Energy Systems & Transition', domain: 'energy-systems-transition' },
  { key: 'environment', label: 'Environment, Nature & Circularity', domain: 'environment-nature-circularity' },
  { key: 'business', label: 'Sustainable Business, ESG & Finance', domain: 'sustainable-business-esg-finance' },
];

/**
 * Up to three stories per domain, from the saved feed and its access gates, so it costs no API calls.
 * The client's preferred organisations and research lead (priority.ts), then newest.
 *
 * A story that fits two domains appears once (client, 30 Dec 2026). The domain with the fewest
 * stories chooses first, because it may have only three; a busier domain has others to show.
 */
export function selectHeroStoryGroups(pool: NewsItem[], limit = 3): NewsItem[][] {
  // A publisher's climate stories must not consume its energy or finance slots.
  const eligible = applyGate([...pool].sort(byNewest), { maxPerPublisher: Infinity });
  const matches = HERO_CATEGORIES.map(({ key }) => priorityFirst(eligible.filter(item => matchesBasket(item, getBasket(key)))));
  const groups: NewsItem[][] = HERO_CATEGORIES.map(() => []);
  const fewestFirst = matches.map((_, index) => index).sort((a, b) => matches[a].length - matches[b].length);
  for (const index of fewestFirst) {
    const shown = groups.flat();
    groups[index] = mixPublishers(matches[index].filter(item => !shown.includes(item)), limit);
  }
  return groups;
}

/** A story this recent can take a place from a publisher's third story. */
const MIX_RECENT_DAYS = 3;

/**
 * 17 Dec 2026: ESG News publishes several climate stories a day and could fill whole tabs.
 * Pass 1 takes recent stories in order, at most two per publisher. Pass 2 fills any empty
 * place in order, so a tab is never left short and old news is never picked just for variety.
 * The lead stays first: if it is not recent, nothing else is either, so pass 2 starts with it.
 */
function mixPublishers(ordered: NewsItem[], limit: number, now = Date.now()): NewsItem[] {
  const picked: NewsItem[] = [];
  for (const item of ordered) {
    const recent = item.publishedAt !== null && now - Date.parse(item.publishedAt) <= MIX_RECENT_DAYS * 86_400_000;
    const fromPublisher = picked.filter(other => other.domain === item.domain).length;
    if (picked.length < limit && recent && fromPublisher < 2) picked.push(item);
  }
  for (const item of ordered) if (picked.length < limit && !picked.includes(item)) picked.push(item);
  return picked;
}

import { describe, it, expect } from 'vitest';
import type { NewsItem } from '@/lib/api/news/types';
import { DOMAIN_FEEDS } from '@/lib/feeds/contextual';
import {
  buildNewsViews,
  buildMarketView,
  formatDateTimeUtc,
  HERO_CATEGORIES,
  NEWS_FILTERS,
  selectHeroStoryGroups,
  shortTeaser,
  STORIES_PER_VIEW,
  toCard,
  withoutShown,
} from './firstFoldNews';

// A recent timestamp so the shared date gate (max 60 days old) accepts it.
const fixtureNow = Date.now();
const hoursAgo = (h: number) => new Date(fixtureNow - h * 3_600_000).toISOString();

function item(id: string, title: string, overrides: Partial<NewsItem> = {}): NewsItem {
  return {
    id: `https://www.reuters.com/${id}`,
    title,
    summary: null,
    url: `https://www.reuters.com/${id}`,
    domain: 'reuters.com',
    publisher: 'Reuters',
    publishedAt: hoursAgo(1),
    language: 'en',
    provider: 'gdelt',
    providerLabel: 'The GDELT Project',
    retrievedAt: hoursAgo(0.5),
    rights: '',
    regions: [],
    ...overrides,
  };
}

describe('H03 filters (p. 13)', () => {
  it('are the five approved labels, in order', () => {
    expect(NEWS_FILTERS.map((f) => f.label)).toEqual([
      'All',
      'Climate',
      'Energy',
      'Environment and Nature',
      'Business and Finance',
    ]);
  });
});

describe('homepage tabs', () => {
  // The Topic filter is gone, so a tab must link to the domain that shares its news.
  it('name the matching domain page', () => {
    for (const { key, domain } of HERO_CATEGORIES) expect(DOMAIN_FEEDS[domain]?.newsBasket).toBe(key);
  });
});

describe('formatDateTimeUtc (p. 13: publication date/time)', () => {
  it('shows day, month, year and time, in UTC', () => {
    expect(formatDateTimeUtc('2026-09-24T21:05:00Z')).toBe('24 Sept 2026, 21:05 UTC');
  });

  it('returns null rather than inventing a date', () => {
    expect(formatDateTimeUtc(null)).toBeNull();
    expect(formatDateTimeUtc('not a date')).toBeNull();
  });
});

describe('shortTeaser (p. 13: short teaser only)', () => {
  it('keeps a short licensed description unchanged', () => {
    expect(shortTeaser('Grid investment is shifting to integration.')).toBe('Grid investment is shifting to integration.');
  });

  it('cuts a long description on a word boundary, never mid-word', () => {
    const long = 'word '.repeat(80).trim();
    const out = shortTeaser(long, 50)!;
    expect(out.length).toBeLessThanOrEqual(51);
    expect(out.endsWith('word…')).toBe(true);
  });

  // ESG News sends its bullet list as one run of text: the list's title, then each point stuck to its label.
  it('drops a list title and restores the missing space, without changing the publisher’s words', () => {
    expect(shortTeaser('Highlights 90% cut by 2050:Sanoma targets net zero.')).toBe('90% cut by 2050: Sanoma targets net zero.');
    expect(shortTeaser('Highlights Memorandum signed: China’s ministry signed.')).toBe('Memorandum signed: China’s ministry signed.');
    expect(shortTeaser('Highlights of the summit include a new fund.')).toBe('Highlights of the summit include a new fund.');
    expect(shortTeaser('The ratio is 3:2 and trading opens at 10:30.')).toBe('The ratio is 3:2 and trading opens at 10:30.');
  });

  it('returns null for a missing or blank description', () => {
    expect(shortTeaser(null)).toBeNull();
    expect(shortTeaser('   ')).toBeNull();
  });
});

describe('toCard', () => {
  it('names the publisher, not its web address (p. 13)', () => {
    const card = toCard(item('a', 'Carbon market reform agreed', { publisher: 'Reuters', domain: 'reuters.com' }));
    expect(card.publisher).toBe('Reuters');
    expect(card.dateLabel).toMatch(/\d{4}, \d{2}:\d{2} UTC$/);
  });

  it('names an approved publisher when the feed supplies only its web address', () => {
    expect(toCard(item('b', 'Solar output record', { publisher: 'esgnews.com', domain: 'esgnews.com' })).publisher).toBe('ESG News');
  });
});

describe('buildNewsViews', () => {
  const guardian = (id: string) => ({ url: `https://www.theguardian.com/${id}`, domain: 'theguardian.com', publisher: 'The Guardian' });
  const pool = [
    item('climate-1', 'Climate adaptation plan agreed', { publishedAt: hoursAgo(1), ...guardian('climate-1') }),
    item('energy-1', 'Solar power output hits record', { publishedAt: hoursAgo(2) }),
    item('finance-1', 'Green bond investment in energy grows', { publishedAt: hoursAgo(3) }),
    item('nature-1', 'Forest biodiversity loss slows as emissions fall', { publishedAt: hoursAgo(4) }),
    item('energy-2', 'Wind turbine orders rise', { publishedAt: hoursAgo(5) }),
  ];

  it('builds themed slides from eligible stories without padding a short feed', () => {
    const views = buildNewsViews(pool);
    expect(Object.keys(views)).toEqual(['all', 'climate', 'energy', 'environment', 'business']);
    expect(STORIES_PER_VIEW).toBeGreaterThanOrEqual(5);
    expect(views.all).toHaveLength(3); // Two Reuters stories and one Guardian pass the publisher cap.
    expect(views.all[0].title).toBe('Climate adaptation plan agreed');
  });

  it('only puts matching stories in a topic view', () => {
    const views = buildNewsViews(pool);
    expect(views.energy.map((i) => i.title)).toContain('Solar power output hits record');
    expect(views.energy.map((i) => i.title)).not.toContain('Climate adaptation plan agreed');
    expect(views.business.map((i) => i.title)).toEqual(['Green bond investment in energy grows']);
  });

  it('caps each publisher at two stories per view, so one outlet cannot fill the panel', () => {
    const views = buildNewsViews([
      item('r1', 'Energy prices climb'),
      item('r2', 'Solar output rises'),
      item('r3', 'Wind orders rise'),
    ]);
    expect(views.all).toHaveLength(2);
  });

  it('applies the shared gate: no paywalled/unknown domains, no duplicates', () => {
    const views = buildNewsViews([
      item('x', 'Energy prices climb', { domain: 'paywalled.example', url: 'https://paywalled.example/x' }),
      item('y', 'Energy prices climb'),
      item('y', 'Energy prices climb'),
    ]);
    expect(views.all).toHaveLength(1);
    expect(views.all[0].domain).toBe('reuters.com');
  });
});

describe('withoutShown', () => {
  it('keeps Major Markets from repeating a story Global News already shows', () => {
    const a = item('a', 'Energy investment rises');
    const b = item('b', 'Climate finance pledges grow');
    const c = item('c', 'Green bond market expands');
    expect(withoutShown([a, b, c], [a], 2).map((i) => i.id)).toEqual([b.id, c.id]);
  });
});

describe('buildMarketView', () => {
  it('ranks merged news and official commentary by publication, not retrieval or provider order', () => {
    const old = item('old', 'FTSE stocks climb', { publishedAt: hoursAgo(72), retrievedAt: hoursAgo(0) });
    const fresh = item('fresh', 'Nasdaq stocks fall', {
      publishedAt: hoursAgo(2), retrievedAt: hoursAgo(12), provider: 'eia_rss',
      url: 'https://www.eia.gov/todayinenergy/detail.php?id=1', domain: 'eia.gov',
    });
    expect(buildMarketView([old, fresh], [], 1)).toEqual([fresh]);
  });

  it('finds market stories in the shared pool without repeating Global News', () => {
    const lead = item('lead', 'Climate adaptation plan agreed');
    const prices = item('prices', 'FTSE stocks climb');
    const bonds = item('bonds', 'London stocks rally');
    const nature = item('nature', 'Forest biodiversity loss slows');
    expect(buildMarketView([lead, prices, bonds, nature], [lead])).toEqual([prices, bonds]);
  });

  it('removes shown articles before applying the publisher cap', () => {
    const shown = [item('a', 'Energy investment rises'), item('b', 'Carbon markets expand')];
    const remaining = [item('c', 'London stocks rally'), item('d', 'Nikkei stocks fall')];
    expect(buildMarketView([...shown, ...remaining], shown)).toEqual(remaining);
  });

  it('keeps unrelated business stories and non-financial nature stories out', () => {
    expect(buildMarketView([item('debt', 'Data centre debt rises'), item('nature', 'Forest biodiversity loss slows')], [])).toEqual([]);
  });
});

// Client, Dec 2026: stories from or about the UN, international organisations,
// development banks and new research go first in each homepage tab. Nothing is
// removed: ordinary topic news still fills the rest of the tab.
describe('homepage tabs put the client\'s priority stories first', () => {
  const climateTab = (pool: NewsItem[]) => selectHeroStoryGroups(pool)[0].map((story) => story.title);

  it('leads with an IPCC story even when general climate news is newer', () => {
    const pool = [
      item('general', 'Climate change drives record heat in Spain', { publishedAt: hoursAgo(1) }),
      item('ipcc', 'IPCC warns climate change is accelerating', { publishedAt: hoursAgo(6) }),
    ];
    expect(climateTab(pool)).toEqual(['IPCC warns climate change is accelerating', 'Climate change drives record heat in Spain']);
  });

  it('keeps newest-first order when no priority story is available', () => {
    const pool = [
      item('older', 'Climate change hits farmers', { publishedAt: hoursAgo(6) }),
      item('newer', 'Climate change drives record heat in Spain', { publishedAt: hoursAgo(1) }),
    ];
    expect(climateTab(pool)).toEqual(['Climate change drives record heat in Spain', 'Climate change hits farmers']);
  });
});

// A story from a given approved publisher, published `hours` ago.
const from = (domain: string, title: string, hours: number) => item(title, title,
  { id: `https://${domain}/${title}`, url: `https://${domain}/${title}`, domain, publisher: domain, publishedAt: hoursAgo(hours) });

// 17 Dec 2026: ESG News publishes several climate stories a day, so without a limit it would
// fill whole tabs. In a replay of 13–17 Dec, one publisher filled the Climate tab in 13 of 24 runs.
describe('homepage tabs mix publishers', () => {
  const climateTab = (pool: NewsItem[]) => selectHeroStoryGroups(pool)[0].map((story) => story.title);

  it('shows at most two stories from one publisher when another publisher has recent news', () => {
    const pool = [
      from('esgnews.com', 'Climate change: Holcim wins carbon contract', 1),
      from('esgnews.com', 'Climate change hits farmers', 2),
      from('esgnews.com', 'Climate change drives record heat in Spain', 3),
      from('carbonbrief.org', 'Climate change will drive mass coral bleaching', 30),
    ];
    expect(climateTab(pool)).toEqual([
      'Climate change: Holcim wins carbon contract',
      'Climate change hits farmers',
      'Climate change will drive mass coral bleaching',
    ]);
  });

  it('fills the tab from one publisher rather than reach back for old news', () => {
    const pool = [
      from('esgnews.com', 'Climate change: Holcim wins carbon contract', 1),
      from('esgnews.com', 'Climate change hits farmers', 2),
      from('esgnews.com', 'Climate change drives record heat in Spain', 3),
      from('carbonbrief.org', 'Climate change will drive mass coral bleaching', 24 * 5),
    ];
    expect(climateTab(pool)).toHaveLength(3);
    expect(climateTab(pool)).not.toContain('Climate change will drive mass coral bleaching');
  });
});

// Client, 30 Dec 2026: the same story was showing under two domains.
describe('homepage tabs never repeat a story', () => {
  const tabs = (pool: NewsItem[]) => selectHeroStoryGroups(pool).map(group => group.map(story => story.title));
  const climate = [from('carbonbrief.org', 'Climate adaptation plan agreed', 5), from('carbonbrief.org', 'Climate change hits farmers', 6),
    from('esgnews.com', 'Climate change drives record heat in Spain', 7)];
  const pact = from('esgnews.com', 'Bank of China Signs Climate Finance Pact', 1); // fits Climate and Business

  it('gives a story that fits two domains to the one with fewer stories', () => {
    expect(tabs([pact, ...climate])).toEqual([climate.map(story => story.title), [], [], [pact.title]]);
  });

  // The live site on 31 Dec 2026: Business had three stories, and two of them also fit busier domains.
  it('leaves a domain that has only three stories all of them', () => {
    const plant = from('esgnews.com', 'Green bond funds solar electricity plant', 2); // fits Energy and Business
    const bond = from('esgnews.com', 'Green bond market expands', 90);
    const energy = [from('pv-magazine.com', 'Solar electricity output hits a record', 8), from('pv-magazine.com', 'Wind turbine orders rise', 9),
      from('carbonbrief.org', 'Wind electricity output doubles', 10)];
    expect(tabs([pact, plant, bond, ...climate, ...energy])).toEqual([
      climate.map(story => story.title), energy.map(story => story.title), [], [pact.title, plant.title, bond.title],
    ]);
  });
});

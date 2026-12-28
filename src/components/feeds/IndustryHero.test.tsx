import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchNewsForKeywords, type NewsResult } from '@/lib/api/news';
import { INDUSTRY_FEEDS, newsPhrases } from '@/lib/feeds/contextual';
import { industryRefreshJob } from '@/lib/api/news/discovery';
import { IndustryHeadlines } from './IndustryHero';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

// Keep sector selection tests independent of database availability and provider credits.
vi.mock('@/lib/api/news', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/api/news')>(), fetchNewsForKeywords: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
});

describe('industry hero saved-news integration', () => {
  it.each(Object.keys(INDUSTRY_FEEDS))('uses the configured sector phrases for %s', async slug => {
    vi.mocked(fetchNewsForKeywords).mockResolvedValue({ items: [], sourcesFailed: false } as unknown as NewsResult);
    render(await IndustryHeadlines({ industry: { title: slug, slug } }));
    expect(fetchNewsForKeywords).toHaveBeenCalledExactlyOnceWith(newsPhrases(INDUSTRY_FEEDS[slug]), 3, {
      baskets: INDUSTRY_FEEDS[slug].newsBaskets,
      contextRules: INDUSTRY_FEEDS[slug].newsContextRules,
      sectorRules: INDUSTRY_FEEDS[slug].newsSectorRules,
      refreshJob: industryRefreshJob(slug),
    });
    expect(screen.getByRole('heading', { name: 'No relevant updates are available.' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View All Industry News/ })).toHaveAttribute('href', `/knowledge-hub/global-intelligence?industry=${slug}&type=news`);
  });

  it('shows an outage honestly instead of inserting unrelated stories', async () => {
    vi.mocked(fetchNewsForKeywords).mockResolvedValue({ items: [], sourcesFailed: true } as unknown as NewsResult);
    render(await IndustryHeadlines({ industry: { title: 'Energy & Utilities', slug: 'energy-utilities' } }));
    expect(screen.getByRole('heading', { name: 'This source is temporarily unavailable.' })).toBeInTheDocument();
  });

  // Client, Dec 2026: "just as the global news in the homepage (only the time of the article)".
  it('shows only the publisher and publication time for a saved headline', async () => {
    vi.mocked(fetchNewsForKeywords).mockResolvedValue({ sourcesFailed: false, items: [{
      id: 'solar', title: 'Solar energy investment grows', url: 'https://www.theguardian.com/solar',
      summary: 'A licensed teaser.', publisher: 'theguardian.com', domain: 'theguardian.com', // APITube sends only the address
      provider: 'apitube', providerLabel: 'APITube', imageUrl: null,
      // An old story from a failed refresh used to show every notice at once.
      publishedAt: '2026-10-20T05:00:00Z', retrievedAt: '2026-10-20T06:00:00Z',
      feedRefreshedAt: '2026-10-20T07:00:00Z', refreshFailed: true,
    }] } as unknown as NewsResult);
    render(await IndustryHeadlines({ industry: { title: 'Energy & Utilities', slug: 'energy-utilities' } }));
    expect(screen.getByRole('link', { name: /Solar energy investment grows/ })).toHaveAttribute('href', 'https://www.theguardian.com/solar');
    expect(screen.getByText('The Guardian')).toBeInTheDocument();
    expect(screen.getByText('20 Oct 2026, 05:00 UTC')).toHaveAttribute('datetime', '2026-10-20T05:00:00Z');
    expect(screen.queryByText(/APITube|delayed|Feed checked|48 hours|Cached/i)).not.toBeInTheDocument();
  });
});

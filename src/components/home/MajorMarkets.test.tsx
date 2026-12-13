import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchNews, type NewsItem, type NewsResult } from '@/lib/api/news';
import { MarketsCommentary } from './MajorMarkets';
import { getMarketArticleImages } from './marketArticleImages';

vi.mock('./marketArticleImages', () => ({ getMarketArticleImages: vi.fn(async () => new Map()) }));

// Keep tests on the saved-feed selection path; no live upstream requests.
vi.mock('@/lib/api/news', async original => ({ ...await original<typeof import('@/lib/api/news')>(), fetchNews: vi.fn() }));
const item = (id: string, title: string, provider: 'apitube' | 'eia_rss' = 'apitube'): NewsItem => ({
  id, title, summary: 'A short licensed market report.', url: `https://${provider === 'eia_rss' ? 'www.eia.gov' : 'www.theguardian.com'}/${id}`,
  domain: provider === 'eia_rss' ? 'eia.gov' : 'theguardian.com', publisher: provider === 'eia_rss' ? 'U.S. EIA' : 'The Guardian',
  provider, providerLabel: provider, publishedAt: new Date(Date.now() - 3600000).toISOString(), retrievedAt: new Date().toISOString(),
  language: 'en', rights: '', regions: [], accessStatus: 'verified_open',
});
const result = (items: NewsItem[], failed = false): NewsResult => ({
  items, sources: [], availableRegions: [], availableLanguages: [], retrievedAt: new Date().toISOString(),
  unavailable: !items.length, sourcesFailed: failed, newsSourcesFailed: failed,
  providerStatus: { apitube: failed ? 'unavailable' : 'ok' },
  hasDelayedSource: false, stale: false,
});
beforeEach(() => vi.clearAllMocks());

describe('separate Major Markets commentary', () => {
  it('shows APITube market commentary when the wider news pool is empty', async () => {
    vi.mocked(fetchNews).mockResolvedValueOnce(result([], true)).mockResolvedValueOnce(result([item('prices', 'FTSE shares fall')], false));
    render(await MarketsCommentary());
    expect(screen.getByRole('link', { name: /FTSE shares fall/ })).toHaveAttribute('href', 'https://www.theguardian.com/prices');
    expect(fetchNews).toHaveBeenLastCalledWith('all', 40, { providers: ['apitube'], maxPerPublisher: 10, stockMarkets: true });
    expect(screen.queryByText('This source is temporarily unavailable.')).not.toBeInTheDocument();
  });

  it('uses the editor image only for its matching story and keeps other cards readable', async () => {
    const story = item('prices', 'FTSE shares fall');
    vi.mocked(fetchNews).mockResolvedValueOnce(result([])).mockResolvedValueOnce(result([
      { ...story, imageUrl: 'https://images.example.com/publisher.jpg' }, item('rise', 'Nasdaq stocks rise'),
    ]));
    vi.mocked(getMarketArticleImages).mockResolvedValueOnce(new Map([
      [story.url, { url: '/api/media/file/markets.jpg', alt: 'Electronic stock prices on an exchange floor' }],
    ]));
    const { container } = render(await MarketsCommentary());
    expect(screen.getByAltText('Electronic stock prices on an exchange floor')).toHaveAttribute('data-article-thumbnail');
    expect(container.querySelectorAll('.market-commentary-thumbnail')).toHaveLength(1);
    expect(screen.getByRole('link', { name: /Nasdaq stocks rise/ })).toBeInTheDocument();
  });

  it('prefers the newest available market reporting, with honest timestamps', async () => {
    vi.mocked(fetchNews).mockResolvedValueOnce(result([])).mockResolvedValueOnce(result([
      { ...item('old', 'FTSE shares fall'), publishedAt: new Date(Date.now() - 86400000).toISOString() },
      item('new', 'Nasdaq stocks rise'),
    ], false));
    render(await MarketsCommentary());
    expect(screen.getAllByRole('heading', { level: 3 }).map(heading => heading.textContent)).toEqual([
      expect.stringContaining('Nasdaq stocks rise'), expect.stringContaining('FTSE shares fall'),
    ]);
    expect(screen.getAllByText(/Feed checked/)).toHaveLength(2);
  });

  // Client, Dec 2026: the cards must be "much smaller" to fit a small column,
  // so the summary paragraph goes; the headline links to the full story.
  it('shows compact cards without the summary paragraph', async () => {
    vi.mocked(fetchNews).mockResolvedValueOnce(result([])).mockResolvedValueOnce(result([item('new', 'Nasdaq stocks rise')]));
    render(await MarketsCommentary());
    expect(screen.getByRole('link', { name: /Nasdaq stocks rise/ })).toBeInTheDocument();
    expect(screen.queryByText('A short licensed market report.')).toBeNull();
  });

  it('keeps the commentary when it also happens to be the only finance-domain story', async () => {
    vi.mocked(fetchNews).mockResolvedValueOnce(result([item('bond', 'London stocks rally')])).mockResolvedValueOnce(result([], false));
    render(await MarketsCommentary());
    expect(screen.getByRole('link', { name: /London stocks rally/ })).toBeInTheDocument();
    expect(screen.queryByText(/NewsData delayed/)).not.toBeInTheDocument();
  });

  it('reports an outage only when every relevant provider fails', async () => {
    vi.mocked(fetchNews).mockResolvedValueOnce(result([], true)).mockResolvedValueOnce(result([], true));
    render(await MarketsCommentary());
    expect(screen.getByText('This source is temporarily unavailable.')).toBeInTheDocument();
  });

  it('distinguishes an answered empty feed from an outage', async () => {
    vi.mocked(fetchNews).mockResolvedValueOnce(result([])).mockResolvedValueOnce(result([], false));
    render(await MarketsCommentary());
    expect(screen.getByText('No relevant updates are available.')).toBeInTheDocument();
  });
});

import { render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { fetchNews, fetchNewsForKeywords, type NewsItem, type NewsResult } from '@/lib/api/news';
import { NewsFeed } from './NewsFeed';

// Saved stories are stubbed, so these checks never touch the database or a provider.
vi.mock('@/lib/api/news', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/api/news')>(), fetchNews: vi.fn(), fetchNewsForKeywords: vi.fn(),
}));

const story: NewsItem = {
  id: 'solar', title: 'Solar energy investment grows', url: 'https://www.theguardian.com/solar',
  summary: 'A licensed teaser.', publisher: 'theguardian.com', domain: 'theguardian.com', // APITube sends only the address
  provider: 'apitube', providerLabel: 'APITube', language: 'en', rights: '', regions: [],
  publishedAt: '2026-10-20T05:00:00Z', retrievedAt: '2026-10-20T06:00:00Z', feedRefreshedAt: '2026-10-20T07:00:00Z',
};
const result = {
  items: [story], sources: [{ id: 'apitube', label: 'APITube' }], sourcesFailed: false,
  retrievedAt: story.retrievedAt, refreshedAt: story.feedRefreshedAt, stale: true,
} as unknown as NewsResult;
const nearest = { href: '/knowledge-hub/global-intelligence', label: 'Global Intelligence' };

beforeEach(() => {
  vi.mocked(fetchNews).mockResolvedValue(result);
  vi.mocked(fetchNewsForKeywords).mockResolvedValue(result);
});

// Client, Dec 2026: "just as the global news in the homepage (only the time of the article)".
it.each([
  ['a domain page', { phrases: ['solar'] }],
  ['the Knowledge Hub preview', {}],
  ['an Arabic domain page', { phrases: ['solar'], language: 'ar' as const }],
])('shows the publisher and publication time without feed notices on %s', async (_page, props) => {
  const { container } = render(await NewsFeed({ nearest, ...props }));
  expect(screen.getByRole('link', { name: /Solar energy investment grows/ })).toHaveAttribute('href', story.url);
  expect(screen.getByText('The Guardian')).toBeInTheDocument();
  expect(screen.getByText('20 Oct 2026, 05:00 UTC')).toHaveAttribute('datetime', story.publishedAt);
  // The date is in English on Arabic pages too; without this the day number jumps to the end of it.
  expect(screen.getByText('20 Oct 2026, 05:00 UTC')).toHaveAttribute('dir', 'auto');
  // The card list is the whole feed: no "Sources", "Retrieved by" or "delayed" line follows it.
  expect(container.querySelector('ul')!.nextElementSibling).toBeNull();
  expect(container).not.toHaveTextContent('APITube');
});

import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

// Both collection pages, without the CMS, the news feed or the newsletter action.
vi.mock('payload', () => ({ getPayload: async () => ({ find: async ({ collection }: { collection: string }) => ({
  docs: collection === 'domains' ? [{ slug: 'climate-action-carbon-management', title: 'Climate Action & Carbon Management' }] : [],
}) }) }));
vi.mock('@payload-config', () => ({ default: {} }));
vi.mock('@/payload.config', () => ({ default: {} }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => '/knowledge-hub' }));
vi.mock('@/lib/policies', () => ({ getPrivacyHref: async () => '/privacy' }));
vi.mock('@/components/SubscribeForm', () => ({ default: () => <form aria-label="Newsletter" /> }));
vi.mock('@/components/feeds/NewsFeed', () => ({ NewsFeed: () => null }));
vi.mock('@/lib/feeds/intelligenceIndex', () => ({ getIntelligenceIndex: async () => ({ items: [], sourcesFailed: false }) }));
vi.mock('../search/loadIndex', () => ({ getSearchIndex: async () => [] }));
// React cannot render a nested async server component here, so it has its own check below.
vi.mock('./StayInformed', async importOriginal => ({ ...await importOriginal<object>(), StayInformed: () => <div data-testid="stay-informed" /> }));

import { GlobalIntelligenceContent } from './global-intelligence/GlobalIntelligenceContent';
import { KnowledgeHubContent } from './KnowledgeHubContent';

const intelligence = async (params: Record<string, string> = {}, language: 'en' | 'ar' = 'en') =>
  render(await GlobalIntelligenceContent({ searchParams: Promise.resolve(params), language }));

it('opens the matching domain from an old Topic link', async () => {
  await intelligence({ theme: 'climate' });
  expect(screen.getByRole('checkbox', { name: 'Climate Action & Carbon Management' })).toBeChecked();
  expect(screen.getByRole('link', { name: 'Remove domain: Climate Action & Carbon Management' })).toBeInTheDocument();
});

// The paid APITube plan has no 12-hour delay, so the page must not claim one.
it.each([['en', /12 hours|evaluation feed/], ['ar', /12 ساعة|التجريبي/]] as const)('does not describe the news as delayed (%s)', async (language, claim) => {
  const { container } = await intelligence({}, language);
  expect(container).not.toHaveTextContent(claim);
});

// Global Intelligence is now where the Knowledge Hub menu opens, so it keeps the newsletter box too.
it('offers the newsletter on both collections', async () => {
  const { unmount } = await intelligence();
  expect(screen.getByTestId('stay-informed')).toBeInTheDocument();
  unmount();
  render(await KnowledgeHubContent());
  expect(screen.getByTestId('stay-informed')).toBeInTheDocument();
});

it('describes the collections by their current names and filters', async () => {
  const { container } = render(await KnowledgeHubContent());
  expect(container).toHaveTextContent('Choose Enerqa Publications for our own work, or Global Intelligence for external evidence');
  expect(container).toHaveTextContent('Search this collection by domain, content type and geography');
  expect(container).not.toHaveTextContent(/second collection|by topic, domain/);
});

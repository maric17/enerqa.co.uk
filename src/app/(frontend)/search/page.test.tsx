import { prerenderToNodeStream } from 'react-dom/static';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import type { IndexEntry } from './searchIndex';

// The index and the external sources talk to the CMS; the page around them needs neither.
const { index, external } = vi.hoisted(() => ({ index: [] as unknown[], external: { items: [] as unknown[], failed: false } }));
vi.mock('./loadIndex', () => ({ getSearchIndex: vi.fn(async () => index) }));
vi.mock('./ExternalSearchResults', () => ({ ExternalSearchResults: () => null, externalMatches: vi.fn(async () => external), ExternalList: () => <p>External articles</p> }));
vi.mock('@/lib/policies', () => ({ getPrivacyHref: vi.fn(async () => '/privacy') }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));

import SearchPage from './page';
import { ChatSiteResults, SearchContent } from './content';
import { LanguageProvider } from '@/components/LanguageProvider';

const entry: IndexEntry = { title: 'Carbon Footprints', url: '/domains/climate#footprints', group: 'domains', category: 'Capability', excerpt: 'Baselines.' };
async function open(q?: string) {
  const page = await SearchPage({ searchParams: Promise.resolve({ q }) });
  return act(async () => render(page)); // waits for the parts that load late
}
/** The finished page as the server sends it, including the parts that load late. */
async function serverPage(q: string) {
  const { prelude } = await prerenderToNodeStream(<LanguageProvider>{await SearchPage({ searchParams: Promise.resolve({ q }) })}</LanguageProvider>);
  let html = '';
  for await (const part of prelude) html += part;
  return html;
}

beforeEach(() => {
  index.length = 0; external.items = []; sessionStorage.clear();
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {}))); // a question that is never answered
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('/search with the AI switched off (the live site until launch)', () => {
  it('has a labelled, editable query box with the spec placeholder and a named submit button (p. 202; L896)', async () => {
    await open('الطاقة الشمسية');

    const input = screen.getByRole('searchbox', { name: 'Search Enerqa' });
    expect(input).toHaveAttribute('name', 'q');
    expect(input).toHaveValue('الطاقة الشمسية'); // the current query stays editable
    expect(input).toHaveAttribute('placeholder', 'Ask a question or explore a topic.');
    expect(input).toHaveAttribute('dir', 'auto'); // Arabic renders right-to-left
    expect(screen.getByRole('button', { name: 'Search' })).toHaveAttribute('type', 'submit');
    expect(screen.getByRole('heading', { level: 1, name: 'Ask and Explore' })).toBeInTheDocument();
  });

  it('keeps the query in the URL by submitting with GET to /search', async () => {
    const { container } = await open();
    const form = container.querySelector('form')!;
    expect(form).toHaveAttribute('action', '/search');
    expect(form).toHaveAttribute('method', 'GET');
  });

  it.each([
    ['no setting at all', {}],
    ['a key but no switch', { OPENAI_API_KEY: 'test' }],
    ['a switch but no key', { AI_SEARCH_ENABLED: 'true', OPENAI_API_KEY: '' }],
    ['a switch that is not exactly "true"', { AI_SEARCH_ENABLED: 'TRUE', OPENAI_API_KEY: 'test' }],
  ])('shows no AI answer, no error box and no chat box, and asks nothing: %s', async (_name, settings) => {
    vi.stubEnv('AI_SEARCH_ENABLED', undefined); vi.stubEnv('OPENAI_API_KEY', undefined);
    Object.entries(settings).forEach(([name, value]) => vi.stubEnv(name, value));
    index.push(entry);
    const html = await serverPage('carbon footprint');
    expect(html).toContain('Relevant Enerqa Content');
    expect(html).toContain('/domains/climate#footprints');
    expect(html).not.toMatch(/Answer and Sources|AI answers|temporarily unavailable|<textarea/);
  });
});

describe('/search with the AI switched on', () => {
  beforeEach(() => { vi.stubEnv('AI_SEARCH_ENABLED', 'true'); vi.stubEnv('OPENAI_API_KEY', 'test'); });

  it('is a chat that asks the question from the address', async () => {
    await open('What is the capital of Brazil?');
    expect(screen.getByRole('heading', { level: 1, name: 'Ask and Explore' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'What is the capital of Brazil?' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Your question' })).toBeInTheDocument();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  });

  it('does not cut a long question that was typed on the homepage', async () => {
    const question = 'Explain this clause. '.repeat(40).trim(); // longer than a keyword search ever needs
    await open(question);
    expect(screen.getByRole('heading', { level: 2, name: question })).toBeInTheDocument();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    expect(JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string).query).toBe(question);
  });

  it('asks nothing until somebody types when the address holds no question', async () => {
    await open();
    expect(screen.getByRole('textbox', { name: 'Your question' })).toHaveValue('');
    expect(screen.getByRole('link', { name: 'What does ESG readiness involve?' })).toBeInTheDocument();
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(fetch).not.toHaveBeenCalled();
  });

  it('never sends the key to the page', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-test-secret-value');
    const html = await serverPage('carbon footprint');
    expect(html).toContain('<textarea');
    expect(html).not.toContain('secret-value');
  });

  it('offers the example questions in Arabic on the Arabic page, so the answer is Arabic too', async () => {
    render(<LanguageProvider language="ar">{await SearchContent({ language: 'ar', searchParams: Promise.resolve({}) })}</LanguageProvider>);
    const link = screen.getByRole('link', { name: 'كيف يمكن لمشروع مناخي جذب التمويل؟' });
    expect(link).toHaveAttribute('href', `/ar/search?q=${encodeURIComponent('كيف يمكن لمشروع مناخي جذب التمويل؟')}`);
  });

  it('shows no result box under a general question, but keeps real matches available', async () => {
    expect(await ChatSiteResults({ query: 'capital of Brazil', language: 'en' })).toBeNull();

    index.push(entry);
    external.items = [{}];
    render(await ChatSiteResults({ query: 'carbon footprint', language: 'en' }));
    expect(screen.getByRole('link', { name: /Carbon Footprints/, hidden: true })).toHaveAttribute('href', '/domains/climate#footprints');
    expect(screen.getByText('External articles')).toBeInTheDocument();
  });
});

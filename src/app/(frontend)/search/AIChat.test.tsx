import { StrictMode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/components/LanguageProvider';
import type { ChatReply } from '@/lib/api/ai-search/contract';

const router = { replace: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
import { AIChat, SiteResultsPanel } from './AIChat';

const answer = (over: Partial<ChatReply> = {}): Omit<ChatReply, 'request_id'> => ({
  schema_version: '1.0', status: 'complete', refusal: null, basis: 'knowledge', answer: 'Brasília.', cut_short: false, sources: [],
  answered_at: '2026-12-31T09:00:00.000Z', enerqa: null, pages: [], contact: false, context: 'none', ...over });
const card = { page: { title: 'Carbon Footprints', category: 'Capability', url: '/domains/climate#footprints', text: 'A reliable baseline comes first.' }, more: [{ title: 'ESG Readiness Tool', category: 'Tool', url: '/tools/esg' }], contact: false };

type Call = { method: string; body: Record<string, unknown>; signal?: AbortSignal };
let calls: Call[];
let respond: (call: Call) => Promise<Response> | Response;
const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status });
const refuse = (code: string, status: number, retry: number | null = null) => (call: Call) => json({ request_id: call.body.request_id, error: { code, message: 'server words', retry_after_seconds: retry } }, status);
const reply = (over?: Partial<ChatReply>) => (call: Call) => (call.method === 'POST' ? json({ ...answer(over), request_id: call.body.request_id }) : new Response(null, { status: 204 }));
const posts = () => calls.filter(call => call.method === 'POST');

beforeEach(() => {
  calls = []; respond = reply(); sessionStorage.clear(); router.replace.mockReset();
  Element.prototype.scrollIntoView = vi.fn(); // jsdom has no layout
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
    const call = { method: init.method!, body: JSON.parse(String(init.body)), signal: init.signal ?? undefined };
    calls.push(call);
    return respond(call);
  }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

const page = (q = '', language: 'en' | 'ar' = 'en', results?: React.ReactNode) =>
  <LanguageProvider language={language}><AIChat q={q} heading="Ask and Explore" privacyHref="/privacy" suggestions={<p>Suggestions</p>}>{results}</AIChat></LanguageProvider>;
const box = () => screen.getByRole('textbox') as HTMLTextAreaElement;
const type = (text: string) => fireEvent.change(box(), { target: { value: text } });
const enter = (more = {}) => fireEvent.keyDown(box(), { key: 'Enter', ...more });
const never = () => new Promise<Response>(() => {});
/** The visible conversation. The same sentence also stands in a hidden line that screen readers read out. */
const shown = (text: string | RegExp) => screen.findByText(text, { selector: 'article p' });

describe('opening /search?q=…', () => {
  it('asks the question once, even when React runs effects twice', async () => {
    render(<StrictMode>{page('Capital of Brazil?')}</StrictMode>);
    expect(await screen.findByText('Brasília.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Capital of Brazil?' })).toBeInTheDocument();
    expect(posts()).toHaveLength(1);
    expect(posts()[0].body).toEqual({ request_id: expect.stringMatching(/^[0-9a-f-]{36}$/), query: 'Capital of Brazil?', locale: 'en', previous_request_id: null });
  });

  it('shows honest progress without claiming a search, and later says the answer is ready', async () => {
    let finish!: (response: Response) => void;
    respond = () => new Promise(resolve => { finish = resolve; });
    render(page('Capital of Brazil?'));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(screen.getByRole('status')).toHaveTextContent('Preparing your answer');
    expect(document.body.textContent).not.toMatch(/searching/i);
    await act(async () => finish(reply()(calls[0]) as Response));
    expect(screen.getByRole('status')).toHaveTextContent('The answer is ready.');
  });

  it('does not ask again after a reload: the conversation comes back from the browser tab', async () => {
    const first = render(page('Capital of Brazil?'));
    await screen.findByText('Brasília.');
    first.unmount();
    render(page('Capital of Brazil?'));
    expect(await screen.findByText('Brasília.')).toBeInTheDocument();
    expect(posts()).toHaveLength(1);
  });

  it('picks up an unfinished question with the same id, so it is never paid for twice', async () => {
    respond = never;
    const first = render(page('Capital of Brazil?'));
    await waitFor(() => expect(posts()).toHaveLength(1));
    first.unmount();
    respond = reply();
    render(page('Capital of Brazil?'));
    await screen.findByText('Brasília.');
    expect(posts().map(call => call.body.request_id)).toEqual([posts()[0].body.request_id, posts()[0].body.request_id]);
    expect(calls.some(call => call.method === 'DELETE')).toBe(false); // leaving is not the same as pressing Stop
  });

  it('fetches the finished answer after a reload that cut the connection, instead of showing an error', async () => {
    respond = () => Promise.reject(new TypeError('Failed to fetch')); // what a browser does to a request when the page is left
    const first = render(page('Capital of Brazil?'));
    await shown(/could not be delivered/);
    first.unmount();
    respond = reply();
    render(page('Capital of Brazil?'));
    await screen.findByText('Brasília.');
    expect(posts()[1].body.request_id).toBe(posts()[0].body.request_id);
  });

  it('does the same when the Back button brings the frozen page back', async () => {
    respond = () => Promise.reject(new TypeError('Failed to fetch'));
    render(page('Capital of Brazil?'));
    await shown(/could not be delivered/);
    respond = reply();
    fireEvent(window, Object.assign(new Event('pageshow'), { persisted: true }));
    await screen.findByText('Brasília.');
    expect(posts()[1].body.request_id).toBe(posts()[0].body.request_id);
  });

  it('starts a new conversation when the address holds a new question', async () => {
    const view = render(page('Capital of Brazil?'));
    await screen.findByText('Brasília.');
    respond = reply({ answer: 'Paris.' });
    view.rerender(page('Capital of France?'));
    expect(await screen.findByText('Paris.')).toBeInTheDocument();
    expect(screen.queryByText('Brasília.')).toBeNull();
    expect(posts()[1].body.previous_request_id).toBeNull();
  });

  it('forgets a conversation after 24 hours, like the server does', async () => {
    const first = render(page('Capital of Brazil?'));
    await screen.findByText('Brasília.');
    first.unmount();
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 86_400_001);
    render(page('Capital of Brazil?'));
    await waitFor(() => expect(posts()).toHaveLength(2));
    vi.mocked(Date.now).mockRestore();
  });
});

describe('Enerqa first', () => {
  it('shows the Enerqa part above the general answer', async () => {
    respond = reply({ enerqa: card, answer: 'Add up your emissions.' });
    render(page('How do I calculate a carbon footprint?'));
    const enerqa = await screen.findByRole('region', { name: 'From Enerqa' });
    expect(within(enerqa).getByRole('link', { name: 'Carbon Footprints' })).toHaveAttribute('href', '/domains/climate#footprints');
    expect(enerqa).toHaveTextContent('A reliable baseline comes first.');
    expect(within(enerqa).getByRole('link', { name: 'ESG Readiness Tool' })).toHaveAttribute('href', '/tools/esg');
    expect(within(enerqa).queryByRole('link', { name: /contact/i })).toBeNull();
    expect(enerqa.compareDocumentPosition(screen.getByText('Add up your emissions.'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('says nothing about Enerqa when the question has nothing to do with it', async () => {
    render(page('Capital of Brazil?'));
    const turn = (await screen.findByText('Brasília.')).closest('article')!;
    expect(turn.textContent).not.toMatch(/enerqa/i);
  });

  it('offers contact only when the visitor asked for it', async () => {
    respond = reply({ enerqa: { ...card, contact: true } });
    render(page('We need an energy audit'));
    expect(await screen.findByRole('link', { name: 'Contact Enerqa' })).toHaveAttribute('href', '/contact?intent=project');
  });

  it('answers a question about Enerqa itself inside the Enerqa part, with the pages it came from', async () => {
    respond = reply({ basis: 'enerqa_pages', answer: 'Offices in **London** and Doha.', pages: [{ title: 'Contact Enerqa', category: 'Company', url: '/contact' }], contact: true });
    render(page('Where are your offices?'));
    const enerqa = await screen.findByRole('region', { name: 'From Enerqa' });
    expect(enerqa).toHaveTextContent('Offices in London and Doha.');
    expect(enerqa).toHaveTextContent('Written only from pages on this website.');
    expect(within(enerqa).getAllByRole('link', { name: 'Contact Enerqa' })).toHaveLength(1); // not once as a page and again as a button
    expect(screen.queryByRole('heading', { name: 'Answer' })).toBeNull();
  });
});

describe('what the answer rests on', () => {
  it.each([
    ['knowledge', 'Written from general knowledge, not checked against live sources.'],
    ['unverified', 'The web was searched, but no source could be linked. Treat this answer as unconfirmed.'],
    ['search_failed', 'The web search did not work, so this answer could not be checked against live sources.'],
    ['search_paused', 'Web search is paused at the moment, so this answer could not be checked against live sources.'],
  ] as const)('%s', async (basis, sentence) => {
    respond = reply({ basis });
    render(page('A question'));
    expect(await screen.findByText(sentence)).toBeInTheDocument();
  });

  it('dates and lists the sources of a searched answer', async () => {
    respond = reply({ basis: 'web', answer: 'It is 25 [qcb.gov.qa](#source-1).', sources: [{ id: 'source-1', title: 'Policy rate', url: 'https://qcb.gov.qa/rate', site: 'qcb.gov.qa' }] });
    render(page('Policy rate?'));
    expect(await screen.findByText('Based on web sources found on 31 December 2026.')).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Sources' });
    expect(within(list).getByRole('link', { name: /Policy rate/ })).toHaveAttribute('href', 'https://qcb.gov.qa/rate');
  });

  it('says when an answer stops early, and when earlier questions could not be used', async () => {
    respond = reply({ cut_short: true, context: 'lost' });
    render(page('A long one'));
    expect(await screen.findByText('This answer reached its length limit. You can ask for the rest.')).toBeInTheDocument();
    expect(screen.getByText('Your earlier questions were no longer available, so this answer does not use them.')).toBeInTheDocument();
  });

  it('declines plainly, and gives help instead of a refusal to someone in crisis', async () => {
    respond = reply({ status: 'refused', refusal: 'policy', answer: '', basis: 'none' });
    const first = render(page('Something harmful'));
    expect(await screen.findByText('This request cannot be answered. Try a different question.')).toBeInTheDocument();
    first.unmount();
    respond = reply({ status: 'refused', refusal: 'self_harm', answer: '', basis: 'none' });
    render(page('I want to hurt myself'));
    expect(await screen.findByText(/please talk to someone now/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '116 123' })).toHaveAttribute('href', 'tel:116123');
  });
});

describe('asking on the page', () => {
  it('sends with Enter, adds a line with Shift+Enter, and builds on the answer before', async () => {
    render(page('Capital of Brazil?'));
    await screen.findByText('Brasília.');
    type('How many people live there?');
    enter({ shiftKey: true });
    enter({ isComposing: true }); // choosing a word in an input method, not sending
    expect(posts()).toHaveLength(1);
    respond = reply({ answer: 'About 2.9 million.', context: 'used' });
    enter();
    expect(await screen.findByText('About 2.9 million.')).toBeInTheDocument();
    expect(posts()[1].body).toMatchObject({ query: 'How many people live there?', previous_request_id: posts()[0].body.request_id });
    expect(box()).toHaveValue('');
    expect(screen.getByText('Brasília.')).toBeInTheDocument();
  });

  it('sends nothing for an empty or too long question, and says why', async () => {
    render(page());
    enter();
    type('x'.repeat(2001));
    enter();
    expect(screen.getByText('Your question is too long. Please shorten it to 2,000 characters.')).toBeInTheDocument();
    expect(box()).toHaveValue('x'.repeat(2001)); // nothing is cut off silently
    expect(posts()).toHaveLength(0);
  });

  it('keeps what you type while an answer is on its way, and sends one question at a time', async () => {
    respond = never;
    render(page('Capital of Brazil?'));
    await waitFor(() => expect(posts()).toHaveLength(1));
    type('And of Peru?');
    enter();
    expect(posts()).toHaveLength(1);
    expect(box()).toHaveValue('And of Peru?');
  });
});

describe('when something goes wrong', () => {
  it('Stop ends the wait, tells the server, and allows another try as a new question', async () => {
    respond = call => (call.method === 'POST' ? never() : new Response(null, { status: 204 }));
    render(page('Capital of Brazil?'));
    await waitFor(() => expect(posts()).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(posts()[0].signal?.aborted).toBe(true);
    expect(calls.at(-1)).toMatchObject({ method: 'DELETE', body: { request_id: posts()[0].body.request_id } });
    respond = reply();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await screen.findByText('Brasília.');
    expect(posts()[1].body.request_id).not.toBe(posts()[0].body.request_id);
  });

  it.each([
    ['busy', 429, 'The assistant is busy with another question. Please try again in a moment.'],
    ['budget', 503, 'AI answers are paused at the moment.'],
    ['timeout', 503, 'The answer took too long. Please try again.'],
    ['unavailable', 503, 'AI answers are temporarily unavailable. Please try again in a few minutes.'],
    ['duplicate', 409, 'This question was interrupted before its answer arrived. You can ask it again.'],
  ])('explains "%s" in plain words', async (code, status, sentence) => {
    respond = refuse(code, status);
    render(page('Capital of Brazil?'));
    expect(await shown(sentence)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(sentence); // read out as well
    expect(document.body.textContent).not.toContain('server words');
  });

  it('says from what time the visitor can ask again', async () => {
    respond = refuse('rate_limited', 429, 60);
    render(page('Capital of Brazil?'));
    const time = new Date(Date.now() + 60_000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    expect((await shown(/You have reached the question limit for now/)).textContent).toContain(time.slice(0, 3));
  });

  it('retries a lost connection with the same id: the server may already have the answer', async () => {
    respond = () => Promise.reject(new TypeError('Failed to fetch'));
    render(page('Capital of Brazil?'));
    expect(await shown('The answer could not be delivered. Check your internet connection and try again.')).toBeInTheDocument();
    respond = reply();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('Brasília.');
    expect(posts()[1].body.request_id).toBe(posts()[0].body.request_id);
  });

  it('opens the website results by itself when the AI cannot answer, and keeps them closed otherwise', async () => {
    const results = <SiteResultsPanel><p>GHG Inventories</p></SiteResultsPanel>;
    const first = render(page('carbon', 'en', results));
    await screen.findByText('Brasília.');
    expect(screen.getByText('GHG Inventories').closest('details')).not.toHaveAttribute('open');
    first.unmount(); sessionStorage.clear();
    respond = refuse('unavailable', 503);
    render(page('carbon', 'en', results));
    await shown(/temporarily unavailable/);
    expect(screen.getByText('GHG Inventories').closest('details')).toHaveAttribute('open');
  });
});

describe('the controls', () => {
  it('clears the conversation here and on the server, and leaves the question out of the address', async () => {
    render(page('Capital of Brazil?', 'en', <p>Site results</p>));
    await screen.findByText('Brasília.');
    fireEvent.click(screen.getByRole('button', { name: 'Clear conversation' }));
    expect(screen.queryByText('Brasília.')).toBeNull();
    expect(screen.queryByText('Site results')).toBeNull();
    expect(calls.at(-1)).toMatchObject({ method: 'DELETE', body: { request_id: null } });
    expect(sessionStorage).toHaveLength(0);
    expect(router.replace).toHaveBeenCalledWith('/search', expect.anything());
    expect(box()).toHaveFocus();
  });

  it('saves whether the answer helped', async () => {
    render(page('Capital of Brazil?'));
    await screen.findByText('Brasília.');
    fireEvent.click(screen.getByRole('button', { name: 'Not helpful' }));
    expect(await screen.findByText('Thank you for your feedback.')).toBeInTheDocument();
    expect(calls.at(-1)).toMatchObject({ method: 'PATCH', body: { request_id: posts()[0].body.request_id, helpful: false } });
    expect(screen.getByRole('button', { name: 'Not helpful' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('admits when the feedback could not be saved', async () => {
    render(page('Capital of Brazil?'));
    await screen.findByText('Brasília.');
    respond = refuse('unavailable', 503);
    fireEvent.click(screen.getByRole('button', { name: 'Helpful' }));
    expect(await screen.findByText('Your feedback could not be saved.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Helpful' })).toHaveAttribute('aria-pressed', 'false');
  });
});

describe('in Arabic', () => {
  it('uses Arabic words, Arabic page links and an Arabic request', async () => {
    respond = reply({ enerqa: card, answer: 'برازيليا.' });
    render(page('ما هي عاصمة البرازيل؟', 'ar'));
    const enerqa = await screen.findByRole('region', { name: 'من إنيرقا' });
    expect(within(enerqa).getByRole('link', { name: 'Carbon Footprints' })).toHaveAttribute('href', '/ar/domains/climate#footprints');
    expect(posts()[0].body.locale).toBe('ar');
    expect(screen.getByRole('button', { name: 'امسح المحادثة' })).toBeInTheDocument();
    // Every fixed sentence is translated: no English is left apart from the page titles in this test.
    const text = document.body.textContent!.replace(/Ask and Explore|Carbon Footprints|ESG Readiness Tool|A reliable baseline comes first\.|Suggestions/g, '');
    expect(text).not.toMatch(/[a-z]{3,}/i);
  });
});

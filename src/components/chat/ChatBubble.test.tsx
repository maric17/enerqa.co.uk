import { StrictMode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/components/LanguageProvider';
import type { ChatReply } from '@/lib/api/ai-search/contract';

const place = vi.hoisted(() => ({ path: '/about' }));
vi.mock('next/navigation', () => ({ usePathname: () => place.path }));
import { ChatBubble } from './ChatBubble';

const answer = (over: Partial<ChatReply> = {}): Omit<ChatReply, 'request_id'> => ({
  schema_version: '1.0', status: 'complete', refusal: null, basis: 'knowledge', answer: 'Brasília.', cut_short: false, sources: [],
  answered_at: '2026-12-31T09:00:00.000Z', enerqa: null, pages: [], contact: false, context: 'none', ...over });
const card = { page: { title: 'Carbon Footprints', category: 'Capability', url: '/domains/climate#footprints', text: 'A reliable baseline comes first.' }, more: [], contact: false };

type Call = { method: string; body: Record<string, unknown> };
let calls: Call[];
let status: () => Promise<Response> | Response;
let respond: (call: Call) => Promise<Response> | Response;
let phone: boolean;
const json = (body: object, code = 200) => new Response(JSON.stringify(body), { status: code });
const reply = (over?: Partial<ChatReply>) => (call: Call) => (call.method === 'POST' ? json({ ...answer(over), request_id: call.body.request_id }) : new Response(null, { status: 204 }));
const posts = () => calls.filter(call => call.method === 'POST');

beforeEach(() => {
  calls = []; phone = false; place.path = '/about'; sessionStorage.clear();
  status = () => json({ enabled: true });
  respond = reply();
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    if (!init?.method) return status(); // the only plain GET: "is the chat switched on?"
    const call = { method: init.method, body: JSON.parse(String(init.body)) };
    calls.push(call);
    return respond(call);
  }));
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: phone && /width|coarse/.test(query) }));
  // jsdom has no layout and knows <dialog>, but not its methods.
  const dialog = HTMLDialogElement.prototype;
  dialog.show = function () { this.open = true; this.dataset.mode = 'window'; };
  dialog.showModal = function () { this.open = true; this.dataset.mode = 'modal'; };
  dialog.close = function () { if (this.open) { this.open = false; setTimeout(() => this.dispatchEvent(new Event('close'))); } }; // a browser reports it a moment later
});
afterEach(() => vi.unstubAllGlobals());

const site = (language: 'en' | 'ar' = 'en') => <LanguageProvider language={language}><ChatBubble privacyHref="/privacy" /></LanguageProvider>;
const bubble = (name = 'Ask anything') => screen.findByRole('button', { name });
const panel = () => screen.findByRole('dialog', { name: 'Ask anything' });
const box = () => screen.getByRole('textbox') as HTMLTextAreaElement;
async function openChat() { fireEvent.click(await bubble()); return panel(); }
function ask(text: string) { fireEvent.change(box(), { target: { value: text } }); fireEvent.keyDown(box(), { key: 'Enter' }); }
function follow(link: HTMLElement) { link.addEventListener('click', event => event.preventDefault()); fireEvent.click(link); } // jsdom cannot open pages
const settled = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });

describe('where and when the bubble shows', () => {
  it('waits until the server says that the chat is on', async () => {
    let tell!: (response: Response) => void;
    status = () => new Promise(resolve => { tell = resolve; });
    render(site());
    await settled();
    expect(screen.queryByRole('button')).toBeNull();
    await act(async () => tell(json({ enabled: true })));
    expect(await bubble()).toBeVisible();
  });

  it.each([
    ['is switched off', () => json({ enabled: false })],
    ['cannot be reached', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['answers with an error page', () => new Response('<html>', { status: 502 })],
  ])('stays away when the chat %s', async (_name, answerOf) => {
    status = answerOf;
    const { container } = render(site());
    await settled();
    expect(container).toBeEmptyDOMElement();
  });

  it.each(['/search', '/ar/search'])('is not on %s, which is the chat itself', async path => {
    place.path = path;
    const { container } = render(site());
    await settled();
    expect(container).toBeEmptyDOMElement();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('making way for tabs and buttons that end in its corner', () => {
  // jsdom has no layout, so the places are written down here: a window of 1366 x 768, and the homepage's tabs in it.
  function mark(top: number, bottom: number, left = 0, right = 1366) {
    const element = document.body.appendChild(document.createElement('div'));
    element.dataset.keepClear = '';
    element.getBoundingClientRect = () => ({ left, right, top: top - window.scrollY, bottom: bottom - window.scrollY }) as DOMRect;
  }
  const addTabs = (top: number) => mark(top, top + 63);
  const raised = async (name?: string) => (await bubble(name)).style.marginBottom;
  function scrollTo(y: number) { vi.stubGlobal('scrollY', y); fireEvent.scroll(window); }
  beforeEach(() => { vi.stubGlobal('innerWidth', 1366); vi.stubGlobal('innerHeight', 768); });
  afterEach(() => document.querySelectorAll('[data-keep-clear]').forEach(element => element.remove()));

  it('stands above them at the top of the page, and in its corner once the visitor reads on', async () => {
    addTabs(695);
    render(site());
    expect(await raised()).toBe('65px'); // 12px above the tabs
    scrollTo(60);
    expect(await raised()).toBe('65px'); // it does not move about during the first turns of the wheel
    scrollTo(400);
    expect(await raised()).toBe('0px');
  });

  it('shows its words only at the top of a page, and only where it does not stand on a picture', async () => {
    render(site());
    expect(await bubble()).toHaveAttribute('data-words', 'true');
    scrollTo(400);
    expect(await bubble()).toHaveAttribute('data-words', 'false');
    addTabs(695);
    scrollTo(0);
    expect(await bubble()).toHaveAttribute('data-words', 'false');
  });

  it.each([['higher up', 300], ['below the screen', 800]])('stays in its corner when they are %s', async (_where, top) => {
    addTabs(top);
    render(site());
    expect(await raised()).toBe('0px');
  });

  it('stands above a second one too, if the first pushes it there', async () => {
    mark(620, 640, 1200, 1300); // a link just above the tabs
    addTabs(695);
    render(site());
    expect(await raised()).toBe('140px'); // 12px above the link
  });

  it('cares only about its own side, which is the left in Arabic', async () => {
    mark(700, 720, 40, 120);
    const { unmount } = render(site());
    expect(await raised()).toBe('0px');
    unmount();
    render(site('ar'));
    expect(await raised('اسأل عن أي شيء')).toBe('60px');
  });

  it('looks again when a link opens another page', async () => {
    const { rerender } = render(site());
    expect(await raised()).toBe('0px');
    addTabs(695);
    place.path = '/';
    rerender(site());
    expect(await raised()).toBe('65px');
  });
});

describe('opening and closing', () => {
  it('opens a window beside the page with the cursor in the question box', async () => {
    render(site());
    const dialog = await openChat();
    expect(dialog).toHaveAttribute('data-mode', 'window'); // the page behind stays usable
    expect(box()).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Ask anything' })).toBeNull(); // the window takes its place
    expect(posts()).toHaveLength(0);
  });

  it('stays open when React runs effects twice, as it does in development', async () => {
    render(<StrictMode>{site()}</StrictMode>);
    await openChat();
    await settled();
    expect(await panel()).toBeVisible();
  });

  it('notices when the browser closes it by itself, as with the Back gesture on Android', async () => {
    render(site());
    (await openChat() as HTMLDialogElement).close();
    expect(await bubble()).toHaveFocus();
  });

  it('covers the page on a phone, and leaves the keyboard closed so the text can be read', async () => {
    phone = true;
    render(site());
    expect(await openChat()).toHaveAttribute('data-mode', 'modal');
    expect(box()).not.toHaveFocus();
  });

  it.each([
    ['the close button', () => fireEvent.click(screen.getByRole('button', { name: 'Close chat' }))],
    ['Escape', () => fireEvent.keyDown(box(), { key: 'Escape' })],
  ])('%s closes it and hands the focus back to the bubble', async (_name, close) => {
    render(site());
    await openChat();
    close();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await bubble()).toHaveFocus();
  });

  it('still receives an answer while it is closed, and does not ask twice', async () => {
    let finish!: (response: Response) => void;
    respond = () => new Promise(resolve => { finish = resolve; });
    render(site());
    await openChat();
    ask('Capital of Brazil?');
    await waitFor(() => expect(posts()).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'Close chat' }));
    await act(async () => finish(reply()(calls[0]) as Response));
    await openChat();
    expect(screen.getByText('Brasília.')).toBeVisible();
    expect(posts()).toHaveLength(1);
  });

  it('stays open beside the page a link leads to, but makes way on a phone', async () => {
    respond = reply({ enerqa: card });
    const first = render(site());
    await openChat();
    ask('How do I calculate a carbon footprint?');
    follow(await screen.findByRole('link', { name: 'Carbon Footprints' }));
    expect(await panel()).toBeVisible();
    first.unmount(); sessionStorage.clear(); phone = true;
    render(site());
    await openChat();
    ask('How do I calculate a carbon footprint?');
    follow(await screen.findByRole('link', { name: 'Carbon Footprints' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('asking in the window', () => {
  it('answers any question, and says nothing about Enerqa when it has nothing to do with it', async () => {
    render(site());
    await openChat();
    ask('Capital of Brazil?');
    const turn = (await screen.findByText('Brasília.')).closest('article')!;
    expect(within(turn).getByRole('heading', { name: 'Capital of Brazil?' })).toBeInTheDocument();
    expect(turn.textContent).not.toMatch(/enerqa/i);
    expect(posts()[0].body).toMatchObject({ query: 'Capital of Brazil?', locale: 'en', previous_request_id: null });
  });

  it('puts the Enerqa part first when the question relates to it', async () => {
    respond = reply({ enerqa: card, answer: 'Add up your emissions.' });
    render(site());
    await openChat();
    ask('How do I calculate a carbon footprint?');
    const enerqa = await screen.findByRole('region', { name: 'From Enerqa' });
    expect(enerqa).toHaveTextContent('A reliable baseline comes first.');
    expect(enerqa.compareDocumentPosition(screen.getByText('Add up your emissions.'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('shows before the first question that any subject is welcome, not only Enerqa’s own', async () => {
    render(site());
    const dialog = await openChat();
    expect(dialog).toHaveTextContent('Ask about any subject, from cooking to climate. When your question relates to Enerqa’s work, that part comes first, followed by a general answer.');
    const examples = within(dialog).getAllByRole('button').filter(button => button.textContent).map(button => button.textContent);
    expect(examples).toEqual(['How can a climate project attract finance?', 'Recommend a film for tonight', 'Write a polite email to move a meeting']);
  });

  it('asks an example question with one click', async () => {
    render(site());
    await openChat();
    fireEvent.click(screen.getByRole('button', { name: 'Recommend a film for tonight' }));
    await screen.findByText('Brasília.');
    expect(posts()[0].body.query).toBe('Recommend a film for tonight');
    expect(screen.queryByRole('button', { name: 'Write a polite email to move a meeting' })).toBeNull(); // they make room for the answer
  });

  it('warns about mistakes and links the privacy notice before anything is asked', async () => {
    render(site());
    const dialog = await openChat();
    expect(dialog).toHaveTextContent('AI answers can make mistakes. Check the linked sources. Please do not share confidential information.');
    expect(within(dialog).getByRole('link', { name: 'Read our Privacy Notice' })).toHaveAttribute('href', '/privacy');
  });
});

describe('one conversation for the whole site', () => {
  const id = '7f1c1d9e-0c65-4f0e-9d0b-0d6a4a1f7c11';
  const onSearchPage = (q: string) => sessionStorage.setItem('enerqa-chat-1', JSON.stringify([{ q, at: Date.now(), turns: [{ id, question: 'Capital of Brazil?', state: 'done', reply: { ...answer(), request_id: id } }] }]));

  it('carries on with the conversation from the search page, without paying for it again', async () => {
    onSearchPage('Capital of Brazil?');
    render(site());
    await openChat();
    expect(await screen.findByText('Brasília.')).toBeVisible();
    expect(posts()).toHaveLength(0);
    respond = reply({ answer: 'About 2.9 million.', context: 'used' });
    ask('How many people live there?');
    await screen.findByText('About 2.9 million.');
    expect(posts()[0].body.previous_request_id).toBe(id);
    expect(screen.getByRole('link', { name: 'Open on the full page' })).toHaveAttribute('href', '/search?q=Capital%20of%20Brazil%3F');
  });

  it('shows the search page the conversation that began in the bubble', async () => {
    render(site());
    await openChat();
    ask('Capital of Brazil?');
    await screen.findByText('Brasília.');
    expect(screen.getByRole('link', { name: 'Open on the full page' })).toHaveAttribute('href', '/search');
    expect(JSON.parse(sessionStorage.getItem('enerqa-chat-1')!)).toMatchObject([{ q: '', turns: [{ question: 'Capital of Brazil?', state: 'done' }] }]);
  });

  it('clears it here and on the server, and starts afresh', async () => {
    onSearchPage('Capital of Brazil?');
    render(site());
    await openChat();
    fireEvent.click(await screen.findByRole('button', { name: 'Clear conversation' }));
    expect(screen.queryByText('Brasília.')).toBeNull();
    expect(calls.at(-1)).toMatchObject({ method: 'DELETE', body: { request_id: null } });
    expect(sessionStorage).toHaveLength(0);
    expect(box()).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Open on the full page' })).toHaveAttribute('href', '/search'); // not the old question
  });
});

describe('in Arabic', () => {
  it('has no English left', async () => {
    place.path = '/ar/about';
    render(site('ar'));
    fireEvent.click(await bubble('اسأل عن أي شيء'));
    const dialog = await screen.findByRole('dialog', { name: 'اسأل عن أي شيء' });
    expect(dialog.textContent).not.toMatch(/[a-z]{3,}/i);
    for (const control of dialog.querySelectorAll('[aria-label]')) expect(control.getAttribute('aria-label')).not.toMatch(/[a-z]{3,}/i);
    respond = reply({ answer: 'برازيليا.' });
    ask('ما هي عاصمة البرازيل؟');
    await screen.findByText('برازيليا.');
    expect(posts()[0].body.locale).toBe('ar');
    expect(screen.getByRole('link', { name: 'افتح في صفحة كاملة' })).toHaveAttribute('href', '/ar/search');
  });
});

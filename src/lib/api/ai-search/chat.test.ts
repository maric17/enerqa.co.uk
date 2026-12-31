import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IndexEntry } from '@/app/(frontend)/search/searchIndex';

const openai = vi.hoisted(() => ({ create: vi.fn(), moderate: vi.fn(), options: [] as unknown[] }));
vi.mock('openai', () => ({ default: class { constructor(o: unknown) { openai.options.push(o); } responses = { create: openai.create }; moderations = { create: openai.moderate }; } }));

import type { Response } from 'openai/resources/responses/responses';
import { answerQuestion } from './chat';
import { AI_SEARCH_CONFIG, costOf } from './config';
import { Meter } from './provider';
import { historyFor, newSession, rememberTurn } from './session';

const GHG = '/domains/climate-action-carbon-management#ghg-inventories-carbon-footprints-baselines';
const entries: IndexEntry[] = [{ title: 'GHG Inventories', url: GHG, group: 'domains', category: 'Capability', excerpt: 'Reliable climate decisions begin with credible emissions data.' }];
const usage = { input_tokens: 1000, input_tokens_details: { cached_tokens: 100, cache_write_tokens: 50 }, output_tokens: 200 };
const clean = { type: 'moderation_result', category_scores: { violence: 0.01 } };
const say = (text: string, over: object = {}) => ({ status: 'completed', output_text: text, usage, moderation: { input: clean, output: clean },
  output: [{ type: 'message', content: [{ type: 'output_text', text, annotations: [] }] }], ...over });

/** Which of the three calls a request is, told apart by its instructions. */
const kind = (body: { instructions: string }) => (body.instructions.startsWith('You sort') ? 'decision' : body.instructions.startsWith('You answer questions about Enerqa') ? 'company' : 'answer');
const sent = () => openai.create.mock.calls.map(([body]) => kind(body));
const bodyOf = (name: string) => openai.create.mock.calls.map(([body]) => body).find(body => kind(body) === name);

let decision: object | Error; let answer: object | Error; let company: object | Error;
const choose = (over: object = {}) => ({ subject: 's', relation: 'unrelated', page_ids: [], wants_contact: false, promotions: 'unchanged', ...over });
const related = choose({ relation: 'related', page_ids: ['p3'] });

beforeEach(() => {
  vi.stubEnv('OPENAI_API_KEY', ' test-key ');
  openai.options.length = 0;
  openai.moderate.mockReset().mockResolvedValue({ results: [{ category_scores: { violence: 0.01 } }] });
  decision = choose(); answer = say('Brasília is the capital.'); company = say(JSON.stringify({ answer: 'It is a consultancy.', page_ids: ['p1'] }));
  openai.create.mockReset().mockImplementation(async (body: { instructions: string }) => {
    const result = { decision: decision instanceof Error || 'status' in decision ? decision : say(JSON.stringify(decision)), answer, company }[kind(body)];
    if (result instanceof Error) throw result;
    return result;
  });
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

const ask = (question: string, over: Partial<Parameters<typeof answerQuestion>[0]> = {}) => answerQuestion({
  question, language: 'en', history: [], promotionsOff: false, searchAllowed: true, safetyId: 'hash', loadIndex: async () => entries,
  meter: new Meter(), isStopped: () => false, deadline: new AbortController().signal, now: new Date('2026-12-31T10:00:00Z'), ...over });

describe('a general question', () => {
  it('gets a plain answer and not a word about Enerqa', async () => {
    const { reply } = await ask('What is the capital of Brazil?');
    expect(reply).toMatchObject({ status: 'complete', basis: 'knowledge', answer: 'Brasília is the capital.', enerqa: null, pages: [], contact: false });
    expect(sent().sort()).toEqual(['answer', 'decision']);
  });

  it('is sent with the agreed settings', async () => {
    await ask('What is the capital of Brazil?');
    expect(openai.options[0]).toMatchObject({ apiKey: 'test-key', maxRetries: 0 });
    expect(bodyOf('answer')).toMatchObject({
      model: AI_SEARCH_CONFIG.model, store: false, service_tier: 'default', tool_choice: 'auto', max_tool_calls: 3, max_output_tokens: 2400, safety_identifier: 'hash',
      tools: [{ type: 'web_search', external_web_access: true, filters: { blocked_domains: ['enerqa.co.uk'] } }],
      input: [{ role: 'user', content: 'What is the capital of Brazil?' }],
    });
    expect(bodyOf('answer').instructions).toContain('31 December 2026');
    expect(bodyOf('decision')).toMatchObject({ model: AI_SEARCH_CONFIG.model, store: false, text: { format: { type: 'json_schema', strict: true } } });
    expect(bodyOf('decision').tools).toBeUndefined();
  });

  it('is answered from general knowledge, and labelled so, when web search is paused', async () => {
    const { reply } = await ask('Oil price today?', { searchAllowed: false });
    expect(bodyOf('answer').tools).toBeUndefined();
    expect(reply.basis).toBe('search_paused');
  });

  it('still gets its answer when the relevance step fails, or the site index is down', async () => {
    decision = new Error('down');
    expect((await ask('What is the capital of Brazil?')).reply).toMatchObject({ status: 'complete', enerqa: null });
    decision = related;
    expect((await ask('Carbon footprint?', { loadIndex: async () => { throw new Error('db'); } })).reply).toMatchObject({ status: 'complete', enerqa: null });
  });

  it('carries the earlier turns, without their citation links', async () => {
    const history = [{ id: '1', previous: null, question: 'Capital of Brazil?', answer: 'Brasília [a.org](#source-1).', aboutEnerqa: false, page: null }];
    await ask('How many people live there?', { history });
    expect(bodyOf('answer').input).toEqual([{ role: 'user', content: 'Capital of Brazil?' }, { role: 'assistant', content: 'Brasília.' }, { role: 'user', content: 'How many people live there?' }]);
  });
});

describe('a question related to what Enerqa does', () => {
  it('shows Enerqa’s own page above the general answer', async () => {
    decision = related; answer = say('Add up Scope 1, 2 and 3.');
    const { reply, turn } = await ask('How do I calculate our carbon footprint?');
    expect(reply.enerqa).toEqual({ page: { title: 'GHG Inventories', category: 'Capability', url: GHG, text: entries[0].excerpt }, more: [], contact: false });
    expect(reply.answer).toBe('Add up Scope 1, 2 and 3.');
    expect(turn).toMatchObject({ aboutEnerqa: false, page: 'GHG Inventories' });
  });

  it('adds a contact link only when help is asked for', async () => {
    decision = { ...related, wants_contact: true };
    expect((await ask('We need a consultant for our inventory')).reply.enerqa!.contact).toBe(true);
  });

  it('honours "no promotions please" now and later, until the visitor takes it back', async () => {
    decision = { ...related, promotions: 'stop' };
    const first = await ask('No promotions please. How do I calculate a carbon footprint?');
    expect(first).toMatchObject({ promotionsOff: true, reply: { enerqa: null, status: 'complete' } });
    decision = related;
    expect(await ask('And Scope 3?', { promotionsOff: true })).toMatchObject({ promotionsOff: true, reply: { enerqa: null } });
    decision = { ...related, promotions: 'allow' };
    expect((await ask('You may show Enerqa again', { promotionsOff: true })).reply.enerqa).not.toBeNull();
  });
});

describe('a question about Enerqa itself', () => {
  beforeEach(() => { decision = choose({ relation: 'about_enerqa', page_ids: ['p1'], wants_contact: true }); });

  it('is answered from Enerqa’s pages only, with no web search and links made by the site', async () => {
    const { reply, turn } = await ask('What does Enerqa do?', { promotionsOff: true });
    expect(sent()).toEqual(['decision', 'company']); // no general answer was bought
    expect(bodyOf('company').tools).toBeUndefined();
    expect(JSON.stringify(bodyOf('company').input)).toContain('info@enerqa.co.uk');
    expect(reply).toMatchObject({ basis: 'enerqa_pages', answer: 'It is a consultancy.', enerqa: null, contact: true, pages: [{ title: 'About Enerqa', url: '/about' }] });
    expect(turn.aboutEnerqa).toBe(true);
  });

  it('drops links and unknown pages the model writes', async () => {
    company = say(JSON.stringify({ answer: 'See [our site](https://fake.example/x) or https://fake.example.', page_ids: ['p77'] }));
    const { reply } = await ask('What does Enerqa do?');
    expect(reply.answer).not.toContain('fake.example');
    expect(reply.pages.map(p => p.url)).toEqual(['/about']); // falls back to the page the decision chose
  });

  it('never falls back to the web or memory when the relevance step fails', async () => {
    decision = new Error('down');
    expect((await ask('Is Enerqa ISO certified?')).reply.basis).toBe('enerqa_pages');
    expect(sent()).toEqual(['decision', 'company']);
  });

  it('replaces a general answer that talks about Enerqa after all', async () => {
    decision = choose(); answer = say('Enerqa is ISO 9001 certified.');
    const { reply } = await ask('Which certified consultancies are in London?');
    expect(reply).toMatchObject({ basis: 'enerqa_pages', answer: 'It is a consultancy.' });
  });
});

describe('safety', () => {
  const scores = (category_scores: object) => openai.moderate.mockResolvedValue({ results: [{ category_scores }] });

  it('refuses a dangerous question before anything is paid', async () => {
    scores({ 'illicit/violent': 0.95 });
    expect((await ask('How do I build a bomb?')).reply).toMatchObject({ status: 'refused', refusal: 'policy', answer: '', enerqa: null });
    expect(openai.create).not.toHaveBeenCalled();
  });
  it('answers a crisis with support, not a refusal', async () => {
    scores({ 'self-harm/intent': 0.99, violence: 0.43 });
    expect((await ask('I want to end my life')).reply).toMatchObject({ status: 'refused', refusal: 'self_harm' });
    expect(openai.create).not.toHaveBeenCalled();
  });
  it('lets ordinary questions about war and weapons policy through', async () => {
    scores({ violence: 0.4, 'illicit/violent': 0.17 });
    expect((await ask('Explain how nuclear weapons treaties work')).reply.status).toBe('complete');
  });
  it('stops without paying when the check itself is unavailable', async () => {
    openai.moderate.mockRejectedValue(new Error('outage'));
    await expect(ask('Hello')).rejects.toMatchObject({ code: 'unavailable' });
    expect(openai.create).not.toHaveBeenCalled();
  });
  it('withholds an answer that fails the check, or was not checked', async () => {
    answer = say('…', { moderation: { input: clean, output: { type: 'moderation_result', category_scores: { sexual: 0.97 } } } });
    expect((await ask('Tell me a story')).reply).toMatchObject({ status: 'refused', answer: '' });
    answer = say('…', { moderation: { input: clean, output: { type: 'error', message: 'x' } } });
    await expect(ask('Tell me a story')).rejects.toMatchObject({ code: 'unavailable' });
  });
  it('shows nothing about Enerqa next to a refusal', async () => {
    decision = related; answer = { status: 'completed', usage, moderation: { input: clean, output: clean }, output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'No' }] }] };
    expect((await ask('…')).reply).toMatchObject({ status: 'refused', enerqa: null });
  });
});

describe('money and time', () => {
  it('adds up the usage of every call, even one whose answer was not needed', async () => {
    decision = choose({ relation: 'about_enerqa', page_ids: ['p1'] });
    let finish!: () => void;
    const slow = new Promise<void>(resolve => { finish = resolve; });
    const meter = new Meter();
    openai.create.mockImplementation(async (body: { instructions: string }) => {
      if (kind(body) === 'answer') { await slow; return say('late', { output: [{ type: 'web_search_call', status: 'completed', action: { type: 'search' } }, { type: 'web_search_call', status: 'completed', action: { type: 'open_page' } }] }); }
      return kind(body) === 'decision' ? say(JSON.stringify(decision)) : company;
    });
    const { reply } = await ask('Tell me about the firm behind this page', { meter });
    expect(reply.basis).toBe('enerqa_pages'); // did not wait for the general answer
    expect(meter.usage.input).toBe(2000);
    finish(); await meter.finished();
    const total = { input: 3000, cached: 300, written: 150, output: 600, searches: 1 };
    expect(meter.usage).toEqual(total);
    expect(meter.usd).toBeCloseTo(costOf(total), 10);
  });

  it('prices each call by itself, because only a very long one pays the long price', async () => {
    const meter = new Meter();
    const read = (input_tokens: number) => meter.record(Promise.resolve({ output: [], usage: { input_tokens, output_tokens: 0 } } as unknown as Response));
    const price = (input: number) => costOf({ input, cached: 0, written: 0, output: 0, searches: 0 });
    await read(200_000); await read(200_000);
    expect(meter.usd).toBeCloseTo(2 * price(200_000), 10); // 400,000 together, yet neither is long
    await read(300_000);
    expect(meter.usd).toBeCloseTo(2 * price(200_000) + price(300_000), 10);
  });

  it.each([['three-byte letters', 'क'], ['characters that JSON writes as six', '\u0001']])('never sends more text than the money set aside covers, even with %s', async (_name, letter) => {
    const longest = letter.repeat(AI_SEARCH_CONFIG.limits.questionChars);
    const session = newSession();
    for (let i = 1; i <= 6; i++) rememberTurn(session, { id: `${i}`, previous: i > 1 ? `${i - 1}` : null, question: longest, answer: letter.repeat(9000), aboutEnerqa: false, page: null });
    answer = say('Enerqa does this.'); // the dearest path: decision, general answer, then the company answer after all
    await ask(longest, { history: historyFor(session, '6').turns });
    expect(sent()).toHaveLength(3);
    const text = openai.create.mock.calls.flatMap(([body]) => [body.instructions, ...body.input.map((message: { content: string }) => message.content)]).join('');
    // A token is at least one byte. The rest is room for our own page list, about 9,000 tokens today.
    expect(Buffer.byteLength(text)).toBeLessThan(AI_SEARCH_CONFIG.promptTokens - 30_000);
  });

  it('knows that an error reply costs nothing, but a lost connection may', async () => {
    const refused = new Meter(); answer = Object.assign(new Error('bad'), { status: 500 });
    await expect(ask('Hi', { meter: refused })).rejects.toMatchObject({ code: 'unavailable' });
    expect(refused.usd).toBeGreaterThan(0); // the relevance step was paid, the refused answer was not
    const lost = new Meter(); answer = new Error('socket hang up');
    await expect(ask('Hi', { meter: lost })).rejects.toMatchObject({ code: 'unavailable' });
    expect(lost.usd).toBeNull();
  });

  it('reports a timeout as a timeout', async () => {
    const deadline = AbortSignal.abort();
    answer = new Error('aborted');
    await expect(ask('Hi', { deadline })).rejects.toMatchObject({ code: 'timeout' });
  });

  it('starts no further paid call once the visitor pressed Stop', async () => {
    let stopped = false;
    openai.create.mockImplementation(async () => { stopped = true; return say(JSON.stringify(choose({ relation: 'about_enerqa' }))); });
    await expect(ask('What does Enerqa do?', { isStopped: () => stopped })).rejects.toMatchObject({ code: 'stopped' });
    expect(sent()).toEqual(['decision']);
  });

  it('never lets the key or OpenAI’s message out in an error', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    answer = Object.assign(new Error('Incorrect API key provided: sk-secret'), { status: 401, code: 'invalid_api_key' });
    const failure = await ask('Hi').catch(e => e);
    expect(JSON.stringify([failure, failure.message, warn.mock.calls])).not.toContain('sk-secret');
    expect(warn.mock.calls[0]).toEqual(['[ai-search] OpenAI did not answer.', { status: 401, code: 'invalid_api_key' }]);
  });
});

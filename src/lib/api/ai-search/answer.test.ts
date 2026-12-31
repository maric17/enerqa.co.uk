import { describe, expect, it } from 'vitest';
import { readAnswer } from './answer';

type Citation = { url: string; title?: string; mark: string };
/** Builds a response the way OpenAI does: offsets count whole characters (code points), so an emoji counts as one. */
function response(text: string, citations: Citation[] = [], extra: object = {}, search: string | null = citations.length ? 'completed' : null) {
  const points = [...text];
  const annotations = citations.map(({ url, title, mark }) => {
    const start = [...text.slice(0, text.indexOf(mark))].length;
    return { type: 'url_citation', url, title, start_index: start, end_index: start + [...mark].length };
  });
  expect(points.length).toBeGreaterThan(0);
  return { status: 'completed', ...extra, output: [
    ...(search ? [{ type: 'web_search_call', status: search, action: { type: 'search' } }] : []),
    { type: 'message', content: [{ type: 'output_text', text, annotations }] },
  ] };
}

describe('citations', () => {
  it('stay in the right place in Arabic text with emoji (shape of a real Luna answer)', () => {
    const pv = '([pv-magazine.com](https://www.pv-magazine.com/2026/10/13/qatar/?utm_source=openai))';
    const km = '([km.qa](https://www.km.qa/News.aspx?ItemID=502&utm_source=openai))';
    const answer = readAnswer(response(`🌞 **الطاقة الشمسية:** 1,675 ميغاواط. ${pv}\n- 🏠 مبادرة «بي سولار». ${km}`, [
      { url: 'https://www.pv-magazine.com/2026/10/13/qatar/?utm_source=openai', title: 'Qatar solar', mark: pv },
      { url: 'https://www.km.qa/News.aspx?ItemID=502&utm_source=openai', title: 'كهرماء', mark: km },
    ]));
    expect(answer.text).toBe('🌞 **الطاقة الشمسية:** 1,675 ميغاواط. [pv-magazine.com](#source-1)\n- 🏠 مبادرة «بي سولار». [km.qa](#source-2)');
    expect(answer.sources).toEqual([
      { id: 'source-1', title: 'Qatar solar', url: 'https://www.pv-magazine.com/2026/10/13/qatar/', site: 'pv-magazine.com' },
      { id: 'source-2', title: 'كهرماء', url: 'https://www.km.qa/News.aspx?ItemID=502', site: 'km.qa' },
    ]);
    expect(answer.basis).toBe('web');
  });

  it('lists a source once however often it is cited, and keeps the page number of a PDF', () => {
    const one = '([gov.uk](https://www.gov.uk/a.pdf?utm_source=openai#page=24))';
    const raw = response(`First ${one}. Second.`, [{ url: 'https://www.gov.uk/a.pdf?utm_source=openai#page=24', title: 'Report', mark: one }]);
    const content = raw.output[1].content![0];
    content.annotations.push({ ...content.annotations[0], start_index: 6 + one.length + 1, end_index: 6 + one.length + 9 });
    const answer = readAnswer(raw);
    expect(answer.sources).toEqual([{ id: 'source-1', title: 'Report', url: 'https://www.gov.uk/a.pdf#page=24', site: 'gov.uk' }]);
    // The second citation covers plain words, so the words stay and the link follows them.
    expect(answer.text).toBe('First [gov.uk](#source-1). Second. [gov.uk](#source-1)');
  });

  it('keeps the words when a citation is woven into the sentence', () => {
    const mark = '[World Health Organization](https://www.who.int/a)';
    expect(readAnswer(response(`The ${mark} says so.`, [{ url: 'https://www.who.int/a', mark }])).text).toBe('The World Health Organization [who.int](#source-1) says so.');
  });

  it.each([
    ['a script link', 'javascript:alert(1)'], ['a data link', 'data:text/html,x'], ['a broken link', 'not a url'],
  ])('drops %s but keeps the answer', (_name, url) => {
    const answer = readAnswer(response('A fact (link).', [{ url, mark: '(link)' }]));
    expect(answer).toMatchObject({ basis: 'unverified', sources: [], text: 'A fact .' });
  });

  it('ignores offsets that do not fit the text, or overlap', () => {
    const raw = response('Short answer.', [{ url: 'https://a.org', mark: 'Short' }]);
    raw.output[1].content![0].annotations.push(
      { type: 'url_citation', url: 'https://b.org', title: 'b', start_index: 2, end_index: 6 },
      { type: 'url_citation', url: 'https://c.org', title: 'c', start_index: 5, end_index: 900 });
    expect(readAnswer(raw)).toMatchObject({ text: 'Short [a.org](#source-1) answer.', sources: [{ url: 'https://a.org' }] });
  });
});

describe('what the answer is based on', () => {
  it('is general knowledge when no search was made', () => {
    expect(readAnswer(response('Brasília.')).basis).toBe('knowledge');
  });
  it('is unverified when it searched but linked no source', () => {
    expect(readAnswer(response('About $85.', [], {}, 'completed')).basis).toBe('unverified');
  });
  it('says so when the search failed', () => {
    expect(readAnswer(response('I could not check.', [], {}, 'failed')).basis).toBe('search_failed');
  });
});

describe('answers that are not complete', () => {
  it('marks an answer that ran out of room', () => {
    expect(readAnswer(response('A long', [], { status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } }))).toMatchObject({ state: 'complete', cutShort: true, text: 'A long' });
  });
  it('treats a refusal and a content filter as refused', () => {
    expect(readAnswer({ status: 'completed', output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'No.' }] }] }).state).toBe('refused');
    expect(readAnswer(response('x', [], { status: 'incomplete', incomplete_details: { reason: 'content_filter' } })).state).toBe('refused');
  });
  it.each([null, {}, { status: 'failed', output: [] }, { status: 'completed', output: [] }, { status: 'incomplete', output: [{ type: 'reasoning' }] }])('fails on %j instead of showing nothing', raw => {
    expect(readAnswer(raw).state).toBe('failed');
  });
});

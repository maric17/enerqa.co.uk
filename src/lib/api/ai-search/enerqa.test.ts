import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { IndexEntry } from '@/app/(frontend)/search/searchIndex';
import { COMPANY_ENTRIES, enerqaBlock, mentionsEnerqa, opening, probablyAboutEnerqa, readDecision, sitePages } from './enerqa';

const GHG = '/domains/climate-action-carbon-management#ghg-inventories-carbon-footprints-baselines';
const entries: IndexEntry[] = [
  { title: 'GHG Inventories, Carbon Footprints & Baselines', url: GHG, group: 'domains', category: 'Capability', excerpt: 'Reliable climate decisions begin with credible emissions data. A greenhouse gas inventory identifies sources. More text.' },
  { title: 'Carbon Markets & Carbon-Credit Projects', url: '/domains/x#carbon-markets', group: 'domains', category: 'Capability', excerpt: 'Carbon text.' },
  { title: 'Greenhouse Gas Emissions by Country', url: '/data-portal/datasets/ghg', group: 'data', category: 'Dataset', excerpt: 'Emissions data.' },
  { title: 'An article without a summary', url: '/knowledge-hub/x', group: 'publications', category: 'Publications · Article' },
];
const pages = sitePages(entries);
const idOf = (title: string) => pages.find(p => p.title.startsWith(title))!.id;
const decision = (over: object) => JSON.stringify({ subject: 'x', relation: 'related', page_ids: [idOf('GHG')], wants_contact: false, promotions: 'unchanged', ...over });

describe('the pages the chat may use', () => {
  it('are About, Contact and the published search index, and nothing else', () => {
    expect(pages.map(p => p.url)).toEqual(['/about', '/contact', ...entries.map(e => e.url)]);
  });

  it('repeat the About and Contact pages word for word', () => {
    const published = ['about/AboutContent.tsx', 'contact/ContactContent.tsx'].map(f => readFileSync(`src/app/(frontend)/${f}`, 'utf8')).join('\n');
    for (const entry of COMPANY_ENTRIES) for (const sentence of [entry.excerpt!, ...entry.body!.split('\n').filter(line => !line.startsWith('Fact: '))]) {
      expect(published).toContain(sentence);
    }
  });
});

describe('reading the relevance decision', () => {
  it('accepts only pages that were offered', () => {
    const read = readDecision(decision({ page_ids: ['https://evil.example', idOf('GHG'), idOf('GHG')] }), pages)!;
    expect(read.pages.map(p => p.url)).toEqual([GHG]);
  });
  it('turns "related" without a real page into unrelated', () => {
    expect(readDecision(decision({ page_ids: ['p999'], wants_contact: true }), pages)).toMatchObject({ relation: 'unrelated', pages: [], wantsContact: false });
  });
  it('shows nothing for an unrelated question, whatever else the model filled in', () => {
    expect(readDecision(decision({ relation: 'unrelated', wants_contact: true }), pages)).toMatchObject({ relation: 'unrelated', pages: [], wantsContact: false });
  });
  it.each(['', '{}', 'not json', decision({ relation: 'maybe' }), decision({ extra: 1 })])('gives no decision for %j', raw => {
    expect(readDecision(raw, pages)).toBeNull();
  });
});

describe('the Enerqa block', () => {
  const read = readDecision(decision({ page_ids: [idOf('GHG'), idOf('Greenhouse')], wants_contact: true }), pages)!;
  it('quotes the page itself and links to it', () => {
    expect(enerqaBlock(read, 'en')).toEqual({
      page: { title: 'GHG Inventories, Carbon Footprints & Baselines', category: 'Capability', url: GHG, text: 'Reliable climate decisions begin with credible emissions data. A greenhouse gas inventory identifies sources. More text.' },
      more: [{ title: 'Greenhouse Gas Emissions by Country', category: 'Dataset', url: '/data-portal/datasets/ghg' }],
      contact: true,
    });
  });
  it('uses the published Arabic text on the Arabic site', () => {
    const { page } = enerqaBlock(read, 'ar')!;
    expect(page.title).toMatch(/[\u0600-\u06FF]/);
    expect(page.text).toMatch(/[\u0600-\u06FF]/);
    expect(page.url).toBe(GHG); // the page's own link component adds /ar
  });
  it('prefers a page that has text to show', () => {
    const block = enerqaBlock(readDecision(decision({ page_ids: [idOf('An article'), idOf('GHG')] }), pages)!, 'en')!;
    expect(block.page.url).toBe(GHG);
    expect(block.more.map(m => m.url)).toEqual(['/knowledge-hub/x']);
  });
  it('is absent for unrelated questions', () => {
    expect(enerqaBlock(readDecision(decision({ relation: 'unrelated' }), pages)!, 'en')).toBeNull();
  });
});

describe('short quotes', () => {
  it('end at a whole sentence', () => {
    const long = `${'One sentence that is quite long. '.repeat(12)}`;
    const quote = opening(long);
    expect(quote.length).toBeLessThanOrEqual(260);
    expect(quote.endsWith('long.')).toBe(true);
    expect(opening('First paragraph.\n\nSecond paragraph.')).toBe('First paragraph.');
  });
  it('cut one endless sentence at a word', () => {
    expect(opening(`${'word '.repeat(100)}`)).toMatch(/word…$/);
  });
});

describe('spotting questions about Enerqa early', () => {
  it.each(['What does Enerqa do?', 'enerqa’s prices', 'ما هي إنيرقا؟', 'من هي شركة انيرقا', 'إنيركا في قطر'])('finds the name in %j', q => expect(mentionsEnerqa(q)).toBe(true));
  it.each(['What is the capital of Brazil?', 'Energa prices in Poland', 'أسعار الطاقة في قطر'])('does not find it in %j', q => expect(mentionsEnerqa(q)).toBe(false));
  it.each(['How much do you charge?', 'What services do you offer?', 'Where is your office?', 'How can I contact you?'])('expects %j to be about Enerqa', q => expect(probablyAboutEnerqa(q, [])).toBe(true));
  it('expects a follow-up to an answer about Enerqa to be about Enerqa too', () => {
    const turn = { id: '1', previous: null, question: 'What does Enerqa do?', answer: '…', aboutEnerqa: true };
    expect(probablyAboutEnerqa('Where are they based?', [turn])).toBe(true);
    expect(probablyAboutEnerqa('Where are they based?', [{ ...turn, aboutEnerqa: false }])).toBe(false);
  });
});

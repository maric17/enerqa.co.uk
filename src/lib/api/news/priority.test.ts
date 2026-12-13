import { describe, expect, it } from 'vitest';
import { isPriorityStory, priorityFirst } from './priority';

const NOW = Date.parse('2026-12-13T12:00:00Z');
const daysAgo = (d: number) => new Date(NOW - d * 86400000).toISOString();
const story = (title: string, summary: string | null = null, publishedAt = daysAgo(1)) => ({ title, summary, publishedAt });

describe('client priority stories (Dec 2026)', () => {
  it.each([
    'IPCC narrowly avoids a financial precipice',
    'UN land report: five key takeaways for climate, food and nature',
    'IEA trims forecast for 2027 oil supply recovery',
    'What drove Panama at COP31?',
    'Sweden, UNIDO sign deal to make Ugandan industry more energy-efficient',
    'World Economic Forum warns on water risk',
  ])('puts UN and international-organisation news first: %s', title => {
    expect(isPriorityStory(story(title), NOW)).toBe(true);
  });

  it.each([
    'AIIB signs record $1.6 billion climate reform package with Türkiye',
    'World Bank provides Angola with $300M for agriculture development',
    "Ethiopia's development bank plans first sustainability bond",
    'EBRD weighs funding for 1.95 GW solar project in Egypt',
  ])('puts development-bank climate and energy finance first: %s', title => {
    expect(isPriorityStory(story(title), NOW)).toBe(true);
  });

  it('puts research and studies first when the headline says so', () => {
    expect(isPriorityStory(story('Coral reefs recover faster than expected, study finds'), NOW)).toBe(true);
    // A passing mention in the summary is not a research story.
    expect(isPriorityStory(story('Heatwave grips Europe', 'Researchers said temperatures could rise.'), NOW)).toBe(false);
  });

  it('finds an organisation named only in the summary', () => {
    expect(isPriorityStory(story('Global oil surplus forecast cut', 'The International Energy Agency said on Friday…'), NOW)).toBe(true);
  });

  it('does not mistake look-alike words for organisations', () => {
    // "Irena" the person, not IRENA the agency; "un" in another language.
    expect(isPriorityStory(story('Irena well test confirms gas potential offshore Croatia'), NOW)).toBe(false);
    expect(isPriorityStory(story('Un nouveau parc solaire en France'), NOW)).toBe(false);
    expect(isPriorityStory(story('Solar farm opens in Texas'), NOW)).toBe(false);
  });

  it('lets only recent stories jump the queue, so an old report never leads for weeks', () => {
    expect(isPriorityStory(story('IPCC approves report', null, daysAgo(6)), NOW)).toBe(true);
    expect(isPriorityStory(story('IPCC approves report', null, daysAgo(8)), NOW)).toBe(false);
    expect(isPriorityStory(story('IPCC approves report', null, null as unknown as string), NOW)).toBe(false);
  });

  it('moves priority stories ahead without dropping or reordering anything else', () => {
    const items = [story('Solar farm opens'), story('IPCC report'), story('Wind auction'), story('World Bank loan for solar')];
    expect(priorityFirst(items, NOW).map(i => i.title)).toEqual(['IPCC report', 'World Bank loan for solar', 'Solar farm opens', 'Wind auction']);
  });
});

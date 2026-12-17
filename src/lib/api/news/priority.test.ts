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

  // Client, Dec 2026: "the same should also go for each industries updates". Industry pages
  // need the UN agencies and development-finance bodies of their own sectors.
  it.each([
    'FAO Investing $7.1m in Five-year Programme to Promote Sustainable Food Systems',
    'IFAD and Kenya launch climate-resilient farming fund',
    'WFP warns drought will deepen food insecurity in Somalia',
    'IMO agrees global carbon price for shipping',
    'ICAO members back sustainable aviation fuel target',
    'UN Tourism: international arrivals reach record high',
    'WHO warns rising heat is driving hospital admissions',
    'ITU report tracks energy use of data centres',
    'ILO says green jobs grew faster than fossil fuel jobs',
    'IAEA approves support for small modular reactors in Ghana',
    'Hospitals adopt heat plans', // the agency named only in the summary, in full
  ])('puts sector UN-agency news first on industry pages: %s', title => {
    const summary = title === 'Hospitals adopt heat plans' ? 'The World Health Organization published guidance on Monday.' : null;
    expect(isPriorityStory(story(title, summary), NOW)).toBe(true);
  });

  it.each([
    'KfW Plans At Least $16.2 Billion in Green Bonds Within 2027 Funding',
    'IDB approves $500 million for Brazil grid upgrades',
    'IsDB signs water infrastructure financing with Senegal',
    'NDB issues panda green bond to fund clean energy projects',
    'Agence Française de Développement backs Kenyan geothermal plant',
    'Development finance institutions commit $2bn to African solar',
  ])('puts more development-finance news first: %s', title => {
    expect(isPriorityStory(story(title), NOW)).toBe(true);
  });

  it('does not mistake everyday words or a political party for an agency', () => {
    expect(isPriorityStory(story('Who will pay for climate damage?'), NOW)).toBe(false);
    expect(isPriorityStory(story('AfD gains seats in Saxony state election'), NOW)).toBe(false);
  });

  it('puts research and studies first when the headline says so', () => {
    expect(isPriorityStory(story('Coral reefs recover faster than expected, study finds'), NOW)).toBe(true);
    // A passing mention in the summary is not a research story.
    expect(isPriorityStory(story('Heatwave grips Europe', 'Researchers said temperatures could rise.'), NOW)).toBe(false);
  });

  it('does not treat a product case study as research', () => {
    // Led the live Energy page on 16 Dec 2026.
    expect(isPriorityStory(story('Case study: Remote stowing and snowmelt modeling restores solar generation faster'), NOW)).toBe(false);
    expect(isPriorityStory(story('Two case studies on rooftop solar in Kenya'), NOW)).toBe(false);
    expect(isPriorityStory(story('German study puts co-located battery revenues within 4% of standalone'), NOW)).toBe(true);
    // A case study about a priority organisation still counts through the organisation.
    expect(isPriorityStory(story('Case study: World Bank solar programme in Zambia'), NOW)).toBe(true);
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

  // 17 Dec 2026: with a 7-day window, 11 Dec stories still led the Climate tab on 17 Dec,
  // because only about three new climate priority stories appear each week.
  it('lets only stories from the last 3 days jump the queue, so a tab never sticks on week-old news', () => {
    expect(isPriorityStory(story('IPCC approves report', null, daysAgo(2.5)), NOW)).toBe(true);
    expect(isPriorityStory(story('IPCC approves report', null, daysAgo(3.5)), NOW)).toBe(false);
    expect(isPriorityStory(story('IPCC approves report', null, null as unknown as string), NOW)).toBe(false);
  });

  it('moves priority stories ahead without dropping or reordering anything else', () => {
    const items = [story('Solar farm opens'), story('IPCC report'), story('Wind auction'), story('World Bank loan for solar')];
    expect(priorityFirst(items, NOW).map(i => i.title)).toEqual(['IPCC report', 'World Bank loan for solar', 'Solar farm opens', 'Wind auction']);
  });
});

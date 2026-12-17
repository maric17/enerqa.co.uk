import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fetchFromProvider, providerKey } from '../core/fetch';
import { ok } from '../core/types';
import { API_TUBE_TOPIC_QUERIES, API_TUBE_TOPIC_SOURCES, apiTubeQuery, fetchApiTubeBasket, fetchApiTubeQuery, mapApiTubeResults, rejectApiTubeBody } from './apitube';
import { hasApiTubeApproval, screenApiTubeItem } from './apitubeScreening';
import { STOCK_MARKET_QUERIES } from './markets';
import { INDUSTRY_FEEDS } from '../../feeds/contextual';
import { isAllowedDomain } from './types';

vi.mock('../core/fetch', () => ({ fetchFromProvider: vi.fn(), providerKey: vi.fn() }));
const raw = (over = {}) => ({ id: 123, title: 'Solar power replaces coal generation', description: 'Renewable electricity expands.',
  href: 'https://www.theguardian.com/environment/solar', published_at: new Date().toISOString(), language: 'en',
  categories: [{ id: 319, name: 'renewable energy', score: 2.5,
    links: { self: 'https://api.apitube.io/v1/news/category/iptc_mediatopics/medtop:20000257' } }], ...over });
beforeEach(() => { vi.resetAllMocks(); vi.mocked(providerKey).mockReturnValue('private-test-key');
  vi.mocked(fetchFromProvider).mockResolvedValue(ok('apitube', { status: 'ok', results: [] })); });
afterEach(() => vi.restoreAllMocks());

it('translates industry prefix searches into supported title predicates without changing quoted phrases', () => {
  expect(apiTubeQuery('(manufactur* OR steel*) AND (electric* OR "renewable energy")'))
    .toBe('(title.pattern:"manufactur" OR title.pattern:"steel") AND (title.pattern:"electric" OR "renewable energy")');
});

it('keeps the key in a header and respects APITube source, language, category and date limits', async () => {
  await fetchApiTubeQuery('solar OR hydrogen', 3600, true, ['en', 'ar', 'fr', 'de'], { days: 60, basket: 'energy' });
  const [provider, url, options] = vi.mocked(fetchFromProvider).mock.calls[0];
  const params = new URL(url).searchParams;
  expect(provider).toBe('apitube'); expect(url).not.toContain('private-test-key');
  expect(options?.headers).toEqual({ 'X-API-Key': 'private-test-key' });
  expect(params.get('query')).toBe('solar OR hydrogen');
  expect(params.get('source.domain')?.split(',')).toHaveLength(3);
  expect(params.get('language.code')).toBe('en,ar,fr');
  expect(params.get('category.id')).toBeNull();
  expect(params.get('source.domain')?.split(',')).toEqual(API_TUBE_TOPIC_SOURCES.energy);
  expect(params.get('per_page')).toBe('50');
  expect(Date.now() - Date.parse(params.get('published_at.start')!)).toBeLessThan(31 * 86400000 + 1000);
  expect(Date.parse(params.get('published_at.end')!) - Date.parse(params.get('published_at.start')!)).toBe(31 * 86400000);
  expect(params.get('fl')).not.toMatch(/body|summary/);
});

it('searches recent stock titles from the verified market publishers', async () => {
  await fetchApiTubeQuery(STOCK_MARKET_QUERIES[0], 3600, true, ['en'], { days: 7 });
  const params = new URL(vi.mocked(fetchFromProvider).mock.calls[0][1]).searchParams;
  expect(params.get('title')).toBe('stocks');
  expect(params.get('source.domain')).toBe('wtop.com,newindianexpress.com');
  expect(params.has('query')).toBe(false);
  expect(params.has('category.id')).toBe(false);
  expect(Date.parse(params.get('published_at.end')!) - Date.parse(params.get('published_at.start')!)).toBe(3 * 86400000);
});

it.each(['climate', 'energy', 'environment', 'business'] as const)('discovers recent %s stories without a redundant category restriction', async basket => {
  await fetchApiTubeBasket(basket, true);
  const params = new URL(vi.mocked(fetchFromProvider).mock.calls[0][1]).searchParams;
  expect(params.has('category.id')).toBe(false);
  expect(params.get('source.domain')?.split(',')).toEqual(API_TUBE_TOPIC_SOURCES[basket]);
  expect(Date.parse(params.get('published_at.end')!) - Date.parse(params.get('published_at.start')!)).toBe(7 * 86400000);
  expect(params.get('sort.by')).toBe('published_at');
  expect(params.get('sort.order')).toBe('desc');
});

// APITube charges one point per search whatever the page size, so the four homepage topic searches
// ask for its maximum of 50. Energy already fills 10 between two runs (13 Dec 2026), and a missed run
// or a newly added publisher's past week would otherwise be cut off at 10.
it.each(['climate', 'energy', 'environment', 'business'] as const)('asks for the full page of 50 on the %s topic search', async basket => {
  await fetchApiTubeBasket(basket, true);
  expect(new URL(vi.mocked(fetchFromProvider).mock.calls[0][1]).searchParams.get('per_page')).toBe('50');
});

// 15-16 Dec 2026: APITube timed out (HTTP 504/502 after ~26-30 s) on searches with category.id, so every
// industry job and the stock job failed. The same searches answered in 1-6 s without it. Screening
// (apiTubeTopics) still requires category evidence on each returned story.
it.each([
  ...Object.entries(INDUSTRY_FEEDS).map(([slug, feed]) => [slug, feed.newsDiscoveryQuery] as const),
  ...STOCK_MARKET_QUERIES.map((query, index) => [`stocks-${index + 1}`, query] as const),
])('sends no category filter with the %s search', async (_name, query) => {
  await fetchApiTubeQuery(query, 3600, true, ['en'], { days: 7 });
  expect(new URL(vi.mocked(fetchFromProvider).mock.calls[0][1]).searchParams.has('category.id')).toBe(false);
});

it('keeps industry and stock searches at their smaller pages', async () => {
  const industry = Object.values(INDUSTRY_FEEDS).find(feed => feed.newsSources)!;
  await fetchApiTubeQuery(industry.newsDiscoveryQuery, 3600, true);
  await fetchApiTubeQuery(STOCK_MARKET_QUERIES[0], 3600, true, ['en'], { days: 7 });
  await fetchApiTubeQuery(STOCK_MARKET_QUERIES[1], 3600, true, ['en'], { days: 7 });
  const pages = vi.mocked(fetchFromProvider).mock.calls.map(call => new URL(call[1]).searchParams.get('per_page'));
  expect(pages).toEqual(['10', '15', '10']);
});

it.each(Object.entries(INDUSTRY_FEEDS).filter(([, feed]) => feed.newsSources))('uses the reviewed publisher group for %s', async (_slug, feed) => {
  await fetchApiTubeQuery(feed.newsDiscoveryQuery, 3600, true);
  const params = new URL(vi.mocked(fetchFromProvider).mock.calls[0][1]).searchParams;
  expect(params.get('source.domain')?.split(',')).toEqual(feed.newsSources);
  expect(feed.newsSources!.length).toBeLessThanOrEqual(3);
});

// Client, Dec 2026: "the same should also go for each industries updates". On 15 Dec 2026 APITube had
// nothing recent from bbc.co.uk (and theguardian.com since 23 Nov) and never indexed betakit.com or
// reuters.com, so most industry searches returned nothing at all.
it.each(Object.entries(INDUSTRY_FEEDS))('gives %s its own reviewed publishers that APITube still delivers', (_slug, feed) => {
  const sources = feed.newsSources ?? [];
  expect(sources.length).toBeGreaterThan(0);
  expect(sources.length).toBeLessThanOrEqual(3);
  expect(sources.every(isAllowedDomain)).toBe(true);
  for (const missing of ['bbc.co.uk', 'betakit.com', 'reuters.com', 'theconversation.com']) expect(sources).not.toContain(missing);
  // The Guardian may return; at least two other publishers keep the search useful meanwhile.
  expect(sources.filter(domain => domain !== 'theguardian.com').length).toBeGreaterThanOrEqual(2);
});

// Only where they fit in the 100-character search limit (discovery.test.ts). Tourism needs none:
// "UN Tourism" already contains "tourism". UNIDO, UN-Habitat and WHO stories still lead their
// pages through priority.ts when another search brings them in.
it.each([
  ['agriculture-food-aquaculture', ['FAO']],
  ['transport-logistics-mobility', ['IMO', 'ICAO']],
  ['government-regulators-public-institutions', ['UNFCCC', '"UN climate"', 'COP3*']],
  ['energy-utilities', ['IEA', 'IRENA']],
  ['oil-gas-petrochemicals', ['IEA']],
  ['water-waste-circular-economy', ['UNEP']],
] as const)('names the UN agencies of %s in its sector search', (slug, agencies) => {
  const query = INDUSTRY_FEEDS[slug].newsDiscoveryQuery;
  for (const agency of agencies) expect(query).toContain(agency);
  // Agencies sit with the sector words, so they still need a climate or energy word in the headline.
  expect(query).toMatch(/\) AND \(/);
});

// Publisher research, 15 Dec 2026: APITube does not collect most sector trade titles (Skift,
// DatacenterDynamics, Mining Weekly...). These were collected, opened without a paywall and gave
// usable stories over 31 days with the live job's settings: tourism 0 -> 3, telecoms 0 -> 3, mining 0 -> 1.
it.each([
  ['tourism-hospitality-destinations', ['traveltomorrow.com', 'travelpress.com', 'etc-corporate.org']],
  ['technology-telecoms-data-infrastructure', ['canarymedia.com', 'datacenterfrontier.com', 'circleofblue.org']],
  ['mining-natural-resources', ['news.mongabay.com', 'mining.com', 'theguardian.com']],
] as const)('searches the researched sector publishers for %s', (slug, sources) => {
  expect(INDUSTRY_FEEDS[slug].newsSources).toEqual(sources);
  expect(sources.every(isAllowedDomain)).toBe(true);
});

it('finds US-spelled data center and single-mine headlines', () => {
  // APITube's phrase search also matches plurals ("data centers").
  expect(INDUSTRY_FEEDS['technology-telecoms-data-infrastructure'].newsDiscoveryQuery).toContain('"data center"');
  expect(INDUSTRY_FEEDS['technology-telecoms-data-infrastructure'].newsDiscoveryQuery).toContain('"data centre"');
  expect(INDUSTRY_FEEDS['mining-natural-resources'].newsDiscoveryQuery).toMatch(/\bmine\b/);
});

it('never searches for the bare word WHO, which APITube would match as "who"', () => {
  expect(INDUSTRY_FEEDS['healthcare-education-institutional-estates'].newsDiscoveryQuery).not.toMatch(/\bWHO\b/);
});

it('records exact sector assignments and rejects altered assignment evidence', () => {
  const [item] = mapApiTubeResults([raw({ title: 'Hospital signs renewable energy supply deal', description: 'Renewable electricity supplies the medical center.' })], new Date().toISOString());
  const saved = screenApiTubeItem(item);
  expect(saved.editorialReview?.industries).toContain('healthcare-education-institutional-estates');
  expect(hasApiTubeApproval(saved)).toBe(true);
  expect(hasApiTubeApproval({ ...saved, editorialReview: { ...saved.editorialReview!, industries: ['unrelated'] } })).toBe(false);
});

it('accepts explicit vehicle emissions policy with transport category evidence', () => {
  const [item] = mapApiTubeResults([raw({ title: 'TfL consults on zero-emission private hire vehicles', description: 'The transition improves air quality and cuts carbon emissions.',
    categories: [{ id: 'medtop:20000337', name: 'transport' }] })], new Date().toISOString());
  expect(screenApiTubeItem(item).editorialReview?.topics).toEqual(['climate']);
});

it('accepts energy-transition reporting classified as transport while excluding gadget battery stories', () => {
  const [truck, battery, watch] = mapApiTubeResults([
    raw({ title: 'Electric truck transition held back by grid connections and prices', categories: [{ id: 'medtop:20000337', name: 'transport' }] }),
    raw({ title: 'Battery health rules introduced as UK Government introduces Euro 7', categories: [{ id: 'medtop:20000337', name: 'transport' }] }),
    raw({ title: 'Apple Watch review: longer battery life', description: 'A new consumer gadget.', categories: [{ id: 'medtop:08000000', name: 'science and technology' }] }),
  ], new Date().toISOString());
  expect(screenApiTubeItem(truck).editorialReview?.topics).toContain('energy');
  expect(screenApiTubeItem(battery).editorialReview?.topics).toContain('energy');
  expect(screenApiTubeItem(watch).editorialReview?.decision).toBe('rejected');
});

it('maps numeric article IDs and canonical category links without copying article bodies', () => {
  const [item] = mapApiTubeResults([null, {}, raw({ body: 'PRIVATE FULL BODY', summary: ['Generated summary'] })], new Date().toISOString());
  expect(item).toMatchObject({ provider: 'apitube', sourceId: '123', providerLabel: 'APITube', summary: 'Renewable electricity expands.',
    providerCategories: [{ id: 'medtop:20000257', name: 'renewable energy', score: 2.5 }] });
  expect(JSON.stringify(item)).not.toContain('PRIVATE FULL BODY');
  expect(JSON.stringify(item)).not.toContain('Generated summary');
  expect(hasApiTubeApproval(screenApiTubeItem(item))).toBe(true);
  expect(hasApiTubeApproval({ ...screenApiTubeItem(item), providerCategories: [] })).toBe(false);
});

it.each([
  ["Newspaper headlines: 'Burnham faces climate revolt' and 'Harry wants to fix feud'", 'Climate change appears in a mixed digest.'],
  ['Lara Croft’s voice actor recalls Tomb Raider', 'An interview about a video game.'],
  ['France riots disrupt Hollywood movie shoots', 'Film production is disrupted.'],
  ['Cobb climate summary & weather forecast', 'A daily local weather forecast.'],
])('rejects a provider-misclassified story before publication: %s', (title, description) => {
  const [item] = mapApiTubeResults([raw({ title, description, categories: [{ id: 'medtop:20000418', name: 'climate change', score: 2 }] })], new Date().toISOString());
  expect(screenApiTubeItem(item).editorialReview?.decision).toBe('rejected');
});

it('requires sustainable-finance context instead of treating every finance story as ESG', () => {
  const categories = [{ id: 'medtop:04000000', name: 'economy, business and finance' }];
  const items = mapApiTubeResults([raw({ title: 'Green bonds fund renewable energy', description: 'Sustainable finance supports decarbonisation.', categories }),
    raw({ title: 'Company appoints new chief executive', description: 'The board announced an appointment.', categories })], new Date().toISOString());
  expect(screenApiTubeItem(items[0]).editorialReview?.topics).toContain('business');
  expect(screenApiTubeItem(items[1]).editorialReview?.decision).toBe('rejected');
});

it('recognizes corporate deforestation obligations as ESG coverage without relying on the acronym', () => {
  const [item] = mapApiTubeResults([raw({ title: 'Corporate lobbyists seek to dilute deforestation law',
    description: 'Companies challenge environmental obligations.', categories: [{ id: 'medtop:06000000', name: 'environment' }] })], new Date().toISOString());
  expect(screenApiTubeItem(item).editorialReview?.topics).toEqual(['environment', 'business']);
});

it('recognizes coastal biodiversity impacts with category evidence, without admitting unrelated hotel coverage', () => {
  const [coastal, hotel] = mapApiTubeResults([
    raw({ title: 'Tourism development threatens turtle nests', description: 'The resort expansion affects nearby coral reefs.',
      categories: [{ id: 'medtop:06000000', name: 'environment' }] }),
    raw({ title: 'Museums license their brands to hotel suites', description: 'The licensing agreement raises revenue.',
      categories: [{ id: 'medtop:04000000', name: 'economy, business and finance' }] }),
  ], new Date().toISOString());
  // A sector word alone never grants publication; ecological context also needs provider evidence.
  expect(screenApiTubeItem(coastal).editorialReview?.topics).toEqual(['environment']);
  expect(screenApiTubeItem({ ...coastal, providerCategories: [] }).editorialReview?.decision).toBe('rejected');
  expect(screenApiTubeItem(hotel).editorialReview?.decision).toBe('rejected');
});

it('does not mistake a Wall Street accountability story for stock-market reporting', () => {
  const categories = [{ id: 'medtop:04000000', name: 'economy, business and finance' }];
  const [legal, market] = mapApiTubeResults([
    raw({ title: 'Lawmakers propose accountability bill for Wall Street bosses', description: 'Legislators introduce new legal obligations.', categories }),
    raw({ title: 'FTSE stocks fall as London trading opens', description: 'Share prices decline.', categories }),
  ], new Date().toISOString());
  expect(screenApiTubeItem(legal).editorialReview?.decision).toBe('rejected');
  expect(screenApiTubeItem(market).editorialReview?.topics).toEqual(['markets']);
});

it.each([
  'Sharp drops for AI stocks overwhelm markets worldwide as oil prices jump',
  'Chip stocks slide after Broadcom boss likens AI investing to a casino',
])('approves exchange-free stock reporting with finance category evidence: %s', title => {
  // These live-provider headline shapes must pass without weakening the scandal rejection.
  const [item] = mapApiTubeResults([raw({ title, description: 'Investors react to a fall in technology share prices.',
    categories: [{ id: 'medtop:04000000', name: 'economy, business and finance' }] })], new Date().toISOString());
  expect(screenApiTubeItem(item).editorialReview?.topics).toContain('markets');
  expect(screenApiTubeItem({ ...item, providerCategories: [] }).editorialReview?.decision).toBe('rejected');
});

it('handles missing credentials, malformed replies and exhausted quotas without exposing provider messages', async () => {
  vi.mocked(providerKey).mockReturnValue(null);
  expect((await fetchApiTubeBasket('climate')).ok).toBe(false); expect(fetchFromProvider).not.toHaveBeenCalled();
  expect(rejectApiTubeBody({ status: 'ok', results: [] })).toBeNull();
  expect(rejectApiTubeBody({ status: 'ok', results: {} })?.reason).toBe('unavailable');
  expect(rejectApiTubeBody({ errors: [{ code: 'ER0176', message: 'secret' }] })?.reason).toBe('rate_limited');
  expect(JSON.stringify(rejectApiTubeBody({ errors: [{ message: 'secret' }] }))).not.toContain('secret');
});

// Client, Dec 2026: more UN, international-organisation and development-bank news on the homepage.
// Live check on 13 Dec 2026: iea.org, unep.org, theconversation.com and betakit.com returned nothing
// for these searches, while the specialists below returned stories that pass screening.
it('spends every topic search slot on approved publishers that APITube collects', () => {
  for (const sources of Object.values(API_TUBE_TOPIC_SOURCES)) {
    expect(sources.length).toBeLessThanOrEqual(3);
    for (const domain of sources) {
      expect(isAllowedDomain(domain)).toBe(true);
      expect(['iea.org', 'unep.org', 'theconversation.com', 'betakit.com']).not.toContain(domain);
    }
  }
  expect(API_TUBE_TOPIC_SOURCES.climate).toContain('carbonbrief.org');
  expect(API_TUBE_TOPIC_SOURCES.energy).toContain('pv-magazine.com');
  expect(API_TUBE_TOPIC_SOURCES.environment).toContain('downtoearth.org.in');
  expect(API_TUBE_TOPIC_SOURCES.business).toContain('esgnews.com');
});

// 17 Dec 2026: the Guardian and BBC slots returned no climate stories for a week, so the Climate tab
// went stale. ESG News (19 stories) and Down To Earth (3) returned climate stories that pass screening.
it('searches climate publishers that are delivering climate news', () => {
  expect(API_TUBE_TOPIC_SOURCES.climate).toEqual(['carbonbrief.org', 'esgnews.com', 'downtoearth.org.in']);
});

// 17 Dec 2026: ESG News' weekly digest repeats stories already shown and was saved in two tabs.
it('rejects weekly digests before publication', () => {
  const [item] = mapApiTubeResults([raw({ title: 'ESG News: Week In Review – Dec 7 – Dec 13, 2026',
    description: 'In this week’s ESG News Week In Review, carbon pricing and disclosure rules moved on three continents.',
    href: 'https://esgnews.com/esg-news-week-in-review-dec-7-dec-13-2026/',
    categories: [{ id: 'medtop:20000418', name: 'climate change', score: 2 }] })], new Date().toISOString());
  expect(screenApiTubeItem(item).editorialReview?.decision).toBe('rejected');
});

it('names the client\'s organisations in the topic searches, without dropping the topic words', () => {
  expect(API_TUBE_TOPIC_QUERIES.climate).toMatch(/^climate OR emissions .* OR IPCC OR UNFCCC/);
  expect(API_TUBE_TOPIC_QUERIES.energy).toMatch(/^solar OR electricity .* OR IEA OR IRENA/);
  expect(API_TUBE_TOPIC_QUERIES.environment).toMatch(/^biodiversity OR pollution .* OR UNEP/);
  expect(API_TUBE_TOPIC_QUERIES.business).toMatch(/^"sustainable finance" .* OR "World Bank" OR "development bank"/);
  // COP3* becomes APITube's supported title-substring predicate, so COP31, COP32... all match.
  expect(apiTubeQuery(API_TUBE_TOPIC_QUERIES.climate)).toContain('title.pattern:"COP3"');
});


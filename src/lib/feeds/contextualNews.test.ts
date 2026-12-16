import { expect, it } from 'vitest';
import { newsIndustries } from './contextual';

const cases = [
  ['financial-institutions-investors-development-finance', 'CBG calls for increased climate finance', 'The bank supports nature-based solutions.',
    'Council publishes climate risk report', 'The council discusses regional adaptation.'],
  ['infrastructure-real-estate-industrial-zones', 'Low-carbon concrete cuts data centre emissions', 'Construction materials can reduce embodied carbon.',
    'AI factory opens in a live environment', 'A software testing platform opens.'],
  ['transport-logistics-mobility', 'TfL consults on zero-emission private hire vehicles', 'The policy reduces vehicle emissions.',
    'AI stocks fall as oil prices rise', 'Investors react to energy prices.'],
  ['agriculture-food-aquaculture', 'Climate finance framework supports small scale farmers', 'Agricultural adaptation protects rural livelihoods.',
    'Stockpile food and wash your hands', 'Could you replace the water mains and regulate the banks?'],
  ['mining-natural-resources', 'Mining and deforestation reshape Amazon rivers', 'Communities lose water.',
    'Power prices fall as solar rebounds | Serbia Energy Mining News', 'Regional electricity prices decline.'],
  ['technology-telecoms-data-infrastructure', 'Low-carbon concrete cuts data centre emissions', 'Construction affects environmental performance.',
    'Technology company appoints a director', 'The company has an office beside a water park.'],
  ['healthcare-education-institutional-estates', 'Hospital signs renewable energy supply deal', 'Power supply supports the medical center.',
    'University appoints oil and gas heir as professor', 'The professor will teach renewable energy research.'],
];

it.each(cases)('requires a main sector subject and concrete context for %s', (slug, title, summary, unrelatedTitle, unrelatedSummary) => {
  // The positive and opposing cases exercise both hero selection and the shared news index.
  expect(newsIndustries({ title, summary })).toContain(slug);
  expect(newsIndustries({ title: unrelatedTitle, summary: unrelatedSummary })).not.toContain(slug);
});

// Real MINING.COM headlines that said "mine" but not "mining" (15 Dec 2026). Mining's sector rule
// still needs an environmental context (water, environment, pollution...), so a pronoun "mine" does not.
it.each([
  'Ero Copper halts Brazil mine after water overflows',
  "Alaska judge upholds US Environmental Protection Agency's Pebble mine veto",
])('labels single-mine environmental news as mining: %s', title => {
  expect(newsIndustries({ title, summary: null })).toContain('mining-natural-resources');
});

it('does not label a pronoun "mine" as mining', () => {
  expect(newsIndustries({ title: 'Minister says the climate decision is mine to make', summary: null })).not.toContain('mining-natural-resources');
});

// Real stories that were on the wrong live page (16 Dec 2026): a project "pipeline" is not oil and gas,
// and a passing mention of water (a utility's name, domestic hot water) is not water news.
it.each([
  ['oil-gas-petrochemicals', 'Zambia’s solar project pipeline surpasses 20 GW', 'Over 1 GW of operational solar and a development pipeline of around 18.7 GW.'],
  ['oil-gas-petrochemicals', 'Peru unveils $11.1 billion power and grid investment pipeline', 'An investment pipeline including 11 solar plants and five wind farms.'],
  ['water-waste-circular-economy', 'Thermador unveils solar thermal system for domestic hot water, space heating', null],
  ['water-waste-circular-economy', 'Masdar secures $0.02485/kWh tariff for Dubai solar-plus-storage project', 'Dubai Electricity and Water Authority awarded the solar capacity.'],
])('keeps off-topic news off %s: %s', (slug, title, summary) => {
  expect(newsIndustries({ title, summary })).not.toContain(slug);
});

it.each([
  ['oil-gas-petrochemicals', 'EU approves new gas pipeline from Azerbaijan', null],
  ['oil-gas-petrochemicals', 'Pipeline leak spills crude into Louisiana wetlands', null],
  ['water-waste-circular-economy', 'IFC Raises SEK 1 Billion With Green Bond Targeting Water Infrastructure and Drought Insurance', null],
  ['water-waste-circular-economy', "India's Export Ban on Battery Waste Highlights Refining Challenges in Recycling", null],
  ['water-waste-circular-economy', 'Qatar Fund for Development, AfDB Set Five-Year Co-Financing Framework for African Renewables and Water Security', null],
  ['water-waste-circular-economy', 'Sewage spills into English rivers double in a year', 'Water companies face new fines.'],
  ['water-waste-circular-economy', 'Drought empties reservoirs across southern Spain', 'Regions plan water restrictions.'],
])('keeps on-topic news on %s: %s', (slug, title, summary) => {
  expect(newsIndustries({ title, summary })).toContain(slug);
});

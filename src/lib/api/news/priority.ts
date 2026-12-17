/**
 * Client, December 2026: in the homepage's four domain tabs, and then on each
 * industry page ("the same should also go for each industries updates"), put
 * first the stories that come from or are about
 *  - the UN and international organisations (UN Climate Change, IPCC, UNEP,
 *    UNIDO, UN-Energy, IEA, World Economic Forum "and similar"), including the
 *    UN agencies of each industry: FAO, IFAD and WFP (food), IMO and ICAO
 *    (transport), UN Tourism, WHO (health), ITU (telecoms), ILO, IAEA (nuclear),
 *  - climate and clean-energy finance from international development banks and
 *    development-finance institutions,
 *  - new research and studies.
 * Nothing is filtered out: ordinary news still fills the rest of a tab or page,
 * so the amount of content stays the same.
 *
 * Acronyms match case-sensitively ("IRENA" the agency, not "Irena" a person;
 * "UN" not French "un"; "WHO" not "Who will pay"). AFD is matched only by its
 * full name, because "AfD" is also a German party. Full names match in any case.
 * Research must be in the headline: a passing "researchers said" in a summary
 * is not a research story, and neither is a product "case study".
 */
const ORGANISATIONS = /\b(?:UN|UNFCCC|IPCC|UNEP|UNIDO|UNDP|WMO|IEA|IRENA|OECD|IMF|WEF|COP\d{2}|FAO|IFAD|WFP|IMO|ICAO|UNWTO|WHO|ITU|ILO|IAEA)\b/;
const ORGANISATION_NAMES = /\b(?:United Nations|UN[- ]Energy|Intergovernmental Panel on Climate Change|International Energy Agency|International Renewable Energy Agency|World Economic Forum|World Meteorological Organi[sz]ation|Food and Agriculture Organi[sz]ation|International Fund for Agricultural Development|World Food Programme|International Maritime Organi[sz]ation|International Civil Aviation Organi[sz]ation|World Tourism Organi[sz]ation|World Health Organi[sz]ation|International Telecommunication Union|International Labour Organi[sz]ation|International Atomic Energy Agency)\b/i;
const DEVELOPMENT_BANKS = /\b(?:MDBs?|AfDB|ADB|AIIB|EBRD|EIB|IFC|KfW|IDB|IsDB|NDB|DFIs?)\b/;
const DEVELOPMENT_BANK_NAMES = /\b(?:World Bank|development banks?|European Investment Bank|International Finance Corporation|Green Climate Fund|Global Environment Facility|climate finance|development finance|Agence Fran[cç]aise de D[eé]veloppement|French Development Agency)\b/i;
const CASE_STUDY = /\bcase[- ]stud(?:y|ies)\b/gi;
const RESEARCH_HEADLINE = /\b(?:study|studies|research|researchers|scientists|peer[- ]reviewed)\b/i;

/**
 * Only stories from the last 3 days jump the queue. 17 Dec 2026: with 7 days, 11 Dec stories
 * still led the Climate tab six days later, because only about three new climate priority
 * stories appear each week. After 3 days they take their normal newest-first place.
 */
export const PRIORITY_MAX_AGE_DAYS = 3;

type Story = { title: string; summary?: string | null; publishedAt?: string | null };

export function isPriorityStory(item: Story, now = Date.now()): boolean {
  const published = item.publishedAt ? Date.parse(item.publishedAt) : NaN;
  if (!Number.isFinite(published) || now - published > PRIORITY_MAX_AGE_DAYS * 86400000) return false;
  const text = `${item.title} ${item.summary ?? ''}`;
  return ORGANISATIONS.test(text) || ORGANISATION_NAMES.test(text)
    || DEVELOPMENT_BANKS.test(text) || DEVELOPMENT_BANK_NAMES.test(text)
    || RESEARCH_HEADLINE.test(item.title.replace(CASE_STUDY, ''));
}

/** Priority stories first; both groups keep their incoming (newest-first) order. */
export function priorityFirst<T extends Story>(items: T[], now = Date.now()): T[] {
  const priority = items.filter(item => isPriorityStory(item, now));
  return [...priority, ...items.filter(item => !priority.includes(item))];
}

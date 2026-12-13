/**
 * Client, December 2026: in the homepage's four domain tabs, put first the
 * stories that come from or are about
 *  - the UN and international organisations (UN Climate Change, IPCC, UNEP,
 *    UNIDO, UN-Energy, IEA, World Economic Forum "and similar"),
 *  - climate and clean-energy finance from international development banks,
 *  - new research and studies.
 * Nothing is filtered out: ordinary topic news still fills the rest of a tab,
 * so the homepage keeps the same amount of content.
 *
 * Acronyms match case-sensitively ("IRENA" the agency, not "Irena" a person;
 * "UN" not French "un"). Full names match in any case. Research must be in the
 * headline: a passing "researchers said" in a summary is not a research story.
 */
const ORGANISATIONS = /\b(?:UN|UNFCCC|IPCC|UNEP|UNIDO|UNDP|WMO|IEA|IRENA|OECD|IMF|WEF|COP\d{2})\b/;
const ORGANISATION_NAMES = /\b(?:United Nations|UN[- ]Energy|Intergovernmental Panel on Climate Change|International Energy Agency|International Renewable Energy Agency|World Economic Forum|World Meteorological Organi[sz]ation)\b/i;
const DEVELOPMENT_BANKS = /\b(?:MDBs?|AfDB|ADB|AIIB|EBRD|EIB|IFC)\b/;
const DEVELOPMENT_BANK_NAMES = /\b(?:World Bank|development banks?|European Investment Bank|International Finance Corporation|Green Climate Fund|Global Environment Facility|climate finance)\b/i;
const RESEARCH_HEADLINE = /\b(?:study|studies|research|researchers|scientists|peer[- ]reviewed)\b/i;

/** Only recent stories jump the queue, so an old report never leads a tab for weeks. */
export const PRIORITY_MAX_AGE_DAYS = 7;

type Story = { title: string; summary?: string | null; publishedAt?: string | null };

export function isPriorityStory(item: Story, now = Date.now()): boolean {
  const published = item.publishedAt ? Date.parse(item.publishedAt) : NaN;
  if (!Number.isFinite(published) || now - published > PRIORITY_MAX_AGE_DAYS * 86400000) return false;
  const text = `${item.title} ${item.summary ?? ''}`;
  return ORGANISATIONS.test(text) || ORGANISATION_NAMES.test(text)
    || DEVELOPMENT_BANKS.test(text) || DEVELOPMENT_BANK_NAMES.test(text)
    || RESEARCH_HEADLINE.test(item.title);
}

/** Priority stories first; both groups keep their incoming (newest-first) order. */
export function priorityFirst<T extends Story>(items: T[], now = Date.now()): T[] {
  const priority = items.filter(item => isPriorityStory(item, now));
  return [...priority, ...items.filter(item => !priority.includes(item))];
}

import { z } from 'zod';
import type { IndexEntry } from '@/app/(frontend)/search/searchIndex';
import { COMPANY } from '@/lib/content/company';
import { getArabicDomain } from '@/lib/i18n/domains';
import { getArabicIndustry } from '@/lib/i18n/industries';
import pageCopy from '@/lib/i18n/public-page-copy.json';
import { publicCopy, type SiteLanguage } from '@/lib/i18n/publicCopy';
import toolCopy from '@/lib/i18n/tool-copy.json';
import { AI_SEARCH_CONFIG } from './config';
import type { EnerqaBlock, PageLink } from './contract';
import type { Turn } from './session';

/**
 * The "Enerqa first" part. The model only decides WHETHER a question concerns Enerqa and picks page ids from a list.
 * Titles, text and links always come from the published pages, so the model cannot invent a service or an address.
 */
export type SitePage = { id: string; title: string; category: string; url: string; text: string };

/**
 * The About and Contact pages, word for word (a test compares them with the pages themselves).
 * They are not in the site search index, because adding them there would change today's search results.
 */
export const COMPANY_ENTRIES: IndexEntry[] = [
  {
    title: 'About Enerqa', url: '/about', group: 'domains', category: 'Company',
    excerpt: 'Enerqa is a multidisciplinary project-development and consultancy company working across climate action and carbon management, energy systems and transition, environment, nature and circularity, and sustainable business, ESG and finance. Our role is to connect technical understanding with the commercial, environmental and institutional decisions needed to develop practical initiatives.',
    body: [
      'An idea becomes a viable initiative through evidence, careful assessment and a clear delivery structure. Technical studies, business and financial modelling, environmental and social considerations, and implementation requirements need to inform one another.',
      'Engagement can begin with a new opportunity, an existing concept or a specific question within the project cycle. The scope is shaped around the decisions ahead and the work already completed.',
    ].join('\n'),
  },
  {
    title: 'Contact Enerqa', url: '/contact', group: 'domains', category: 'Company',
    excerpt: 'Share an idea, a project opportunity or a question about Enerqa’s work. A complete project brief is not required to begin a conversation.',
    body: [
      `Fact: Email: ${COMPANY.email}`,
      `Fact: Offices: ${COMPANY.offices.join(' and ')}`,
      `Fact: Registered office: ${COMPANY.address}`,
      'Fact: This page has a contact form for general enquiries and for discussing a project.',
    ].join('\n'),
  },
];

/** Every page the chat may mention, with a short id for the model. */
export function sitePages(entries: IndexEntry[]): SitePage[] {
  const hidden: readonly string[] = AI_SEARCH_CONFIG.hiddenPages;
  return [...COMPANY_ENTRIES, ...entries].filter(entry => !hidden.includes(entry.url)).map((entry, index) => ({
    id: `p${index + 1}`, title: entry.title, category: entry.category, url: entry.url,
    text: [entry.excerpt, entry.body].filter(Boolean).join('\n'),
  }));
}

/** The one definition of the decision: it becomes the JSON schema OpenAI must follow, and checks what comes back. */
export const decisionSchema = z.object({
  subject: z.string(), // naming the subject first makes the small model judge the question, not its keywords
  relation: z.enum(['unrelated', 'related', 'about_enerqa']),
  page_ids: z.array(z.string()).max(3),
  wants_contact: z.boolean(),
  promotions: z.enum(['unchanged', 'stop', 'allow']),
}).strict();

export type Decision = {
  relation: 'unrelated' | 'related' | 'about_enerqa';
  pages: SitePage[];
  wantsContact: boolean;
  promotions: 'unchanged' | 'stop' | 'allow';
};

function parseJson(raw: string): unknown {
  try { return JSON.parse(raw); } catch { return null; }
}

/** The pages behind a list of ids: unknown and repeated ids are dropped. */
export const pagesById = (ids: string[], pages: SitePage[]) =>
  [...new Set(ids)].flatMap(id => pages.find(page => page.id === id) ?? []);

/** Null when the decision cannot be trusted; the visitor then gets the general answer alone. */
export function readDecision(raw: string, pages: SitePage[]): Decision | null {
  const parsed = decisionSchema.safeParse(parseJson(raw));
  if (!parsed.success) return null;
  const { relation, page_ids, wants_contact, promotions } = parsed.data;
  const chosen = pagesById(page_ids, pages);
  if (relation === 'unrelated' || (relation === 'related' && !chosen.length)) return { relation: 'unrelated', pages: [], wantsContact: false, promotions };
  return { relation, pages: chosen, wantsContact: wants_contact, promotions };
}

export const companyAnswerSchema = z.object({ answer: z.string().min(1), page_ids: z.array(z.string()).max(3) }).strict();
export const readCompanyAnswer = (raw: string) => companyAnswerSchema.safeParse(parseJson(raw)).data ?? null;

/** The page's title and text in the visitor's language, where the site has a translation. */
function inLanguage(page: SitePage, language: SiteLanguage): { title: string; text: string } {
  const [firstLine] = page.text.split('\n');
  if (language === 'en') return { title: page.title, text: firstLine };
  const [, section, slug, anchor] = page.url.match(/^\/(domains|industries)\/([^#]+)(?:#(.+))?$/) ?? [];
  const domain = section === 'domains' ? getArabicDomain(slug) : undefined;
  const capability = anchor ? domain?.capabilities[anchor] : undefined;
  const industry = section === 'industries' ? getArabicIndustry(slug) : undefined;
  if (capability) return { title: capability.heading, text: capability.narrative };
  if (domain && !anchor) return { title: domain.title, text: domain.introduction };
  if (industry) return { title: industry.title, text: industry.introduction };
  const translate = (text: string) => publicCopy(language, { ...pageCopy, ...toolCopy }, text);
  return { title: translate(page.title), text: translate(firstLine) };
}

/** The first whole sentences of a text, about three lines on a phone. */
export function opening(text: string, limit = 260): string {
  const [paragraph] = text.trim().split(/\n+/);
  if (paragraph.length <= limit) return paragraph;
  let out = '';
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(paragraph)) {
    if ((out + segment).trimEnd().length > limit) break;
    out += segment;
  }
  return out.trim() || `${paragraph.slice(0, limit).replace(/\s+\S*$/, '')}…`;
}

export const pageLink = (page: SitePage, language: SiteLanguage): PageLink =>
  ({ title: inLanguage(page, language).title, category: page.category, url: page.url });

export function enerqaBlock(decision: Decision, language: SiteLanguage): EnerqaBlock | null {
  // Lead with a page that has something to say; one without a summary can still be a "more" link.
  const main = decision.pages.find(page => page.text) ?? decision.pages[0];
  if (decision.relation === 'unrelated' || !main) return null;
  return {
    page: { ...pageLink(main, language), text: opening(inLanguage(main, language).text) },
    more: decision.pages.filter(page => page !== main).map(page => pageLink(page, language)),
    contact: decision.wantsContact,
  };
}

/** Enerqa by name, in English or Arabic, including the usual misspellings. "Energa" is another company. */
export const mentionsEnerqa = (text: string) => /enerqu?a|[اإأ]ني?ر[قك]ا/i.test(text);

/**
 * A cheap guess, used only to decide the ORDER of the calls: when a question is probably about Enerqa, wait for the
 * decision before paying for a general answer that would be thrown away. A wrong guess costs a second, nothing else.
 */
export function probablyAboutEnerqa(question: string, history: Pick<Turn, 'aboutEnerqa'>[]): boolean {
  return mentionsEnerqa(question) || Boolean(history.at(-1)?.aboutEnerqa)
    || /\byour (company|team|services?|prices?|pricing|fees?|rates?|offices?|clients?|projects?|consultants?|experts?)\b|\b(do|can|could|would) you (charge|offer|provide|cost)\b|\b(contact|reach|call|visit|hire|work with) you\b|(خدمات|أسعار|شركت|مكاتب|فريق)كم|معكم/i.test(question);
}

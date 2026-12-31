import { zodTextFormat } from 'openai/helpers/zod';
import type { Response } from 'openai/resources/responses/responses';
import type { IndexEntry } from '@/app/(frontend)/search/searchIndex';
import type { SiteLanguage } from '@/lib/i18n/site';
import { readAnswer } from './answer';
import { AI_SEARCH_CONFIG } from './config';
import type { ChatReply } from './contract';
import { companyAnswerSchema, decisionSchema, enerqaBlock, mentionsEnerqa, pageLink, pagesById, probablyAboutEnerqa, readCompanyAnswer, readDecision, sitePages, type Decision, type SitePage } from './enerqa';
import { answerInstructions, COMPANY, DECISION } from './prompts';
import { ChatFailure, checkAnswer, checkQuestion, respond, type Meter, type Verdict } from './provider';
import type { Turn } from './session';

type Ask = {
  question: string; language: SiteLanguage; history: Turn[]; promotionsOff: boolean; searchAllowed: boolean;
  /** A salted session code. OpenAI asks for one so that it can block one abuser instead of the whole account. */
  safetyId: string;
  loadIndex: () => Promise<IndexEntry[]>;
  meter: Meter; isStopped: () => boolean; deadline: AbortSignal; now?: Date;
};
export type Answered = {
  reply: Omit<ChatReply, 'schema_version' | 'request_id' | 'context'>;
  /** What to remember for follow-up questions. */
  turn: Pick<Turn, 'answer' | 'aboutEnerqa' | 'page'>;
  promotionsOff: boolean;
};

const REASONING = { effort: 'low' } as const;
const MODERATION = { model: AI_SEARCH_CONFIG.moderationModel };
/** Our own citation links mean nothing to the model, so they are not sent back to it. */
const withoutCitations = (text: string) => text.replace(/ ?\[[^\]]*\]\(#source-\d+\)/g, '');
/** The company answer may not contain links: the page adds them. Keep the words, drop the address. */
const withoutLinks = (text: string) => text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, '').trim();

/** Answer one question: is it safe, does it concern Enerqa, and what is the answer. */
export async function answerQuestion(ask: Ask): Promise<Answered> {
  const { question, language, meter, deadline, now = new Date() } = ask;
  const history = ask.history.filter(turn => turn.answer); // a refused question has no answer to build on
  const pay = (options: Parameters<typeof respond>[0]) => {
    if (ask.isStopped()) throw new ChatFailure('stopped');
    return respond({ safety_identifier: ask.safetyId, reasoning: REASONING, ...options }, { meter, deadline });
  };
  const reply = (over: Partial<Answered['reply']>): Answered['reply'] => ({
    status: 'complete', refusal: null, basis: 'none', answer: '', cut_short: false, sources: [], answered_at: new Date().toISOString(), enerqa: null, pages: [], contact: false, ...over });
  const refused = (refusal: NonNullable<Verdict>): Answered =>
    ({ reply: reply({ status: 'refused', refusal }), turn: { answer: '', aboutEnerqa: false, page: null }, promotionsOff: ask.promotionsOff });

  // The index comes from our own database, so it can load while the free safety check runs.
  const index = ask.loadIndex().catch(() => [] as IndexEntry[]);
  const unsafe = await checkQuestion(question, deadline);
  if (unsafe) return refused(unsafe);
  const pages = sitePages(await index);

  const decide = async (): Promise<Decision | null> => {
    const response = await pay({
      instructions: DECISION, max_output_tokens: AI_SEARCH_CONFIG.outputTokens.decision, text: { format: zodTextFormat(decisionSchema, 'enerqa_relevance') },
      input: [
        // The page list is the same for every visitor, so it goes first, where OpenAI's cheaper cached price applies.
        { role: 'developer', content: `Pages:\n${pages.map(page => `${page.id} | ${page.category} | ${page.title}`).join('\n')}` },
        { role: 'user', content: JSON.stringify({ earlier: history.slice(-3).map(turn => ({ question: turn.question.slice(0, 500), about_enerqa: turn.aboutEnerqa, enerqa_page_shown: turn.page })), current_question: question }) },
      ],
    });
    return response.status === 'completed' ? readDecision(response.output_text, pages) : null;
  };

  const askGeneral = () => pay({
    instructions: answerInstructions({ now, language, searchAllowed: ask.searchAllowed }), moderation: MODERATION, max_output_tokens: AI_SEARCH_CONFIG.outputTokens.answer,
    input: [
      ...history.flatMap(turn => [{ role: 'user' as const, content: turn.question }, { role: 'assistant' as const, content: withoutCitations(turn.answer) }]),
      { role: 'user' as const, content: question },
    ],
    ...(ask.searchAllowed ? {
      // "auto": the model decides whether to search, because an email draft needs none and a search costs most of the money.
      tool_choice: 'auto' as const, max_tool_calls: AI_SEARCH_CONFIG.maxSearches,
      tools: [{ type: 'web_search' as const, external_web_access: true, search_context_size: 'low' as const, filters: { blocked_domains: ['enerqa.co.uk'] } as object }],
    } : {}),
  });

  const answerAboutEnerqa = async (decision: Decision | null, promotionsOff: boolean): Promise<Answered> => {
    const response = await pay({
      instructions: COMPANY, moderation: MODERATION, max_output_tokens: AI_SEARCH_CONFIG.outputTokens.company, text: { format: zodTextFormat(companyAnswerSchema, 'enerqa_answer') },
      input: [
        { role: 'developer', content: `Pages:\n${JSON.stringify(knownAboutEnerqa(pages, decision))}` },
        { role: 'user', content: JSON.stringify({ earlier: history.slice(-3).map(turn => ({ question: turn.question, answer: withoutCitations(turn.answer).slice(0, 1000) })), current_question: question }) },
      ],
    });
    const verdict = checkAnswer(response);
    if (verdict) return refused(verdict);
    const written = response.status === 'completed' ? readCompanyAnswer(response.output_text) : null;
    if (!written) throw new ChatFailure('unavailable');
    const used = pagesById(written.page_ids, pages);
    const answer = withoutLinks(written.answer);
    return {
      reply: reply({ basis: 'enerqa_pages', answer, pages: (used.length ? used : decision?.pages ?? []).map(page => pageLink(page, language)), contact: decision?.wantsContact ?? false }),
      turn: { answer, aboutEnerqa: true, page: null }, promotionsOff,
    };
  };

  // Both at once, to save time, unless the question looks like it is about Enerqa: then a general answer would be wasted.
  const deciding = decide().catch(error => { if (error instanceof ChatFailure && error.code === 'stopped') throw error; return null; });
  const early: Promise<Response> | null = probablyAboutEnerqa(question, history) ? null : askGeneral();
  early?.catch(() => {}); // it is awaited below; without this, a failure in between would count as unhandled
  const decision = await deciding;
  const promotionsOff = decision?.promotions === 'stop' || (ask.promotionsOff && decision?.promotions !== 'allow');
  if (decision?.relation === 'about_enerqa' || (!decision && mentionsEnerqa(question))) return answerAboutEnerqa(decision, promotionsOff);

  const response = await (early ?? askGeneral());
  const verdict = checkAnswer(response);
  if (verdict) return refused(verdict);
  const general = readAnswer(response);
  if (general.state === 'refused') return refused('policy');
  if (general.state === 'failed') throw new ChatFailure('unavailable');
  // The model was told not to. If it still writes about Enerqa, only the published pages may answer.
  if (mentionsEnerqa(general.text)) return answerAboutEnerqa(decision, promotionsOff);

  const enerqa = decision && !promotionsOff ? enerqaBlock(decision, language) : null;
  return {
    reply: reply({ basis: ask.searchAllowed ? general.basis : 'search_paused', answer: general.text, cut_short: general.cutShort, sources: general.sources, enerqa }),
    turn: { answer: general.text, aboutEnerqa: false, page: enerqa?.page.title ?? null }, promotionsOff,
  };
}

/** What the company answer may read: full text of the main pages and of those the decision chose, titles of the rest. */
function knownAboutEnerqa(pages: SitePage[], decision: Decision | null) {
  const inFull = (page: SitePage) => ['Company', 'Overview', 'Lifecycle', 'Domain', 'Tool'].includes(page.category) || decision?.pages.includes(page);
  return pages.map(page => ({ id: page.id, kind: page.category, title: page.title, ...(inFull(page) ? { text: page.text } : {}) }));
}

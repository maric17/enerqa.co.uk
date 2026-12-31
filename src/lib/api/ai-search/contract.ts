import { z } from 'zod';

/**
 * What the browser sends to /api/ai-search and what it gets back.
 * Shared by the route and the page, so the two cannot drift apart. No server code or secrets here.
 */
export const MAX_QUESTION = 2000;

// strict(): an unknown field is refused. Earlier answers in particular are never accepted from the browser.
export const askSchema = z.object({
  request_id: z.uuid(),
  query: z.string().trim().min(1).max(MAX_QUESTION),
  locale: z.enum(['en', 'ar']),
  previous_request_id: z.uuid().nullable(),
}).strict();
export const feedbackSchema = z.object({ request_id: z.uuid(), helpful: z.boolean() }).strict();
/** One id stops that question; null clears the whole conversation. */
export const stopSchema = z.object({ request_id: z.uuid().nullable() }).strict();

/** What an answer rests on. The page turns each of these into a plain sentence. */
export type Basis =
  | 'web' // it searched and links its sources
  | 'knowledge' // no search: general knowledge, not checked
  | 'unverified' // it searched, but no source could be linked
  | 'search_failed'
  | 'search_paused' // 90% of the month's money is used
  | 'enerqa_pages' // only Enerqa's own published pages
  | 'none';

export type Source = { id: string; title: string; url: string; site: string };
export type PageLink = { title: string; category: string; url: string };

/** Always shown above the general answer. Text and links come from the site itself, never from the model. */
export type EnerqaBlock = { page: PageLink & { text: string }; more: PageLink[]; contact: boolean };

export type ChatReply = {
  schema_version: '1.0';
  request_id: string;
  status: 'complete' | 'refused';
  /** Why it was refused: a crisis gets a supportive message instead of a plain refusal. */
  refusal: 'policy' | 'self_harm' | null;
  basis: Basis;
  /** Markdown. A citation is a link to "#source-1", which the page swaps for the real source. */
  answer: string;
  cut_short: boolean;
  sources: Source[];
  answered_at: string;
  enerqa: EnerqaBlock | null;
  /** For questions about Enerqa itself: the pages the answer was written from. */
  pages: PageLink[];
  contact: boolean;
  /** "lost": the earlier questions are gone from the server, so this answer could not use them. */
  context: 'none' | 'used' | 'lost';
};

export type ChatErrorCode = 'invalid_request' | 'busy' | 'rate_limited' | 'duplicate' | 'budget' | 'timeout' | 'stopped' | 'unavailable';
export type ChatError = { request_id: string | null; error: { code: ChatErrorCode; message: string; retry_after_seconds: number | null } };

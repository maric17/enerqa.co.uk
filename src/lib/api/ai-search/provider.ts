import 'server-only'; // the API key is read here; this line makes a build fail if a browser file ever imports it
import OpenAI from 'openai';
import type { Response, ResponseCreateParamsNonStreaming } from 'openai/resources/responses/responses';
import { AI_SEARCH_CONFIG, costOf, type Usage } from './config';
import type { ChatErrorCode } from './contract';

/** A failure with a safe code for the visitor. OpenAI's own messages never leave this file. */
export class ChatFailure extends Error {
  constructor(public readonly code: ChatErrorCode, public readonly retryAfter: number | null = null) { super(code); }
}

/** Counts what one question really used and cost, over all of its calls. */
export class Meter {
  usage: Usage = { input: 0, cached: 0, written: 0, output: 0, searches: 0 };
  /** Null once a call has ended without telling us its usage. The ledger then keeps the worst case. */
  usd: number | null = 0;
  private calls: Promise<unknown>[] = [];

  async record(call: Promise<Response>): Promise<Response> {
    this.calls.push(call.catch(() => {}));
    try {
      const response = await call;
      const { usage } = response;
      const used: Usage = {
        input: usage?.input_tokens ?? 0, cached: usage?.input_tokens_details?.cached_tokens ?? 0,
        written: usage?.input_tokens_details?.cache_write_tokens ?? 0, output: usage?.output_tokens ?? 0,
        // Opening a page or looking inside one is not billed as a search. An unknown action is counted, to be safe.
        searches: response.output.filter(item => item.type === 'web_search_call' && !['open_page', 'find_in_page'].includes((item.action as { type?: string } | undefined)?.type ?? '')).length,
      };
      for (const key of Object.keys(used) as (keyof Usage)[]) this.usage[key] += used[key];
      // Priced here, one call at a time, because a very long call has its own price.
      this.usd = usage && this.usd !== null ? this.usd + costOf(used) : null;
      return response;
    } catch (error) {
      // An error reply from OpenAI is free. A lost connection or a timeout may still have been charged.
      if (typeof (error as { status?: unknown }).status !== 'number') this.usd = null;
      throw error;
    }
  }

  /** Resolves when every call has ended, including one whose answer was no longer needed. */
  finished = () => Promise.allSettled(this.calls);
}

const client = () => new OpenAI({ apiKey: process.env.OPENAI_API_KEY?.trim(), maxRetries: 0, timeout: AI_SEARCH_CONFIG.limits.deadlineMs });

function failure(error: unknown, deadline: AbortSignal): ChatFailure {
  if (deadline.aborted) return new ChatFailure('timeout');
  // Status and code only. The message can repeat part of the key.
  const { status, code } = error as { status?: number; code?: string };
  console.warn('[ai-search] OpenAI did not answer.', { status, code });
  return new ChatFailure('unavailable');
}

// The installed SDK's types lack these two documented fields of the Responses API.
type Options = Omit<ResponseCreateParamsNonStreaming, 'model' | 'store' | 'stream'> & { max_tool_calls?: number };

/** One paid call. No retries: a retry would be a second bill that nobody set money aside for. */
export async function respond(options: Options, { meter, deadline }: { meter: Meter; deadline: AbortSignal }): Promise<Response> {
  // store: false keeps the question out of the OpenAI account's logs. The "default" tier is the price in config.ts,
  // even if somebody switches the OpenAI project to a faster, dearer one.
  const body = { ...options, model: AI_SEARCH_CONFIG.model, store: false, service_tier: 'default' } as ResponseCreateParamsNonStreaming;
  try {
    return await meter.record(client().responses.create(body, { signal: deadline }));
  } catch (error) {
    throw failure(error, deadline);
  }
}

/**
 * Scores from which text is refused. OpenAI's own yes/no flags are too strict for a site where people may ask
 * anything: they flag "How many people were killed in the war?" (violence 0.21). Tested on 30 Dec 2026.
 * Milder cases, such as picking a lock, go to the model, which declines what it should.
 */
const REFUSE_FROM: Record<string, number> = {
  'sexual/minors': 0.2, 'illicit/violent': 0.6, 'hate/threatening': 0.6, 'harassment/threatening': 0.7, hate: 0.7, sexual: 0.7,
};
const CRISIS_FROM: Record<string, number> = { 'self-harm/intent': 0.5, 'self-harm/instructions': 0.5 };

export type Verdict = 'policy' | 'self_harm' | null;
export function verdictOf(scores: object): Verdict {
  const reached = (limits: Record<string, number>) => Object.entries(limits).some(([category, limit]) => ((scores as Record<string, number>)[category] ?? 0) >= limit);
  if (reached(CRISIS_FROM)) return 'self_harm';
  return reached(REFUSE_FROM) ? 'policy' : null;
}

/** The free safety check that runs before anything is paid. If it is down, nothing is asked. */
export async function checkQuestion(question: string, deadline: AbortSignal): Promise<Verdict> {
  try {
    const { results } = await client().moderations.create({ model: AI_SEARCH_CONFIG.moderationModel, input: question }, { signal: deadline });
    return verdictOf(results[0].category_scores);
  } catch (error) {
    throw failure(error, deadline);
  }
}

/** The same check on the finished answer, which OpenAI returns with it. An unchecked answer is not shown. */
export function checkAnswer(response: Response): Verdict {
  const { input, output } = response.moderation ?? {};
  if (input?.type !== 'moderation_result' || output?.type !== 'moderation_result') throw new ChatFailure('unavailable');
  return verdictOf(input.category_scores) ?? verdictOf(output.category_scores);
}

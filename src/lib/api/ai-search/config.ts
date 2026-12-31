/**
 * Every setting of the AI chat that a person may want to change later.
 * Server only: nothing here is sent to the browser.
 */

// US dollars per million tokens, standard tier. Checked on OpenAI's pricing page on 31 Dec 2026.
// A request that reads more than LONG_REQUEST tokens pays the long price for all of its tokens.
// A model missing from this list cannot be chosen: without its price the monthly stop would not work.
const PRICES = {
  'gpt-6-luna': { short: { input: 0.1, cached: 0.01, written: 0.125, output: 0.5 }, long: { input: 0.2, cached: 0.02, written: 0.25, output: 0.75 } },
  'gpt-6.1-terra': { short: { input: 1, cached: 0.05, written: 1.25, output: 5 }, long: { input: 2, cached: 0.1, written: 2.5, output: 7.5 } },
  'gpt-6.2-sol': { short: { input: 2, cached: 0.1, written: 2.5, output: 10 }, long: { input: 4, cached: 0.2, written: 5, output: 15 } },
};
const LONG_REQUEST = 272_000;
const SEARCH_USD = 0.01; // for each web search, on top of its tokens

// To change the model, change this one line.
const MODEL: keyof typeof PRICES = 'gpt-6-luna';

export const AI_SEARCH_CONFIG = {
  model: MODEL,
  moderationModel: 'omni-moderation-latest', // free of charge

  // Per calendar month, UTC. Matches the limit the client set on the OpenAI key.
  monthlyBudgetUsd: 25,
  budgetThresholds: { warn: [0.5, 0.8], restrictSearch: 0.9, stop: 1 },

  // Handoff section 13. "Visitor" means one network address, stored only as a salted daily code.
  limits: {
    session: { minute: 5, day: 30 },
    visitor: { minute: 20, day: 100 },
    concurrent: 20,
    questionChars: 2000,
    historyTurns: 6,
    historyTokens: 4000,
    deadlineMs: 25_000,
  },

  // The most one question may use, over all of its calls. The worst-case reservation below adds these up.
  maxSearches: 3,
  promptTokens: 120_000, // question, earlier turns, instructions and page lists; a test proves that they fit
  outputTokens: { answer: 2400, company: 1200, decision: 800 }, // including the model's own thinking

  /**
   * Addresses of published pages the chat must never put forward, for example
   * '/domains/climate-action-carbon-management#carbon-markets-carbon-credit-projects'.
   * The page itself stays on the site.
   */
  hiddenPages: [] as string[],
} as const;

/** The single switch. Both parts are needed, and only the exact word "true" counts. */
export function aiSearchEnabled(): boolean {
  return process.env.AI_SEARCH_ENABLED === 'true' && Boolean(process.env.OPENAI_API_KEY?.trim());
}

export type Usage = { input: number; cached: number; written: number; output: number; searches: number };

/**
 * What ONE request to OpenAI costs. Never give it the total of several: the price depends on the size of each.
 * `input` includes the cached and cache-written tokens, as OpenAI reports it.
 */
export function costOf(usage: Usage): number {
  const { short, long } = PRICES[AI_SEARCH_CONFIG.model];
  const price = usage.input > LONG_REQUEST ? long : short;
  const plain = Math.max(0, usage.input - usage.cached - usage.written);
  return (plain * price.input + usage.cached * price.cached + usage.written * price.written + usage.output * price.output) / 1_000_000
    + usage.searches * SEARCH_USD;
}

/** Set aside before a question is answered, so many questions at once cannot overspend together. */
export function worstCaseUsd(withSearch: boolean): number {
  const { maxSearches, promptTokens, outputTokens: { answer, company, decision } } = AI_SEARCH_CONFIG;
  // The "written to cache" price is the dearest for reading.
  const dearest = (input: number, output: number, searches = 0) => costOf({ input, cached: 0, written: input, output, searches });
  const withoutSearch = dearest(promptTokens, answer + company + decision);
  // OpenAI caps the web-search window at 128,000 tokens. Assume that it is full, and read again after every search.
  return withSearch ? withoutSearch + dearest(128_000 * (maxSearches + 1), answer, maxSearches) : withoutSearch;
}

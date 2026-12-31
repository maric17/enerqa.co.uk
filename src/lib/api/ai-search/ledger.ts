import type { PoolClient } from 'pg';
import { providerDatabase } from '@/lib/api/core/storage';
import { AI_SEARCH_CONFIG, worstCaseUsd, type Usage } from './config';

/**
 * The money book of the AI chat (scripts/ai-search/storage.sql).
 * Every question sets aside its worst-case cost BEFORE anything is paid, then
 * the real cost replaces it. If the book cannot be written, nothing is paid.
 */
const { session, visitor } = AI_SEARCH_CONFIG.limits;
const DAY = 86_400;

export type Reservation =
  | { ok: true; searchAllowed: boolean }
  | { ok: false; code: 'duplicate' | 'rate_limited' | 'budget'; retryAfter: number | null };

type Counts = {
  now: Date; spent: string; duplicate: boolean;
  session_minute: string; session_day: string; visitor_minute: string; visitor_day: string;
  session_minute_since: Date | null; session_day_since: Date | null; visitor_minute_since: Date | null;
};

// statement_timestamp() is read after the lock is held, so every count below sees the same moment.
const COUNT = `
  SELECT statement_timestamp() AS now,
    EXISTS (SELECT 1 FROM enerqa_connectors.ai_search_requests WHERE request_id = $1) AS duplicate,
    -- A question whose real cost is not known yet counts at its worst case.
    coalesce(sum(coalesce(actual_usd, reserved_usd)) FILTER (WHERE created_at >= since.month), 0) AS spent,
    count(*) FILTER (WHERE session_hash = $2 AND created_at > since.minute) AS session_minute,
    min(created_at) FILTER (WHERE session_hash = $2 AND created_at > since.minute) AS session_minute_since,
    count(*) FILTER (WHERE session_hash = $2 AND created_at > since.day) AS session_day,
    min(created_at) FILTER (WHERE session_hash = $2 AND created_at > since.day) AS session_day_since,
    count(*) FILTER (WHERE visitor_hash = $3 AND created_at > since.minute) AS visitor_minute,
    min(created_at) FILTER (WHERE visitor_hash = $3 AND created_at > since.minute) AS visitor_minute_since,
    count(*) FILTER (WHERE visitor_hash = $3 AND created_at > since.day) AS visitor_day
  FROM enerqa_connectors.ai_search_requests, (SELECT
    date_trunc('month', statement_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS month,
    statement_timestamp() - interval '1 minute' AS minute,
    statement_timestamp() - interval '1 day' AS day) AS since
  WHERE created_at >= least(since.month, since.day)`;

/** Seconds until the oldest counted question no longer counts. */
const secondsLeft = (now: Date, since: Date | null, span: number) =>
  Math.max(1, Math.ceil(((since ?? now).getTime() - now.getTime()) / 1000 + span));

/** The first limit that is already full, as a refusal. */
function limitReached(c: Counts): Reservation | null {
  const wait = (retryAfter: number): Reservation => ({ ok: false, code: 'rate_limited', retryAfter });
  if (Number(c.session_day) >= session.day) return wait(secondsLeft(c.now, c.session_day_since, DAY));
  // The visitor code is new every UTC day, so that limit ends at midnight.
  if (Number(c.visitor_day) >= visitor.day) return wait(DAY - Math.floor(c.now.getTime() / 1000) % DAY);
  if (Number(c.session_minute) >= session.minute) return wait(secondsLeft(c.now, c.session_minute_since, 60));
  if (Number(c.visitor_minute) >= visitor.minute) return wait(secondsLeft(c.now, c.visitor_minute_since, 60));
  return null;
}

/** One log line per month and threshold (and again after a restart), for whoever reads the server journal. */
function warnAboutBudget(spent: number, now: Date) {
  const memory = globalThis as unknown as { __enerqaAiBudgetWarnings?: Set<string> };
  const warned = memory.__enerqaAiBudgetWarnings ??= new Set();
  const reached = AI_SEARCH_CONFIG.budgetThresholds.warn.filter(share => spent >= share * AI_SEARCH_CONFIG.monthlyBudgetUsd).at(-1);
  if (!reached || warned.has(`${now.toISOString().slice(0, 7)}:${reached}`)) return;
  warned.add(`${now.toISOString().slice(0, 7)}:${reached}`);
  console.warn(`[ai-search] ${reached * 100}% of the monthly AI budget is used.`, { spentUsd: spent, budgetUsd: AI_SEARCH_CONFIG.monthlyBudgetUsd });
}

/** Check every limit and set the money aside, one question at a time across the whole site. */
export async function reserve({ requestId, session: sessionHash, visitor: visitorHash }: { requestId: string; session: string; visitor: string }): Promise<Reservation> {
  let client: PoolClient | undefined;
  try {
    client = await providerDatabase()?.connect();
    if (!client) throw new Error('No database is configured.');
    await client.query('BEGIN');
    await client.query("SET LOCAL statement_timeout = '5s'");
    // Without this lock, two questions at the same moment could both take the last dollar.
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['enerqa-budget:ai-search']);
    const { rows: [counts] } = await client.query<Counts>(COUNT, [requestId, sessionHash, visitorHash]);
    const spent = Number(counts.spent);
    const { monthlyBudgetUsd: budget, budgetThresholds: share } = AI_SEARCH_CONFIG;
    // A search costs about twenty times more than the words, so it is the first thing to stop.
    const searchAllowed = spent + worstCaseUsd(true) <= budget * share.restrictSearch;
    const amount = worstCaseUsd(searchAllowed);
    let result: Reservation = { ok: true, searchAllowed };
    if (counts.duplicate) result = { ok: false, code: 'duplicate', retryAfter: null };
    else if (spent + amount > budget * share.stop) result = { ok: false, code: 'budget', retryAfter: null };
    else result = limitReached(counts) ?? result;
    if (result.ok) {
      await client.query(`INSERT INTO enerqa_connectors.ai_search_requests(request_id, reserved_usd, model, session_hash, visitor_hash)
        VALUES ($1, $2, $3, $4, $5)`, [requestId, amount, AI_SEARCH_CONFIG.model, sessionHash, visitorHash]);
    }
    await client.query('COMMIT');
    warnAboutBudget(spent, counts.now);
    return result;
  } catch (error) {
    await client?.query('ROLLBACK').catch(() => {});
    // Only the short error code: the driver's own message can contain connection details.
    // 42P01 = the table is missing, 42501 = grant-app.sql has not been run, ECONNREFUSED = no database.
    console.warn('[ai-search] The AI ledger could not be used, so no question was sent.', { code: (error as { code?: string }).code ?? 'unknown' });
    throw new Error('AI ledger unavailable');
  } finally {
    client?.release();
  }
}

/** Replace the reservation with the real cost. If that is not known (null), the worst case keeps counting. */
export async function settle(requestId: string, { usage, usd, outcome }: { usage: Usage; usd: number | null; outcome: string }): Promise<void> {
  await providerDatabase()?.query(`UPDATE enerqa_connectors.ai_search_requests
    SET settled_at = clock_timestamp(), actual_usd = $2, outcome = $3, input_tokens = $4, cached_tokens = $5, output_tokens = $6, searches = $7
    WHERE request_id = $1 AND settled_at IS NULL`, [requestId, usd === null ? null : Number(usd.toFixed(6)), outcome, usage.input, usage.cached, usage.output, usage.searches])
    // The answer is already paid for: show it. The reservation stays in the book, which is the safe side.
    .catch(() => console.warn('[ai-search] A question could not be settled; its worst-case cost keeps counting.'));
}

/** Helpful / not helpful. Only the browser session that asked the question can rate it. */
export async function saveFeedback(requestId: string, sessionHash: string, helpful: boolean): Promise<boolean> {
  const result = await providerDatabase()?.query(
    'UPDATE enerqa_connectors.ai_search_requests SET helpful = $3 WHERE request_id = $1 AND session_hash = $2', [requestId, sessionHash, helpful]);
  return Boolean(result?.rowCount);
}

/**
 * Housekeeping, run by the scheduled news jobs (news/cron.ts). The limits look back one day at most, so the
 * session and visitor codes are blanked after two. Whole rows go after ninety days (handoff, section 13).
 */
export async function tidyLedger(): Promise<void> {
  const db = providerDatabase();
  // The table does not exist until the chat is launched; that is not an error.
  const table = await db?.query("SELECT to_regclass('enerqa_connectors.ai_search_requests') IS NOT NULL AS ready");
  if (!table?.rows[0]?.ready) return;
  await db!.query("DELETE FROM enerqa_connectors.ai_search_requests WHERE created_at < clock_timestamp() - interval '90 days'");
  await db!.query(`UPDATE enerqa_connectors.ai_search_requests SET session_hash = NULL, visitor_hash = NULL
    WHERE created_at < clock_timestamp() - interval '2 days' AND (session_hash IS NOT NULL OR visitor_hash IS NOT NULL)`);
}

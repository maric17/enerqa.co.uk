// @vitest-environment node
/**
 * The ledger against a real Postgres: the counting and locking happen in SQL, so a fake cannot prove them.
 * Skipped unless a THROWAWAY database is given (this file deletes rows):
 *   AI_LEDGER_TEST_DB=postgres://…@127.0.0.1:55433/… npx vitest run src/lib/api/ai-search/ledger.db.test.ts
 */
import { readFileSync } from 'node:fs';
import { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { worstCaseUsd } from './config';
import { tidyLedger, reserve, saveFeedback, settle } from './ledger';

const uri = process.env.AI_LEDGER_TEST_DB ?? '';
// A second guard, so this can never empty a real table.
const throwaway = /@127\.0\.0\.1:\d+\//.test(uri) && !uri.includes('production');
const id = () => crypto.randomUUID();
const table = 'enerqa_connectors.ai_search_requests';

describe.skipIf(!throwaway)('the ledger on a real database', () => {
  const db = new Client({ connectionString: uri });
  const spend = (usd: number, when = 'clock_timestamp()', session = 'other', visitor = 'other', count = 1) => db.query(
    `INSERT INTO ${table}(request_id, created_at, settled_at, reserved_usd, actual_usd, model, session_hash, visitor_hash)
     SELECT gen_random_uuid(), ${when}, clock_timestamp(), 0.1, $1, 'test', $2, $3 FROM generate_series(1, $4)`, [usd, session, visitor, count]);
  const fill = (count: number, when: string, session: string, visitor: string) => spend(0, when, session, visitor, count);

  beforeAll(async () => {
    vi.stubEnv('DATABASE_URI', uri);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await db.connect();
    const sql = readFileSync('scripts/ai-search/storage.sql', 'utf8');
    await db.query(sql); await db.query(sql); // running the file twice must be harmless
  });
  beforeEach(() => db.query(`DELETE FROM ${table}`));
  afterAll(async () => { await db.query(`DELETE FROM ${table}`); await db.end(); vi.unstubAllEnvs(); });

  it('lets through only what the month can still pay for, however many arrive at once', async () => {
    // Room for exactly three questions without web search.
    await spend(25 - 3.5 * worstCaseUsd(false));
    const answers = await Promise.all(Array.from({ length: 12 }, (_, i) => reserve({ requestId: id(), session: `s${i}`, visitor: `v${i}` })));
    expect(answers.filter(a => a.ok)).toHaveLength(3);
    expect(answers.filter(a => !a.ok && a.code === 'budget')).toHaveLength(9);
    const { rows: [{ total }] } = await db.query(`SELECT sum(coalesce(actual_usd, reserved_usd)) AS total FROM ${table}`);
    expect(Number(total)).toBeLessThanOrEqual(25);
  });

  it('accepts one of ten copies of the same question', async () => {
    const requestId = id();
    const answers = await Promise.all(Array.from({ length: 10 }, () => reserve({ requestId, session: 's', visitor: 'v' })));
    expect(answers.filter(a => a.ok)).toHaveLength(1);
    expect(answers.filter(a => !a.ok && a.code === 'duplicate')).toHaveLength(9);
  });

  it('applies the four limits, and forgets them when the time has passed', async () => {
    const ask = () => reserve({ requestId: id(), session: 's', visitor: 'v' });
    await fill(5, "clock_timestamp() - interval '20 seconds'", 's', 'x');
    expect(await ask()).toMatchObject({ code: 'rate_limited', retryAfter: 40 });
    await db.query(`DELETE FROM ${table}`);
    await fill(5, "clock_timestamp() - interval '61 seconds'", 's', 'x');
    expect(await ask()).toMatchObject({ ok: true });
    await fill(25, "clock_timestamp() - interval '2 hours'", 's', 'x');
    expect(await ask()).toMatchObject({ code: 'rate_limited' });
    await db.query(`DELETE FROM ${table}`);
    await fill(20, "clock_timestamp() - interval '30 seconds'", 'x', 'v');
    expect(await ask()).toMatchObject({ code: 'rate_limited', retryAfter: 30 });
    await db.query(`DELETE FROM ${table}`);
    await fill(100, "clock_timestamp() - interval '2 minutes'", 'x', 'v');
    expect(await ask()).toMatchObject({ code: 'rate_limited' });
  });

  it('starts each month from zero and pauses search at 90%', async () => {
    await spend(24.9, "date_trunc('month', clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' - interval '1 second'");
    expect(await reserve({ requestId: id(), session: 'a', visitor: 'a' })).toEqual({ ok: true, searchAllowed: true });
    await spend(22.5);
    expect(await reserve({ requestId: id(), session: 'b', visitor: 'b' })).toEqual({ ok: true, searchAllowed: false });
  });

  it('settles once, keeps an unknown cost at the worst case, and takes feedback only from the same session', async () => {
    const usage = { input: 1000, cached: 0, written: 0, output: 200, searches: 1 };
    const [known, unknown] = [id(), id()];
    await reserve({ requestId: known, session: 's', visitor: 'v' });
    await reserve({ requestId: unknown, session: 's', visitor: 'v' });
    await settle(known, { usage, usd: 0.0102, outcome: 'complete' });
    await settle(known, { usage, usd: 0.05, outcome: 'complete' });
    await settle(unknown, { usage, usd: null, outcome: 'timeout' });
    const { rows } = await db.query(`SELECT request_id, coalesce(actual_usd, reserved_usd)::float AS usd FROM ${table}`);
    expect(rows.find(r => r.request_id === known).usd).toBeCloseTo(0.0102, 5);
    expect(rows.find(r => r.request_id === unknown).usd).toBeCloseTo(worstCaseUsd(true), 5);
    expect(await saveFeedback(known, 'someone else', true)).toBe(false);
    expect(await saveFeedback(known, 's', true)).toBe(true);
  });

  it('blanks the session and visitor codes after two days, and deletes the row after ninety', async () => {
    await spend(0.01, "clock_timestamp() - interval '91 days'", 'gone', 'gone');
    await spend(0.01, "clock_timestamp() - interval '49 hours'", 'old', 'old');
    await spend(0.01, "clock_timestamp() - interval '47 hours'", 'new', 'new');
    await tidyLedger();
    const { rows } = await db.query(`SELECT session_hash, visitor_hash, actual_usd::float AS usd FROM ${table} ORDER BY created_at`);
    expect(rows).toEqual([{ session_hash: null, visitor_hash: null, usd: 0.01 }, { session_hash: 'new', visitor_hash: 'new', usd: 0.01 }]);
  });
});

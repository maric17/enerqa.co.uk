import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ query: vi.fn(), release: vi.fn(), connect: vi.fn(), database: vi.fn() }));
vi.mock('@/lib/api/core/storage', () => ({ providerDatabase: mocks.database }));

import { AI_SEARCH_CONFIG, worstCaseUsd } from './config';
import { reserve, settle } from './ledger';

const now = new Date('2026-12-31T12:00:30Z');
/** What the counting query returns: a quiet month unless a test says otherwise. */
const counts = (over = {}) => ({ now, spent: '0', duplicate: false, session_minute: '0', session_day: '0', visitor_minute: '0', visitor_day: '0',
  session_minute_since: null, session_day_since: null, visitor_minute_since: null, ...over });
const ask = { requestId: '6f9619ff-8b86-4d01-b42d-00cf4fc964ff', session: 's', visitor: 'v' };
let row = counts();
const statements = () => mocks.query.mock.calls.map(([sql]) => String(sql).trim());
const inserted = () => mocks.query.mock.calls.find(([sql]) => String(sql).includes('INSERT'));

beforeEach(() => {
  vi.restoreAllMocks(); row = counts();
  delete (globalThis as { __enerqaAiBudgetWarnings?: unknown }).__enerqaAiBudgetWarnings;
  mocks.query.mockReset().mockImplementation(async (sql: string) => ({ rows: sql.includes('SELECT') && sql.includes('spent') ? [row] : [], rowCount: 1 }));
  mocks.release.mockReset();
  mocks.connect.mockReset().mockResolvedValue({ query: mocks.query, release: mocks.release });
  mocks.database.mockReset().mockReturnValue({ connect: mocks.connect, query: mocks.query });
});

describe('setting money aside before a question', () => {
  it('locks, counts and reserves the worst case in one transaction', async () => {
    expect(await reserve(ask)).toEqual({ ok: true, searchAllowed: true });
    const sql = statements();
    expect(sql[0]).toBe('BEGIN');
    expect(sql.findIndex(s => s.includes('pg_advisory_xact_lock'))).toBeLessThan(sql.findIndex(s => s.includes('spent')));
    expect(inserted()![1]).toEqual([ask.requestId, worstCaseUsd(true), AI_SEARCH_CONFIG.model, 's', 'v']);
    expect(sql.at(-1)).toBe('COMMIT');
    expect(mocks.release).toHaveBeenCalledOnce();
  });

  it('never pays twice for the same question', async () => {
    row = counts({ duplicate: true });
    expect(await reserve(ask)).toEqual({ ok: false, code: 'duplicate', retryAfter: null });
    expect(inserted()).toBeUndefined();
  });

  it('pauses web search at 90% and refuses at 100% of the month', async () => {
    row = counts({ spent: '22.6' });
    expect(await reserve(ask)).toEqual({ ok: true, searchAllowed: false });
    expect(inserted()![1][1]).toBe(worstCaseUsd(false)); // only the cheaper reservation is needed
    mocks.query.mockClear();
    row = counts({ spent: '24.9999' });
    expect(await reserve(ask)).toEqual({ ok: false, code: 'budget', retryAfter: null });
    expect(inserted()).toBeUndefined();
  });

  it.each([
    ['5 a minute per session', { session_minute: '5', session_minute_since: new Date('2026-12-31T11:59:50Z') }, 20],
    ['30 a day per session', { session_day: '30', session_day_since: new Date('2026-12-31T10:00:30Z') }, 22 * 3600],
    ['20 a minute per visitor', { visitor_minute: '20', visitor_minute_since: new Date('2026-12-31T12:00:00Z') }, 30],
    ['100 a day per visitor', { visitor_day: '100' }, 12 * 3600 - 30], // the daily code changes at midnight UTC
  ])('stops at %s and says when to come back', async (_name, over, seconds) => {
    row = counts(over);
    expect(await reserve(ask)).toEqual({ ok: false, code: 'rate_limited', retryAfter: seconds });
    expect(inserted()).toBeUndefined();
  });

  it('warns once when half and four fifths of the month are used', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    row = counts({ spent: '12.6' });
    await reserve(ask); await reserve(ask);
    expect(warn).toHaveBeenCalledTimes(1);
    row = counts({ spent: '20.1' });
    await reserve(ask);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn.mock.calls[1][0]).toContain('80%');
  });

  it('fails when the database or the table is missing, and tells the log nothing secret', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mocks.connect.mockRejectedValueOnce(new Error('password "hunter2" rejected'));
    await expect(reserve(ask)).rejects.toThrow('AI ledger unavailable');
    mocks.query.mockImplementation(async (sql: string) => { if (sql.includes('spent')) throw new Error('relation does not exist'); return { rows: [] }; });
    await expect(reserve(ask)).rejects.toThrow('AI ledger unavailable');
    expect(mocks.query).toHaveBeenCalledWith('ROLLBACK');
    expect(mocks.release).toHaveBeenCalledOnce();
    mocks.database.mockReturnValue(null);
    await expect(reserve(ask)).rejects.toThrow('AI ledger unavailable');
    expect(JSON.stringify(warn.mock.calls)).not.toContain('hunter2');
  });
});

describe('settling a question', () => {
  const usage = { input: 1000, cached: 200, written: 0, output: 300, searches: 1 };
  it('replaces the reservation with the real cost', async () => {
    await settle(ask.requestId, { usage, usd: 0.0102321, outcome: 'complete' });
    const [sql, values] = mocks.query.mock.calls[0];
    expect(sql).toContain('settled_at IS NULL'); // a second settle cannot change the figure
    expect(values).toEqual([ask.requestId, 0.010232, 'complete', 1000, 200, 300, 1]);
  });

  it('keeps the whole reservation when OpenAI never told us the usage', async () => {
    await settle(ask.requestId, { usage, usd: null, outcome: 'timeout' });
    expect(mocks.query.mock.calls[0][1][1]).toBeNull();
  });

  it('never breaks a finished answer when the database is away', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    mocks.query.mockRejectedValue(new Error('down'));
    await expect(settle(ask.requestId, { usage, usd: 0.01, outcome: 'complete' })).resolves.toBeUndefined();
  });
});

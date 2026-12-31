import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSession, findSession, historyFor, keepSession, newSession, rememberTurn, type Session } from './session';

const createSession = () => { const session = newSession(); keepSession(session); return session; };
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const add = (session: Session, n: number, previous: number | null, question = `q${n}`, answer = `a${n}`) =>
  rememberTurn(session, { id: id(n), previous: previous === null ? null : id(previous), question, answer, aboutEnerqa: false, page: null });

beforeEach(() => { vi.useFakeTimers(); delete (globalThis as { __enerqaChatSessions?: unknown }).__enerqaChatSessions; });
afterEach(() => vi.useRealTimers());

describe('conversations kept in memory', () => {
  it('gives every visitor a long random token and finds it again', () => {
    const [a, b] = [createSession(), createSession()];
    expect(a.token).toMatch(/^[\w-]{43}$/); // 256 random bits
    expect(a.token).not.toBe(b.token);
    expect(findSession(a.token)).toBe(a);
    expect(findSession('made-up-by-the-browser')).toBeUndefined();
    expect(findSession(newSession().token)).toBeUndefined(); // not kept until its first question is allowed
    expect(findSession(undefined)).toBeUndefined();
  });

  it('is gone after 24 hours, or at once when cleared', () => {
    const [a, b] = [createSession(), createSession()];
    clearSession(b.token);
    expect(findSession(b.token)).toBeUndefined();
    vi.advanceTimersByTime(24 * 3600 * 1000 - 1);
    expect(findSession(a.token)).toBe(a);
    vi.advanceTimersByTime(1);
    expect(findSession(a.token)).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0); // nothing left behind
  });

  it('keeps a limited number of conversations, dropping the oldest', () => {
    const first = createSession();
    for (let i = 0; i < 300; i++) createSession();
    expect(findSession(first.token)).toBeUndefined();
  });
});

describe('history given to the model', () => {
  it('follows one thread only, oldest first, so two browser tabs do not mix', () => {
    const session = createSession();
    add(session, 1, null); add(session, 2, 1); add(session, 9, null, 'other tab'); add(session, 3, 2);
    expect(historyFor(session, id(3)).turns.map(t => t.question)).toEqual(['q1', 'q2', 'q3']);
    expect(historyFor(session, null)).toEqual({ turns: [], lost: false });
  });

  it('uses at most six turns and about 4,000 tokens, newest first when it must choose', () => {
    const session = createSession();
    for (let n = 1; n <= 8; n++) add(session, n, n === 1 ? null : n - 1);
    expect(historyFor(session, id(8)).turns.map(t => t.question)).toEqual(['q3', 'q4', 'q5', 'q6', 'q7', 'q8']);
    const long = createSession();
    add(long, 1, null, 'old', 'x'.repeat(9000)); add(long, 2, 1, 'middle', 'y'.repeat(9000)); add(long, 3, 2, 'new', 'z'.repeat(6000));
    const { turns } = historyFor(long, id(3));
    expect(turns.map(t => t.question)).toEqual(['middle', 'new']);
    expect(turns.reduce((n, t) => n + t.question.length + t.answer.length, 0) / 4).toBeLessThanOrEqual(4000);
  });

  it('shortens one very long answer instead of losing the whole context, Arabic included', () => {
    const session = createSession();
    add(session, 1, null, 'سؤال', 'ع'.repeat(20_000));
    const { turns } = historyFor(session, id(1));
    expect(turns).toHaveLength(1);
    expect(Buffer.byteLength(turns[0].answer) / 4).toBeLessThanOrEqual(4000);
    expect(turns[0].answer.length).toBeGreaterThan(1000);
  });

  it('says when the earlier question is no longer known', () => {
    expect(historyFor(createSession(), id(1))).toEqual({ turns: [], lost: true });
  });
});

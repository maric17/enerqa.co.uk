import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { ChatErrorCode, ChatReply } from '@/lib/api/ai-search/contract';
import type { SiteLanguage } from '@/lib/i18n/site';

/** One question and what became of it. */
export type Turn = {
  id: string;
  question: string;
  state: 'asking' | 'done' | 'failed' | 'stopped';
  reply?: ChatReply;
  /** "undelivered": no usable reply came back, so the server may still have the answer. */
  error?: ChatErrorCode | 'undelivered';
  retryAt?: number;
  helpful?: boolean;
};

/**
 * The conversation is kept in this browser tab, so a reload or the Back button shows it again instead of paying
 * for it again. The browser deletes it with the tab. Raise the number when Turn or ChatReply changes shape.
 */
const KEY = 'enerqa-chat-1';
const DAY = 86_400_000;
type Thread = { q: string; at: number; turns: Turn[] };

function threads(): Thread[] {
  try {
    return (JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as Thread[]).filter(thread => Date.now() - thread.at < DAY);
  } catch {
    return [];
  }
}
function keep(q: string, turns: Turn[]) {
  const others = threads().filter(thread => thread.q !== q).slice(-4);
  try {
    sessionStorage.setItem(KEY, JSON.stringify([...others, { q, at: Date.now(), turns }]));
  } catch { /* Storage is blocked or full. The chat still works; a reload just starts again. */ }
}

/** The conversation that was used last in this browser tab, wherever it began. */
export function latestThread(): Pick<Thread, 'q' | 'turns'> {
  return threads().at(-1) ?? { q: '', turns: [] };
}

const call = (method: 'POST' | 'PATCH' | 'DELETE', body: object, signal?: AbortSignal) =>
  fetch('/api/ai-search', { method, signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const newTurn = (question: string): Turn => ({ id: crypto.randomUUID(), question, state: 'asking' });

export type Chat = ReturnType<typeof useChat>;

/**
 * One conversation. `q` is the question in the address of the search page, if there is one; it names the conversation.
 * `saved` shows a stored conversation at once. Only for something that the server never draws, such as the bubble.
 */
export function useChat(q: string, language: SiteLanguage, saved?: Turn[]) {
  // The server draws the question from the address straight away, so the page never flashes its empty state first.
  const [turns, setTurns] = useState<Turn[]>(() => saved ?? (q ? [{ id: 'first', question: q, state: 'asking' }] : []));
  /** True once something was asked or cleared here. A restored conversation is not read out by a screen reader. */
  const [live, setLive] = useState(false);
  const latest = useRef(turns);
  const running = useRef<AbortController>(null);
  const stopping = useRef<Promise<unknown>>(null);

  function show(next: Turn[]) {
    latest.current = next;
    setTurns(next);
    keep(q, next);
  }
  const change = (id: string, changes: Partial<Turn>) => show(latest.current.map(turn => (turn.id === id ? { ...turn, ...changes } : turn)));
  function endWait() {
    running.current?.abort();
    running.current = null;
  }

  async function run(turn: Turn, before: Turn[]) {
    const wait = running.current = new AbortController();
    setLive(true);
    show([...before, turn]);
    await stopping.current; // the server answers one question at a time, so a stopped one must be let go first
    const timer = setTimeout(() => wait.abort(), 30_000); // the server gives up after 25 seconds; longer means the line is dead
    let result: Partial<Turn> = { state: 'failed', error: 'undelivered' };
    try {
      const response = await call('POST', { request_id: turn.id, query: turn.question, locale: language, previous_request_id: before.findLast(({ state }) => state === 'done')?.id ?? null }, wait.signal);
      const body = await response.json();
      if (response.ok) result = { state: 'done', reply: body };
      else result = { state: 'failed', error: body.error.code, retryAt: Date.now() + (body.error.retry_after_seconds ?? 0) * 1000 };
    } catch { /* no reply, or not one of ours: "undelivered" */ }
    clearTimeout(timer);
    if (running.current !== wait) return; // stopped, cleared or left in the meantime
    running.current = null;
    change(turn.id, result);
  }

  const open = useEffectEvent(() => {
    const saved = threads().find(thread => thread.q === q)?.turns ?? [];
    const last = saved.at(-1);
    // Left before the answer came (a browser cuts the request when a page is left or reloaded): the same id fetches
    // the finished answer, and the server never bills one id twice.
    if (last && (last.state === 'asking' || last.error === 'undelivered')) void run({ id: last.id, question: last.question, state: 'asking' }, saved.slice(0, -1));
    else if (q && !saved.length) void run(newTurn(q), []);
    else setTurns(latest.current = saved);
  });
  useEffect(() => {
    // In development React runs every effect twice. Waiting one tick means the first run never sends anything.
    const timer = setTimeout(() => open(), 0);
    // The Back button can bring back the frozen page as it was, without running this effect again.
    const thaw = (event: PageTransitionEvent) => { if (event.persisted) open(); };
    window.addEventListener('pageshow', thaw);
    return () => { clearTimeout(timer); window.removeEventListener('pageshow', thaw); endWait(); };
  }, [q]);

  return {
    turns,
    live,
    busy: turns.at(-1)?.state === 'asking',
    ask: (question: string) => { if (!running.current) void run(newTurn(question), latest.current); },
    /** Undelivered: ask for the same answer again. Anything else is a new question, placed last. */
    retry(turn: Turn) {
      if (running.current) return;
      const again: Turn = { ...newTurn(turn.question), ...(turn.error === 'undelivered' ? { id: turn.id } : {}) };
      void run(again, latest.current.filter(({ id }) => id !== turn.id));
    },
    stop() {
      const turn = latest.current.at(-1);
      if (!running.current || !turn) return;
      endWait();
      stopping.current = call('DELETE', { request_id: turn.id }).catch(() => {});
      change(turn.id, { state: 'stopped' });
    },
    clear() {
      endWait();
      stopping.current = call('DELETE', { request_id: null }).catch(() => {});
      try { sessionStorage.removeItem(KEY); } catch { /* nothing was stored */ }
      setTurns(latest.current = []);
      setLive(true);
    },
    async rate(turn: Turn, helpful: boolean): Promise<boolean> {
      const saved = await call('PATCH', { request_id: turn.id, helpful }).then(({ ok }) => ok, () => false);
      if (saved) change(turn.id, { helpful });
      return saved;
    },
  };
}

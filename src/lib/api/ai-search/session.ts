import { randomBytes } from 'node:crypto';
import { AI_SEARCH_CONFIG } from './config';
import type { ChatReply } from './contract';

/**
 * Conversations live in this process's memory and nowhere else, so visitors' questions never reach the database.
 * This works because the site is one Node process; a restart or deploy simply starts everyone afresh.
 */
const HOURS_24 = 24 * 60 * 60 * 1000;
// The server has 512 MB for everything, so both numbers are kept small. Six turns are used, a few more are kept.
const MAX_SESSIONS = 300;
const MAX_TURNS = 10;

/** `page` is the Enerqa page shown with the answer, so "tell me more about that service" makes sense later. */
export type Turn = { id: string; previous: string | null; question: string; answer: string; aboutEnerqa: boolean; page: string | null };
export type Session = {
  token: string;
  /** The visitor asked for no Enerqa promotions. Lasts until they say otherwise. */
  promotionsOff: boolean;
  /** The question being answered now, if any: one at a time per visitor. */
  active: string | null;
  /** Questions the visitor stopped. They finish quietly but buy nothing more. */
  stopped: Set<string>;
  turns: Map<string, Turn>;
  /** Replies by question id, finished or on the way. The same id gets the same reply, not a second bill. */
  replies: Map<string, Promise<ChatReply>>;
  timer?: ReturnType<typeof setTimeout>;
};

// On globalThis because Next.js reloads modules while developing (same pattern as core/storage.ts).
const memory = globalThis as unknown as { __enerqaChatSessions?: Map<string, Session> };
const sessions = () => memory.__enerqaChatSessions ??= new Map();

/** Only the server makes tokens. A cookie we did not issue never becomes a conversation. */
export const newSession = (): Session => ({
  token: randomBytes(32).toString('base64url'), promotionsOff: false, active: null, stopped: new Set(), turns: new Map(), replies: new Map(),
});

/** Keep a session once its first question is allowed in, so refused visitors cannot fill the memory. */
export function keepSession(session: Session): void {
  if (sessions().has(session.token)) return;
  const oldest = sessions().keys().next().value;
  if (sessions().size >= MAX_SESSIONS && oldest) clearSession(oldest);
  session.timer = setTimeout(() => clearSession(session.token), HOURS_24);
  session.timer.unref?.(); // a waiting timer must not keep the server from shutting down
  sessions().set(session.token, session);
}

export const findSession = (token: string | undefined): Session | undefined => (token ? sessions().get(token) : undefined);

export function clearSession(token: string): void {
  clearTimeout(sessions().get(token)?.timer);
  sessions().delete(token);
}

/** Keep the newest entries of a map. Maps remember the order in which things were added. */
function trim(map: Map<string, unknown>) {
  while (map.size > MAX_TURNS) map.delete(map.keys().next().value!);
}

export function rememberTurn(session: Session, turn: Turn): void {
  session.turns.set(turn.id, turn);
  trim(session.turns);
}

export function rememberReply(session: Session, id: string, reply: Promise<ChatReply>): void {
  session.replies.set(id, reply);
  trim(session.replies);
}

/** Close enough for a limit: four bytes to a token, for English and Arabic alike. */
const tokens = (text: string) => Math.ceil(Buffer.byteLength(text) / 4);

/**
 * The earlier turns of this thread, oldest first. Each turn points at the one before it, so two tabs
 * sharing the cookie do not mix. "lost" means the page remembers a conversation the server no longer has.
 */
export function historyFor(session: Session, previous: string | null): { turns: Turn[]; lost: boolean } {
  const { historyTurns, historyTokens } = AI_SEARCH_CONFIG.limits;
  const turns: Turn[] = [];
  let left: number = historyTokens;
  let next = previous;
  while (next && turns.length < historyTurns) {
    const turn = session.turns.get(next);
    if (!turn) break;
    const size = tokens(turn.question) + tokens(turn.answer);
    if (size > left && turns.length) break;
    // The latest turn is always worth having: shorten its answer rather than lose what "it" refers to.
    const answer = size > left ? Buffer.from(turn.answer).subarray(0, Math.max(0, left - tokens(turn.question)) * 4).toString().replace(/\uFFFD+$/, '') : turn.answer;
    turns.unshift({ ...turn, answer });
    left -= size;
    next = turn.previous;
  }
  return { turns, lost: previous !== null && !turns.length };
}

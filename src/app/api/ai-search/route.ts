import { createHmac } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getSearchIndex } from '@/app/(frontend)/search/loadIndex';
import { answerQuestion } from '@/lib/api/ai-search/chat';
import { AI_SEARCH_CONFIG, aiSearchEnabled } from '@/lib/api/ai-search/config';
import { askSchema, feedbackSchema, stopSchema, type ChatError, type ChatErrorCode, type ChatReply } from '@/lib/api/ai-search/contract';
import { reserve, saveFeedback, settle } from '@/lib/api/ai-search/ledger';
import { ChatFailure, Meter } from '@/lib/api/ai-search/provider';
import { clearSession, findSession, historyFor, keepSession, newSession, rememberReply, rememberTurn, type Session } from '@/lib/api/ai-search/session';

/**
 * The AI chat. GET says whether it is on, POST asks a question, PATCH rates an answer, DELETE stops a question or
 * clears the conversation.
 * Order matters in POST: switched on? same site? valid? free place? money set aside? Only then is OpenAI called.
 */
const COOKIE = 'enerqa_chat';
const { concurrent, deadlineMs } = AI_SEARCH_CONFIG.limits;

const STATUS: Record<ChatErrorCode, number> = { invalid_request: 400, busy: 429, rate_limited: 429, duplicate: 409, stopped: 409, budget: 503, timeout: 503, unavailable: 503 };
// The page shows its own translated sentence for each code; these are for anyone reading the raw reply.
const MESSAGE: Record<ChatErrorCode, string> = {
  invalid_request: 'The request is not valid.', busy: 'Another question is still being answered.', rate_limited: 'The question limit has been reached.',
  duplicate: 'This question was already sent.', stopped: 'This question was stopped.', budget: 'AI answers are paused.', timeout: 'The answer took too long.', unavailable: 'AI answers are temporarily unavailable.',
};

function send(body: ChatReply | ChatError | null, status: number, headers: Record<string, string> = {}) {
  const init = { status, headers: { 'Cache-Control': 'no-store', ...headers } };
  return body ? NextResponse.json(body, init) : new NextResponse(null, init);
}
const fail = (id: string | null, code: ChatErrorCode, { retryAfter = null, status = STATUS[code], headers = {} }: { retryAfter?: number | null; status?: number; headers?: Record<string, string> } = {}) =>
  send({ request_id: id, error: { code, message: MESSAGE[code], retry_after_seconds: retryAfter } }, status, { ...(retryAfter ? { 'Retry-After': String(retryAfter) } : {}), ...headers });

/** Off, or called from somewhere other than our own pages. Browsers always send Origin with these methods. */
function turnedAway(request: Request): Response | null {
  if (!aiSearchEnabled()) return fail(null, 'unavailable');
  let host: string | null = null;
  try { host = new URL(request.headers.get('origin') ?? '').host; } catch { /* missing or broken: refused below */ }
  const fetchedFrom = request.headers.get('sec-fetch-site');
  return host && host === request.headers.get('host') && (!fetchedFrom || fetchedFrom === 'same-origin') ? null : fail(null, 'invalid_request', { status: 403 });
}

async function readBody<T>(request: Request, schema: z.ZodType<T>): Promise<T | null> {
  // 2,000 characters fit in 20 KB however they are written. Nginx allows far more, which would fill our memory.
  if (Number(request.headers.get('content-length') ?? Infinity) > 20_000) return null;
  return schema.safeParse(await request.json().catch(() => null)).data ?? null;
}

const tokenOf = (request: Request) => request.headers.get('cookie')?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`))?.[1];

function cookie(request: Request, value: string, seconds: number) {
  const secure = request.headers.get('x-forwarded-proto') === 'https' ? '; Secure' : ''; // plain http only happens on a developer's computer
  return { 'Set-Cookie': `${COOKIE}=${value}; Path=/api/ai-search; Max-Age=${seconds}; HttpOnly; SameSite=Strict${secure}` };
}

/** A one-way code that lets us count without storing who it was. */
function codeFor(kind: 'session' | 'visitor', value: string) {
  const secret = process.env.PAYLOAD_SECRET;
  if (!secret) throw new ChatFailure('unavailable'); // without a secret the code could be turned back into an address
  return createHmac('sha256', secret).update(`ai-search:${kind}:${value}`).digest('hex').slice(0, 32);
}
/** Nginx sets X-Real-IP itself. X-Forwarded-For can start with anything the browser claims, so it is not used. The date makes the code useless tomorrow. */
const visitorCode = (request: Request) => codeFor('visitor', `${new Date().toISOString().slice(0, 10)}:${request.headers.get('x-real-ip') ?? 'unknown'}`);

/** Questions being answered now, over the whole site. In memory, like the conversations: the site is one process. */
const memory = globalThis as unknown as { __enerqaChatRunning?: { count: number } };
const running = () => memory.__enerqaChatRunning ??= { count: 0 };
const freePlace = (session: Session, id: string) => { if (session.active === id) session.active = null; };

type Question = z.infer<typeof askSchema>;

async function run(request: Request, { request_id: id, query, locale, previous_request_id: previous }: Question, session: Session, deadline: AbortSignal): Promise<ChatReply> {
  const meter = new Meter();
  let outcome: string | null = null; // stays null until money has been set aside
  try {
    const sessionCode = codeFor('session', session.token);
    const place = await reserve({ requestId: id, session: sessionCode, visitor: visitorCode(request) });
    if (!place.ok) throw new ChatFailure(place.code, place.retryAfter);
    outcome = 'unavailable';
    keepSession(session);
    const { turns, lost } = historyFor(session, previous);
    const { reply, turn, promotionsOff } = await answerQuestion({
      question: query, language: locale, history: turns, promotionsOff: session.promotionsOff, searchAllowed: place.searchAllowed,
      safetyId: sessionCode, loadIndex: getSearchIndex, meter, deadline, isStopped: () => session.stopped.has(id),
    });
    session.promotionsOff = promotionsOff;
    rememberTurn(session, { id, previous: lost ? null : previous, question: query, ...turn });
    outcome = reply.status;
    return { schema_version: '1.0', request_id: id, ...reply, context: lost ? 'lost' : turns.length ? 'used' : 'none' };
  } catch (error) {
    session.replies.delete(id);
    const failure = error instanceof ChatFailure ? error : new ChatFailure('unavailable');
    if (outcome) outcome = failure.code;
    throw failure;
  } finally {
    freePlace(session, id);
    // The visitor does not wait for this: a call whose answer was not needed may still be running, and it costs money too.
    void meter.finished().then(async () => {
      running().count--;
      if (outcome) await settle(id, { usage: meter.usage, usd: meter.usd, outcome });
    });
  }
}

/** For the chat bubble: pages are built in advance, so they cannot know this. A visitor's browser asks once in five minutes. */
export function GET() {
  return NextResponse.json({ enabled: aiSearchEnabled() }, { headers: { 'Cache-Control': 'private, max-age=300' } });
}

export async function POST(request: Request) {
  const deadline = AbortSignal.timeout(deadlineMs);
  const refused = turnedAway(request);
  if (refused) return refused;
  const question = await readBody(request, askSchema);
  if (!question) return fail(null, 'invalid_request');
  const id = question.request_id;
  const session = findSession(tokenOf(request)) ?? newSession();
  let reply = session.replies.get(id);
  if (!reply) {
    // Nothing in this block waits, so two questions at the same moment cannot both take the last place.
    if (session.active) return fail(id, 'busy', { retryAfter: 5 });
    if (running().count >= concurrent) return fail(id, 'busy', { retryAfter: 10 });
    session.active = id;
    running().count++;
    reply = run(request, question, session, deadline);
    rememberReply(session, id, reply);
  }
  // A closed page frees the visitor's place. The answer is already being paid for, so it is finished and kept for a reload.
  request.signal.addEventListener('abort', () => freePlace(session, id), { once: true });
  const headers = () => (findSession(session.token) && tokenOf(request) !== session.token ? cookie(request, session.token, 86_400) : {});
  try {
    return send(await reply, 200, headers());
  } catch (error) {
    const { code, retryAfter } = error as ChatFailure;
    return fail(id, code, { retryAfter, headers: headers() });
  }
}

export async function PATCH(request: Request) {
  const refused = turnedAway(request);
  if (refused) return refused;
  const feedback = await readBody(request, feedbackSchema);
  if (!feedback) return fail(null, 'invalid_request');
  const token = tokenOf(request);
  try {
    // The ledger row holds the code of the session that asked, so nobody can rate somebody else's answer.
    const saved = token ? await saveFeedback(feedback.request_id, codeFor('session', token), feedback.helpful) : false;
    return saved ? send(null, 204) : fail(feedback.request_id, 'invalid_request', { status: 404 });
  } catch {
    return fail(feedback.request_id, 'unavailable');
  }
}

export async function DELETE(request: Request) {
  const refused = turnedAway(request);
  if (refused) return refused;
  const stop = await readBody(request, stopSchema);
  if (!stop) return fail(null, 'invalid_request');
  const session = findSession(tokenOf(request));
  if (stop.request_id) {
    // Only a question this visitor really asked: remembering any id sent here could fill the memory.
    if (session?.replies.has(stop.request_id)) {
      session.stopped.add(stop.request_id);
      freePlace(session, stop.request_id);
    }
    return send(null, 204);
  }
  if (session) {
    if (session.active) session.stopped.add(session.active); // nobody will read that answer, so it buys nothing more
    clearSession(session.token);
  }
  return send(null, 204, cookie(request, '', 0));
}

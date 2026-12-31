'use client';

/** The parts that the search page and the chat bubble share: one answer, the wait for it, and the question box. */
import { useEffect, useId, useState, type FormEvent, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import { ArrowUp, LoaderCircle } from 'lucide-react';
import { useSiteLanguage } from '@/components/LanguageProvider';
import Link, { SiteGetForm } from '@/components/ui/SiteLink';
import { MAX_QUESTION, type Basis, type ChatReply, type PageLink } from '@/lib/api/ai-search/contract';
import { siteText, type SiteLanguage } from '@/lib/i18n/site';
import { Answer } from './Answer';
import type { Chat, Turn } from './useChat';

export function useText() {
  const language = useSiteLanguage();
  return { language, t: (english: string) => siteText(language, english) };
}
const locale = (language: SiteLanguage) => (language === 'ar' ? 'ar-QA' : 'en-GB'); // as on the other pages

const BASIS: Record<Basis, string> = {
  web: 'Based on web sources found on {date}.',
  knowledge: 'Written from general knowledge, not checked against live sources.',
  unverified: 'The web was searched, but no source could be linked. Treat this answer as unconfirmed.',
  search_failed: 'The web search did not work, so this answer could not be checked against live sources.',
  search_paused: 'Web search is paused at the moment, so this answer could not be checked against live sources.',
  enerqa_pages: 'Written only from pages on this website.',
  none: '',
};
const PROBLEM: Record<NonNullable<Turn['error']>, string> = {
  invalid_request: 'This question could not be sent. Please change it and try again.',
  busy: 'The assistant is busy with another question. Please try again in a moment.',
  rate_limited: 'You have reached the question limit for now. You can ask again after {time}.',
  duplicate: 'This question was interrupted before its answer arrived. You can ask it again.',
  budget: 'AI answers are paused at the moment.',
  timeout: 'The answer took too long. Please try again.',
  stopped: 'Stopped before the answer arrived.',
  unavailable: 'AI answers are temporarily unavailable. Please try again in a few minutes.',
  undelivered: 'The answer could not be delivered. Check your internet connection and try again.',
};

/** The sentence shown, and read out, when a question ended without an answer. */
function problemText({ state, error = 'stopped', retryAt = 0 }: Turn, language: SiteLanguage): string {
  const sentence = siteText(language, PROBLEM[state === 'stopped' ? 'stopped' : error]);
  const waitsUntilTomorrow = retryAt - Date.now() > 12 * 3_600_000;
  return sentence.replace('{time}', new Date(retryAt).toLocaleString(locale(language), { hour: '2-digit', minute: '2-digit', ...(waitsUntilTomorrow ? { day: 'numeric', month: 'long' } : {}) }));
}

const smallHeading = 'text-sm font-bold tracking-normal';
const pageLink = 'text-ink underline decoration-ink/30 underline-offset-4 transition-colors hover:text-primary-deep hover:decoration-current';
const quietButton = 'inline-flex min-h-9 items-center rounded-full border border-ink/25 px-4 text-sm font-semibold text-ink transition-colors hover:bg-paper-alt aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-white';

/** The Enerqa part. Its titles, text and links come from the published pages. */
function FromEnerqa({ children, pages, pagesLabel, contact }: { children: ReactNode; pages: PageLink[]; pagesLabel: string; contact: string | null }) {
  const { t } = useText();
  const id = useId();
  const links = pages.filter(({ url }) => !(contact && url === '/contact')); // the button below already leads there
  return (
    // @2xl looks at the width of the chat, not of the screen: the bubble's window is narrow on a wide screen too.
    <section aria-labelledby={id} className="rounded-[14px] bg-paper-alt p-5 @2xl:p-7">
      <h3 id={id} className={`${smallHeading} mb-3 text-primary-deep`}>{t('From Enerqa')}</h3>
      {children}
      {links.length > 0 && (
        <p className="mt-4 text-sm text-ink-soft">
          {t(pagesLabel)}:{' '}
          {links.map((page, index) => (
            <span key={page.url}>{index > 0 && ' · '}<Link href={page.url} dir="auto" className={`font-semibold ${pageLink}`}>{page.title}</Link></span>
          ))}
        </p>
      )}
      {contact && <Link href={contact} className="mt-5 inline-flex min-h-11 items-center rounded-full bg-ink px-6 text-sm font-semibold text-white transition-colors hover:bg-ink-soft">{t('Contact Enerqa')}</Link>}
    </section>
  );
}

function Refusal({ reason }: { reason: ChatReply['refusal'] }) {
  const { t } = useText();
  if (reason !== 'self_harm') return <p>{t('This request cannot be answered. Try a different question.')}</p>;
  return (
    <div className="flex max-w-[72ch] flex-col gap-3">
      <p>{t('If you are thinking about harming yourself, please talk to someone now. If you are in danger, call your local emergency number (999 in the UK and in Qatar).')}</p>
      <p>{t('Call Samaritans, free at any hour in the UK and Ireland:')} <a href="tel:116123" dir="ltr" className="font-semibold underline underline-offset-4">116 123</a></p>
      <p>{t('Find a helpline in another country:')} <a href="https://findahelpline.com" target="_blank" rel="noopener noreferrer" dir="ltr" className="font-semibold underline underline-offset-4">findahelpline.com<span className="sr-only"> {t('(opens in a new tab)')}</span></a></p>
    </div>
  );
}

function Feedback({ turn, onRate }: { turn: Turn; onRate: (helpful: boolean) => Promise<boolean> }) {
  const { t } = useText();
  const [saved, setSaved] = useState<boolean>();
  const note = saved === undefined ? '' : t(saved ? 'Thank you for your feedback.' : 'Your feedback could not be saved.');
  return (
    <div className="flex flex-wrap items-center gap-2">
      {[true, false].map(helpful => (
        <button key={String(helpful)} type="button" aria-pressed={turn.helpful === helpful} className={quietButton} onClick={async () => setSaved(await onRate(helpful))}>
          {t(helpful ? 'Helpful' : 'Not helpful')}
        </button>
      ))}
      <span aria-live="polite" className="text-sm text-ink-muted">{note}</span>
    </div>
  );
}

function Reply({ turn, reply, onRate }: { turn: Turn; reply: ChatReply; onRate: (helpful: boolean) => Promise<boolean> }) {
  const { language, t } = useText();
  const sourcesId = useId();
  if (reply.status === 'refused') return <Refusal reason={reply.refusal} />;

  const date = new Date(reply.answered_at).toLocaleDateString(locale(language), { day: 'numeric', month: 'long', year: 'numeric' });
  const basis = <p className="text-sm text-ink-muted">{t(BASIS[reply.basis]).replace('{date}', date)}</p>;
  const aboutEnerqa = reply.basis === 'enerqa_pages';
  const { enerqa } = reply;

  return (
    <div className="flex flex-col gap-8">
      {reply.context === 'lost' && <p className="text-sm text-ink-muted">{t('Your earlier questions were no longer available, so this answer does not use them.')}</p>}

      {enerqa && (
        <FromEnerqa pages={enerqa.more} pagesLabel="Related pages" contact={enerqa.contact ? '/contact?intent=project' : null}>
          <Link href={enerqa.page.url} dir="auto" className={`inline-block text-lg font-bold leading-snug ${pageLink}`}>{enerqa.page.title}</Link>
          <p dir="auto" className="mt-2 max-w-[72ch] text-ink-soft">{enerqa.page.text}</p>
        </FromEnerqa>
      )}

      {aboutEnerqa ? (
        <FromEnerqa pages={reply.pages} pagesLabel="From these pages" contact={reply.contact ? '/contact' : null}>
          <Answer text={reply.answer} sources={[]} />
          <div className="mt-4">{basis}</div>
        </FromEnerqa>
      ) : (
        <div>
          <h3 className={`${smallHeading} mb-1 text-ink`}>{t(enerqa ? 'General answer' : 'Answer')}</h3>
          {basis}
          <div className="mt-4"><Answer text={reply.answer} sources={reply.sources} /></div>
          {reply.cut_short && <p className="mt-4 text-sm text-ink-muted">{t('This answer reached its length limit. You can ask for the rest.')}</p>}
        </div>
      )}

      {reply.sources.length > 0 && (
        <div>
          <h3 id={sourcesId} className={`${smallHeading} mb-2 text-ink`}>{t('Sources')}</h3>
          {/* role="list": Safari stops announcing a list once its bullets are styled away. */}
          <ol role="list" aria-labelledby={sourcesId} className="flex flex-col">
            {reply.sources.map((source, index) => (
              <li key={source.id} className="flex gap-3 border-t border-[var(--line)] py-2.5 text-sm">
                <span className="w-5 shrink-0 text-ink-muted">{index + 1}</span>
                <span className="min-w-0 break-words">
                  <a href={source.url} target="_blank" rel="noopener noreferrer" dir="auto" className={`font-semibold ${pageLink}`}>{source.title}<span className="sr-only"> {t('(opens in a new tab)')}</span></a>
                  {source.site !== source.title && <> <span dir="ltr" className="inline-block text-ink-muted">{source.site}</span></>}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      <Feedback turn={turn} onRate={onRate} />
    </div>
  );
}

/** Says only what is certain: the page is not told whether the model is searching. */
function Progress({ onStop }: { onStop: () => void }) {
  const { t } = useText();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 text-ink-soft">
      <LoaderCircle className="h-5 w-5 shrink-0 text-primary-deep motion-safe:animate-spin" aria-hidden="true" />
      <span className="min-w-0">{t(slow ? 'Still working. Answers that need a web search take longer.' : 'Preparing your answer…')}</span>
      <button type="button" onClick={onStop} className={quietButton}>{t('Stop')}</button>
    </div>
  );
}

/** What became of one question: still waiting, answered, or failed with a way forward. */
export function Outcome({ turn, chat, searchLink = true }: { turn: Turn; chat: Chat; searchLink?: boolean }) {
  const { language, t } = useText();
  if (turn.state === 'asking') return <Progress onStop={chat.stop} />;
  if (turn.reply) return <Reply turn={turn} reply={turn.reply} onRate={helpful => chat.rate(turn, helpful)} />;
  return (
    <div className="flex flex-col items-start gap-4">
      <p className="text-ink-soft">{problemText(turn, language)}</p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <button type="button" onClick={() => chat.retry(turn)} className={quietButton}>{t('Try again')}</button>
        {turn.state === 'failed' && searchLink && <Link href={`/search?q=${encodeURIComponent(turn.question)}`} className="text-sm font-semibold underline underline-offset-4">{t('Search this website for this question')}</Link>}
      </div>
    </div>
  );
}

/** One sentence for screen readers about the newest question. Empty for a conversation that was only restored. */
export function useAnnouncement({ turns, live }: Chat): string {
  const { language, t } = useText();
  const last = turns.at(-1);
  if (!live) return '';
  if (!last) return t('Conversation cleared.');
  if (last.state === 'asking') return t('Preparing your answer…');
  return last.state === 'done' ? t('The answer is ready.') : problemText(last, language);
}

/** Where to type. `className` styles the box around it; the text takes its size from there. */
export function QuestionForm({ ref, chat, placeholder, noteId, className, alertClassName }: {
  ref?: Ref<HTMLTextAreaElement>; chat: Chat; placeholder: string; noteId: string; className: string; alertClassName: string;
}) {
  const { t } = useText();
  const id = useId();
  const [draft, setDraft] = useState('');
  const tooLong = draft.trim().length > MAX_QUESTION;
  const canSend = Boolean(draft.trim()) && !tooLong && !chat.busy;

  function send(event: FormEvent<HTMLFormElement> | KeyboardEvent<HTMLTextAreaElement>) {
    event.preventDefault();
    if (!canSend) return;
    chat.ask(draft.trim());
    setDraft('');
    // On a phone, close the keyboard: it would cover the answer.
    if (window.matchMedia?.('(pointer: coarse)').matches) document.getElementById(id)?.blur();
  }

  return (
    <>
      {/* A plain GET form underneath: on the search page it still works before the page's script has loaded. The button
          stands beside the text, not over it: English typed on the Arabic page starts on the button's side. */}
      <SiteGetForm action="/search" role="search" onSubmit={send} className={`flex items-end gap-2 bg-white text-ink has-[textarea:focus-visible]:ring-2 ${className}`}>
        <label htmlFor={id} className="sr-only">{t('Your question')}</label>
        <textarea
          ref={ref} id={id} name="q" rows={1} value={draft} enterKeyHint="send"
          // "auto" follows the typed language. While empty it would fall back to left-to-right, also on an Arabic page.
          dir={draft ? 'auto' : undefined}
          placeholder={placeholder} aria-invalid={tooLong} aria-describedby={noteId}
          onChange={event => setDraft(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) send(event); }}
          className="field-sizing-content max-h-60 min-h-11 min-w-0 flex-1 resize-none bg-transparent py-2 leading-7 outline-none! placeholder:text-ink-muted"
        />
        {/* aria-disabled, not disabled: a disabled button would drop the keyboard focus after sending. */}
        <button type="submit" aria-label={t('Ask')} aria-disabled={!canSend} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-ink transition-colors hover:bg-primary-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink aria-disabled:cursor-default aria-disabled:bg-paper-alt aria-disabled:text-ink-muted">
          <ArrowUp className="h-5 w-5" aria-hidden="true" />
        </button>
      </SiteGetForm>
      {tooLong && <p role="alert" className={`mt-3 text-sm font-semibold ${alertClassName}`}>{t('Your question is too long. Please shorten it to 2,000 characters.')}</p>}
    </>
  );
}

/** The handoff's warning, always next to the question box. */
export function SafetyNote({ id, privacyHref, className }: { id: string; privacyHref?: string; className?: string }) {
  const { t } = useText();
  return (
    <p id={id} className={className}>
      {t('AI answers can make mistakes. Check the linked sources. Please do not share confidential information.')}
      {privacyHref && <> <Link href={privacyHref} className="underline underline-offset-4">{t('Read our Privacy Notice')}</Link></>}
    </p>
  );
}

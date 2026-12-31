'use client';

import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Outcome, QuestionForm, SafetyNote, useAnnouncement, useText } from '@/components/chat/Conversation';
import { useChat } from '@/components/chat/useChat';
import { Container } from '@/components/ui/Container';
import { Typography } from '@/components/ui/Typography';
import { pilotHref } from '@/lib/i18n/pilot';

const Unanswered = createContext(false);
/**
 * The keyword results. Closed at first, because matches on everyday words would look like a promotion under a
 * general question. They open by themselves when the AI has no answer.
 */
export function SiteResultsPanel({ children }: { children: ReactNode }) {
  const { t } = useText();
  return (
    <details open={useContext(Unanswered)} className="mt-14 border-t border-[var(--line)] pt-5">
      <summary className="w-fit cursor-pointer py-1 text-sm font-semibold text-ink-soft hover:text-ink">{t('Search results from this website')}</summary>
      <div className="mt-6 flex flex-col gap-10">{children}</div>
    </details>
  );
}

/** The chat on /search. `children` are the keyword results for `q`, drawn by the server. */
export function AIChat({ q, heading, privacyHref, suggestions, children }: { q: string; heading: string; privacyHref?: string; suggestions: ReactNode; children?: ReactNode }) {
  const { language, t } = useText();
  const router = useRouter();
  const chat = useChat(q, language);
  const { turns, live, busy } = chat;
  const input = useRef<HTMLTextAreaElement>(null);
  const newest = useRef<HTMLElement>(null);

  const started = turns.length > 0;
  const last = turns.at(-1);
  const announcement = useAnnouncement(chat);

  // Bring a follow-up question to the top of the screen, so its answer grows below it.
  const asked = live && turns.length > 1 && busy ? last?.id : undefined;
  useEffect(() => { if (asked) newest.current?.scrollIntoView({ block: 'start' }); }, [asked]);

  function clearAll() {
    chat.clear();
    if (q) router.replace(pilotHref(language, '/search'), { scroll: false }); // or a reload would ask it again
    input.current?.focus();
  }

  return (
    <>
      <section className={`bg-dark text-white ${started ? 'pb-8 pt-14' : 'pb-8 pt-20'}`}>
        <Container>
          <div className="mx-auto max-w-4xl">
            {/* text-start: the shared heading is always left-aligned, which is the wrong side in Arabic. */}
            <Typography variant="h1" className={`!text-start ${started ? '!text-[clamp(26px,3vw,34px)]' : ''}`}>{heading}</Typography>
            {!started && <p className="mt-4 max-w-2xl text-white/80">{t('Ask anything. When your question relates to Enerqa’s work, that part comes first, followed by a general answer.')}</p>}
          </div>
        </Container>
      </section>

      {/* The question box stays the same element in both layouts, so typing focus survives the first question. */}
      <div className={started ? 'bg-paper pb-24 pt-12' : 'bg-dark pb-20 text-white'}>
        <Container>
          <div className="@container mx-auto max-w-4xl">
            <p role="status" className="sr-only">{announcement}</p>

            {turns.map(turn => (
              <article key={turn.id} ref={turn === last ? newest : undefined} aria-labelledby={`question-${turn.id}`} className="mb-14 scroll-mt-28 border-b border-[var(--line)] pb-12">
                <h2 id={`question-${turn.id}`} dir="auto" className={`mb-6 whitespace-pre-wrap break-words font-bold text-ink ${turn.question.length > 160 ? 'text-base leading-relaxed tracking-normal' : 'text-[clamp(20px,2.4vw,26px)] leading-snug'}`}>{turn.question}</h2>
                {/* The results for the question in the address are already further down on this page. */}
                <Outcome turn={turn} chat={chat} searchLink={turn.question !== q} />
              </article>
            ))}

            <QuestionForm ref={input} chat={chat} noteId="chat-note" placeholder={t(started ? 'Ask a follow-up question' : 'Ask a question or explore a topic.')}
              className={`rounded-[32px] p-2.5 ps-6 text-lg ${started ? 'border border-ink-muted has-[textarea:focus-visible]:ring-primary-deep' : 'max-w-2xl has-[textarea:focus-visible]:ring-primary'}`}
              alertClassName={started ? 'text-red-700' : 'text-white'} />

            {!started && <div className="mt-6">{suggestions}</div>}

            <div className={`mt-5 flex flex-wrap items-start justify-between gap-x-8 gap-y-3 text-sm ${started ? 'text-ink-muted' : 'text-white/80'}`}>
              <SafetyNote id="chat-note" privacyHref={privacyHref} className="max-w-2xl" />
              {started && <button type="button" onClick={clearAll} className="min-h-6 font-semibold text-ink underline underline-offset-4">{t('Clear conversation')}</button>}
            </div>

            {started && <Unanswered.Provider value={last?.state === 'failed' && last.question === q}>{children}</Unanswered.Provider>}
          </div>
        </Container>
      </div>
    </>
  );
}

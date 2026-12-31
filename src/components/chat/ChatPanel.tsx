'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import Image from 'next/image';
import { Maximize2, X } from 'lucide-react';
import Link from '@/components/ui/SiteLink';
import { Outcome, QuestionForm, SafetyNote, useAnnouncement, useText } from './Conversation';
import { EXAMPLES } from './suggestions';
import { latestThread, useChat } from './useChat';
import styles from './ChatBubble.module.css';

export type PanelProps = { open: boolean; onClose: () => void; privacyHref?: string };

// Here the window fills the screen. The same condition stands in ChatBubble.module.css.
const FILLS_SCREEN = '(max-width: 639px), (max-height: 479px)';
const matches = (query: string) => window.matchMedia(query).matches;

/** The chat in its own window. Once opened it stays in the page, so an answer can also arrive while it is closed. */
export function ChatPanel({ open, onClose, privacyHref }: PanelProps) {
  const { language, t } = useText();
  // Carry on with the newest conversation of this browser tab, also when it began on the search page.
  const [thread, setThread] = useState(latestThread);
  const chat = useChat(thread.q, language, thread.turns);
  const { turns } = chat;
  const last = turns.at(-1);
  const announcement = useAnnouncement(chat);
  const id = useId();

  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const newest = useRef<HTMLElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const box = dialog.current;
    if (!open || !box) return;
    // Where it fills the screen, the page behind must not react. Elsewhere the visitor can go on reading it.
    if (matches(FILLS_SCREEN)) box.showModal();
    else box.show();
    // On a phone the cursor in the question box would open the keyboard over the text.
    (matches('(pointer: coarse)') ? title : input).current?.focus();
    return () => box.close();
  }, [open]);

  // Keep the newest question at the top of the window, so its answer grows below it.
  useEffect(() => {
    if (open && list.current && newest.current) list.current.scrollTop = newest.current.offsetTop - 20;
  }, [open, last?.id]);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing) onClose();
  }
  function onClick(event: MouseEvent) {
    // Where the window fills the screen it would hide the page that this link leads to.
    if (matches(FILLS_SCREEN) && (event.target as Element).closest('a[href^="/"]')) onClose();
  }
  function clearAll() {
    chat.clear();
    setThread({ q: '', turns: [] }); // or the full page would still be named after the old question
    input.current?.focus();
  }

  return (
    // onClose: the browser can close it by itself, for example with the Back gesture on Android. The event comes a
    // moment late, so a window that is open again by then stays open.
    <dialog ref={dialog} aria-labelledby={id} onClose={() => { if (!dialog.current?.open) onClose(); }} onKeyDown={onKeyDown} onClick={onClick} data-lenis-prevent
      className={`${styles.panel} ${last ? '' : styles.empty}`}>
      <div className={styles.bar}>
        <Image src="/images/enerqa-planet-symbol.svg" alt="" width={26} height={26} />
        <h2 id={id} ref={title} tabIndex={-1} className={styles.title}>{t('Ask anything')}</h2>
        <Link href={thread.q ? `/search?q=${encodeURIComponent(thread.q)}` : '/search'} className={`${styles.control} ${styles.expand}`} aria-label={t('Open on the full page')} title={t('Open on the full page')}>
          <Maximize2 className="h-[18px] w-[18px]" aria-hidden="true" />
        </Link>
        <button type="button" onClick={onClose} className={styles.control} aria-label={t('Close chat')} title={t('Close chat')}>
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <p role="status" className="sr-only">{announcement}</p>

      <div ref={list} className={styles.list}>
        {turns.map(turn => (
          <article key={turn.id} ref={turn === last ? newest : undefined} aria-labelledby={`${id}-${turn.id}`} className={styles.turn}>
            <div className={styles.question}><h3 id={`${id}-${turn.id}`} dir="auto">{turn.question}</h3></div>
            <Outcome turn={turn} chat={chat} />
          </article>
        ))}
        {last ? (
          <button type="button" onClick={clearAll} className={styles.clear}>{t('Clear conversation')}</button>
        ) : (
          <>
            <p>{t('Ask about any subject, from cooking to climate. When your question relates to Enerqa’s work, that part comes first, followed by a general answer.')}</p>
            <div className={styles.suggestions}>
              {EXAMPLES.map(question => <button key={question} type="button" onClick={() => chat.ask(t(question))}>{t(question)}</button>)}
            </div>
          </>
        )}
      </div>

      <div className={styles.foot}>
        <QuestionForm ref={input} chat={chat} noteId={`${id}-note`} placeholder={t(last ? 'Ask a follow-up question' : 'Ask a question or explore a topic.')}
          className={`${styles.form} ${last ? 'has-[textarea:focus-visible]:ring-primary-deep' : 'has-[textarea:focus-visible]:ring-primary'}`} alertClassName={last ? 'text-red-700' : 'text-white'} />
        <SafetyNote id={`${id}-note`} privacyHref={privacyHref} className={styles.note} />
      </div>
    </dialog>
  );
}

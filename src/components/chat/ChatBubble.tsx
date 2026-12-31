'use client';

import { useEffect, useRef, useState, type ComponentType } from 'react';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { LoaderCircle } from 'lucide-react';
import { useSiteLanguage } from '@/components/LanguageProvider';
import { pilotHref } from '@/lib/i18n/pilot';
import { siteText } from '@/lib/i18n/site';
import type { PanelProps } from './ChatPanel';
import styles from './ChatBubble.module.css';

// The chat's own code is downloaded when somebody reaches for the bubble, so it slows no page down.
const download = () => import('./ChatPanel');

/** The round button in the corner of every page. The search page has none: it is the chat itself. */
export function ChatBubble({ privacyHref }: { privacyHref?: string }) {
  const pathname = usePathname();
  return pathname === '/search' || pathname === '/ar/search' ? null : <Bubble privacyHref={privacyHref} />;
}

/**
 * How far the bubble must rise from its corner. On many screens the homepage's tabs, the slideshow buttons of the
 * industry pages or the Knowledge Hub's switch stand right there; those are marked data-keep-clear. Measured as if
 * the page were not scrolled yet.
 */
function riseAbove(arabic: boolean) {
  const corner = window.innerHeight - 20;
  let edge = corner; // the bubble's lower edge; it is 60px high and, with its words, reaches 230px into the page
  const marked = [...document.querySelectorAll('[data-keep-clear]')].map(element => element.getBoundingClientRect());
  for (const { left, right, top, bottom } of marked.sort((a, b) => b.top - a.top)) {
    const onItsSide = arabic ? left < 230 : right > window.innerWidth - 230;
    if (onItsSide && top + window.scrollY < edge && bottom + window.scrollY > edge - 60) edge = top + window.scrollY - 12;
  }
  return corner - edge;
}

function Bubble({ privacyHref }: { privacyHref?: string }) {
  const pathname = usePathname();
  const language = useSiteLanguage();
  const label = siteText(language, 'Ask anything');
  const [available, setAvailable] = useState(false);
  const [loading, setLoading] = useState(false);
  const [Panel, setPanel] = useState<ComponentType<PanelProps>>();
  const [open, setOpen] = useState(false);
  const [atTop, setAtTop] = useState(true);
  const [rise, setRise] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  // Pages are built in advance, so they cannot know whether the chat is switched on. The server can, and
  // the browser remembers its reply for a few minutes.
  useEffect(() => {
    let left = false;
    fetch('/api/ai-search').then(response => response.json()).then(({ enabled }) => { if (!left) setAvailable(enabled === true); }).catch(() => { /* no reply, no bubble */ });
    return () => { left = true; };
  }, []);

  // At the top of a page the bubble stands above tabs and buttons, or in its corner with its words. Once somebody
  // reads on, it is only a small circle in the corner and covers little of the text.
  useEffect(() => {
    const look = () => {
      const top = window.scrollY < 120;
      setAtTop(top);
      setRise(top ? riseAbove(language === 'ar') : 0);
    };
    look();
    window.addEventListener('scroll', look, { passive: true });
    window.addEventListener('resize', look);
    return () => { window.removeEventListener('scroll', look); window.removeEventListener('resize', look); };
  }, [pathname, language]); // a link changes the page without loading this again

  useEffect(() => {
    if (wasOpen.current && !open) button.current?.focus();
    wasOpen.current = open;
  }, [open]);

  async function openChat() {
    setLoading(true);
    try {
      const { ChatPanel } = await download();
      setPanel(() => ChatPanel);
      setOpen(true);
    } catch {
      window.location.assign(pilotHref(language, '/search')); // the same chat on its own page
    }
    setLoading(false);
  }

  if (!available) return null;
  return (
    <>
      {!open && (
        <button ref={button} type="button" className={styles.bubble} style={{ marginBottom: rise }} data-words={atTop && !rise} aria-label={label} aria-haspopup="dialog" aria-busy={loading}
          onClick={openChat} onPointerEnter={() => void download().catch(() => {})}>
          <span className={styles.label} aria-hidden="true">{label}</span>
          <span className={styles.icon} aria-hidden="true">
            {loading ? <LoaderCircle className="h-8 w-8 motion-safe:animate-spin" /> : (
              <>
                <svg viewBox="0 0 42 42" fill="currentColor" className={styles.speech}><path d="M21 3C10.5 3 3 10 3 19.2c0 5 2.3 9.3 6 12.2-.2 2.4-1.2 4.8-3 6.7 3.6-.2 6.8-1.5 9.3-3.5 1.8.5 3.7.8 5.7.8 10.5 0 18-7 18-16.2S31.5 3 21 3Z" /></svg>
                <Image src="/images/enerqa-planet-symbol.svg" alt="" width={25} height={25} />
              </>
            )}
          </span>
        </button>
      )}
      {Panel && <Panel open={open} onClose={() => setOpen(false)} privacyHref={privacyHref} />}
    </>
  );
}

'use client';

import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useSiteLanguage } from '@/components/LanguageProvider';
import { siteText } from '@/lib/i18n/site';
import type { Source } from '@/lib/api/ai-search/contract';
import styles from './Answer.module.css';

/** Most letters decide, not the first word: an Arabic answer often starts with "ESG". */
function directionOf(text: string): 'rtl' | 'ltr' | undefined {
  const words = text.replace(/\]\([^)]*\)/g, ''); // addresses are always Latin, so they do not count
  const letters = words.match(/\p{L}/gu)?.length ?? 0;
  const rightToLeft = words.match(/[\p{Script=Arabic}\p{Script=Hebrew}]/gu)?.length ?? 0;
  if (!letters) return undefined;
  return rightToLeft > letters / 2 ? 'rtl' : 'ltr';
}

/**
 * Shows the model's Markdown. react-markdown builds React elements and prints any HTML as plain text,
 * so nothing the model (or a web page it read) writes can run here.
 */
export function Answer({ text, sources }: { text: string; sources: Source[] }) {
  const language = useSiteLanguage();
  const t = (english: string) => siteText(language, english);

  const components: Components = {
    a({ href = '', children }) {
      const index = sources.findIndex(({ id }) => href === `#${id}`);
      const source = sources[index];
      if (source) {
        // Two pages of one site would look the same, so they also carry their number from the list below.
        const label = sources.filter(({ site }) => site === source.site).length > 1 ? `${source.site} ${index + 1}` : source.site;
        return (
          <a href={source.url} target="_blank" rel="noopener noreferrer" dir="ltr" className={styles.citation}
            aria-label={`${t('Source:')} ${source.title}, ${label} ${t('(opens in a new tab)')}`}>
            {label}
          </a>
        );
      }
      // Only sources from the search become links. An address the model wrote itself may be wrong or a trap, so it stays text.
      return <>{children}{/^https?:/.test(href) && !href.endsWith(String(children)) && ` (${href})`}</>;
    },
    img: ({ alt }) => <>{alt}</>, // loading a picture would tell its owner about the visitor
    // The question above is an h2 and "Answer" an h3, so headings inside the answer start at h4.
    h1: ({ children }) => <h4>{children}</h4>,
    h2: ({ children }) => <h4>{children}</h4>,
    h3: ({ children }) => <h4>{children}</h4>,
    h4: ({ children }) => <h5>{children}</h5>,
    h6: ({ children }) => <h5>{children}</h5>,
    // Wide content scrolls inside its own box; tabindex lets a keyboard reach it.
    table: ({ children }) => <div role="region" aria-label={t('Table')} tabIndex={0} className={styles.scroll}><table>{children}</table></div>,
    pre: ({ children }) => <pre dir="ltr" tabIndex={0}>{children}</pre>,
    code: ({ children, className }) => <code dir="ltr" className={className}>{children}</code>,
  };

  return (
    <div dir={directionOf(text)} className={styles.answer}>
      <Markdown remarkPlugins={[remarkGfm]} components={components}>{text}</Markdown>
    </div>
  );
}

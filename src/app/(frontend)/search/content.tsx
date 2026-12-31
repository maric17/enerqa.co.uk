import copy from '@/lib/i18n/public-page-copy.json';
import { publicCopy, type SiteLanguage } from '@/lib/i18n/publicCopy';
import React, { Suspense } from 'react';
import Link, { SiteGetForm } from '@/components/ui/SiteLink';
import type { Metadata } from 'next';
import { Search } from 'lucide-react';
import { SUGGESTIONS } from '@/components/chat/suggestions';
import { Container } from '@/components/ui/Container';
import { Typography } from '@/components/ui/Typography';
import { Section } from '@/components/ui/Section';
import { aiSearchEnabled } from '@/lib/api/ai-search/config';
import { MAX_QUESTION } from '@/lib/api/ai-search/contract';
import { getPrivacyHref } from '@/lib/policies';
import { AIChat, SiteResultsPanel } from './AIChat';
import { ExternalList, ExternalSearchResults, externalMatches } from './ExternalSearchResults';
import { getSearchIndex } from './loadIndex';
import {
  SEARCH_COPY,
  excerptFor,
  formatSourceDate,
  readQuery,
  runSearch,
  type SearchHit,
  type SearchOutcome,
} from './searchIndex';

// p. 227: "Noindex search results". The layout appends " | Enerqa".
export const metadata: Metadata = {
  title: 'Search',
  description: 'Search Enerqa’s domains, industries, publications, data and tools.',
  robots: { index: false, follow: false },
};

// The AI04 empty state, with its last words linked to the domains overview.
const EMPTY_LINK_TEXT = 'explore our domains';
const EMPTY_BEFORE_LINK = SEARCH_COPY.empty.slice(0, SEARCH_COPY.empty.indexOf(EMPTY_LINK_TEXT));

function StatusBox({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="text-gray-600 bg-gray-50 p-8 rounded-xl border border-gray-200 m-0">
      {children}
    </p>
  );
}

function ResultCard({ hit, terms, language }: { hit: SearchHit; terms: string[]; language: SiteLanguage }) {
  const t = (text: string) => publicCopy(language, copy, text);
  const excerpt = excerptFor(hit.excerpt ?? hit.body, terms);
  const date = formatSourceDate(hit.date, hit.dateVerified);
  return (
    <li>
      <Link
        href={hit.url}
        className="block p-6 bg-white border border-gray-200 rounded-xl hover:shadow-md hover:border-gray-300 transition-all group"
      >
        <span className="flex items-start justify-between gap-4 mb-2">
          <span dir="auto" className="text-lg font-bold text-[var(--color-dark)] group-hover:text-[var(--color-primary)] transition-colors">
            {t(hit.title)}
          </span>
          <span className="shrink-0 text-[11px] uppercase tracking-wider font-bold text-gray-600 bg-gray-100 px-2 py-1 rounded">
            {t(hit.category)}
          </span>
        </span>
        {excerpt && <span dir="auto" className="block text-gray-600 text-sm mb-3">{excerpt}</span>}
        {/* p. 202: "Show a short relevant excerpt and the canonical destination." */}
        <span className="block text-xs text-gray-600">
          <span className="text-[var(--color-secondary)] font-semibold">{hit.url}</span>
          {date && <> · <time dateTime={hit.date ?? undefined}>{date}</time></>}
        </span>
      </Link>
    </li>
  );
}

/** Matching pages, grouped as p. 202 lists. */
function ResultGroups({ groups, terms, language }: Omit<Extract<SearchOutcome, { status: 'ok' }>, 'status' | 'hits'> & { language: SiteLanguage }) {
  const t = (text: string) => publicCopy(language, copy, text);
  return groups.map((g) => (
    <div key={g.group} className="flex flex-col gap-4">
      <h3 className="text-xl font-bold text-[var(--color-dark)] m-0">{t(g.heading)}</h3>
      <ul className="list-none p-0 m-0 flex flex-col gap-4">
        {g.hits.map((hit) => <ResultCard language={language} key={hit.url} hit={hit} terms={terms} />)}
      </ul>
    </div>
  ));
}

/** AI03 for one query. Streams in behind the AI04 loading state. */
async function SearchResults({ query, language }: { query: string; language: SiteLanguage }) {
  const t = (text: string) => publicCopy(language, copy, text);
  const outcome = await runSearch(query, getSearchIndex);
  if (outcome.status === 'failed') return <StatusBox>{t(SEARCH_COPY.failure)}</StatusBox>;

  return (
    <section aria-labelledby="results-heading" className="flex flex-col gap-6">
      <Typography variant="h2" id="results-heading" className="text-[var(--color-dark)] m-0">
        {t("Relevant Enerqa Content")}
      </Typography>

      {outcome.groups.length === 0 ? (
        <StatusBox>
          {t(EMPTY_BEFORE_LINK)}
          <Link href="/domains-and-industries" className="underline font-semibold">{t(EMPTY_LINK_TEXT)}</Link>.
        </StatusBox>
      ) : (
        <ResultGroups groups={outcome.groups} terms={outcome.terms} language={language} />
      )}
    </section>
  );
}

/** The same results under the chat. Nothing at all when nothing matches, so a general question shows no empty boxes. */
export async function ChatSiteResults({ query, language }: { query: string; language: SiteLanguage }) {
  const [outcome, external] = await Promise.all([runSearch(query, getSearchIndex), externalMatches(query)]);
  const found = outcome.status === 'ok' && outcome.groups.length > 0;
  if (!found && !external.items.length) return null;
  return (
    <SiteResultsPanel>
      {found && <ResultGroups groups={outcome.groups} terms={outcome.terms} language={language} />}
      {external.items.length > 0 && (
        <div className="flex flex-col gap-4">
          <h3 className="text-xl font-bold text-[var(--color-dark)] m-0">{publicCopy(language, copy, 'Global Intelligence')}</h3>
          <ExternalList items={external.items} language={language} />
        </div>
      )}
    </SiteResultsPanel>
  );
}

/** p. 13 H02 example questions, as links. `translated` also asks them in the page's language, which the chat understands. */
function Suggestions({ language, translated = false }: { language: SiteLanguage; translated?: boolean }) {
  const t = (text: string) => publicCopy(language, copy, text);
  return (
    <div className="flex flex-wrap gap-2 mt-2">
      {SUGGESTIONS.map((suggestion) => (
        <Link key={t(suggestion)} href={`/search?q=${encodeURIComponent(translated ? t(suggestion) : suggestion)}`} className="text-xs bg-gray-800 border border-gray-700 hover:bg-gray-700 text-gray-300 px-3 py-1.5 rounded-full transition-colors">
          {t(suggestion)}
        </Link>
      ))}
    </div>
  );
}

export async function SearchContent({ language = 'en', searchParams }: { searchParams: Promise<{ q?: string | string[] }> } & { language?: SiteLanguage }) {
  const t = (text: string) => publicCopy(language, copy, text);
  // Read on every request, so the switch on the server works without a new build.
  const chat = aiSearchEnabled();
  // Keywords are short. A question from the homepage may be as long as the chat allows.
  const q = readQuery((await searchParams).q, chat ? MAX_QUESTION : undefined);

  if (chat) {
    return (
      <div className="bg-[var(--color-paper)] min-h-screen pt-[70px]">
        <AIChat q={q} heading={t('Ask and Explore')} privacyHref={await getPrivacyHref()} suggestions={<Suggestions language={language} translated />}>
          {q !== '' && <Suspense key={q} fallback={null}><ChatSiteResults query={q} language={language} /></Suspense>}
        </AIChat>
      </div>
    );
  }

  return (
    <div className="bg-[var(--color-paper)] min-h-screen pt-[70px]">
      <section className="bg-[var(--color-dark)] text-white py-20 border-b border-gray-800">
        <Container>
          <div className="max-w-4xl mx-auto flex flex-col gap-6">
            <Typography variant="h1" className="text-white m-0">
              {t("Ask and Explore")}
            </Typography>

            {/* AI01 Ask and Explore: the query stays editable and in the URL (p. 202). */}
            <SiteGetForm action="/search" role="search" className="relative w-full max-w-2xl mt-4">
              <label htmlFor="search-q" className="sr-only">{t("Search Enerqa")}</label>
              <input
                id="search-q"
                type="search"
                name="q"
                defaultValue={q}
                placeholder={t(SEARCH_COPY.placeholder)}
                maxLength={300}
                // Arabic queries render right-to-left (p. 227 Arabic tests).
                dir="auto"
                className="w-full px-6 py-4 rounded-full text-[var(--color-dark)] bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-primary-deep)] text-lg pe-14"
              />
              <button
                type="submit"
                aria-label={t("Search")}
                className="absolute end-3 top-1/2 -translate-y-1/2 p-2 bg-[var(--color-primary)] text-[var(--color-dark)] rounded-full hover:bg-[var(--color-primary-dark)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <Search className="w-5 h-5" aria-hidden="true" />
              </button>
            </SiteGetForm>

            <Suggestions language={language} />
          </div>
        </Container>
      </section>

      {q !== '' && (
        <Section theme="light">
          <Container>
            <div className="max-w-4xl mx-auto py-12 flex flex-col gap-12">
              {/* Keyed on the query so a new search shows the loading state again. */}
              <Suspense key={q} fallback={<StatusBox>{t(SEARCH_COPY.loading)}</StatusBox>}>
                <SearchResults language={language} query={q} />
              </Suspense>
              <Suspense fallback={<StatusBox>{t(SEARCH_COPY.loading)}</StatusBox>}>
                <ExternalSearchResults language={language} query={q} />
              </Suspense>
            </div>
          </Container>
        </Section>
      )}
    </div>
  );
}

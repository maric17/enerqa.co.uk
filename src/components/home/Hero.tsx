"use client"

import { siteText, type SiteLanguage } from '@/lib/i18n/site';
import { pilotHref } from '@/lib/i18n/pilot';
import React, { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Container } from '../ui/Container'
import { HeroPlanet } from './HeroPlanet'

const SUGGESTED_QUERIES = [
  'How can a climate project attract finance?',
  'Explore renewable-energy feasibility',
  'What does ESG readiness involve?',
]

/** Search stays available immediately while the saved news streams behind it. */
export const Hero = ({ children, language = 'en' }: { children?: React.ReactNode; language?: SiteLanguage }) => {
  const t = (text: string) => siteText(language, text)
  const [query, setQuery] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const router = useRouter()

  const runSearch = (value: string) => {
    if (isSubmitting) return
    const trimmed = value.trim()
    // Nothing typed yet: put the cursor in the box, instead of showing a greyed-out button.
    if (!trimmed) return input.current?.focus()
    setIsSubmitting(true)
    router.push(pilotHref(language, `/search?q=${encodeURIComponent(trimmed)}`))
  }

  return (
    <section className="home-hero home-hero-plain" aria-label={t("Enerqa project development and latest insights")}>
      <Container className="home-hero-search-layer">
        <HeroPlanet />
        <div className="home-hero-search">
          <h1>{t("Project Development for a Sustainable Future")}</h1>
          {/* Explain Enerqa's scope directly below the title, before the search. */}
          <p className="home-hero-description">
            {t("From an initial idea to feasibility, finance and implementation, Enerqa develops projects across climate action, energy transition, environment, nature, circularity, ESG and sustainable finance.")}
          </p>
          <form onSubmit={event => { event.preventDefault(); runSearch(query) }} role="search" aria-label={t("Explore Enerqa")}>
            <label htmlFor="home-hero-query" className="sr-only">{t("Ask a question or explore a topic")}</label>
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
            <input ref={input} id="home-hero-query" type="text" placeholder={t("Ask a question or explore a topic.")}
              value={query} onChange={event => setQuery(event.target.value)} disabled={isSubmitting} />
            <button type="submit" disabled={isSubmitting}>{t(isSubmitting ? 'Searching…' : 'Ask')}</button>
          </form>
          <div className="home-hero-suggestions">
            {SUGGESTED_QUERIES.map(suggestion => (
              <button key={suggestion} type="button" onClick={() => runSearch(suggestion)} disabled={isSubmitting}>{t(suggestion)}</button>
            ))}
          </div>
          <p aria-live="polite" className="sr-only">{isSubmitting ? t('Searching, please wait.') : ''}</p>
        </div>
      </Container>
      {children}
    </section>
  )
}

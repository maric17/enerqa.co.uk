'use client';

import { siteText, type SiteLanguage } from '@/lib/i18n/site';
import React, { useEffect, useRef, useState } from 'react';
import Link from '@/components/ui/SiteLink';
import { ArrowUpRight } from 'lucide-react';
import type { NewsDiagnostics } from '@/lib/api/news/diagnostics';
import type { HeroSlide } from './firstFoldNews';
import { arrowStep, isRtl, SlideButtons, SlideImage, StoryTrack, storyCount, useHeroCarousel } from './heroCarousel';

const ALL_UPDATES = '/knowledge-hub/global-intelligence';

/**
 * Homepage "Global Updates" (client, 30 Dec 2026): up to three stories from each domain. The photo fills the
 * block and fades into its dark side, where the words are, so a bright photo cannot hide a headline.
 */
export function GlobalUpdates({ slides, loading = false, diagnostics, language = 'en' }: {
  language?: SiteLanguage;
  slides: HeroSlide[];
  loading?: boolean;
  diagnostics?: NewsDiagnostics;
}) {
  const carousel = useHeroCarousel(slides, { loading, diagnostics });
  const { active, article, item, playing, select } = carousel;
  const t = (text: string) => siteText(language, text);
  const original = language === 'ar' ? 'en' : undefined; // Headlines stay in English on Arabic pages.

  // Every story in playing order. A domain without news keeps one entry: the message its tab opens.
  const entries = slides.flatMap((slide, domain) => (storyCount(slide) ? slide.stories ?? [{ item: slide.item }] : [{ item: null }])
    .map((story, index) => ({ key: `${slide.key}:${story.item?.id ?? 'empty'}`, slide, domain, article: index, item: story.item })));
  const indexOf = (at: { domain: number; article: number }) => entries.findIndex(entry => entry.domain === at.domain && entry.article === at.article);
  const current = indexOf({ domain: active, article });

  // Load a photo when its story opens, and the next one early while the slideshow runs. Photos already
  // shown stay, so a new one fades in over the last. Nobody downloads all twelve just by visiting.
  const [seen, setSeen] = useState([current]);
  if (!seen.includes(current)) setSeen([...seen, current]);
  const upcoming = playing ? indexOf(carousel.next(1)) : -1;

  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Keep the chosen domain in view where the tabs scroll sideways (phones), in both reading directions.
    const strip = tabs.current;
    const tab = strip?.children[active];
    if (!strip || !tab) return;
    const [from, to] = [tab.getBoundingClientRect(), strip.getBoundingClientRect()];
    strip.scrollLeft += isRtl(strip) ? from.right - to.right : from.left - to.left;
  }, [active]);

  const Photo = item ? 'a' : 'div';
  return <div className="home-updates" role="group" aria-roledescription="carousel" aria-labelledby="global-updates" {...carousel.holdProps}>
    <div className="home-updates-text">
      <div className="home-updates-heading">
        <h2 id="global-updates">{t('Global Updates')}</h2>
        {/* data-keep-clear, here and below: the chat bubble in the corner stands above these instead of on them. */}
        <Link href={ALL_UPDATES} aria-describedby="global-updates" data-keep-clear>{t('View all')} <ArrowUpRight aria-hidden="true" /></Link>
      </div>
      {/* The stories share one grid cell, so the block is always as tall as the longest and never jumps. */}
      <div className="home-updates-stories">
        {loading ? <p role="status">{t('Loading the latest headlines…')}</p> : entries.map((entry, index) => <div key={entry.key} className="home-updates-story"
          role="group" aria-roledescription="slide" aria-label={`${entry.slide.label}: article ${entry.article + 1} of ${Math.max(1, storyCount(entry.slide))}`}
          inert={index !== current} aria-hidden={index !== current || undefined}>
          {entry.item ? <>
            <a href={entry.item.url} target="_blank" rel="noopener noreferrer" lang={original} dir="auto" data-news-card>
              <h3>{entry.item.title}<ArrowUpRight aria-hidden="true" /></h3>
              {entry.item.teaser && <p>{entry.item.teaser}</p>}
              <span className="sr-only"> (opens the original article in a new tab)</span>
            </a>
            <p className="home-updates-source" lang={original}><span>{entry.item.publisher}</span>{entry.item.publishedAt && entry.item.dateLabel && <time dir="auto" dateTime={entry.item.publishedAt}>{entry.item.dateLabel}</time>}</p>
          </> : <>
            <h3>{t(entry.slide.sourcesFailed ? 'This source is temporarily unavailable.' : 'No relevant updates are available.')}</h3>
            <Link href={`${ALL_UPDATES}?domain=${entry.slide.domain}`}>{t('Browse Global Intelligence')} <ArrowUpRight aria-hidden="true" /></Link>
          </>}
        </div>)}
      </div>
      <div className="home-hero-controls">
        <SlideButtons carousel={carousel} language={language} />
        <span className="home-hero-count" aria-hidden="true">{item ? article + 1 : 0} {language === 'ar' ? 'من' : '/'} {storyCount(slides[active])}</span>
      </div>
    </div>
    {/* The headline beside it is the real link; this only makes the photo clickable too. */}
    <Photo className="home-updates-photo" aria-hidden="true" {...(item && { href: item.url, target: '_blank', rel: 'noopener noreferrer', tabIndex: -1 })}>
      {!loading && entries.map((entry, index) => (seen.includes(index) || index === current || index === upcoming) && <SlideImage
        key={`${entry.key}:${entry.item?.imageUrl ?? ''}`} item={entry.item} active={index === current} first={index === 0} sizes="(min-width: 1024px) 950px, 100vw" />)}
    </Photo>
    <div ref={tabs} className="home-updates-tabs" role="group" aria-label={t('Choose a domain')} data-keep-clear
      onKeyDown={event => {
        const direction = arrowStep(event);
        if (!direction) return;
        event.preventDefault();
        const index = (active + direction + slides.length) % slides.length;
        select(index);
        tabs.current?.querySelectorAll<HTMLButtonElement>('[data-domain-tab]')[index]?.focus();
      }}>
      {slides.map((slide, index) => <div key={slide.key} className="home-updates-tab">
        <StoryTrack carousel={carousel} slide={slide} index={index} />
        <button type="button" data-domain-tab aria-pressed={index === active} disabled={loading} onClick={() => select(index)}>{t(slide.label)}</button>
      </div>)}
    </div>
    <p className="sr-only" aria-live="polite" aria-atomic="true">{carousel.announcement}</p>
  </div>;
}

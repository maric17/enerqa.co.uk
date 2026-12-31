'use client';

import { siteText, type SiteLanguage } from '@/lib/i18n/site';
import React from 'react';
import Link from '@/components/ui/SiteLink';
import { ArrowUpRight } from 'lucide-react';
import { Container } from '../ui/Container';
import type { HeroSlide } from './firstFoldNews';
import { SlideButtons, SlideImage, StoryTrack, storyCount, useHeroCarousel } from './heroCarousel';

/**
 * Industry headline banner: one story group over a full-width photo.
 * The homepage moved to GlobalUpdates on 30 Dec 2026; these pages follow once the client approves it.
 */
export function GlobalNewsPanel({ slides, loading = false, industry, language = 'en' }: {
  language?: SiteLanguage;
  slides: HeroSlide[];
  loading?: boolean;
  industry: { title: string; slug: string };
}) {
  const carousel = useHeroCarousel(slides, { loading });
  const { slide, article, item } = carousel;
  if (!slide) return null;
  const t = (text: string) => siteText(language, text);
  const newsHref = `/knowledge-hub/global-intelligence?industry=${industry.slug}&type=news`;
  return <div className="home-hero-feed" role="group" aria-roledescription="carousel" aria-label={`${industry.title} news`} {...carousel.holdProps}>
    <SlideImage key={`${item?.id ?? 'empty'}:${item?.imageUrl ?? ''}`} item={item} className="home-hero-image" />
    <div className="home-hero-shade" aria-hidden="true" />
    <Container className="home-hero-editorial">
      <div className="home-hero-story" role="group" aria-roledescription="slide" aria-label={`${slide.label}: article ${article + 1} of ${Math.max(1, storyCount(slide))}`}>
        <p className="home-hero-eyebrow">{t('Latest industry news')}</p>
        {loading ? <div className="home-hero-loading" role="status">{t('Loading the latest headlines…')}</div> : item ? <>
          <a href={item.url} target="_blank" rel="noopener noreferrer" className="home-hero-story-link" lang={language === 'ar' ? 'en' : undefined} dir="auto" data-news-card>
            <h2>{item.title}<ArrowUpRight aria-hidden="true" /></h2>
            {item.teaser && <p className="home-hero-teaser">{item.teaser}</p>}
            <span className="sr-only"> (opens the original article in a new tab)</span>
          </a>
          <p className="home-hero-source" lang={language === 'ar' ? 'en' : undefined}><span>{item.publisher}</span>{item.publishedAt && item.dateLabel && <time dir="auto" dateTime={item.publishedAt}>{item.dateLabel}</time>}</p>
        </> : <div className="home-hero-empty">
          <h2>{slide.sourcesFailed ? t('This source is temporarily unavailable.') : t('No relevant updates are available.')}</h2>
          <p>{t(slide.label)}</p>
          <Link href={newsHref}>{t('Browse Global Intelligence')} <ArrowUpRight aria-hidden="true" /></Link>
        </div>}
      </div>
      <div className="home-hero-footer">
        <div className="home-hero-categories" role="group" aria-label={t('Choose a headline')}>
          {slides.map((group, index) => <div key={group.key} className="home-hero-category">
            <StoryTrack carousel={carousel} slide={group} index={index} />
          </div>)}
        </div>
        {/* data-keep-clear: the chat bubble in the corner stands above these buttons instead of on them. */}
        <div className="home-hero-controls" data-keep-clear>
          <Link href={newsHref} className="home-hero-view-all">{t('View All Industry News')} <ArrowUpRight aria-hidden="true" /></Link>
          <span className="home-hero-count" aria-hidden="true">{item ? article + 1 : 0} / {storyCount(slide)}</span>
          <SlideButtons carousel={carousel} language={language} />
        </div>
      </div>
    </Container>
    <p className="sr-only" aria-live="polite" aria-atomic="true">{carousel.announcement}</p>
  </div>;
}

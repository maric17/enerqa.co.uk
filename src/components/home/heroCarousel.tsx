'use client';

import { siteText, type SiteLanguage } from '@/lib/i18n/site';
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { ArrowLeft, ArrowRight, Pause, Play } from 'lucide-react';
import type { NewsDiagnostics } from '@/lib/api/news/diagnostics';
import type { HeroSlide, NewsCardData } from './firstFoldNews';

/** The slideshow behind the homepage's Global Updates and the industry banners. Each has its own layout. */

export const HERO_ROTATION_MS = 5000;
export const NEWS_PAGE_REFRESH_MS = 5 * 60_000;
const reducedMotionQuery = '(prefers-reduced-motion: reduce)';
const subscribeMotion = (notify: () => void) => {
  const media = window.matchMedia(reducedMotionQuery);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
};
const prefersReducedMotion = () => window.matchMedia(reducedMotionQuery).matches;

/** Arabic pages read right to left, so the next item is on the left. */
export const isRtl = (element: Element) => element.closest('[dir]')?.getAttribute('dir') === 'rtl';
/** Which way an arrow key moves: 1 for next, -1 for previous, 0 for any other key. */
export const arrowStep = (event: React.KeyboardEvent) => event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' ? 0
  : (event.key === 'ArrowLeft') === isRtl(event.currentTarget) ? 1 : -1;

type Position = { domain: number; article: number };
export const storyCount = (slide: HeroSlide) => slide.stories?.length ?? (slide.item ? 1 : 0);

/** Finish a domain's articles, then move to the next domain that has news. */
function advance(slides: HeroSlide[], position: Position, direction: number): Position {
  const article = position.article + direction;
  if (article >= 0 && article < storyCount(slides[position.domain])) return { ...position, article };
  let domain = position.domain;
  do domain = (domain + direction + slides.length) % slides.length;
  while (!storyCount(slides[domain]) && domain !== position.domain);
  return { domain, article: direction > 0 ? 0 : Math.max(0, storyCount(slides[domain]) - 1) };
}

export type HeroCarousel = ReturnType<typeof useHeroCarousel>;

export function useHeroCarousel(slides: HeroSlide[], { loading, diagnostics }: { loading: boolean; diagnostics?: NewsDiagnostics }) {
  const router = useRouter();
  // Sparse feeds should open on a real story; empty domains remain selectable.
  const [position, setPosition] = useState<Position>(() => ({
    domain: Math.max(0, slides.findIndex(slide => slide.item)), article: 0,
  }));
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const reducedMotion = useSyncExternalStore(subscribeMotion, prefersReducedMotion, () => true);
  const active = position.domain;
  const slide: HeroSlide | undefined = slides[active] ?? slides[0];
  const article = Math.min(position.article, Math.max(0, slide ? storyCount(slide) - 1 : 0));
  const canRotate = slides.reduce((sum, entry) => sum + storyCount(entry), 0) > 1;
  const playing = !paused && !reducedMotion && !loading && canRotate;

  useEffect(() => {
    if (loading) return;
    // Read saved news again without spending provider credits or refreshing hidden tabs.
    const refresh = () => { if (!document.hidden) router.refresh(); };
    const timer = window.setInterval(refresh, NEWS_PAGE_REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [loading, router]);

  useEffect(() => {
    if (!playing || hovered) return;
    const timer = window.setInterval(() => {
      // Avoid moving a story while someone is reading or typing in the search.
      if (!document.hidden && !document.querySelector('.home-hero-search:focus-within')) {
        setPosition(current => advance(slides, current, 1));
      }
    }, HERO_ROTATION_MS);
    return () => window.clearInterval(timer);
  }, [playing, hovered, slides, position]);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('newsDebug') !== '1') return;
    console.info('[enerqa:news:homepage]', JSON.stringify({
      viewCounts: Object.fromEntries(slides.map(entry => [entry.key, storyCount(entry)])), diagnostics,
    }));
  }, [diagnostics, slides]);

  const select = (index: number, articleIndex = 0) => {
    setPosition({ domain: index, article: articleIndex });
    setPaused(true);
    const selected = slides[index];
    const selectedItem = selected.stories?.[articleIndex]?.item ?? selected.item;
    setAnnouncement(`${selected.label}: ${selectedItem?.title ?? (selected.sourcesFailed ? 'This source is temporarily unavailable.' : 'No relevant updates are available.')}`);
  };
  const next = (direction: number) => advance(slides, { domain: active, article }, direction);

  return {
    active, article, slide, loading, canRotate, playing, reducedMotion, announcement, select, next,
    item: (slide?.stories?.[article] ?? slide)?.item ?? null,
    step: (direction: number) => { const to = next(direction); select(to.domain, to.article); },
    togglePlay: () => setPaused(value => !value),
    /** Hold the slideshow while someone points at it, and stop it once they use it. */
    holdProps: {
      'aria-busy': loading,
      onMouseEnter: () => setHovered(true),
      onMouseLeave: () => setHovered(false),
      onFocusCapture: (event: React.FocusEvent) => {
        // The play button manages its own focus and state.
        if (!(event.target as HTMLElement).closest('[data-hero-playback]')) setPaused(true);
      },
    },
  };
}

/** A publisher's photo, or our own picture when it is missing, blocked or too small to look sharp. */
export function SlideImage({ item, active = true, first = false, sizes = '100vw', className }: {
  item: NewsCardData | null; active?: boolean; first?: boolean; sizes?: string; className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const remote = Boolean(item?.imageUrl && !failed);
  return <Image src={remote ? item!.imageUrl! : '/images/banners/news-thumbnail-fallback.webp'} alt="" fill sizes={sizes}
    unoptimized={remote} loading="eager" fetchPriority={first ? 'high' : undefined} referrerPolicy="no-referrer"
    className={className} data-news-slide-image data-active={active}
    onError={() => setFailed(true)} onLoad={event => {
      if (remote && event.currentTarget.naturalWidth < Math.min(640, event.currentTarget.clientWidth)) setFailed(true);
    }} />;
}

/** One line per story, in equal parts; the bright one is on screen. The button is taller than the line, so it is easy to press. */
export function StoryTrack({ carousel: { active, article, loading, select }, slide, index }: { carousel: HeroCarousel; slide: HeroSlide; index: number }) {
  const count = storyCount(slide);
  // With one story, the line only marks the open tab: a button here would repeat what the tab does.
  if (count < 2) return <div className="home-hero-article-track" aria-hidden="true"><span className="home-hero-article-segment" data-active={count > 0 && index === active} /></div>;
  return <div className="home-hero-article-track" role="group" aria-label={`${slide.label} articles`}
    onKeyDown={event => {
      const direction = arrowStep(event);
      if (!direction) return;
      event.preventDefault();
      event.stopPropagation();
      const buttons = [...event.currentTarget.querySelectorAll('button')];
      const current = buttons.indexOf(event.target as HTMLButtonElement);
      const to = (current + direction + buttons.length) % buttons.length;
      select(index, to);
      buttons[to]?.focus();
    }}>
    {Array.from({ length: count }, (_, articleIndex) => <button
      key={articleIndex} type="button" className="home-hero-article-segment"
      aria-label={`Show ${slide.label} article ${articleIndex + 1} of ${count}`}
      aria-pressed={index === active && articleIndex === article} disabled={loading}
      onClick={() => select(index, articleIndex)} />)}
  </div>;
}

export function SlideButtons({ carousel: { loading, canRotate, reducedMotion, playing, step, togglePlay }, language }: { carousel: HeroCarousel; language: SiteLanguage }) {
  const t = (text: string) => siteText(language, text);
  return <>
    <button type="button" aria-label={t('Previous headline')} disabled={loading || !canRotate} onClick={() => step(-1)}><ArrowLeft aria-hidden="true" className="rtl:rotate-180" /></button>
    <button type="button" aria-label={t('Next headline')} disabled={loading || !canRotate} onClick={() => step(1)}><ArrowRight aria-hidden="true" className="rtl:rotate-180" /></button>
    <button type="button" data-hero-playback aria-label={t(playing ? 'Pause slideshow' : 'Play slideshow')}
      disabled={loading || reducedMotion || !canRotate} onClick={togglePlay}>{playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}</button>
  </>;
}

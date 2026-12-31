import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createNewsDiagnostics } from '@/lib/api/news/diagnostics';
import { GlobalUpdates } from './GlobalUpdates';
import { HERO_ROTATION_MS, NEWS_PAGE_REFRESH_MS } from './heroCarousel';
import { HERO_CATEGORIES, type HeroSlide } from './firstFoldNews';

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

// What the page sends: up to three stories per domain. Energy and Environment have fewer here.
const counts = { climate: 3, energy: 2, environment: 1, business: 3 };
const card = (key: string, n: number) => ({ id: `${key}-${n}`, title: `${key} article ${n}`, teaser: 'A licensed short teaser.',
  url: `https://www.theguardian.com/${key}/${n}`, imageUrl: `https://example.com/${key}-${n}.jpg`, publisher: 'The Guardian',
  publishedAt: '2026-10-17T12:00:00Z', dateLabel: '17 Oct 2026, 12:00 UTC' });
const slides: HeroSlide[] = HERO_CATEGORIES.map(category => {
  const stories = [1, 2, 3].slice(0, counts[category.key]).map(n => ({ item: card(category.key, n) }));
  return { ...category, stories, item: stories[0].item, sourcesFailed: false };
});
const without = (...keys: string[]) => slides.map(slide => keys.includes(slide.key) ? { ...slide, stories: [], item: null } : slide);
const tab = (index: number) => screen.getByRole('button', { name: HERO_CATEGORIES[index].label });
const shownStory = () => screen.getByRole('heading', { level: 3 }).textContent;
const photos = (container: HTMLElement) => [...container.querySelectorAll('[data-news-slide-image]')].map(image => image.getAttribute('src'));
const reduceMotion = (matches: boolean) => vi.stubGlobal('matchMedia', vi.fn(() => ({ matches, addEventListener: vi.fn(), removeEventListener: vi.fn() })));

beforeEach(() => { refresh.mockClear(); reduceMotion(false); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('homepage Global Updates', () => {
  // Client, 30 Dec 2026: "these are not just news, there's research" and "just view all".
  it('is called Global Updates and links to everything', () => {
    render(<GlobalUpdates slides={slides} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Global Updates' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View all' })).toHaveAttribute('href', '/knowledge-hub/global-intelligence');
    expect(screen.queryByText(/Global News|View All News/i)).not.toBeInTheDocument();
  });

  it('uses the site’s Arabic wording', () => {
    const { container } = render(<GlobalUpdates slides={slides} language="ar" />);
    expect(screen.getByRole('heading', { level: 2, name: 'المستجدات العالمية' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'عرض الكل' })).toBeInTheDocument();
    // "1 / 3" turns into "3 / 1" when the page reads right to left; words cannot be misread.
    expect(container.querySelector('.home-hero-count')).toHaveTextContent('1 من 3');
  });

  // Client, 30 Dec 2026: a white photo could hide the headline, and photos must keep their true colours.
  it('puts no words in the photo and no dark film over it', () => {
    const { container } = render(<GlobalUpdates slides={slides} />);
    const photo = container.querySelector('.home-updates-photo')!;
    expect(photo.querySelector('img')).toBeInTheDocument();
    expect(photo.textContent).toBe('');
    expect(container.querySelector('.home-hero-shade')).toBeNull();
  });

  it('marks its tabs and "View all", so the chat bubble in the corner does not cover them', () => {
    const { container } = render(<GlobalUpdates slides={slides} />);
    const [link, tabs] = container.querySelectorAll<HTMLElement>('[data-keep-clear]');
    expect(link).toBe(screen.getByRole('link', { name: 'View all' }));
    HERO_CATEGORIES.forEach((_, index) => expect(tabs).toContainElement(tab(index)));
  });

  it('shows one story at a time but keeps the others in place, so the block never changes height', () => {
    const { container } = render(<GlobalUpdates slides={slides} />);
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(1);
    expect(container.querySelectorAll('.home-updates-story')).toHaveLength(9);
    expect(container.querySelectorAll('.home-updates-story[inert][aria-hidden="true"]')).toHaveLength(8);
  });

  it('shows only the publisher and publication time under a story', () => {
    const { container } = render(<GlobalUpdates slides={slides} />);
    const source = container.querySelector('.home-updates-story:not([inert]) .home-updates-source')!;
    expect(source).toHaveTextContent(/^The Guardian17 Oct 2026, 12:00 UTC$/);
    // The date is in English on Arabic pages too; without this the day number jumps to the end of it.
    expect(source.querySelector('time')).toHaveAttribute('dir', 'auto');
    expect(source.querySelector('time')).toHaveAttribute('datetime', '2026-10-17T12:00:00Z');
  });

  it('counts within the open domain and steps through every story in order', () => {
    const { container } = render(<GlobalUpdates slides={slides} />);
    const seen: string[] = [];
    for (let n = 0; n < 10; n++) {
      seen.push(`${container.querySelector('.home-hero-count')!.textContent} ${shownStory()}`);
      fireEvent.click(screen.getByRole('button', { name: 'Next headline' }));
    }
    expect(seen).toEqual(['1 / 3 climate article 1', '2 / 3 climate article 2', '3 / 3 climate article 3',
      '1 / 2 energy article 1', '2 / 2 energy article 2', '1 / 1 environment article 1',
      '1 / 3 business article 1', '2 / 3 business article 2', '3 / 3 business article 3', '1 / 3 climate article 1']);
    fireEvent.click(screen.getByRole('button', { name: 'Previous headline' }));
    expect(shownStory()).toBe('climate article 1');
  });

  it('opens a domain from its tab and changes the headline, link and photo together', () => {
    const { container } = render(<GlobalUpdates slides={slides} />);
    fireEvent.click(tab(3));
    expect(tab(3)).toHaveAttribute('aria-pressed', 'true');
    expect(tab(0)).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('link', { name: /business article 1/ })).toHaveAttribute('href', 'https://www.theguardian.com/business/1');
    expect(container.querySelector('.home-updates-photo')).toHaveAttribute('href', 'https://www.theguardian.com/business/1');
    expect(container.querySelector('[data-news-slide-image][data-active="true"]')).toHaveAttribute('src', 'https://example.com/business-1.jpg');
  });

  it('opens a domain’s second story from its line, with arrow keys too', () => {
    render(<GlobalUpdates slides={slides} />);
    const energy = HERO_CATEGORIES[1].label;
    fireEvent.click(screen.getByRole('button', { name: `Show ${energy} article 2 of 2` }));
    expect(shownStory()).toBe('energy article 2');
    fireEvent.keyDown(screen.getByRole('button', { name: `Show ${energy} article 2 of 2` }), { key: 'ArrowRight' });
    expect(screen.getByRole('button', { name: `Show ${energy} article 1 of 2` })).toHaveFocus();
    expect(shownStory()).toBe('energy article 1');
  });

  it('moves between domain tabs with arrow keys', () => {
    render(<GlobalUpdates slides={slides} />);
    fireEvent.keyDown(tab(0), { key: 'ArrowLeft' });
    expect(tab(3)).toHaveFocus();
    expect(shownStory()).toBe('business article 1');
  });

  it('follows the reading direction on Arabic pages, where the next domain is on the left', () => {
    render(<div dir="rtl"><GlobalUpdates slides={slides} /></div>);
    fireEvent.keyDown(tab(0), { key: 'ArrowLeft' });
    expect(tab(1)).toHaveFocus();
    const energy = HERO_CATEGORIES[1].label;
    fireEvent.keyDown(screen.getByRole('button', { name: `Show ${energy} article 1 of 2` }), { key: 'ArrowLeft' });
    expect(screen.getByRole('button', { name: `Show ${energy} article 2 of 2` })).toHaveFocus();
    for (const name of ['Previous headline', 'Next headline']) expect(screen.getByRole('button', { name }).querySelector('svg')).toHaveClass('rtl:rotate-180');
  });

  it('offers the four domains, with extra buttons only where a domain has more than one story', () => {
    const { container } = render(<GlobalUpdates slides={slides} />);
    const [climate, energy, environment, business] = HERO_CATEGORIES.map(category => category.label);
    const group = screen.getByRole('group', { name: 'Choose a domain' });
    expect(within(group).getAllByRole('button').map(button => button.getAttribute('aria-label') ?? button.textContent))
      .toEqual([...[1, 2, 3].map(n => `Show ${climate} article ${n} of 3`), climate, ...[1, 2].map(n => `Show ${energy} article ${n} of 2`), energy,
        environment, ...[1, 2, 3].map(n => `Show ${business} article ${n} of 3`), business]);
    // With one story the line is no button, but it still marks the open domain.
    const line = container.querySelectorAll('.home-updates-tab')[2].querySelector('.home-hero-article-segment')!;
    expect(line).toHaveAttribute('data-active', 'false');
    fireEvent.click(tab(2));
    expect(line).toHaveAttribute('data-active', 'true');
  });

  it('rotates, pauses after a choice and can resume', () => {
    vi.useFakeTimers();
    render(<GlobalUpdates slides={slides} />);
    act(() => { vi.advanceTimersByTime(HERO_ROTATION_MS); });
    expect(shownStory()).toBe('climate article 2');
    fireEvent.click(screen.getByRole('button', { name: 'Next headline' }));
    act(() => { vi.advanceTimersByTime(HERO_ROTATION_MS * 2); });
    expect(shownStory()).toBe('climate article 3');
    fireEvent.click(screen.getByRole('button', { name: 'Play slideshow' }));
    act(() => { vi.advanceTimersByTime(HERO_ROTATION_MS); });
    expect(shownStory()).toBe('energy article 1');
    fireEvent.click(screen.getByRole('button', { name: 'Pause slideshow' }));
    act(() => { vi.advanceTimersByTime(HERO_ROTATION_MS); });
    expect(shownStory()).toBe('energy article 1');
  });

  it('downloads the next photo ahead of time, but not all of them', () => {
    vi.useFakeTimers();
    const { container } = render(<GlobalUpdates slides={slides} />);
    expect(photos(container)).toEqual(['https://example.com/climate-1.jpg', 'https://example.com/climate-2.jpg']);
    act(() => { vi.advanceTimersByTime(HERO_ROTATION_MS); });
    // The photo that is leaving stays underneath while the new one fades in.
    expect(photos(container)).toEqual(['https://example.com/climate-1.jpg', 'https://example.com/climate-2.jpg', 'https://example.com/climate-3.jpg']);
  });

  it('stops motion and extra downloads for visitors who prefer less motion', () => {
    vi.useFakeTimers();
    reduceMotion(true);
    const { container } = render(<GlobalUpdates slides={slides} />);
    act(() => { vi.advanceTimersByTime(HERO_ROTATION_MS * 3); });
    expect(shownStory()).toBe('climate article 1');
    expect(photos(container)).toEqual(['https://example.com/climate-1.jpg']);
    expect(screen.getByRole('button', { name: 'Play slideshow' })).toBeDisabled();
    // Choosing a story by hand still works.
    fireEvent.click(tab(3));
    expect(shownStory()).toBe('business article 1');
  });

  it('skips a domain without news in the slideshow, and explains it when chosen', () => {
    const { container } = render(<GlobalUpdates slides={without('energy')} />);
    for (let n = 0; n < 3; n++) fireEvent.click(screen.getByRole('button', { name: 'Next headline' }));
    expect(shownStory()).toBe('environment article 1');
    fireEvent.click(tab(1));
    expect(shownStory()).toBe('No relevant updates are available.');
    expect(container.querySelector('.home-hero-count')).toHaveTextContent('0 / 0');
    expect(container.querySelector('.home-hero-article-segment[data-active="true"]')).toBeNull();
    expect(screen.getByRole('link', { name: /Browse Global Intelligence/ })).toHaveAttribute('href', '/knowledge-hub/global-intelligence?domain=energy-systems-transition');
    fireEvent.click(screen.getByRole('button', { name: 'Previous headline' }));
    expect(shownStory()).toBe('climate article 3');
  });

  it('opens on a real story, and tells an outage from an empty domain', () => {
    const mixed = without('climate', 'energy').map((slide, index) => ({ ...slide, sourcesFailed: index === 0 }));
    render(<GlobalUpdates slides={mixed} />);
    expect(shownStory()).toBe('environment article 1');
    fireEvent.click(tab(0));
    expect(shownStory()).toBe('This source is temporarily unavailable.');
  });

  it('keeps its shape while the headlines load', () => {
    const { container } = render(<GlobalUpdates loading slides={without('climate', 'energy', 'environment', 'business')} />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading the latest headlines');
    expect(container.querySelector('.home-updates-photo')).toBeInTheDocument();
    expect(photos(container)).toEqual([]);
    for (let index = 0; index < 4; index++) expect(tab(index)).toBeDisabled();
  });

  it('uses the local picture if a publisher photo fails', () => {
    const { container } = render(<GlobalUpdates slides={slides} />);
    const image = container.querySelector('[data-news-slide-image]')!;
    fireEvent.error(image);
    expect(image.getAttribute('src')).toContain('news-thumbnail-fallback.webp');
  });

  it('refreshes saved stories periodically and when a hidden page becomes visible', () => {
    vi.useFakeTimers();
    const { unmount } = render(<GlobalUpdates slides={slides} />);
    act(() => { vi.advanceTimersByTime(NEWS_PAGE_REFRESH_MS); });
    expect(refresh).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    act(() => { vi.advanceTimersByTime(NEWS_PAGE_REFRESH_MS); });
    expect(refresh).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    fireEvent(document, new Event('visibilitychange'));
    expect(refresh).toHaveBeenCalledTimes(2);
    unmount();
    act(() => { vi.advanceTimersByTime(NEWS_PAGE_REFRESH_MS); });
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('prints safe diagnostics only with the explicit debug query', () => {
    const log = vi.spyOn(console, 'info').mockImplementation(() => {});
    const diagnostics = createNewsDiagnostics('all');
    try {
      const normal = render(<GlobalUpdates slides={slides} diagnostics={diagnostics} />);
      expect(log).not.toHaveBeenCalled();
      normal.unmount();
      window.history.replaceState(null, '', '/?newsDebug=1');
      render(<GlobalUpdates slides={slides} diagnostics={diagnostics} />);
      expect(JSON.parse(log.mock.calls[0][1])).toMatchObject({ viewCounts: counts, diagnostics });
    } finally { window.history.replaceState(null, '', '/'); log.mockRestore(); }
  });
});

import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GlobalNewsPanel } from './GlobalNewsPanel';
import { HERO_ROTATION_MS } from './heroCarousel';
import type { HeroSlide } from './firstFoldNews';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const industry = { title: 'Energy & Utilities', slug: 'energy-utilities' };
const stories = [1, 2, 3].map(n => ({ item: { id: `energy-${n}`, title: `energy article ${n}`, teaser: 'A licensed short teaser.',
  url: `https://www.theguardian.com/energy/${n}`, publisher: 'The Guardian', publishedAt: '2026-10-17T12:00:00Z', dateLabel: '17 Oct 2026, 12:00 UTC' } }));
const slide: HeroSlide = { key: industry.slug, label: industry.title, stories, item: stories[0].item, sourcesFailed: false };

beforeEach(() => {
  // Drive the real motion preference explicitly because jsdom has no media queries.
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

// The homepage has its own layout since 30 Dec 2026 (GlobalUpdates). The industry pages follow once the client approves it.
describe('industry headline banner', () => {
  // Client, Dec 2026: "only the time of the article".
  it('shows only the publisher and publication time under a story', () => {
    const { container } = render(<GlobalNewsPanel industry={industry} slides={[slide]} />);
    const source = container.querySelector('.home-hero-source')!;
    expect(source).toHaveTextContent(/^The Guardian17 Oct 2026, 12:00 UTC$/);
    expect(source.nextElementSibling).toBeNull();
    // The date is in English on Arabic pages too; without this the day number jumps to the end of it.
    expect(source.querySelector('time')).toHaveAttribute('dir', 'auto');
  });

  it('rotates a single industry group, keeps its title visible, and scopes all-news navigation', () => {
    vi.useFakeTimers();
    render(<section><h1>{industry.title}</h1><GlobalNewsPanel industry={industry} slides={[slide]} /></section>);
    expect(screen.queryByRole('group', { name: 'Choose a domain' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View All Industry News/ })).toHaveAttribute('href', '/knowledge-hub/global-intelligence?industry=energy-utilities&type=news');
    act(() => { vi.advanceTimersByTime(HERO_ROTATION_MS); });
    expect(screen.getByRole('heading', { level: 1, name: industry.title })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'energy article 2' })).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(HERO_ROTATION_MS * 2); });
    expect(screen.getByRole('heading', { name: 'energy article 1' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Pause slideshow' }));
    act(() => { vi.advanceTimersByTime(HERO_ROTATION_MS); });
    expect(screen.getByRole('heading', { name: 'energy article 1' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next headline' }));
    expect(screen.getByRole('heading', { name: 'energy article 2' })).toBeInTheDocument();
  });

  it('marks its buttons, so the chat bubble in the corner does not cover them', () => {
    const { container } = render(<GlobalNewsPanel industry={industry} slides={[slide]} />);
    for (const name of ['Previous headline', 'Next headline', 'Pause slideshow']) expect(container.querySelector<HTMLElement>('[data-keep-clear]')).toContainElement(screen.getByRole('button', { name }));
  });

  it('keeps empty industry navigation scoped and disables controls without another story', () => {
    render(<GlobalNewsPanel industry={industry} slides={[{ ...slide, stories: [], item: null }]} />);
    expect(screen.getByRole('link', { name: /Browse Global Intelligence/ })).toHaveAttribute('href', '/knowledge-hub/global-intelligence?industry=energy-utilities&type=news');
    expect(screen.getByRole('button', { name: 'Next headline' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Play slideshow' })).toBeDisabled();
  });

  it('uses the local image if a publisher image fails', () => {
    const { container } = render(<GlobalNewsPanel industry={industry} slides={[{ ...slide, stories: undefined, item: { ...stories[0].item, imageUrl: 'https://example.com/photo.jpg' } }]} />);
    const image = container.querySelector('[data-news-slide-image]')!;
    fireEvent.error(image);
    expect(image.getAttribute('src')).toContain('news-thumbnail-fallback.webp');
  });
});

import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import HomePage from './page'

// Mock child components to keep the unit test isolated.
// This list must match the sections actually rendered by page.tsx - mocking a
// module that no longer exists makes vitest fail at collection time.
// The hero renders the feed children in the first viewport.
vi.mock('@/components/home/Hero', () => ({ Hero: ({ children }: { children: React.ReactNode }) => <div data-testid="hero">{children}</div> }))
vi.mock('@/components/home/KnowledgeTeaser', () => ({ KnowledgeTeaser: () => <div data-testid="knowledge-teaser" /> }))
vi.mock('@/components/home/MajorMarkets', () => ({ MajorMarkets: () => <div data-testid="major-markets" /> }))
vi.mock('@/components/home/FirstFoldFeeds', () => ({ FirstFoldFeeds: () => <div data-testid="first-fold-feeds" /> }))
// Lifecycle renders the Markets column it is given, so the test can see where Markets ends up.
vi.mock('@/components/home/LifecycleAndIndustries', () => ({
  Lifecycle: ({ aside }: { aside: React.ReactNode }) => <div data-testid="lifecycle">{aside}</div>,
  Industries: () => <div data-testid="industries" />,
}))
vi.mock('@/components/home/DataPortalTeaser', () => ({ DataPortalTeaser: () => <div data-testid="data-portal-teaser" /> }))
vi.mock('@/components/home/TransitionPriorities', () => ({ TransitionPriorities: () => <div data-testid="transition-priorities" /> }))
vi.mock('@/components/home/Tools', () => ({ Tools: () => <div data-testid="tools" /> }))
vi.mock('@/components/home/AboutEnerqa', () => ({ AboutEnerqa: () => <div data-testid="about-enerqa" /> }))
vi.mock('@/components/shared/ContactCTA', () => ({ ContactCTA: () => <div data-testid="contact-cta" /> }))
// The page asks the CMS whether the Privacy Notice is published; no database here.
vi.mock('@/lib/policies', () => ({ getPrivacyHref: async () => undefined }))

describe('HomePage', () => {
  it('should render all main homepage sections', async () => {
    render(await HomePage())

    expect(screen.getByTestId('hero')).toBeInTheDocument()
    expect(screen.getByTestId('knowledge-teaser')).toBeInTheDocument()
    expect(screen.getByTestId('first-fold-feeds')).toBeInTheDocument()
    expect(screen.getByTestId('major-markets')).toBeInTheDocument()
    expect(screen.getByTestId('lifecycle')).toBeInTheDocument()
    expect(screen.getByTestId('industries')).toBeInTheDocument()
    expect(screen.getByTestId('data-portal-teaser')).toBeInTheDocument()
    expect(screen.getByTestId('transition-priorities')).toBeInTheDocument()
    expect(screen.getByTestId('tools')).toBeInTheDocument()
    expect(screen.getByTestId('about-enerqa')).toBeInTheDocument()
    expect(screen.getByTestId('contact-cta')).toBeInTheDocument()
  })

  // Client, Dec 2026: Project Development and Lifecycle Support moves up to
  // the second section, with Major Markets as a small column beside it.
  // Industries stays where it was, after the domains.
  it('renders the segments in the client order', async () => {
    const { container } = render(await HomePage())
    const order = [...container.querySelectorAll('[data-testid]')].map((el) => el.getAttribute('data-testid'))
    expect(order).toEqual([
      'hero', // H01 + H02
      'first-fold-feeds', // H03
      'lifecycle', // H06
      'major-markets', // H04, inside H06's section
      'transition-priorities', // H05
      'industries', // H07
      'knowledge-teaser', // H08
      'data-portal-teaser', // H09
      'tools', // H10
      'about-enerqa', // H11
      'contact-cta', // H12 + H13
    ])
  })

  it('puts Major Markets in the lifecycle section, not in a section of its own', async () => {
    render(await HomePage())
    expect(screen.getByTestId('lifecycle')).toContainElement(screen.getByTestId('major-markets'))
  })

  // Handoff p. 229: "No Projects, Experience, Case Studies, history counters or
  // project-client galleries appear anywhere."
  it('should not render retired experience or project sections', async () => {
    render(await HomePage())

    expect(screen.queryByTestId('impact-stats')).not.toBeInTheDocument()
    expect(screen.queryByTestId('global-network')).not.toBeInTheDocument()
    expect(screen.queryByTestId('insights-teaser')).not.toBeInTheDocument()
  })
})

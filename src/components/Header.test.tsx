import React from 'react'
import { render, screen, fireEvent, act, within } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Header } from './Header'
import { LanguageProvider } from './LanguageProvider'

const push = vi.fn()
const pathname = vi.fn(() => '/about')
const query = vi.fn(() => '')
vi.mock('next/navigation', () => ({
  usePathname: () => pathname(),
  useSearchParams: () => new URLSearchParams(query()),
  useRouter: () => ({ push }),
}))
// Plain elements: the real next/link and next/image need the Next runtime.
vi.mock('next/link', () => ({
  default: ({ href, children, prefetch: _prefetch, ...rest }: any) => <a href={href} {...rest}>{children}</a>,
}))
vi.mock('next/image', () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ src, alt, fill: _fill, priority: _priority, sizes: _sizes, ...rest }: any) => <img src={src} alt={alt} {...rest} />,
}))

const renderHeader = () =>
  render(
    <LanguageProvider>
      <Header />
    </LanguageProvider>,
  )

const domainsTrigger = () => screen.getByRole('button', { name: /Domains and Industries/ })

beforeEach(() => {
  push.mockClear()
  pathname.mockReturnValue('/about')
  query.mockReturnValue('')
  document.documentElement.lang = 'en'
  document.documentElement.dir = 'ltr'
  document.body.dataset.lang = 'en'
})

describe('Header navigation (p. 7)', () => {
  it('has six primary items, starting with Home and using the label "About"', () => {
    renderHeader()
    const nav = screen.getByRole('navigation', { name: 'Main' })
    const items = nav.querySelectorAll(':scope > .nav-item > a, :scope > .nav-item > button')
    const labels = Array.from(items).map((el) => el.querySelector('.en')?.textContent).filter(Boolean)
    expect(labels).toEqual(['Home', 'Domains and Industries', 'Knowledge Hub', 'Data Explorer', 'Tools', 'About'])
  })

  it('gives every menu item an Arabic label, so none is blank on Arabic pages', () => {
    const { container } = render(<LanguageProvider language="ar"><Header language="ar" /></LanguageProvider>)
    const items = container.querySelectorAll('.primary-nav > .nav-item > a, .primary-nav > .nav-item > button')
    expect([...items].map((el) => el.querySelector('.ar')?.textContent))
      .toEqual(['الرئيسية', 'المجالات والصناعات', 'مركز المعرفة', 'مستكشف البيانات', 'الأدوات', 'من نحن'])
  })

  it('puts no heading before the page H1 (the Featured card used an <h5>)', () => {
    const { container } = renderHeader()
    expect(container.querySelector('h1, h2, h3, h4, h5, h6')).toBeNull()
  })

  // Client, Dec 2026: "Data Portal" becomes "Data Explorer" and the overview page is hidden.
  it('links Data Explorer straight to the explorer, with no submenu', () => {
    renderHeader()
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: /Data Explorer/ })).toHaveAttribute('href', '/data-portal/explorer')
    // A submenu holding only the page the link already opens is redundant.
    expect(within(nav).queryByRole('button', { name: /Data Portal submenu/ })).toBeNull()
    const mobile = document.getElementById('mobile-nav')!
    expect(mobile.querySelector('a[href="/data-portal/explorer"]')).toHaveTextContent('Data Explorer')
  })

  it('never links to the hidden Data Portal overview, on desktop or mobile', () => {
    const { container } = renderHeader()
    expect(container.querySelector('a[href="/data-portal"]')).toBeNull()
    expect(screen.queryByText('Data Portal')).toBeNull()
  })

  // Client, Dec 2026: "Make the default Global Intelligence" for the Knowledge Hub.
  it('opens the Knowledge Hub on Global Intelligence from every menu', () => {
    const { container } = renderHeader()
    const links = Array.from(container.querySelectorAll('a[href^="/knowledge-hub"]'))
    // Desktop menu, domains panel, mobile menu and the search panel's quick links.
    expect(links).toHaveLength(4)
    for (const link of links) expect(link).toHaveAttribute('href', '/knowledge-hub/global-intelligence')
  })

  it.each(['/knowledge-hub', '/knowledge-hub/global-intelligence', '/knowledge-hub/a-publication'])('keeps Knowledge Hub highlighted on %s', (path) => {
    pathname.mockReturnValue(path)
    const { container } = renderHeader()
    for (const menu of ['.primary-nav > .nav-item > a', '#mobile-nav > a']) {
      const link = Array.from(container.querySelectorAll(menu)).find((el) => el.textContent?.includes('Knowledge Hub'))
      expect(link).toHaveClass('active')
    }
  })

  it('toggles the mega menu by click and pins a hover-opened menu instead of closing it', () => {
    renderHeader()
    const trigger = domainsTrigger()
    const item = trigger.parentElement as HTMLElement

    fireEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'false')

    // Mouse hover opens; a click in the same tick must keep it open.
    fireEvent.pointerEnter(item, { pointerType: 'mouse' })
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
  })

  it('ignores touch "hover", so a tap opens the menu and keeps it open', () => {
    renderHeader()
    const trigger = domainsTrigger()
    fireEvent.pointerEnter(trigger.parentElement as HTMLElement, { pointerType: 'touch' })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
  })

  it('returns focus to the trigger when Escape is pressed inside the panel', () => {
    renderHeader()
    const trigger = domainsTrigger()
    fireEvent.click(trigger)
    const firstLink = within(document.getElementById('mega-menu-domains') as HTMLElement).getAllByRole('link')[0]
    firstLink.focus()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(document.activeElement).toBe(trigger)
  })

  it('offers About as a labelled mobile group, like on desktop', () => {
    renderHeader()
    const mobile = document.getElementById('mobile-nav') as HTMLElement
    const groups = Array.from(mobile.querySelectorAll('details > summary')).map((s) => s.textContent)
    expect(groups).toEqual(['Domains and Industries', 'About'])
  })

  it('returns focus to the menu button when the mobile menu closes', () => {
    renderHeader()
    const menuButton = screen.getByRole('button', { name: 'Menu' })
    fireEvent.click(menuButton)
    expect(document.activeElement).toHaveAttribute('aria-label', 'Close menu')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(document.activeElement).toBe(menuButton)
  })
})

describe('Header search dialog (p. 228)', () => {
  it('is a named modal dialog that takes focus and gives it back on Escape', () => {
    renderHeader()
    const searchButton = screen.getByRole('button', { name: 'Search' })
    searchButton.focus()
    fireEvent.click(searchButton)

    const dialog = document.querySelector('[role="dialog"][aria-label="Search Enerqa"]') as HTMLElement
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(document.activeElement).toBe(within(dialog).getByRole('textbox', { name: 'Search' }))

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(document.activeElement).toBe(searchButton)
  })

  it('sends Enter to the full search page', () => {
    renderHeader()
    fireEvent.click(screen.getByRole('button', { name: 'Search' }))
    const input = document.querySelector('.search-panel input') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'solar feasibility' } })
    fireEvent.submit(input.closest('form') as HTMLFormElement)
    expect(push).toHaveBeenCalledWith('/search?q=solar%20feasibility')
  })
})

describe('Language toggle (p. 8, p. 227)', () => {
  it.each([
    ['/', '/ar'],
    ['/about', '/ar/about'],
    ['/contact', '/ar/contact'],
    ['/knowledge-hub', '/ar/knowledge-hub'],
    ['/industries/government-regulators-public-institutions', '/ar/industries/government-regulators-public-institutions'],
  ])('links both ways on %s and keeps the query string', (englishPath, arabicPath) => {
    query.mockReturnValue('industry=government-regulators-public-institutions')
    pathname.mockReturnValue(englishPath)
    const { rerender } = render(<LanguageProvider><Header /></LanguageProvider>)
    expect(screen.getByRole('link', { name: 'Arabic' })).toHaveAttribute('href', `${arabicPath}?${query()}`)

    pathname.mockReturnValue(arabicPath)
    rerender(<LanguageProvider><Header language="ar" /></LanguageProvider>)
    expect(screen.getByRole('link', { name: 'English' })).toHaveAttribute('href', `${englishPath}?${query()}`)
  })

  it('exposes the pressed state', () => {
    pathname.mockReturnValue('/unavailable')
    renderHeader()
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Arabic' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('keeps the English page and explains that Arabic is not available yet', () => {
    pathname.mockReturnValue('/unavailable')
    renderHeader()
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Arabic' }))
    })
    expect(screen.getByRole('status')).toHaveTextContent('Arabic is not available yet')
    expect(push).not.toHaveBeenCalled()
    // No lang="ar" dir="rtl" over English text, and span.en content stays visible.
    expect(document.documentElement.lang).toBe('en')
    expect(document.documentElement.dir).toBe('ltr')
    expect(document.body.dataset.lang).toBe('en')
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('keeps every desktop and mobile menu destination in Arabic', () => {
    pathname.mockReturnValue('/ar')
    const { container } = render(<LanguageProvider language="ar"><Header language="ar" /></LanguageProvider>)
    const menuLinks = Array.from(container.querySelectorAll('.primary-nav a[href], #mobile-nav a[href]'))
    expect(menuLinks.length).toBeGreaterThan(30)
    for (const link of menuLinks) expect(link.getAttribute('href')).toMatch(/^\/ar(?:\/|$)/)
    expect(menuLinks.some(link => link.getAttribute('href') === '/ar/data-portal/explorer')).toBe(true)
    expect(menuLinks.some(link => link.getAttribute('href') === '/ar/about#approach')).toBe(true)
  })

  it('opens Arabic search from the Arabic header', () => {
    pathname.mockReturnValue('/ar')
    const { container } = render(<LanguageProvider language="ar"><Header language="ar" /></LanguageProvider>)
    const input = container.querySelector('.search-panel input') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'solar feasibility' } })
    fireEvent.submit(input.closest('form') as HTMLFormElement)
    expect(push).toHaveBeenCalledWith('/ar/search?q=solar%20feasibility')
  })
})

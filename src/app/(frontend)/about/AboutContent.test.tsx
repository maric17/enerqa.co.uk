import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  usePathname: () => '/about', useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: vi.fn() }),
}));
// The footer's policy, careers and newsletter parts come from the CMS; only its fixed menu matters here.
vi.mock('@/lib/policies', () => ({ getPublishedPolicyLinks: async () => [] }));
vi.mock('@/lib/careers', () => ({ getPublishedCareers: async () => null }));
vi.mock('@/components/SubscribeForm', () => ({ default: () => null }));

import { Footer } from '@/components/Footer';
import { Header } from '@/components/Header';
import { LanguageProvider } from '@/components/LanguageProvider';
import { AboutContent } from './AboutContent';

// Client, Dec 2026: "Remove the People and Organisation section from the About page,
// and also from the About Menu in the header".
it.each([['en', 'People and Organisation'], ['ar', 'الأفراد والمؤسسة']] as const)('has no People and Organisation on the page or in the menus (%s)', async (language, name) => {
  render(<LanguageProvider language={language}><Header language={language} /><AboutContent language={language} />{await Footer({ language })}</LanguageProvider>);
  expect(screen.queryByText(name)).not.toBeInTheDocument();
});

it('gives every About link in the header and footer a section to open', async () => {
  const { container } = render(<LanguageProvider><Header /><AboutContent />{await Footer()}</LanguageProvider>);
  const sections = new Set([...container.querySelectorAll('a[href^="/about#"]')].map(link => link.getAttribute('href')!.split('#')[1]));
  expect(sections.size).toBeGreaterThan(0);
  for (const id of sections) expect(container.querySelector(`section[id="${id}"]`)).toBeInTheDocument();
});

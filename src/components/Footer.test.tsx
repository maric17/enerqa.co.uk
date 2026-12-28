import { render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ usePathname: () => '/' }));
// The policy, careers and newsletter parts come from the CMS; this check covers the fixed menu.
vi.mock('@/lib/policies', () => ({ getPublishedPolicyLinks: async () => [] }));
vi.mock('@/lib/careers', () => ({ getPublishedCareers: async () => null }));
vi.mock('./SubscribeForm', () => ({ default: () => null }));

import { Footer } from './Footer';

// Client, Dec 2026: Global Intelligence is the default collection; the other is "Enerqa Publications".
it('lists the Knowledge Hub collections in the same order and with the same names as the page', async () => {
  const { container } = render(await Footer());
  const links = [...container.querySelectorAll('a[href^="/knowledge-hub"]')];
  expect(links.map(link => [link.textContent, link.getAttribute('href')])).toEqual([
    ['Global Intelligence', '/knowledge-hub/global-intelligence'],
    ['Enerqa Publications', '/knowledge-hub'],
  ]);
});

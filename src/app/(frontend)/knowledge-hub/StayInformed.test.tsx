import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.mock('@/lib/policies', () => ({ getPrivacyHref: async () => '/privacy' }));
vi.mock('@/components/SubscribeForm', () => ({ default: ({ privacyHref }: { privacyHref?: string }) => <form aria-label="Newsletter"><a href={privacyHref}>Privacy</a></form> }));

import { StayInformed } from './StayInformed';

it('keeps the address that the old newsletter page redirects to', async () => {
  const { container } = render(await StayInformed({}));
  // next.config.ts sends /newsletter-subscription to /knowledge-hub#stay-informed.
  expect(container.querySelector('#stay-informed')).toContainElement(screen.getByRole('heading', { name: 'Stay Informed' }));
  expect(screen.getByRole('form', { name: 'Newsletter' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy');
});

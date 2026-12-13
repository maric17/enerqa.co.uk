import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DataPortalTeaser } from './DataPortalTeaser';

// No eligible dataset: the block still offers the explorer on its own.
vi.mock('payload', () => ({ getPayload: async () => ({ find: async () => ({ docs: [] }) }) }));
vi.mock('@/payload.config', () => ({ default: {} }));
// A plain anchor: these tests only check where links go and what they say.
vi.mock('next/link', () => ({ default: ({ href, children }: any) => <a href={href}>{children}</a> }));

describe('homepage data block (H09)', () => {
  // Client, Dec 2026: the Data Portal overview is hidden, so the block leads to the explorer.
  it('sends visitors to the Data Explorer, not the hidden overview', async () => {
    render(await DataPortalTeaser());
    expect(screen.getByRole('heading', { name: 'Explore Our Data' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open the Data Explorer/ })).toHaveAttribute('href', '/data-portal/explorer');
  });

  it('keeps the Arabic page on the Arabic explorer', async () => {
    render(await DataPortalTeaser({ language: 'ar' }));
    expect(screen.getByRole('heading', { name: 'استكشف بياناتنا' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /افتح مستكشف البيانات/ })).toHaveAttribute('href', expect.stringMatching(/^\/(ar\/)?data-portal\/explorer$/));
  });
});

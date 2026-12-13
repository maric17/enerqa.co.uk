import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Industries, Lifecycle } from './LifecycleAndIndustries';

// A plain anchor: these tests only check where links go and what they say.
vi.mock('next/link', () => ({ default: ({ href, children }: any) => <a href={href}>{children}</a> }));

describe('homepage lifecycle section (H06)', () => {
  // Client, Dec 2026: Major Markets becomes a small column beside this section.
  it('shows the column it is given inside the same section as the lifecycle', () => {
    const { container } = render(<Lifecycle aside={<aside aria-label="Major Markets" />} />);
    const heading = screen.getByRole('heading', { name: 'Project Development and Lifecycle Support' });
    const section = heading.closest('section')!;
    expect(within(section).getByRole('complementary', { name: 'Major Markets' })).toBeInTheDocument();
    expect(container.querySelectorAll('section')).toHaveLength(1);
  });

  // "Keep Project Development and Lifecycle Support with the same size and font size."
  it('keeps the shared homepage heading style and the approach link', () => {
    render(<Lifecycle aside={null} />);
    expect(screen.getByRole('heading', { name: 'Project Development and Lifecycle Support' })).toHaveClass('home-h2');
    expect(screen.getByRole('link', { name: /Explore Our Project Development/ })).toHaveAttribute('href', '/project-development');
  });
});

describe('homepage industries section (H07)', () => {
  it('still links all thirteen industries on its own', () => {
    render(<Industries />);
    const links = screen.getAllByRole('link').filter(link => link.getAttribute('href')?.startsWith('/industries/'));
    expect(links).toHaveLength(13);
  });
});
